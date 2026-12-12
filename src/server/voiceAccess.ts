import crypto from 'node:crypto';
import type {
  GamePhase,
  GamePlayerPublic,
  Room,
  RoomMember,
  Team,
  VoiceAccessReason,
  VoiceChannelKind,
} from '../shared/types.ts';

export interface VoiceGameContext {
  id: string;
  room_id: string;
  phase: GamePhase;
  day_number: number;
  status: 'playing' | 'finished' | 'abandoned';
  players: GamePlayerPublic[];
  roles: Record<string, { user_id: string; role: string; team: Team }>;
}

export interface ResolvedVoiceAccess {
  allowed: boolean;
  channelKind: VoiceChannelKind;
  channelLabel: string;
  /** Deterministic logical scope key before HMAC hashing; null when silent/denied */
  roomScopeKey: string | null;
  /** Deterministic client revision string used for synchronization */
  voiceRevision: string;
  reason: VoiceAccessReason;
  canPublish: boolean;
  canSubscribe: boolean;
}

export const VOICE_CHANNEL_LABELS: Record<VoiceChannelKind, string> = {
  lobby: 'Parlor Lobby',
  day_living: 'Town Square',
  night_mafia: 'Syndicate Private',
  dead: 'Shadow Lounge',
  post_game: 'Post-Match Lounge',
  none: 'Voice Silenced',
};

/**
 * Derives an unguessable, opaque LiveKit room identifier from a logical scope key.
 * Prevents clients from predicting or probing private Mafia or Dead room names.
 */
export function deriveOpaqueLiveKitRoomName(scopeKey: string, hmacSecret: string): string {
  const digest = crypto
    .createHmac('sha256', hmacSecret)
    .update(`lk:v1:${scopeKey}`)
    .digest('hex')
    .slice(0, 24);
  return `mf_${digest}`;
}

export function getLobbyScopeKey(room: Pick<Room, 'id' | 'voice_epoch'>): string {
  const epoch = typeof room.voice_epoch === 'number' ? room.voice_epoch : 0;
  return `lobby:${room.id}:${epoch}`;
}

export function getDayLivingScopeKey(gameId: string, dayNumber: number): string {
  return `game:${gameId}:d${dayNumber}:day`;
}

export function getNightMafiaScopeKey(gameId: string, dayNumber: number): string {
  return `game:${gameId}:d${dayNumber}:mafia`;
}

export function getDeadScopeKey(gameId: string): string {
  return `game:${gameId}:dead`;
}

export function getPostGameScopeKey(gameId: string): string {
  return `game:${gameId}:post_game`;
}

/**
 * Computes all active logical LiveKit voice room scope keys for a given room + game state.
 * Used on phase transitions to diff and close any rooms that should no longer remain open.
 */
export function computeActiveVoiceScopeKeys(
  room: Pick<Room, 'id' | 'status' | 'voice_epoch'>,
  game: Pick<VoiceGameContext, 'id' | 'phase' | 'day_number'> | null
): string[] {
  if (!game || room.status === 'lobby') {
    return [getLobbyScopeKey(room)];
  }

  switch (game.phase) {
    case 'lobby':
      return [getLobbyScopeKey(room)];
    case 'role_reveal':
    case 'elimination':
      return [];
    case 'night':
      return [getNightMafiaScopeKey(game.id, game.day_number), getDeadScopeKey(game.id)];
    case 'morning':
    case 'discussion':
    case 'voting':
      return [getDayLivingScopeKey(game.id, game.day_number), getDeadScopeKey(game.id)];
    case 'game_over':
      return [getPostGameScopeKey(game.id)];
    default:
      return [];
  }
}

/**
 * Authoritative, server-only voice channel resolver.
 * Never trusts client-provided role, phase, or channel names.
 */
export function resolveVoiceAccess(params: {
  room: Room;
  members: RoomMember[];
  game: VoiceGameContext | null;
  userId: string;
}): ResolvedVoiceAccess {
  const { room, members, game, userId } = params;

  const member = members.find((m) => m.user_id === userId);
  if (!member) {
    return {
      allowed: false,
      channelKind: 'none',
      channelLabel: VOICE_CHANNEL_LABELS.none,
      roomScopeKey: null,
      voiceRevision: `denied:${room.id}`,
      reason: 'NOT_IN_ROOM',
      canPublish: false,
      canSubscribe: false,
    };
  }

  if (member.is_bot) {
    return {
      allowed: false,
      channelKind: 'none',
      channelLabel: VOICE_CHANNEL_LABELS.none,
      roomScopeKey: null,
      voiceRevision: `bot:${room.id}`,
      reason: 'BOT_NOT_ALLOWED',
      canPublish: false,
      canSubscribe: false,
    };
  }

  // 1. Lobby voice — all human members
  if (!game || room.status === 'lobby' || game.phase === 'lobby') {
    const scopeKey = getLobbyScopeKey(room);
    return {
      allowed: true,
      channelKind: 'lobby',
      channelLabel: VOICE_CHANNEL_LABELS.lobby,
      roomScopeKey: scopeKey,
      voiceRevision: scopeKey,
      reason: 'OK',
      canPublish: true,
      canSubscribe: true,
    };
  }

  // 2. Post-match reunion — all living & dead members reunite
  if (game.phase === 'game_over' || room.status === 'finished' || game.status === 'finished') {
    const scopeKey = getPostGameScopeKey(game.id);
    return {
      allowed: true,
      channelKind: 'post_game',
      channelLabel: VOICE_CHANNEL_LABELS.post_game,
      roomScopeKey: scopeKey,
      voiceRevision: scopeKey,
      reason: 'OK',
      canPublish: true,
      canSubscribe: true,
    };
  }

  // 3. Strictly silent phases — Role Reveal & Elimination verdict beat
  if (game.phase === 'role_reveal' || game.phase === 'elimination') {
    return {
      allowed: false,
      channelKind: 'none',
      channelLabel: VOICE_CHANNEL_LABELS.none,
      roomScopeKey: null,
      voiceRevision: `game:${game.id}:d${game.day_number}:${game.phase}:silent`,
      reason: 'PHASE_SILENT',
      canPublish: false,
      canSubscribe: false,
    };
  }

  const player = game.players.find((p) => p.user_id === userId);
  const secret = game.roles[userId];
  if (!player || !secret) {
    return {
      allowed: false,
      channelKind: 'none',
      channelLabel: VOICE_CHANNEL_LABELS.none,
      roomScopeKey: null,
      voiceRevision: `game:${game.id}:not_player`,
      reason: 'NOT_IN_ROOM',
      canPublish: false,
      canSubscribe: false,
    };
  }

  // 4. Dead players — isolated Shadow Lounge across Day & Night (cannot hear living or Mafia)
  if (!player.is_alive) {
    const scopeKey = getDeadScopeKey(game.id);
    return {
      allowed: true,
      channelKind: 'dead',
      channelLabel: VOICE_CHANNEL_LABELS.dead,
      roomScopeKey: scopeKey,
      voiceRevision: `${scopeKey}:d${game.day_number}:${game.phase === 'night' ? 'night' : 'day'}`,
      reason: 'OK',
      canPublish: true,
      canSubscribe: true,
    };
  }

  // 5. Night phase (living players)
  if (game.phase === 'night') {
    if (secret.team === 'mafia') {
      const scopeKey = getNightMafiaScopeKey(game.id, game.day_number);
      return {
        allowed: true,
        channelKind: 'night_mafia',
        channelLabel: VOICE_CHANNEL_LABELS.night_mafia,
        roomScopeKey: scopeKey,
        voiceRevision: scopeKey,
        reason: 'OK',
        canPublish: true,
        canSubscribe: true,
      };
    }

    // Living non-Mafia roles receive uniform silent denial (zero role/Mafia leakage)
    return {
      allowed: false,
      channelKind: 'none',
      channelLabel: VOICE_CHANNEL_LABELS.none,
      roomScopeKey: null,
      voiceRevision: `game:${game.id}:d${game.day_number}:night:silent`,
      reason: 'PHASE_SILENT',
      canPublish: false,
      canSubscribe: false,
    };
  }

  // 6. Day phases (Morning, Discussion, Voting) — living players only
  if (
    game.phase === 'morning' ||
    game.phase === 'discussion' ||
    game.phase === 'voting'
  ) {
    const scopeKey = getDayLivingScopeKey(game.id, game.day_number);
    return {
      allowed: true,
      channelKind: 'day_living',
      channelLabel: VOICE_CHANNEL_LABELS.day_living,
      roomScopeKey: scopeKey,
      voiceRevision: scopeKey,
      reason: 'OK',
      canPublish: true,
      canSubscribe: true,
    };
  }

  return {
    allowed: false,
    channelKind: 'none',
    channelLabel: VOICE_CHANNEL_LABELS.none,
    roomScopeKey: null,
    voiceRevision: `game:${game.id}:silent`,
    reason: 'PHASE_SILENT',
    canPublish: false,
    canSubscribe: false,
  };
}
