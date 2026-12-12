import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, LayoutGrid } from 'lucide-react';
import type { ClientGameSnapshot } from '../shared/types';
import { ActionButton, ROLE_META, TimerRing } from '../components/DesignSystem';
import { audioEngine } from '../services/audio';
import { detectWebGLSupport } from '../lobby3d/proceduralTextures';
import { resolveRoleRevealTheme } from './roleRevealThemes';
import {
  advanceRevealState,
  createInitialRevealState,
  isRoleVisibleStage,
  markStateAcknowledged,
  skipToFlip,
  toggleRoleConcealed,
  type RevealMachineState,
  type RevealStage,
} from './revealStateMachine';
import { RoleRevealScene3D } from './RoleRevealScene3D';
import { RoleRevealFallback2D } from './RoleRevealFallback2D';

export interface CinematicRoleRevealProps {
  snapshot: ClientGameSnapshot;
  currentUserId: string;
  remainingSeconds: number;
  totalPhaseSeconds: number;
  onAcknowledgeRoleReveal: () => Promise<void>;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  return reduced;
}

/**
 * Full-viewport Cinematic 3D Role Reveal orchestrator:
 * - Strictly renders ONLY the authenticated viewer's snapshot.my_role
 * - Runs a deterministic state machine anchored to game.id (never resets on WS updates)
 * - Auto-flips after a suspense beat, supports tap/Space to skip, privacy conceal toggle,
 *   deduplicated role-specific audio cues, server-synced Continue, and full 2D fallback.
 */
export const CinematicRoleRevealScreen: React.FC<CinematicRoleRevealProps> = ({
  snapshot,
  currentUserId,
  remainingSeconds,
  totalPhaseSeconds,
  onAcknowledgeRoleReveal,
}) => {
  const game = snapshot.game;
  const myRole = snapshot.my_role;
  const gameId = game?.id ?? 'pending';

  const webgl = useMemo(() => detectWebGLSupport(), []);
  const reducedMotion = usePrefersReducedMotion();

  const [use2DFallback, setUse2DFallback] = useState(!webgl.supported);
  const [acknowledging, setAcknowledging] = useState(false);

  const theme = useMemo(
    () => resolveRoleRevealTheme(myRole?.role),
    [myRole?.role]
  );

  const serverReadyIds = game?.role_reveal_ready_user_ids ?? [];
  const serverAcknowledged = serverReadyIds.includes(currentUserId);

  const totalHumans = useMemo(() => {
    if (!game) return 1;
    const aliveHumans = game.players.filter((p) => p.is_alive && !p.is_bot && p.is_connected);
    return Math.max(1, aliveHumans.length);
  }, [game]);

  const readyCount = useMemo(() => {
    if (!game) return serverAcknowledged ? 1 : 0;
    const humanIds = new Set(
      game.players.filter((p) => p.is_alive && !p.is_bot && p.is_connected).map((p) => p.user_id)
    );
    return serverReadyIds.filter((id) => humanIds.has(id)).length;
  }, [game, serverReadyIds, serverAcknowledged]);

  // Anchor animation state strictly to gameId so WS updates never replay the reveal
  const machineStateRef = useRef<RevealMachineState>(
    createInitialRevealState({
      gameId,
      reducedMotion,
      remainingSeconds,
      alreadyAcknowledged: serverAcknowledged,
    })
  );

  const [stage, setStage] = useState<RevealStage>(() => machineStateRef.current.stage);
  const [concealed, setConcealed] = useState<boolean>(() => machineStateRef.current.concealed);
  const [veilVisible, setVeilVisible] = useState<boolean>(
    () => machineStateRef.current.stage === 'ENTERING'
  );

  // Deduplicated audio cue tracker keyed by `${gameId}:${cue}`
  const playedCuesRef = useRef<Set<string>>(new Set());

  const triggerCueOnce = useCallback(
    (key: string, playFn: () => void) => {
      const fullKey = `${gameId}:${key}`;
      if (playedCuesRef.current.has(fullKey)) return;
      playedCuesRef.current.add(fullKey);
      playFn();
    },
    [gameId]
  );

  // Reset state machine ONLY if a brand new gameId starts
  useEffect(() => {
    if (machineStateRef.current.gameId === gameId) return;
    const fresh = createInitialRevealState({
      gameId,
      reducedMotion,
      remainingSeconds,
      alreadyAcknowledged: serverAcknowledged,
    });
    machineStateRef.current = fresh;
    setStage(fresh.stage);
    setConcealed(fresh.concealed);
    setVeilVisible(fresh.stage === 'ENTERING');
    setAcknowledging(false);
  }, [gameId, reducedMotion, remainingSeconds, serverAcknowledged]);

  // Fade out entry veil smoothly via CSS transition right after mount
  useEffect(() => {
    if (!veilVisible) return;
    const id = window.setTimeout(() => setVeilVisible(false), 60);
    return () => window.clearTimeout(id);
  }, [veilVisible]);

  // Sync server acknowledgment into local state if reconnected after already confirming
  useEffect(() => {
    if (serverAcknowledged && machineStateRef.current.stage !== 'ACKNOWLEDGED') {
      machineStateRef.current = markStateAcknowledged(machineStateRef.current);
      setStage('ACKNOWLEDGED');
      setVeilVisible(false);
    }
  }, [serverAcknowledged]);

  // Fire deduplicated audio cues on stage transitions
  useEffect(() => {
    if (!myRole) return;
    if (stage === 'ENTERING') {
      triggerCueOnce('riser', () => audioEngine.play('reveal_riser'));
    } else if (stage === 'FLIPPING') {
      triggerCueOnce('flip', () => audioEngine.play('reveal_flip'));
      // Trigger role-specific sting right near the flip reveal midpoint
      const id = window.setTimeout(() => {
        triggerCueOnce('role_sting', () => audioEngine.play(theme.sfxCue));
      }, 360);
      return () => window.clearTimeout(id);
    } else if (stage === 'REVEALED') {
      triggerCueOnce('role_sting', () => audioEngine.play(theme.sfxCue));
    }
  }, [myRole, stage, theme.sfxCue, triggerCueOnce]);

  // Deterministic animation clock driving the pure state machine cleanly across GPU & SwiftShader
  useEffect(() => {
    if (!myRole || reducedMotion || use2DFallback) return;
    if (stage === 'REVEALED' || stage === 'ACKNOWLEDGED' || stage === 'EXITING') {
      return;
    }

    let alive = true;
    let lastTime = performance.now();
    let rafId = 0;
    let intervalId = 0;

    const tick = () => {
      if (!alive) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 1.0);
      lastTime = now;

      const prev = machineStateRef.current;
      const next = advanceRevealState(prev, dt);
      machineStateRef.current = next;

      if (next.stage !== prev.stage) {
        setStage(next.stage);
      }

      if (next.stage === 'ENTERING' || next.stage === 'SUSPENSE_SPIN' || next.stage === 'FLIPPING') {
        if (!webgl.isSoftwareGl) {
          rafId = window.requestAnimationFrame(tick);
        }
      }
    };

    if (webgl.isSoftwareGl) {
      intervalId = window.setInterval(tick, 160);
    } else {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      alive = false;
      window.cancelAnimationFrame(rafId);
      window.clearInterval(intervalId);
    };
  }, [myRole, reducedMotion, use2DFallback, stage, webgl.isSoftwareGl]);

  const handleCardInteract = useCallback(() => {
    const cur = machineStateRef.current;
    if (cur.stage === 'ENTERING' || cur.stage === 'SUSPENSE_SPIN') {
      const skipped = skipToFlip(cur);
      machineStateRef.current = skipped;
      setStage(skipped.stage);
      setVeilVisible(false);
      return;
    }
    if (isRoleVisibleStage(cur.stage)) {
      const toggled = toggleRoleConcealed(cur);
      machineStateRef.current = toggled;
      setConcealed(toggled.concealed);
      audioEngine.play('flip');
    }
  }, []);

  const handleContinue = useCallback(async () => {
    if (acknowledging || stage === 'ACKNOWLEDGED') return;
    setAcknowledging(true);
    try {
      await onAcknowledgeRoleReveal();
      machineStateRef.current = markStateAcknowledged(machineStateRef.current);
      setStage('ACKNOWLEDGED');
    } finally {
      setAcknowledging(false);
    }
  }, [acknowledging, stage, onAcknowledgeRoleReveal]);

  // Keyboard support: Space/Enter skips suspense flip; Enter confirms Continue once revealed
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'BUTTON')) {
        return;
      }
      if (e.key === ' ' || e.key === 'Enter') {
        const cur = machineStateRef.current;
        if (cur.stage === 'ENTERING' || cur.stage === 'SUSPENSE_SPIN') {
          e.preventDefault();
          handleCardInteract();
        } else if (e.key === 'Enter' && cur.stage === 'REVEALED') {
          e.preventDefault();
          void handleContinue();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCardInteract, handleContinue]);

  // Transient sync gap guard: never render a fabricated role if my_role has not arrived yet
  if (!myRole) {
    return (
      <div className="min-h-screen bg-[#060609] flex flex-col items-center justify-center gap-5 px-6 text-center">
        <TimerRing
          remainingSeconds={remainingSeconds}
          totalSeconds={totalPhaseSeconds}
          label="Night falls in"
        />
        <div className="space-y-1.5">
          <p className="text-xs text-[#D4AF37]">Encrypted Assignment</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F2F2F2]">
            Unsealing Your Dossier…
          </h1>
        </div>
      </div>
    );
  }

  const meta = ROLE_META[myRole.role];
  const roleVisible = isRoleVisibleStage(stage);
  const acknowledged = stage === 'ACKNOWLEDGED' || serverAcknowledged;
  const effectiveReadyCount = acknowledged ? Math.max(1, readyCount) : readyCount;

  // Full 2D Noir Fallback view (non-WebGL, context lost, or user toggle)
  if (use2DFallback) {
    return (
      <RoleRevealFallback2D
        myRole={myRole}
        theme={theme}
        concealed={concealed}
        acknowledged={acknowledged}
        acknowledging={acknowledging}
        readyCount={effectiveReadyCount}
        totalHumans={totalHumans}
        remainingSeconds={remainingSeconds}
        totalPhaseSeconds={totalPhaseSeconds}
        canSwitchTo3D={webgl.supported}
        onToggleConceal={() => {
          const toggled = toggleRoleConcealed(machineStateRef.current);
          machineStateRef.current = toggled;
          setConcealed(toggled.concealed);
          audioEngine.play('flip');
        }}
        onContinue={() => void handleContinue()}
        onSwitchTo3D={() => {
          audioEngine.play('click');
          setUse2DFallback(false);
        }}
      />
    );
  }

  return (
    <div
      className="fixed inset-0 w-screen h-[100dvh] overflow-hidden bg-[#060609] select-none"
      data-testid="cinematic-role-reveal"
      data-reveal-stage={stage}
    >
      {/* 1. Full-Viewport Isolated 3D Role Reveal Stage */}
      <div className="absolute inset-0 z-0">
        <RoleRevealScene3D
          theme={theme}
          stage={stage}
          concealed={concealed}
          machineStateRef={machineStateRef}
          isSoftwareGl={webgl.isSoftwareGl}
          reducedMotion={reducedMotion}
          onCardClick={handleCardInteract}
          onWebGLFailure={() => setUse2DFallback(true)}
        />
      </div>

      {/* 2. Seamless Dark Entry Veil fading from Lobby Launch Curtain */}
      <div
        className={`pointer-events-none fixed inset-0 z-10 bg-[#060609] transition-opacity duration-500 ease-out ${
          veilVisible ? 'opacity-100' : 'opacity-0'
        }`}
        aria-hidden="true"
      />

      {/* 3. Top HUD Strip (Zero backdrop-filter, safely clears persistent top-right AudioControl) */}
      <header className="pointer-events-none fixed top-0 left-0 right-0 z-20 px-4 pt-3.5 sm:px-6 sm:pt-4 pr-36 sm:pr-44">
        <div className="flex items-center justify-between gap-3">
          <div
            className="pointer-events-auto inline-flex items-center gap-3 rounded-2xl border border-[#282834] px-3 py-2 shadow-xl"
            style={{ backgroundColor: 'rgba(13, 13, 19, 0.88)' }}
          >
            <TimerRing
              remainingSeconds={remainingSeconds}
              totalSeconds={totalPhaseSeconds}
              size={48}
            />
            <div className="leading-tight pr-1">
              <p className="text-[11px] text-[#A0A0AB]">Secret Assignment</p>
              <p className="text-xs sm:text-sm font-medium text-[#F2F2F2] tabular-nums">
                Night 1 in {Math.min(totalPhaseSeconds, Math.max(0, Math.ceil(remainingSeconds)))}s
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              audioEngine.play('click');
              setUse2DFallback(true);
            }}
            aria-label="Switch to 2D role view"
            className="pointer-events-auto h-10 px-3 rounded-xl border border-[#2C2C38] text-xs font-medium text-[#D6D6DF] hover:text-[#F1D98C] hover:border-[#D4AF37]/50 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            style={{ backgroundColor: 'rgba(13, 13, 19, 0.88)' }}
          >
            <LayoutGrid className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">2D View</span>
          </button>
        </div>
      </header>

      {/* 4. Bottom Semantic DOM Overlay (Zero occlusion of the floating 3D card) */}
      <div className="pointer-events-none fixed bottom-0 left-0 right-0 z-20 flex flex-col items-center px-3 pb-4 sm:pb-6">
        {!roleVisible ? (
          <button
            type="button"
            onClick={handleCardInteract}
            className="pointer-events-auto px-4 py-2 rounded-xl border border-[#2B2B36] text-xs font-medium text-[#C8C8D4] hover:text-[#F1D98C] hover:border-[#D4AF37]/50 transition-colors cursor-pointer"
            style={{ backgroundColor: 'rgba(12, 12, 18, 0.86)' }}
          >
            Unsealing your dossier… Tap card or click to flip now
          </button>
        ) : (
          <section
            aria-live="polite"
            className="pointer-events-auto w-full max-w-xl rounded-2xl border px-4 py-4 sm:px-6 sm:py-5 shadow-2xl animate-fade-slide"
            style={{
              backgroundColor: 'rgba(12, 12, 18, 0.92)',
              borderColor: concealed ? 'rgba(212, 175, 55, 0.35)' : `${theme.frameColor}66`,
            }}
          >
            {concealed ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-[#D4AF37]">
                    Dossier Concealed · Privacy Shield Active
                  </p>
                  <p className="text-sm text-[#A0A0AB] mt-0.5">
                    Tap the card or Show Role to inspect your assignment again.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCardInteract}
                    className="min-h-[44px] px-3.5 rounded-xl border border-[#323240] bg-[#1A1A24] hover:bg-[#242432] text-xs font-medium text-[#F2F2F2] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="w-4 h-4" />
                    Show Role
                  </button>
                  <ActionButton
                    variant="primary"
                    disabled={acknowledged || acknowledging}
                    onClick={() => void handleContinue()}
                    className="min-h-[44px] py-2 px-5"
                  >
                    {acknowledged
                      ? totalHumans > 1
                        ? `Ready (${effectiveReadyCount}/${totalHumans})`
                        : 'Entering Night…'
                      : 'Continue'}
                  </ActionButton>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p
                      className="text-xs font-medium tracking-wide"
                      style={{ color: theme.uiAccent }}
                    >
                      {meta?.teamLabel ?? theme.alignmentLabel} · Secret Role
                    </p>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F2F2F2] mt-0.5 leading-tight">
                      {meta?.name ?? theme.label}
                    </h1>
                  </div>

                  <button
                    type="button"
                    onClick={handleCardInteract}
                    aria-label="Conceal role for screen privacy"
                    className="min-h-[40px] px-3 rounded-xl border border-[#2C2C38] bg-[#171720] hover:bg-[#21212E] text-xs font-medium text-[#A0A0AB] hover:text-[#F2F2F2] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Conceal</span>
                  </button>
                </div>

                <p className="text-xs sm:text-sm text-[#D6D6DF] leading-relaxed">
                  {meta?.summary ?? 'Fulfill your secret role and outmaneuver the city.'}
                </p>

                {myRole.teammates.length > 0 && (
                  <div className="pt-2 border-t border-[#7A0C1E]/55 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
                    <span className="font-semibold text-[#F1D98C]">Syndicate Allies:</span>
                    <span className="text-[#F2F2F2]">
                      {myRole.teammates
                        .map((t) => `${t.username} (${ROLE_META[t.role]?.name ?? t.role})`)
                        .join(' · ')}
                    </span>
                  </div>
                )}

                <div className="pt-2 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <p className="text-xs text-[#A0A0AB]">
                    {acknowledged
                      ? totalHumans > 1
                        ? `Waiting for remaining players · ${effectiveReadyCount} / ${totalHumans} Ready`
                        : 'Acknowledged · Entering Night 1…'
                      : meta?.nightRule ?? 'Prepare for the first night.'}
                  </p>

                  <ActionButton
                    variant="primary"
                    disabled={acknowledged || acknowledging}
                    onClick={() => void handleContinue()}
                    className="min-h-[46px] py-2.5 px-6 w-full sm:w-auto"
                  >
                    {acknowledged ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>
                          {totalHumans > 1
                            ? `Ready (${effectiveReadyCount}/${totalHumans})`
                            : 'Entering Night…'}
                        </span>
                      </>
                    ) : acknowledging ? (
                      'Confirming…'
                    ) : (
                      'Continue'
                    )}
                  </ActionButton>
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
