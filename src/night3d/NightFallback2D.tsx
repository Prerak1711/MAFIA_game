import React from 'react';
import {
  AlertTriangle,
  Crown,
  Eye,
  HeartHandshake,
  Lock,
  Moon,
  Search,
  Shield,
  Skull,
} from 'lucide-react';
import { PlayerAvatar } from '../components/Avatars';
import type { NightRoleConfig, NightTargetOption } from './nightRoleRegistry';
import type { NightStage } from './nightStateMachine';

interface NightFallback2DProps {
  dayNumber: number;
  roleConfig: NightRoleConfig;
  ruleHint: string | null;
  targets: NightTargetOption[];
  stage: NightStage;
  selectedTargetId: string | null;
  lockedTargetId: string | null;
  submitError: string | null;
  isOffline: boolean;
  onSelectTarget: (userId: string) => void;
  onConfirmAction: () => void;
}

export const NightFallback2D: React.FC<NightFallback2DProps> = ({
  dayNumber,
  roleConfig,
  ruleHint,
  targets,
  stage,
  selectedTargetId,
  lockedTargetId,
  submitError,
  isOffline,
  onSelectTarget,
  onConfirmAction,
}) => {
  const isInteractiveRole = Boolean(roleConfig.actionKind) && stage !== 'FALLEN_SPECTATOR';
  const isLocked = stage === 'LOCKED_WAITING' || Boolean(lockedTargetId);
  const isSubmitting = stage === 'SUBMITTING';

  const selectedOption = targets.find((t) => t.player.user_id === selectedTargetId) ?? null;
  const lockedOption = targets.find((t) => t.player.user_id === lockedTargetId) ?? null;

  return (
    <main
      data-testid="night-fallback-2d"
      className="relative flex min-h-dvh flex-col items-center justify-center px-4 pt-32 sm:pt-24 pb-10"
      style={{
        background: `radial-gradient(circle at 68% 14%, ${roleConfig.accentHex}22 0%, ${roleConfig.fogTintHex} 45%, #07090F 100%)`,
      }}
    >
      <div className="w-full max-w-3xl rounded-2xl border border-white/12 bg-[#0B0E16]/96 p-5 sm:p-7 shadow-2xl space-y-5">
        {/* Noir Role Header */}
        <div className="flex items-start gap-3.5 border-b border-white/10 pb-4">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border bg-[#131826] ${roleConfig.badgeBorderClass} ${roleConfig.badgeTextClass}`}
          >
            {roleConfig.id === 'godfather' ? (
              <Crown className="w-5 h-5" />
            ) : roleConfig.id === 'mafia' ? (
              <Skull className="w-5 h-5" />
            ) : roleConfig.id === 'detective' ? (
              <Search className="w-5 h-5" />
            ) : roleConfig.id === 'doctor' ? (
              <HeartHandshake className="w-5 h-5" />
            ) : roleConfig.id === 'fallen_spectator' ? (
              <Eye className="w-5 h-5" />
            ) : (
              <Moon className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#94A3B8]">
              Night {dayNumber} · 2D Noir View
            </p>
            <h1 className="font-serif text-xl sm:text-2xl font-bold text-[#F3F4F6]">
              {roleConfig.title}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-[#94A3B8]">{roleConfig.subtitle}</p>
            {ruleHint && <p className="mt-1.5 text-xs text-[#CBD5E1]">{ruleHint}</p>}
          </div>
        </div>

        {submitError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-[#F85149]/70 bg-[#2A1217] px-3.5 py-2.5 text-xs text-[#FECACA]"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 text-[#F85149]" />
            <span>{submitError}</span>
          </div>
        )}

        {!isInteractiveRole ? (
          <div className="rounded-xl border border-white/10 bg-[#101522] p-6 text-center space-y-2">
            <h2 className="font-serif text-lg font-semibold text-[#F3F4F6]">
              {roleConfig.waitingHeadline}
            </h2>
            <p className="text-xs sm:text-sm text-[#94A3B8] max-w-md mx-auto leading-relaxed">
              {roleConfig.waitingBody}
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
              {targets.map((opt) => {
                const isSelected = selectedTargetId === opt.player.user_id;
                const isThisLocked = lockedTargetId === opt.player.user_id;
                const canPick = opt.eligible && !isLocked && !isSubmitting;

                return (
                  <button
                    key={opt.player.user_id}
                    type="button"
                    disabled={!canPick}
                    onClick={() => canPick && onSelectTarget(opt.player.user_id)}
                    className={`flex min-h-[60px] items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                      isThisLocked
                        ? 'border-[#D4AF37] bg-[#1E1A14] text-white'
                        : isSelected
                          ? 'border-white/75 bg-[#1B2234] text-white'
                          : canPick
                            ? 'border-white/12 bg-[#111522] text-[#E2E8F0] hover:border-white/35 cursor-pointer'
                            : 'border-white/8 bg-[#0D1019] text-[#94A3B8] opacity-65 cursor-not-allowed'
                    }`}
                  >
                    <PlayerAvatar
                      avatarId={opt.player.avatar_id}
                      username={opt.player.username}
                      size="sm"
                      isAlive={opt.player.is_alive}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold">
                          {opt.player.username}
                        </span>
                        {isThisLocked && <Lock className="w-3.5 h-3.5 shrink-0 text-[#D4AF37]" />}
                      </div>
                      <p className="truncate text-[11px] text-[#94A3B8]">
                        {isThisLocked
                          ? 'Locked for tonight'
                          : opt.allyVoters.length > 0
                            ? `Syndicate: ${opt.allyVoters.map((v) => v.username.replace(' (You)', '')).join(', ')}`
                            : opt.disabledReason
                              ? opt.disabledReason
                              : opt.isMe
                                ? 'You (Eligible)'
                                : `Seat ${opt.player.seat}`}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {isLocked ? (
              <div
                data-testid="night-locked-status"
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-[#181611] px-4 py-3 text-sm font-semibold text-[#F3D785]"
              >
                <Lock className="w-4 h-4 shrink-0 text-[#D4AF37]" />
                <span>
                  {lockedOption
                    ? `${roleConfig.lockedSummary(lockedOption.player.username)} · Awaiting Dawn`
                    : 'Order Sealed · Awaiting Dawn'}
                </span>
              </div>
            ) : (
              <button
                type="button"
                data-testid="night-confirm-btn"
                disabled={!selectedOption || isSubmitting || isOffline}
                onClick={onConfirmAction}
                className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold text-white transition-colors ${
                  selectedOption && !isSubmitting && !isOffline
                    ? `${roleConfig.ctaBgClass} ${roleConfig.ctaBorderClass} cursor-pointer`
                    : 'border-white/10 bg-[#161B29] text-[#64748B] cursor-not-allowed'
                }`}
              >
                {roleConfig.actionKind === 'protect' ? (
                  <Shield className="w-4 h-4" />
                ) : (
                  <Lock className="w-4 h-4" />
                )}
                <span>
                  {isSubmitting
                    ? 'Sealing Order…'
                    : selectedOption
                      ? roleConfig.confirmLabel(selectedOption.player.username)
                      : 'Select a Suspect Above'}
                </span>
              </button>
            )}
          </>
        )}
      </div>
    </main>
  );
};
