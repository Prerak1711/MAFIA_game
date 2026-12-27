import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Home,
  Settings,
  Trophy,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import {
  TIMER_PRESETS,
  type ChatChannel,
  type ClientGameSnapshot,
  type GameHistoryEntry,
  type GamePhase,
  type LeaderboardEntry,
  type NightActionKind,
  type PlayerStats,
  type Profile,
  type ReactionBroadcast,
  type RoomVisibility,
  type TimerPreset,
} from './shared/types';
import { resolveRobotsDirective } from './shared/seo';
import {
  MafiaRealtimeClient,
  detectTransportMode,
  getOrCreateSessionUserId,
  isBackendDatabaseConfigured,
  mafiaApi,
} from './services/api';
import {
  hydrateAndEnsureCloudAccount,
  saveCloudAudioSettings,
  saveCloudProfile,
  subscribeCloudLeaderboard,
  syncCloudMatchOutcome,
} from './services/firebaseSync';
import {
  DEFAULT_AUDIO_SETTINGS,
  audioEngine,
  clampVolume,
  resolveMusicTrack,
  type AudioSettings,
} from './services/audio';
import { AudioControl } from './components/AudioControl';
import { useFirebaseAuth } from './components/FirebaseProvider';
import { MafiaEmblem } from './components/DesignSystem';
import { VoiceProvider } from './voice/VoiceProvider';
import { VoiceFloatingControl } from './voice/VoiceFloatingControl';
import { VoiceDrawer } from './voice/VoiceDrawer';
import { OnboardingScreen, SplashScreen } from './screens/SplashAndOnboarding';
import {
  CreateRoomScreen,
  HomeScreen,
  JoinRoomScreen,
  LobbyScreen,
} from './screens/HomeAndRoomScreens';
import { BrowseRoomsScreen } from './screens/BrowseRoomsScreen';
import {
  EliminationScreen,
  MorningAndDiscussionScreen,
  NightScreen,
  ResultsScreen,
  RoleRevealScreen,
  VotingScreen,
} from './screens/GamePhaseScreens';
import {
  LeaderboardScreen,
  ProfileScreen,
  SettingsScreen,
} from './screens/MetaScreens';

type AppTab = 'home' | 'leaderboard' | 'profile' | 'settings';
type ShellView = 'splash' | 'onboarding' | 'tabs' | 'create_room' | 'join_room' | 'browse_rooms';

const AUDIO_STORAGE_KEY = 'mafia_audio_settings_v1';

function loadAudioSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(AUDIO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AudioSettings>;
      return {
        soundEnabled: parsed.soundEnabled ?? DEFAULT_AUDIO_SETTINGS.soundEnabled,
        musicEnabled: parsed.musicEnabled ?? DEFAULT_AUDIO_SETTINGS.musicEnabled,
        musicVolume: clampVolume(parsed.musicVolume ?? DEFAULT_AUDIO_SETTINGS.musicVolume),
        hapticsEnabled: parsed.hapticsEnabled ?? DEFAULT_AUDIO_SETTINGS.hapticsEnabled,
      };
    }
  } catch {
    // Ignore
  }
  return { ...DEFAULT_AUDIO_SETTINGS };
}

export default function App() {
  const {
    user: firebaseUser,
    authReady,
    signingIn,
    authError,
    signIn,
    logOut,
    clearAuthError,
  } = useFirebaseAuth();

  // Prefer verified Firebase Auth UID when signed in; fall back to local guest ID for offline solo mode
  const userId = firebaseUser?.uid ?? getOrCreateSessionUserId();

  const params = new URLSearchParams(window.location.search);
  const autoStart = params.get('autostart') === '1';
  const inviteCodeParam = params.get('join') ?? '';

  const [booting, setBooting] = useState(true);
  const [view, setView] = useState<ShellView>(autoStart ? 'tabs' : 'splash');
  const [activeTab, setActiveTab] = useState<AppTab>('home');

  const [profile, setProfile] = useState<Profile | null>(null);
  const [stats, setStats] = useState<PlayerStats>({
    user_id: userId,
    games_played: 0,
    wins: 0,
    wins_as_mafia: 0,
    wins_as_town: 0,
    kills: 0,
    correct_votes: 0,
  });
  const [history, setHistory] = useState<GameHistoryEntry[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [cloudLeaderboard, setCloudLeaderboard] = useState<LeaderboardEntry[] | null>(null);

  const [snapshot, setSnapshot] = useState<ClientGameSnapshot | null>(null);
  const [reactions, setReactions] = useState<ReactionBroadcast[]>([]);
  const [wsConnected, setWsConnected] = useState(true);
  const [voiceSyncNonce, setVoiceSyncNonce] = useState(0);
  const [publicRoomsRefreshKey, setPublicRoomsRefreshKey] = useState(0);
  const [toast, setToast] = useState<{ kind: 'error' | 'info'; message: string } | null>(null);

  const [audioSettings, setAudioSettings] = useState<AudioSettings>(loadAudioSettings);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(Date.now());

  const prevPhaseRef = useRef<GamePhase | null>(null);
  const advanceCalledKeyRef = useRef<string | null>(null);
  const cloudHydratedUidRef = useRef<string | null>(null);
  const hydratingUidRef = useRef<string | null>(null);

  const showToast = useCallback((message: string, kind: 'error' | 'info' = 'info') => {
    setToast({ kind, message });
    if (kind === 'error') audioEngine.play('error');
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    return audioEngine.armAutoplayUnlock();
  }, []);

  useEffect(() => {
    audioEngine.configure(audioSettings);
    try {
      localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(audioSettings));
    } catch {
      // Ignore storage errors
    }
  }, [audioSettings]);

  useEffect(() => {
    if (authError) {
      showToast(authError, 'error');
      clearAuthError();
    }
  }, [authError, clearAuthError, showToast]);

  const refreshMeta = useCallback(async () => {
    try {
      await detectTransportMode();
      const [profRes, lbRes] = await Promise.all([
        mafiaApi.getProfile(),
        mafiaApi.getLeaderboard(),
      ]);
      const useAuthoritativeServerDb = isBackendDatabaseConfigured();

      if (useAuthoritativeServerDb) {
        setProfile(profRes.profile);
        setStats(profRes.stats);
        setHistory(profRes.history);
      } else {
        setProfile((prev) => profRes.profile ?? prev);
        setStats((prev) =>
          profRes.stats.games_played >= prev.games_played ? profRes.stats : prev
        );
        if (profRes.history.length > 0) {
          setHistory((prev) => {
            const seen = new Set(profRes.history.map((h) => h.game_id));
            return [...profRes.history, ...prev.filter((h) => !seen.has(h.game_id))];
          });
        }
      }
      setLeaderboard(lbRes.leaderboard);
      return {
        profile: profRes.profile,
        stats: profRes.stats,
        history: profRes.history,
      };
    } catch {
      return null;
    }
  }, []);

  // Restore profile, stats, and match history once authenticated with Google
  const firebaseUid = firebaseUser?.uid ?? null;
  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser || !firebaseUid) {
      cloudHydratedUidRef.current = null;
      hydratingUidRef.current = null;
      setCloudLeaderboard(null);
      return;
    }

    let active = true;
    let unsubscribeLeaderboard: (() => void) | null = null;

    const hydrate = async () => {
      // Prevent duplicate concurrent or repeated profile initialization for the same UID
      if (
        hydratingUidRef.current === firebaseUid ||
        cloudHydratedUidRef.current === firebaseUid
      ) {
        return;
      }
      hydratingUidRef.current = firebaseUid;
      try {
        await detectTransportMode();
        const useAuthoritativeServerDb = isBackendDatabaseConfigured();

        if (useAuthoritativeServerDb) {
          // Backend Supabase PostgreSQL is authoritative: restore directly from /api/profile
          const serverMeta = await mafiaApi.getProfile();
          const lbRes = await mafiaApi.getLeaderboard().catch(() => null);
          if (!active) return;

          if (!serverMeta.profile) {
            const defaultName = (
              firebaseUser.displayName?.trim() ||
              firebaseUser.email?.split('@')[0]?.trim() ||
              'Operative'
            ).slice(0, 20);
            const saved = await mafiaApi.saveProfile(
              defaultName.length >= 2 ? defaultName : 'Operative',
              0
            );
            if (!active) return;
            setProfile(saved.profile);
          } else {
            setProfile(serverMeta.profile);
          }

          cloudHydratedUidRef.current = firebaseUid;
          setStats(serverMeta.stats);
          setHistory(serverMeta.history);
          if (lbRes) {
            setLeaderboard(lbRes.leaderboard);
          }
          setCloudLeaderboard(null);
          return;
        }

        // Fallback when backend PostgreSQL is not yet configured: keep existing Firestore sync working
        const localMeta = await mafiaApi.getProfile().catch(() => null);
        const cloud = await hydrateAndEnsureCloudAccount(firebaseUser, {
          displayName: localMeta?.profile?.username ?? profile?.username ?? null,
          avatarId: localMeta?.profile?.avatar_id ?? profile?.avatar_id ?? 0,
          audioSettings,
          localStats: localMeta?.stats ?? stats,
        });
        if (!active) return;

        cloudHydratedUidRef.current = firebaseUid;
        setProfile(cloud.profile);
        setStats(cloud.stats);
        setAudioSettings(cloud.audioSettings);
        setHistory((prev) => {
          const seen = new Set(cloud.history.map((h) => h.game_id));
          return [...cloud.history, ...prev.filter((h) => !seen.has(h.game_id))];
        });

        const needsServerSync =
          !localMeta?.profile ||
          localMeta.profile.username !== cloud.profile.username ||
          localMeta.profile.avatar_id !== cloud.profile.avatar_id;
        if (needsServerSync) {
          await mafiaApi
            .saveProfile(cloud.profile.username, cloud.profile.avatar_id)
            .catch(() => {});
        }

        unsubscribeLeaderboard = subscribeCloudLeaderboard((entries) => {
          if (active) setCloudLeaderboard(entries);
        });
      } catch (err) {
        hydratingUidRef.current = null;
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Unable to sync player account.';
        if (msg.includes('Quota exceeded')) {
          showToast(
            'Daily Firestore free-tier quota exceeded. Quota resets at midnight Pacific.',
            'error'
          );
        }
      }
    };

    void hydrate();

    return () => {
      active = false;
      if (cloudHydratedUidRef.current !== firebaseUid) {
        hydratingUidRef.current = null;
      }
      unsubscribeLeaderboard?.();
    };
  }, [authReady, firebaseUid]);

  const applySnapshot = useCallback((next: ClientGameSnapshot) => {
    setSnapshot(next);
    if (next.game?.server_time) {
      setServerOffsetMs(next.game.server_time - Date.now());
    }
  }, []);

  // Bootstrap session + active game reconnect + WebSocket realtime ONLY after Firebase Auth initializes
  useEffect(() => {
    if (!authReady) return;
    let mounted = true;

    const init = async () => {
      try {
        const meta = await refreshMeta();
        const prof = meta?.profile ?? null;
        let activeRoomPresent = false;
        try {
          const activeRes = await mafiaApi.getActiveGame();
          if (!mounted) return;
          applySnapshot(activeRes.snapshot);
          activeRoomPresent = Boolean(activeRes.snapshot.room);
        } catch {
          // Ignore bootstrap errors if offline
        }

        if (!mounted) return;
        if (autoStart) {
          if (!prof) {
            setView('onboarding');
          } else if (inviteCodeParam && !activeRoomPresent) {
            setView('join_room');
          } else {
            setView('tabs');
          }
        }
      } finally {
        if (mounted) setBooting(false);
      }
    };
    init();

    const rt = new MafiaRealtimeClient({
      onSnapshot: (snap) => {
        if (!mounted) return;
        applySnapshot(snap);
      },
      onReaction: (reaction) => {
        if (!mounted) return;
        setReactions((prev) => [...prev.slice(-8), reaction]);
      },
      onKicked: () => {
        if (!mounted) return;
        setSnapshot(null);
        setView('tabs');
        showToast('You were removed from the lobby by the host.', 'error');
      },
      onConnectionChange: (connected) => {
        if (!mounted) return;
        setWsConnected(connected);
        if (connected) {
          mafiaApi
            .getActiveGame()
            .then((res) => mounted && applySnapshot(res.snapshot))
            .catch(() => {});
        }
      },
      onVoiceSync: () => {
        if (!mounted) return;
        setVoiceSyncNonce((n) => n + 1);
      },
    });
    const connectTimer = window.setTimeout(() => {
      if (mounted) rt.connect();
    }, 50);

    return () => {
      mounted = false;
      window.clearTimeout(connectTimer);
      rt.disconnect();
    };
  }, [applySnapshot, authReady, autoStart, firebaseUid, inviteCodeParam, refreshMeta, showToast]);

  // 250ms clock for crisp countdown ring + client-side idempotent advance_phase fallback (§5.2)
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);

  const activeRoom = snapshot?.room ?? null;
  const activeGame = snapshot?.game ?? null;
  const currentPhase: GamePhase | null = activeGame?.phase ?? null;

  useEffect(() => {
    if (!activeGame || !activeRoom || activeGame.status !== 'playing') return;
    // Only the authoritative room host triggers client-side phase advance fallback
    if (activeRoom.host_user_id !== userId) return;
    const syncedNow = nowMs + serverOffsetMs;
    const key = `${activeGame.id}:${activeGame.day_number}:${activeGame.phase}`;
    if (syncedNow >= activeGame.phase_ends_at + 400 && advanceCalledKeyRef.current !== key) {
      advanceCalledKeyRef.current = key;
      mafiaApi
        .advancePhase(activeGame.id, activeGame.phase)
        .then((res) => applySnapshot(res.snapshot))
        .catch(() => {});
    }
  }, [activeGame, activeRoom, applySnapshot, nowMs, serverOffsetMs, userId]);

  // Synchronize background music directly with authoritative room & game phase state
  const didIWinCurrentGame =
    snapshot?.my_role && activeGame?.winner
      ? snapshot.my_role.role === 'jester'
        ? activeGame.jester_winner_user_id === userId
        : snapshot.my_role.team === activeGame.winner
      : null;

  const currentMusicTrack = resolveMusicTrack({
    inRoom: Boolean(activeRoom),
    gamePhase: currentPhase,
    winner: activeGame?.winner ?? null,
    myTeam: snapshot?.my_role?.team ?? null,
    didIWin: didIWinCurrentGame,
  });

  useEffect(() => {
    audioEngine.setMusicTrack(currentMusicTrack);
  }, [currentMusicTrack]);

  // Phase transition sound effects & stats refresh on game_over
  useEffect(() => {
    if (currentPhase && currentPhase !== prevPhaseRef.current) {
      if (currentPhase === 'night') audioEngine.play('night');
      else if (currentPhase === 'morning') audioEngine.play('morning');
      else if (currentPhase === 'voting') audioEngine.play('voting_start');
      else if (currentPhase === 'game_over') {
        const won =
          snapshot?.my_role && activeGame?.winner
            ? snapshot.my_role.role === 'jester'
              ? activeGame.jester_winner_user_id === userId
              : snapshot.my_role.team === activeGame.winner
            : false;
        // When background music is muted, play the short SFX fanfare so the verdict still resonates
        if (!audioSettings.musicEnabled || audioSettings.musicVolume <= 0) {
          audioEngine.play(won ? 'victory' : 'defeat');
        }
        void refreshMeta().then((meta) => {
          // Only use client Firestore fallback when server PostgreSQL database is not configured
          if (firebaseUser && meta && !isBackendDatabaseConfigured()) {
            void syncCloudMatchOutcome(
              firebaseUser,
              meta.history[0] ?? null,
              meta.stats
            ).catch(() => {});
          }
        });
      }
    }
    prevPhaseRef.current = currentPhase;
  }, [
    activeGame?.jester_winner_user_id,
    activeGame?.winner,
    audioSettings.musicEnabled,
    audioSettings.musicVolume,
    currentPhase,
    firebaseUser,
    refreshMeta,
    snapshot?.my_role,
    userId,
  ]);

  // Sync document.body.dataset.state for testability & shell hygiene
  useEffect(() => {
    if (activeGame) {
      document.body.dataset.state =
        activeGame.phase === 'game_over' ? 'gameover' : 'playing';
    } else if (activeRoom) {
      document.body.dataset.state = 'lobby';
    } else if (view === 'splash') {
      document.body.dataset.state = 'title';
    } else {
      document.body.dataset.state = 'menu';
    }
  }, [activeGame, activeRoom, view]);

  // Prevent search indexing of private invite (?join=) or autostart query links
  useEffect(() => {
    const robotsMeta = document.querySelector('meta[name="robots"]');
    if (robotsMeta) {
      robotsMeta.setAttribute('content', resolveRobotsDirective(window.location.search));
    }
  }, []);

  const handleEnterFromSplash = () => {
    if (activeRoom) {
      setView('tabs');
      return;
    }
    if (!profile) {
      setView('onboarding');
      return;
    }
    if (inviteCodeParam) {
      setView('join_room');
    } else {
      setView('tabs');
    }
  };

  const handleCompleteOnboarding = async (username: string, avatarId: number) => {
    const res = await mafiaApi.saveProfile(username, avatarId);
    setProfile(res.profile);
    if (firebaseUser && !isBackendDatabaseConfigured()) {
      try {
        await saveCloudProfile(firebaseUser, username, avatarId, audioSettings);
      } catch {
        // Error already logged by handleFirestoreError
      }
    }
    await refreshMeta();
    setView(inviteCodeParam ? 'join_room' : 'tabs');
  };

  const handleGoogleSignIn = async () => {
    const signedInUser = await signIn();
    if (signedInUser) {
      showToast(`Signed in as ${signedInUser.email ?? 'Google Account'}. Account sync active.`);
    }
  };

  const handleGoogleSignOut = async () => {
    cloudHydratedUidRef.current = null;
    hydratingUidRef.current = null;
    setSnapshot(null);
    setReactions([]);
    setProfile(null);
    setHistory([]);
    setStats({
      user_id: getOrCreateSessionUserId(),
      games_played: 0,
      wins: 0,
      losses: 0,
      win_rate: 0,
      wins_as_mafia: 0,
      wins_as_town: 0,
      kills: 0,
      correct_votes: 0,
    });
    await logOut();
    showToast('Signed out.');
  };

  const handleUpdateAudio = (next: AudioSettings) => {
    setAudioSettings(next);
    if (
      firebaseUser &&
      !isBackendDatabaseConfigured() &&
      cloudHydratedUidRef.current === firebaseUser.uid
    ) {
      void saveCloudAudioSettings(firebaseUser, next).catch(() => {});
    }
  };

  const handleCreateRoom = async (
    preset: TimerPreset,
    revealRoleOnDeath: boolean,
    visibility: RoomVisibility = 'private'
  ) => {
    try {
      const res = await mafiaApi.createRoom(preset, revealRoleOnDeath, { visibility });
      applySnapshot(res.snapshot);
      setPublicRoomsRefreshKey((k) => k + 1);
      setView('tabs');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create room.', 'error');
    }
  };

  const handleQuickSoloMatch = async () => {
    try {
      const createRes = await mafiaApi.createRoom('fast', true, {
        allowGuestLocal: true,
        visibility: 'private',
      });
      const roomId = createRes.snapshot.room?.id;
      if (roomId) {
        const botRes = await mafiaApi.addBots(roomId, 4);
        applySnapshot(botRes.snapshot);
        showToast('5-player solo lobby ready. Press Start Game when ready.');
      }
      setPublicRoomsRefreshKey((k) => k + 1);
      setView('tabs');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to prepare solo lobby.', 'error');
    }
  };

  const handleJoinRoom = async (code: string) => {
    const res = await mafiaApi.joinRoom(code);
    applySnapshot(res.snapshot);
    setPublicRoomsRefreshKey((k) => k + 1);
    setView('tabs');
  };

  const handleJoinPublicRoom = async (roomId: string) => {
    try {
      const res = await mafiaApi.joinPublicRoom(roomId);
      applySnapshot(res.snapshot);
      setPublicRoomsRefreshKey((k) => k + 1);
      setView('tabs');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to join room.';
      showToast(msg, 'error');
      throw err;
    }
  };

  const handleLeaveRoom = async () => {
    if (!activeRoom) return;
    try {
      await mafiaApi.leaveRoom(activeRoom.id);
      setSnapshot(null);
      setReactions([]);
      setPublicRoomsRefreshKey((k) => k + 1);
      setView('tabs');
      setActiveTab('home');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to leave room.', 'error');
    }
  };

  // Calculate remaining countdown seconds for active phase
  const totalPhaseSeconds = (() => {
    if (!activeGame) return 30;
    const durations = activeRoom?.settings.durations ?? TIMER_PRESETS.normal;
    switch (activeGame.phase) {
      case 'role_reveal':
        return durations.role_reveal;
      case 'night':
        return durations.night;
      case 'morning':
        return durations.morning;
      case 'discussion':
        return durations.discussion;
      case 'voting':
        return durations.voting;
      case 'elimination':
        return durations.elimination;
      default:
        return 30;
    }
  })();

  const remainingSeconds = activeGame
    ? Math.max(0, (activeGame.phase_ends_at - (nowMs + serverOffsetMs)) / 1000)
    : 0;

  const persistentAudioControl = (
    <AudioControl
      settings={audioSettings}
      activeTrack={currentMusicTrack}
      onUpdate={handleUpdateAudio}
    />
  );

  // 1. Splash screen (unless already inside an active room/game)
  if (view === 'splash' && !activeRoom) {
    return (
      <>
        {persistentAudioControl}
        <SplashScreen onEnter={handleEnterFromSplash} loading={booting} />
      </>
    );
  }

  // 2. Onboarding screen
  if (view === 'onboarding' && !activeRoom) {
    return (
      <>
        {persistentAudioControl}
        <OnboardingScreen
          initialUsername={profile?.username ?? ''}
          initialAvatarId={profile?.avatar_id ?? 0}
          onComplete={handleCompleteOnboarding}
          onGoogleSignIn={handleGoogleSignIn}
          signingInWithGoogle={signingIn}
          googleEmail={firebaseUser?.email ?? null}
        />
      </>
    );
  }

  // 3 & 4. Active Room & In-Game Phase Routes wrapped in ONE continuous VoiceProvider
  // so Lobby -> Role Reveal -> Night -> Day -> Game Over -> Play Again never remounts voice state.
  if (activeRoom && snapshot) {
    const common = activeGame
      ? {
          snapshot,
          currentUserId: userId,
          remainingSeconds,
          totalPhaseSeconds,
        }
      : null;

    return (
      <VoiceProvider
        snapshot={snapshot}
        currentUserId={userId}
        isFirebaseAuthenticated={Boolean(firebaseUser)}
        wsConnected={wsConnected}
        voiceSyncNonce={voiceSyncNonce}
      >
        <div className="min-h-screen bg-[#0E0E11] relative">
          {persistentAudioControl}
          <VoiceFloatingControl phase={currentPhase} />
          <VoiceDrawer />
          {activeGame && common ? (
            <>
        {!wsConnected && (
          <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-[#2A151B] border border-[#E0243F] text-xs text-[#F2F2F2] flex items-center gap-2 shadow-lg">
            <WifiOff className="w-4 h-4 text-[#E0243F]" />
            Connection interrupted — reconnecting automatically…
          </div>
        )}

        {toast && (
          <div
            role="status"
            className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-sm px-4 py-3 rounded-xl border text-sm flex items-center gap-2.5 shadow-xl ${
              toast.kind === 'error'
                ? 'bg-[#2A1217] border-[#F85149] text-[#F2F2F2]'
                : 'bg-[#1F1F26] border-[#D4AF37]/60 text-[#F2F2F2]'
            }`}
          >
            <AlertCircle className="w-4 h-4 shrink-0 text-[#F1D98C]" />
            <span>{toast.message}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToast(null)}
              className="ml-auto text-[#A0A0AB] hover:text-[#F2F2F2] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeGame.phase === 'role_reveal' && (
          <RoleRevealScreen
            {...common}
            onAcknowledgeRoleReveal={async () => {
              try {
                const res = await mafiaApi.markRoleRevealReady(activeGame.id);
                applySnapshot(res.snapshot);
              } catch {
                // Gracefully tolerate phase already advancing or rolling-deploy 404;
                // server phase timer still transitions all players to Night cleanly.
              }
            }}
          />
        )}

        {activeGame.phase === 'night' && (
          <NightScreen
            {...common}
            onSubmitNightAction={async (action: NightActionKind, targetId: string) => {
              try {
                const res = await mafiaApi.submitNightAction(
                  activeGame.id,
                  action,
                  targetId
                );
                applySnapshot(res.snapshot);
                return { ok: true };
              } catch (err) {
                const msg = err instanceof Error ? err.message : 'Action rejected.';
                showToast(msg, 'error');
                return { ok: false, error: msg };
              }
            }}
            onSendMessage={async (channel: ChatChannel, body: string) => {
              try {
                await mafiaApi.sendMessage(activeGame.id, channel, body);
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Unable to send.', 'error');
              }
            }}
          />
        )}

        {(activeGame.phase === 'morning' || activeGame.phase === 'discussion') && (
          <MorningAndDiscussionScreen
            {...common}
            reactions={reactions}
            onSendMessage={async (channel: ChatChannel, body: string) => {
              try {
                await mafiaApi.sendMessage(activeGame.id, channel, body);
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Unable to send.', 'error');
              }
            }}
            onSendReaction={async (emoji: string) => {
              try {
                await mafiaApi.sendReaction(activeRoom.id, emoji);
              } catch {
                // Ignore
              }
            }}
            onMarkReadyToVote={async () => {
              try {
                const res = await mafiaApi.markDiscussionReady(activeGame.id);
                applySnapshot(res.snapshot);
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Unable to proceed.', 'error');
              }
            }}
          />
        )}

        {activeGame.phase === 'voting' && (
          <VotingScreen
            {...common}
            onCastVote={async (targetId: string | null) => {
              try {
                audioEngine.play('vote');
                const res = await mafiaApi.castVote(activeGame.id, targetId);
                applySnapshot(res.snapshot);
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Vote rejected.', 'error');
              }
            }}
          />
        )}

        {activeGame.phase === 'elimination' && <EliminationScreen {...common} />}

        {activeGame.phase === 'game_over' && (
          <ResultsScreen
            snapshot={snapshot}
            currentUserId={userId}
            onPlayAgain={async () => {
              try {
                const res = await mafiaApi.playAgain(activeRoom.id);
                applySnapshot(res.snapshot);
                setReactions([]);
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Unable to restart.', 'error');
              }
            }}
            onLeaveRoom={handleLeaveRoom}
          />
        )}
            </>
          ) : (
            <>
        {toast && (
          <div
            role="status"
            className={`fixed top-24 sm:top-20 left-1/2 -translate-x-1/2 z-[70] w-[calc(100%-2rem)] max-w-sm px-4 py-3 rounded-xl border text-sm flex items-center gap-2.5 shadow-xl ${
              toast.kind === 'error'
                ? 'bg-[#2A1217] border-[#F85149] text-[#F2F2F2]'
                : 'bg-[#1F1F26] border-[#D4AF37]/60 text-[#F2F2F2]'
            }`}
          >
            <span>{toast.message}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToast(null)}
              className="ml-auto text-[#A0A0AB] hover:text-[#F2F2F2] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <LobbyScreen
          room={activeRoom}
          members={snapshot.members}
          currentUserId={userId}
          onToggleReady={async (ready) => {
            try {
              const res = await mafiaApi.setReady(activeRoom.id, ready);
              applySnapshot(res.snapshot);
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Unable to update ready.', 'error');
            }
          }}
          onKick={async (targetId) => {
            try {
              const res = await mafiaApi.kickMember(activeRoom.id, targetId);
              applySnapshot(res.snapshot);
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Unable to kick player.', 'error');
            }
          }}
          onAddBots={async (count) => {
            try {
              const res = await mafiaApi.addBots(activeRoom.id, count);
              applySnapshot(res.snapshot);
              showToast(`Added ${res.added} bot ${res.added === 1 ? 'player' : 'players'}.`);
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Unable to add bots.', 'error');
            }
          }}
          onUpdateSettings={async (patch) => {
            try {
              const res = await mafiaApi.updateSettings(activeRoom.id, patch);
              applySnapshot(res.snapshot);
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Unable to update settings.', 'error');
            }
          }}
          onUpdateVisibility={async (visibility) => {
            try {
              const res = await mafiaApi.updateRoomVisibility(activeRoom.id, visibility);
              applySnapshot(res.snapshot);
              setPublicRoomsRefreshKey((k) => k + 1);
              showToast(
                visibility === 'public'
                  ? 'Room is now Public and listed in Available Rooms.'
                  : 'Room is now Private and hidden from discovery.'
              );
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Unable to change visibility.', 'error');
            }
          }}
          onStartGame={async () => {
            try {
              const res = await mafiaApi.startGame(activeRoom.id);
              applySnapshot(res.snapshot);
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Cannot start game yet.', 'error');
            }
          }}
              onLeaveRoom={handleLeaveRoom}
              onNotify={(msg) => showToast(msg, 'info')}
            />
            </>
          )}
        </div>
      </VoiceProvider>
    );
  }

  // 5. Out-of-Game Shell (Home, Create Room, Join Room, Leaderboard, Profile, Settings)
  const effectiveProfile: Profile = profile ?? {
    id: userId,
    username: 'Guest',
    avatar_id: 0,
    created_at: new Date().toISOString(),
  };

  const navItems: Array<{ id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[#0E0E11] flex flex-col md:flex-row">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:shrink-0 bg-[#131318] border-r border-[#23232E] p-6 justify-between">
        <div className="space-y-8">
          <MafiaEmblem compact />
          <nav aria-label="Main navigation" className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = view === 'tabs' && activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setView('tabs');
                    setActiveTab(item.id);
                    if (item.id === 'home') {
                      setPublicRoomsRefreshKey((k) => k + 1);
                    }
                    if (item.id === 'leaderboard' || item.id === 'profile') {
                      refreshMeta();
                    }
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#261218] text-[#F2F2F2] border border-[#D4AF37]/40'
                      : 'text-[#A0A0AB] hover:text-[#F2F2F2] hover:bg-[#1B1B22]'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-[#D4AF37]' : ''}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <p className="text-xs text-[#5A5A66]">
          Server-authoritative Mafia · 5–15 players
        </p>
      </aside>

      {/* Main Content Viewport */}
      <main className="flex-1 min-w-0 pb-20 md:pb-0">
        {persistentAudioControl}
        {toast && (
          <div
            role="status"
            className={`fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-sm px-4 py-3 rounded-xl border text-sm flex items-center gap-2.5 shadow-xl ${
              toast.kind === 'error'
                ? 'bg-[#2A1217] border-[#F85149] text-[#F2F2F2]'
                : 'bg-[#1F1F26] border-[#D4AF37]/60 text-[#F2F2F2]'
            }`}
          >
            <span>{toast.message}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToast(null)}
              className="ml-auto text-[#A0A0AB] hover:text-[#F2F2F2] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {view === 'create_room' && (
          <CreateRoomScreen
            onBack={() => {
              setPublicRoomsRefreshKey((k) => k + 1);
              setView('tabs');
            }}
            onCreate={handleCreateRoom}
          />
        )}

        {view === 'join_room' && (
          <JoinRoomScreen
            initialCode={inviteCodeParam}
            onBack={() => {
              setPublicRoomsRefreshKey((k) => k + 1);
              setView('tabs');
            }}
            onJoin={handleJoinRoom}
          />
        )}

        {view === 'browse_rooms' && (
          <BrowseRoomsScreen
            refreshKey={publicRoomsRefreshKey}
            onBack={() => {
              setPublicRoomsRefreshKey((k) => k + 1);
              setView('tabs');
            }}
            onJoinPublicRoom={handleJoinPublicRoom}
            onCreateRoom={() => setView('create_room')}
            onJoinByCode={() => setView('join_room')}
          />
        )}

        {view === 'tabs' && activeTab === 'home' && (
          <HomeScreen
            profile={effectiveProfile}
            stats={stats}
            recentGame={history[0] ?? null}
            onCreateRoom={() => setView('create_room')}
            onBrowseRooms={() => setView('browse_rooms')}
            onJoinRoom={() => setView('join_room')}
            onQuickSoloMatch={handleQuickSoloMatch}
            onOpenRules={() => setActiveTab('settings')}
          />
        )}

        {view === 'tabs' && activeTab === 'leaderboard' && (
          <LeaderboardScreen
            entries={cloudLeaderboard && cloudLeaderboard.length > 0 ? cloudLeaderboard : leaderboard}
            currentUserId={userId}
            isCloudSignedIn={Boolean(firebaseUser)}
            signingIn={signingIn}
            onGoogleSignIn={handleGoogleSignIn}
          />
        )}

        {view === 'tabs' && activeTab === 'profile' && (
          <ProfileScreen
            profile={effectiveProfile}
            stats={stats}
            history={history}
            cloudEmail={firebaseUser?.email ?? null}
            signingIn={signingIn}
            onGoogleSignIn={handleGoogleSignIn}
            onGoogleSignOut={handleGoogleSignOut}
            onSaveProfile={async (username, avatarId) => {
              const res = await mafiaApi.saveProfile(username, avatarId);
              setProfile(res.profile);
              if (firebaseUser) {
                try {
                  await saveCloudProfile(firebaseUser, username, avatarId, audioSettings);
                } catch {
                  // Logged by handleFirestoreError
                }
              }
              await refreshMeta();
            }}
          />
        )}

        {view === 'tabs' && activeTab === 'settings' && (
          <SettingsScreen
            audioSettings={audioSettings}
            onUpdateAudio={handleUpdateAudio}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation (compact <= 64px height, strictly under 15% cap) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-[#131318] border-t border-[#23232E] grid grid-cols-4"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = view === 'tabs' && activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setView('tabs');
                setActiveTab(item.id);
                if (item.id === 'home') {
                  setPublicRoomsRefreshKey((k) => k + 1);
                }
                if (item.id === 'leaderboard' || item.id === 'profile') {
                  refreshMeta();
                }
              }}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer ${
                isActive ? 'text-[#D4AF37]' : 'text-[#A0A0AB]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
