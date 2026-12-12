import type { VoiceAccessReason, VoiceChannelKind } from '../shared/types';

export type VoiceConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'silent'
  | 'unavailable'
  | 'error';

export type VoiceInputMode = 'toggle' | 'ptt';

export type VoiceErrorCode =
  | 'MIC_PERMISSION_DENIED'
  | 'MIC_NOT_FOUND'
  | 'DUPLICATE_TAB'
  | 'NETWORK_ERROR'
  | 'AUTH_REQUIRED'
  | 'TOKEN_FAILED'
  | 'VOICE_UNAVAILABLE';

export interface VoiceSettings {
  volume: number; // 0.0 to 1.0
  inputMode: VoiceInputMode;
  autoDuckMusic: boolean;
}

export interface VoiceParticipantState {
  uid: string;
  username: string;
  avatarId: number;
  isLocal: boolean;
  isSpeaking: boolean;
  isMicMuted: boolean;
  isLocallyMuted: boolean;
}

export interface VoiceThemeMeta {
  kind: VoiceChannelKind;
  title: string;
  subtitle: string;
  accentHex: string;
  badgeText: string;
  isPrivate: boolean;
}

export interface VoiceClientError {
  code: VoiceErrorCode;
  message: string;
}

export interface VoiceStateSnapshot {
  status: VoiceConnectionStatus;
  channelKind: VoiceChannelKind;
  channelLabel: string;
  reason: VoiceAccessReason | null;
  isMicMuted: boolean;
  isDeafened: boolean;
  isPttActive: boolean;
  audioPlaybackBlocked: boolean;
  participants: VoiceParticipantState[];
  speakingUserIds: string[];
  error: VoiceClientError | null;
  settings: VoiceSettings;
  isOnlineAuthenticated: boolean;
}
