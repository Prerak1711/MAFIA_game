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
  type PublicRoomSummary,
  type ReactionBroadcast,
  type RoleConfig,
  type RoomSettings,
  type RoomVisibility,
  type TimerPreset,
} from '../shared/types';

const LEGACY_STATS_STORAGE_KEY = 'mafia_local_store_v1';
const GUEST_PROFILE_STORAGE_KEY = 'mafia_guest_profile_v1';

function loadSavedGuestProfiles(): Record<string, Profile> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(GUEST_PROFILE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<Profile> | null;
    if (
      parsed &&
      typeof parsed.id === 'string' &&
      typeof parsed.username === 'string' &&
      typeof parsed.avatar_id === 'number'
    ) {
      return {
        [parsed.id]: {
          id: parsed.id,
          username: parsed.username,
          avatar_id: parsed.avatar_id,
          is_bot: false,
          created_at:
            typeof parsed.created_at === 'string'
              ? parsed.created_at
              : new Date().toISOString(),
        },
      };
    }
  } catch {
    // Ignore storage access errors
  }
  return {};
}

function persistGuestProfile(profile: Profile): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(GUEST_PROFILE_STORAGE_KEY, JSON.stringify(profile));
    }
  } catch {
    // Ignore storage access errors
  }
}

function createEphemeralInitialState(): PersistedState {
  // Clean up any legacy localStorage stats key — permanent stats live strictly on the backend database
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LEGACY_STATS_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }

  return {
    profiles: loadSavedGuestProfiles(),
    stats: {},
    history: [],
  };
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
        // Ephemeral offline solo bot testing only — never persist stats to browser localStorage
      },
      { initialState: createEphemeralInitialState() }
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
    const profile = this.engine.upsertProfile(userId, username, avatarId);
    persistGuestProfile(profile);
    return { profile };
  }

  getLeaderboard(): { leaderboard: LeaderboardEntry[] } {
    return { leaderboard: this.engine.getLeaderboard(50) };
  }

  getActiveGame(userId: string): { snapshot: ClientGameSnapshot } {
    this.ensureTicker();
    return { snapshot: this.engine.getClientSnapshot(null, userId) };
  }

  listPublicRooms(): { rooms: PublicRoomSummary[]; server_time: number } {
    this.ensureTicker();
    return {
      rooms: this.engine.listPublicRooms(),
      server_time: Date.now(),
    };
  }

  createRoom(
    userId: string,
    timerPreset: TimerPreset,
    revealRoleOnDeath: boolean,
    roleConfig?: RoleConfig,
    visibility: RoomVisibility = 'private',
    enabledRoles?: Partial<RoomSettings['enabled_roles']>,
  ): { snapshot: ClientGameSnapshot } {
    this.ensureTicker();
    const room = this.engine.createRoom(userId, {
      timer_preset: timerPreset,
      reveal_role_on_death: revealRoleOnDeath,
      role_config: roleConfig,
      enabled_roles: enabledRoles,
      visibility,
    });
    return { snapshot: this.engine.getClientSnapshot(room.id, userId) };
  }

  joinRoom(userId: string, code: string): { snapshot: ClientGameSnapshot } {
    this.ensureTicker();
    const room = this.engine.joinRoom(userId, code);
    return { snapshot: this.engine.getClientSnapshot(room.id, userId) };
  }

  joinPublicRoom(userId: string, roomId: string): { snapshot: ClientGameSnapshot } {
    this.ensureTicker();
    const room = this.engine.joinPublicRoom(userId, roomId);
    return { snapshot: this.engine.getClientSnapshot(room.id, userId) };
  }

  updateRoomVisibility(
    userId: string,
    roomId: string,
    visibility: RoomVisibility
  ): { snapshot: ClientGameSnapshot } {
    this.engine.updateRoomVisibility(roomId, userId, visibility);
    return { snapshot: this.engine.getClientSnapshot(roomId, userId) };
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
    patch: {
      timer_preset?: TimerPreset;
      reveal_role_on_death?: boolean;
      role_config?: RoleConfig;
      enabled_roles?: Partial<RoomSettings['enabled_roles']>;
      visibility?: RoomVisibility;
    }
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
