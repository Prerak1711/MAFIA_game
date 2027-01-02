import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Eye, Gavel, Moon, RotateCcw, Search, ShieldAlert, Sparkles } from 'lucide-react';
import { PlayerAvatar } from '../../components/Avatars';
import {
  DEMO_SUSPECTS,
  PLAY_GAME_HREF,
  resolveDemoNight,
  resolveDemoVote,
  type DemoSuspectId,
} from '../guideData';
import roleDetectiveImg from '../../assets/images/role_detective_1797050349428.jpg';

type DemoStep = 1 | 2 | 3 | 4 | 5;

const STEP_LABELS = [
  'Role Card',
  'Night Check',
  'Morning Clues',
  'Cast Vote',
  'Verdict',
];

const ROLE_DISPLAY_NAME: Record<string, string> = {
  godfather: 'Godfather',
  mafia: 'Mafia',
  jester: 'Jester',
  doctor: 'Doctor',
};

export const InteractiveDemoSection: React.FC = () => {
  const [step, setStep] = useState<DemoStep>(1);
  const [cardFlipped, setCardFlipped] = useState(false);
  const [investigatedId, setInvestigatedId] = useState<DemoSuspectId | null>(null);
  const [voteChoice, setVoteChoice] = useState<DemoSuspectId | 'skip' | null>(null);

  const nightResult = investigatedId ? resolveDemoNight(investigatedId) : null;
  const voteOutcome = voteChoice ? resolveDemoVote(voteChoice) : null;

  const resetDemo = () => {
    setStep(1);
    setCardFlipped(false);
    setInvestigatedId(null);
    setVoteChoice(null);
  };

  return (
    <section
      id="demo"
      aria-labelledby="demo-heading"
      className="relative scroll-mt-16 py-20 sm:py-28 px-4 sm:px-6 lg:px-8 border-t border-white/[0.06]"
    >
      <div className="max-w-5xl mx-auto">
        <div className="htp-reveal flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-[#D4AF37]">
              Interactive Walkthrough · Demo Round
            </p>
            <h2
              id="demo-heading"
              className="mt-3 text-3xl sm:text-5xl font-display font-bold tracking-[0.04em] text-[#F2F2F2] leading-[1.08]"
            >
              Play One Secret Round
            </h2>
            <p className="mt-4 text-base text-[#A8A8B3] leading-relaxed">
              This offline DEMO teaches the real Detective, Godfather, and Jester rules in under a
              minute. It never joins a live room or affects real match stats.
            </p>
          </div>
          {step > 1 && (
            <button
              type="button"
              onClick={resetDemo}
              className="self-start sm:self-end inline-flex items-center gap-2 min-h-[44px] px-4 rounded-lg border border-white/15 text-xs font-semibold uppercase tracking-[0.16em] text-[#D8D8E0] hover:border-[#D4AF37]/50 hover:text-[#F1D98C] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Replay Demo
            </button>
          )}
        </div>

        {/* Demo Stage Container */}
        <div className="htp-reveal mt-10 rounded-xl border border-white/10 bg-[#14141A] overflow-hidden">
          {/* Progress Rail */}
          <div className="grid grid-cols-5 border-b border-white/[0.08] bg-[#101015]">
            {STEP_LABELS.map((label, idx) => {
              const stepNum = (idx + 1) as DemoStep;
              const active = step === stepNum;
              const done = step > stepNum;
              return (
                <div
                  key={label}
                  className={`relative px-2 py-3 text-center transition-colors ${
                    active
                      ? 'bg-[#1A1418] text-[#F2F2F2]'
                      : done
                      ? 'text-[#F1D98C]'
                      : 'text-[#8C8C99]'
                  }`}
                >
                  <div className="font-timer text-[11px] tabular-nums">0{stepNum}</div>
                  <div className="hidden sm:block mt-0.5 text-[11px] font-semibold tracking-[0.06em]">
                    {label}
                  </div>
                  {active && (
                    <div
                      className="absolute inset-x-0 bottom-0 h-[2px] bg-[#E0243F]"
                      aria-hidden="true"
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div className="p-6 sm:p-10 min-h-[400px] flex flex-col justify-center">
            {/* STEP 1: Flip Secret Role Card */}
            {step === 1 && (
              <div className="htp-panel-swap grid grid-cols-1 md:grid-cols-[240px_1fr] gap-8 items-center">
                <button
                  type="button"
                  onClick={() => setCardFlipped(true)}
                  aria-label={cardFlipped ? 'Secret role revealed: Detective' : 'Tap to reveal your secret demo role'}
                  className="perspective-1200 mx-auto w-[210px] h-[290px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] rounded-xl"
                >
                  <div
                    className={`relative w-full h-full preserve-3d transition-transform duration-700 ${
                      cardFlipped ? 'rotate-y-180' : ''
                    }`}
                  >
                    {/* Card Back */}
                    <div className="backface-hidden absolute inset-0 rounded-xl border border-[#D4AF37]/45 bg-gradient-to-br from-[#1C1618] via-[#121218] to-[#1C0F14] flex flex-col items-center justify-center p-6 text-center shadow-2xl">
                      <div className="w-16 h-16 rounded-full border border-[#D4AF37]/40 flex items-center justify-center text-[#F1D98C]">
                        <Eye className="w-7 h-7" aria-hidden="true" />
                      </div>
                      <p className="mt-5 font-display text-sm font-bold uppercase tracking-[0.2em] text-[#F1D98C]">
                        Classified
                      </p>
                      <p className="mt-2 text-xs text-[#A8A8B3]">
                        Tap card to reveal your demo identity
                      </p>
                    </div>
                    {/* Card Front */}
                    <div className="backface-hidden rotate-y-180 absolute inset-0 rounded-xl overflow-hidden border border-[#60A5FA]/60 bg-[#10131C] shadow-2xl">
                      <img
                        src={roleDetectiveImg}
                        alt="Detective demo role card"
                        className="w-full h-full object-cover object-top"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0B0E16] via-[#0B0E16]/85 to-transparent p-4 text-left">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#7CC4FA]">
                          Town Council
                        </p>
                        <p className="font-display text-xl font-bold text-[#F2F2F2]">
                          Detective
                        </p>
                      </div>
                    </div>
                  </div>
                </button>

                <div className="text-left">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
                    Step 1 of 5 · Demo Setup
                  </p>
                  <h3 className="mt-2 text-2xl sm:text-3xl font-display font-bold text-[#F2F2F2]">
                    {cardFlipped ? 'You Are the Detective' : 'Discover Your Hidden Identity'}
                  </h3>
                  <p className="mt-3 text-base text-[#C8C8D2] leading-relaxed max-w-xl">
                    {cardFlipped
                      ? 'Tonight, you can privately investigate one living player. You will receive Mafia or Not Mafia—but watch out: the Godfather always reads as Not Mafia.'
                      : 'In a real Mafia G match, every player secretly flips their card before Night begins. Tap the card to see who you will play in this practice round.'}
                  </p>
                  <div className="mt-6 flex flex-wrap gap-3">
                    {!cardFlipped ? (
                      <button
                        type="button"
                        onClick={() => setCardFlipped(true)}
                        className="min-h-[46px] px-6 rounded-lg bg-[#B3122B] text-xs font-semibold uppercase tracking-[0.16em] text-[#F2F2F2] hover:bg-[#C91632] transition-colors cursor-pointer"
                      >
                        Reveal My Card
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setStep(2)}
                        className="inline-flex items-center gap-2 min-h-[46px] px-6 rounded-lg bg-[#B3122B] text-xs font-semibold uppercase tracking-[0.16em] text-[#F2F2F2] hover:bg-[#C91632] transition-colors cursor-pointer"
                      >
                        Enter Night Phase
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: Night Investigation */}
            {step === 2 && (
              <div className="htp-panel-swap">
                <div className="flex items-center gap-2 text-[#7CC4FA] text-[11px] font-semibold uppercase tracking-[0.22em]">
                  <Moon className="w-4 h-4" aria-hidden="true" />
                  <span>Step 2 of 5 · Night Phase</span>
                </div>
                <h3 className="mt-2 text-2xl sm:text-3xl font-display font-bold text-[#F2F2F2]">
                  Investigate One Suspect
                </h3>
                <p className="mt-2 text-sm sm:text-base text-[#A8A8B3]">
                  Select one player below to inspect their private record before Dawn arrives.
                </p>

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {DEMO_SUSPECTS.map((suspect) => {
                    const selected = investigatedId === suspect.id;
                    return (
                      <button
                        key={suspect.id}
                        type="button"
                        onClick={() => setInvestigatedId(suspect.id)}
                        className={`flex flex-col items-center p-5 rounded-xl border text-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] ${
                          selected
                            ? 'border-[#60A5FA] bg-[#131926]'
                            : 'border-white/10 bg-[#181820] hover:border-white/30'
                        }`}
                      >
                        <PlayerAvatar
                          avatarId={suspect.avatarId}
                          username={suspect.name}
                          size="lg"
                        />
                        <p className="mt-3 font-display text-base font-bold text-[#F2F2F2]">
                          {suspect.name}
                        </p>
                        <p className="text-[11px] uppercase tracking-[0.16em] text-[#9A9AA6]">
                          {suspect.seatLabel}
                        </p>
                        <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#7CC4FA]">
                          <Search className="w-3.5 h-3.5" aria-hidden="true" />
                          {selected ? 'Inspected' : 'Investigate'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {nightResult && (
                  <div className="htp-panel-swap mt-6 p-5 rounded-lg border border-white/10 bg-[#0F121A] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#A8A8B3]">
                        Private Detective Report
                      </p>
                      <p className="mt-1 text-lg font-display font-bold">
                        <span className="text-[#F2F2F2]">{nightResult.suspect.name}: </span>
                        <span
                          style={{
                            color: nightResult.label === 'Mafia' ? '#F26B7A' : '#7CC4FA',
                          }}
                        >
                          {nightResult.label.toUpperCase()}
                        </span>
                      </p>
                      <p className="mt-1.5 text-sm text-[#C8C8D2] max-w-2xl">
                        {nightResult.explanation}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="shrink-0 inline-flex items-center gap-2 min-h-[46px] px-6 rounded-lg bg-[#B3122B] text-xs font-semibold uppercase tracking-[0.16em] text-[#F2F2F2] hover:bg-[#C91632] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Continue to Dawn
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* STEP 3: Morning & Discussion Clues */}
            {step === 3 && (
              <div className="htp-panel-swap">
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#F1D98C]">
                  Step 3 of 5 · Dawn &amp; Discussion
                </p>
                <h3 className="mt-2 text-2xl sm:text-3xl font-display font-bold text-[#F2F2F2]">
                  No Casualties Overnight — Read Their Alibis
                </h3>
                <p className="mt-2 text-sm sm:text-base text-[#A8A8B3]">
                  Nobody fell last night (a Doctor save is never announced publicly). Combine your
                  private report with what each suspect says in Town Square.
                </p>

                <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                  {DEMO_SUSPECTS.map((suspect) => {
                    const checked = investigatedId === suspect.id;
                    return (
                      <div
                        key={suspect.id}
                        className={`p-5 rounded-xl border ${
                          checked ? 'border-[#60A5FA]/50 bg-[#141A26]' : 'border-white/10 bg-[#181820]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <PlayerAvatar
                              avatarId={suspect.avatarId}
                              username={suspect.name}
                              size="sm"
                            />
                            <div>
                              <p className="font-display text-sm font-bold text-[#F2F2F2]">
                                {suspect.name}
                              </p>
                              <p className="text-[11px] uppercase tracking-[0.14em] text-[#9A9AA6]">
                                {suspect.seatLabel}
                              </p>
                            </div>
                          </div>
                          {checked && nightResult && (
                            <span
                              className="text-[11px] font-semibold uppercase tracking-[0.14em]"
                              style={{
                                color: nightResult.label === 'Mafia' ? '#F26B7A' : '#7CC4FA',
                              }}
                            >
                              Check: {nightResult.label}
                            </span>
                          )}
                        </div>
                        <p className="mt-3 text-sm text-[#E2E2E8] italic leading-relaxed">
                          {suspect.alibi}
                        </p>
                        <p className="mt-2 text-xs text-[#A8A8B3]">
                          <strong className="text-[#D8D8E0]">Behavior:</strong> {suspect.voteTendency}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-6 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    className="inline-flex items-center gap-2 min-h-[46px] px-6 rounded-lg bg-[#B3122B] text-xs font-semibold uppercase tracking-[0.16em] text-[#F2F2F2] hover:bg-[#C91632] transition-colors cursor-pointer"
                  >
                    Proceed to Voting
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 4: Cast Vote */}
            {step === 4 && (
              <div className="htp-panel-swap">
                <div className="flex items-center gap-2 text-[#F26B7A] text-[11px] font-semibold uppercase tracking-[0.22em]">
                  <Gavel className="w-4 h-4" aria-hidden="true" />
                  <span>Step 4 of 5 · Voting</span>
                </div>
                <h3 className="mt-2 text-2xl sm:text-3xl font-display font-bold text-[#F2F2F2]">
                  Who Does the Town Eliminate?
                </h3>
                <p className="mt-2 text-sm sm:text-base text-[#A8A8B3]">
                  Elimination requires a strict plurality. Pick one suspect to accuse—or Skip to
                  hold your vote.
                </p>

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {DEMO_SUSPECTS.map((suspect) => (
                    <button
                      key={suspect.id}
                      type="button"
                      onClick={() => {
                        setVoteChoice(suspect.id);
                        setStep(5);
                      }}
                      className="flex flex-col items-center p-5 rounded-xl border border-white/10 bg-[#181820] hover:border-[#E0243F] hover:bg-[#1E1418] text-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
                    >
                      <PlayerAvatar
                        avatarId={suspect.avatarId}
                        username={suspect.name}
                        size="lg"
                      />
                      <p className="mt-3 font-display text-base font-bold text-[#F2F2F2]">
                        {suspect.name}
                      </p>
                      <p className="text-[11px] uppercase tracking-[0.16em] text-[#9A9AA6]">
                        {investigatedId === suspect.id && nightResult
                          ? `Checked: ${nightResult.label}`
                          : suspect.seatLabel}
                      </p>
                      <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#F26B7A]">
                        Vote Out
                      </span>
                    </button>
                  ))}
                </div>

                <div className="mt-5 flex justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      setVoteChoice('skip');
                      setStep(5);
                    }}
                    className="min-h-[44px] px-6 rounded-lg border border-white/15 text-xs font-semibold uppercase tracking-[0.16em] text-[#D8D8E0] hover:border-white/35 transition-colors cursor-pointer"
                  >
                    Skip Vote (No Elimination)
                  </button>
                </div>
              </div>
            )}

            {/* STEP 5: Verdict & Explanation */}
            {step === 5 && voteOutcome && (
              <div className="htp-panel-swap">
                <div className="flex items-start gap-3">
                  {voteOutcome.mafiaCaught ? (
                    <CheckCircle2 className="w-7 h-7 text-[#6EE792] shrink-0 mt-0.5" aria-hidden="true" />
                  ) : voteOutcome.jesterWon ? (
                    <Sparkles className="w-7 h-7 text-[#C084FC] shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="w-7 h-7 text-[#F1D98C] shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
                      Step 5 of 5 · Demo Verdict — {voteOutcome.subline}
                    </p>
                    <h3 className="mt-1.5 text-2xl sm:text-4xl font-display font-bold text-[#F2F2F2]">
                      {voteOutcome.headline}
                    </h3>
                    <p className="mt-3 text-base text-[#D4D4DC] leading-relaxed max-w-2xl">
                      {voteOutcome.detail}
                    </p>
                  </div>
                </div>

                {/* Full Demo Identity Reveal */}
                <div className="mt-8 pt-6 border-t border-white/[0.08]">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#A8A8B3]">
                    Demo Cast Revealed
                  </p>
                  <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {DEMO_SUSPECTS.map((suspect) => {
                      const picked = voteChoice === suspect.id;
                      const roleColor =
                        suspect.secretRole === 'godfather' || suspect.secretRole === 'mafia'
                          ? '#F26B7A'
                          : suspect.secretRole === 'jester'
                          ? '#C084FC'
                          : '#6EE792';
                      return (
                        <div
                          key={suspect.id}
                          className={`p-3.5 rounded-lg border ${
                            picked ? 'border-[#D4AF37]/60 bg-[#1B1814]' : 'border-white/10 bg-[#101015]'
                          }`}
                        >
                          <p className="font-display text-sm font-bold text-[#F2F2F2]">
                            {suspect.name}
                          </p>
                          <p
                            className="mt-1 text-xs font-semibold uppercase tracking-[0.12em]"
                            style={{ color: roleColor }}
                          >
                            {ROLE_DISPLAY_NAME[suspect.secretRole]}
                          </p>
                          <p className="mt-1 text-[11px] text-[#9A9AA6]">
                            Checks as: {suspect.investigationVerdict === 'mafia' ? 'Mafia' : 'Not Mafia'}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <a
                    href={PLAY_GAME_HREF}
                    rel="nofollow"
                    className="inline-flex items-center gap-2 min-h-[48px] px-7 rounded-lg bg-[#B3122B] text-xs font-semibold uppercase tracking-[0.18em] text-[#F2F2F2] hover:bg-[#C91632] transition-colors"
                  >
                    Enter the Real Game
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    onClick={resetDemo}
                    className="inline-flex items-center gap-2 min-h-[48px] px-6 rounded-lg border border-white/15 text-xs font-semibold uppercase tracking-[0.16em] text-[#E2E2E8] hover:border-white/35 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    Try a Different Suspect
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
