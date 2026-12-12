import React from 'react';
import { Crown, Eye, EyeOff, Search, Shield, Skull, Sparkles, Users } from 'lucide-react';
import type { MyRolePayload } from '../shared/types';
import { ActionButton, ROLE_META, TimerRing } from '../components/DesignSystem';
import type { RoleRevealTheme } from './roleRevealThemes';

interface RoleRevealFallback2DProps {
  myRole: MyRolePayload;
  theme: RoleRevealTheme;
  concealed: boolean;
  acknowledged: boolean;
  acknowledging: boolean;
  readyCount: number;
  totalHumans: number;
  remainingSeconds: number;
  totalPhaseSeconds: number;
  canSwitchTo3D: boolean;
  onToggleConceal: () => void;
  onContinue: () => void;
  onSwitchTo3D: () => void;
}

/**
 * High-contrast 2D noir role reveal fallback for non-WebGL devices, context loss,
 * or users toggling 2D View. Preserves full role styling, privacy toggle, and Continue sync.
 */
export const RoleRevealFallback2D: React.FC<RoleRevealFallback2DProps> = ({
  myRole,
  theme,
  concealed,
  acknowledged,
  acknowledging,
  readyCount,
  totalHumans,
  remainingSeconds,
  totalPhaseSeconds,
  canSwitchTo3D,
  onToggleConceal,
  onContinue,
  onSwitchTo3D,
}) => {
  const meta = ROLE_META[myRole.role];

  const RoleIcon =
    theme.emblem === 'godfather_crown'
      ? Crown
      : theme.emblem === 'mafia_dagger'
      ? Skull
      : theme.emblem === 'detective_lens'
      ? Search
      : theme.emblem === 'doctor_shield'
      ? Shield
      : theme.emblem === 'civilian_lantern'
      ? Users
      : Sparkles;

  return (
    <div
      className="min-h-screen w-full flex flex-col items-center justify-between px-4 py-5 sm:py-8 relative overflow-hidden"
      style={{
        background: `radial-gradient(ellipse at 50% 34%, ${theme.fallbackGlow}, transparent 58%), #07070A`,
      }}
    >
      {/* Top Bar (clears persistent top-right AudioControl) */}
      <header className="w-full max-w-2xl flex items-center justify-between gap-3 pr-32 sm:pr-40">
        <div className="flex items-center gap-3">
          <TimerRing
            remainingSeconds={remainingSeconds}
            totalSeconds={totalPhaseSeconds}
            size={56}
          />
          <div>
            <p className="text-xs text-[#A0A0AB]">Secret Assignment · Night 1</p>
            <p className="text-xs font-medium text-[#F2F2F2]">
              Night falls in {Math.ceil(remainingSeconds)}s
            </p>
          </div>
        </div>

        {canSwitchTo3D && (
          <button
            type="button"
            onClick={onSwitchTo3D}
            aria-label="Switch to 3D role reveal"
            className="h-10 px-3 rounded-xl border border-[#2C2C38] bg-[#14141C] text-xs font-medium text-[#D6D6DF] hover:text-[#F1D98C] hover:border-[#D4AF37]/50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            3D Reveal
          </button>
        )}
      </header>

      {/* Center Embossed Noir Role Dossier */}
      <main className="w-full max-w-md my-auto py-6 flex flex-col items-center gap-5">
        <div
          className="w-full rounded-2xl border p-6 sm:p-7 text-center shadow-2xl transition-colors"
          style={{
            backgroundColor: 'rgba(15, 15, 22, 0.94)',
            borderColor: concealed ? 'rgba(212, 175, 55, 0.45)' : `${theme.frameColor}90`,
          }}
        >
          {concealed ? (
            <div className="py-10 flex flex-col items-center gap-4">
              <div className="w-16 h-16 rounded-full border border-[#D4AF37]/60 bg-[#1B1822] flex items-center justify-center">
                <EyeOff className="w-7 h-7 text-[#D4AF37]" />
              </div>
              <div className="space-y-1.5">
                <p className="text-xs text-[#D4AF37]">Dossier Concealed</p>
                <h1 className="font-display text-2xl font-bold text-[#F2F2F2]">
                  Identity Shielded
                </h1>
                <p className="text-sm text-[#A0A0AB]">
                  Tap Show Role below when your screen is private.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4">
              <div
                className="w-20 h-20 rounded-full border-2 flex items-center justify-center shadow-lg"
                style={{
                  borderColor: theme.frameColor,
                  backgroundColor: theme.faceCenterColor,
                }}
              >
                <RoleIcon className="w-9 h-9" style={{ color: theme.uiAccent }} />
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium" style={{ color: theme.uiAccent }}>
                  {meta?.teamLabel ?? theme.alignmentLabel} · Secret Role
                </p>
                <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#F2F2F2]">
                  {meta?.name ?? theme.label}
                </h1>
              </div>

              <p className="text-sm text-[#D6D6DF] leading-relaxed">
                {meta?.summary ?? 'Fulfill your secret role and outmaneuver the city.'}
              </p>

              {meta?.nightRule && (
                <p className="text-xs text-[#A0A0AB] pt-2 border-t border-white/10 w-full">
                  {meta.nightRule}
                </p>
              )}

              {myRole.teammates.length > 0 && (
                <div className="w-full pt-3 border-t border-[#7A0C1E]/60 text-left space-y-1">
                  <p className="text-xs font-semibold text-[#F1D98C]">
                    Your Syndicate Allies
                  </p>
                  <p className="text-sm text-[#F2F2F2]">
                    {myRole.teammates
                      .map((t) => `${t.username} (${ROLE_META[t.role]?.name ?? t.role})`)
                      .join(' · ')}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="w-full flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleConceal}
            className="min-h-[52px] px-4 rounded-[14px] border border-[#2C2C38] bg-[#16161F] hover:bg-[#1F1F2A] text-sm font-medium text-[#D6D6DF] inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            {concealed ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            <span>{concealed ? 'Show Role' : 'Conceal'}</span>
          </button>

          <ActionButton
            variant="primary"
            fullWidth
            disabled={acknowledged || acknowledging}
            onClick={onContinue}
          >
            {acknowledged
              ? totalHumans > 1
                ? `Waiting for players (${readyCount}/${totalHumans})`
                : 'Entering Night…'
              : acknowledging
              ? 'Confirming…'
              : 'Continue'}
          </ActionButton>
        </div>
      </main>

      <div className="h-2" aria-hidden="true" />
    </div>
  );
};
