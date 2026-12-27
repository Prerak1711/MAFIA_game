import {
  getDefaultRoleConfig,
  type RoleConfig,
  type RoleLimits,
  type RoleConfigValidationResult,
  type RoleStepperBound,
  type RoleStepperBounds,
} from './roleConfig';

export type {
  RoleConfig,
  RoleLimits,
  RoleConfigValidationResult,
  RoleStepperBound,
  RoleStepperBounds,
};

export type Role = 'mafia' | 'godfather' | 'detective' | 'doctor' | 'civilian' | 'jester';
export type Team = 'mafia' | 'town' | 'neutral';
export type MatchWinner = 'mafia' | 'town';

export type GamePhase =
  | 'lobby'
  | 'role_reveal'
  | 'night'
  | 'morning'
  | 'discussion'
  | 'voting'
  | 'elimination'
  | 'game_over';

export type TimerPreset = 'fast' | 'normal' | 'slow';
export type NightActionKind = 'kill' | 'investigate' | 'protect';
export type ChatChannel = 'day' | 'mafia' | 'dead';

export type ErrorCode =
  | 'NOT_IN_ROOM'
  | 'WRONG_PHASE'
  | 'NOT_ALIVE'
  | 'INVALID_TARGET'
  | 'ALREADY_SUBMITTED'
  | 'ROOM_FULL'
  | 'ROOM_NOT_FOUND'
  | 'NOT_HOST'
  | 'RATE_LIMITED'
  | 'NOT_ENOUGH_PLAYERS'
  | 'NOT_ALL_READY'
  | 'INVALID_USERNAME'
  | 'ALREADY_IN_ROOM'
  | 'INVALID_CHANNEL'
  | 'INVALID_ROLE_CONFIG';

export class MafiaError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode, message?: string) {
    super(message ?? code);
    this.code = code;
    this.name = 'MafiaError';
  }
}

export interface PhaseDurations {
  role_reveal: number;
  night: number;
  morning: number;
  discussion: number;
  voting: number;
  elimination: number;
}

export interface RoomSettings {
  timer_preset: TimerPreset;
  durations: PhaseDurations;
  reveal_role_on_death: boolean;
  role_config: RoleConfig;
  enabled_roles: {
    bodyguard: boolean;
    jester: boolean;
    serial_killer: boolean;
  };
}

export const TIMER_PRESETS: Record<TimerPreset, PhaseDurations> = {
  fast: {
    role_reveal: 15,
    night: 30,
    morning: 8,
    discussion: 75,
    voting: 30,
    elimination: 8,
  },
  normal: {
    role_reveal: 15,
    night: 45,
    morning: 8,
    discussion: 120,
    voting: 45,
    elimination: 8,
  },
  slow: {
    role_reveal: 15,
    night: 60,
    morning: 8,
    discussion: 180,
    voting: 60,
    elimination: 8,
  },
};

export function buildRoomSettings(
  preset: TimerPreset = 'normal',
  revealRoleOnDeath = true,
  roleConfig?: RoleConfig,
  enabledRoles?: Partial<RoomSettings['enabled_roles']>,
): RoomSettings {
  return {
    timer_preset: preset,
    durations: { ...TIMER_PRESETS[preset] },
    reveal_role_on_death: revealRoleOnDeath,
    role_config: roleConfig ? { ...roleConfig } : getDefaultRoleConfig(5),
    enabled_roles: {
      bodyguard: Boolean(enabledRoles?.bodyguard),
      jester: Boolean(enabledRoles?.jester),
      serial_killer: Boolean(enabledRoles?.serial_killer),
    },
  };
}

export interface Profile {
  id: string;
  username: string;
  avatar_id: number;
  is_bot?: boolean;
  created_at: string;
}

export interface RoomMember {
  room_id: string;
  user_id: string;
  username: string;
  avatar_id: number;
  is_bot: boolean;
  is_ready: boolean;
  is_connected: boolean;
  last_seen: number;
  joined_at: number;
}

export type RoomVisibility = 'public' | 'private';

export interface Room {
  id: string;
  code: string;
  host_user_id: string;
  visibility: RoomVisibility;
  status: 'lobby' | 'playing' | 'finished';
  settings: RoomSettings;
  created_at: string;
  active_game_id: string | null;
  voice_epoch?: number;
}

export interface PublicRoomSummary {
  id: string;
  host_username: string;
  player_count: number;
  max_players: number;
  available_seats: number;
  created_at: string;
  timer_preset: TimerPreset;
  visibility: 'public';
}

export type VoiceChannelKind =
  | 'lobby'
  | 'day_living'
  | 'night_mafia'
  | 'dead'
  | 'post_game'
  | 'none';

export type VoiceAccessReason =
  | 'OK'
  | 'PHASE_SILENT'
  | 'NOT_IN_ROOM'
  | 'BOT_NOT_ALLOWED'
  | 'VOICE_DISABLED';

export interface VoiceTokenResponse {
  allowed: boolean;
  channel_kind: VoiceChannelKind;
  channel_label: string;
  reason: VoiceAccessReason;
  voice_revision: string;
  ws_url?: string;
  token?: string;
  expires_at?: number;
}

export interface VoiceSyncEventPayload {
  room_id: string;
  reason: 'phase_changed' | 'eliminated' | 'revoked';
  timestamp: number;
}

export interface GamePlayerPublic {
  game_id: string;
  user_id: string;
  username: string;
  avatar_id: number;
  is_bot: boolean;
  seat: number;
  is_alive: boolean;
  is_connected: boolean;
  afk_count: number;
  revealed_role: Role | null;
  died_on_day: number | null;
}

export interface NightResultPayload {
  died_user_id: string | null;
  revealed_role: Role | null;
}

export interface VoteTallyEntry {
  target_user_id: string | null;
  count: number;
}

export interface VoteTallyPayload {
  tally: VoteTallyEntry[];
  outcome: 'eliminated' | 'tie' | 'skipped';
}

export interface EliminationPayload {
  eliminated_user_id: string | null;
  revealed_role: Role | null;
  reason: 'vote' | 'afk_forfeit' | 'none';
}

export interface HostChangePayload {
  old_host_id: string;
  new_host_id: string;
}

export interface PlayerAfkPayload {
  user_id: string;
  afk_count: number;
}

export interface JesterVictoryPayload {
  user_id: string;
  username: string;
}

export interface GameOverPayload {
  winner: MatchWinner;
  roles: Array<{ user_id: string; role: Role }>;
}

export type GameEventType =
  | 'night_result'
  | 'vote_tally'
  | 'elimination'
  | 'jester_victory'
  | 'host_change'
  | 'player_afk'
  | 'game_over';

export interface GameEvent {
  id: string;
  game_id: string;
  day: number;
  type: GameEventType;
  payload:
    | NightResultPayload
    | VoteTallyPayload
    | EliminationPayload
    | JesterVictoryPayload
    | HostChangePayload
    | PlayerAfkPayload
    | GameOverPayload;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  game_id: string;
  channel: ChatChannel;
  sender_id: string;
  sender_name: string;
  sender_avatar_id: number;
  body: string;
  created_at: string;
}

export interface PrivateInvestigationResult {
  id: string;
  game_id: string;
  day: number;
  user_id: string;
  kind: 'investigation';
  payload: {
    target_user_id: string;
    result: 'mafia' | 'not_mafia';
  };
  created_at: string;
}

export interface MyRolePayload {
  game_id: string;
  user_id: string;
  role: Role;
  team: Team;
  teammates: Array<{ user_id: string; username: string; role: Role }>;
  doctor_constraints?: {
    can_self_protect: boolean;
    last_protected_id: string | null;
  };
}

export interface GamePublicState {
  id: string;
  room_id: string;
  phase: GamePhase;
  phase_ends_at: number;
  server_time: number;
  day_number: number;
  status: 'playing' | 'finished' | 'abandoned';
  winner: MatchWinner | null;
  jester_winner_user_id: string | null;
  started_at: string;
  ended_at: string | null;
  players: GamePlayerPublic[];
  events: GameEvent[];
  voted_count: number;
  eligible_voters_count: number;
  night_submitted_count: number;
  night_eligible_count: number;
  role_reveal_ready_user_ids: string[];
  discussion_ready_user_ids: string[];
}

export interface ClientGameSnapshot {
  room: Room | null;
  members: RoomMember[];
  game: GamePublicState | null;
  my_role: MyRolePayload | null;
  my_night_target_id: string | null;
  mafia_night_targets: Record<string, string>;
  my_vote_target_id: string | null | undefined;
  private_results: PrivateInvestigationResult[];
  messages: ChatMessage[];
}

export interface GameHistoryEntry {
  game_id: string;
  user_id: string;
  role: Role;
  team: Team;
  winner: MatchWinner;
  survived: boolean;
  won: boolean;
  days_played: number;
  player_count: number;
  ended_at: string;
}

export interface PlayerStats {
  user_id: string;
  games_played: number;
  wins: number;
  losses?: number;
  win_rate?: number;
  wins_as_mafia: number;
  wins_as_town: number;
  wins_as_jester?: number;
  kills: number;
  correct_votes: number;
}

export interface LeaderboardEntry {
  user_id: string;
  username: string;
  avatar_id: number;
  games_played: number;
  wins: number;
  losses?: number;
  win_rate: number;
  rank: number;
}

export interface ReactionBroadcast {
  room_id: string;
  sender_id: string;
  sender_name: string;
  emoji: string;
  target_name?: string;
  timestamp: number;
}
