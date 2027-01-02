import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  Eye,
  Gavel,
  MessageSquare,
  Mic,
  Moon,
  Sun,
  Users,
} from 'lucide-react';
import type { TimerPreset } from '../../shared/types';
import { GUIDE_PHASES, type GuidePhaseStep } from '../guideData';
import nightTableImg from '../../assets/images/howto_night_table_1798890887473.jpg';

const PRESET_OPTIONS: { id: TimerPreset; label: string }[] = [
  { id: 'fast', label: 'Fast' },
  { id: 'normal', label: 'Normal' },
  { id: 'slow', label: 'Slow' },
];

function PhaseIcon({
  visualKey,
  className = 'w-5 h-5',
}: {
  visualKey: GuidePhaseStep['visualKey'];
  className?: string;
}) {
  switch (visualKey) {
    case 'lobby':
      return <Users className={className} />;
    case 'reveal':
      return <Eye className={className} />;
    case 'night':
      return <Moon className={className} />;
    case 'morning':
      return <Sun className={className} />;
    case 'discussion':
      return <MessageSquare className={className} />;
    case 'voting':
      return <Gavel className={className} />;
    case 'elimination':
      return <Gavel className={className} />;
    case 'gameover':
      return <Crown className={className} />;
  }
}

const PHASE_MOOD_GRADIENT: Record<GuidePhaseStep['visualKey'], string> = {
  lobby: 'from-[#1E1915]/85 via-[#0E0E11]/70 to-[#0E0E11]/95',
  reveal: 'from-[#2A1018]/85 via-[#0E0E11]/72 to-[#0E0E11]/95',
  night: 'from-[#0D1326]/85 via-[#0E0E11]/75 to-[#0E0E11]/95',
  morning: 'from-[#3A2714]/78 via-[#141114]/70 to-[#0E0E11]/95',
  discussion: 'from-[#241D14]/82 via-[#0E0E11]/70 to-[#0E0E11]/95',
  voting: 'from-[#330F18]/88 via-[#100D12]/74 to-[#0E0E11]/96',
  elimination: 'from-[#3C0B14]/90 via-[#0E0E11]/78 to-[#0E0E11]/96',
  gameover: 'from-[#2B2210]/85 via-[#0E0E11]/72 to-[#0E0E11]/96',
};

export const PhaseTimelineSection: React.FC = () => {
  const [activeIndex, setActiveIndex] = useState(2); // Start on Night for instant intrigue
  const [preset, setPreset] = useState<TimerPreset>('normal');

  const current = GUIDE_PHASES[activeIndex] ?? GUIDE_PHASES[0];
  const duration = current.durationSeconds(preset);

  const handlePrev = () => setActiveIndex((i) => (i === 0 ? GUIDE_PHASES.length - 1 : i - 1));
  const handleNext = () => setActiveIndex((i) => (i === GUIDE_PHASES.length - 1 ? 0 : i + 1));

  return (
    <section
      id="how-it-works"
      aria-labelledby="phases-heading"
      className="relative scroll-mt-16 py-20 sm:py-28 px-4 sm:px-6 lg:px-8 border-t border-white/[0.06] bg-[#0B0B0E]"
    >
      <div className="max-w-6xl mx-auto">
        <div className="htp-reveal flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-[#D4AF37]">
              Automated Game Loop
            </p>
            <h2
              id="phases-heading"
              className="mt-3 text-3xl sm:text-5xl font-display font-bold tracking-[0.04em] text-[#F2F2F2] leading-[1.08]"
            >
              Your Night. Your Decisions. Your Survival.
            </h2>
            <p className="mt-4 text-base sm:text-lg text-[#A8A8B3] leading-relaxed">
              Mafia G runs every phase automatically—no moderator needed. Walk through all eight
              stages and switch timer presets to see the real match pace.
            </p>
          </div>

          {/* Live Timer Preset Switcher */}
          <div className="shrink-0">
            <span className="block text-[10px] font-semibold uppercase tracking-[0.22em] text-[#A8A8B3] mb-2">
              Room Timer Preset
            </span>
            <div
              className="inline-flex rounded-lg border border-white/10 bg-[#14141A] p-1"
              role="radiogroup"
              aria-label="Room timer preset"
            >
              {PRESET_OPTIONS.map((opt) => {
                const selected = preset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setPreset(opt.id)}
                    className={`min-h-[40px] px-4 rounded-md text-xs font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer whitespace-nowrap ${
                      selected
                        ? 'bg-[#B3122B] text-[#F2F2F2]'
                        : 'text-[#A8A8B3] hover:text-[#F2F2F2]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Clickable 8-step timeline rail */}
        <div
          className="htp-reveal mt-10 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2"
          role="tablist"
          aria-label="MafiaG match phases"
        >
          {GUIDE_PHASES.map((step, index) => {
            const active = index === activeIndex;
            const passed = index < activeIndex;
            return (
              <button
                key={step.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls="phase-detail-panel"
                onClick={() => setActiveIndex(index)}
                className={`group relative flex flex-col items-start text-left px-3 py-3 min-h-[58px] border-t-2 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] ${
                  active
                    ? 'border-[#E0243F] bg-[#181317] text-[#F2F2F2]'
                    : passed
                    ? 'border-[#D4AF37]/50 bg-[#121217] text-[#C8C8D2] hover:bg-[#17171E]'
                    : 'border-white/10 bg-[#111115] text-[#9A9AA6] hover:border-white/25 hover:text-[#E2E2E8]'
                }`}
              >
                <span
                  className={`font-timer text-[11px] tabular-nums tracking-[0.14em] ${
                    active ? 'text-[#F1D98C]' : 'text-[#8C8C99]'
                  }`}
                >
                  {step.number}
                </span>
                <span className="mt-1 text-xs font-semibold leading-tight">{step.label}</span>
              </button>
            );
          })}
        </div>

        {/* Active Phase Visual Stage */}
        <div
          id="phase-detail-panel"
          key={current.id}
          role="tabpanel"
          className="htp-panel-swap relative mt-6 overflow-hidden rounded-xl border border-white/10 bg-[#14141A]"
        >
          <div className="relative min-h-[340px] sm:min-h-[360px] flex flex-col justify-between p-6 sm:p-10">
            <img
              src={nightTableImg}
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-center opacity-35"
            />
            <div
              className={`absolute inset-0 bg-gradient-to-br ${PHASE_MOOD_GRADIENT[current.visualKey]}`}
              aria-hidden="true"
            />

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
              <div className="inline-flex items-center gap-2.5 text-[#F1D98C]">
                <PhaseIcon visualKey={current.visualKey} className="w-5 h-5" />
                <span className="text-xs font-semibold uppercase tracking-[0.22em]">
                  Phase {current.number} — {current.label}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#D8D8E0]">
                <span className="inline-flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                  <span className="font-timer text-sm tabular-nums text-[#F2F2F2]">
                    {duration === null ? 'Host paced' : `${duration}s`}
                  </span>
                </span>
                <span className="text-white/20" aria-hidden="true">
                  |
                </span>
                <span className="inline-flex items-center gap-2">
                  <Mic className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                  <span>{current.voiceChannel}</span>
                </span>
              </div>
            </div>

            <div className="relative z-10 mt-10 max-w-2xl">
              <h3 className="text-2xl sm:text-4xl font-display font-bold text-[#F2F2F2] leading-[1.12] tracking-[0.03em]">
                {current.title}
              </h3>
              <p className="mt-4 text-base text-[#D4D4DC] leading-relaxed">{current.summary}</p>
              <p className="mt-4 text-sm text-[#F1D98C] leading-relaxed">
                <span className="uppercase tracking-[0.16em] text-[11px] font-semibold text-[#D4AF37] mr-2">
                  Your move:
                </span>
                {current.whatToDo}
              </p>
            </div>

            <div className="relative z-10 mt-10 pt-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
              <span className="font-timer text-xs tabular-nums uppercase tracking-[0.18em] text-[#A8A8B3]">
                Step {activeIndex + 1} / {GUIDE_PHASES.length}
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handlePrev}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-lg border border-white/15 bg-black/35 text-xs font-semibold uppercase tracking-[0.14em] text-[#F2F2F2] hover:border-white/35 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  Previous
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-lg bg-[#B3122B] text-xs font-semibold uppercase tracking-[0.14em] text-[#F2F2F2] hover:bg-[#C91632] transition-colors cursor-pointer"
                >
                  Next Phase
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
