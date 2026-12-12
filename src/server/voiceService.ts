import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import type { VoiceTokenResponse } from '../shared/types.ts';
import type { LiveKitConfig } from './voiceConfig.ts';
import {
  deriveOpaqueLiveKitRoomName,
  VOICE_CHANNEL_LABELS,
  type ResolvedVoiceAccess,
} from './voiceAccess.ts';

export interface MintTokenParams {
  roomName: string;
  uid: string;
  displayName: string;
  avatarId: number;
  canPublish: boolean;
  canSubscribe: boolean;
  ttlSeconds: number;
}

export interface VoiceTransportAdapter {
  readonly wsUrl: string;
  readonly roomHmacSecret: string;
  mintToken(params: MintTokenParams): Promise<string>;
  removeParticipant(roomName: string, uid: string): Promise<void>;
  deleteRoom(roomName: string): Promise<void>;
}

const DEFAULT_TOKEN_TTL_SECONDS = 600; // 10 minutes short-lived JWT

function isNotFoundLiveKitError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { status?: number; code?: string | number; message?: string };
  if (e.status === 404 || e.code === 404 || e.code === 'not_found') return true;
  const msg = String(e.message ?? '').toLowerCase();
  return msg.includes('not found') || msg.includes('does not exist') || msg.includes('404');
}

export class LiveKitVoiceTransportAdapter implements VoiceTransportAdapter {
  readonly wsUrl: string;
  readonly roomHmacSecret: string;
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly roomService: RoomServiceClient;

  constructor(config: LiveKitConfig) {
    this.wsUrl = config.wsUrl;
    this.roomHmacSecret = config.roomHmacSecret;
    this.apiKey = config.apiKey;
    this.apiSecret = config.apiSecret;
    this.roomService = new RoomServiceClient(config.httpUrl, config.apiKey, config.apiSecret);
  }

  async mintToken(params: MintTokenParams): Promise<string> {
    const token = new AccessToken(this.apiKey, this.apiSecret, {
      identity: params.uid,
      name: params.displayName,
      // Strictly non-secret visual metadata only — NEVER include role or team
      metadata: JSON.stringify({ avatar_id: params.avatarId }),
      ttl: params.ttlSeconds,
    });

    token.addGrant({
      roomJoin: true,
      room: params.roomName,
      canPublish: params.canPublish,
      canSubscribe: params.canSubscribe,
      canPublishData: false,
    });

    return token.toJwt();
  }

  async removeParticipant(roomName: string, uid: string): Promise<void> {
    try {
      await this.roomService.removeParticipant(roomName, uid);
    } catch (err) {
      if (isNotFoundLiveKitError(err)) return;
      throw err;
    }
  }

  async deleteRoom(roomName: string): Promise<void> {
    try {
      await this.roomService.deleteRoom(roomName);
    } catch (err) {
      if (isNotFoundLiveKitError(err)) return;
      throw err;
    }
  }
}

export class VoiceService {
  private readonly adapter: VoiceTransportAdapter | null;
  private readonly nowFn: () => number;

  constructor(adapter: VoiceTransportAdapter | null, nowFn: () => number = () => Date.now()) {
    this.adapter = adapter;
    this.nowFn = nowFn;
  }

  isEnabled(): boolean {
    return this.adapter !== null;
  }

  deriveRoomName(scopeKey: string): string | null {
    if (!this.adapter) return null;
    return deriveOpaqueLiveKitRoomName(scopeKey, this.adapter.roomHmacSecret);
  }

  async issueVoiceToken(params: {
    access: ResolvedVoiceAccess;
    uid: string;
    displayName: string;
    avatarId: number;
  }): Promise<VoiceTokenResponse> {
    const { access, uid, displayName, avatarId } = params;

    if (!this.adapter) {
      return {
        allowed: false,
        channel_kind: 'none',
        channel_label: VOICE_CHANNEL_LABELS.none,
        reason: 'VOICE_DISABLED',
        voice_revision: `${access.voiceRevision}:disabled`,
      };
    }

    if (!access.allowed || !access.roomScopeKey) {
      return {
        allowed: false,
        channel_kind: 'none',
        channel_label: access.channelLabel,
        reason: access.reason,
        voice_revision: access.voiceRevision,
      };
    }

    const roomName = deriveOpaqueLiveKitRoomName(
      access.roomScopeKey,
      this.adapter.roomHmacSecret
    );
    const ttlSeconds = DEFAULT_TOKEN_TTL_SECONDS;
    const token = await this.adapter.mintToken({
      roomName,
      uid,
      displayName,
      avatarId,
      canPublish: access.canPublish,
      canSubscribe: access.canSubscribe,
      ttlSeconds,
    });

    return {
      allowed: true,
      channel_kind: access.channelKind,
      channel_label: access.channelLabel,
      reason: 'OK',
      voice_revision: access.voiceRevision,
      ws_url: this.adapter.wsUrl,
      token,
      expires_at: this.nowFn() + ttlSeconds * 1000,
    };
  }

  /**
   * Actively evicts a single participant from one or more logical LiveKit room scopes.
   * Non-blocking caller safe: retries once on transient errors and logs sanitized telemetry.
   */
  async evictParticipantFromScopes(scopeKeys: string[], uid: string): Promise<void> {
    if (!this.adapter || scopeKeys.length === 0) return;
    const uniqueScopes = Array.from(new Set(scopeKeys));

    await Promise.all(
      uniqueScopes.map(async (scopeKey) => {
        const roomName = deriveOpaqueLiveKitRoomName(scopeKey, this.adapter!.roomHmacSecret);
        try {
          await this.adapter!.removeParticipant(roomName, uid);
        } catch {
          try {
            await this.adapter!.removeParticipant(roomName, uid);
          } catch (retryErr) {
            console.error(
              JSON.stringify({
                level: 'error',
                event: 'voice_evict_participant_failed',
                roomName,
                detail: retryErr instanceof Error ? retryErr.name : 'unknown_error',
              })
            );
          }
        }
      })
    );
  }

  /**
   * Actively closes expired phase rooms on LiveKit so stragglers cannot linger after phase switches.
   */
  async closeRoomScopes(scopeKeys: string[]): Promise<void> {
    if (!this.adapter || scopeKeys.length === 0) return;
    const uniqueScopes = Array.from(new Set(scopeKeys));

    await Promise.all(
      uniqueScopes.map(async (scopeKey) => {
        const roomName = deriveOpaqueLiveKitRoomName(scopeKey, this.adapter!.roomHmacSecret);
        try {
          await this.adapter!.deleteRoom(roomName);
        } catch {
          try {
            await this.adapter!.deleteRoom(roomName);
          } catch (retryErr) {
            console.error(
              JSON.stringify({
                level: 'error',
                event: 'voice_close_room_failed',
                roomName,
                detail: retryErr instanceof Error ? retryErr.name : 'unknown_error',
              })
            );
          }
        }
      })
    );
  }
}
