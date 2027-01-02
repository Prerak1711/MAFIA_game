import fs from 'node:fs';
import http from 'node:http';
import type { Duplex } from 'node:stream';
import path from 'node:path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  MafiaGameEngine,
  type CompletedMatchEvent,
  type PersistedState,
  type VoiceLifecycleEvent,
} from './gameEngine.ts';
import { BotOrchestrator } from './botOrchestrator.ts';
import {
  createSupabaseRepositoryFromEnv,
  isSupabaseSchemaError,
  type PersistentDatabaseRepository,
} from './supabaseDb.ts';
import { getLiveKitConfig } from './voiceConfig.ts';
import { resolveVoiceAccess } from './voiceAccess.ts';
import {
  LiveKitVoiceTransportAdapter,
  VoiceService,
  type VoiceTransportAdapter,
} from './voiceService.ts';
import {
  AuthVerificationError,
  verifyFirebaseIdToken,
  type TokenVerifier,
  type VerifiedFirebaseUser,
} from './firebaseAdmin.ts';
import {
  createRequireAuthMiddleware,
  extractWebSocketToken,
  requireVerifiedUid,
  WS_SUBPROTOCOL,
} from './authMiddleware.ts';
import {
  normalizeClientIp,
  RateLimiterService,
  type RateLimitPolicy,
  type RateLimitPolicyName,
  type RateLimitStore,
} from './rateLimiter.ts';
import {
  isPlainObject,
  validateAvatarId,
  validateBooleanOptional,
  validateBotCount,
  validateChatBodyInput,
  validateChatChannelInput,
  validateEnabledRolesInput,
  validateEntityId,
  validateExpectedDay,
  validateExpectedPhase,
  validateNightActionInput,
  validateReactionInput,
  validateRoleConfigInput,
  validateRoomCode,
  validateRoomVisibility,
  validateTimerPreset,
  validateUsernameInput,
} from './validation.ts';
import {
  MafiaError,
  type ErrorCode,
  type ReactionBroadcast,
  type VoiceSyncEventPayload,
} from '../shared/types.ts';

const DEFAULT_ALLOWED_ORIGINS = [
  'https://mafiagame-mu.vercel.app',
  'https://www.mafiag.me',
];
const DEV_ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

const MAX_SOCKETS_PER_UID = 5;
const MAX_SOCKETS_PER_IP = 15;
const MAX_TOTAL_SOCKETS = 2000;
const WS_MAX_PAYLOAD_BYTES = 4096;
const WS_MAX_MESSAGES_PER_WINDOW = 20;
const WS_MESSAGE_WINDOW_MS = 10_000;
const WS_MAX_BUFFERED_BYTES = 256 * 1024;
const MAX_CACHE_ENTRIES = 5_000;

export function buildAllowedOrigins(isProduction: boolean, extraOrigins: string[] = []): Set<string> {
  const configured = [
    process.env.CORS_ORIGINS,
    process.env.FRONTEND_URL,
    process.env.APP_URL,
    process.env.RENDER_EXTERNAL_URL,
    ...extraOrigins,
  ]
    .filter(Boolean)
    .flatMap((val) => String(val).split(','))
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean);

  return new Set([
    ...DEFAULT_ALLOWED_ORIGINS,
    ...configured,
    ...(isProduction ? [] : DEV_ALLOWED_ORIGINS),
  ]);
}

function isSameOriginHost(origin: string | undefined, hostHeader: string | undefined): boolean {
  if (!origin || !hostHeader) return false;
  try {
    return new URL(origin).host.toLowerCase() === hostHeader.trim().toLowerCase();
  } catch {
    return false;
  }
}

function mapMafiaErrorToHttpStatus(code: ErrorCode): number {
  switch (code) {
    case 'NOT_IN_ROOM':
    case 'NOT_HOST':
    case 'INVALID_CHANNEL':
    case 'NOT_ALIVE':
      return 403;
    case 'ROOM_NOT_FOUND':
      return 404;
    case 'WRONG_PHASE':
    case 'ALREADY_SUBMITTED':
    case 'ROOM_FULL':
    case 'NOT_ENOUGH_PLAYERS':
    case 'NOT_ALL_READY':
    case 'ALREADY_IN_ROOM':
      return 409;
    case 'RATE_LIMITED':
      return 429;
    case 'INVALID_USERNAME':
    case 'INVALID_TARGET':
    case 'INVALID_ROLE_CONFIG':
    default:
      return 400;
  }
}

function logServerError(context: {
  event: string;
  method?: string;
  path?: string;
  uid?: string | null;
  err: unknown;
}): void {
  const errObj = context.err instanceof Error ? context.err : null;
  console.error(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'error',
      event: context.event,
      method: context.method,
      path: context.path,
      uid: context.uid ?? undefined,
      errorName: errObj?.name ?? 'UnknownError',
      errorMessage: errObj?.message ?? 'Non-error thrown',
      stack: errObj?.stack,
    })
  );
}

function logSecurityEvent(
  event: string,
  details: Record<string, string | number | boolean | undefined>
): void {
  console.warn(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'warn',
      category: 'security',
      event,
      ...details,
    })
  );
}

function extractTrustedClientIp(req: http.IncomingMessage): string {
  const forwardedFor = req.headers['x-forwarded-for'];
  if (typeof forwardedFor === 'string' && forwardedFor.trim().length > 0) {
    // Behind a single trusted reverse proxy (trust proxy = 1), the rightmost hop
    // is the peer IP appended by the proxy; leftmost hops are client-spoofable.
    const parts = forwardedFor
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      return normalizeClientIp(parts[parts.length - 1]);
    }
  }
  return normalizeClientIp(req.socket.remoteAddress);
}

function writeUpgradeHttpError(
  socket: Duplex,
  statusCode: number,
  statusText: string,
  extraHeaders: Record<string, string> = {}
): void {
  const headerLines = [
    `HTTP/1.1 ${statusCode} ${statusText}`,
    'Connection: close',
    'Content-Type: text/plain; charset=utf-8',
    ...Object.entries(extraHeaders).map(([k, v]) => `${k}: ${v}`),
    '',
    statusText,
  ];
  try {
    socket.write(headerLines.join('\r\n'));
  } catch {
    // Socket may already be closed
  }
  socket.destroy();
}

export interface CreateMafiaServerOptions {
  isProduction?: boolean;
  mountFrontend?: boolean;
  initialState?: PersistedState;
  onPersist?: (state: PersistedState) => void;
  verifyToken?: TokenVerifier;
  rateLimitStore?: RateLimitStore;
  rateLimitPolicies?: Partial<Record<RateLimitPolicyName, RateLimitPolicy>>;
  extraAllowedOrigins?: string[];
  now?: () => number;
  rng?: () => number;
  enableTimers?: boolean;
  /** Optional custom LiveKit transport adapter (for deterministic tests) */
  voiceAdapter?: VoiceTransportAdapter | null;
  /** Optional custom PostgreSQL repository (defaults to Supabase when SUPABASE_URL + SUPABASE_SECRET_KEY are set) */
  database?: PersistentDatabaseRepository | null;
  /** Internal test hook: optionally inject a route throwing an unexpected error */
  registerTestRoutes?: (app: express.Express) => void;
}

export interface MafiaServerInstance {
  app: express.Express;
  server: http.Server;
  wss: WebSocketServer;
  engine: MafiaGameEngine;
  bots: BotOrchestrator;
  rateLimiter: RateLimiterService;
  voiceService: VoiceService;
  database: PersistentDatabaseRepository | null;
  flushPendingPersistence: () => Promise<void>;
  close: () => Promise<void>;
}

export async function createMafiaServer(
  options: CreateMafiaServerOptions = {}
): Promise<MafiaServerInstance> {
  const isProduction = options.isProduction ?? process.env.NODE_ENV === 'production';
  const mountFrontend = options.mountFrontend ?? true;
  const verifyToken = options.verifyToken ?? verifyFirebaseIdToken;
  const nowFn = options.now ?? (() => Date.now());
  const allowedOrigins = buildAllowedOrigins(isProduction, options.extraAllowedOrigins);

  const rateLimiter = new RateLimiterService({
    store: options.rateLimitStore,
    policies: options.rateLimitPolicies,
    nowFn,
  });

  // Track active WebSockets per verified Firebase UID and client IP for isolated delivery & caps
  const clientSockets = new Map<string, Set<WebSocket>>();
  const socketsByIp = new Map<string, Set<WebSocket>>();
  const socketAlive = new WeakMap<WebSocket, boolean>();

  const resolvedVoiceAdapter: VoiceTransportAdapter | null = (() => {
    if (options.voiceAdapter !== undefined) return options.voiceAdapter;
    const cfg = getLiveKitConfig();
    return cfg ? new LiveKitVoiceTransportAdapter(cfg) : null;
  })();
  const voiceService = new VoiceService(resolvedVoiceAdapter, nowFn);

  const database: PersistentDatabaseRepository | null =
    options.database !== undefined ? options.database : createSupabaseRepositoryFromEnv();
  const pendingMatchWrites = new Set<Promise<void>>();
  const persistedMatchIds = new Set<string>();
  const verifiedEmailsByUid = new Map<string, string>();

  function rememberVerifiedEmail(uid: string, email: string): void {
    if (verifiedEmailsByUid.has(uid)) {
      verifiedEmailsByUid.delete(uid);
    } else if (verifiedEmailsByUid.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = verifiedEmailsByUid.keys().next().value;
      if (oldestKey !== undefined) verifiedEmailsByUid.delete(oldestKey);
    }
    verifiedEmailsByUid.set(uid, email);
  }

  function markMatchPersisted(matchId: string): void {
    if (!persistedMatchIds.has(matchId) && persistedMatchIds.size >= MAX_CACHE_ENTRIES) {
      const oldestId = persistedMatchIds.values().next().value;
      if (oldestId !== undefined) persistedMatchIds.delete(oldestId);
    }
    persistedMatchIds.add(matchId);
  }

  let lastDbHealth: {
    ok: boolean;
    schemaReady: boolean;
    missingTables: string[];
    error?: string;
    checkedAt: number;
  } | null = null;
  const DB_RECHECK_INTERVAL_MS = 15_000;

  async function refreshDbHealth(force = false): Promise<{
    ok: boolean;
    schemaReady: boolean;
    missingTables: string[];
    error?: string;
  } | null> {
    if (!database?.isConfigured) return null;
    if (
      !force &&
      lastDbHealth &&
      (lastDbHealth.schemaReady || nowFn() - lastDbHealth.checkedAt < DB_RECHECK_INTERVAL_MS)
    ) {
      return lastDbHealth;
    }
    try {
      const status = await database.verifyConnection();
      lastDbHealth = {
        ok: status.ok,
        schemaReady: status.schemaReady,
        missingTables: status.missingTables,
        error: status.error,
        checkedAt: nowFn(),
      };
      return lastDbHealth;
    } catch {
      lastDbHealth = {
        ok: false,
        schemaReady: false,
        missingTables: [],
        error: 'Database connection check failed.',
        checkedAt: nowFn(),
      };
      return lastDbHealth;
    }
  }

  async function isDatabaseReadyForRequests(): Promise<boolean> {
    if (!database?.isConfigured) return false;
    if (options.database !== undefined) {
      // Custom injected test repositories are immediately ready unless explicitly marked otherwise
      return lastDbHealth ? lastDbHealth.schemaReady : true;
    }
    const status = await refreshDbHealth(false);
    return Boolean(status?.ok && status?.schemaReady);
  }

  function markSchemaUnavailable(context: string, err: unknown): void {
    lastDbHealth = {
      ok: true,
      schemaReady: false,
      missingTables: lastDbHealth?.missingTables ?? ['users', 'matches', 'match_players'],
      error:
        'Supabase tables are missing. Run supabase/migrations/001_init_mafia_schema.sql in Supabase SQL Editor.',
      checkedAt: nowFn(),
    };
    console.warn(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'warn',
        event: 'supabase_schema_unavailable_fallback',
        context,
        detail: err instanceof Error ? err.message : 'Schema not ready',
        action: 'Run supabase/migrations/001_init_mafia_schema.sql in Supabase SQL Editor.',
      })
    );
  }

  if (database?.isConfigured && options.database === undefined) {
    void refreshDbHealth(true).then((status) => {
      if (!status) return;
      console.log(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: status.ok && status.schemaReady ? 'info' : 'warn',
          event: 'database_startup_check',
          provider: database.providerName,
          connected: status.ok,
          schema_ready: status.schemaReady,
          missing_tables: status.missingTables,
          ...(status.error ? { detail: status.error } : {}),
        })
      );
    });
  }

  async function flushPendingPersistence(): Promise<void> {
    if (pendingMatchWrites.size === 0) return;
    await Promise.allSettled(Array.from(pendingMatchWrites));
  }

  function handleMatchCompleted(event: CompletedMatchEvent): void {
    if (!database?.isConfigured) return;
    // Process-level deduplication backed by DB-level primary key + unique constraints
    if (persistedMatchIds.has(event.match_id)) return;
    markMatchPersisted(event.match_id);

    const job = (async () => {
      if (!(await isDatabaseReadyForRequests())) {
        persistedMatchIds.delete(event.match_id);
        return;
      }
      try {
        await database.recordCompletedMatch({
          ...event,
          players: event.players.map((p) => ({
            ...p,
            email: verifiedEmailsByUid.get(p.user_id) ?? null,
          })),
        });
      } catch (err) {
        // Release in-memory deduplication lock only on transient failure so retry is possible
        persistedMatchIds.delete(event.match_id);
        if (isSupabaseSchemaError(err)) {
          markSchemaUnavailable('handleMatchCompleted', err);
          return;
        }
        logServerError({
          event: 'match_persistence_failed',
          err,
        });
      }
    })().finally(() => {
      pendingMatchWrites.delete(job);
    });

    pendingMatchWrites.add(job);
  }

  function broadcastVoiceSync(
    roomId: string,
    reason: VoiceSyncEventPayload['reason'],
    targetUserIds?: string[]
  ): void {
    const payload: { type: 'voice_sync'; data: VoiceSyncEventPayload } = {
      type: 'voice_sync',
      data: {
        room_id: roomId,
        reason,
        timestamp: nowFn(),
      },
    };
    if (targetUserIds) {
      for (const uid of targetUserIds) {
        sendToUser(uid, payload);
      }
      return;
    }
    const members = engine.roomMembers.get(roomId) ?? [];
    for (const member of members) {
      if (member.is_bot) continue;
      sendToUser(member.user_id, payload);
    }
  }

  function handleVoiceLifecycleEvent(event: VoiceLifecycleEvent): void {
    if (event.type === 'member_removed') {
      if (event.roomClosed) {
        void voiceService.closeRoomScopes(event.activeScopeKeys);
      } else {
        void voiceService.evictParticipantFromScopes(event.activeScopeKeys, event.userId);
      }
      broadcastVoiceSync(event.roomId, 'revoked', [event.userId]);
    } else if (event.type === 'player_eliminated') {
      void voiceService.evictParticipantFromScopes(event.scopeKeysToEvict, event.userId);
      broadcastVoiceSync(event.roomId, 'eliminated', [event.userId]);
    } else if (event.type === 'phase_changed') {
      if (event.closedScopeKeys.length > 0) {
        void voiceService.closeRoomScopes(event.closedScopeKeys);
      }
      broadcastVoiceSync(event.roomId, 'phase_changed');
    }
  }

  const engine = new MafiaGameEngine(
    {
      onRoomUpdated: (roomId) => broadcastRoomSnapshot(roomId),
      onPersist: (state) => options.onPersist?.(state),
      onVoiceLifecycleEvent: (evt) => handleVoiceLifecycleEvent(evt),
      onMatchCompleted: (evt) => handleMatchCompleted(evt),
    },
    {
      initialState: options.initialState,
      now: nowFn,
      rng: options.rng,
    }
  );
  const bots = new BotOrchestrator(engine);

  function sendToUser(userId: string, payload: unknown): void {
    const sockets = clientSockets.get(userId);
    if (!sockets || sockets.size === 0) return;
    const serialized = JSON.stringify(payload);
    for (const ws of sockets) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      if (ws.bufferedAmount > WS_MAX_BUFFERED_BYTES) {
        logSecurityEvent('ws_slow_consumer_terminated', { uid: userId });
        try {
          ws.terminate();
        } catch {
          // Ignore terminate errors
        }
        continue;
      }
      ws.send(serialized);
    }
  }

  function broadcastRoomSnapshot(roomId: string): void {
    const members = engine.roomMembers.get(roomId) ?? [];
    for (const member of members) {
      if (member.is_bot) continue;
      try {
        const snapshot = engine.getClientSnapshot(roomId, member.user_id);
        sendToUser(member.user_id, { type: 'snapshot', data: snapshot });
      } catch {
        // Member may have been removed concurrently
      }
    }
  }

  function broadcastRoomReaction(roomId: string, reaction: ReactionBroadcast): void {
    const members = engine.roomMembers.get(roomId) ?? [];
    for (const member of members) {
      if (member.is_bot) continue;
      sendToUser(member.user_id, { type: 'reaction', data: reaction });
    }
  }

  function requireGameMembership(gameId: string, uid: string): { roomId: string } {
    const game = engine.games.get(gameId);
    if (!game || !engine.isRoomMember(game.room_id, uid)) {
      throw new MafiaError('NOT_IN_ROOM', 'You are not a member of this match.');
    }
    return { roomId: game.room_id };
  }

  /**
   * Ensures a verified Firebase user has a server-side profile record (e.g., after
   * a Render cold start resets ephemeral memory) using strictly verified JWT claims
   * and restores/ensures their permanent database profile when configured.
   */
  async function ensureAuthenticatedProfile(req: express.Request): Promise<string> {
    const uid = requireVerifiedUid(req);
    const verifiedEmail = req.auth?.email ?? null;
    if (verifiedEmail) {
      rememberVerifiedEmail(uid, verifiedEmail);
    }

    const candidate =
      req.auth?.name?.trim() ||
      req.auth?.email?.split('@')[0]?.trim() ||
      'Operative';
    const cleaned = candidate.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 20);
    const safeUsername = cleaned.length >= 2 ? cleaned : 'Operative';

    if (await isDatabaseReadyForRequests()) {
      try {
        const dbProfile = await database!.ensureUser({
          uid,
          email: verifiedEmail,
          username: engine.getProfile(uid)?.username ?? safeUsername,
          avatar_id: engine.getProfile(uid)?.avatar_id ?? 0,
        });
        const currentMem = engine.getProfile(uid);
        if (
          !currentMem ||
          currentMem.username !== dbProfile.username ||
          currentMem.avatar_id !== dbProfile.avatar_id
        ) {
          engine.upsertProfile(uid, dbProfile.username, dbProfile.avatar_id);
        }
        return uid;
      } catch (err) {
        if (isSupabaseSchemaError(err)) {
          markSchemaUnavailable('ensureAuthenticatedProfile', err);
        } else {
          throw err;
        }
      }
    }

    if (!engine.getProfile(uid)) {
      engine.upsertProfile(uid, safeUsername, 0);
    }
    return uid;
  }

  function handleError(req: express.Request, res: express.Response, err: unknown): void {
    if (err instanceof AuthVerificationError) {
      res.status(err.status).json({
        error: { code: err.code, message: err.message },
      });
      return;
    }
    if (err instanceof MafiaError) {
      res.status(mapMafiaErrorToHttpStatus(err.code)).json({
        error: { code: err.code, message: err.message },
      });
      return;
    }

    logServerError({
      event: 'unhandled_api_error',
      method: req.method,
      path: req.path,
      uid: req.auth?.uid ?? null,
      err,
    });
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An internal server error occurred.',
      },
    });
  }

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers (intentionally omitting X-Frame-Options for embedded preview compatibility)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    }
    if (isProduction || req.secure) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Origin-allowlisted CORS for Vercel frontend & same-origin co-hosted apps; never allows x-user-id
  app.use((req, res, next) => {
    const origin = req.headers.origin?.replace(/\/$/, '');
    const isAllowed = Boolean(
      origin && (allowedOrigins.has(origin) || isSameOriginHost(origin, req.headers.host))
    );

    if (isAllowed && origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Max-Age', '86400');
    }

    if (req.method === 'OPTIONS') {
      if (isAllowed || !origin) {
        res.sendStatus(204);
      } else {
        logSecurityEvent('cors_denied', {
          origin: origin.slice(0, 120),
          path: req.path,
        });
        res.status(403).json({
          error: { code: 'CORS_DENIED', message: 'Origin not allowed.' },
        });
      }
      return;
    }

    next();
  });

  // Strictly bounded JSON body parser
  app.use(express.json({ limit: '16kb' }));
  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (err && typeof err === 'object') {
        const parseErr = err as { type?: string; status?: number };
        if (parseErr.type === 'entity.too.large' || parseErr.status === 413) {
          res.status(413).json({
            error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' },
          });
          return;
        }
        if (err instanceof SyntaxError && parseErr.status === 400) {
          res.status(400).json({
            error: { code: 'INVALID_JSON', message: 'Invalid JSON request body.' },
          });
          return;
        }
      }
      next(err);
    }
  );

  const requireAuth = createRequireAuthMiddleware(verifyToken);

  // Public health check for Render monitoring (rate-limited; pass ?check_db=1 to probe live Supabase connectivity)
  app.get('/api/health', rateLimiter.middleware('publicRead'), async (req, res) => {
    const forceCheck = req.query.check_db === '1' || req.query.check_db === 'true';
    if (database?.isConfigured && forceCheck) {
      const result = await refreshDbHealth(true);
      res.json({
        ok: true,
        server_time: nowFn(),
        voice_enabled: voiceService.isEnabled(),
        database_configured: true,
        database_connected: Boolean(result?.ok),
        database_schema_ready: Boolean(result?.schemaReady),
        ...(result?.missingTables && result.missingTables.length > 0 && !isProduction
          ? { missing_tables: result.missingTables }
          : {}),
        ...(result?.error && !isProduction ? { database_issue: result.error } : {}),
      });
      return;
    }

    res.json({
      ok: true,
      server_time: nowFn(),
      voice_enabled: voiceService.isEnabled(),
      database_configured: Boolean(database?.isConfigured),
      ...(lastDbHealth
        ? {
            database_connected: lastDbHealth.ok,
            database_schema_ready: lastDbHealth.schemaReady,
            ...(lastDbHealth.missingTables.length > 0 && !isProduction
              ? { missing_tables: lastDbHealth.missingTables }
              : {}),
          }
        : {}),
    });
  });

  // Public leaderboard (read-only, IP rate-limited, strictly PII-free)
  app.get('/api/leaderboard', rateLimiter.middleware('publicRead'), async (req, res) => {
    try {
      await flushPendingPersistence();
      if (await isDatabaseReadyForRequests()) {
        try {
          const leaderboard = await database!.getLeaderboard(50);
          res.json({ leaderboard });
          return;
        } catch (err) {
          if (isSupabaseSchemaError(err)) {
            markSchemaUnavailable('GET /api/leaderboard', err);
          } else {
            throw err;
          }
        }
      }
      res.json({ leaderboard: engine.getLeaderboard(50) });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  // Protected Profile & Session endpoints
  app.post('/api/profile', requireAuth, rateLimiter.middleware('authProfile'), async (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      const verifiedEmail = req.auth?.email ?? null;
      if (verifiedEmail) rememberVerifiedEmail(uid, verifiedEmail);

      const body = isPlainObject(req.body) ? req.body : {};
      const username = validateUsernameInput(body.username);
      const avatarId = validateAvatarId(body.avatar_id);

      let profile = engine.upsertProfile(uid, username, avatarId);
      if (await isDatabaseReadyForRequests()) {
        try {
          profile = await database!.upsertUserProfile({
            uid,
            email: verifiedEmail,
            username: profile.username,
            avatar_id: profile.avatar_id,
          });
        } catch (err) {
          if (isSupabaseSchemaError(err)) {
            markSchemaUnavailable('POST /api/profile', err);
          } else {
            throw err;
          }
        }
      }
      res.json({ profile });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  app.get('/api/profile', requireAuth, rateLimiter.middleware('authProfile'), async (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      if (req.auth?.email) rememberVerifiedEmail(uid, req.auth.email);

      await flushPendingPersistence();

      if (await isDatabaseReadyForRequests()) {
        try {
          let bundle = await database!.getUserProfileAndStats(uid);
          if (!bundle.profile) {
            const candidate =
              req.auth?.name?.trim() ||
              req.auth?.email?.split('@')[0]?.trim() ||
              'Operative';
            const cleaned = candidate.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 20);
            const safeUsername = cleaned.length >= 2 ? cleaned : 'Operative';
            const ensuredProfile = await database!.ensureUser({
              uid,
              email: req.auth?.email ?? null,
              username: safeUsername,
              avatar_id: 0,
            });
            bundle = { ...bundle, profile: ensuredProfile };
          }
          if (bundle.profile) {
            const mem = engine.getProfile(uid);
            if (
              !mem ||
              mem.username !== bundle.profile.username ||
              mem.avatar_id !== bundle.profile.avatar_id
            ) {
              engine.upsertProfile(uid, bundle.profile.username, bundle.profile.avatar_id);
            }
          }
          res.json(bundle);
          return;
        } catch (err) {
          if (isSupabaseSchemaError(err)) {
            markSchemaUnavailable('GET /api/profile', err);
          } else {
            throw err;
          }
        }
      }

      let profile = engine.getProfile(uid);
      if (!profile) {
        const candidate =
          req.auth?.name?.trim() ||
          req.auth?.email?.split('@')[0]?.trim() ||
          'Operative';
        const cleaned = candidate.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 20);
        const safeUsername = cleaned.length >= 2 ? cleaned : 'Operative';
        profile = engine.upsertProfile(uid, safeUsername, 0);
      }
      const stats = engine.getPlayerStats(uid);
      const history = engine.getPlayerHistory(uid);
      res.json({ profile, stats, history });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  app.get('/api/active-game', requireAuth, rateLimiter.middleware('authProfile'), (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      const snapshot = engine.getClientSnapshot(null, uid);
      res.json({ snapshot });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  // Public room discovery (authenticated, minimal PII-free DTO, never exposes invite codes or private rooms)
  app.get('/api/rooms/public', requireAuth, rateLimiter.middleware('roomBrowse'), (req, res) => {
    try {
      requireVerifiedUid(req);
      const rooms = engine.listPublicRooms();
      res.json({ rooms, server_time: nowFn() });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  // Room endpoints (all require verified Firebase Auth + membership/host validation)
  app.post('/api/rooms', requireAuth, rateLimiter.middleware('roomCreate'), async (req, res) => {
    try {
      const uid = await ensureAuthenticatedProfile(req);
      const body = isPlainObject(req.body) ? req.body : {};
      const timerPreset = validateTimerPreset(body.timer_preset);
      const revealRoleOnDeath = validateBooleanOptional(
        body.reveal_role_on_death,
        'reveal_role_on_death'
      );
      const roleConfig = validateRoleConfigInput(body.role_config);
      const enabledRoles = validateEnabledRolesInput(body.enabled_roles);
      const visibility = validateRoomVisibility(body.visibility) ?? 'private';
      const room = engine.createRoom(uid, {
        timer_preset: timerPreset,
        reveal_role_on_death: revealRoleOnDeath,
        role_config: roleConfig,
        enabled_roles: enabledRoles,
        visibility,
      });
      const snapshot = engine.getClientSnapshot(room.id, uid);
      res.json({ room, snapshot });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  app.post('/api/rooms/join', requireAuth, rateLimiter.middleware('roomJoin'), async (req, res) => {
    const uid = req.auth?.uid ?? null;
    const ip = normalizeClientIp(req.ip ?? req.socket.remoteAddress);
    try {
      const verifiedUid = await ensureAuthenticatedProfile(req);
      const body = isPlainObject(req.body) ? req.body : {};
      const code = validateRoomCode(body.code);
      const room = engine.joinRoom(verifiedUid, code);
      const snapshot = engine.getClientSnapshot(room.id, verifiedUid);
      res.json({ room, snapshot });
    } catch (err) {
      if (err instanceof MafiaError && err.code === 'ROOM_NOT_FOUND') {
        const failedLimit = await rateLimiter.check('roomJoinFailed', { uid, ip });
        if (!failedLimit.allowed) {
          res.setHeader('Retry-After', String(failedLimit.retryAfterSec));
          res.status(429).json({
            error: { code: 'RATE_LIMITED', message: failedLimit.message },
          });
          return;
        }
      }
      handleError(req, res, err);
    }
  });

  app.post('/api/rooms/:roomId/join-public', requireAuth, rateLimiter.middleware('roomJoin'), async (req, res) => {
    const uid = req.auth?.uid ?? null;
    const ip = normalizeClientIp(req.ip ?? req.socket.remoteAddress);
    try {
      const verifiedUid = await ensureAuthenticatedProfile(req);
      const roomId = validateEntityId(req.params.roomId, 'ROOM_NOT_FOUND');
      const room = engine.joinPublicRoom(verifiedUid, roomId);
      const snapshot = engine.getClientSnapshot(room.id, verifiedUid);
      res.json({ room, snapshot });
    } catch (err) {
      if (err instanceof MafiaError && err.code === 'ROOM_NOT_FOUND') {
        const failedLimit = await rateLimiter.check('roomJoinFailed', { uid, ip });
        if (!failedLimit.allowed) {
          res.setHeader('Retry-After', String(failedLimit.retryAfterSec));
          res.status(429).json({
            error: { code: 'RATE_LIMITED', message: failedLimit.message },
          });
          return;
        }
      }
      handleError(req, res, err);
    }
  });

  app.post('/api/rooms/:roomId/leave', requireAuth, rateLimiter.middleware('roomAdmin'), (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      const roomId = validateEntityId(req.params.roomId, 'NOT_IN_ROOM');
      engine.requireRoomMember(roomId, uid);
      engine.leaveRoom(roomId, uid);
      res.json({ ok: true });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  app.post('/api/rooms/:roomId/ready', requireAuth, rateLimiter.middleware('roomAdmin'), (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      const roomId = validateEntityId(req.params.roomId, 'NOT_IN_ROOM');
      engine.requireRoomMember(roomId, uid);
      const body = isPlainObject(req.body) ? req.body : {};
      if (typeof body.is_ready !== 'boolean') {
        throw new MafiaError('INVALID_TARGET', 'is_ready must be a boolean.');
      }
      engine.setReady(roomId, uid, body.is_ready);
      const snapshot = engine.getClientSnapshot(roomId, uid);
      res.json({ snapshot });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  app.post('/api/rooms/:roomId/kick', requireAuth, rateLimiter.middleware('roomAdmin'), (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      const roomId = validateEntityId(req.params.roomId, 'NOT_IN_ROOM');
      engine.requireRoomHost(roomId, uid);
      const body = isPlainObject(req.body) ? req.body : {};
      const targetUserId = validateEntityId(body.target_user_id, 'INVALID_TARGET');
      engine.kickMember(roomId, uid, targetUserId);
      sendToUser(targetUserId, {
        type: 'kicked',
        data: { room_id: roomId },
      });
      const snapshot = engine.getClientSnapshot(roomId, uid);
      res.json({ snapshot });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  app.post('/api/rooms/:roomId/visibility', requireAuth, rateLimiter.middleware('roomAdmin'), (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      const roomId = validateEntityId(req.params.roomId, 'NOT_IN_ROOM');
      engine.requireRoomHost(roomId, uid);
      const body = isPlainObject(req.body) ? req.body : {};
      const visibility = validateRoomVisibility(body.visibility);
      if (!visibility) {
        throw new MafiaError('INVALID_TARGET', 'Room visibility must be "public" or "private".');
      }
      const room = engine.updateRoomVisibility(roomId, uid, visibility);
      const snapshot = engine.getClientSnapshot(roomId, uid);
      res.json({ room, snapshot });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  app.post('/api/rooms/:roomId/settings', requireAuth, rateLimiter.middleware('roomAdmin'), (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      const roomId = validateEntityId(req.params.roomId, 'NOT_IN_ROOM');
      engine.requireRoomHost(roomId, uid);
      const body = isPlainObject(req.body) ? req.body : {};
      const timerPreset = validateTimerPreset(body.timer_preset);
      const revealRoleOnDeath = validateBooleanOptional(
        body.reveal_role_on_death,
        'reveal_role_on_death'
      );
      const roleConfig = validateRoleConfigInput(body.role_config);
      const enabledRoles = validateEnabledRolesInput(body.enabled_roles);
      const visibility = validateRoomVisibility(body.visibility);
      engine.updateRoomSettings(roomId, uid, {
        timer_preset: timerPreset,
        reveal_role_on_death: revealRoleOnDeath,
        role_config: roleConfig,
        enabled_roles: enabledRoles,
        visibility,
      });
      const snapshot = engine.getClientSnapshot(roomId, uid);
      res.json({ snapshot });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  app.post('/api/rooms/:roomId/bots', requireAuth, rateLimiter.middleware('roomAdmin'), (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      const roomId = validateEntityId(req.params.roomId, 'NOT_IN_ROOM');
      const { room } = engine.requireRoomHost(roomId, uid);
      if (room.status !== 'lobby') {
        throw new MafiaError('WRONG_PHASE', 'Bots can only be added while in the lobby.');
      }
      const body = isPlainObject(req.body) ? req.body : {};
      const count = validateBotCount(body.count);
      const added = bots.addBotsToRoom(room.id, count);
      const snapshot = engine.getClientSnapshot(room.id, uid);
      res.json({ added, snapshot });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  app.post('/api/rooms/:roomId/start', requireAuth, rateLimiter.middleware('roomAdmin'), (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      const roomId = validateEntityId(req.params.roomId, 'NOT_IN_ROOM');
      engine.requireRoomHost(roomId, uid);
      engine.startGame(roomId, uid);
      const snapshot = engine.getClientSnapshot(roomId, uid);
      res.json({ snapshot });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  app.post('/api/rooms/:roomId/play-again', requireAuth, rateLimiter.middleware('roomAdmin'), (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      const roomId = validateEntityId(req.params.roomId, 'NOT_IN_ROOM');
      engine.requireRoomMember(roomId, uid);
      engine.returnToLobby(roomId, uid);
      const snapshot = engine.getClientSnapshot(roomId, uid);
      res.json({ snapshot });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  app.post('/api/rooms/:roomId/heartbeat', requireAuth, rateLimiter.middleware('gameAction'), (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      const roomId = validateEntityId(req.params.roomId, 'NOT_IN_ROOM');
      engine.requireRoomMember(roomId, uid);
      engine.heartbeat(roomId, uid, true);
      res.json({ ok: true, server_time: nowFn() });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  app.post('/api/rooms/:roomId/reaction', requireAuth, rateLimiter.middleware('reaction'), (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      const roomId = validateEntityId(req.params.roomId, 'NOT_IN_ROOM');
      const { member, members } = engine.requireRoomMember(roomId, uid);
      const body = isPlainObject(req.body) ? req.body : {};
      const { emoji, targetName } = validateReactionInput(body.emoji, body.target_name, members);
      broadcastRoomReaction(roomId, {
        room_id: roomId,
        sender_id: uid,
        sender_name: member.username,
        emoji,
        target_name: targetName,
        timestamp: nowFn(),
      });
      res.json({ ok: true });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  // Secure Server-Authoritative LiveKit Voice Token endpoint
  // Never trusts client role, channel, phase, or user_id; derives everything from req.auth.uid + engine state.
  app.post(
    '/api/rooms/:roomId/voice/token',
    requireAuth,
    rateLimiter.middleware('voiceToken'),
    async (req, res) => {
      try {
        const uid = requireVerifiedUid(req);
        const roomId = validateEntityId(req.params.roomId, 'NOT_IN_ROOM');
        const { room, member, members } = engine.requireRoomMember(roomId, uid);
        const activeGame = room.active_game_id
          ? engine.games.get(room.active_game_id) ?? null
          : null;

        const access = resolveVoiceAccess({
          room,
          members,
          game: activeGame,
          userId: uid,
        });

        const payload = await voiceService.issueVoiceToken({
          access,
          uid,
          displayName: member.username,
          avatarId: member.avatar_id,
        });

        res.json(payload);
      } catch (err) {
        handleError(req, res, err);
      }
    }
  );

  // Game action endpoints
  app.post('/api/games/:gameId/night-action', requireAuth, rateLimiter.middleware('gameAction'), (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      const gameId = validateEntityId(req.params.gameId, 'NOT_IN_ROOM');
      const { roomId } = requireGameMembership(gameId, uid);
      const body = isPlainObject(req.body) ? req.body : {};
      const action = validateNightActionInput(body.action);
      const targetId = validateEntityId(body.target_id, 'INVALID_TARGET');
      const expectedPhase = validateExpectedPhase(body.expected_phase);
      const expectedDay = validateExpectedDay(body.expected_day);
      engine.submitNightAction(gameId, uid, action, targetId, {
        phase: expectedPhase,
        day: expectedDay,
      });
      const snapshot = engine.getClientSnapshot(roomId, uid);
      res.json({ snapshot });
    } catch (err) {
      if (err instanceof MafiaError && err.code === 'WRONG_PHASE') {
        logSecurityEvent('game_action_phase_rejected', {
          action: 'night-action',
          uid: req.auth?.uid,
        });
      }
      handleError(req, res, err);
    }
  });

  app.post('/api/games/:gameId/vote', requireAuth, rateLimiter.middleware('gameAction'), (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      const gameId = validateEntityId(req.params.gameId, 'NOT_IN_ROOM');
      const { roomId } = requireGameMembership(gameId, uid);
      const body = isPlainObject(req.body) ? req.body : {};
      const targetId =
        body.target_id === null || body.target_id === undefined
          ? null
          : validateEntityId(body.target_id, 'INVALID_TARGET');
      const expectedPhase = validateExpectedPhase(body.expected_phase);
      const expectedDay = validateExpectedDay(body.expected_day);
      engine.castVote(gameId, uid, targetId, {
        phase: expectedPhase,
        day: expectedDay,
      });
      const snapshot = engine.getClientSnapshot(roomId, uid);
      res.json({ snapshot });
    } catch (err) {
      if (err instanceof MafiaError && err.code === 'WRONG_PHASE') {
        logSecurityEvent('game_action_phase_rejected', {
          action: 'vote',
          uid: req.auth?.uid,
        });
      }
      handleError(req, res, err);
    }
  });

  app.post('/api/games/:gameId/role-reveal-ready', requireAuth, rateLimiter.middleware('gameAction'), (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      const gameId = validateEntityId(req.params.gameId, 'NOT_IN_ROOM');
      const { roomId } = requireGameMembership(gameId, uid);
      engine.markRoleRevealReady(gameId, uid);
      const snapshot = engine.getClientSnapshot(roomId, uid);
      res.json({ snapshot });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  app.post('/api/games/:gameId/discussion-ready', requireAuth, rateLimiter.middleware('gameAction'), (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      const gameId = validateEntityId(req.params.gameId, 'NOT_IN_ROOM');
      const { roomId } = requireGameMembership(gameId, uid);
      engine.markDiscussionReady(gameId, uid);
      const snapshot = engine.getClientSnapshot(roomId, uid);
      res.json({ snapshot });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  app.post('/api/games/:gameId/messages', requireAuth, rateLimiter.middleware('chatMessage'), (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      const gameId = validateEntityId(req.params.gameId, 'NOT_IN_ROOM');
      requireGameMembership(gameId, uid);
      const body = isPlainObject(req.body) ? req.body : {};
      const channel = validateChatChannelInput(body.channel);
      const text = validateChatBodyInput(body.body);
      const expectedPhase = validateExpectedPhase(body.expected_phase);
      const expectedDay = validateExpectedDay(body.expected_day);
      const message = engine.sendMessage(gameId, uid, channel, text, {
        phase: expectedPhase,
        day: expectedDay,
      });
      res.json({ message });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  app.post('/api/games/:gameId/advance', requireAuth, rateLimiter.middleware('gameAdvance'), (req, res) => {
    try {
      const uid = requireVerifiedUid(req);
      const gameId = validateEntityId(req.params.gameId, 'NOT_IN_ROOM');
      const body = isPlainObject(req.body) ? req.body : {};
      const expectedPhase = validateExpectedPhase(body.expected_phase);
      engine.advancePhaseByHost(gameId, uid, expectedPhase);
      const game = engine.games.get(gameId);
      const snapshot = engine.getClientSnapshot(game?.room_id ?? null, uid);
      res.json({ snapshot });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  // Optional test-only routes hook
  if (options.registerTestRoutes) {
    options.registerTestRoutes(app);
  }

  // Return JSON 404 for unknown API paths
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API route not found.' } });
  });

  // Global fallback Express error handler — never leaks stack traces or raw internals
  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      handleError(req, res, err);
    }
  );

  // Frontend serving (Vite dev middleware in dev, dist in prod when present)
  if (mountFrontend) {
    if (!isProduction) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true, hmr: false },
        appType: 'spa',
      });
      app.get('/how-to-play', (_req, res) => {
        res.redirect(308, '/how-to-play-mafia');
      });
      app.get(['/how-to-play-mafia', '/how-to-play-mafia/'], async (req, res, next) => {
        try {
          const entryPath = path.resolve(process.cwd(), 'how-to-play-mafia.html');
          if (!fs.existsSync(entryPath)) return next();
          const rawHtml = fs.readFileSync(entryPath, 'utf8');
          const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
          res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
        } catch (err) {
          vite.ssrFixStacktrace(err as Error);
          next(err);
        }
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(process.cwd(), 'dist');
      const indexHtmlPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtmlPath)) {
        app.get('/404', (_req, res) => {
          res.status(404).sendFile(path.join(distDir, '404.html'));
        });
        app.get('/how-to-play', (_req, res) => {
          res.redirect(308, '/how-to-play-mafia');
        });
        // Match Vercel cleanUrls: one address per page
        app.get(/^\/([a-z-]+)(\.html|\/)$/, (req, res, next) => {
          const slug = req.params[0];
          if (!fs.existsSync(path.join(distDir, `${slug}.html`))) return next();
          const query = req.originalUrl.slice(req.path.length);
          res.redirect(308, (slug === 'index' ? '/' : `/${slug}`) + query);
        });
        app.use(
          express.static(distDir, { extensions: ['html'], redirect: false, dotfiles: 'ignore' })
        );
        app.get('*', (req, res) => {
          if (req.path === '/') return res.sendFile(indexHtmlPath);
          res.status(404).sendFile(path.join(distDir, '404.html'));
        });
      } else {
        app.get('/', (_req, res) => {
          res.json({ ok: true, service: 'mafia-multiplayer-backend' });
        });
      }
    }
  }

  const server = http.createServer(app);

  // Authenticated WebSocket server using manual HTTP upgrade verification
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: WS_MAX_PAYLOAD_BYTES,
    perMessageDeflate: false,
    handleProtocols: (protocols) => {
      // Echo only the application subprotocol, never the bearer.<token> entry
      if (protocols.has(WS_SUBPROTOCOL)) {
        return WS_SUBPROTOCOL;
      }
      return false;
    },
  });

  function attachAuthenticatedSocket(
    ws: WebSocket,
    verifiedUser: VerifiedFirebaseUser,
    clientIp: string
  ): void {
    const uid = verifiedUser.uid;
    let set = clientSockets.get(uid);
    if (!set) {
      set = new Set();
      clientSockets.set(uid, set);
    }

    // Cap concurrent sockets per UID to protect server memory
    if (set.size >= MAX_SOCKETS_PER_UID) {
      const oldest = set.values().next().value;
      if (oldest) {
        set.delete(oldest);
        try {
          oldest.close(1008, 'Too many concurrent sessions');
        } catch {
          // Ignore close errors
        }
      }
    }
    set.add(ws);

    let ipSet = socketsByIp.get(clientIp);
    if (!ipSet) {
      ipSet = new Set();
      socketsByIp.set(clientIp, ipSet);
    }
    ipSet.add(ws);

    socketAlive.set(ws, true);
    ws.on('pong', () => {
      socketAlive.set(ws, true);
    });

    let msgTimestamps: number[] = [];

    const activeRoom = engine.findUserActiveRoom(uid);
    if (activeRoom && engine.isRoomMember(activeRoom.id, uid)) {
      engine.heartbeat(activeRoom.id, uid, true);
      try {
        const snapshot = engine.getClientSnapshot(activeRoom.id, uid);
        ws.send(JSON.stringify({ type: 'snapshot', data: snapshot }));
      } catch {
        // Ignore if membership changed concurrently
      }
    }

    ws.on('message', (raw) => {
      const now = nowFn();
      msgTimestamps = msgTimestamps.filter((ts) => now - ts < WS_MESSAGE_WINDOW_MS);
      if (msgTimestamps.length >= WS_MAX_MESSAGES_PER_WINDOW) {
        logSecurityEvent('ws_message_flood', { uid, ip: clientIp });
        try {
          ws.close(1008, 'Message rate limit exceeded');
        } catch {
          // Ignore close errors
        }
        return;
      }
      msgTimestamps.push(now);

      try {
        const text = typeof raw === 'string' ? raw : Buffer.from(raw as Buffer).toString('utf8');
        if (text.length > WS_MAX_PAYLOAD_BYTES) {
          ws.close(1009, 'Message too large');
          return;
        }
        const msg = JSON.parse(text) as { type?: unknown };
        if (msg && typeof msg === 'object' && msg.type === 'ping') {
          // Always resolve room server-side from verified UID — never trust client-supplied roomId
          const room = engine.findUserActiveRoom(uid);
          if (room && engine.isRoomMember(room.id, uid)) {
            engine.heartbeat(room.id, uid, true);
          }
          ws.send(JSON.stringify({ type: 'pong', server_time: nowFn() }));
        }
      } catch {
        // Ignore malformed frames
      }
    });

    ws.on('close', () => {
      const s = clientSockets.get(uid);
      if (s) {
        s.delete(ws);
        if (s.size === 0) {
          clientSockets.delete(uid);
        }
      }
      const ips = socketsByIp.get(clientIp);
      if (ips) {
        ips.delete(ws);
        if (ips.size === 0) {
          socketsByIp.delete(clientIp);
        }
      }
    });
  }

  server.on('upgrade', async (req, socket, head) => {
    let pathname = '';
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      pathname = url.pathname;
    } catch {
      writeUpgradeHttpError(socket, 400, 'Bad Request');
      return;
    }

    if (pathname !== '/ws') {
      writeUpgradeHttpError(socket, 404, 'Not Found');
      return;
    }

    // 1. Validate Origin header (required in production; validated when present in non-prod tests)
    const rawOrigin = req.headers.origin;
    if (typeof rawOrigin === 'string') {
      const normalizedOrigin = rawOrigin.trim().replace(/\/$/, '');
      if (!allowedOrigins.has(normalizedOrigin) && !isSameOriginHost(normalizedOrigin, req.headers.host)) {
        logSecurityEvent('ws_origin_rejected', { origin: normalizedOrigin.slice(0, 120) });
        writeUpgradeHttpError(socket, 403, 'Forbidden');
        return;
      }
    } else if (isProduction) {
      logSecurityEvent('ws_origin_missing', { path: pathname });
      writeUpgradeHttpError(socket, 403, 'Forbidden');
      return;
    }

    // 2. Enforce global and per-IP active WebSocket caps and IP handshake rate limit
    const clientIp = extractTrustedClientIp(req);
    if (wss.clients.size >= MAX_TOTAL_SOCKETS) {
      logSecurityEvent('ws_global_cap_hit', { ip: clientIp });
      writeUpgradeHttpError(socket, 503, 'Service Unavailable');
      return;
    }
    if ((socketsByIp.get(clientIp)?.size ?? 0) >= MAX_SOCKETS_PER_IP) {
      logSecurityEvent('ws_ip_cap_hit', { ip: clientIp });
      writeUpgradeHttpError(socket, 429, 'Too Many Requests');
      return;
    }

    const ipLimit = await rateLimiter.check('wsConnect', { ip: clientIp });
    if (!ipLimit.allowed) {
      logSecurityEvent('ws_ip_rate_limited', { ip: clientIp });
      writeUpgradeHttpError(socket, 429, 'Too Many Requests', {
        'Retry-After': String(ipLimit.retryAfterSec),
      });
      return;
    }

    // 3. Extract Firebase ID token strictly from Authorization or Sec-WebSocket-Protocol
    const token = extractWebSocketToken(req);
    if (!token) {
      logSecurityEvent('ws_auth_missing', { ip: clientIp });
      writeUpgradeHttpError(socket, 401, 'Unauthorized');
      return;
    }

    // 4. Cryptographically verify Firebase ID token BEFORE completing upgrade
    let verifiedUser: VerifiedFirebaseUser;
    try {
      verifiedUser = await verifyToken(token);
    } catch (err) {
      if (err instanceof AuthVerificationError && err.status === 503) {
        writeUpgradeHttpError(socket, 503, 'Service Unavailable');
      } else {
        logSecurityEvent('ws_auth_failed', { ip: clientIp });
        writeUpgradeHttpError(socket, 401, 'Unauthorized');
      }
      return;
    }

    // 5. Enforce UID-based WebSocket rate limit (IP quota already checked in step 2)
    const uidLimit = await rateLimiter.check('wsConnect', {
      uid: verifiedUser.uid,
    });
    if (!uidLimit.allowed) {
      logSecurityEvent('ws_uid_rate_limited', { uid: verifiedUser.uid });
      writeUpgradeHttpError(socket, 429, 'Too Many Requests', {
        'Retry-After': String(uidLimit.retryAfterSec),
      });
      return;
    }

    // 6. Upgrade connection and bind exclusively to verified UID
    wss.handleUpgrade(req, socket, head, (ws) => {
      attachAuthenticatedSocket(ws, verifiedUser, clientIp);
    });
  });

  const timersEnabled = options.enableTimers ?? true;
  let wsKeepaliveTimer: ReturnType<typeof setInterval> | null = null;
  let gameTickTimer: ReturnType<typeof setInterval> | null = null;

  if (timersEnabled) {
    // Protocol-level WebSocket keepalive + zombie socket reaping every 30s
    wsKeepaliveTimer = setInterval(() => {
      for (const client of wss.clients) {
        if (client.readyState !== WebSocket.OPEN) continue;
        if (socketAlive.get(client) === false) {
          try {
            client.terminate();
          } catch {
            // Ignore terminate errors
          }
          continue;
        }
        socketAlive.set(client, false);
        client.ping();
      }
    }, 30_000);

    // Server authoritative timer ticker (1s granularity for crisp countdowns + bots)
    gameTickTimer = setInterval(() => {
      engine.tick();
      bots.tickBots();
    }, 1000);
  }

  async function close(): Promise<void> {
    if (wsKeepaliveTimer) clearInterval(wsKeepaliveTimer);
    if (gameTickTimer) clearInterval(gameTickTimer);
    await flushPendingPersistence();
    for (const client of wss.clients) {
      try {
        client.terminate();
      } catch {
        // Ignore
      }
    }
    clientSockets.clear();
    socketsByIp.clear();
    await new Promise<void>((resolve) => wss.close(() => resolve()));
    if (server.listening) {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }
  }

  return {
    app,
    server,
    wss,
    engine,
    bots,
    rateLimiter,
    voiceService,
    database,
    flushPendingPersistence,
    close,
  };
}
