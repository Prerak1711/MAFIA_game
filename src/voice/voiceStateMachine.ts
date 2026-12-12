import type {
  GamePublicState,
  MyRolePayload,
  Room,
  VoiceChannelKind,
} from '../shared/types.ts';
import type { VoiceInputMode, VoiceSettings, VoiceThemeMeta } from './voiceTypes.ts';

export const VOICE_SETTINGS_STORAGE_KEY = 'mafia_voice_settings_v1';

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  volume: 0.85,
  inputMode: 'toggle',
  autoDuckMusic: true,
};

export function clampVoiceVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_VOICE_SETTINGS.volume;
  return Math.max(0, Math.min(1, value));
}

export function normalizeVoiceSettings(raw: Partial<VoiceSettings> | null | undefined): VoiceSettings {
  const inputMode: VoiceInputMode = raw?.inputMode === 'ptt' ? 'ptt' : 'toggle';
  return {
    volume: clampVoiceVolume(raw?.volume ?? DEFAULT_VOICE_SETTINGS.volume),
    inputMode,
    autoDuckMusic:
      typeof raw?.autoDuckMusic === 'boolean'
        ? raw.autoDuckMusic
        : DEFAULT_VOICE_SETTINGS.autoDuckMusic,
  };
}

export function loadVoiceSettings(): VoiceSettings {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_VOICE_SETTINGS };
    const raw = localStorage.getItem(VOICE_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_VOICE_SETTINGS };
    return normalizeVoiceSettings(JSON.parse(raw) as Partial<VoiceSettings>);
  } catch {
    return { ...DEFAULT_VOICE_SETTINGS };
  }
}

export function saveVoiceSettings(settings: VoiceSettings): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(VOICE_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export interface DesiredVoiceChannelState {
  /** Stable logical revision string; changes ONLY when we must switch or close the LiveKit room */
  revisionKey: string | null;
  expectedChannelKind: VoiceChannelKind;
  shouldRequestToken: boolean;
  silentReasonLabel: string;
}

/**
 * Computes the client's expected voice sync revision from authoritative snapshot state.
 * Note: The backend STILL strictly validates and issues tokens — this only decides when the
 * frontend should disconnect or call POST /api/rooms/:roomId/voice/token without redundant reconnects
 * across morning -> discussion -> voting.
 */
export function computeDesiredVoiceState(params: {
  room: Room | null;
  game: GamePublicState | null;
  myRole: MyRolePayload | null;
  currentUserId: string;
  isOnlineAuthenticated: boolean;
}): DesiredVoiceChannelState {
  const { room, game, myRole, currentUserId, isOnlineAuthenticated } = params;

  if (!room) {
    return {
      revisionKey: null,
      expectedChannelKind: 'none',
      shouldRequestToken: false,
      silentReasonLabel: 'Not in a room',
    };
  }

  if (!isOnlineAuthenticated) {
    return {
      revisionKey: `offline:${room.id}`,
      expectedChannelKind: 'none',
      shouldRequestToken: false,
      silentReasonLabel: 'Online multiplayer required',
    };
  }

  if (!game || room.status === 'lobby' || game.phase === 'lobby') {
    const epoch = typeof room.voice_epoch === 'number' ? room.voice_epoch : 0;
    return {
      revisionKey: `lobby:${room.id}:${epoch}`,
      expectedChannelKind: 'lobby',
      shouldRequestToken: true,
      silentReasonLabel: 'Parlor Lobby',
    };
  }

  if (game.phase === 'game_over' || room.status === 'finished' || game.status === 'finished') {
    return {
      revisionKey: `game:${game.id}:post_game`,
      expectedChannelKind: 'post_game',
      shouldRequestToken: true,
      silentReasonLabel: 'Post-Match Lounge',
    };
  }

  if (game.phase === 'role_reveal') {
    return {
      revisionKey: `game:${game.id}:role_reveal:silent`,
      expectedChannelKind: 'none',
      shouldRequestToken: false,
      silentReasonLabel: 'Muted for Role Reveal',
    };
  }

  if (game.phase === 'elimination') {
    return {
      revisionKey: `game:${game.id}:d${game.day_number}:elimination:silent`,
      expectedChannelKind: 'none',
      shouldRequestToken: false,
      silentReasonLabel: 'Verdict Silence',
    };
  }

  const me = game.players.find((p) => p.user_id === currentUserId);
  const isAlive = Boolean(me?.is_alive);

  if (!isAlive) {
    // Dead players stay connected in their isolated Shadow Lounge across Day & Night
    // (only pausing during the 8s elimination beat above).
    return {
      revisionKey: `game:${game.id}:dead`,
      expectedChannelKind: 'dead',
      shouldRequestToken: true,
      silentReasonLabel: 'Shadow Lounge',
    };
  }

  if (game.phase === 'night') {
    if (myRole?.team === 'mafia') {
      return {
        revisionKey: `game:${game.id}:d${game.day_number}:mafia`,
        expectedChannelKind: 'night_mafia',
        shouldRequestToken: true,
        silentReasonLabel: 'Syndicate Private',
      };
    }
    return {
      revisionKey: `game:${game.id}:d${game.day_number}:night:silent`,
      expectedChannelKind: 'none',
      shouldRequestToken: false,
      silentReasonLabel: 'Night Silence',
    };
  }

  // Morning, Discussion, Voting share one seamless living-only channel for the day
  return {
    revisionKey: `game:${game.id}:d${game.day_number}:day`,
    expectedChannelKind: 'day_living',
    shouldRequestToken: true,
    silentReasonLabel: 'Town Square',
  };
}

export function getVoiceChannelTheme(kind: VoiceChannelKind, silentLabel?: string): VoiceThemeMeta {
  switch (kind) {
    case 'lobby':
      return {
        kind,
        title: 'Parlor Lobby',
        subtitle: 'All seated players can speak',
        accentHex: '#D4AF37',
        badgeText: 'LOBBY',
        isPrivate: false,
      };
    case 'day_living':
      return {
        kind,
        title: 'Town Square',
        subtitle: 'Living players only — fallen players cannot listen',
        accentHex: '#F1D98C',
        badgeText: 'LIVING ONLY',
        isPrivate: false,
      };
    case 'night_mafia':
      return {
        kind,
        title: 'Syndicate Private',
        subtitle: 'Encrypted Mafia night channel',
        accentHex: '#E0243F',
        badgeText: 'MAFIA ONLY',
        isPrivate: true,
      };
    case 'dead':
      return {
        kind,
        title: 'Shadow Lounge',
        subtitle: 'Fallen players only — isolated from the living',
        accentHex: '#818CF8',
        badgeText: 'FALLEN ONLY',
        isPrivate: true,
      };
    case 'post_game':
      return {
        kind,
        title: 'Post-Match Lounge',
        subtitle: 'All players reunited after the verdict',
        accentHex: '#3FB950',
        badgeText: 'ALL PLAYERS',
        isPrivate: false,
      };
    case 'none':
    default:
      return {
        kind: 'none',
        title: silentLabel || 'Voice Silenced',
        subtitle: 'Voice transmission is paused during this phase',
        accentHex: '#71717A',
        badgeText: 'SILENT',
        isPrivate: false,
      };
  }
}

/**
 * Pure deafen/mute state coupling:
 * Enabling deafen always forces microphone mute; unmuting mic automatically clears deafen.
 */
export function resolveDeafenToggle(current: {
  isDeafened: boolean;
  isMicMuted: boolean;
}): { isDeafened: boolean; isMicMuted: boolean } {
  const nextDeafened = !current.isDeafened;
  return {
    isDeafened: nextDeafened,
    isMicMuted: nextDeafened ? true : current.isMicMuted,
  };
}

/**
 * Determines whether a LiveKit disconnect reason should trigger automatic reconnection.
 * Duplicate identity (second browser tab) or explicit client/room eviction must NOT loop-reconnect.
 */
export function shouldAutoRetryDisconnect(reasonName: string | undefined): boolean {
  if (!reasonName) return true;
  const normalized = reasonName.toUpperCase();
  if (
    normalized.includes('DUPLICATE_IDENTITY') ||
    normalized.includes('CLIENT_INITIATED') ||
    normalized.includes('PARTICIPANT_REMOVED') ||
    normalized.includes('ROOM_DELETED') ||
    normalized.includes('ROOM_CLOSED')
  ) {
    return false;
  }
  return true;
}

/**
 * Guard for Push-to-Talk hotkey (`V`) so typing inside chat or form inputs never triggers mic.
 */
export function isEditableKeyboardTarget(target: {
  tagName?: string;
  isContentEditable?: boolean;
} | null): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = (target.tagName ?? '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}
