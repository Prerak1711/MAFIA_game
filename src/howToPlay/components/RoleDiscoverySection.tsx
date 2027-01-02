import React, { useState } from 'react';
import { ArrowRight, Eye, Shield, Skull, Sparkles, Target, Users } from 'lucide-react';
import type { Role } from '../../shared/types';
import { GUIDE_ROLES, GUIDE_ROLE_LIMIT_ROWS, type GuideRoleDefinition } from '../guideData';
import roleGodfatherImg from '../../assets/images/role_godfather_1797050348052.jpg';
import roleMafiaImg from '../../assets/images/role_mafia_enforcer_1798343644687.jpg';
import roleDetectiveImg from '../../assets/images/role_detective_1797050349428.jpg';
import roleDoctorImg from '../../assets/images/role_doctor_1797050350084.jpg';
import roleCivilianImg from '../../assets/images/role_civilian_1797050349797.jpg';
import roleJesterImg from '../../assets/images/role_jester_portrait_1798291960344.jpg';

const ROLE_IMAGES: Record<Role, string> = {
  godfather: roleGodfatherImg,
  mafia: roleMafiaImg,
  detective: roleDetectiveImg,
  doctor: roleDoctorImg,
  civilian: roleCivilianImg,
  jester: roleJesterImg,
};

function RoleIcon({ roleId, className = 'w-4 h-4' }: { roleId: Role; className?: string }) {
  switch (roleId) {
    case 'godfather':
      return <Skull className={className} />;
    case 'mafia':
      return <Target className={className} />;
    case 'detective':
      return <Eye className={className} />;
    case 'doctor':
      return <Shield className={className} />;
    case 'jester':
      return <Sparkles className={className} />;
    default:
      return <Users className={className} />;
  }
}

export const RoleDiscoverySection: React.FC = () => {
  const [selectedId, setSelectedId] = useState<Role>('godfather');
  const [showLimits, setShowLimits] = useState(false);

  const selected: GuideRoleDefinition =
    GUIDE_ROLES.find((r) => r.id === selectedId) ?? GUIDE_ROLES[0];

  return (
    <section
      id="roles"
      aria-labelledby="roles-heading"
      className="relative scroll-mt-16 py-20 sm:py-28 px-4 sm:px-6 lg:px-8 border-t border-white/[0.06]"
    >
      <div className="max-w-6xl mx-auto">
        <div className="htp-reveal max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-[#D4AF37]">
            Six Playable Identities
          </p>
          <h2
            id="roles-heading"
            className="mt-3 text-3xl sm:text-5xl font-display font-bold tracking-[0.04em] text-[#F2F2F2] leading-[1.08]"
          >
            Who Will You Become?
          </h2>
          <p className="mt-4 text-base sm:text-lg text-[#A8A8B3] leading-relaxed">
            Every match deals secret identities privately to each player. Select any card below to
            inspect how that role wins, acts under cover of night, and reads under investigation.
          </p>
        </div>

        {/* Portrait Gallery */}
        <div
          className="htp-reveal mt-10 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4"
          role="tablist"
          aria-label="MafiaG playable roles"
        >
          {GUIDE_ROLES.map((role) => {
            const active = role.id === selectedId;
            return (
              <button
                key={role.id}
                type="button"
                role="tab"
                id={`role-tab-${role.id}`}
                aria-selected={active}
                aria-controls={`role-panel-${role.id}`}
                onClick={() => setSelectedId(role.id)}
                style={
                  active
                    ? {
                        borderColor: role.accent,
                        boxShadow: `0 18px 38px -18px ${role.accent}AA`,
                      }
                    : undefined
                }
                className={`group relative text-left overflow-hidden rounded-lg border bg-[#141419] transition-all duration-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0E0E11] ${
                  active
                    ? '-translate-y-1'
                    : 'border-white/10 hover:border-white/25 hover:-translate-y-0.5'
                }`}
              >
                <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#101015]">
                  <img
                    src={ROLE_IMAGES[role.id]}
                    alt={`${role.name} portrait in MafiaG`}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-cover object-top transition-transform duration-500 ${
                      role.id === 'detective' || role.id === 'doctor'
                        ? active
                          ? 'scale-[1.24]'
                          : 'scale-[1.18] grayscale-[25%] group-hover:grayscale-0 group-hover:scale-[1.22]'
                        : active
                        ? 'scale-[1.06]'
                        : 'grayscale-[25%] group-hover:grayscale-0 group-hover:scale-[1.04]'
                    }`}
                  />
                  <div
                    className="absolute inset-0 bg-gradient-to-t from-[#0E0E11] via-[#0E0E11]/25 to-transparent"
                    aria-hidden="true"
                  />
                  {active && (
                    <div
                      className="absolute inset-x-0 bottom-0 h-[2px]"
                      style={{ backgroundColor: role.accent }}
                      aria-hidden="true"
                    />
                  )}
                  <div className="absolute inset-x-0 bottom-0 p-3">
                    <p
                      className="text-[10px] font-semibold uppercase tracking-[0.2em]"
                      style={{ color: role.textColor }}
                    >
                      {role.team === 'mafia'
                        ? 'Mafia'
                        : role.team === 'neutral'
                        ? 'Optional'
                        : 'Town'}
                    </p>
                    <p className="mt-0.5 font-display text-sm sm:text-base font-bold text-[#F2F2F2] tracking-[0.03em]">
                      {role.name}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Expanded Role Dossier */}
        <div
          key={selected.id}
          role="tabpanel"
          id={`role-panel-${selected.id}`}
          aria-labelledby={`role-tab-${selected.id}`}
          className="htp-panel-swap mt-6 grid grid-cols-1 lg:grid-cols-[300px_1fr] overflow-hidden rounded-xl border border-white/10 bg-[#14141A]"
        >
          <div className="relative min-h-[260px] lg:min-h-full bg-[#0F0F14] overflow-hidden">
            <img
              src={ROLE_IMAGES[selected.id]}
              alt={`${selected.name} character dossier artwork`}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className={`w-full h-full object-cover object-top ${
                selected.id === 'detective' || selected.id === 'doctor' ? 'scale-[1.18]' : ''
              }`}
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-[#14141A] via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-[#14141A]/90"
              aria-hidden="true"
            />
          </div>

          <div className="p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] font-semibold uppercase tracking-[0.2em]">
                <span className="inline-flex items-center gap-1.5" style={{ color: selected.textColor }}>
                  <RoleIcon roleId={selected.id} className="w-3.5 h-3.5" />
                  {selected.teamLabel}
                </span>
                <span className="text-white/20" aria-hidden="true">
                  |
                </span>
                <span className="text-[#A8A8B3]">{selected.shortTag}</span>
              </div>

              <h3 className="mt-3 text-2xl sm:text-4xl font-display font-bold text-[#F2F2F2] tracking-[0.04em]">
                {selected.name}
              </h3>

              <p className="mt-3 text-base text-[#E2E2E8] leading-relaxed max-w-2xl">
                {selected.objective}
              </p>

              <dl className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5 pt-6 border-t border-white/[0.08]">
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
                    Night &amp; Active Ability
                  </dt>
                  <dd className="mt-1.5 text-sm text-[#C8C8D2] leading-relaxed">
                    {selected.ability}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
                    Rules &amp; Limits
                  </dt>
                  <dd className="mt-1.5 text-sm text-[#C8C8D2] leading-relaxed">
                    {selected.restrictions}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
                    Detective Reads As
                  </dt>
                  <dd
                    className="mt-1.5 text-sm font-semibold"
                    style={{
                      color:
                        selected.investigationRead === 'Mafia' ? '#F26B7A' : '#7CC4FA',
                    }}
                  >
                    {selected.investigationRead}
                    {selected.id === 'godfather' && (
                      <span className="ml-2 font-normal text-[#A8A8B3]">
                        (appears innocent)
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
                    Table Slots
                  </dt>
                  <dd className="mt-1.5 text-sm text-[#C8C8D2]">{selected.maxPlayersNote}</dd>
                </div>
              </dl>
            </div>

            <div className="pt-5 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <p className="text-sm text-[#A8A8B3] leading-relaxed max-w-xl">
                <span className="font-semibold text-[#F1D98C]">Strategy note: </span>
                {selected.strategy}
              </p>
              <a
                href="/mafia-game-roles"
                className="shrink-0 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#F1D98C] hover:text-[#F2F2F2] transition-colors whitespace-nowrap min-h-[44px]"
              >
                Full Role Guide
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>

        {/* Collapsible official 5–15 player role limits table */}
        <div className="mt-8 border-t border-white/[0.08] pt-6">
          <button
            type="button"
            onClick={() => setShowLimits((prev) => !prev)}
            aria-expanded={showLimits}
            className="inline-flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37] hover:text-[#F1D98C] transition-colors cursor-pointer min-h-[44px]"
          >
            <span>{showLimits ? 'Hide' : 'View'} Official 5–15 Player Role Limits</span>
            <span aria-hidden="true" className="text-base leading-none">
              {showLimits ? '−' : '+'}
            </span>
          </button>

          <div className="htp-accordion-body" data-open={showLimits}>
            <div className="htp-accordion-inner">
              <div className="mt-4 overflow-x-auto rounded-lg border border-white/10 bg-[#14141A]">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="border-b border-white/10 bg-white/[0.03] text-[11px] uppercase tracking-[0.16em] text-[#A8A8B3]">
                    <tr>
                      <th scope="col" className="py-3.5 px-5 font-semibold">
                        Players
                      </th>
                      <th scope="col" className="py-3.5 px-5 font-semibold">
                        Mafia Team
                      </th>
                      <th scope="col" className="py-3.5 px-5 font-semibold">
                        Godfather
                      </th>
                      <th scope="col" className="py-3.5 px-5 font-semibold">
                        Doctors
                      </th>
                      <th scope="col" className="py-3.5 px-5 font-semibold">
                        Detectives
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-[#D8D8E0]">
                    {GUIDE_ROLE_LIMIT_ROWS.map((row) => (
                      <tr key={row.players} className="hover:bg-white/[0.02] transition-colors">
                        <td className="py-3 px-5 font-semibold text-[#F2F2F2]">{row.players}</td>
                        <td className="py-3 px-5 font-timer tabular-nums">{row.mafia}</td>
                        <td className="py-3 px-5">{row.godfather}</td>
                        <td className="py-3 px-5 font-timer tabular-nums">{row.doctors}</td>
                        <td className="py-3 px-5 font-timer tabular-nums">{row.detectives}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-[#A8A8B3]">
                Server-enforced limits always preserve at least 2 Citizens before any optional
                Jester swap (maximum 1 Jester, off by default).
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
