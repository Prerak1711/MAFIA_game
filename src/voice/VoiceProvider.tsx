import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ClientGameSnapshot, VoiceAccessReason, VoiceChannelKind } from '../shared/types';
import { detectTransportMode, mafiaApi } from '../services/api';
import { audioEngine } from '../services/audio';
import { MafiaVoiceClient } from './voiceClient';
import {
  DEFAULT_VOICE_SETTINGS,
  clampVoiceVolume,
  computeDesiredVoiceState,
  getVoiceChannelTheme,
  isEditableKeyboardTarget,
  loadVoiceSettings,
  resolveDeafenToggle,
  saveVoiceSettings,
} from './voiceStateMachine';
import type {
  VoiceClientError,
  VoiceConnectionStatus,
  VoiceInputMode,
  VoiceParticipantState,
  VoiceSettings,
  VoiceStateSnapshot,
  VoiceThemeMeta,
} from './voiceTypes';

export interface VoiceContextValue extends VoiceStateSnapshot {
  theme: VoiceThemeMeta;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  toggleDrawer: () => void;
  toggleMic: () => Promise<void>;
  setPttPressed: (pressed: boolean) => Promise<void>;
  toggleDeafen: () => Promise<void>;
  setVolume: (volume: number) => void;
  setInputMode: (mode: VoiceInputMode) => Promise<void>;
  setAutoDuckMusic: (enabled: boolean) => void;
  toggleLocalParticipantMute: (uid: string) => void;
  unlockAudioPlayback: () => Promise<void>;
  retryConnection: () => void;
  forceDisconnect: () => Promise<void>;
  isUserSpeaking: (uid: string) => boolean;
}

const NOOP_ASYNC = async () => {};

const DEFAULT_CONTEXT: VoiceContextValue = {
  status: 'idle',
  channelKind: 'none',
  channelLabel: 'Voice Silenced',
  reason: null,
  isMicMuted: true,
  isDeafened: false,
  isPttActive: false,
  audioPlaybackBlocked: false,
  participants: [],
  speakingUserIds: [],
  error: null,
  settings: DEFAULT_VOICE_SETTINGS,
  isOnlineAuthenticated: false,
  theme: getVoiceChannelTheme('none'),
  drawerOpen: false,
  setDrawerOpen: () => {},
  toggleDrawer: () => {},
  toggleMic: NOOP_ASYNC,
  setPttPressed: NOOP_ASYNC,
  toggleDeafen: NOOP_ASYNC,
  setVolume: () => {},
  setInputMode: NOOP_ASYNC,
  setAutoDuckMusic: () => {},
  toggleLocalParticipantMute: () => {},
  unlockAudioPlayback: NOOP_ASYNC,
  retryConnection: () => {},
  forceDisconnect: NOOP_ASYNC,
  isUserSpeaking: () => false,
};

const VoiceContext = createContext<VoiceContextValue>(DEFAULT_CONTEXT);

export function useVoice(): VoiceContextValue {
  return useContext(VoiceContext);
}

export interface VoiceProviderProps {
  snapshot: ClientGameSnapshot | null;
  currentUserId: string;
  isFirebaseAuthenticated: boolean;
  wsConnected: boolean;
  voiceSyncNonce: number;
  children: React.ReactNode;
}

export const VoiceProvider: React.FC<VoiceProviderProps> = ({
  snapshot,
  currentUserId,
  isFirebaseAuthenticated,
  wsConnected,
  voiceSyncNonce,
  children,
}) => {
  const [transportIsRemote, setTransportIsRemote] = useState(false);
  const [settings, setSettings] = useState<VoiceSettings>(() => loadVoiceSettings());
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [status, setStatus] = useState<VoiceConnectionStatus>('idle');
  const [channelKind, setChannelKind] = useState<VoiceChannelKind>('none');
  const [channelLabel, setChannelLabel] = useState<string>('Voice Silenced');
  const [reason, setReason] = useState<VoiceAccessReason | null>(null);
  const [isMicMuted, setIsMicMuted] = useState(true);
  const [isDeafened, setIsDeafened] = useState(false);
  const [isPttActive, setIsPttActive] = useState(false);
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const [participants, setParticipants] = useState<VoiceParticipantState[]>([]);
  const [speakingUserIds, setSpeakingUserIds] = useState<string[]>([]);
  const [error, setError] = useState<VoiceClientError | null>(null);
  const [manualRetryNonce, setManualRetryNonce] = useState(0);

  const clientRef = useRef<MafiaVoiceClient | null>(null);
  const transitionSeqRef = useRef(0);
  const activeRevisionRef = useRef<string | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const duckReleaseTimerRef = useRef<number | null>(null);
  const isDeafenedRef = useRef(isDeafened);
  const isMicMutedRef = useRef(isMicMuted);
  const settingsRef = useRef(settings);
  const statusRef = useRef(status);

  isDeafenedRef.current = isDeafened;
  isMicMutedRef.current = isMicMuted;
  settingsRef.current = settings;
  statusRef.current = status;

  useEffect(() => {
    let mounted = true;
    detectTransportMode()
      .then((mode) => {
        if (mounted) setTransportIsRemote(mode === 'remote');
      })
      .catch(() => {
        if (mounted) setTransportIsRemote(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const isOnlineAuthenticated = isFirebaseAuthenticated && transportIsRemote;

  const desired = useMemo(
    () =>
      computeDesiredVoiceState({
        room: snapshot?.room ?? null,
        game: snapshot?.game ?? null,
        myRole: snapshot?.my_role ?? null,
        currentUserId,
        isOnlineAuthenticated,
      }),
    [
      snapshot?.room,
      snapshot?.game,
      snapshot?.my_role,
      currentUserId,
      isOnlineAuthenticated,
    ]
  );

  // Initialize singleton MafiaVoiceClient once
  if (!clientRef.current) {
    clientRef.current = new MafiaVoiceClient({
      onConnectionStateChange: (next) => {
        if (next === 'connecting') setStatus('connecting');
        else if (next === 'connected') setStatus('connected');
        else if (next === 'reconnecting') setStatus('reconnecting');
        else if (next === 'disconnected') {
          setStatus((prev) => (prev === 'silent' || prev === 'unavailable' ? prev : 'idle'));
        }
      },
      onParticipantsChange: (nextParticipants, nextSpeaking) => {
        setParticipants(nextParticipants);
        setSpeakingUserIds(nextSpeaking);
      },
      onMicMutedChange: (muted) => {
        setIsMicMuted(muted);
        if (muted) setIsPttActive(false);
      },
      onAudioPlaybackBlockedChange: (blocked) => {
        setAudioPlaybackBlocked(blocked);
      },
      onError: (err) => {
        setError(err);
        if (err && err.code !== 'MIC_PERMISSION_DENIED' && err.code !== 'MIC_NOT_FOUND') {
          setStatus('error');
        }
      },
      onDuplicateTabDisconnect: () => {
        activeRevisionRef.current = null;
        if (retryTimerRef.current) {
          window.clearTimeout(retryTimerRef.current);
          retryTimerRef.current = null;
        }
      },
      onUnexpectedDisconnect: () => {
        activeRevisionRef.current = null;
        if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = window.setTimeout(() => {
          setManualRetryNonce((n) => n + 1);
        }, 2000);
      },
    });
  }

  // Persist voice settings & apply volume to active WebRTC tracks
  useEffect(() => {
    saveVoiceSettings(settings);
    clientRef.current?.setMasterVolume(settings.volume);
  }, [settings]);

  // Apply deafen state to WebRTC client
  useEffect(() => {
    clientRef.current?.setDeafened(isDeafened);
  }, [isDeafened]);

  // Gentle background music auto-ducking while anyone is actively speaking
  useEffect(() => {
    const shouldDuck =
      settings.autoDuckMusic &&
      status === 'connected' &&
      !isDeafened &&
      speakingUserIds.length > 0;

    if (duckReleaseTimerRef.current) {
      window.clearTimeout(duckReleaseTimerRef.current);
      duckReleaseTimerRef.current = null;
    }

    if (shouldDuck) {
      audioEngine.setVoiceDucking(true);
    } else {
      duckReleaseTimerRef.current = window.setTimeout(() => {
        audioEngine.setVoiceDucking(false);
        duckReleaseTimerRef.current = null;
      }, 900);
    }

    return () => {
      if (duckReleaseTimerRef.current) {
        window.clearTimeout(duckReleaseTimerRef.current);
        duckReleaseTimerRef.current = null;
      }
    };
  }, [settings.autoDuckMusic, status, isDeafened, speakingUserIds.length]);

  // Always release music ducking & hardware mic on unmount or page unload
  useEffect(() => {
    const handleBeforeUnload = () => {
      void clientRef.current?.disconnect();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      audioEngine.setVoiceDucking(false);
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
      void clientRef.current?.disconnect();
    };
  }, []);

  // Reconcile LiveKit voice connection strictly against authoritative room/phase state
  const activeRoomId = snapshot?.room?.id ?? null;

  useEffect(() => {
    const seq = ++transitionSeqRef.current;

    if (retryTimerRef.current) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }

    const syncVoice = async () => {
      const client = clientRef.current;
      if (!client) return;

      // 1. Not in a room at all -> full teardown
      if (!activeRoomId || !desired.revisionKey) {
        activeRevisionRef.current = null;
        await client.disconnect();
        if (transitionSeqRef.current !== seq) return;
        setChannelKind('none');
        setChannelLabel('Voice Silenced');
        setReason(null);
        setError(null);
        setDrawerOpen(false);
        setStatus('idle');
        return;
      }

      // 2. Offline solo / unauthenticated guest mode -> stay cleanly unavailable without errors
      if (!isOnlineAuthenticated) {
        activeRevisionRef.current = null;
        await client.disconnect();
        if (transitionSeqRef.current !== seq) return;
        setChannelKind('none');
        setChannelLabel('Online Voice Unavailable');
        setReason('VOICE_DISABLED');
        setError(null);
        setStatus('unavailable');
        return;
      }

      // 3. Strictly silent phase (Role Reveal, Elimination, Non-Mafia Night)
      if (!desired.shouldRequestToken) {
        activeRevisionRef.current = desired.revisionKey;
        await client.disconnect();
        if (transitionSeqRef.current !== seq) return;
        setChannelKind('none');
        setChannelLabel(desired.silentReasonLabel);
        setReason('PHASE_SILENT');
        setError(null);
        setStatus('silent');
        return;
      }

      // 4. Already connected to this exact logical channel & not forced to resync
      if (
        activeRevisionRef.current === desired.revisionKey &&
        client.isConnected() &&
        voiceSyncNonce === 0 &&
        manualRetryNonce === 0
      ) {
        return;
      }

      // Avoid disconnecting unnecessarily if already connected to the same revision
      // and this effect only re-ran because of an unrelated ws reconnect while healthy
      if (
        activeRevisionRef.current === desired.revisionKey &&
        client.isConnected() &&
        error === null
      ) {
        return;
      }

      // 5. Phase or channel switched -> disconnect old channel first (guarantees start-muted)
      await client.disconnect();
      if (transitionSeqRef.current !== seq) return;

      setStatus('connecting');
      setError(null);
      setChannelKind(desired.expectedChannelKind);
      setChannelLabel(desired.silentReasonLabel);

      try {
        const res = await mafiaApi.getVoiceToken(activeRoomId);
        if (transitionSeqRef.current !== seq) return;

        setReason(res.reason);
        setChannelKind(res.channel_kind);
        setChannelLabel(res.channel_label);

        if (!res.allowed || !res.token || !res.ws_url) {
          activeRevisionRef.current = desired.revisionKey;
          if (res.reason === 'VOICE_DISABLED') {
            setStatus('unavailable');
          } else {
            setStatus('silent');
          }
          return;
        }

        await client.connect(res.ws_url, res.token);
        if (transitionSeqRef.current !== seq) {
          await client.disconnect();
          return;
        }

        client.setMasterVolume(settingsRef.current.volume);
        client.setDeafened(isDeafenedRef.current);
        activeRevisionRef.current = desired.revisionKey;
      } catch {
        if (transitionSeqRef.current !== seq) return;
        activeRevisionRef.current = null;
        setError({
          code: 'TOKEN_FAILED',
          message: 'Unable to join voice channel. Tap retry to reconnect.',
        });
        setStatus('error');
      }
    };

    void syncVoice();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeRoomId,
    desired.revisionKey,
    desired.shouldRequestToken,
    desired.expectedChannelKind,
    desired.silentReasonLabel,
    isOnlineAuthenticated,
    wsConnected,
    voiceSyncNonce,
    manualRetryNonce,
  ]);

  // Mobile background -> foreground visibility recovery
  useEffect(() => {
    const onVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        activeRoomId &&
        isOnlineAuthenticated &&
        desired.shouldRequestToken &&
        !clientRef.current?.isConnected() &&
        statusRef.current !== 'connecting' &&
        error?.code !== 'DUPLICATE_TAB'
      ) {
        activeRevisionRef.current = null;
        setManualRetryNonce((n) => n + 1);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [activeRoomId, isOnlineAuthenticated, desired.shouldRequestToken, error?.code]);

  const toggleMic = useCallback(async () => {
    const client = clientRef.current;
    if (!client || !client.isConnected()) return;
    await client.unlockAudioPlayback();
    const wantUnmute = isMicMutedRef.current;
    if (wantUnmute && isDeafenedRef.current) {
      setIsDeafened(false);
      client.setDeafened(false);
    }
    await client.setMicrophoneEnabled(wantUnmute);
  }, []);

  const setPttPressed = useCallback(async (pressed: boolean) => {
    const client = clientRef.current;
    if (!client || !client.isConnected()) {
      setIsPttActive(false);
      return;
    }
    if (pressed) {
      await client.unlockAudioPlayback();
      if (isDeafenedRef.current) {
        setIsDeafened(false);
        client.setDeafened(false);
      }
      setIsPttActive(true);
      const ok = await client.setMicrophoneEnabled(true);
      if (!ok) setIsPttActive(false);
    } else {
      setIsPttActive(false);
      await client.setMicrophoneEnabled(false);
    }
  }, []);

  // Desktop Push-to-Talk hotkey (`V`) when PTT mode is active
  useEffect(() => {
    if (settings.inputMode !== 'ptt' || status !== 'connected') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key !== 'v' && e.key !== 'V') return;
      if (isEditableKeyboardTarget(e.target as HTMLElement | null)) return;
      e.preventDefault();
      void setPttPressed(true);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key !== 'v' && e.key !== 'V') return;
      void setPttPressed(false);
    };

    const onBlur = () => {
      void setPttPressed(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [settings.inputMode, status, setPttPressed]);

  const toggleDeafen = useCallback(async () => {
    const next = resolveDeafenToggle({
      isDeafened: isDeafenedRef.current,
      isMicMuted: isMicMutedRef.current,
    });
    setIsDeafened(next.isDeafened);
    clientRef.current?.setDeafened(next.isDeafened);
    if (next.isMicMuted && !isMicMutedRef.current) {
      setIsPttActive(false);
      await clientRef.current?.setMicrophoneEnabled(false);
    }
  }, []);

  const setVolume = useCallback((volume: number) => {
    setSettings((prev) => ({ ...prev, volume: clampVoiceVolume(volume) }));
  }, []);

  const setInputMode = useCallback(async (mode: VoiceInputMode) => {
    setSettings((prev) => ({ ...prev, inputMode: mode }));
    if (mode === 'ptt' && !isMicMutedRef.current) {
      setIsPttActive(false);
      await clientRef.current?.setMicrophoneEnabled(false);
    }
  }, []);

  const setAutoDuckMusic = useCallback((enabled: boolean) => {
    setSettings((prev) => ({ ...prev, autoDuckMusic: enabled }));
    if (!enabled) {
      audioEngine.setVoiceDucking(false);
    }
  }, []);

  const toggleLocalParticipantMute = useCallback((uid: string) => {
    clientRef.current?.toggleLocalParticipantMute(uid);
  }, []);

  const unlockAudioPlayback = useCallback(async () => {
    await clientRef.current?.unlockAudioPlayback();
  }, []);

  const retryConnection = useCallback(() => {
    activeRevisionRef.current = null;
    setError(null);
    setManualRetryNonce((n) => n + 1);
  }, []);

  const forceDisconnect = useCallback(async () => {
    transitionSeqRef.current += 1;
    activeRevisionRef.current = null;
    setDrawerOpen(false);
    await clientRef.current?.disconnect();
    setStatus('idle');
    setChannelKind('none');
  }, []);

  const speakingSet = useMemo(() => new Set(speakingUserIds), [speakingUserIds]);
  const isUserSpeaking = useCallback(
    (uid: string) => status === 'connected' && speakingSet.has(uid),
    [status, speakingSet]
  );

  const theme = useMemo(
    () => getVoiceChannelTheme(channelKind, channelLabel),
    [channelKind, channelLabel]
  );

  const value = useMemo<VoiceContextValue>(
    () => ({
      status,
      channelKind,
      channelLabel,
      reason,
      isMicMuted,
      isDeafened,
      isPttActive,
      audioPlaybackBlocked,
      participants,
      speakingUserIds,
      error,
      settings,
      isOnlineAuthenticated,
      theme,
      drawerOpen,
      setDrawerOpen,
      toggleDrawer: () => setDrawerOpen((prev) => !prev),
      toggleMic,
      setPttPressed,
      toggleDeafen,
      setVolume,
      setInputMode,
      setAutoDuckMusic,
      toggleLocalParticipantMute,
      unlockAudioPlayback,
      retryConnection,
      forceDisconnect,
      isUserSpeaking,
    }),
    [
      status,
      channelKind,
      channelLabel,
      reason,
      isMicMuted,
      isDeafened,
      isPttActive,
      audioPlaybackBlocked,
      participants,
      speakingUserIds,
      error,
      settings,
      isOnlineAuthenticated,
      theme,
      drawerOpen,
      toggleMic,
      setPttPressed,
      toggleDeafen,
      setVolume,
      setInputMode,
      setAutoDuckMusic,
      toggleLocalParticipantMute,
      unlockAudioPlayback,
      retryConnection,
      forceDisconnect,
      isUserSpeaking,
    ]
  );

  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>;
};
