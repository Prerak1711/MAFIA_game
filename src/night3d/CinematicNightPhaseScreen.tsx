import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Clock,
  FileSearch,
  Ghost,
  Layers,
  MessageSquare,
  Moon,
} from 'lucide-react';
import type { ChatChannel, ClientGameSnapshot, NightActionKind } from '../shared/types';
import { audioEngine } from '../services/audio';
import {
  buildDoctorRuleHint,
  evaluateNightTargets,
  resolveNightRoleConfig,
} from './nightRoleRegistry';
import {
  advanceNightEntry,
  beginNightSubmit,
  createInitialNightMachine,
  getNightEntryProgress,
  handleNightSubmitError,
  makeNightSessionKey,
  selectNightTarget,
  syncNightFromSnapshot,
  type NightMachineState,
} from './nightStateMachine';
import { NightScene3D } from './NightScene3D';
import { NightActionDock } from './NightActionDock';
import { NightWhisperDrawer } from './NightWhisperDrawer';
import { NightFallback2D } from './NightFallback2D';

export interface NightActionSubmitResult {
  ok: boolean;
  error?: string;
}

export interface CinematicNightPhaseScreenProps {
  snapshot: ClientGameSnapshot;
  currentUserId: string;
  remainingSeconds: number;
  totalPhaseSeconds: number;
  onSubmitNightAction: (
    action: NightActionKind,
    targetId: string
  ) => Promise<NightActionSubmitResult | void>;
  onSendMessage: (channel: ChatChannel, body: string) => Promise<void>;
}

const VIEW_MODE_KEY = 'mafia_night_view_mode_v1';

interface WebGLProbeResult {
  supported: boolean;
  isSoftwareGl: boolean;
}

function probeNightWebGL(): WebGLProbeResult {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return { supported: false, isSoftwareGl: true };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: true };
  }
}

function formatCountdown(seconds: number): string {
  const clamped = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const CinematicNightPhaseScreen: React.FC<CinematicNightPhaseScreenProps> = ({
  snapshot,
  currentUserId,
  remainingSeconds,
  totalPhaseSeconds,
  onSubmitNightAction,
  onSendMessage,
}) => {
  const game = snapshot.game;
  const gameId = game?.id ?? 'night';
  const dayNumber = game?.day_number ?? 1;

  const me = game?.players.find((p) => p.user_id === currentUserId);
  const isAlive = Boolean(me?.is_alive);
  const myRole = snapshot.my_role?.role ?? null;

  const roleConfig = useMemo(() => resolveNightRoleConfig(myRole, isAlive), [myRole, isAlive]);
  const targets = useMemo(
    () => evaluateNightTargets(snapshot, currentUserId),
    [snapshot, currentUserId]
  );
  const eligibleTargetIds = useMemo(
    () => new Set(targets.filter((t) => t.eligible).map((t) => t.player.user_id)),
    [targets]
  );

  const ruleHint = useMemo(() => {
    if (myRole === 'doctor' && isAlive) return buildDoctorRuleHint(snapshot);
    return roleConfig.ruleHint;
  }, [myRole, isAlive, snapshot, roleConfig.ruleHint]);

  const webglProbe = useMemo(() => probeNightWebGL(), []);
  const [webglFailed, setWebglFailed] = useState(false);
  const [prefer2D, setPrefer2D] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(VIEW_MODE_KEY) === '2d';
    } catch {
      return false;
    }
  });

  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    } catch {
      return undefined;
    }
  }, []);

  const elapsedNightSec = Math.max(0, totalPhaseSeconds - remainingSeconds);

  const [machine, setMachine] = useState<NightMachineState>(() =>
    createInitialNightMachine({
      gameId,
      dayNumber,
      isAlive,
      actionKind: roleConfig.actionKind,
      serverLockedTargetId: snapshot.my_night_target_id,
      elapsedNightSec,
      reducedMotion,
    })
  );

  const [hoveredTargetId, setHoveredTargetId] = useState<string | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [seenChannelCount, setSeenChannelCount] = useState<number>(0);

  // Deduplicated SFX guard keyed by `${gameId}:${dayNumber}:${cue}`
  const playedSfxRef = useRef<Set<string>>(new Set());
  const sessionKey = makeNightSessionKey(gameId, dayNumber);

  // Sync authoritative server snapshots without replaying entry animations
  useEffect(() => {
    setMachine((prev) =>
      syncNightFromSnapshot(prev, {
        gameId,
        dayNumber,
        isAlive,
        actionKind: roleConfig.actionKind,
        serverLockedTargetId: snapshot.my_night_target_id,
        elapsedNightSec,
        reducedMotion,
        phaseIsNight: game?.phase === 'night',
        eligibleTargetIds,
      })
    );
  }, [
    gameId,
    dayNumber,
    isAlive,
    roleConfig.actionKind,
    snapshot.my_night_target_id,
    elapsedNightSec,
    reducedMotion,
    game?.phase,
    eligibleTargetIds,
  ]);

  // Smooth curtain lift & camera sweep clock during ENTERING stage
  useEffect(() => {
    if (machine.stage !== 'ENTERING') return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setMachine((prev) =>
        advanceNightEntry(prev, dt, {
          isAlive,
          actionKind: roleConfig.actionKind,
          serverLockedTargetId: snapshot.my_night_target_id,
        })
      );
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [machine.stage, isAlive, roleConfig.actionKind, snapshot.my_night_target_id]);

  // Deduplicated lock-in sound effect once server confirms locked target
  useEffect(() => {
    if (!machine.lockedTargetId || !roleConfig.lockSfx) return;
    const key = `${sessionKey}:lock`;
    if (!playedSfxRef.current.has(key)) {
      playedSfxRef.current.add(key);
      audioEngine.play(roleConfig.lockSfx);
    }
  }, [machine.lockedTargetId, roleConfig.lockSfx, sessionKey]);

  // Track unread private whispers when Whisper Drawer is closed
  const relevantChannel: ChatChannel | null =
    roleConfig.drawerKind === 'mafia'
      ? 'mafia'
      : roleConfig.drawerKind === 'dead'
        ? 'dead'
        : null;

  const channelMessageCount = useMemo(() => {
    if (!relevantChannel) return 0;
    return snapshot.messages.filter((m) => m.channel === relevantChannel).length;
  }, [snapshot.messages, relevantChannel]);

  useEffect(() => {
    if (drawerOpen) {
      setSeenChannelCount(channelMessageCount);
    }
  }, [drawerOpen, channelMessageCount]);

  // Play soft whisper cue when a new private message arrives while drawer is closed
  const prevMsgCountRef = useRef<number>(channelMessageCount);
  useEffect(() => {
    if (channelMessageCount > prevMsgCountRef.current && !drawerOpen) {
      audioEngine.play('night_whisper');
    }
    prevMsgCountRef.current = channelMessageCount;
  }, [channelMessageCount, drawerOpen]);

  const unreadCount =
    drawerOpen || !relevantChannel ? 0 : Math.max(0, channelMessageCount - seenChannelCount);

  // Keyboard shortcut: 'H' toggles HUD collapse (when not typing in chat input)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSelectTarget = useCallback(
    (userId: string) => {
      if (!eligibleTargetIds.has(userId)) return;
      setMachine((prev) => {
        if (prev.selectedTargetId !== userId && !prev.lockedTargetId) {
          audioEngine.play('night_select');
        }
        return selectNightTarget(prev, userId);
      });
    },
    [eligibleTargetIds]
  );

  const handleConfirmAction = useCallback(async () => {
    if (!roleConfig.actionKind || !machine.selectedTargetId || machine.lockedTargetId) return;
    const targetId = machine.selectedTargetId;
    setMachine((prev) => beginNightSubmit(prev));

    const result = await onSubmitNightAction(roleConfig.actionKind, targetId);
    if (result && !result.ok) {
      setMachine((prev) =>
        handleNightSubmitError(
          prev,
          result.error ?? 'Unable to confirm action.',
          snapshot.my_night_target_id
        )
      );
    }
  }, [
    roleConfig.actionKind,
    machine.selectedTargetId,
    machine.lockedTargetId,
    onSubmitNightAction,
    snapshot.my_night_target_id,
  ]);

  const toggleViewMode = () => {
    const next = !prefer2D;
    setPrefer2D(next);
    try {
      sessionStorage.setItem(VIEW_MODE_KEY, next ? '2d' : '3d');
    } catch {
      // Ignore storage errors
    }
  };

  const use3D = webglProbe.supported && !webglFailed && !prefer2D;
  const entryProgress = getNightEntryProgress(machine);
  const curtainOpacity = machine.stage === 'ENTERING' ? Math.max(0, 1 - entryProgress * 1.45) : 0;

  const timerProgress =
    totalPhaseSeconds > 0 ? Math.max(0, Math.min(1, remainingSeconds / totalPhaseSeconds)) : 0;
  const isUrgent = remainingSeconds <= 10;

  const drawerLabel =
    roleConfig.drawerKind === 'mafia'
      ? 'Syndicate'
      : roleConfig.drawerKind === 'dead'
        ? 'Afterlife'
        : roleConfig.drawerKind === 'dossier'
          ? `Dossier${snapshot.private_results.length > 0 ? ` (${snapshot.private_results.length})` : ''}`
          : null;

  const canInteract3D =
    Boolean(roleConfig.actionKind) &&
    machine.stage !== 'LOCKED_WAITING' &&
    machine.stage !== 'SUBMITTING' &&
    machine.stage !== 'FALLEN_SPECTATOR';

  return (
    <div
      data-testid="cinematic-night-screen"
      data-stage={machine.stage}
      data-role={roleConfig.id}
      className="relative min-h-dvh w-full overflow-hidden bg-[#07090F] text-[#F3F4F6]"
    >
      {/* 3D Nocturnal City Plaza OR Full-Featured 2D Noir Fallback */}
      {use3D ? (
        <NightScene3D
          roleConfig={roleConfig}
          targets={targets}
          stage={machine.stage}
          entryProgress={entryProgress}
          hoveredTargetId={hoveredTargetId}
          selectedTargetId={machine.selectedTargetId}
          lockedTargetId={machine.lockedTargetId}
          canInteract={canInteract3D}
          isSoftwareGl={webglProbe.isSoftwareGl}
          reducedMotion={reducedMotion}
          onHoverChange={setHoveredTargetId}
          onSelectTarget={handleSelectTarget}
          onWebGLFailure={() => setWebglFailed(true)}
        />
      ) : (
        <NightFallback2D
          dayNumber={dayNumber}
          roleConfig={roleConfig}
          ruleHint={ruleHint}
          targets={targets}
          stage={machine.stage}
          selectedTargetId={machine.selectedTargetId}
          lockedTargetId={machine.lockedTargetId}
          submitError={machine.submitError}
          isOffline={false}
          onSelectTarget={handleSelectTarget}
          onConfirmAction={handleConfirmAction}
        />
      )}

      {/* Smooth Dark Curtain Lift Entering Night From Role Reveal */}
      {curtainOpacity > 0.01 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-50 bg-[#05070C]"
          style={{ opacity: curtainOpacity }}
        />
      )}

      {/* Compact Top HUD Strip (explicitly clears fixed top-right AudioControl on mobile & desktop) */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex flex-col gap-2 px-3 pt-3 sm:flex-row sm:items-start sm:justify-between sm:px-5 sm:pt-4 sm:pr-44">
        {/* Left: Night Number & Role Identity (clears mobile top-right AudioControl with pr-24) */}
        <div className="pr-24 sm:pr-0">
          <div className="pointer-events-auto inline-flex max-w-full items-center gap-2 rounded-xl border border-white/12 bg-[#0B0E16]/94 px-3 py-2 shadow-lg sm:max-w-sm">
            <Moon className="w-4 h-4 shrink-0 text-[#D4AF37]" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="shrink-0 whitespace-nowrap text-[10px] font-bold uppercase tracking-[0.16em] text-[#94A3B8]">
                  Night {dayNumber}
                </span>
                <span className="text-[10px] text-[#64748B]">·</span>
                <span
                  className={`text-[10px] font-semibold uppercase tracking-wider truncate ${roleConfig.badgeTextClass}`}
                >
                  {machine.lockedTargetId ? 'Order Sealed' : 'Cover of Dark'}
                </span>
              </div>
              <h1 className="font-serif text-xs sm:text-sm font-semibold text-[#F3F4F6] truncate">
                {roleConfig.title}
              </h1>
            </div>
          </div>
        </div>

        {/* Center/Right: Countdown + Drawer Trigger + 2D/3D Toggle */}
        <div className="pointer-events-auto flex items-center gap-2 self-start">
          {/* Countdown Clock */}
          <div
            aria-label={`Night ends in ${formatCountdown(remainingSeconds)}`}
            className={`flex flex-col rounded-xl border bg-[#0B0E16]/94 px-3 py-1.5 shadow-lg ${
              isUrgent ? 'border-[#E0243F]/70' : 'border-white/12'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <Clock
                className={`w-3.5 h-3.5 ${isUrgent ? 'text-[#FB7185]' : 'text-[#D4AF37]'}`}
              />
              <span
                className={`font-mono text-xs sm:text-sm font-bold tabular-nums ${
                  isUrgent ? 'text-[#FDA4AF]' : 'text-[#F3F4F6]'
                }`}
              >
                {formatCountdown(remainingSeconds)}
              </span>
            </div>
            <div className="mt-1 h-1 w-14 sm:w-20 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full transition-[width] duration-300"
                style={{
                  width: `${timerProgress * 100}%`,
                  backgroundColor: isUrgent ? '#E0243F' : roleConfig.accentHex,
                }}
              />
            </div>
          </div>

          {/* Contextual Collapsible Whisper / Dossier Drawer Button */}
          {drawerLabel && (
            <button
              type="button"
              data-testid="night-drawer-toggle"
              onClick={() => setDrawerOpen((prev) => !prev)}
              aria-expanded={drawerOpen}
              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                drawerOpen
                  ? 'border-[#D4AF37]/70 bg-[#1B1811] text-[#F3D785]'
                  : 'border-white/15 bg-[#0B0E16]/94 text-[#E2E8F0] hover:border-white/35'
              }`}
            >
              {roleConfig.drawerKind === 'mafia' && <MessageSquare className="w-3.5 h-3.5" />}
              {roleConfig.drawerKind === 'dead' && <Ghost className="w-3.5 h-3.5" />}
              {roleConfig.drawerKind === 'dossier' && <FileSearch className="w-3.5 h-3.5" />}
              <span>{drawerLabel}</span>
              {unreadCount > 0 && (
                <span className="rounded bg-[#E0243F] px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>
          )}

          {/* Manual 2D / 3D View Switch */}
          {webglProbe.supported && !webglFailed && (
            <button
              type="button"
              data-testid="night-view-toggle"
              onClick={toggleViewMode}
              aria-label={use3D ? 'Switch to 2D Noir View' : 'Switch to 3D Plaza View'}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#0B0E16]/94 px-3 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-white/35 hover:text-white cursor-pointer"
            >
              {use3D ? <Layers className="w-3.5 h-3.5" /> : <Box className="w-3.5 h-3.5" />}
              <span>{use3D ? '2D View' : '3D Plaza'}</span>
            </button>
          )}
        </div>
      </header>

      {/* Unified Collapsible Bottom Action Dock (shown in 3D mode) */}
      {use3D && (
        <NightActionDock
          roleConfig={roleConfig}
          ruleHint={ruleHint}
          targets={targets}
          stage={machine.stage}
          hoveredTargetId={hoveredTargetId}
          selectedTargetId={machine.selectedTargetId}
          lockedTargetId={machine.lockedTargetId}
          submitError={machine.submitError}
          collapsed={dockCollapsed}
          isOffline={false}
          onToggleCollapse={() => setDockCollapsed((prev) => !prev)}
          onHoverChange={setHoveredTargetId}
          onSelectTarget={handleSelectTarget}
          onConfirmAction={handleConfirmAction}
          onOpenDrawer={roleConfig.drawerKind ? () => setDrawerOpen(true) : undefined}
          drawerUnreadCount={unreadCount}
        />
      )}

      {/* Collapsible Private Whisper / Detective Case Dossier Drawer */}
      <NightWhisperDrawer
        open={drawerOpen}
        drawerKind={roleConfig.drawerKind}
        snapshot={snapshot}
        currentUserId={currentUserId}
        onClose={() => setDrawerOpen(false)}
        onSendMessage={onSendMessage}
      />
    </div>
  );
};
