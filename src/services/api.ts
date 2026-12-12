import type {
  ChatChannel,
  ClientGameSnapshot,
  ErrorCode,
  GameHistoryEntry,
  GamePhase,
  LeaderboardEntry,
  NightActionKind,
  PlayerStats,
  Profile,
  ReactionBroadcast,
  TimerPreset,
} from '../shared/types';

const USER_ID_KEY = 'mafia_user_id_v1';

export function getOrCreateSessionUserId(): string {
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

export const ERROR_MESSAGES: Record<ErrorCode, string> = {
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
};

export class ApiError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown } = {}
): Promise<T> {
  const userId = getOrCreateSessionUserId();
  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      'x-user-id': userId,
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = (await res.json().catch(() => ({}))) as {
    error?: { code?: string; message?: string };
  } & T;

  if (!res.ok) {
    const code = data.error?.code ?? 'UNKNOWN_ERROR';
    const mapped =
      code in ERROR_MESSAGES
        ? ERROR_MESSAGES[code as ErrorCode]
        : data.error?.message ?? 'Request failed.';
    throw new ApiError(code, data.error?.message || mapped);
  }
  return data;
}

export const mafiaApi = {
  getProfile: () =>
    apiRequest<{
      profile: Profile | null;
      stats: PlayerStats;
      history: GameHistoryEntry[];
    }>('/api/profile'),

  saveProfile: (username: string, avatar_id: number) =>
    apiRequest<{ profile: Profile }>('/api/profile', {
      method: 'POST',
      body: { username, avatar_id },
    }),

  getLeaderboard: () =>
    apiRequest<{ leaderboard: LeaderboardEntry[] }>('/api/leaderboard'),

  getActiveGame: () =>
    apiRequest<{ snapshot: ClientGameSnapshot }>('/api/active-game'),

  createRoom: (timer_preset: TimerPreset, reveal_role_on_death: boolean) =>
    apiRequest<{ snapshot: ClientGameSnapshot }>('/api/rooms', {
      method: 'POST',
      body: { timer_preset, reveal_role_on_death },
    }),

  joinRoom: (code: string) =>
    apiRequest<{ snapshot: ClientGameSnapshot }>('/api/rooms/join', {
      method: 'POST',
      body: { code },
    }),

  leaveRoom: (roomId: string) =>
    apiRequest<{ ok: boolean }>(`/api/rooms/${roomId}/leave`, { method: 'POST' }),

  setReady: (roomId: string, is_ready: boolean) =>
    apiRequest<{ snapshot: ClientGameSnapshot }>(`/api/rooms/${roomId}/ready`, {
      method: 'POST',
      body: { is_ready },
    }),

  kickMember: (roomId: string, target_user_id: string) =>
    apiRequest<{ snapshot: ClientGameSnapshot }>(`/api/rooms/${roomId}/kick`, {
      method: 'POST',
      body: { target_user_id },
    }),

  updateSettings: (
    roomId: string,
    patch: { timer_preset?: TimerPreset; reveal_role_on_death?: boolean }
  ) =>
    apiRequest<{ snapshot: ClientGameSnapshot }>(`/api/rooms/${roomId}/settings`, {
      method: 'POST',
      body: patch,
    }),

  addBots: (roomId: string, count: number) =>
    apiRequest<{ added: number; snapshot: ClientGameSnapshot }>(
      `/api/rooms/${roomId}/bots`,
      {
        method: 'POST',
        body: { count },
      }
    ),

  startGame: (roomId: string) =>
    apiRequest<{ snapshot: ClientGameSnapshot }>(`/api/rooms/${roomId}/start`, {
      method: 'POST',
    }),

  playAgain: (roomId: string) =>
    apiRequest<{ snapshot: ClientGameSnapshot }>(`/api/rooms/${roomId}/play-again`, {
      method: 'POST',
    }),

  sendReaction: (roomId: string, emoji: string, target_name?: string) =>
    apiRequest<{ ok: boolean }>(`/api/rooms/${roomId}/reaction`, {
      method: 'POST',
      body: { emoji, target_name },
    }),

  submitNightAction: (gameId: string, action: NightActionKind, target_id: string) =>
    apiRequest<{ snapshot: ClientGameSnapshot }>(
      `/api/games/${gameId}/night-action`,
      {
        method: 'POST',
        body: { action, target_id },
      }
    ),

  castVote: (gameId: string, target_id: string | null) =>
    apiRequest<{ snapshot: ClientGameSnapshot }>(`/api/games/${gameId}/vote`, {
      method: 'POST',
      body: { target_id },
    }),

  markDiscussionReady: (gameId: string) =>
    apiRequest<{ snapshot: ClientGameSnapshot }>(
      `/api/games/${gameId}/discussion-ready`,
      { method: 'POST' }
    ),

  sendMessage: (gameId: string, channel: ChatChannel, body: string) =>
    apiRequest<{ message: unknown }>(`/api/games/${gameId}/messages`, {
      method: 'POST',
      body: { channel, body },
    }),

  advancePhase: (gameId: string, expected_phase?: GamePhase) =>
    apiRequest<{ snapshot: ClientGameSnapshot }>(`/api/games/${gameId}/advance`, {
      method: 'POST',
      body: { expected_phase },
    }),
};

export interface RealtimeListeners {
  onSnapshot: (snapshot: ClientGameSnapshot) => void;
  onReaction: (reaction: ReactionBroadcast) => void;
  onKicked: () => void;
  onConnectionChange: (connected: boolean) => void;
}

export class MafiaRealtimeClient {
  private ws: WebSocket | null = null;
  private listeners: RealtimeListeners;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private closedManually = false;

  constructor(listeners: RealtimeListeners) {
    this.listeners = listeners;
  }

  connect(): void {
    this.closedManually = false;
    this.openSocket();
  }

  private openSocket(): void {
    if (this.closedManually) return;
    const userId = getOrCreateSessionUserId();
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws?userId=${encodeURIComponent(userId)}`;

    try {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onopen = () => {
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
        if (!this.closedManually) {
          this.reconnectTimer = window.setTimeout(() => this.openSocket(), 2000);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      this.listeners.onConnectionChange(false);
      this.reconnectTimer = window.setTimeout(() => this.openSocket(), 2500);
    }
  }

  disconnect(): void {
    this.closedManually = true;
    if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
    if (this.pingTimer) window.clearInterval(this.pingTimer);
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
