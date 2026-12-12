import {
  AudioPresets,
  ConnectionState,
  DisconnectReason,
  Room,
  RoomEvent,
  Track,
  type Participant,
  type RemoteAudioTrack,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
} from 'livekit-client';
import type { VoiceClientError, VoiceParticipantState } from './voiceTypes';
import { clampVoiceVolume, shouldAutoRetryDisconnect } from './voiceStateMachine';

export interface VoiceClientCallbacks {
  onConnectionStateChange: (state: 'connecting' | 'connected' | 'reconnecting' | 'disconnected') => void;
  onParticipantsChange: (participants: VoiceParticipantState[], speakingUids: string[]) => void;
  onMicMutedChange: (muted: boolean) => void;
  onAudioPlaybackBlockedChange: (blocked: boolean) => void;
  onError: (error: VoiceClientError | null) => void;
  onDuplicateTabDisconnect: () => void;
  onUnexpectedDisconnect: (reasonName: string) => void;
}

function parseAvatarId(metadata: string | undefined): number {
  if (!metadata) return 0;
  try {
    const parsed = JSON.parse(metadata) as { avatar_id?: unknown };
    const id = Number(parsed.avatar_id);
    return Number.isInteger(id) && id >= 0 && id <= 11 ? id : 0;
  } catch {
    return 0;
  }
}

function mapMediaError(err: unknown): VoiceClientError {
  const name = (err as { name?: string })?.name ?? '';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || /permission/i.test(msg)) {
    return {
      code: 'MIC_PERMISSION_DENIED',
      message: 'Microphone permission was denied. Allow mic access in your browser settings.',
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      code: 'MIC_NOT_FOUND',
      message: 'No microphone was detected on this device.',
    };
  }
  return {
    code: 'NETWORK_ERROR',
    message: 'Unable to activate microphone right now. Please try again.',
  };
}

/**
 * Encapsulates a single LiveKit WebRTC Room session with strict audio-only defaults,
 * automatic start-muted enforcement, clean <audio> DOM lifecycle, and mobile Safari unlock.
 */
export class MafiaVoiceClient {
  private room: Room | null = null;
  private callbacks: VoiceClientCallbacks;
  private audioElements = new Map<string, HTMLAudioElement>();
  private remoteTracks = new Map<string, RemoteAudioTrack>();
  private locallyMutedUids = new Set<string>();
  private speakingUids = new Set<string>();
  private masterVolume = 0.85;
  private isDeafened = false;
  private micMuted = true;
  private intentionalDisconnect = false;

  constructor(callbacks: VoiceClientCallbacks) {
    this.callbacks = callbacks;
  }

  async connect(wsUrl: string, token: string): Promise<void> {
    await this.disconnect();
    this.intentionalDisconnect = false;
    this.micMuted = true;
    this.speakingUids.clear();
    this.callbacks.onError(null);
    this.callbacks.onMicMutedChange(true);
    this.callbacks.onConnectionStateChange('connecting');

    const room = new Room({
      adaptiveStream: false,
      dynacast: false,
      stopLocalTrackOnUnpublish: true,
      audioCaptureDefaults: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
      publishDefaults: {
        audioPreset: AudioPresets.speech,
        dtx: true,
        red: true,
      },
    });
    this.room = room;

    room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _pub: RemoteTrackPublication, participant: RemoteParticipant) => {
      if (track.kind !== Track.Kind.Audio) return;
      const audioTrack = track as RemoteAudioTrack;
      this.attachRemoteAudio(participant.identity, audioTrack);
      this.emitParticipants();
    });

    room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack, _pub: RemoteTrackPublication, participant: RemoteParticipant) => {
      if (track.kind !== Track.Kind.Audio) return;
      this.detachRemoteAudio(participant.identity, track as RemoteAudioTrack);
      this.emitParticipants();
    });

    room.on(RoomEvent.ParticipantConnected, () => this.emitParticipants());
    room.on(RoomEvent.ParticipantDisconnected, (participant: RemoteParticipant) => {
      this.detachRemoteAudio(participant.identity);
      this.speakingUids.delete(participant.identity);
      this.emitParticipants();
    });

    room.on(RoomEvent.TrackMuted, () => this.emitParticipants());
    room.on(RoomEvent.TrackUnmuted, () => this.emitParticipants());
    room.on(RoomEvent.LocalTrackPublished, () => this.emitParticipants());
    room.on(RoomEvent.LocalTrackUnpublished, () => this.emitParticipants());

    room.on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
      this.speakingUids = new Set(speakers.map((s) => s.identity));
      this.emitParticipants();
    });

    room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
      this.callbacks.onAudioPlaybackBlockedChange(!room.canPlaybackAudio);
    });

    room.on(RoomEvent.Reconnecting, () => {
      this.callbacks.onConnectionStateChange('reconnecting');
    });

    room.on(RoomEvent.Reconnected, () => {
      this.callbacks.onError(null);
      this.callbacks.onConnectionStateChange('connected');
      this.emitParticipants();
    });

    room.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
      this.cleanupAllAudioElements();
      this.speakingUids.clear();
      this.micMuted = true;
      this.callbacks.onMicMutedChange(true);
      this.callbacks.onParticipantsChange([], []);

      if (this.intentionalDisconnect) {
        this.callbacks.onConnectionStateChange('disconnected');
        return;
      }

      const reasonName = reason !== undefined ? DisconnectReason[reason] ?? String(reason) : 'UNKNOWN';
      if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
        this.callbacks.onError({
          code: 'DUPLICATE_TAB',
          message: 'Voice chat is active in another tab.',
        });
        this.callbacks.onConnectionStateChange('disconnected');
        this.callbacks.onDuplicateTabDisconnect();
        return;
      }

      this.callbacks.onConnectionStateChange('disconnected');
      if (shouldAutoRetryDisconnect(reasonName)) {
        this.callbacks.onUnexpectedDisconnect(reasonName);
      }
    });

    try {
      await room.connect(wsUrl, token, {
        autoSubscribe: true,
      });

      // Guarantee start-muted on every join / phase switch
      await room.localParticipant.setMicrophoneEnabled(false);
      this.micMuted = true;
      this.callbacks.onMicMutedChange(true);
      this.callbacks.onAudioPlaybackBlockedChange(!room.canPlaybackAudio);
      this.callbacks.onConnectionStateChange('connected');
      this.emitParticipants();
    } catch (err) {
      await this.disconnect();
      this.callbacks.onError({
        code: 'NETWORK_ERROR',
        message: 'Could not connect to voice server. Tap retry to reconnect.',
      });
      throw err;
    }
  }

  async setMicrophoneEnabled(enabled: boolean): Promise<boolean> {
    if (!this.room || this.room.state !== ConnectionState.Connected) {
      this.micMuted = true;
      this.callbacks.onMicMutedChange(true);
      return false;
    }

    try {
      if (enabled) {
        await this.room.localParticipant.setMicrophoneEnabled(
          true,
          {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
          {
            audioPreset: AudioPresets.speech,
            dtx: true,
            red: true,
          }
        );
        this.micMuted = false;
        this.callbacks.onError(null);
      } else {
        await this.room.localParticipant.setMicrophoneEnabled(false);
        this.micMuted = true;
      }
      this.callbacks.onMicMutedChange(this.micMuted);
      this.emitParticipants();
      return !this.micMuted;
    } catch (err) {
      this.micMuted = true;
      this.callbacks.onMicMutedChange(true);
      this.callbacks.onError(mapMediaError(err));
      return false;
    }
  }

  async unlockAudioPlayback(): Promise<void> {
    if (!this.room) return;
    try {
      await this.room.startAudio();
      this.callbacks.onAudioPlaybackBlockedChange(!this.room.canPlaybackAudio);
    } catch {
      // Browser still requires another user gesture
    }
  }

  setMasterVolume(volume: number): void {
    this.masterVolume = clampVoiceVolume(volume);
    this.applyAllRemoteVolumes();
  }

  setDeafened(deafened: boolean): void {
    this.isDeafened = deafened;
    this.applyAllRemoteVolumes();
  }

  toggleLocalParticipantMute(uid: string): void {
    if (this.locallyMutedUids.has(uid)) {
      this.locallyMutedUids.delete(uid);
    } else {
      this.locallyMutedUids.add(uid);
    }
    this.applyAllRemoteVolumes();
    this.emitParticipants();
  }

  isConnected(): boolean {
    return this.room?.state === ConnectionState.Connected;
  }

  async disconnect(): Promise<void> {
    this.intentionalDisconnect = true;
    const room = this.room;
    this.room = null;
    this.speakingUids.clear();
    this.micMuted = true;

    if (room) {
      try {
        await room.localParticipant.setMicrophoneEnabled(false);
      } catch {
        // Ignore cleanup errors
      }
      try {
        await room.disconnect(true);
      } catch {
        // Ignore cleanup errors
      }
    }

    this.cleanupAllAudioElements();
    this.callbacks.onMicMutedChange(true);
    this.callbacks.onAudioPlaybackBlockedChange(false);
    this.callbacks.onParticipantsChange([], []);
  }

  private attachRemoteAudio(uid: string, track: RemoteAudioTrack): void {
    this.detachRemoteAudio(uid);
    this.remoteTracks.set(uid, track);
    const el = track.attach() as HTMLAudioElement;
    el.autoplay = true;
    el.setAttribute('playsinline', 'true');
    el.style.display = 'none';
    el.dataset.voiceParticipant = uid;
    const targetVol = this.computeVolumeForUid(uid);
    el.volume = targetVol;
    el.muted = targetVol <= 0;
    try {
      track.setVolume(targetVol);
    } catch {
      // Fallback uses HTMLAudioElement.volume
    }
    if (typeof document !== 'undefined' && document.body) {
      document.body.appendChild(el);
    }
    this.audioElements.set(uid, el);
  }

  private detachRemoteAudio(uid: string, track?: RemoteAudioTrack): void {
    const existingTrack = track ?? this.remoteTracks.get(uid);
    const el = this.audioElements.get(uid);
    if (existingTrack && el) {
      try {
        existingTrack.detach(el);
      } catch {
        // Ignore
      }
    } else if (existingTrack) {
      try {
        existingTrack.detach();
      } catch {
        // Ignore
      }
    }
    if (el) {
      el.srcObject = null;
      el.remove();
    }
    this.audioElements.delete(uid);
    this.remoteTracks.delete(uid);
  }

  private cleanupAllAudioElements(): void {
    for (const uid of Array.from(this.audioElements.keys())) {
      this.detachRemoteAudio(uid);
    }
    this.audioElements.clear();
    this.remoteTracks.clear();
  }

  private computeVolumeForUid(uid: string): number {
    if (this.isDeafened || this.locallyMutedUids.has(uid)) return 0;
    return this.masterVolume;
  }

  private applyAllRemoteVolumes(): void {
    for (const [uid, el] of this.audioElements.entries()) {
      const vol = this.computeVolumeForUid(uid);
      el.volume = vol;
      el.muted = vol <= 0;
      const track = this.remoteTracks.get(uid);
      if (track) {
        try {
          track.setVolume(vol);
        } catch {
          // Ignore
        }
      }
    }
  }

  private emitParticipants(): void {
    if (!this.room || this.room.state === ConnectionState.Disconnected) {
      this.callbacks.onParticipantsChange([], []);
      return;
    }

    const list: VoiceParticipantState[] = [];
    const local = this.room.localParticipant;
    if (local?.identity) {
      list.push({
        uid: local.identity,
        username: local.name || 'You',
        avatarId: parseAvatarId(local.metadata),
        isLocal: true,
        isSpeaking: this.speakingUids.has(local.identity) && !this.micMuted,
        isMicMuted: this.micMuted,
        isLocallyMuted: false,
      });
    }

    for (const remote of this.room.remoteParticipants.values()) {
      const micPub = remote.getTrackPublication(Track.Source.Microphone);
      const isRemoteMuted = !micPub || micPub.isMuted || !micPub.track;
      list.push({
        uid: remote.identity,
        username: remote.name || 'Player',
        avatarId: parseAvatarId(remote.metadata),
        isLocal: false,
        isSpeaking: this.speakingUids.has(remote.identity) && !isRemoteMuted,
        isMicMuted: isRemoteMuted,
        isLocallyMuted: this.locallyMutedUids.has(remote.identity),
      });
    }

    // Sort: local player first, then active speakers, then alphabetical
    list.sort((a, b) => {
      if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
      if (a.isSpeaking !== b.isSpeaking) return a.isSpeaking ? -1 : 1;
      return a.username.localeCompare(b.username);
    });

    const activeSpeaking = list.filter((p) => p.isSpeaking).map((p) => p.uid);
    this.callbacks.onParticipantsChange(list, activeSpeaking);
  }
}
