import { MafiaGameEngine, type PersistedState } from '../server/gameEngine';
import { BotOrchestrator } from '../server/botOrchestrator';
import {
  MafiaError,
  type ChatChannel,
  type ClientGameSnapshot,
  type GameHistoryEntry,
  type GamePhase,
  type LeaderboardEntry,
  type NightActionKind,
  type PlayerStats,
  type Profile,
  type ReactionBroadcast,
  type TimerPreset,
} from '../shared/types';

const STORAGE_KEY = 'mafia_local_store_v1';

function createSeededState(): PersistedState {
  const now = new Date().toISOString();
  return {
    profiles: {
      'seed-1': { id: 'seed-1', username: 'Don Valerio', avatar_id: 0, created_at: now },
      'seed-2': { id: 'seed-2', username: 'Inspector Reed', avatar_id: 2, created_at: now },
      'seed-3': { id: 'seed-3', username: 'Clara Bellini', avatar_id: 5, created_at: now },
      'seed-4': { id: 'seed-4', username: 'Dr. Moreau', avatar_id: 3, created_at: now },
      'seed-5': { id: 'seed-5', username: 'Sora Kurosawa', avatar_id: 7, created_at: now },
      'seed-6': { id: 'seed-6', username: 'Silvio Marchetti', avatar_id: 1, created_at: now },
    },
    stats: {
      'seed-1': {
        user_id: 'seed-1',
        games_played: 24,
        wins: 17,
        wins_as_mafia: 9,
        wins_as_town: 8,
        kills: 14,
        correct_votes: 11,
      },
      'seed-2': {
        user_id: 'seed-2',
        games_played: 21,
        wins: 14,
        wins_as_mafia: 4,
        wins_as_town: 10,
        kills: 5,
        correct_votes: 18,
      },
      'seed-3': {
        user_id: 'seed-3',
        games_played: 18,
        wins: 11,
        wins_as_mafia: 5,
        wins_as_town: 6,
        kills: 7,
        correct_votes: 9,
      },
      'seed-4': {
        user_id: 'seed-4',
        games_played: 15,
        wins: 9,
        wins_as_mafia: 2,
        wins_as_town: 7,
        kills: 3,
        correct_votes: 10,
      },
      'seed-5': {
        user_id: 'seed-5',
        games_played: 12,
        wins: 7,
        wins_as_mafia: 3,
        wins_as_town: 4,
        kills: 4,
        correct_votes: 8,
      },
      'seed-6': {
        user_id: 'seed-6',
        games_played: 10,
        wins: 5,
        wins_as_mafia: 3,
        wins_as_town: 2,
        kills: 5,
        correct_votes: 4,
      },
    },
    history: [],
  };
}

function loadLocalStore(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed && parsed.profiles && parsed.stats) {
        return parsed;
      }
    }
  } catch {
    // Fall back to seeded state
  }
  return createSeededState();
}

function saveLocalStore(state: PersistedState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export interface LocalSubscriber {
  userId: string;
  onSnapshot: (snapshot: ClientGameSnapshot) => void;
  onReaction: (reaction: ReactionBroadcast) => void;
  onKicked: () => void;
}

class LocalMafiaRuntime {
  private engine: MafiaGameEngine;
  private bots: BotOrchestrator;
  private subscribers = new Set<LocalSubscriber>();
  private tickTimer: number | null = null;

  constructor() {
    this.engine = new MafiaGameEngine(
      {
        onRoomUpdated: (roomId) => this.emitRoom(roomId),
        onPersist: (state) => saveLocalStore(state),
      },
      { initialState: loadLocalStore() }
    );
    this.bots = new BotOrchestrator(this.engine);
  }

  private ensureTicker(): void {
    if (this.tickTimer !== null || typeof window === 'undefined') return;
    this.tickTimer = window.setInterval(() => {
      for (const sub of this.subscribers) {
        const activeRoom = this.engine.findUserActiveRoom(sub.userId);
        if (activeRoom) {
          this.engine.heartbeat(activeRoom.id, sub.userId, true);
        }
      }
      this.engine.tick();
      this.bots.tickBots();
    }, 1000);
  }

  subscribe(sub: LocalSubscriber): () => void {
    this.ensureTicker();
    this.subscribers.add(sub);
    try {
      const snap = this.engine.getClientSnapshot(null, sub.userId);
      sub.onSnapshot(snap);
    } catch {
      // Ignore
    }
    return () => {
      this.subscribers.delete(sub);
    };
  }

  private emitRoom(roomId: string): void {
    for (const sub of this.subscribers) {
      try {
        const snap = this.engine.getClientSnapshot(roomId, sub.userId);
        sub.onSnapshot(snap);
      } catch {
        // Subscriber is not in this room
      }
    }
  }

  getProfile(userId: string): {
    profile: Profile | null;
    stats: PlayerStats;
    history: GameHistoryEntry[];
  } {
    return {
      profile: this.engine.getProfile(userId),
      stats: this.engine.getPlayerStats(userId),
      history: this.engine.getPlayerHistory(userId),
    };
  }

  saveProfile(userId: string, username: string, avatarId: number): { profile: Profile } {
    return { profile: this.engine.upsertProfile(userId, username, avatarId) };
  }

  getLeaderboard(): { leaderboard: LeaderboardEntry[] } {
    return { leaderboard: this.engine.getLeaderboard(50) };
  }

  getActiveGame(userId: string): { snapshot: ClientGameSnapshot } {
    this.ensureTicker();
    return { snapshot: this.engine.getClientSnapshot(null, userId) };
  }

  createRoom(
    userId: string,
    timerPreset: TimerPreset,
    revealRoleOnDeath: boolean
  ): { snapshot: ClientGameSnapshot } {
    this.ensureTicker();
    const room = this.engine.createRoom(userId, {
      timer_preset: timerPreset,
      reveal_role_on_death: revealRoleOnDeath,
    });
    return { snapshot: this.engine.getClientSnapshot(room.id, userId) };
  }

  joinRoom(userId: string, code: string): { snapshot: ClientGameSnapshot } {
    this.ensureTicker();
    const room = this.engine.joinRoom(userId, code);
    return { snapshot: this.engine.getClientSnapshot(room.id, userId) };
  }

  leaveRoom(userId: string, roomId: string): { ok: boolean } {
    this.engine.leaveRoom(roomId, userId);
    return { ok: true };
  }

  setReady(userId: string, roomId: string, isReady: boolean): { snapshot: ClientGameSnapshot } {
    this.engine.setReady(roomId, userId, isReady);
    return { snapshot: this.engine.getClientSnapshot(roomId, userId) };
  }

  kickMember(
    userId: string,
    roomId: string,
    targetUserId: string
  ): { snapshot: ClientGameSnapshot } {
    this.engine.kickMember(roomId, userId, targetUserId);
    for (const sub of this.subscribers) {
      if (sub.userId === targetUserId) sub.onKicked();
    }
    return { snapshot: this.engine.getClientSnapshot(roomId, userId) };
  }

  updateSettings(
    userId: string,
    roomId: string,
    patch: { timer_preset?: TimerPreset; reveal_role_on_death?: boolean }
  ): { snapshot: ClientGameSnapshot } {
    this.engine.updateRoomSettings(roomId, userId, patch);
    return { snapshot: this.engine.getClientSnapshot(roomId, userId) };
  }

  addBots(
    userId: string,
    roomId: string,
    count: number
  ): { added: number; snapshot: ClientGameSnapshot } {
    const room = this.engine.rooms.get(roomId);
    if (!room) throw new MafiaError('ROOM_NOT_FOUND');
    if (room.host_user_id !== userId) throw new MafiaError('NOT_HOST');
    const added = this.bots.addBotsToRoom(room.id, Math.max(1, Math.min(14, count)));
    return { added, snapshot: this.engine.getClientSnapshot(room.id, userId) };
  }

  startGame(userId: string, roomId: string): { snapshot: ClientGameSnapshot } {
    this.ensureTicker();
    this.engine.startGame(roomId, userId);
    return { snapshot: this.engine.getClientSnapshot(roomId, userId) };
  }

  playAgain(userId: string, roomId: string): { snapshot: ClientGameSnapshot } {
    this.engine.returnToLobby(roomId, userId);
    return { snapshot: this.engine.getClientSnapshot(roomId, userId) };
  }

  sendReaction(
    userId: string,
    roomId: string,
    emoji: string,
    targetName?: string
  ): { ok: boolean } {
    const profile = this.engine.getProfile(userId);
    const reaction: ReactionBroadcast = {
      room_id: roomId,
      sender_id: userId,
      sender_name: profile?.username ?? 'Player',
      emoji: emoji.slice(0, 8),
      target_name: targetName?.slice(0, 24),
      timestamp: Date.now(),
    };
    for (const sub of this.subscribers) {
      sub.onReaction(reaction);
    }
    return { ok: true };
  }

  submitNightAction(
    userId: string,
    gameId: string,
    action: NightActionKind,
    targetId: string
  ): { snapshot: ClientGameSnapshot } {
    this.engine.submitNightAction(gameId, userId, action, targetId);
    const game = this.engine.games.get(gameId);
    return { snapshot: this.engine.getClientSnapshot(game?.room_id ?? null, userId) };
  }

  castVote(
    userId: string,
    gameId: string,
    targetId: string | null
  ): { snapshot: ClientGameSnapshot } {
    this.engine.castVote(gameId, userId, targetId);
    const game = this.engine.games.get(gameId);
    return { snapshot: this.engine.getClientSnapshot(game?.room_id ?? null, userId) };
  }

  markRoleRevealReady(userId: string, gameId: string): { snapshot: ClientGameSnapshot } {
    this.engine.markRoleRevealReady(gameId, userId);
    const game = this.engine.games.get(gameId);
    return { snapshot: this.engine.getClientSnapshot(game?.room_id ?? null, userId) };
  }

  markDiscussionReady(userId: string, gameId: string): { snapshot: ClientGameSnapshot } {
    this.engine.markDiscussionReady(gameId, userId);
    const game = this.engine.games.get(gameId);
    return { snapshot: this.engine.getClientSnapshot(game?.room_id ?? null, userId) };
  }

  sendMessage(
    userId: string,
    gameId: string,
    channel: ChatChannel,
    body: string
  ): { message: unknown } {
    const message = this.engine.sendMessage(gameId, userId, channel, body);
    return { message };
  }

  advancePhase(
    userId: string,
    gameId: string,
    expectedPhase?: GamePhase
  ): { snapshot: ClientGameSnapshot } {
    this.engine.advancePhase(gameId, { expectedPhase });
    const game = this.engine.games.get(gameId);
    return { snapshot: this.engine.getClientSnapshot(game?.room_id ?? null, userId) };
  }
}

let singleton: LocalMafiaRuntime | null = null;
export function getLocalRuntime(): LocalMafiaRuntime {
  if (!singleton) {
    singleton = new LocalMafiaRuntime();
  }
  return singleton;
}
