import React from 'react';
import { AlertTriangle, Lock, Minus, Plus, RotateCcw, Shield, Skull, Search, Users } from 'lucide-react';
import type { RoleConfig } from '../shared/types';
import {
  MAX_PLAYERS,
  MIN_CITIZENS,
  MIN_PLAYERS,
  getDefaultRoleConfig,
  getEffectiveLimitsPlayerCount,
  getRoleLimitsForPlayerCount,
  getRoleStepperBounds,
  validateRoleConfig,
} from '../shared/roleConfig';

export interface RoleConfigPanelProps {
  totalPlayers: number;
  roleConfig: RoleConfig;
  isHost: boolean;
  isLocked: boolean;
  updating?: boolean;
  onChange: (nextConfig: RoleConfig) => Promise<void> | void;
}

export const RoleConfigPanel: React.FC<RoleConfigPanelProps> = ({
  totalPlayers,
  roleConfig,
  isHost,
  isLocked,
  updating = false,
  onChange,
}) => {
  const effectivePlayers = getEffectiveLimitsPlayerCount(totalPlayers);
  const limits = getRoleLimitsForPlayerCount(effectivePlayers)!;
  const bounds = getRoleStepperBounds(totalPlayers, roleConfig);
  const recommended = getDefaultRoleConfig(effectivePlayers);

  // Strict validation when room has 5+ players; preview validation against 5P baseline while waiting
  const validation = validateRoleConfig(totalPlayers, roleConfig, {
    allowUnderMinPlayers: totalPlayers < MIN_PLAYERS,
  });

  const canEdit = isHost && !isLocked && !updating;
  const isAtRecommended =
    roleConfig.mafia === recommended.mafia &&
    roleConfig.doctor === recommended.doctor &&
    roleConfig.detective === recommended.detective;

  const handleStep = (key: keyof RoleConfig, delta: -1 | 1) => {
    if (!canEdit) return;
    const next: RoleConfig = {
      ...roleConfig,
      [key]: roleConfig[key] + delta,
    };
    void onChange(next);
  };

  const handleResetRecommended = () => {
    if (!canEdit) return;
    void onChange({ ...recommended });
  };

  const rows: Array<{
    key: keyof RoleConfig;
    label: string;
    detail: string;
    accentClass: string;
    icon: React.ReactNode;
    value: number;
    bound: { min: number; max: number; canIncrement: boolean; canDecrement: boolean };
  }> = [
    {
      key: 'mafia',
      label: 'Mafia',
      detail: `Min ${limits.minMafia} · Max ${limits.maxMafia}${roleConfig.mafia >= 2 ? ' · Includes 1 Godfather' : ''}`,
      accentClass: 'text-[#E0243F]',
      icon: <Skull className="w-4 h-4 text-[#E0243F] shrink-0" />,
      value: roleConfig.mafia,
      bound: bounds.mafia,
    },
    {
      key: 'doctor',
      label: 'Doctor',
      detail: `Max ${limits.maxDoctors} · Cannot self-protect or repeat`,
      accentClass: 'text-[#3FB950]',
      icon: <Shield className="w-4 h-4 text-[#3FB950] shrink-0" />,
      value: roleConfig.doctor,
      bound: bounds.doctor,
    },
    {
      key: 'detective',
      label: 'Detective',
      detail: `Max ${limits.maxDetectives} · Investigates 1 player nightly`,
      accentClass: 'text-[#58A6FF]',
      icon: <Search className="w-4 h-4 text-[#58A6FF] shrink-0" />,
      value: roleConfig.detective,
      bound: bounds.detective,
    },
  ];

  const displayCitizens =
    totalPlayers >= MIN_PLAYERS
      ? totalPlayers - roleConfig.mafia - roleConfig.doctor - roleConfig.detective
      : effectivePlayers - roleConfig.mafia - roleConfig.doctor - roleConfig.detective;

  return (
    <section
      aria-label="Role configuration"
      className="space-y-3 rounded-xl bg-[#121218] border border-[#282834] p-3.5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#23232F]">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#F1D98C]">
              Role Configuration
            </h3>
            {isLocked && (
              <span className="inline-flex items-center gap-1 text-[11px] text-[#A0A0AB]">
                <Lock className="w-3 h-3" />
                Locked
              </span>
            )}
          </div>
          <p className="text-[11px] text-[#9A9AA8] mt-0.5 tabular-nums">
            Total Players: <span className="text-[#F2F2F2] font-semibold">{totalPlayers}</span> /{' '}
            {MAX_PLAYERS}
            {totalPlayers < MIN_PLAYERS ? ` · Limits previewed for ${MIN_PLAYERS}P min` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isHost && !isLocked && (
            <span className="text-[11px] text-[#8D8D99]">Host controlled</span>
          )}
          {isHost && !isLocked && (
            <button
              type="button"
              disabled={updating || isAtRecommended}
              onClick={handleResetRecommended}
              className="h-7 px-2.5 rounded-lg bg-[#1D1D26] hover:bg-[#272733] border border-[#323242] text-[11px] font-medium text-[#D6D6DF] hover:text-[#F1D98C] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-3 h-3" />
              Recommended
            </button>
          )}
        </div>
      </div>

      {/* Role Steppers */}
      <div className="space-y-2">
        {rows.map((row) => (
          <div
            key={row.key}
            className="flex items-center justify-between gap-3 rounded-lg bg-[#181821] border border-[#262634] px-3 py-2.5"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="mt-0.5">{row.icon}</div>
              <div className="min-w-0">
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-semibold text-[#F2F2F2]">{row.label}</span>
                  <span className="text-[11px] text-[#8D8D9A] tabular-nums">
                    ({row.bound.min}–{row.bound.max})
                  </span>
                </div>
                <p className="text-[11px] text-[#9A9AA8] leading-snug">{row.detail}</p>
              </div>
            </div>

            {isHost ? (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  aria-label={`Decrease ${row.label} count`}
                  disabled={!canEdit || !row.bound.canDecrement}
                  onClick={() => handleStep(row.key, -1)}
                  className="w-8 h-8 rounded-lg bg-[#101016] hover:bg-[#252532] border border-[#2F2F3E] text-[#F2F2F2] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span
                  data-testid={`role-count-${row.key}`}
                  className={`w-7 text-center font-timer text-sm font-bold tabular-nums ${row.accentClass}`}
                >
                  {row.value}
                </span>
                <button
                  type="button"
                  aria-label={`Increase ${row.label} count`}
                  disabled={!canEdit || !row.bound.canIncrement}
                  onClick={() => handleStep(row.key, 1)}
                  className="w-8 h-8 rounded-lg bg-[#101016] hover:bg-[#252532] border border-[#2F2F3E] text-[#F2F2F2] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <span
                data-testid={`role-count-${row.key}`}
                className={`font-timer text-sm font-bold tabular-nums shrink-0 pr-1 ${row.accentClass}`}
              >
                {row.value}
              </span>
            )}
          </div>
        ))}

        {/* Auto-calculated Citizens Row */}
        <div className="flex items-center justify-between gap-3 rounded-lg bg-[#15151D] border border-[#262634] px-3 py-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <Users className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <span className="text-xs font-semibold text-[#F2F2F2]">Citizens</span>
                <span className="text-[11px] text-[#8D8D9A]">Auto-calculated</span>
              </div>
              <p className="text-[11px] text-[#9A9AA8] leading-snug">
                Minimum {MIN_CITIZENS} Citizens required
                {totalPlayers < MIN_PLAYERS ? ` (at ${MIN_PLAYERS} players)` : ''}
              </p>
            </div>
          </div>
          <span
            data-testid="role-count-citizens"
            className={`font-timer text-sm font-bold tabular-nums shrink-0 pr-1 ${
              displayCitizens < MIN_CITIZENS ? 'text-[#F85149]' : 'text-[#F1D98C]'
            }`}
          >
            {displayCitizens}
          </span>
        </div>
      </div>

      {/* Validation Alert */}
      {!validation.valid && (
        <div
          role="alert"
          data-testid="role-config-error"
          className="rounded-lg bg-[#2B1218] border border-[#E0243F]/70 p-2.5 flex items-start justify-between gap-2.5"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-[#F85149] shrink-0 mt-0.5" />
            <div className="space-y-0.5 text-xs text-[#FFD7DC]">
              {validation.errors.map((err) => (
                <p key={err}>{err}</p>
              ))}
            </div>
          </div>
          {isHost && !isLocked && (
            <button
              type="button"
              disabled={updating}
              onClick={handleResetRecommended}
              className="shrink-0 h-7 px-2.5 rounded-md bg-[#B3122B] hover:bg-[#CE1936] text-[11px] font-semibold text-[#F2F2F2] cursor-pointer transition-colors disabled:opacity-50"
            >
              Fix
            </button>
          )}
        </div>
      )}
    </section>
  );
};
