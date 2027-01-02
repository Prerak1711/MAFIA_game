import {
  MafiaError,
  type ChatChannel,
  type GamePhase,
  type NightActionKind,
  type RoleConfig,
  type RoomMember,
  type RoomSettings,
  type RoomVisibility,
  type TimerPreset,
} from '../shared/types.ts';
import { parseAvatarId } from '../shared/avatars.ts';

const ENTITY_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const ROOM_CODE_REGEX = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;

export const ALLOWED_REACTIONS = new Set(['Suspect', 'Trust', 'Alert', 'Quiet']);
export const VALID_GAME_PHASES = new Set<GamePhase>([
  'lobby',
  'role_reveal',
  'night',
  'morning',
  'discussion',
  'voting',
  'elimination',
  'game_over',
]);
export const VALID_TIMER_PRESETS = new Set<TimerPreset>(['fast', 'normal', 'slow']);
export const VALID_ROOM_VISIBILITIES = new Set<RoomVisibility>(['public', 'private']);
export const VALID_NIGHT_ACTIONS = new Set<NightActionKind>(['kill', 'investigate', 'protect']);
export const VALID_CHAT_CHANNELS = new Set<ChatChannel>(['day', 'mafia', 'dead']);

export function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function validateEntityId(
  raw: unknown,
  errorCode: 'NOT_IN_ROOM' | 'INVALID_TARGET' | 'ROOM_NOT_FOUND' = 'INVALID_TARGET'
): string {
  if (typeof raw !== 'string') {
    throw new MafiaError(errorCode, 'Invalid identifier.');
  }
  const trimmed = raw.trim();
  if (!ENTITY_ID_REGEX.test(trimmed)) {
    throw new MafiaError(errorCode, 'Invalid identifier format.');
  }
  return trimmed;
}

export function validateRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new MafiaError('ROOM_NOT_FOUND', 'Room code must be a 6-character code.');
  }
  const normalized = raw.trim().toUpperCase();
  if (!ROOM_CODE_REGEX.test(normalized)) {
    throw new MafiaError('ROOM_NOT_FOUND', 'No room matches that 6-character code.');
  }
  return normalized;
}

export function validateUsernameInput(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new MafiaError('INVALID_USERNAME', 'Username must be between 2 and 20 characters.');
  }
  // Strip control characters, zero-width characters, and bidi overrides to prevent spoofing
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .trim();
  if (cleaned.length < 2 || cleaned.length > 20) {
    throw new MafiaError('INVALID_USERNAME', 'Username must be between 2 and 20 characters.');
  }
  return cleaned;
}

export function validateAvatarId(raw: unknown): number {
  if (raw === undefined || raw === null) {
    return 0;
  }
  const parsed = parseAvatarId(raw);
  if (parsed === null) {
    throw new MafiaError(
      'INVALID_TARGET',
      'Avatar must be an integer between 0 and 11 or a valid mafia_01..mafia_12 ID.',
    );
  }
  return parsed;
}

export function validateTimerPreset(raw: unknown): TimerPreset | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string' || !VALID_TIMER_PRESETS.has(raw as TimerPreset)) {
    throw new MafiaError('INVALID_TARGET', 'Invalid timer preset.');
  }
  return raw as TimerPreset;
}

export function validateBooleanOptional(raw: unknown, fieldName: string): boolean | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'boolean') {
    throw new MafiaError('INVALID_TARGET', `${fieldName} must be a boolean.`);
  }
  return raw;
}

export function validateRoomVisibility(raw: unknown): RoomVisibility | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string' || !VALID_ROOM_VISIBILITIES.has(raw as RoomVisibility)) {
    throw new MafiaError('INVALID_TARGET', 'Room visibility must be "public" or "private".');
  }
  return raw as RoomVisibility;
}

export function validateRoleConfigInput(raw: unknown): RoleConfig | undefined {
  if (raw === undefined) return undefined;
  if (!isPlainObject(raw)) {
    throw new MafiaError('INVALID_ROLE_CONFIG', 'Role configuration must be an object.');
  }
  const mafia = Number(raw.mafia);
  const doctor = Number(raw.doctor);
  const detective = Number(raw.detective);
  if (
    !Number.isInteger(mafia) ||
    !Number.isInteger(doctor) ||
    !Number.isInteger(detective)
  ) {
    throw new MafiaError(
      'INVALID_ROLE_CONFIG',
      'Mafia, Doctor, and Detective counts must be whole numbers.',
    );
  }
  if (mafia < 0 || doctor < 0 || detective < 0) {
    throw new MafiaError('INVALID_ROLE_CONFIG', 'Role counts cannot be negative.');
  }
  return { mafia, doctor, detective };
}

export function validateEnabledRolesInput(
  raw: unknown,
): Partial<RoomSettings['enabled_roles']> | undefined {
  if (raw === undefined) return undefined;
  if (!isPlainObject(raw)) {
    throw new MafiaError('INVALID_ROLE_CONFIG', 'Enabled roles must be an object.');
  }
  const result: Partial<RoomSettings['enabled_roles']> = {};
  if (raw.jester !== undefined) {
    if (typeof raw.jester !== 'boolean') {
      throw new MafiaError('INVALID_ROLE_CONFIG', 'Jester setting must be a boolean.');
    }
    result.jester = raw.jester;
  }
  if (raw.bodyguard !== undefined) {
    if (typeof raw.bodyguard !== 'boolean') {
      throw new MafiaError('INVALID_ROLE_CONFIG', 'Bodyguard setting must be a boolean.');
    }
    result.bodyguard = raw.bodyguard;
  }
  if (raw.serial_killer !== undefined) {
    if (typeof raw.serial_killer !== 'boolean') {
      throw new MafiaError('INVALID_ROLE_CONFIG', 'Serial Killer setting must be a boolean.');
    }
    result.serial_killer = raw.serial_killer;
  }
  return result;
}

export function validateBotCount(raw: unknown): number {
  const num = raw === undefined ? 1 : Number(raw);
  if (!Number.isInteger(num) || num < 1 || num > 14) {
    throw new MafiaError('INVALID_TARGET', 'Bot count must be an integer between 1 and 14.');
  }
  return num;
}

export function validateNightActionInput(raw: unknown): NightActionKind {
  if (typeof raw !== 'string' || !VALID_NIGHT_ACTIONS.has(raw as NightActionKind)) {
    throw new MafiaError('INVALID_TARGET', 'Invalid night action.');
  }
  return raw as NightActionKind;
}

export function validateChatChannelInput(raw: unknown): ChatChannel {
  if (typeof raw !== 'string' || !VALID_CHAT_CHANNELS.has(raw as ChatChannel)) {
    throw new MafiaError('INVALID_CHANNEL', 'Invalid chat channel.');
  }
  return raw as ChatChannel;
}

export function validateChatBodyInput(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new MafiaError('INVALID_TARGET', 'Message must be text.');
  }
  const cleaned = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .trim();
  if (cleaned.length === 0 || cleaned.length > 300) {
    throw new MafiaError('INVALID_TARGET', 'Message must be between 1 and 300 characters.');
  }
  return cleaned;
}

export function validateExpectedPhase(raw: unknown): GamePhase | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string' || !VALID_GAME_PHASES.has(raw as GamePhase)) {
    throw new MafiaError('WRONG_PHASE', 'Invalid expected game phase.');
  }
  return raw as GamePhase;
}

export function validateExpectedDay(raw: unknown): number | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > 200) {
    throw new MafiaError('WRONG_PHASE', 'Invalid expected game day.');
  }
  return raw;
}

export function validateReactionInput(
  rawEmoji: unknown,
  rawTargetName: unknown,
  members: RoomMember[]
): { emoji: string; targetName?: string } {
  if (typeof rawEmoji !== 'string' || !ALLOWED_REACTIONS.has(rawEmoji.trim())) {
    throw new MafiaError('INVALID_TARGET', 'Invalid reaction type.');
  }

  let targetName: string | undefined;
  if (rawTargetName !== undefined && rawTargetName !== null && rawTargetName !== '') {
    if (typeof rawTargetName !== 'string') {
      throw new MafiaError('INVALID_TARGET', 'Invalid reaction target.');
    }
    const candidate = rawTargetName.trim();
    const matchedMember = members.find((m) => m.username === candidate);
    if (!matchedMember) {
      throw new MafiaError('INVALID_TARGET', 'Reaction target must be a member of this room.');
    }
    targetName = matchedMember.username;
  }

  return { emoji: rawEmoji.trim(), targetName };
}
