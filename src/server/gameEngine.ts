import {
  MafiaError,
  buildRoomSettings,
  TIMER_PRESETS,
  type ChatChannel,
  type ChatMessage,
  type ClientGameSnapshot,
  type EliminationPayload,
  type GameEvent,
  type GameHistoryEntry,
  type GamePhase,
  type GamePlayerPublic,
  type JesterVictoryPayload,
  type LeaderboardEntry,
  type MatchWinner,
  type MyRolePayload,
  type NightActionKind,
  type NightResultPayload,
  type PlayerStats,
  type PrivateInvestigationResult,
  type Profile,
  type PublicRoomSummary,
  type Role,
  type RoleConfig,
  type Room,
  type RoomMember,
  type RoomSettings,
  type RoomVisibility,
  type Team,
  type TimerPreset,
  type VoteTallyEntry,
  type VoteTallyPayload,
} from '../shared/types.ts';
import {
  MIN_PLAYERS,
  MAX_PLAYERS,
  getDefaultRoleConfig,
  validateRoleConfig,
} from '../shared/roleConfig.ts';
import {
  computeActiveVoiceScopeKeys,
  getDayLivingScopeKey,
  getLobbyScopeKey,
  getNightMafiaScopeKey,
} from './voiceAccess.ts';

export { MIN_PLAYERS, MAX_PLAYERS };
export const ROOM_EXPIRY_MS = 2 * 60 * 60 * 1000; // 2 hours

function randomId(): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Cryptographically strong uniform float in [0, 1) using Web Crypto CSPRNG.
 * Used by default for room code generation and role deck shuffling.
 */
export function secureRandomFloat(): number {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return buf[0] / 0x100000000;
  }
  return Math.random();
}

// Unambiguous room-code alphabet from §5.7 (no 0/O/1/I)
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface RoleDistribution {
  mafia_team: number;
  godfather: number;
  mafia: number;
  detective: number;
  doctor: number;
  jester: number;
  civilian: number;
}

/**
 * Authoritative role distribution for N = 5..15.
 * Uses the host's validated custom RoleConfig when provided, or the balanced
 * default from the Role Restriction Table. Godfather takes 1 Mafia slot when
 * total Mafia >= 2. When enabled_roles.jester is true, exactly 1 Jester replaces
 * 1 Civilian without exceeding player limits or Mafia balance restrictions.
 */
export function getRoleDistribution(
  playerCount: number,
  customConfig?: RoleConfig,
  enabledRoles?: Partial<RoomSettings['enabled_roles']>,
): RoleDistribution {
  if (playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
    throw new MafiaError(
      'NOT_ENOUGH_PLAYERS',
      `Player count must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}`,
    );
  }
  const config = customConfig ?? getDefaultRoleConfig(playerCount);
  const validation = validateRoleConfig(playerCount, config);
  if (!validation.valid) {
    throw new MafiaError('INVALID_ROLE_CONFIG', validation.errors[0]);
  }
  const jesterCount = enabledRoles?.jester ? 1 : 0;
  if (jesterCount > validation.citizens) {
    throw new MafiaError(
      'INVALID_ROLE_CONFIG',
      'Not enough Civilian slots available to enable the Jester role.',
    );
  }
  const mafiaTeam = config.mafia;
  const godfather = mafiaTeam >= 2 ? 1 : 0;
  const plainMafia = mafiaTeam - godfather;
  return {
    mafia_team: mafiaTeam,
    godfather,
    mafia: plainMafia,
    detective: config.detective,
    doctor: config.doctor,
    jester: jesterCount,
    civilian: validation.citizens - jesterCount,
  };
}

export function buildRoleDeck(
  playerCount: number,
  customConfig?: RoleConfig,
  enabledRoles?: Partial<RoomSettings['enabled_roles']>,
): Role[] {
  const dist = getRoleDistribution(playerCount, customConfig, enabledRoles);
  const deck: Role[] = [];
  for (let i = 0; i < dist.godfather; i++) deck.push('godfather');
  for (let i = 0; i < dist.mafia; i++) deck.push('mafia');
  for (let i = 0; i < dist.detective; i++) deck.push('detective');
  for (let i = 0; i < dist.doctor; i++) deck.push('doctor');
  for (let i = 0; i < dist.jester; i++) deck.push('jester');
  for (let i = 0; i < dist.civilian; i++) deck.push('civilian');
  return deck;
}

export function roleToTeam(role: Role): Team {
  if (role === 'mafia' || role === 'godfather') return 'mafia';
  if (role === 'jester') return 'neutral';
  return 'town';
}

export function generateRoomCode(rng: () => number = secureRandomFloat): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    const idx = Math.floor(rng() * ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET[idx];
  }
  return code;
}

export function shuffleArray<T>(items: T[], rng: () => number = secureRandomFloat): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

interface SecretPlayerRole {
  user_id: string;
  role: Role;
  team: Team;
}

interface NightActionRecord {
  day: number;
  actor_id: string;
  action: NightActionKind;
  target_id: string;
  created_at: string;
}

export interface DoctorState {
  doctor_id: string;
  last_protected_id: string | null;
}

export interface InternalGame {
  id: string;
  room_id: string;
  phase: GamePhase;
  phase_ends_at: number;
  day_number: number;
  status: 'playing' | 'finished' | 'abandoned';
  winner: MatchWinner | null;
  jester_winner_user_id: string | null;
  jester_enabled: boolean;
  started_at: string;
  ended_at: string | null;
  players: GamePlayerPublic[];
  events: GameEvent[];
  // SECRET SERVER-ONLY FIELDS
  roles: Record<string, SecretPlayerRole>;
  night_actions: Record<string, NightActionRecord>; // keyed by `${day}:${actor_id}`
  votes: Record<string, string | null>; // current day votes keyed by voter_id; null = skip
  private_results: PrivateInvestigationResult[];
  doctor_states: Record<string, DoctorState>;
  role_config_snapshot: RoleConfig;
  messages: ChatMessage[];
  role_reveal_ready_user_ids: string[];
  discussion_ready_user_ids: string[];
  kill_credits: Record<string, number>;
  correct_vote_credits: Record<string, number>;
}

export interface PersistedState {
  profiles: Record<string, Profile>;
  stats: Record<string, PlayerStats>;
  history: GameHistoryEntry[];
}

export type VoiceLifecycleEvent =
  | {
      type: 'member_removed';
      roomId: string;
      userId: string;
      activeScopeKeys: string[];
      roomClosed: boolean;
    }
  | {
      type: 'player_eliminated';
      roomId: string;
      gameId: string;
      userId: string;
      scopeKeysToEvict: string[];
    }
  | {
      type: 'phase_changed';
      roomId: string;
      closedScopeKeys: string[];
      nextPhase: GamePhase;
    };

export interface CompletedMatchPlayerEvent {
  user_id: string;
  username: string;
  avatar_id: number;
  role: Role;
  team: Team;
  survived: boolean;
  won: boolean;
  kills: number;
  correct_votes: number;
}

export interface CompletedMatchEvent {
  match_id: string;
  room_id: string;
  room_code: string;
  winner_team: MatchWinner;
  jester_enabled: boolean;
  jester_winner_user_id: string | null;
  jester_won: boolean;
  days_played: number;
  player_count: number;
  human_count: number;
  mafia_count: number;
  doctor_count: number;
  detective_count: number;
  started_at: string;
  ended_at: string;
  players: CompletedMatchPlayerEvent[];
}

export interface EngineCallbacks {
  onRoomUpdated?: (roomId: string) => void;
  onPersist?: (state: PersistedState) => void;
  onVoiceLifecycleEvent?: (event: VoiceLifecycleEvent) => void;
  onMatchCompleted?: (event: CompletedMatchEvent) => void;
}

export class MafiaGameEngine {
  profiles = new Map<string, Profile>();
  rooms = new Map<string, Room>();
  roomMembers = new Map<string, RoomMember[]>();
  games = new Map<string, InternalGame>();
  stats = new Map<string, PlayerStats>();
  history: GameHistoryEntry[] = [];

  private rateLimitBuckets = new Map<string, number[]>();
  private failedJoinBuckets = new Map<string, number[]>();
  private advancingGames = new Set<string>();
  private joiningRooms = new Set<string>();
  private customRoleConfigRooms = new Set<string>();
  private roomExpiryMs: number;
  private lastBucketPruneMs = 0;
  private callbacks: EngineCallbacks;
  private nowFn: () => number;
  private rng: () => number;

  constructor(
    callbacks: EngineCallbacks = {},
    options: {
      now?: () => number;
      rng?: () => number;
      initialState?: PersistedState;
      roomExpiryMs?: number;
    } = {}
  ) {
    this.callbacks = callbacks;
    this.nowFn = options.now ?? (() => Date.now());
    this.rng = options.rng ?? secureRandomFloat;
    this.roomExpiryMs = options.roomExpiryMs ?? ROOM_EXPIRY_MS;

    if (options.initialState) {
      for (const p of Object.values(options.initialState.profiles ?? {})) {
        this.profiles.set(p.id, p);
      }
      for (const s of Object.values(options.initialState.stats ?? {})) {
        this.stats.set(s.user_id, s);
      }
      this.history = [...(options.initialState.history ?? [])];
    }
  }

  exportPersistedState(): PersistedState {
    const profilesObj: Record<string, Profile> = {};
    for (const [k, v] of this.profiles.entries()) {
      if (!v.is_bot) profilesObj[k] = v;
    }
    const statsObj: Record<string, PlayerStats> = {};
    for (const [k, v] of this.stats.entries()) {
      const prof = this.profiles.get(k);
      if (!prof?.is_bot) statsObj[k] = v;
    }
    return {
      profiles: profilesObj,
      stats: statsObj,
      history: this.history.slice(-250),
    };
  }

  private persist(): void {
    this.callbacks.onPersist?.(this.exportPersistedState());
  }

  private notifyRoom(roomId: string): void {
    this.callbacks.onRoomUpdated?.(roomId);
  }

  private emitVoiceLifecycle(event: VoiceLifecycleEvent): void {
    this.callbacks.onVoiceLifecycleEvent?.(event);
  }

  // Rate limit: max 10 RPC calls / 10 s per user (§5.7)
  checkRateLimit(userId: string, maxCalls = 10, windowMs = 10_000): void {
    const profile = this.profiles.get(userId);
    if (profile?.is_bot) return;
    const now = this.nowFn();
    const bucket = (this.rateLimitBuckets.get(userId) ?? []).filter(
      (ts) => now - ts < windowMs
    );
    if (bucket.length >= maxCalls) {
      throw new MafiaError('RATE_LIMITED', 'Too many actions. Please wait a moment.');
    }
    bucket.push(now);
    this.rateLimitBuckets.set(userId, bucket);
  }

  private recordFailedJoin(userId: string): void {
    const now = this.nowFn();
    const bucket = (this.failedJoinBuckets.get(userId) ?? []).filter(
      (ts) => now - ts < 60_000
    );
    bucket.push(now);
    this.failedJoinBuckets.set(userId, bucket);
  }

  private checkJoinThrottle(userId: string): void {
    const now = this.nowFn();
    const bucket = (this.failedJoinBuckets.get(userId) ?? []).filter(
      (ts) => now - ts < 60_000
    );
    if (bucket.length >= 10) {
      throw new MafiaError(
        'RATE_LIMITED',
        'Too many failed room code attempts. Please wait a minute.'
      );
    }
  }

  upsertProfile(
    userId: string,
    username: string,
    avatarId: number,
    isBot = false
  ): Profile {
    const cleaned = username.trim().slice(0, 20);
    if (cleaned.length < 2) {
      throw new MafiaError('INVALID_USERNAME', 'Username must be at least 2 characters.');
    }
    const clampedAvatar = Math.max(0, Math.min(11, Math.floor(avatarId)));
    const existing = this.profiles.get(userId);
    const profile: Profile = {
      id: userId,
      username: cleaned,
      avatar_id: clampedAvatar,
      is_bot: isBot,
      created_at: existing?.created_at ?? new Date(this.nowFn()).toISOString(),
    };
    this.profiles.set(userId, profile);
    if (!this.stats.has(userId) && !isBot) {
      this.stats.set(userId, {
        user_id: userId,
        games_played: 0,
        wins: 0,
        wins_as_mafia: 0,
        wins_as_town: 0,
        wins_as_jester: 0,
        kills: 0,
        correct_votes: 0,
      });
    }

    // Update name/avatar in any room member or active game player entry
    for (const [roomId, members] of this.roomMembers.entries()) {
      let changed = false;
      for (const m of members) {
        if (m.user_id === userId) {
          m.username = profile.username;
          m.avatar_id = profile.avatar_id;
          changed = true;
        }
      }
      if (changed) this.notifyRoom(roomId);
    }

    if (!isBot) this.persist();
    return profile;
  }

  getProfile(userId: string): Profile | null {
    return this.profiles.get(userId) ?? null;
  }

  getPlayerStats(userId: string): PlayerStats {
    const raw = this.stats.get(userId);
    if (!raw) {
      return {
        user_id: userId,
        games_played: 0,
        wins: 0,
        losses: 0,
        win_rate: 0,
        wins_as_mafia: 0,
        wins_as_town: 0,
        wins_as_jester: 0,
        kills: 0,
        correct_votes: 0,
      };
    }
    const losses = Math.max(0, raw.games_played - raw.wins);
    const win_rate =
      raw.games_played > 0 ? Math.round((raw.wins / raw.games_played) * 10000) / 100 : 0;
    return {
      ...raw,
      wins_as_jester: raw.wins_as_jester ?? 0,
      losses,
      win_rate,
    };
  }

  getPlayerHistory(userId: string): GameHistoryEntry[] {
    return this.history
      .filter((h) => h.user_id === userId)
      .sort((a, b) => b.ended_at.localeCompare(a.ended_at));
  }

  getLeaderboard(limit = 50): LeaderboardEntry[] {
    const entries: Array<Omit<LeaderboardEntry, 'rank'>> = [];
    for (const [userId, st] of this.stats.entries()) {
      const profile = this.profiles.get(userId);
      if (!profile || profile.is_bot) continue;
      const winRate = st.games_played > 0 ? st.wins / st.games_played : 0;
      entries.push({
        user_id: userId,
        username: profile.username,
        avatar_id: profile.avatar_id,
        games_played: st.games_played,
        wins: st.wins,
        losses: Math.max(0, st.games_played - st.wins),
        win_rate: Math.round(winRate * 1000) / 10,
      });
    }
    entries.sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.win_rate !== a.win_rate) return b.win_rate - a.win_rate;
      return b.games_played - a.games_played;
    });
    return entries.slice(0, limit).map((e, idx) => ({ ...e, rank: idx + 1 }));
  }

  findUserActiveRoom(userId: string): Room | null {
    for (const [roomId, members] of this.roomMembers.entries()) {
      if (members.some((m) => m.user_id === userId)) {
        const room = this.rooms.get(roomId);
        if (room) return room;
      }
    }
    return null;
  }

  isRoomMember(roomId: string, userId: string): boolean {
    const room = this.rooms.get(roomId);
    if (!room) return false;
    const members = this.roomMembers.get(roomId);
    if (!members) return false;
    return members.some((m) => m.user_id === userId);
  }

  isRoomHost(roomId: string, userId: string): boolean {
    const room = this.rooms.get(roomId);
    if (!room) return false;
    return room.host_user_id === userId && this.isRoomMember(roomId, userId);
  }

  /**
   * Verifies room membership uniformly without leaking whether a roomId exists.
   */
  requireRoomMember(
    roomId: string,
    userId: string
  ): { room: Room; member: RoomMember; members: RoomMember[] } {
    const room = this.rooms.get(roomId);
    const members = room ? this.roomMembers.get(roomId) ?? [] : [];
    const member = members.find((m) => m.user_id === userId);
    if (!room || !member) {
      throw new MafiaError('NOT_IN_ROOM', 'You are not a member of this room.');
    }
    return { room, member, members };
  }

  requireRoomHost(
    roomId: string,
    userId: string
  ): { room: Room; member: RoomMember; members: RoomMember[] } {
    const result = this.requireRoomMember(roomId, userId);
    if (result.room.host_user_id !== userId) {
      throw new MafiaError('NOT_HOST', 'Only the room host can perform this action.');
    }
    return result;
  }

  createRoom(
    userId: string,
    options: {
      timer_preset?: TimerPreset;
      reveal_role_on_death?: boolean;
      role_config?: RoleConfig;
      enabled_roles?: Partial<RoomSettings['enabled_roles']>;
      visibility?: RoomVisibility;
    } = {}
  ): Room {
    const profile = this.profiles.get(userId);
    if (!profile) {
      throw new MafiaError('INVALID_USERNAME', 'Create a profile first.');
    }

    if (options.role_config) {
      const check = validateRoleConfig(MIN_PLAYERS, options.role_config);
      if (!check.valid) {
        throw new MafiaError('INVALID_ROLE_CONFIG', check.errors[0]);
      }
    }

    const visibility: RoomVisibility =
      options.visibility === 'public' ? 'public' : 'private';

    // Leave any prior room cleanly
    const existing = this.findUserActiveRoom(userId);
    if (existing) {
      this.leaveRoom(existing.id, userId);
    }

    let code = generateRoomCode(this.rng);
    let attempts = 0;
    while (
      Array.from(this.rooms.values()).some((r) => r.code === code) &&
      attempts < 30
    ) {
      code = generateRoomCode(this.rng);
      attempts++;
    }

    const preset: TimerPreset =
      options.timer_preset && options.timer_preset in TIMER_PRESETS
        ? options.timer_preset
        : 'normal';
    const settings = buildRoomSettings(
      preset,
      options.reveal_role_on_death ?? true,
      options.role_config ?? getDefaultRoleConfig(MIN_PLAYERS),
      options.enabled_roles,
    );

    const room: Room = {
      id: randomId(),
      code,
      host_user_id: userId,
      visibility,
      status: 'lobby',
      settings,
      created_at: new Date(this.nowFn()).toISOString(),
      active_game_id: null,
      voice_epoch: 0,
    };

    if (options.role_config) {
      this.customRoleConfigRooms.add(room.id);
    }

    const now = this.nowFn();
    const hostMember: RoomMember = {
      room_id: room.id,
      user_id: userId,
      username: profile.username,
      avatar_id: profile.avatar_id,
      is_bot: Boolean(profile.is_bot),
      is_ready: true, // Host is implicitly ready
      is_connected: true,
      last_seen: now,
      joined_at: now,
    };

    this.rooms.set(room.id, room);
    this.roomMembers.set(room.id, [hostMember]);
    this.notifyRoom(room.id);
    return room;
  }

  private isRoomExpired(room: Room, nowMs = this.nowFn()): boolean {
    const createdMs = Date.parse(room.created_at);
    if (!Number.isFinite(createdMs)) return true;
    return nowMs - createdMs >= this.roomExpiryMs;
  }

  private hasActiveHumanMember(members: RoomMember[]): boolean {
    return members.some((m) => !m.is_bot && m.is_connected);
  }

  /**
   * Returns safe, minimal summaries for joinable public lobby rooms.
   * Never exposes room invitation codes, host UIDs, emails, member IDs, or secret role data.
   */
  listPublicRooms(): PublicRoomSummary[] {
    const now = this.nowFn();
    const summaries: PublicRoomSummary[] = [];

    for (const room of this.rooms.values()) {
      if (room.visibility !== 'public') continue;
      if (room.status !== 'lobby') continue;
      if (room.active_game_id !== null) continue;
      if (this.isRoomExpired(room, now)) continue;

      const members = this.roomMembers.get(room.id) ?? [];
      if (members.length === 0 || members.length >= MAX_PLAYERS) continue;
      if (!this.hasActiveHumanMember(members)) continue;

      const host = members.find((m) => m.user_id === room.host_user_id);
      const hostUsername =
        host?.username ?? this.profiles.get(room.host_user_id)?.username ?? 'Host';

      summaries.push({
        id: room.id,
        host_username: hostUsername,
        player_count: members.length,
        max_players: MAX_PLAYERS,
        available_seats: MAX_PLAYERS - members.length,
        created_at: room.created_at,
        timer_preset: room.settings.timer_preset,
        visibility: 'public',
      });
    }

    summaries.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return summaries;
  }

  /**
   * Joins a public lobby room strictly by room ID without exposing invitation codes.
   * Uniformly rejects private, missing, expired, or inactive rooms with ROOM_NOT_FOUND
   * so private room IDs cannot be probed or enumerated.
   */
  joinPublicRoom(userId: string, rawRoomId: string): Room {
    this.checkJoinThrottle(userId);
    const profile = this.profiles.get(userId);
    if (!profile) {
      throw new MafiaError('INVALID_USERNAME', 'Create a profile first.');
    }

    const roomId = rawRoomId.trim();
    const now = this.nowFn();
    const initialRoom = this.rooms.get(roomId);
    if (
      !initialRoom ||
      initialRoom.visibility !== 'public' ||
      this.isRoomExpired(initialRoom, now)
    ) {
      this.recordFailedJoin(userId);
      throw new MafiaError('ROOM_NOT_FOUND', 'This public room is no longer available.');
    }

    if (this.joiningRooms.has(roomId)) {
      throw new MafiaError('ROOM_FULL', 'Room capacity is updating. Please try again.');
    }

    this.joiningRooms.add(roomId);
    try {
      const room = this.rooms.get(roomId);
      if (!room || room.visibility !== 'public' || this.isRoomExpired(room, now)) {
        this.recordFailedJoin(userId);
        throw new MafiaError('ROOM_NOT_FOUND', 'This public room is no longer available.');
      }

      const members = this.roomMembers.get(room.id) ?? [];
      const existingMember = members.find((m) => m.user_id === userId);
      if (existingMember) {
        existingMember.is_connected = true;
        existingMember.last_seen = now;
        this.notifyRoom(room.id);
        return room;
      }

      if (room.status !== 'lobby' || room.active_game_id !== null) {
        throw new MafiaError('WRONG_PHASE', 'This room already started a match.');
      }
      if (!this.hasActiveHumanMember(members)) {
        this.recordFailedJoin(userId);
        throw new MafiaError('ROOM_NOT_FOUND', 'This public room is no longer available.');
      }
      if (members.length >= MAX_PLAYERS) {
        throw new MafiaError('ROOM_FULL', 'Room is full (maximum 15 players).');
      }

      // Leave any other room only AFTER validating the destination room can be joined
      const otherRoom = this.findUserActiveRoom(userId);
      if (otherRoom && otherRoom.id !== room.id) {
        this.leaveRoom(otherRoom.id, userId);
      }

      // Re-validate state and capacity atomically right before mutating members
      const refreshedRoom = this.rooms.get(roomId);
      const refreshedMembers = this.roomMembers.get(roomId) ?? [];
      if (
        !refreshedRoom ||
        refreshedRoom.visibility !== 'public' ||
        this.isRoomExpired(refreshedRoom, now) ||
        !this.hasActiveHumanMember(refreshedMembers)
      ) {
        this.recordFailedJoin(userId);
        throw new MafiaError('ROOM_NOT_FOUND', 'This public room is no longer available.');
      }
      if (refreshedRoom.status !== 'lobby' || refreshedRoom.active_game_id !== null) {
        throw new MafiaError('WRONG_PHASE', 'This room already started a match.');
      }
      if (refreshedMembers.length >= MAX_PLAYERS) {
        throw new MafiaError('ROOM_FULL', 'Room is full (maximum 15 players).');
      }

      refreshedMembers.push({
        room_id: refreshedRoom.id,
        user_id: userId,
        username: profile.username,
        avatar_id: profile.avatar_id,
        is_bot: Boolean(profile.is_bot),
        is_ready: Boolean(profile.is_bot),
        is_connected: true,
        last_seen: now,
        joined_at: now,
      });
      this.roomMembers.set(refreshedRoom.id, refreshedMembers);
      if (refreshedRoom.status === 'lobby' && !this.customRoleConfigRooms.has(refreshedRoom.id)) {
        refreshedRoom.settings.role_config = getDefaultRoleConfig(refreshedMembers.length);
      }
      this.notifyRoom(refreshedRoom.id);
      return refreshedRoom;
    } finally {
      this.joiningRooms.delete(roomId);
    }
  }

  joinRoom(userId: string, rawCode: string): Room {
    this.checkJoinThrottle(userId);
    const profile = this.profiles.get(userId);
    if (!profile) {
      throw new MafiaError('INVALID_USERNAME', 'Create a profile first.');
    }

    const now = this.nowFn();
    const code = rawCode.trim().toUpperCase();
    const room = Array.from(this.rooms.values()).find((r) => r.code === code);
    if (!room || this.isRoomExpired(room, now)) {
      this.recordFailedJoin(userId);
      throw new MafiaError('ROOM_NOT_FOUND', 'No room matches that 6-character code.');
    }

    const roomId = room.id;
    if (this.joiningRooms.has(roomId)) {
      throw new MafiaError('ROOM_FULL', 'Room capacity is updating. Please try again.');
    }

    this.joiningRooms.add(roomId);
    try {
      const currentRoom = this.rooms.get(roomId);
      if (!currentRoom || this.isRoomExpired(currentRoom, now)) {
        this.recordFailedJoin(userId);
        throw new MafiaError('ROOM_NOT_FOUND', 'No room matches that 6-character code.');
      }

      const members = this.roomMembers.get(roomId) ?? [];
      const existingMember = members.find((m) => m.user_id === userId);
      if (existingMember) {
        existingMember.is_connected = true;
        existingMember.last_seen = now;
        this.notifyRoom(roomId);
        return currentRoom;
      }

      if (currentRoom.status !== 'lobby' || currentRoom.active_game_id !== null) {
        throw new MafiaError('WRONG_PHASE', 'This room already started a match.');
      }
      if (members.length >= MAX_PLAYERS) {
        throw new MafiaError('ROOM_FULL', 'Room is full (maximum 15 players).');
      }

      // Leave any other room only AFTER validating the destination room can be joined
      const otherRoom = this.findUserActiveRoom(userId);
      if (otherRoom && otherRoom.id !== roomId) {
        this.leaveRoom(otherRoom.id, userId);
      }

      // Re-validate state and capacity atomically right before mutating members
      const refreshedRoom = this.rooms.get(roomId);
      const refreshedMembers = this.roomMembers.get(roomId) ?? [];
      if (!refreshedRoom || this.isRoomExpired(refreshedRoom, now)) {
        this.recordFailedJoin(userId);
        throw new MafiaError('ROOM_NOT_FOUND', 'No room matches that 6-character code.');
      }
      if (refreshedRoom.status !== 'lobby' || refreshedRoom.active_game_id !== null) {
        throw new MafiaError('WRONG_PHASE', 'This room already started a match.');
      }
      if (refreshedMembers.length >= MAX_PLAYERS) {
        throw new MafiaError('ROOM_FULL', 'Room is full (maximum 15 players).');
      }

      refreshedMembers.push({
        room_id: refreshedRoom.id,
        user_id: userId,
        username: profile.username,
        avatar_id: profile.avatar_id,
        is_bot: Boolean(profile.is_bot),
        is_ready: Boolean(profile.is_bot),
        is_connected: true,
        last_seen: now,
        joined_at: now,
      });
      this.roomMembers.set(refreshedRoom.id, refreshedMembers);
      if (refreshedRoom.status === 'lobby' && !this.customRoleConfigRooms.has(refreshedRoom.id)) {
        refreshedRoom.settings.role_config = getDefaultRoleConfig(refreshedMembers.length);
      }
      this.notifyRoom(refreshedRoom.id);
      return refreshedRoom;
    } finally {
      this.joiningRooms.delete(roomId);
    }
  }

  leaveRoom(roomId: string, userId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const members = this.roomMembers.get(roomId) ?? [];
    const idx = members.findIndex((m) => m.user_id === userId);
    if (idx === -1) return;

    const activeGame = room.active_game_id ? this.games.get(room.active_game_id) ?? null : null;
    const activeScopeKeys = computeActiveVoiceScopeKeys(room, activeGame);

    members.splice(idx, 1);

    // If only bots or nobody remains, clean up room
    const remainingHumans = members.filter((m) => !m.is_bot);
    if (members.length === 0 || (remainingHumans.length === 0 && room.status === 'lobby')) {
      this.roomMembers.delete(roomId);
      if (room.active_game_id) {
        this.games.delete(room.active_game_id);
      }
      this.rooms.delete(roomId);
      this.customRoleConfigRooms.delete(roomId);
      this.emitVoiceLifecycle({
        type: 'member_removed',
        roomId,
        userId,
        activeScopeKeys,
        roomClosed: true,
      });
      return;
    }

    if (room.status === 'lobby' && !this.customRoleConfigRooms.has(roomId)) {
      room.settings.role_config = getDefaultRoleConfig(members.length);
    }

    this.emitVoiceLifecycle({
      type: 'member_removed',
      roomId,
      userId,
      activeScopeKeys,
      roomClosed: false,
    });

    // Host migration (§5.6)
    if (room.host_user_id === userId) {
      const nextHost = this.selectNextHost(members);
      if (nextHost) {
        const oldHost = room.host_user_id;
        room.host_user_id = nextHost.user_id;
        nextHost.is_ready = true;
        if (room.active_game_id) {
          const game = this.games.get(room.active_game_id);
          if (game) {
            this.pushEvent(game, 'host_change', {
              old_host_id: oldHost,
              new_host_id: nextHost.user_id,
            });
          }
        }
      }
    }

    this.notifyRoom(roomId);
  }

  private selectNextHost(members: RoomMember[]): RoomMember | null {
    const connectedHumans = members
      .filter((m) => !m.is_bot && m.is_connected)
      .sort((a, b) => a.joined_at - b.joined_at);
    if (connectedHumans.length > 0) return connectedHumans[0];
    const anyHumans = members
      .filter((m) => !m.is_bot)
      .sort((a, b) => a.joined_at - b.joined_at);
    if (anyHumans.length > 0) return anyHumans[0];
    const anyMember = [...members].sort((a, b) => a.joined_at - b.joined_at);
    return anyMember[0] ?? null;
  }

  setReady(roomId: string, userId: string, ready: boolean): void {
    const room = this.rooms.get(roomId);
    if (!room) throw new MafiaError('ROOM_NOT_FOUND');
    if (room.status !== 'lobby') throw new MafiaError('WRONG_PHASE');
    const members = this.roomMembers.get(roomId) ?? [];
    const member = members.find((m) => m.user_id === userId);
    if (!member) throw new MafiaError('NOT_IN_ROOM');
    member.is_ready = member.user_id === room.host_user_id ? true : ready;
    this.notifyRoom(roomId);
  }

  kickMember(roomId: string, hostId: string, targetUserId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) throw new MafiaError('ROOM_NOT_FOUND');
    if (room.host_user_id !== hostId) throw new MafiaError('NOT_HOST');
    if (room.status !== 'lobby') throw new MafiaError('WRONG_PHASE');
    if (hostId === targetUserId) throw new MafiaError('INVALID_TARGET');
    const members = this.roomMembers.get(roomId) ?? [];
    const idx = members.findIndex((m) => m.user_id === targetUserId);
    if (idx === -1) throw new MafiaError('INVALID_TARGET');
    const activeScopeKeys = computeActiveVoiceScopeKeys(room, null);
    members.splice(idx, 1);
    if (room.status === 'lobby' && !this.customRoleConfigRooms.has(roomId)) {
      room.settings.role_config = getDefaultRoleConfig(members.length);
    }
    this.emitVoiceLifecycle({
      type: 'member_removed',
      roomId,
      userId: targetUserId,
      activeScopeKeys,
      roomClosed: false,
    });
    this.notifyRoom(roomId);
  }

  updateRoomVisibility(
    roomId: string,
    hostId: string,
    visibility: RoomVisibility
  ): Room {
    const room = this.rooms.get(roomId);
    if (!room) throw new MafiaError('ROOM_NOT_FOUND');
    if (room.host_user_id !== hostId) {
      throw new MafiaError('NOT_HOST', 'Only the room host can change room visibility.');
    }
    if (room.status !== 'lobby') {
      throw new MafiaError('WRONG_PHASE', 'Room visibility cannot be changed after the game starts.');
    }
    if (visibility !== 'public' && visibility !== 'private') {
      throw new MafiaError('INVALID_TARGET', 'Room visibility must be "public" or "private".');
    }
    room.visibility = visibility;
    this.notifyRoom(roomId);
    return room;
  }

  updateRoomSettings(
    roomId: string,
    hostId: string,
    patch: {
      timer_preset?: TimerPreset;
      reveal_role_on_death?: boolean;
      role_config?: RoleConfig;
      enabled_roles?: Partial<RoomSettings['enabled_roles']>;
      visibility?: RoomVisibility;
    }
  ): RoomSettings {
    const room = this.rooms.get(roomId);
    if (!room) throw new MafiaError('ROOM_NOT_FOUND');
    if (room.host_user_id !== hostId) throw new MafiaError('NOT_HOST');
    if (room.status !== 'lobby') throw new MafiaError('WRONG_PHASE');

    if (patch.visibility !== undefined) {
      if (patch.visibility !== 'public' && patch.visibility !== 'private') {
        throw new MafiaError('INVALID_TARGET', 'Room visibility must be "public" or "private".');
      }
      room.visibility = patch.visibility;
    }

    const members = this.roomMembers.get(roomId) ?? [];
    let nextRoleConfig = room.settings.role_config;
    if (patch.role_config) {
      const validation = validateRoleConfig(members.length, patch.role_config, {
        allowUnderMinPlayers: true,
      });
      if (!validation.valid) {
        throw new MafiaError('INVALID_ROLE_CONFIG', validation.errors[0]);
      }
      nextRoleConfig = { ...patch.role_config };
      this.customRoleConfigRooms.add(roomId);
    }

    const preset =
      patch.timer_preset && patch.timer_preset in TIMER_PRESETS
        ? patch.timer_preset
        : room.settings.timer_preset;
    const reveal =
      typeof patch.reveal_role_on_death === 'boolean'
        ? patch.reveal_role_on_death
        : room.settings.reveal_role_on_death;
    const nextEnabledRoles: RoomSettings['enabled_roles'] = {
      bodyguard:
        typeof patch.enabled_roles?.bodyguard === 'boolean'
          ? patch.enabled_roles.bodyguard
          : room.settings.enabled_roles.bodyguard,
      jester:
        typeof patch.enabled_roles?.jester === 'boolean'
          ? patch.enabled_roles.jester
          : room.settings.enabled_roles.jester,
      serial_killer:
        typeof patch.enabled_roles?.serial_killer === 'boolean'
          ? patch.enabled_roles.serial_killer
          : room.settings.enabled_roles.serial_killer,
    };

    room.settings = buildRoomSettings(preset, reveal, nextRoleConfig, nextEnabledRoles);
    this.notifyRoom(roomId);
    return room.settings;
  }

  heartbeat(roomId: string, userId: string, isConnected = true): void {
    const members = this.roomMembers.get(roomId);
    if (!members) return;
    const member = members.find((m) => m.user_id === userId);
    if (!member) return;
    const wasConnected = member.is_connected;
    member.is_connected = isConnected;
    member.last_seen = this.nowFn();

    const room = this.rooms.get(roomId);
    if (room?.active_game_id) {
      const game = this.games.get(room.active_game_id);
      const gp = game?.players.find((p) => p.user_id === userId);
      if (gp) gp.is_connected = isConnected;
    }

    if (wasConnected !== isConnected) {
      this.notifyRoom(roomId);
    }
  }

  startGame(roomId: string, hostId: string): InternalGame {
    const room = this.rooms.get(roomId);
    if (!room) throw new MafiaError('ROOM_NOT_FOUND');
    if (room.host_user_id !== hostId) throw new MafiaError('NOT_HOST');
    if (room.status !== 'lobby') throw new MafiaError('WRONG_PHASE');

    const members = this.roomMembers.get(roomId) ?? [];
    if (members.length < MIN_PLAYERS || members.length > MAX_PLAYERS) {
      throw new MafiaError(
        'NOT_ENOUGH_PLAYERS',
        `Need ${MIN_PLAYERS}–${MAX_PLAYERS} players to start.`
      );
    }

    const unready = members.filter(
      (m) => m.user_id !== room.host_user_id && !m.is_ready
    );
    if (unready.length > 0) {
      throw new MafiaError('NOT_ALL_READY', 'All players must be ready before starting.');
    }

    const roleConfig = room.settings.role_config ?? getDefaultRoleConfig(members.length);
    const roleValidation = validateRoleConfig(members.length, roleConfig);
    if (!roleValidation.valid) {
      throw new MafiaError('INVALID_ROLE_CONFIG', roleValidation.errors[0]);
    }

    const jesterEnabled = Boolean(room.settings.enabled_roles?.jester);
    const deck = shuffleArray(
      buildRoleDeck(members.length, roleConfig, { jester: jesterEnabled }),
      this.rng,
    );
    const orderedMembers = shuffleArray(members, this.rng);

    const gameId = randomId();
    const now = this.nowFn();

    const roles: Record<string, SecretPlayerRole> = {};
    const players: GamePlayerPublic[] = [];
    const doctorStates: Record<string, DoctorState> = {};

    orderedMembers.forEach((m, index) => {
      const role = deck[index];
      const team = roleToTeam(role);
      roles[m.user_id] = { user_id: m.user_id, role, team };
      if (role === 'doctor') {
        doctorStates[m.user_id] = {
          doctor_id: m.user_id,
          last_protected_id: null,
        };
      }
      players.push({
        game_id: gameId,
        user_id: m.user_id,
        username: m.username,
        avatar_id: m.avatar_id,
        is_bot: m.is_bot,
        seat: index + 1,
        is_alive: true,
        is_connected: m.is_connected,
        afk_count: 0,
        revealed_role: null,
        died_on_day: null,
      });
    });

    const game: InternalGame = {
      id: gameId,
      room_id: room.id,
      phase: 'role_reveal',
      phase_ends_at: now + room.settings.durations.role_reveal * 1000,
      day_number: 1,
      status: 'playing',
      winner: null,
      jester_winner_user_id: null,
      jester_enabled: jesterEnabled,
      started_at: new Date(now).toISOString(),
      ended_at: null,
      players,
      events: [],
      roles,
      night_actions: {},
      votes: {},
      private_results: [],
      doctor_states: doctorStates,
      role_config_snapshot: { ...roleConfig },
      messages: [],
      role_reveal_ready_user_ids: [],
      discussion_ready_user_ids: [],
      kill_credits: {},
      correct_vote_credits: {},
    };

    const previousLobbyScope = getLobbyScopeKey(room);
    room.status = 'playing';
    room.active_game_id = game.id;
    this.games.set(game.id, game);
    this.emitVoiceLifecycle({
      type: 'phase_changed',
      roomId: room.id,
      closedScopeKeys: [previousLobbyScope],
      nextPhase: 'role_reveal',
    });
    this.notifyRoom(room.id);
    return game;
  }

  returnToLobby(roomId: string, userId: string): Room {
    const room = this.rooms.get(roomId);
    if (!room) throw new MafiaError('ROOM_NOT_FOUND');
    const members = this.roomMembers.get(roomId) ?? [];
    if (!members.some((m) => m.user_id === userId)) {
      throw new MafiaError('NOT_IN_ROOM');
    }
    const previousGame = room.active_game_id ? this.games.get(room.active_game_id) ?? null : null;
    if (previousGame && previousGame.phase !== 'game_over') {
      throw new MafiaError('WRONG_PHASE', 'Cannot return to lobby mid-game.');
    }
    const previousScopes = computeActiveVoiceScopeKeys(room, previousGame);
    room.status = 'lobby';
    room.active_game_id = null;
    room.voice_epoch = (room.voice_epoch ?? 0) + 1;
    for (const m of members) {
      m.is_ready = m.user_id === room.host_user_id || m.is_bot;
    }
    this.emitVoiceLifecycle({
      type: 'phase_changed',
      roomId: room.id,
      closedScopeKeys: previousScopes,
      nextPhase: 'lobby',
    });
    this.notifyRoom(room.id);
    return room;
  }

  submitNightAction(
    gameId: string,
    actorId: string,
    action: NightActionKind,
    targetId: string,
    expected?: { phase?: GamePhase; day?: number }
  ): void {
    const game = this.games.get(gameId);
    if (!game) throw new MafiaError('ROOM_NOT_FOUND');
    if (expected?.phase && game.phase !== expected.phase) {
      throw new MafiaError('WRONG_PHASE', 'Game phase has already changed.');
    }
    if (expected?.day !== undefined && game.day_number !== expected.day) {
      throw new MafiaError('WRONG_PHASE', 'Game day has already changed.');
    }
    if (game.phase !== 'night') {
      throw new MafiaError('WRONG_PHASE', 'Night actions are only allowed at night.');
    }

    const actor = game.players.find((p) => p.user_id === actorId);
    if (!actor) throw new MafiaError('NOT_IN_ROOM');
    if (!actor.is_alive) throw new MafiaError('NOT_ALIVE');

    const actorSecret = game.roles[actorId];
    if (!actorSecret) throw new MafiaError('NOT_IN_ROOM');

    const key = `${game.day_number}:${actorId}`;
    if (game.night_actions[key]) {
      throw new MafiaError(
        'ALREADY_SUBMITTED',
        'Your night action is already locked in for tonight.'
      );
    }

    const target = game.players.find((p) => p.user_id === targetId);
    if (!target || !target.is_alive) {
      throw new MafiaError('INVALID_TARGET', 'Target must be an alive player.');
    }

    // Validate role matches action & target rules (§5.3)
    if (action === 'kill') {
      if (actorSecret.team !== 'mafia') {
        throw new MafiaError('INVALID_TARGET', 'Only Mafia members can submit a kill.');
      }
      if (game.roles[targetId]?.team === 'mafia') {
        throw new MafiaError('INVALID_TARGET', 'Mafia cannot target fellow Mafia.');
      }
    } else if (action === 'investigate') {
      if (actorSecret.role !== 'detective') {
        throw new MafiaError('INVALID_TARGET', 'Only the Detective can investigate.');
      }
      if (targetId === actorId) {
        throw new MafiaError('INVALID_TARGET', 'Detective cannot investigate themselves.');
      }
    } else if (action === 'protect') {
      if (actorSecret.role !== 'doctor') {
        throw new MafiaError('INVALID_TARGET', 'Only the Doctor can protect.');
      }
      if (targetId === actorId) {
        throw new MafiaError('INVALID_TARGET', 'Doctors cannot protect themselves.');
      }
      const docState = game.doctor_states[actorId];
      if (docState && docState.last_protected_id === targetId) {
        throw new MafiaError(
          'INVALID_TARGET',
          'Doctor cannot protect the same player two nights in a row.'
        );
      }
    } else {
      throw new MafiaError('INVALID_TARGET', 'Unknown night action.');
    }

    game.night_actions[key] = {
      day: game.day_number,
      actor_id: actorId,
      action,
      target_id: targetId,
      created_at: new Date(this.nowFn()).toISOString(),
    };
    actor.afk_count = 0;

    // Early completion when all eligible alive night actors have submitted (§5.2)
    if (this.allNightActorsSubmitted(game)) {
      this.resolveNightAndAdvance(game);
    } else {
      this.notifyRoom(game.room_id);
    }
  }

  private getEligibleNightActors(game: InternalGame): GamePlayerPublic[] {
    return game.players.filter((p) => {
      if (!p.is_alive) return false;
      const role = game.roles[p.user_id]?.role;
      return role === 'mafia' || role === 'godfather' || role === 'detective' || role === 'doctor';
    });
  }

  private allNightActorsSubmitted(game: InternalGame): boolean {
    const eligible = this.getEligibleNightActors(game);
    if (eligible.length === 0) return true;
    return eligible.every((p) => Boolean(game.night_actions[`${game.day_number}:${p.user_id}`]));
  }

  castVote(
    gameId: string,
    voterId: string,
    targetId: string | null,
    expected?: { phase?: GamePhase; day?: number }
  ): void {
    const game = this.games.get(gameId);
    if (!game) throw new MafiaError('ROOM_NOT_FOUND');
    if (expected?.phase && game.phase !== expected.phase) {
      throw new MafiaError('WRONG_PHASE', 'Game phase has already changed.');
    }
    if (expected?.day !== undefined && game.day_number !== expected.day) {
      throw new MafiaError('WRONG_PHASE', 'Game day has already changed.');
    }
    if (game.phase !== 'voting') {
      throw new MafiaError('WRONG_PHASE', 'Voting is only open during the Voting phase.');
    }

    const voter = game.players.find((p) => p.user_id === voterId);
    if (!voter) throw new MafiaError('NOT_IN_ROOM');
    if (!voter.is_alive) throw new MafiaError('NOT_ALIVE');

    if (targetId !== null) {
      const target = game.players.find((p) => p.user_id === targetId);
      if (!target || !target.is_alive) {
        throw new MafiaError('INVALID_TARGET', 'You can only vote for an alive player.');
      }
    }

    // Unique per (game, day, voter) — overwrites cleanly until phase ends (§5.4)
    game.votes[voterId] = targetId;
    voter.afk_count = 0;

    const alivePlayers = game.players.filter((p) => p.is_alive);
    const allVoted = alivePlayers.every((p) => Object.prototype.hasOwnProperty.call(game.votes, p.user_id));

    if (allVoted) {
      this.resolveVotingAndAdvance(game);
    } else {
      this.notifyRoom(game.room_id);
    }
  }

  markRoleRevealReady(gameId: string, userId: string): void {
    const game = this.games.get(gameId);
    if (!game) throw new MafiaError('ROOM_NOT_FOUND');
    if (game.phase !== 'role_reveal') throw new MafiaError('WRONG_PHASE');
    const player = game.players.find((p) => p.user_id === userId);
    if (!player) throw new MafiaError('NOT_IN_ROOM');
    if (!player.is_alive) throw new MafiaError('NOT_ALIVE');

    if (!game.role_reveal_ready_user_ids.includes(userId)) {
      game.role_reveal_ready_user_ids.push(userId);
    }

    // Advance immediately to Night once all alive connected human players acknowledge their role
    const aliveConnectedHumans = game.players.filter(
      (p) => p.is_alive && !p.is_bot && p.is_connected
    );
    const allHumansReady =
      aliveConnectedHumans.length > 0 &&
      aliveConnectedHumans.every((p) => game.role_reveal_ready_user_ids.includes(p.user_id));

    if (allHumansReady) {
      this.transitionToPhase(game, 'night');
    } else {
      this.notifyRoom(game.room_id);
    }
  }

  markDiscussionReady(gameId: string, userId: string): void {
    const game = this.games.get(gameId);
    if (!game) throw new MafiaError('ROOM_NOT_FOUND');
    if (game.phase !== 'discussion') throw new MafiaError('WRONG_PHASE');
    const player = game.players.find((p) => p.user_id === userId);
    if (!player) throw new MafiaError('NOT_IN_ROOM');
    if (!player.is_alive) throw new MafiaError('NOT_ALIVE');

    if (!game.discussion_ready_user_ids.includes(userId)) {
      game.discussion_ready_user_ids.push(userId);
    }

    // Advance immediately once all alive human players signal ready to vote
    const aliveHumans = game.players.filter((p) => p.is_alive && !p.is_bot);
    const allHumansReady =
      aliveHumans.length > 0 &&
      aliveHumans.every((p) => game.discussion_ready_user_ids.includes(p.user_id));

    if (allHumansReady) {
      this.transitionToPhase(game, 'voting');
    } else {
      this.notifyRoom(game.room_id);
    }
  }

  sendMessage(
    gameId: string,
    senderId: string,
    channel: ChatChannel,
    rawBody: string,
    expected?: { phase?: GamePhase; day?: number }
  ): ChatMessage {
    const game = this.games.get(gameId);
    if (!game) throw new MafiaError('ROOM_NOT_FOUND');
    if (expected?.phase && game.phase !== expected.phase) {
      throw new MafiaError('WRONG_PHASE', 'Game phase has already changed.');
    }
    if (expected?.day !== undefined && game.day_number !== expected.day) {
      throw new MafiaError('WRONG_PHASE', 'Game day has already changed.');
    }
    const player = game.players.find((p) => p.user_id === senderId);
    if (!player) throw new MafiaError('NOT_IN_ROOM');

    const body = rawBody.trim().slice(0, 300);
    if (!body) {
      throw new MafiaError('INVALID_TARGET', 'Message cannot be empty.');
    }

    const secret = game.roles[senderId];

    // Channel eligibility (§6.1 & §5.3–5.4)
    if (channel === 'day') {
      if (!player.is_alive) {
        throw new MafiaError('NOT_ALIVE', 'Eliminated players must use the Dead channel.');
      }
      if (game.phase !== 'discussion' && game.phase !== 'morning' && game.phase !== 'voting') {
        throw new MafiaError('WRONG_PHASE', 'Day chat is only open during the day.');
      }
    } else if (channel === 'mafia') {
      if (!player.is_alive || secret?.team !== 'mafia') {
        throw new MafiaError('INVALID_CHANNEL', 'Only alive Mafia members can use Mafia chat.');
      }
      if (game.phase !== 'night') {
        throw new MafiaError('WRONG_PHASE', 'Mafia chat is only active at night.');
      }
    } else if (channel === 'dead') {
      if (player.is_alive) {
        throw new MafiaError('INVALID_CHANNEL', 'Alive players cannot post in the Dead channel.');
      }
    } else {
      throw new MafiaError('INVALID_CHANNEL');
    }

    const message: ChatMessage = {
      id: randomId(),
      game_id: game.id,
      channel,
      sender_id: senderId,
      sender_name: player.username,
      sender_avatar_id: player.avatar_id,
      body,
      created_at: new Date(this.nowFn()).toISOString(),
    };
    game.messages.push(message);
    if (game.messages.length > 250) {
      game.messages.splice(0, game.messages.length - 250);
    }
    this.notifyRoom(game.room_id);
    return message;
  }

  /**
   * Host-authorized phase advancement for external API requests.
   * Enforces room membership, server-side host authorization, active match state,
   * expected phase match, server-side phase timer expiry, and atomic transition lock.
   */
  advancePhaseByHost(
    gameId: string,
    requesterId: string,
    expectedPhase?: GamePhase
  ): GamePhase {
    const game = this.games.get(gameId);
    if (!game) {
      throw new MafiaError('NOT_IN_ROOM', 'You do not have access to this match.');
    }
    const room = this.rooms.get(game.room_id);
    if (!room || !this.isRoomMember(room.id, requesterId)) {
      throw new MafiaError('NOT_IN_ROOM', 'You must be a member of this room.');
    }
    if (room.host_user_id !== requesterId) {
      throw new MafiaError('NOT_HOST', 'Only the room host can advance the game phase.');
    }
    if (game.status !== 'playing' || game.phase === 'game_over') {
      throw new MafiaError('WRONG_PHASE', 'This match is not in an active phase.');
    }
    if (expectedPhase && game.phase !== expectedPhase) {
      throw new MafiaError('WRONG_PHASE', 'Game phase has already changed.');
    }
    if (this.nowFn() < game.phase_ends_at) {
      throw new MafiaError('WRONG_PHASE', 'Phase timer has not expired yet.');
    }
    if (this.advancingGames.has(game.id)) {
      throw new MafiaError('WRONG_PHASE', 'Phase transition already in progress.');
    }
    return this.advancePhase(game.id, { expectedPhase });
  }

  /**
   * Idempotent phase advancement (§5.2).
   * Advances only when now >= phase_ends_at (or when force=true in deterministic tests).
   * Guarded by an atomic per-game transition lock to prevent double-advancement races.
   */
  advancePhase(
    gameId: string,
    options: { expectedPhase?: GamePhase; force?: boolean } = {}
  ): GamePhase {
    const game = this.games.get(gameId);
    if (!game) throw new MafiaError('ROOM_NOT_FOUND');
    if (game.status !== 'playing' || game.phase === 'game_over') {
      return game.phase;
    }
    if (options.expectedPhase && game.phase !== options.expectedPhase) {
      return game.phase;
    }
    if (!options.force && this.nowFn() < game.phase_ends_at) {
      return game.phase;
    }
    if (this.advancingGames.has(game.id)) {
      return game.phase;
    }

    this.advancingGames.add(game.id);
    try {
      switch (game.phase) {
        case 'role_reveal':
          this.transitionToPhase(game, 'night');
          break;
        case 'night':
          this.resolveNightAndAdvance(game);
          break;
        case 'morning':
          this.transitionToPhase(game, 'discussion');
          break;
        case 'discussion':
          this.transitionToPhase(game, 'voting');
          break;
        case 'voting':
          this.resolveVotingAndAdvance(game);
          break;
        case 'elimination': {
          const winner = this.checkWinCondition(game);
          if (winner) {
            this.finishGame(game, winner);
          } else {
            game.day_number += 1;
            this.transitionToPhase(game, 'night');
          }
          break;
        }
        default:
          break;
      }
      return game.phase;
    } finally {
      this.advancingGames.delete(game.id);
    }
  }

  /**
   * Called periodically on the server (every 1s) to drive phase timers,
   * disconnect detection, and host migration (§5.2 & §5.6).
   */
  tick(): void {
    const now = this.nowFn();

    // Check host disconnect migration (>30s without heartbeat) & member disconnect (>20s)
    for (const room of this.rooms.values()) {
      const members = this.roomMembers.get(room.id) ?? [];
      let changed = false;
      for (const m of members) {
        if (m.is_bot) continue;
        if (m.is_connected && now - m.last_seen > 20_000) {
          m.is_connected = false;
          changed = true;
          if (room.active_game_id) {
            const gp = this.games
              .get(room.active_game_id)
              ?.players.find((p) => p.user_id === m.user_id);
            if (gp) gp.is_connected = false;
          }
        }
      }

      const host = members.find((m) => m.user_id === room.host_user_id);
      if (host && !host.is_bot && !host.is_connected && now - host.last_seen > 30_000) {
        const nextHost = this.selectNextHost(members.filter((m) => m.user_id !== host.user_id));
        if (nextHost) {
          const oldHostId = room.host_user_id;
          room.host_user_id = nextHost.user_id;
          nextHost.is_ready = true;
          changed = true;
          if (room.active_game_id) {
            const game = this.games.get(room.active_game_id);
            if (game) {
              this.pushEvent(game, 'host_change', {
                old_host_id: oldHostId,
                new_host_id: nextHost.user_id,
              });
            }
          }
        }
      }

      if (changed) this.notifyRoom(room.id);
    }

    // Remove expired lobby rooms
    for (const [roomId, room] of Array.from(this.rooms.entries())) {
      if (room.status === 'lobby' && !room.active_game_id && this.isRoomExpired(room, now)) {
        const activeScopeKeys = computeActiveVoiceScopeKeys(room, null);
        this.roomMembers.delete(roomId);
        this.rooms.delete(roomId);
        this.customRoleConfigRooms.delete(roomId);
        this.emitVoiceLifecycle({
          type: 'member_removed',
          roomId,
          userId: room.host_user_id,
          activeScopeKeys,
          roomClosed: true,
        });
      }
    }

    // Advance due game phases
    for (const game of this.games.values()) {
      if (game.status === 'playing' && now >= game.phase_ends_at) {
        this.advancePhase(game.id, { expectedPhase: game.phase });
      }
    }

    // Periodically prune expired rate-limit and failed-join buckets to bound memory
    if (now - this.lastBucketPruneMs >= 60_000) {
      this.lastBucketPruneMs = now;
      const retentionMs = 10 * 60_000;
      for (const [k, timestamps] of this.rateLimitBuckets.entries()) {
        const recent = timestamps.filter((ts) => now - ts < retentionMs);
        if (recent.length === 0) this.rateLimitBuckets.delete(k);
        else this.rateLimitBuckets.set(k, recent);
      }
      for (const [k, timestamps] of this.failedJoinBuckets.entries()) {
        const recent = timestamps.filter((ts) => now - ts < retentionMs);
        if (recent.length === 0) this.failedJoinBuckets.delete(k);
        else this.failedJoinBuckets.set(k, recent);
      }
    }
  }

  private transitionToPhase(game: InternalGame, nextPhase: GamePhase): void {
    const room = this.rooms.get(game.room_id);
    const durations = room?.settings.durations ?? TIMER_PRESETS.normal;
    const now = this.nowFn();
    const prevScopes = room ? computeActiveVoiceScopeKeys(room, game) : [];
    game.phase = nextPhase;

    if (nextPhase === 'night') {
      game.votes = {};
      game.discussion_ready_user_ids = [];
      game.phase_ends_at = now + durations.night * 1000;
    } else if (nextPhase === 'morning') {
      game.phase_ends_at = now + durations.morning * 1000;
    } else if (nextPhase === 'discussion') {
      game.discussion_ready_user_ids = [];
      game.phase_ends_at = now + durations.discussion * 1000;
    } else if (nextPhase === 'voting') {
      game.votes = {};
      game.phase_ends_at = now + durations.voting * 1000;
    } else if (nextPhase === 'elimination') {
      game.phase_ends_at = now + durations.elimination * 1000;
    } else if (nextPhase === 'role_reveal') {
      game.role_reveal_ready_user_ids = [];
      game.phase_ends_at = now + durations.role_reveal * 1000;
    }

    if (room) {
      const nextScopes = new Set(computeActiveVoiceScopeKeys(room, game));
      const closedScopeKeys = prevScopes.filter((scope) => !nextScopes.has(scope));
      this.emitVoiceLifecycle({
        type: 'phase_changed',
        roomId: game.room_id,
        closedScopeKeys,
        nextPhase,
      });
    }

    this.notifyRoom(game.room_id);
  }

  private resolveNightAndAdvance(game: InternalGame): void {
    const room = this.rooms.get(game.room_id);
    const revealOnDeath = room?.settings.reveal_role_on_death ?? true;
    const day = game.day_number;

    const actionsForDay = Object.values(game.night_actions).filter((a) => a.day === day);

    // Track AFK for eligible night actors who didn't submit
    const eligibleActors = this.getEligibleNightActors(game);
    for (const actor of eligibleActors) {
      if (!actor.is_bot && !actionsForDay.some((a) => a.actor_id === actor.user_id)) {
        this.incrementAfk(game, actor);
      }
    }

    // (a) Compute Mafia kill target (§5.3)
    const killVotes = actionsForDay.filter((a) => a.action === 'kill');
    let mafiaTargetId: string | null = null;

    if (killVotes.length > 0) {
      const counts = new Map<string, number>();
      let godfatherTarget: string | null = null;
      for (const kv of killVotes) {
        counts.set(kv.target_id, (counts.get(kv.target_id) ?? 0) + 1);
        if (game.roles[kv.actor_id]?.role === 'godfather') {
          godfatherTarget = kv.target_id;
        }
      }
      const maxVotes = Math.max(...counts.values());
      const topTargets = Array.from(counts.entries())
        .filter(([, c]) => c === maxVotes)
        .map(([t]) => t);

      if (topTargets.length === 1) {
        mafiaTargetId = topTargets[0];
      } else if (godfatherTarget && topTargets.includes(godfatherTarget)) {
        // Ties broken by Godfather's choice (§5.3)
        mafiaTargetId = godfatherTarget;
      } else {
        // Random among tied targets
        mafiaTargetId = topTargets[Math.floor(this.rng() * topTargets.length)];
      }
    }

    // Doctor protection (supports 0, 1, or 2+ Doctors independently)
    const protectActions = actionsForDay.filter((a) => a.action === 'protect');
    const protectedTargetIds = new Set<string>(protectActions.map((a) => a.target_id));
    const protectByDoctor = new Map<string, string>(
      protectActions.map((a) => [a.actor_id, a.target_id]),
    );
    for (const docState of Object.values(game.doctor_states)) {
      // If a Doctor did not protect tonight, their consecutive-night lock clears
      docState.last_protected_id = protectByDoctor.get(docState.doctor_id) ?? null;
    }

    // (b & c) Apply kill unless protected by at least one Doctor
    let diedUserId: string | null = null;
    let revealedRole: Role | null = null;

    if (mafiaTargetId && !protectedTargetIds.has(mafiaTargetId)) {
      const victim = game.players.find((p) => p.user_id === mafiaTargetId && p.is_alive);
      if (victim) {
        victim.is_alive = false;
        victim.died_on_day = day;
        const victimRole = game.roles[victim.user_id].role;
        victim.revealed_role = revealOnDeath ? victimRole : null;
        diedUserId = victim.user_id;
        revealedRole = victim.revealed_role;

        // Credit kills to Mafia voters who targeted the victim
        for (const kv of killVotes) {
          if (kv.target_id === victim.user_id) {
            game.kill_credits[kv.actor_id] = (game.kill_credits[kv.actor_id] ?? 0) + 1;
          }
        }

        this.emitVoiceLifecycle({
          type: 'player_eliminated',
          roomId: game.room_id,
          gameId: game.id,
          userId: victim.user_id,
          scopeKeysToEvict: [
            getNightMafiaScopeKey(game.id, day),
            getDayLivingScopeKey(game.id, day),
          ],
        });
      }
    }

    // (d) Detective investigation results (supports 0, 1, or 2+ Detectives; Godfather reads as not_mafia)
    const investigateActions = actionsForDay.filter((a) => a.action === 'investigate');
    for (const investigateAction of investigateActions) {
      const targetSecret = game.roles[investigateAction.target_id];
      const result: 'mafia' | 'not_mafia' =
        targetSecret?.role === 'mafia' ? 'mafia' : 'not_mafia';
      game.private_results.push({
        id: randomId(),
        game_id: game.id,
        day,
        user_id: investigateAction.actor_id,
        kind: 'investigation',
        payload: {
          target_user_id: investigateAction.target_id,
          result,
        },
        created_at: new Date(this.nowFn()).toISOString(),
      });
    }

    // Publish public-safe night_result (NEVER says if Doctor saved)
    const nightResultPayload: NightResultPayload = {
      died_user_id: diedUserId,
      revealed_role: revealedRole,
    };
    this.pushEvent(game, 'night_result', nightResultPayload);

    // Win check after every night resolution (§5.5)
    const winner = this.checkWinCondition(game);
    if (winner) {
      this.finishGame(game, winner);
      return;
    }

    this.transitionToPhase(game, 'morning');
  }

  private resolveVotingAndAdvance(game: InternalGame): void {
    const alivePlayers = game.players.filter((p) => p.is_alive);
    const tallyMap = new Map<string | null, number>();

    for (const player of alivePlayers) {
      if (Object.prototype.hasOwnProperty.call(game.votes, player.user_id)) {
        const target = game.votes[player.user_id];
        tallyMap.set(target, (tallyMap.get(target) ?? 0) + 1);
      } else {
        // Missing vote counts as Abstain/Skip (§5.6)
        tallyMap.set(null, (tallyMap.get(null) ?? 0) + 1);
        if (!player.is_bot) {
          this.incrementAfk(game, player);
        }
      }
    }

    const tally: VoteTallyEntry[] = Array.from(tallyMap.entries())
      .map(([target_user_id, count]) => ({ target_user_id, count }))
      .sort((a, b) => b.count - a.count);

    let eliminatedUserId: string | null = null;
    let revealedRole: Role | null = null;
    let outcome: VoteTallyPayload['outcome'] = 'skipped';

    if (tally.length > 0) {
      const topCount = tally[0].count;
      const topEntries = tally.filter((t) => t.count === topCount);

      if (topEntries.length > 1) {
        outcome = 'tie';
      } else if (topEntries[0].target_user_id === null) {
        outcome = 'skipped';
      } else {
        // Strict plurality for a player (§5.4)
        outcome = 'eliminated';
        eliminatedUserId = topEntries[0].target_user_id;
      }
    }

    const voteTallyPayload: VoteTallyPayload = { tally, outcome };
    this.pushEvent(game, 'vote_tally', voteTallyPayload);

    let jesterVictoryPayload: JesterVictoryPayload | null = null;

    if (eliminatedUserId) {
      const victim = game.players.find((p) => p.user_id === eliminatedUserId && p.is_alive);
      if (victim) {
        victim.is_alive = false;
        victim.died_on_day = game.day_number;
        const victimRole = game.roles[victim.user_id].role;
        // Eliminated player's role is always revealed (§5.4)
        victim.revealed_role = victimRole;
        revealedRole = victimRole;

        // Credit correct votes to Town players who voted for a Mafia-team member
        if (roleToTeam(victimRole) === 'mafia') {
          for (const [voterId, targetId] of Object.entries(game.votes)) {
            if (targetId === victim.user_id && game.roles[voterId]?.team === 'town') {
              game.correct_vote_credits[voterId] =
                (game.correct_vote_credits[voterId] ?? 0) + 1;
            }
          }
        }

        // Jester individual victory triggers EXCLUSIVELY on daytime vote elimination
        if (victimRole === 'jester' && outcome === 'eliminated') {
          game.jester_winner_user_id = victim.user_id;
          jesterVictoryPayload = {
            user_id: victim.user_id,
            username: victim.username,
          };
        }

        this.emitVoiceLifecycle({
          type: 'player_eliminated',
          roomId: game.room_id,
          gameId: game.id,
          userId: victim.user_id,
          scopeKeysToEvict: [getDayLivingScopeKey(game.id, game.day_number)],
        });
      }
    }

    const eliminationPayload: EliminationPayload = {
      eliminated_user_id: eliminatedUserId,
      revealed_role: revealedRole,
      reason: eliminatedUserId ? 'vote' : 'none',
    };
    this.pushEvent(game, 'elimination', eliminationPayload);

    if (jesterVictoryPayload) {
      this.pushEvent(game, 'jester_victory', jesterVictoryPayload);
    }

    // Transition to elimination phase so clients see dramatic tally + ash animation
    // Main match continues even after a Jester victory!
    this.transitionToPhase(game, 'elimination');
  }

  private incrementAfk(game: InternalGame, player: GamePlayerPublic): void {
    player.afk_count += 1;
    if (player.afk_count === 2) {
      this.pushEvent(game, 'player_afk', {
        user_id: player.user_id,
        afk_count: 2,
      });
    } else if (player.afk_count >= 3 && player.is_alive) {
      player.is_alive = false;
      player.died_on_day = game.day_number;
      player.revealed_role = game.roles[player.user_id].role;
      this.pushEvent(game, 'elimination', {
        eliminated_user_id: player.user_id,
        revealed_role: player.revealed_role,
        reason: 'afk_forfeit',
      });
      this.emitVoiceLifecycle({
        type: 'player_eliminated',
        roomId: game.room_id,
        gameId: game.id,
        userId: player.user_id,
        scopeKeysToEvict: [
          getDayLivingScopeKey(game.id, game.day_number),
          getNightMafiaScopeKey(game.id, game.day_number),
        ],
      });
    }
  }

  /**
   * Win conditions (§5.5):
   * - Town wins when all Mafia-team members are dead.
   * - Mafia wins when alive Mafia-team count >= alive Town-team count.
   * - Independent/Neutral roles (e.g., Jester) are excluded from both counts.
   */
  checkWinCondition(game: InternalGame): MatchWinner | null {
    const alive = game.players.filter((p) => p.is_alive);
    const aliveMafia = alive.filter((p) => game.roles[p.user_id]?.team === 'mafia').length;
    const aliveTown = alive.filter((p) => game.roles[p.user_id]?.team === 'town').length;

    if (aliveMafia === 0) return 'town';
    if (aliveMafia >= aliveTown) return 'mafia';
    return null;
  }

  private finishGame(game: InternalGame, winner: MatchWinner): void {
    // Idempotency guard: never process or emit completion statistics twice for the same match
    if (game.status === 'finished') {
      return;
    }

    const now = this.nowFn();
    const room = this.rooms.get(game.room_id);
    const prevScopes = room ? computeActiveVoiceScopeKeys(room, game) : [];
    game.status = 'finished';
    game.phase = 'game_over';
    game.winner = winner;
    game.ended_at = new Date(now).toISOString();
    game.phase_ends_at = now;

    // Reveal all roles on game end
    const allRoles: Array<{ user_id: string; role: Role }> = [];
    const completedHumanPlayers: CompletedMatchPlayerEvent[] = [];
    for (const p of game.players) {
      const secret = game.roles[p.user_id];
      p.revealed_role = secret.role;
      allRoles.push({ user_id: p.user_id, role: secret.role });

      // Write game_history & player_stats (§6.3)
      if (!p.is_bot) {
        const won =
          secret.role === 'jester'
            ? game.jester_winner_user_id === p.user_id
            : secret.team === winner;
        const playerKills = game.kill_credits[p.user_id] ?? 0;
        const playerCorrectVotes = game.correct_vote_credits[p.user_id] ?? 0;

        this.history.push({
          game_id: game.id,
          user_id: p.user_id,
          role: secret.role,
          team: secret.team,
          winner,
          survived: p.is_alive,
          won,
          days_played: game.day_number,
          player_count: game.players.length,
          ended_at: game.ended_at,
        });

        const st = this.getPlayerStats(p.user_id);
        st.games_played += 1;
        if (won) {
          st.wins += 1;
          if (secret.team === 'mafia') {
            st.wins_as_mafia += 1;
          } else if (secret.team === 'neutral') {
            st.wins_as_jester = (st.wins_as_jester ?? 0) + 1;
          } else {
            st.wins_as_town += 1;
          }
        }
        st.losses = Math.max(0, st.games_played - st.wins);
        st.win_rate =
          st.games_played > 0 ? Math.round((st.wins / st.games_played) * 10000) / 100 : 0;
        st.kills += playerKills;
        st.correct_votes += playerCorrectVotes;
        this.stats.set(p.user_id, st);

        completedHumanPlayers.push({
          user_id: p.user_id,
          username: p.username,
          avatar_id: p.avatar_id,
          role: secret.role,
          team: secret.team,
          survived: p.is_alive,
          won,
          kills: playerKills,
          correct_votes: playerCorrectVotes,
        });
      }
    }

    this.pushEvent(game, 'game_over', {
      winner,
      roles: allRoles,
    });

    if (room) {
      room.status = 'finished';
      const nextScopes = new Set(computeActiveVoiceScopeKeys(room, game));
      const closedScopeKeys = prevScopes.filter((scope) => !nextScopes.has(scope));
      this.emitVoiceLifecycle({
        type: 'phase_changed',
        roomId: game.room_id,
        closedScopeKeys,
        nextPhase: 'game_over',
      });
    }

    if (completedHumanPlayers.length > 0) {
      this.callbacks.onMatchCompleted?.({
        match_id: game.id,
        room_id: game.room_id,
        room_code: room?.code ?? '------',
        winner_team: winner,
        jester_enabled: game.jester_enabled,
        jester_winner_user_id: game.jester_winner_user_id,
        jester_won: Boolean(game.jester_winner_user_id),
        days_played: Math.max(1, game.day_number),
        player_count: game.players.length,
        human_count: completedHumanPlayers.length,
        mafia_count: game.role_config_snapshot.mafia,
        doctor_count: game.role_config_snapshot.doctor,
        detective_count: game.role_config_snapshot.detective,
        started_at: game.started_at,
        ended_at: game.ended_at,
        players: completedHumanPlayers,
      });
    }

    this.persist();
    this.notifyRoom(game.room_id);
  }

  private pushEvent(
    game: InternalGame,
    type: GameEvent['type'],
    payload: GameEvent['payload']
  ): void {
    game.events.push({
      id: randomId(),
      game_id: game.id,
      day: game.day_number,
      type,
      payload,
      created_at: new Date(this.nowFn()).toISOString(),
    });
  }

  /**
   * Builds a strictly RLS-filtered snapshot for a specific caller (§6.1–6.2 anti-cheat).
   * A player's secret NEVER reaches another player's device.
   */
  getClientSnapshot(roomId: string | null, viewerUserId: string): ClientGameSnapshot {
    const room = roomId ? (this.rooms.get(roomId) ?? null) : this.findUserActiveRoom(viewerUserId);
    if (!room) {
      return {
        room: null,
        members: [],
        game: null,
        my_role: null,
        my_night_target_id: null,
        mafia_night_targets: {},
        my_vote_target_id: undefined,
        private_results: [],
        messages: [],
      };
    }

    const members = (this.roomMembers.get(room.id) ?? []).map((m) => ({ ...m }));
    const isMember = members.some((m) => m.user_id === viewerUserId);
    if (!isMember) {
      throw new MafiaError('NOT_IN_ROOM');
    }

    const internalGame = room.active_game_id ? this.games.get(room.active_game_id) ?? null : null;
    if (!internalGame) {
      return {
        room: { ...room },
        members,
        game: null,
        my_role: null,
        my_night_target_id: null,
        mafia_night_targets: {},
        my_vote_target_id: undefined,
        private_results: [],
        messages: [],
      };
    }

    const viewerPlayer = internalGame.players.find((p) => p.user_id === viewerUserId);
    const viewerSecret = internalGame.roles[viewerUserId];
    const isGameFinished = internalGame.status === 'finished';

    // My role & teammates (Mafia-team sees other Mafia-team members only; §6.2)
    let myRole: MyRolePayload | null = null;
    if (viewerSecret) {
      const teammates =
        viewerSecret.team === 'mafia'
          ? internalGame.players
              .filter(
                (p) =>
                  p.user_id !== viewerUserId &&
                  internalGame.roles[p.user_id]?.team === 'mafia'
              )
              .map((p) => ({
                user_id: p.user_id,
                username: p.username,
                role: internalGame.roles[p.user_id].role,
              }))
          : [];

      myRole = {
        game_id: internalGame.id,
        user_id: viewerUserId,
        role: viewerSecret.role,
        team: viewerSecret.team,
        teammates,
        doctor_constraints:
          viewerSecret.role === 'doctor'
            ? {
                can_self_protect: false,
                last_protected_id:
                  internalGame.doctor_states[viewerUserId]?.last_protected_id ?? null,
              }
            : undefined,
      };
    }

    // Own night action & Mafia team night target coordination
    const myNightAction =
      internalGame.night_actions[`${internalGame.day_number}:${viewerUserId}`] ?? null;
    const mafiaNightTargets: Record<string, string> = {};
    if (viewerSecret?.team === 'mafia' && internalGame.phase === 'night') {
      for (const act of Object.values(internalGame.night_actions)) {
        if (act.day === internalGame.day_number && act.action === 'kill') {
          mafiaNightTargets[act.actor_id] = act.target_id;
        }
      }
    }

    // Own vote (only voter sees their own vote during voting phase)
    const hasVoted = Object.prototype.hasOwnProperty.call(internalGame.votes, viewerUserId);
    const myVoteTargetId = hasVoted ? internalGame.votes[viewerUserId] : undefined;

    // Private results (own rows only; §6.2)
    const privateResults = internalGame.private_results.filter(
      (r) => r.user_id === viewerUserId
    );

    // Chat messages filtered by RLS channel rules (§6.1)
    const messages = internalGame.messages.filter((msg) => {
      if (isGameFinished) return true;
      if (msg.channel === 'day') return true;
      if (msg.channel === 'mafia') {
        return viewerSecret?.team === 'mafia' && Boolean(viewerPlayer?.is_alive);
      }
      if (msg.channel === 'dead') {
        return Boolean(viewerPlayer && !viewerPlayer.is_alive);
      }
      return false;
    });

    const alivePlayers = internalGame.players.filter((p) => p.is_alive);
    const eligibleNight = this.getEligibleNightActors(internalGame);
    const nightSubmittedCount = eligibleNight.filter((p) =>
      Boolean(internalGame.night_actions[`${internalGame.day_number}:${p.user_id}`])
    ).length;

    return {
      room: { ...room },
      members,
      game: {
        id: internalGame.id,
        room_id: internalGame.room_id,
        phase: internalGame.phase,
        phase_ends_at: internalGame.phase_ends_at,
        server_time: this.nowFn(),
        day_number: internalGame.day_number,
        status: internalGame.status,
        winner: internalGame.winner,
        jester_winner_user_id: internalGame.jester_winner_user_id,
        started_at: internalGame.started_at,
        ended_at: internalGame.ended_at,
        players: internalGame.players.map((p) => ({ ...p })),
        events: internalGame.events.map((e) => ({ ...e })),
        voted_count: Object.keys(internalGame.votes).length,
        eligible_voters_count: alivePlayers.length,
        night_submitted_count: nightSubmittedCount,
        night_eligible_count: eligibleNight.length,
        role_reveal_ready_user_ids: [...internalGame.role_reveal_ready_user_ids],
        discussion_ready_user_ids: [...internalGame.discussion_ready_user_ids],
      },
      my_role: myRole,
      my_night_target_id: myNightAction?.target_id ?? null,
      mafia_night_targets: mafiaNightTargets,
      my_vote_target_id: myVoteTargetId,
      private_results: privateResults,
      messages,
    };
  }
}
