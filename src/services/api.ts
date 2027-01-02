import { auth, getFreshIdToken, waitForAuthReady } from '../firebase';
import {
  MafiaError,
  type ChatChannel,
  type ClientGameSnapshot,
  type ErrorCode,
  type GameHistoryEntry,
  type GamePhase,
  type LeaderboardEntry,
  type NightActionKind,
  type PlayerStats,
  type Profile,
  type PublicRoomSummary,
  type ReactionBroadcast,
  type RoleConfig,
  type RoomSettings,
  type RoomVisibility,
  type TimerPreset,
  type VoiceSyncEventPayload,
  type VoiceTokenResponse,
} from '../shared/types';
import { getLocalRuntime } from './localRuntime';

const USER_ID_KEY = 'mafia_user_id_v1';
const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');
const WS_SUBPROTOCOL = 'mafia-v1';
const WS_BEARER_PREFIX = 'bearer.';

let activeAuthUserId: string | null = null;

export function setActiveAuthUserId(uid: string | null): void {
  activeAuthUserId = uid;
}

export function getOrCreateSessionUserId(): string {
  if (activeAuthUserId) return activeAuthUserId;
  let id = localStorage.getItem(USER_ID_KEY);
  if (!id || id.length < 6) {
    id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `usr-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(USER_ID_KEY, id);
  }
  return id;
}

export const ERROR_MESSAGES: Record<
  | ErrorCode
  | 'AUTH_REQUIRED'
  | 'INVALID_TOKEN'
  | 'TOKEN_EXPIRED'
  | 'AUTH_UNAVAILABLE'
  | 'BACKEND_OUTDATED',
  string
> = {
  NOT_IN_ROOM: 'You are not currently in that room.',
  WRONG_PHASE: 'That action is not available in the current phase.',
  NOT_ALIVE: 'Eliminated players cannot perform this action.',
  INVALID_TARGET: 'That target is not allowed by the rules.',
  ALREADY_SUBMITTED: 'You have already submitted for this phase.',
  ROOM_FULL: 'This room has reached the 15-player maximum.',
  ROOM_NOT_FOUND: 'No room was found with that 6-character code.',
  NOT_HOST: 'Only the room host can perform that action.',
  RATE_LIMITED: 'Slow down — too many actions in a short time.',
  NOT_ENOUGH_PLAYERS: 'You need between 5 and 15 players to begin.',
  NOT_ALL_READY: 'All players must mark themselves ready first.',
  INVALID_USERNAME: 'Please choose a name between 2 and 20 characters.',
  ALREADY_IN_ROOM: 'You are already in this room.',
  INVALID_CHANNEL: 'You do not have access to post in that channel.',
  INVALID_ROLE_CONFIG: 'Role configuration does not meet the limits for the current player count.',
  AUTH_REQUIRED: 'Please sign in with Google to play online multiplayer.',
  INVALID_TOKEN: 'Your authentication session is invalid. Please sign in again.',
  TOKEN_EXPIRED: 'Your session expired. Please sign in again.',
  AUTH_UNAVAILABLE: 'Authentication service is temporarily unavailable.',
  BACKEND_OUTDATED:
    'The multiplayer backend needs to be redeployed with Firebase Authentication enabled.',
};

export class ApiError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

type ResolvedTransportMode = 'remote' | 'local';
type TransportMode = 'unknown' | ResolvedTransportMode;
let transportMode: TransportMode = 'unknown';
let resolvedApiBase: string = API_BASE;
let backendDatabaseConfigured = false;
let probePromise: Promise<ResolvedTransportMode> | null = null;

export function isBackendDatabaseConfigured(): boolean {
  return backendDatabaseConfigured;
}

async function probeHealthEndpoint(
  base: string,
  timeoutMs: number
): Promise<{ ok: boolean; databaseReady: boolean }> {
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(`${base}/api/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    window.clearTimeout(timeout);
    if (!res.ok) return { ok: false, databaseReady: false };
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) return { ok: false, databaseReady: false };
    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      database_configured?: boolean;
      database_schema_ready?: boolean;
    } | null;
    return {
      ok: json?.ok === true,
      databaseReady:
        json?.database_configured === true && json?.database_schema_ready !== false,
    };
  } catch {
    return { ok: false, databaseReady: false };
  }
}

function shouldPreferSameOriginApi(): boolean {
  if (!API_BASE) return true;
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host.endsWith('.run.app')
  ) {
    return true;
  }
  try {
    return new URL(API_BASE).origin === window.location.origin;
  } catch {
    return false;
  }
}

/**
 * Resolves the authoritative Express + WebSocket backend URL once:
 * - On Vercel (or any static frontend host with VITE_API_BASE_URL set), probes Render directly
 *   without issuing a spurious 404 request to Vercel's `/api/health`.
 * - On co-hosted dev/preview servers (localhost, AI Studio *.run.app), prefers same-origin `/api/health`.
 * - Falls back cleanly to the isomorphic LocalMafiaRuntime if no backend is reachable.
 */
export async function detectTransportMode(): Promise<'remote' | 'local'> {
  if (transportMode !== 'unknown') return transportMode;
  if (probePromise) return probePromise;

  probePromise = (async () => {
    if (shouldPreferSameOriginApi()) {
      const sameOrigin = await probeHealthEndpoint('', 2_500);
      if (sameOrigin.ok) {
        resolvedApiBase = '';
        backendDatabaseConfigured = sameOrigin.databaseReady;
        transportMode = 'remote';
        return 'remote';
      }
    }

    if (API_BASE) {
      const remote = await probeHealthEndpoint(API_BASE, 12_000);
      if (remote.ok) {
        resolvedApiBase = API_BASE;
        backendDatabaseConfigured = remote.databaseReady;
        transportMode = 'remote';
        return 'remote';
      }
    }

    backendDatabaseConfigured = false;
    transportMode = 'local';
    return 'local';
  })();

  return probePromise;
}

function mapLocalError(err: unknown): never {
  if (err instanceof MafiaError) {
    const mapped =
      err.code in ERROR_MESSAGES ? ERROR_MESSAGES[err.code] : err.message;
    throw new ApiError(err.code, err.message || mapped);
  }
  throw new ApiError('UNKNOWN_ERROR', err instanceof Error ? err.message : 'Request failed.');
}

interface FallbackOptions {
  /** Require signed-in Firebase user when remote backend is active */
  requireRemoteAuth?: boolean;
  /** Force local solo runtime regardless of backend availability */
  preferLocal?: boolean;
  /** Public endpoint that does not require Authorization header */
  isPublic?: boolean;
}

async function runWithFallback<T>(
  remoteCall: () => Promise<T>,
  localCall: (userId: string) => T,
  options: FallbackOptions = {}
): Promise<T> {
  const [mode, firebaseUser] = await Promise.all([
    detectTransportMode(),
    options.isPublic ? Promise.resolve(auth.currentUser) : waitForAuthReady(),
  ]);

  if (firebaseUser?.uid) {
    setActiveAuthUserId(firebaseUser.uid);
  }
  const userId = firebaseUser?.uid ?? getOrCreateSessionUserId();

  if (options.preferLocal || mode === 'local') {
    try {
      return localCall(userId);
    } catch (err) {
      mapLocalError(err);
    }
  }

  if (!options.isPublic && !firebaseUser) {
    if (options.requireRemoteAuth) {
      throw new ApiError('AUTH_REQUIRED', ERROR_MESSAGES.AUTH_REQUIRED);
    }
    try {
      return localCall(userId);
    } catch (err) {
      mapLocalError(err);
    }
  }

  return remoteCall();
}

async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; isPublic?: boolean } = {},
  isRetry = false
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (!options.isPublic) {
    const token = await getFreshIdToken(isRetry);
    if (!token) {
      throw new ApiError('AUTH_REQUIRED', ERROR_MESSAGES.AUTH_REQUIRED);
    }
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${resolvedApiBase}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = (await res.json().catch(() => ({}))) as {
    error?: { code?: string; message?: string };
  } & T;

  // Retry once with a freshly refreshed Firebase ID token if the token just expired
  if (
    res.status === 401 &&
    !options.isPublic &&
    !isRetry &&
    auth.currentUser &&
    (data.error?.code === 'TOKEN_EXPIRED' || data.error?.code === 'INVALID_TOKEN')
  ) {
    return apiRequest<T>(path, options, true);
  }

  if (!res.ok) {
    // Detect un-redeployed legacy backend still checking removed x-user-id header
    if (data.error?.message === 'Missing session user identifier.') {
      throw new ApiError('BACKEND_OUTDATED', ERROR_MESSAGES.BACKEND_OUTDATED);
    }
    const code = data.error?.code ?? 'UNKNOWN_ERROR';
    const mapped =
      code in ERROR_MESSAGES
        ? ERROR_MESSAGES[code as keyof typeof ERROR_MESSAGES]
        : data.error?.message ?? 'Request failed.';
    throw new ApiError(code, data.error?.message || mapped);
  }
  return data;
}

export const mafiaApi = {
  getProfile: () =>
    runWithFallback(
      () =>
        apiRequest<{
          profile: Profile | null;
          stats: PlayerStats;
          history: GameHistoryEntry[];
        }>('/api/profile'),
      (userId) => getLocalRuntime().getProfile(userId)
    ),

  saveProfile: (username: string, avatar_id: number) =>
    runWithFallback(
      () =>
        apiRequest<{ profile: Profile }>('/api/profile', {
          method: 'POST',
          body: { username, avatar_id },
        }),
      (userId) => getLocalRuntime().saveProfile(userId, username, avatar_id)
    ),

  getLeaderboard: () =>
    runWithFallback(
      () =>
        apiRequest<{ leaderboard: LeaderboardEntry[] }>('/api/leaderboard', {
          isPublic: true,
        }),
      () => getLocalRuntime().getLeaderboard(),
      { isPublic: true }
    ),

  getActiveGame: () =>
    runWithFallback(
      () => apiRequest<{ snapshot: ClientGameSnapshot }>('/api/active-game'),
      (userId) => getLocalRuntime().getActiveGame(userId)
    ),

  listPublicRooms: () =>
    runWithFallback(
      () => apiRequest<{ rooms: PublicRoomSummary[]; server_time: number }>('/api/rooms/public'),
      () => getLocalRuntime().listPublicRooms(),
      { requireRemoteAuth: true }
    ),

  createRoom: (
    timer_preset: TimerPreset,
    reveal_role_on_death: boolean,
    options?: {
      allowGuestLocal?: boolean;
      role_config?: RoleConfig;
      enabled_roles?: Partial<RoomSettings['enabled_roles']>;
      visibility?: RoomVisibility;
    }
  ) =>
    runWithFallback(
      () =>
        apiRequest<{ snapshot: ClientGameSnapshot }>('/api/rooms', {
          method: 'POST',
          body: {
            timer_preset,
            reveal_role_on_death,
            ...(options?.role_config ? { role_config: options.role_config } : {}),
            ...(options?.enabled_roles ? { enabled_roles: options.enabled_roles } : {}),
            ...(options?.visibility ? { visibility: options.visibility } : {}),
          },
        }),
      (userId) =>
        getLocalRuntime().createRoom(
          userId,
          timer_preset,
          reveal_role_on_death,
          options?.role_config,
          options?.visibility ?? 'private',
          options?.enabled_roles,
        ),
      { requireRemoteAuth: !options?.allowGuestLocal }
    ),

  joinRoom: (code: string) =>
    runWithFallback(
      () =>
        apiRequest<{ snapshot: ClientGameSnapshot }>('/api/rooms/join', {
          method: 'POST',
          body: { code },
        }),
      (userId) => getLocalRuntime().joinRoom(userId, code),
      { requireRemoteAuth: true }
    ),

  joinPublicRoom: (roomId: string) =>
    runWithFallback(
      () =>
        apiRequest<{ snapshot: ClientGameSnapshot }>(
          `/api/rooms/${encodeURIComponent(roomId)}/join-public`,
          { method: 'POST' }
        ),
      (userId) => getLocalRuntime().joinPublicRoom(userId, roomId),
      { requireRemoteAuth: true }
    ),

  updateRoomVisibility: (roomId: string, visibility: RoomVisibility) =>
    runWithFallback(
      () =>
        apiRequest<{ snapshot: ClientGameSnapshot }>(
          `/api/rooms/${encodeURIComponent(roomId)}/visibility`,
          {
            method: 'POST',
            body: { visibility },
          }
        ),
      (userId) => getLocalRuntime().updateRoomVisibility(userId, roomId, visibility)
    ),

  leaveRoom: (roomId: string) =>
    runWithFallback(
      () =>
        apiRequest<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(roomId)}/leave`, {
          method: 'POST',
        }),
      (userId) => getLocalRuntime().leaveRoom(userId, roomId)
    ),

  setReady: (roomId: string, is_ready: boolean) =>
    runWithFallback(
      () =>
        apiRequest<{ snapshot: ClientGameSnapshot }>(
          `/api/rooms/${encodeURIComponent(roomId)}/ready`,
          {
            method: 'POST',
            body: { is_ready },
          }
        ),
      (userId) => getLocalRuntime().setReady(userId, roomId, is_ready)
    ),

  kickMember: (roomId: string, target_user_id: string) =>
    runWithFallback(
      () =>
        apiRequest<{ snapshot: ClientGameSnapshot }>(
          `/api/rooms/${encodeURIComponent(roomId)}/kick`,
          {
            method: 'POST',
            body: { target_user_id },
          }
        ),
      (userId) => getLocalRuntime().kickMember(userId, roomId, target_user_id)
    ),

  updateSettings: (
    roomId: string,
    patch: {
      timer_preset?: TimerPreset;
      reveal_role_on_death?: boolean;
      role_config?: RoleConfig;
      enabled_roles?: Partial<RoomSettings['enabled_roles']>;
      visibility?: RoomVisibility;
    }
  ) =>
    runWithFallback(
      () =>
        apiRequest<{ snapshot: ClientGameSnapshot }>(
          `/api/rooms/${encodeURIComponent(roomId)}/settings`,
          {
            method: 'POST',
            body: patch,
          }
        ),
      (userId) => getLocalRuntime().updateSettings(userId, roomId, patch)
    ),

  addBots: (roomId: string, count: number) =>
    runWithFallback(
      () =>
        apiRequest<{ added: number; snapshot: ClientGameSnapshot }>(
          `/api/rooms/${encodeURIComponent(roomId)}/bots`,
          {
            method: 'POST',
            body: { count },
          }
        ),
      (userId) => getLocalRuntime().addBots(userId, roomId, count)
    ),

  startGame: (roomId: string) =>
    runWithFallback(
      () =>
        apiRequest<{ snapshot: ClientGameSnapshot }>(
          `/api/rooms/${encodeURIComponent(roomId)}/start`,
          {
            method: 'POST',
          }
        ),
      (userId) => getLocalRuntime().startGame(userId, roomId)
    ),

  playAgain: (roomId: string) =>
    runWithFallback(
      () =>
        apiRequest<{ snapshot: ClientGameSnapshot }>(
          `/api/rooms/${encodeURIComponent(roomId)}/play-again`,
          {
            method: 'POST',
          }
        ),
      (userId) => getLocalRuntime().playAgain(userId, roomId)
    ),

  sendReaction: (roomId: string, emoji: string, target_name?: string) =>
    runWithFallback(
      () =>
        apiRequest<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(roomId)}/reaction`, {
          method: 'POST',
          body: { emoji, target_name },
        }),
      (userId) => getLocalRuntime().sendReaction(userId, roomId, emoji, target_name)
    ),

  submitNightAction: (gameId: string, action: NightActionKind, target_id: string) =>
    runWithFallback(
      () =>
        apiRequest<{ snapshot: ClientGameSnapshot }>(
          `/api/games/${encodeURIComponent(gameId)}/night-action`,
          {
            method: 'POST',
            body: { action, target_id },
          }
        ),
      (userId) => getLocalRuntime().submitNightAction(userId, gameId, action, target_id)
    ),

  castVote: (gameId: string, target_id: string | null) =>
    runWithFallback(
      () =>
        apiRequest<{ snapshot: ClientGameSnapshot }>(
          `/api/games/${encodeURIComponent(gameId)}/vote`,
          {
            method: 'POST',
            body: { target_id },
          }
        ),
      (userId) => getLocalRuntime().castVote(userId, gameId, target_id)
    ),

  markRoleRevealReady: (gameId: string) =>
    runWithFallback(
      () =>
        apiRequest<{ snapshot: ClientGameSnapshot }>(
          `/api/games/${encodeURIComponent(gameId)}/role-reveal-ready`,
          { method: 'POST' }
        ),
      (userId) => getLocalRuntime().markRoleRevealReady(userId, gameId)
    ),

  markDiscussionReady: (gameId: string) =>
    runWithFallback(
      () =>
        apiRequest<{ snapshot: ClientGameSnapshot }>(
          `/api/games/${encodeURIComponent(gameId)}/discussion-ready`,
          { method: 'POST' }
        ),
      (userId) => getLocalRuntime().markDiscussionReady(userId, gameId)
    ),

  sendMessage: (gameId: string, channel: ChatChannel, body: string) =>
    runWithFallback(
      () =>
        apiRequest<{ message: unknown }>(
          `/api/games/${encodeURIComponent(gameId)}/messages`,
          {
            method: 'POST',
            body: { channel, body },
          }
        ),
      (userId) => getLocalRuntime().sendMessage(userId, gameId, channel, body)
    ),

  advancePhase: (gameId: string, expected_phase?: GamePhase) =>
    runWithFallback(
      () =>
        apiRequest<{ snapshot: ClientGameSnapshot }>(
          `/api/games/${encodeURIComponent(gameId)}/advance`,
          {
            method: 'POST',
            body: { expected_phase },
          }
        ),
      (userId) => getLocalRuntime().advancePhase(userId, gameId, expected_phase)
    ),

  getVoiceToken: (roomId: string) =>
    runWithFallback<VoiceTokenResponse>(
      () =>
        apiRequest<VoiceTokenResponse>(
          `/api/rooms/${encodeURIComponent(roomId)}/voice/token`,
          {
            method: 'POST',
            body: {},
          }
        ),
      () => ({
        allowed: false,
        channel_kind: 'none',
        channel_label: 'Voice Silenced',
        reason: 'VOICE_DISABLED',
        voice_revision: `local:${roomId}:disabled`,
      })
    ),
};

export interface RealtimeListeners {
  onSnapshot: (snapshot: ClientGameSnapshot) => void;
  onReaction: (reaction: ReactionBroadcast) => void;
  onKicked: () => void;
  onConnectionChange: (connected: boolean) => void;
  onVoiceSync?: (event: VoiceSyncEventPayload) => void;
}

export class MafiaRealtimeClient {
  private ws: WebSocket | null = null;
  private localUnsubscribe: (() => void) | null = null;
  private listeners: RealtimeListeners;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private closedManually = false;
  private consecutiveFailures = 0;

  constructor(listeners: RealtimeListeners) {
    this.listeners = listeners;
  }

  connect(): void {
    this.closedManually = false;
    Promise.all([detectTransportMode(), waitForAuthReady()])
      .then(([mode, firebaseUser]) => {
        if (this.closedManually) return;
        if (mode === 'local' || !firebaseUser) {
          this.connectLocal();
        } else {
          void this.openSocket();
        }
      })
      .catch(() => {
        if (!this.closedManually) this.connectLocal();
      });
  }

  private connectLocal(): void {
    const userId = auth.currentUser?.uid ?? getOrCreateSessionUserId();
    this.listeners.onConnectionChange(true);
    this.localUnsubscribe = getLocalRuntime().subscribe({
      userId,
      onSnapshot: this.listeners.onSnapshot,
      onReaction: this.listeners.onReaction,
      onKicked: this.listeners.onKicked,
    });
  }

  private async openSocket(): Promise<void> {
    if (this.closedManually) return;
    const token = await getFreshIdToken(this.consecutiveFailures > 0);
    if (this.closedManually) return;
    if (!token) {
      // Signed out while reconnecting; stay offline without sending unauthenticated WS requests
      this.listeners.onConnectionChange(false);
      return;
    }

    let wsUrl: string;
    if (resolvedApiBase) {
      const parsed = new URL(resolvedApiBase);
      const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      wsUrl = `${wsProto}//${parsed.host}/ws`;
    } else {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      wsUrl = `${proto}//${window.location.host}/ws`;
    }

    try {
      // Pass Firebase ID token via Sec-WebSocket-Protocol (never in URL query parameters)
      const ws = new WebSocket(wsUrl, [WS_SUBPROTOCOL, `${WS_BEARER_PREFIX}${token}`]);
      this.ws = ws;

      ws.onopen = () => {
        this.consecutiveFailures = 0;
        this.listeners.onConnectionChange(true);
        if (this.pingTimer) window.clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 10_000);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as {
            type: string;
            data?: unknown;
          };
          if (msg.type === 'snapshot' && msg.data) {
            this.listeners.onSnapshot(msg.data as ClientGameSnapshot);
          } else if (msg.type === 'reaction' && msg.data) {
            this.listeners.onReaction(msg.data as ReactionBroadcast);
          } else if (msg.type === 'kicked') {
            this.listeners.onKicked();
          } else if (msg.type === 'voice_sync' && msg.data) {
            this.listeners.onVoiceSync?.(msg.data as VoiceSyncEventPayload);
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        this.listeners.onConnectionChange(false);
        if (this.pingTimer) {
          window.clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        if (!this.closedManually && auth.currentUser) {
          this.consecutiveFailures += 1;
          const delay = Math.min(15_000, 1500 * Math.pow(2, this.consecutiveFailures - 1));
          this.reconnectTimer = window.setTimeout(() => {
            void this.openSocket();
          }, delay);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      this.listeners.onConnectionChange(false);
    }
  }

  disconnect(): void {
    this.closedManually = true;
    if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
    if (this.pingTimer) window.clearInterval(this.pingTimer);
    if (this.localUnsubscribe) {
      this.localUnsubscribe();
      this.localUnsubscribe = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
