import React from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Crown,
  Eye,
  HeartHandshake,
  Lock,
  MessageSquare,
  Moon,
  Search,
  Shield,
  Skull,
} from 'lucide-react';
import { PlayerAvatar } from '../components/Avatars';
import type { NightRoleConfig, NightTargetOption } from './nightRoleRegistry';
import type { NightStage } from './nightStateMachine';

interface NightActionDockProps {
  roleConfig: NightRoleConfig;
  ruleHint: string | null;
  targets: NightTargetOption[];
  stage: NightStage;
  hoveredTargetId: string | null;
  selectedTargetId: string | null;
  lockedTargetId: string | null;
  submitError: string | null;
  collapsed: boolean;
  isOffline: boolean;
  onToggleCollapse: () => void;
  onHoverChange: (userId: string | null) => void;
  onSelectTarget: (userId: string) => void;
  onConfirmAction: () => void;
  onOpenDrawer?: () => void;
  drawerUnreadCount?: number;
}

const RoleActionIcon: React.FC<{ roleId: string; className?: string }> = ({
  roleId,
  className = 'w-4 h-4',
}) => {
  switch (roleId) {
    case 'godfather':
      return <Crown className={className} />;
    case 'mafia':
      return <Skull className={className} />;
    case 'detective':
      return <Search className={className} />;
    case 'doctor':
      return <HeartHandshake className={className} />;
    case 'fallen_spectator':
      return <Eye className={className} />;
    default:
      return <Moon className={className} />;
  }
};

export const NightActionDock: React.FC<NightActionDockProps> = ({
  roleConfig,
  ruleHint,
  targets,
  stage,
  hoveredTargetId,
  selectedTargetId,
  lockedTargetId,
  submitError,
  collapsed,
  isOffline,
  onToggleCollapse,
  onHoverChange,
  onSelectTarget,
  onConfirmAction,
  onOpenDrawer,
  drawerUnreadCount = 0,
}) => {
  const isInteractiveRole = Boolean(roleConfig.actionKind) && stage !== 'FALLEN_SPECTATOR';
  const isLocked = stage === 'LOCKED_WAITING' || Boolean(lockedTargetId);
  const isSubmitting = stage === 'SUBMITTING';

  const selectedOption = targets.find((t) => t.player.user_id === selectedTargetId) ?? null;
  const lockedOption = targets.find((t) => t.player.user_id === lockedTargetId) ?? null;

  return (
    <div
      data-testid="night-action-dock"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex flex-col items-center px-3 pb-3 sm:px-5 sm:pb-5"
    >
      {/* Attached Collapse / Expand Zen Toggle */}
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Show night controls' : 'Hide night controls'}
        className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/15 bg-[#0B0E16]/95 px-3 py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:text-white cursor-pointer"
      >
        {collapsed ? (
          <>
            <ChevronUp className="w-3.5 h-3.5" />
            <span>Show Controls</span>
          </>
        ) : (
          <>
            <ChevronDown className="w-3.5 h-3.5" />
            <span>Hide Controls</span>
          </>
        )}
      </button>

      {!collapsed && (
        <section
          aria-label="Night phase action controls"
          className="pointer-events-auto w-full max-w-6xl rounded-2xl border border-white/12 bg-[#0B0E16]/94 px-3.5 py-3 sm:px-5 sm:py-4 shadow-[0_20px_60px_rgba(0,0,0,0.72)]"
        >
          {/* Inline Error Feedback */}
          {submitError && (
            <div
              role="alert"
              className="mb-3 flex items-center gap-2 rounded-xl border border-[#F85149]/70 bg-[#2A1217] px-3 py-2 text-xs text-[#FECACA]"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#F85149]" />
              <span>{submitError}</span>
            </div>
          )}

          {/* Passive Civilian or Fallen Observer Dock */}
          {!isInteractiveRole ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border bg-[#121725] ${roleConfig.badgeBorderClass} ${roleConfig.badgeTextClass}`}
                >
                  <RoleActionIcon roleId={roleConfig.id} className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-serif text-sm sm:text-base font-semibold text-[#F3F4F6]">
                    {roleConfig.waitingHeadline}
                  </h2>
                  <p className="text-xs text-[#94A3B8] leading-relaxed">
                    {roleConfig.waitingBody}
                  </p>
                </div>
              </div>

              {roleConfig.drawerKind === 'dead' && onOpenDrawer && (
                <button
                  type="button"
                  onClick={onOpenDrawer}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-[#818CF8]/45 bg-[#1E1B4B] px-4 py-2 text-xs font-semibold text-[#E0E7FF] transition-colors hover:bg-[#312E81] cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Afterlife Whispers</span>
                  {drawerUnreadCount > 0 && (
                    <span className="rounded-md bg-[#818CF8] px-1.5 py-0.5 text-[11px] font-bold text-[#0B0E16]">
                      {drawerUnreadCount}
                    </span>
                  )}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {/* Role Directive Header */}
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`shrink-0 ${roleConfig.badgeTextClass}`}>
                    <RoleActionIcon roleId={roleConfig.id} className="w-4 h-4" />
                  </span>
                  <p className="text-xs sm:text-sm font-medium text-[#E2E8F0] truncate">
                    {isLocked && lockedOption
                      ? roleConfig.lockedSummary(lockedOption.player.username)
                      : roleConfig.subtitle}
                  </p>
                </div>
                {ruleHint && (
                  <p className="text-[11px] text-[#94A3B8] sm:text-right">{ruleHint}</p>
                )}
              </div>

              {/* Synchronized Suspect Cards + Explicit Confirm & Lock Area */}
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                {/* Horizontal Scrollable Suspect Strip */}
                <div
                  role="listbox"
                  aria-label="Living suspects"
                  className="flex flex-1 gap-2 overflow-x-auto pb-1 scrollbar-thin"
                >
                  {targets.map((opt) => {
                    const isSelected = selectedTargetId === opt.player.user_id;
                    const isThisLocked = lockedTargetId === opt.player.user_id;
                    const isHovered = hoveredTargetId === opt.player.user_id;
                    const canPick = opt.eligible && !isLocked && !isSubmitting;

                    return (
                      <button
                        key={opt.player.user_id}
                        type="button"
                        role="option"
                        aria-selected={isSelected || isThisLocked}
                        disabled={!canPick}
                        title={opt.disabledReason ?? undefined}
                        onMouseEnter={() => canPick && onHoverChange(opt.player.user_id)}
                        onMouseLeave={() => onHoverChange(null)}
                        onFocus={() => canPick && onHoverChange(opt.player.user_id)}
                        onBlur={() => onHoverChange(null)}
                        onClick={() => canPick && onSelectTarget(opt.player.user_id)}
                        className={`group relative flex min-h-[52px] min-w-[126px] max-w-[172px] shrink-0 items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                          isThisLocked
                            ? 'border-[#D4AF37] bg-[#1E1A14] text-white'
                            : isSelected
                              ? 'border-white/75 bg-[#1B2234] text-white'
                              : isHovered && canPick
                                ? 'border-white/40 bg-[#151B2B] text-white'
                                : canPick
                                  ? 'border-white/12 bg-[#111522] text-[#E2E8F0] hover:border-white/30 cursor-pointer'
                                  : 'border-white/8 bg-[#0E111B]/80 text-[#94A3B8] opacity-65 cursor-not-allowed'
                        }`}
                      >
                        <PlayerAvatar
                          avatarId={opt.player.avatar_id}
                          username={opt.player.username}
                          size="sm"
                          isAlive={opt.player.is_alive}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1">
                            <span className="truncate text-xs font-semibold">
                              {opt.player.username}
                            </span>
                            {isThisLocked && <Lock className="w-3 h-3 shrink-0 text-[#D4AF37]" />}
                          </div>
                          <div className="mt-0.5 truncate text-[10px] text-[#94A3B8]">
                            {isThisLocked
                              ? 'Locked for tonight'
                              : opt.allyVoters.length > 0
                                ? `Syndicate: ${opt.allyVoters.map((v) => v.username.replace(' (You)', '')).join(', ')}`
                                : opt.disabledReason
                                  ? opt.disabledReason
                                  : opt.isMe
                                    ? 'You (Eligible)'
                                    : `Seat ${opt.player.seat}`}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Explicit One-Shot Confirmation Area */}
                <div className="shrink-0 lg:w-64">
                  {isLocked ? (
                    <div
                      data-testid="night-locked-status"
                      className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-[#181611] px-4 py-2.5 text-xs font-semibold text-[#F3D785]"
                    >
                      <Lock className="w-4 h-4 shrink-0 text-[#D4AF37]" />
                      <span className="truncate">
                        {lockedOption
                          ? `Locked: ${lockedOption.player.username} · Awaiting Dawn`
                          : 'Order Sealed · Awaiting Dawn'}
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="night-confirm-btn"
                      disabled={!selectedOption || isSubmitting || isOffline}
                      onClick={onConfirmAction}
                      className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs sm:text-sm font-semibold text-white transition-colors ${
                        selectedOption && !isSubmitting && !isOffline
                          ? `${roleConfig.ctaBgClass} ${roleConfig.ctaBorderClass} cursor-pointer`
                          : 'border-white/10 bg-[#161B29] text-[#64748B] cursor-not-allowed'
                      }`}
                    >
                      {roleConfig.actionKind === 'protect' ? (
                        <Shield className="w-4 h-4 shrink-0" />
                      ) : (
                        <Lock className="w-4 h-4 shrink-0" />
                      )}
                      <span className="truncate">
                        {isSubmitting
                          ? 'Sealing Order…'
                          : selectedOption
                            ? roleConfig.confirmLabel(selectedOption.player.username)
                            : 'Select a Suspect Above'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
