import React from 'react';
import {
  ArrowRight,
  ChevronDown,
  Lock,
  MessageSquare,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  FAQ_ITEMS,
  HOW_TO_PLAY_STEPS,
  ROLE_BALANCE_ROWS,
} from '../shared/seo';
import { ActionButton, MafiaEmblem, ROLE_ARTWORK, ROLE_META } from './DesignSystem';

interface LandingSeoContentProps {
  onEnter: () => void;
  loading?: boolean;
}

const ROLE_ORDER = ['godfather', 'mafia', 'detective', 'doctor', 'civilian', 'jester'] as const;

export const LandingSeoContent: React.FC<LandingSeoContentProps> = ({
  onEnter,
  loading = false,
}) => {
  return (
    <div className="bg-[#0E0E11] border-t border-[#23232E]">
      {/* About Section */}
      <section
        id="about"
        aria-labelledby="about-heading"
        className="max-w-6xl mx-auto px-6 sm:px-12 py-16 sm:py-20 space-y-10"
      >
        <div className="max-w-3xl space-y-4">
          <p className="text-xs font-medium tracking-[0.16em] uppercase text-[#D4AF37]">
            Online Party Game · Free in Browser
          </p>
          <h2
            id="about-heading"
            className="font-display text-3xl sm:text-4xl font-bold text-[#F2F2F2] leading-tight"
          >
            What Is MafiaG?
          </h2>
          <p className="text-base text-[#C7C7D2] leading-relaxed">
            MafiaG is a free browser Mafia game built for groups who want to play Mafia with
            friends without downloads, sign-up friction, or a dedicated moderator. Every match is
            a fast, server-authoritative online multiplayer Mafia game for 5 to 15 players—blending
            deception, investigation, timed debates, and decisive votes inside a neo-noir city.
          </p>
          <p className="text-sm sm:text-base text-[#A0A0AB] leading-relaxed">
            Whether you are hosting a casual game night or running a competitive social deduction
            game with friends across devices, MafiaG handles secret role assignment, night action
            resolution, phase countdowns, and win checks automatically on the server.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <article className="bg-[#17171C] border border-[#282834] rounded-2xl p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-[#1F1F26] border border-[#D4AF37]/35 flex items-center justify-center text-[#D4AF37]">
              <Users className="w-5 h-5" aria-hidden="true" />
            </div>
            <h3 className="font-display text-lg font-bold text-[#F2F2F2]">
              Private Rooms for 5–15
            </h3>
            <p className="text-sm text-[#A0A0AB] leading-relaxed">
              Generate an invite-only 6-character room code in seconds. Share the code or link with
              friends, or add bots to round out your lobby for solo practice.
            </p>
          </article>

          <article className="bg-[#17171C] border border-[#282834] rounded-2xl p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-[#1F1F26] border border-[#D4AF37]/35 flex items-center justify-center text-[#D4AF37]">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <h3 className="font-display text-lg font-bold text-[#F2F2F2]">
              Secret Server-Held Roles
            </h3>
            <p className="text-sm text-[#A0A0AB] leading-relaxed">
              Identities and night actions stay strictly on the backend so no player device can
              peek at rival roles, Mafia whispers, or Detective results.
            </p>
          </article>

          <article className="bg-[#17171C] border border-[#282834] rounded-2xl p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-[#1F1F26] border border-[#D4AF37]/35 flex items-center justify-center text-[#D4AF37]">
              <MessageSquare className="w-5 h-5" aria-hidden="true" />
            </div>
            <h3 className="font-display text-lg font-bold text-[#F2F2F2]">
              Voice & Role-Gated Chat
            </h3>
            <p className="text-sm text-[#A0A0AB] leading-relaxed">
              Debate suspects in Town Square, whisper with Mafia allies after dark, talk freely in
              the Afterlife, and use phase-aware voice chat when enabled.
            </p>
          </article>
        </div>
      </section>

      {/* How to Play Section */}
      <section
        id="how-to-play"
        aria-labelledby="how-to-play-heading"
        className="border-t border-[#23232E] bg-[#121216]"
      >
        <div className="max-w-6xl mx-auto px-6 sm:px-12 py-16 sm:py-20 space-y-10">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-medium tracking-[0.16em] uppercase text-[#D4AF37]">
              From Lobby to Verdict
            </p>
            <h2
              id="how-to-play-heading"
              className="font-display text-3xl sm:text-4xl font-bold text-[#F2F2F2]"
            >
              How to Play Mafia Online With Friends
            </h2>
            <p className="text-sm sm:text-base text-[#A0A0AB] leading-relaxed">
              Start an online Mafia game in under a minute. The host creates a room, invites
              friends with a short code, and lets MafiaG pace every phase cleanly.
            </p>
          </div>

          <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {HOW_TO_PLAY_STEPS.map((item) => (
              <li
                key={item.step}
                className="bg-[#17171C] border border-[#282834] rounded-2xl p-6 flex flex-col gap-3"
              >
                <span className="font-timer text-sm font-semibold tracking-widest text-[#D4AF37]">
                  STEP 0{item.step}
                </span>
                <h3 className="font-display text-lg font-bold text-[#F2F2F2] leading-snug">
                  {item.title}
                </h3>
                <p className="text-sm text-[#A0A0AB] leading-relaxed">{item.description}</p>
              </li>
            ))}
          </ol>

          <div className="bg-[#17171C] border border-[#282834] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <ShieldCheck className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[#F2F2F2]">
                  Win Conditions at a Glance
                </h3>
                <p className="text-sm text-[#A0A0AB] leading-relaxed">
                  The <strong className="text-[#F2F2F2]">Town Council</strong> wins when all Mafia
                  and the Godfather are eliminated. The{' '}
                  <strong className="text-[#F2F2F2]">Mafia Syndicate</strong> wins when living Mafia
                  equal or outnumber living Town players. Strict plurality eliminates during voting;
                  ties spare everyone. A neutral <strong className="text-[#F2F2F2]">Jester</strong> wins alone
                  if voted out by day.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Roles & Balance Table Section */}
      <section
        id="roles"
        aria-labelledby="roles-heading"
        className="border-t border-[#23232E]"
      >
        <div className="max-w-6xl mx-auto px-6 sm:px-12 py-16 sm:py-20 space-y-12">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-medium tracking-[0.16em] uppercase text-[#D4AF37]">
              Roles & Mechanics
            </p>
            <h2
              id="roles-heading"
              className="font-display text-3xl sm:text-4xl font-bold text-[#F2F2F2]"
            >
              The Six MafiaG Roles
            </h2>
            <p className="text-sm sm:text-base text-[#A0A0AB] leading-relaxed">
              Every role shapes night strategy and daytime deduction. In matches with two or more
              Mafia, one Mafia slot automatically becomes the Godfather. Read the{' '}
              <a href="/mafia-game-roles" className="underline text-[#F1D98C]">full role guide</a>.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {ROLE_ORDER.map((role) => {
              const meta = ROLE_META[role];
              return (
                <article
                  key={role}
                  className="bg-[#17171C] border border-[#282834] rounded-2xl overflow-hidden flex flex-col"
                >
                  <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#121218]">
                    <img
                      src={ROLE_ARTWORK[role]}
                      alt={`${meta.name} character portrait — ${meta.teamLabel} role in MafiaG`}
                      width={896}
                      height={1200}
                      loading="lazy"
                      decoding="async"
                      className={`w-full h-full object-cover scale-[1.12] ${
                        role === 'mafia' ? 'hue-rotate-[-10deg] contrast-110' : ''
                      }`}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#17171C] via-transparent to-transparent" />
                  </div>
                  <div className="p-4 flex-1 flex flex-col gap-2">
                    <p className="text-[11px] font-medium text-[#D4AF37]">{meta.teamLabel}</p>
                    <h3 className="font-display text-lg font-bold text-[#F2F2F2] leading-tight">
                      {meta.name}
                    </h3>
                    <p className="text-xs text-[#A0A0AB] leading-relaxed">{meta.summary}</p>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Balanced Role Limits Table */}
          <div className="space-y-4">
            <div className="space-y-1">
              <h3 className="font-display text-2xl font-bold text-[#F2F2F2]">
                Custom Role Limits by Player Count
              </h3>
              <p className="text-sm text-[#A0A0AB]">
                Hosts can customize Mafia, Doctor, and Detective counts before the match starts. At
                least 2 Citizens always remain, and Mafia must stay fewer than half of the room.
              </p>
            </div>
            <div className="overflow-x-auto bg-[#17171C] border border-[#282834] rounded-2xl">
              <table className="w-full text-left text-sm border-collapse min-w-[520px]">
                <caption className="sr-only">
                  Balanced MafiaG role limits for rooms of 5 to 15 players
                </caption>
                <thead>
                  <tr className="border-b border-[#252530] text-xs uppercase tracking-wider text-[#D4AF37]">
                    <th scope="col" className="px-5 py-3.5 font-semibold">
                      Room Size
                    </th>
                    <th scope="col" className="px-5 py-3.5 font-semibold">
                      Mafia (Min–Max)
                    </th>
                    <th scope="col" className="px-5 py-3.5 font-semibold">
                      Max Doctors
                    </th>
                    <th scope="col" className="px-5 py-3.5 font-semibold">
                      Max Detectives
                    </th>
                    <th scope="col" className="px-5 py-3.5 font-semibold">
                      Min Citizens
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#23232E] text-[#D6D6DF]">
                  {ROLE_BALANCE_ROWS.map((row) => (
                    <tr key={row.label} className="hover:bg-[#1C1C23] transition-colors">
                      <th scope="row" className="px-5 py-3.5 font-medium text-[#F2F2F2]">
                        {row.label}
                      </th>
                      <td className="px-5 py-3.5 tabular-nums">
                        {row.minMafia === row.maxMafia
                          ? row.minMafia
                          : `${row.minMafia}–${row.maxMafia}`}
                      </td>
                      <td className="px-5 py-3.5 tabular-nums">{row.maxDoctors}</td>
                      <td className="px-5 py-3.5 tabular-nums">{row.maxDetectives}</td>
                      <td className="px-5 py-3.5 tabular-nums">2</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section
        id="faq"
        aria-labelledby="faq-heading"
        className="border-t border-[#23232E] bg-[#121216]"
      >
        <div className="max-w-4xl mx-auto px-6 sm:px-12 py-16 sm:py-20 space-y-8">
          <div className="space-y-3">
            <p className="text-xs font-medium tracking-[0.16em] uppercase text-[#D4AF37]">
              Common Questions
            </p>
            <h2
              id="faq-heading"
              className="font-display text-3xl sm:text-4xl font-bold text-[#F2F2F2]"
            >
              Frequently Asked Questions
            </h2>
          </div>

          <div className="space-y-3">
            {FAQ_ITEMS.map((item) => (
              <details
                key={item.question}
                className="group bg-[#17171C] border border-[#282834] rounded-2xl overflow-hidden open:border-[#D4AF37]/45 transition-colors"
              >
                <summary className="list-none cursor-pointer px-6 py-4 flex items-center justify-between gap-4 text-sm sm:text-base font-semibold text-[#F2F2F2] hover:bg-[#1C1C23] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D4AF37]">
                  <span>{item.question}</span>
                  <ChevronDown
                    className="w-4 h-4 text-[#D4AF37] shrink-0 transition-transform duration-200 group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <div className="px-6 pb-5 pt-1 text-sm text-[#A0A0AB] leading-relaxed border-t border-[#23232E]">
                  {item.answer}
                </div>
              </details>
            ))}
          </div>

          <div className="pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-[#252530]">
            <p className="text-sm text-[#C7C7D2]">
              Ready to gather your group for a free multiplayer Mafia game?
            </p>
            <ActionButton disabled={loading} onClick={onEnter}>
              {loading ? 'Restoring Session…' : 'Enter the City'}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </ActionButton>
          </div>
        </div>
      </section>

      {/* Public Landing Footer */}
      <footer className="border-t border-[#23232E] bg-[#0B0B0E]">
        <div className="max-w-6xl mx-auto px-6 sm:px-12 py-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-2">
            <MafiaEmblem compact />
            <p className="text-xs text-[#A0A0AB]">
              MafiaG · Free browser social deduction party game · mafiag.me
            </p>
          </div>
          <nav
            aria-label="Page sections"
            className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#A0A0AB]"
          >
            <a href="/play-mafia-online" className="hover:text-[#F1D98C] transition-colors">Play online</a>
            <a href="/mafia-game-with-friends" className="hover:text-[#F1D98C] transition-colors">With friends</a>
            <a href="/how-to-play-mafia" className="hover:text-[#F1D98C] transition-colors">Rules</a>
            <a href="/mafia-game-roles" className="hover:text-[#F1D98C] transition-colors">Role guide</a>
            <a href="/online-social-deduction-games" className="hover:text-[#F1D98C] transition-colors">Social deduction</a>
            <a href="#about" className="hover:text-[#F1D98C] transition-colors">
              About
            </a>
            <a href="#how-to-play" className="hover:text-[#F1D98C] transition-colors">
              How to Play
            </a>
            <a href="#roles" className="hover:text-[#F1D98C] transition-colors">
              Roles & Limits
            </a>
            <a href="#faq" className="hover:text-[#F1D98C] transition-colors">
              FAQ
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
};
