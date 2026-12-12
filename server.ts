import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { MafiaGameEngine } from './src/server/gameEngine.ts';
import { BotOrchestrator } from './src/server/botOrchestrator.ts';
import { loadPersistedState, savePersistedState } from './src/server/store.ts';
import {
  MafiaError,
  type ChatChannel,
  type GamePhase,
  type NightActionKind,
  type ReactionBroadcast,
  type TimerPreset,
} from './src/shared/types.ts';

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

const DEFAULT_ALLOWED_ORIGINS = ['https://mafiagame-mu.vercel.app'];
const DEV_ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

function buildAllowedOrigins(): Set<string> {
  const configured = [process.env.CORS_ORIGINS, process.env.FRONTEND_URL]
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

const allowedOrigins = buildAllowedOrigins();

// Track active WebSockets per userId for strictly isolated per-user state delivery
const clientSockets = new Map<string, Set<WebSocket>>();

const persisted = loadPersistedState();
const engine = new MafiaGameEngine(
  {
    onRoomUpdated: (roomId) => broadcastRoomSnapshot(roomId),
    onPersist: (state) => savePersistedState(state),
  },
  { initialState: persisted }
);
const bots = new BotOrchestrator(engine);

function sendToUser(userId: string, payload: unknown): void {
  const sockets = clientSockets.get(userId);
  if (!sockets || sockets.size === 0) return;
  const serialized = JSON.stringify(payload);
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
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
      // Ignore if member was just removed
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

function handleError(res: express.Response, err: unknown): void {
  if (err instanceof MafiaError) {
    res.status(400).json({ error: { code: err.code, message: err.message } });
    return;
  }
  const msg = err instanceof Error ? err.message : 'Unexpected server error';
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: msg } });
}

function getCallerId(req: express.Request): string {
  const headerId = req.header('x-user-id');
  if (!headerId || headerId.trim().length < 3) {
    throw new MafiaError('NOT_IN_ROOM', 'Missing session user identifier.');
  }
  return headerId.trim();
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);

  // Origin-allowlisted CORS for cross-origin Vercel frontend + preflight support
  app.use((req, res, next) => {
    const origin = req.headers.origin?.replace(/\/$/, '');
    const isAllowed = Boolean(origin && allowedOrigins.has(origin));

    if (isAllowed && origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-user-id');
      res.setHeader('Access-Control-Max-Age', '86400');
    }

    if (req.method === 'OPTIONS') {
      if (isAllowed || !origin) {
        res.sendStatus(204);
      } else {
        res.status(403).json({ error: { code: 'CORS_DENIED', message: 'Origin not allowed.' } });
      }
      return;
    }

    next();
  });

  app.use(express.json());

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, server_time: Date.now() });
  });

  // Profile & Session
  app.post('/api/profile', (req, res) => {
    try {
      const userId = getCallerId(req);
      const { username, avatar_id } = req.body as {
        username?: string;
        avatar_id?: number;
      };
      const profile = engine.upsertProfile(userId, username ?? '', Number(avatar_id ?? 0));
      res.json({ profile });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/profile', (req, res) => {
    try {
      const userId = getCallerId(req);
      const profile = engine.getProfile(userId);
      const stats = engine.getPlayerStats(userId);
      const history = engine.getPlayerHistory(userId);
      res.json({ profile, stats, history });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/leaderboard', (_req, res) => {
    res.json({ leaderboard: engine.getLeaderboard(50) });
  });

  // Active game reconnection bootstrap (§7.1 get_my_active_game)
  app.get('/api/active-game', (req, res) => {
    try {
      const userId = getCallerId(req);
      const snapshot = engine.getClientSnapshot(null, userId);
      res.json({ snapshot });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Room RPCs (§7.1)
  app.post('/api/rooms', (req, res) => {
    try {
      const userId = getCallerId(req);
      engine.checkRateLimit(userId);
      const { timer_preset, reveal_role_on_death } = req.body as {
        timer_preset?: TimerPreset;
        reveal_role_on_death?: boolean;
      };
      const room = engine.createRoom(userId, { timer_preset, reveal_role_on_death });
      const snapshot = engine.getClientSnapshot(room.id, userId);
      res.json({ room, snapshot });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/rooms/join', (req, res) => {
    try {
      const userId = getCallerId(req);
      engine.checkRateLimit(userId);
      const { code } = req.body as { code?: string };
      const room = engine.joinRoom(userId, code ?? '');
      const snapshot = engine.getClientSnapshot(room.id, userId);
      res.json({ room, snapshot });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/rooms/:roomId/leave', (req, res) => {
    try {
      const userId = getCallerId(req);
      engine.leaveRoom(req.params.roomId, userId);
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/rooms/:roomId/ready', (req, res) => {
    try {
      const userId = getCallerId(req);
      engine.checkRateLimit(userId);
      const { is_ready } = req.body as { is_ready?: boolean };
      engine.setReady(req.params.roomId, userId, Boolean(is_ready));
      const snapshot = engine.getClientSnapshot(req.params.roomId, userId);
      res.json({ snapshot });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/rooms/:roomId/kick', (req, res) => {
    try {
      const userId = getCallerId(req);
      engine.checkRateLimit(userId);
      const { target_user_id } = req.body as { target_user_id?: string };
      engine.kickMember(req.params.roomId, userId, target_user_id ?? '');
      if (target_user_id) {
        sendToUser(target_user_id, {
          type: 'kicked',
          data: { room_id: req.params.roomId },
        });
      }
      const snapshot = engine.getClientSnapshot(req.params.roomId, userId);
      res.json({ snapshot });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/rooms/:roomId/settings', (req, res) => {
    try {
      const userId = getCallerId(req);
      engine.checkRateLimit(userId);
      const { timer_preset, reveal_role_on_death } = req.body as {
        timer_preset?: TimerPreset;
        reveal_role_on_death?: boolean;
      };
      engine.updateRoomSettings(req.params.roomId, userId, {
        timer_preset,
        reveal_role_on_death,
      });
      const snapshot = engine.getClientSnapshot(req.params.roomId, userId);
      res.json({ snapshot });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/rooms/:roomId/bots', (req, res) => {
    try {
      const userId = getCallerId(req);
      const room = engine.rooms.get(req.params.roomId);
      if (!room) throw new MafiaError('ROOM_NOT_FOUND');
      if (room.host_user_id !== userId) throw new MafiaError('NOT_HOST');
      const { count } = req.body as { count?: number };
      const added = bots.addBotsToRoom(room.id, Math.max(1, Math.min(14, Number(count ?? 1))));
      const snapshot = engine.getClientSnapshot(room.id, userId);
      res.json({ added, snapshot });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/rooms/:roomId/start', (req, res) => {
    try {
      const userId = getCallerId(req);
      engine.checkRateLimit(userId);
      engine.startGame(req.params.roomId, userId);
      const snapshot = engine.getClientSnapshot(req.params.roomId, userId);
      res.json({ snapshot });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/rooms/:roomId/play-again', (req, res) => {
    try {
      const userId = getCallerId(req);
      engine.returnToLobby(req.params.roomId, userId);
      const snapshot = engine.getClientSnapshot(req.params.roomId, userId);
      res.json({ snapshot });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/rooms/:roomId/heartbeat', (req, res) => {
    try {
      const userId = getCallerId(req);
      engine.heartbeat(req.params.roomId, userId, true);
      res.json({ ok: true, server_time: Date.now() });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/rooms/:roomId/reaction', (req, res) => {
    try {
      const userId = getCallerId(req);
      engine.checkRateLimit(userId);
      const profile = engine.getProfile(userId);
      const { emoji, target_name } = req.body as {
        emoji?: string;
        target_name?: string;
      };
      if (!emoji) throw new MafiaError('INVALID_TARGET');
      broadcastRoomReaction(req.params.roomId, {
        room_id: req.params.roomId,
        sender_id: userId,
        sender_name: profile?.username ?? 'Player',
        emoji: emoji.slice(0, 8),
        target_name: target_name?.slice(0, 24),
        timestamp: Date.now(),
      });
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Game RPCs (§7.1)
  app.post('/api/games/:gameId/night-action', (req, res) => {
    try {
      const userId = getCallerId(req);
      engine.checkRateLimit(userId);
      const { action, target_id } = req.body as {
        action?: NightActionKind;
        target_id?: string;
      };
      engine.submitNightAction(
        req.params.gameId,
        userId,
        action as NightActionKind,
        target_id ?? ''
      );
      const game = engine.games.get(req.params.gameId);
      const snapshot = engine.getClientSnapshot(game?.room_id ?? null, userId);
      res.json({ snapshot });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/games/:gameId/vote', (req, res) => {
    try {
      const userId = getCallerId(req);
      engine.checkRateLimit(userId);
      const { target_id } = req.body as { target_id?: string | null };
      engine.castVote(req.params.gameId, userId, target_id ?? null);
      const game = engine.games.get(req.params.gameId);
      const snapshot = engine.getClientSnapshot(game?.room_id ?? null, userId);
      res.json({ snapshot });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/games/:gameId/discussion-ready', (req, res) => {
    try {
      const userId = getCallerId(req);
      engine.checkRateLimit(userId);
      engine.markDiscussionReady(req.params.gameId, userId);
      const game = engine.games.get(req.params.gameId);
      const snapshot = engine.getClientSnapshot(game?.room_id ?? null, userId);
      res.json({ snapshot });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/games/:gameId/messages', (req, res) => {
    try {
      const userId = getCallerId(req);
      engine.checkRateLimit(userId);
      const { channel, body } = req.body as {
        channel?: ChatChannel;
        body?: string;
      };
      const message = engine.sendMessage(
        req.params.gameId,
        userId,
        channel as ChatChannel,
        body ?? ''
      );
      res.json({ message });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/games/:gameId/advance', (req, res) => {
    try {
      const userId = getCallerId(req);
      const { expected_phase } = req.body as { expected_phase?: GamePhase };
      engine.advancePhase(req.params.gameId, { expectedPhase: expected_phase });
      const game = engine.games.get(req.params.gameId);
      const snapshot = engine.getClientSnapshot(game?.room_id ?? null, userId);
      res.json({ snapshot });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Return JSON 404 for unknown API paths instead of falling through to SPA HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API route not found.' } });
  });

  // Frontend serving (Vite dev middleware in dev, dist in prod when present)
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    if (fs.existsSync(indexHtmlPath)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(indexHtmlPath);
      });
    } else {
      app.get('/', (_req, res) => {
        res.json({ ok: true, service: 'mafia-multiplayer-backend' });
      });
    }
  }

  const server = http.createServer(app);

  // WebSocket Realtime sync on same port (§7.2)
  const wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (ws, req) => {
    const url = new URL(req.url ?? '/ws', 'http://localhost');
    const userId = url.searchParams.get('userId')?.trim();
    if (!userId || userId.length < 3) {
      ws.close(1008, 'Missing userId');
      return;
    }

    let set = clientSockets.get(userId);
    if (!set) {
      set = new Set();
      clientSockets.set(userId, set);
    }
    set.add(ws);

    const activeRoom = engine.findUserActiveRoom(userId);
    if (activeRoom) {
      engine.heartbeat(activeRoom.id, userId, true);
      try {
        const snapshot = engine.getClientSnapshot(activeRoom.id, userId);
        ws.send(JSON.stringify({ type: 'snapshot', data: snapshot }));
      } catch {
        // Ignore
      }
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as { type?: string; roomId?: string };
        if (msg.type === 'ping') {
          const room = msg.roomId
            ? engine.rooms.get(msg.roomId)
            : engine.findUserActiveRoom(userId);
          if (room) engine.heartbeat(room.id, userId, true);
          ws.send(JSON.stringify({ type: 'pong', server_time: Date.now() }));
        }
      } catch {
        // Ignore malformed WS frames
      }
    });

    ws.on('close', () => {
      const s = clientSockets.get(userId);
      if (s) {
        s.delete(ws);
        if (s.size === 0) {
          clientSockets.delete(userId);
        }
      }
    });
  });

  // Protocol-level WebSocket keepalive every 30s for Render reverse proxy stability
  setInterval(() => {
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.ping();
      }
    }
  }, 30_000);

  // Server authoritative timer ticker (1s granularity for crisp countdowns + bots)
  setInterval(() => {
    engine.tick();
    bots.tickBots();
  }, 1000);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MAFIA server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MAFIA server:', err);
  process.exit(1);
});
