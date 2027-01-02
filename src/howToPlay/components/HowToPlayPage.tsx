import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Check,
  ChevronDown,
  Copy,
  History,
  Menu,
  Mic,
  Share2,
  Shield,
  Sparkles,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { RoleDiscoverySection } from './RoleDiscoverySection';
import { PhaseTimelineSection } from './PhaseTimelineSection';
import { InteractiveDemoSection } from './InteractiveDemoSection';
import {
  GUIDE_FAQS,
  HOME_HREF,
  PLAY_GAME_HREF,
  SHARE_GAME_URL,
  STRATEGY_BY_TEAM,
} from '../guideData';
import heroKeyArtImg from '../../assets/images/mafia_key_art_1797050346173.jpg';
import nightTableImg from '../../assets/images/howto_night_table_1798890887473.jpg';
import socialParlorImg from '../../assets/images/howto_social_parlor_1798890888978.jpg';

const AMBIENT_PARTICLES = [
  { left: '8%', size: 3, drift: '22px', dur: '12s', delay: '0s', color: 'rgba(212,175,55,0.45)' },
  { left: '22%', size: 2, drift: '-18px', dur: '15s', delay: '2.5s', color: 'rgba(224,36,63,0.42)' },
  { left: '38%', size: 2, drift: '14px', dur: '11s', delay: '4.2s', color: 'rgba(241,217,140,0.35)' },
  { left: '54%', size: 3, drift: '-26px', dur: '14s', delay: '1.3s', color: 'rgba(212,175,55,0.38)' },
  { left: '71%', size: 2, drift: '20px', dur: '13s', delay: '5.5s', color: 'rgba(224,36,63,0.38)' },
  { left: '84%', size: 3, drift: '-16px', dur: '16s', delay: '3.1s', color: 'rgba(241,217,140,0.32)' },
  { left: '93%', size: 2, drift: '-22px', dur: '12.5s', delay: '6.2s', color: 'rgba(212,175,55,0.35)' },
];

const STRATEGY_TABS: { id: 'town' | 'mafia' | 'jester'; label: string; color: string }[] = [
  { id: 'town', label: 'Town Council', color: '#7CC4FA' },
  { id: 'mafia', label: 'Mafia Syndicate', color: '#F26B7A' },
  { id: 'jester', label: 'Jester (Optional)', color: '#C084FC' },
];

export const HowToPlayPage: React.FC = () => {
  const [strategyTeam, setStrategyTeam] = useState<'town' | 'mafia' | 'jester'>('town');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [shareState, setShareState] = useState<'idle' | 'copied' | 'shared'>('idle');

  // Scroll-reveal observer with immediate reduced-motion fallback
  useEffect(() => {
    const els = Array.from(document.querySelectorAll('.htp-reveal'));
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('is-visible'));
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      els.forEach((el) => el.classList.add('is-visible'));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const handleInviteShare = async () => {
    const shareText = 'Join me for a free browser match of Mafia G (5–15 players, secret roles & voice chat).';
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Mafia G — Play Mafia Online Free',
          text: shareText,
          url: SHARE_GAME_URL,
        });
        setShareState('shared');
        window.setTimeout(() => setShareState('idle'), 3000);
        return;
      } catch {
        // User cancelled or Web Share blocked in iframe; fall through to clipboard
      }
    }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(SHARE_GAME_URL);
        setShareState('copied');
        window.setTimeout(() => setShareState('idle'), 3000);
      }
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const activeStrategy = STRATEGY_BY_TEAM[strategyTeam];

  return (
    <div className="min-h-screen bg-[#0E0E11] text-[#F2F2F2] selection:bg-[#B3122B] selection:text-[#F2F2F2]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2.5 focus:rounded-lg focus:bg-[#D4AF37] focus:text-[#0E0E11] focus:font-semibold"
      >
        Skip to content
      </a>

      {/* 3-Zone Sticky Header (64px) */}
      <header className="sticky top-0 z-50 h-16 border-b border-white/[0.08] bg-[#0E0E11]/88 backdrop-blur-md">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <a
            href={HOME_HREF}
            className="inline-flex items-center gap-2.5 font-display text-base sm:text-lg font-bold tracking-[0.2em] text-[#F1D98C] whitespace-nowrap shrink-0"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <path
                d="M12 2L4 5.5V11.5C4 16.5 7.4 20.9 12 22C16.6 20.9 20 16.5 20 11.5V5.5L12 2Z"
                stroke="#D4AF37"
                strokeWidth="1.6"
                fill="rgba(179,18,43,0.22)"
              />
              <path
                d="M12 7L14.2 12L12 17L9.8 12L12 7Z"
                fill="#E0243F"
              />
            </svg>
            MAFIA G
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-xs font-semibold uppercase tracking-[0.16em] text-[#C8C8D2]"
          >
            <a href="#roles" className="hover:text-[#F1D98C] transition-colors whitespace-nowrap">
              Roles
            </a>
            <a href="#how-it-works" className="hover:text-[#F1D98C] transition-colors whitespace-nowrap">
              How It Works
            </a>
            <a href="#demo" className="hover:text-[#F1D98C] transition-colors whitespace-nowrap">
              Demo
            </a>
            <a href="#strategy" className="hover:text-[#F1D98C] transition-colors whitespace-nowrap">
              Strategy
            </a>
            <a href="#faq" className="hover:text-[#F1D98C] transition-colors whitespace-nowrap">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={PLAY_GAME_HREF}
              rel="nofollow"
              className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-lg bg-[#B3122B] text-xs font-semibold uppercase tracking-[0.15em] text-[#F2F2F2] hover:bg-[#C91632] transition-colors whitespace-nowrap"
            >
              Enter the Game
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-white/15 text-[#F2F2F2] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden border-b border-white/10 bg-[#0E0E11] px-4 py-4 flex flex-col gap-1"
          >
            {[
              ['#roles', 'Roles'],
              ['#how-it-works', 'How It Works'],
              ['#demo', 'Demo Round'],
              ['#strategy', 'Strategy'],
              ['#faq', 'FAQ'],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] flex items-center text-sm font-semibold uppercase tracking-[0.14em] text-[#D8D8E0] hover:text-[#F1D98C]"
              >
                {label}
              </a>
            ))}
            <a
              href={PLAY_GAME_HREF}
              rel="nofollow"
              className="mt-2 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#B3122B] text-xs font-semibold uppercase tracking-[0.16em] text-[#F2F2F2]"
            >
              Enter the Game
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </a>
          </nav>
        )}
      </header>

      <main id="main-content">
        {/* 1. CINEMATIC HERO */}
        <section
          aria-label="How to Play Mafia G Hero"
          className="relative min-h-[calc(100svh-4rem)] max-h-[860px] flex items-center overflow-hidden bg-[#0E0E11]"
        >
          <img
            src={heroKeyArtImg}
            alt="Rain-slicked noir city alleyway lit by a warm amber streetlamp under a crescent moon"
            fetchPriority="high"
            decoding="async"
            referrerPolicy="no-referrer"
            className="htp-hero-bg absolute inset-0 w-full h-full object-cover object-center"
          />
          <div className="htp-hero-scrim absolute inset-0" aria-hidden="true" />

          {/* Subtle ambient floating embers */}
          <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
            {AMBIENT_PARTICLES.map((p, i) => (
              <span
                key={i}
                className="htp-particle"
                style={
                  {
                    left: p.left,
                    width: `${p.size}px`,
                    height: `${p.size}px`,
                    backgroundColor: p.color,
                    '--drift-x': p.drift,
                    '--dur': p.dur,
                    '--delay': p.delay,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>

          <div className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-28">
            <div className="max-w-3xl">
              <p className="htp-headline-enter text-[11px] font-semibold uppercase tracking-[0.28em] text-[#F1D98C]">
                Mafia G · Player&apos;s Field Guide
              </p>

              <h1 className="htp-headline-enter-delay-1 mt-4 font-display font-bold text-4xl sm:text-5xl lg:text-[3.85rem] leading-[1.05] tracking-[0.04em] text-[#F2F2F2]">
                <span className="block sm:whitespace-nowrap">TRUST NO ONE.</span>
                <span className="block text-[#E0243F] sm:whitespace-nowrap">SUSPECT EVERYONE.</span>
              </h1>

              <p className="htp-headline-enter-delay-2 mt-6 text-base sm:text-lg text-[#D4D4DC] leading-relaxed max-w-xl">
                One city. Hidden identities. Impossible decisions. Your friends might be your
                greatest enemies.
              </p>

              <div className="htp-headline-enter-delay-3 mt-9 flex flex-col sm:flex-row sm:items-center gap-4">
                <a
                  href={PLAY_GAME_HREF}
                  rel="nofollow"
                  className="inline-flex items-center justify-center gap-2.5 min-h-[52px] px-8 rounded-lg bg-[#B3122B] text-xs sm:text-sm font-semibold uppercase tracking-[0.18em] text-[#F2F2F2] hover:bg-[#C91632] shadow-[0_14px_38px_-14px_rgba(224,36,63,0.75)] transition-all whitespace-nowrap"
                >
                  Enter the Game
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
                <a
                  href="#how-it-works"
                  className="inline-flex items-center justify-center gap-2 min-h-[52px] px-7 rounded-lg border border-white/25 bg-black/35 text-xs sm:text-sm font-semibold uppercase tracking-[0.16em] text-[#F2F2F2] hover:border-[#D4AF37]/70 hover:text-[#F1D98C] transition-colors whitespace-nowrap"
                >
                  Discover How to Play
                </a>
              </div>

              <div className="htp-headline-enter-delay-3 mt-10 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs uppercase tracking-[0.18em] text-[#A8A8B3]">
                <span>5–15 Players</span>
                <span className="text-white/20" aria-hidden="true">
                  |
                </span>
                <span>Free in Browser</span>
                <span className="text-white/20" aria-hidden="true">
                  |
                </span>
                <span>No Moderator Needed</span>
              </div>
            </div>
          </div>
        </section>

        {/* 2. STORYTELLING INTERLUDE */}
        <section
          aria-labelledby="story-heading"
          className="relative py-20 sm:py-28 px-4 sm:px-6 lg:px-8"
        >
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-10 lg:gap-14 items-center">
            <div className="htp-reveal">
              <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-[#D4AF37]">
                The Premise
              </p>
              <h2
                id="story-heading"
                className="mt-3 text-3xl sm:text-5xl font-display font-bold tracking-[0.04em] text-[#F2F2F2] leading-[1.08]"
              >
                When the Night Falls, the Truth Disappears.
              </h2>
              <p className="mt-5 text-base sm:text-lg text-[#C8C8D2] leading-relaxed">
                Every round flips between two worlds. Under cover of dark, a hidden Mafia syndicate
                whispers and chooses a target. When dawn breaks, the whole table debates, lies,
                accuses, and votes—trying to unmask the killers before they take over the city.
              </p>
              <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 border-t border-white/[0.08]">
                <div>
                  <p className="font-display text-sm font-bold uppercase tracking-[0.14em] text-[#7CC4FA]">
                    Town Victory
                  </p>
                  <p className="mt-1.5 text-sm text-[#A8A8B3] leading-relaxed">
                    Eliminate every Mafia member—including the Godfather.
                  </p>
                </div>
                <div>
                  <p className="font-display text-sm font-bold uppercase tracking-[0.14em] text-[#F26B7A]">
                    Mafia Victory
                  </p>
                  <p className="mt-1.5 text-sm text-[#A8A8B3] leading-relaxed">
                    Equal or outnumber the living Town players (neutral Jester does not count).
                  </p>
                </div>
              </div>
            </div>

            <div className="htp-reveal relative overflow-hidden rounded-xl border border-white/10 bg-[#14141A] aspect-[4/3]">
              <img
                src={nightTableImg}
                alt="Dark walnut table with five face-down Mafia role cards under an amber brass lamp"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center"
              />
              <div className="htp-vignette absolute inset-0" aria-hidden="true" />
            </div>
          </div>
        </section>

        {/* 3. INTERACTIVE ROLE DISCOVERY */}
        <RoleDiscoverySection />

        {/* 4. INTERACTIVE 8-PHASE WALKTHROUGH */}
        <PhaseTimelineSection />

        {/* 5. INTERACTIVE SAMPLE ROUND (DEMO) */}
        <InteractiveDemoSection />

        {/* 6. SOCIAL GAMEPLAY */}
        <section
          aria-labelledby="social-heading"
          className="relative py-20 sm:py-28 px-4 sm:px-6 lg:px-8 border-t border-white/[0.06] bg-[#0B0B0E]"
        >
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-[0.95fr_1.05fr] gap-10 lg:gap-14 items-center">
            <div className="htp-reveal order-2 lg:order-1 relative overflow-hidden rounded-xl border border-white/10 bg-[#14141A] aspect-[4/3]">
              <img
                src={socialParlorImg}
                alt="Friends seated in a dimly lit noir parlor debating over a game of Mafia"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center"
              />
              <div className="htp-vignette absolute inset-0" aria-hidden="true" />
            </div>

            <div className="htp-reveal order-1 lg:order-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-[#D4AF37]">
                Private Rooms &amp; Voice
              </p>
              <h2
                id="social-heading"
                className="mt-3 text-3xl sm:text-5xl font-display font-bold tracking-[0.04em] text-[#F2F2F2] leading-[1.08]"
              >
                The Best Friends Make the Worst Enemies.
              </h2>
              <p className="mt-5 text-base sm:text-lg text-[#C8C8D2] leading-relaxed">
                Host a private game with a 6-character code or direct invite link. Online rooms
                require Google sign-in, hold 5–15 players, and let you add bots whenever seats are
                open—or practice solo as a guest first.
              </p>

              <ul className="mt-6 space-y-3 text-sm text-[#D4D4DC]">
                <li className="flex items-start gap-3">
                  <Users className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong className="text-[#F2F2F2]">Private or Public rooms:</strong> Keep your
                    lobby invite-only, or open it in Browse Rooms.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <Mic className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong className="text-[#F2F2F2]">Phase-aware voice chat:</strong> Separate
                    channels for Lobby, Night Mafia Whisper, living Town, and Dead Shadow Lounge.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <Shield className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong className="text-[#F2F2F2]">Server-enforced secrecy:</strong> Roles,
                    investigations, and phase rules are validated strictly on the backend.
                  </span>
                </li>
              </ul>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={handleInviteShare}
                  className="inline-flex items-center gap-2 min-h-[48px] px-6 rounded-lg bg-[#D4AF37] text-xs font-semibold uppercase tracking-[0.16em] text-[#0E0E11] hover:bg-[#E5C454] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {shareState === 'copied' ? (
                    <>
                      <Check className="w-4 h-4" aria-hidden="true" />
                      Invite Link Copied
                    </>
                  ) : shareState === 'shared' ? (
                    <>
                      <Check className="w-4 h-4" aria-hidden="true" />
                      Shared
                    </>
                  ) : (
                    <>
                      {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
                        <Share2 className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Copy className="w-4 h-4" aria-hidden="true" />
                      )}
                      Invite Your Friends
                    </>
                  )}
                </button>
                <a
                  href="/mafia-game-with-friends"
                  className="inline-flex items-center gap-2 min-h-[48px] text-xs font-semibold uppercase tracking-[0.16em] text-[#F1D98C] hover:text-[#F2F2F2] transition-colors whitespace-nowrap"
                >
                  Hosting Guide
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* 7. BEGINNER STRATEGY */}
        <section
          id="strategy"
          aria-labelledby="strategy-heading"
          className="relative scroll-mt-16 py-20 sm:py-28 px-4 sm:px-6 lg:px-8 border-t border-white/[0.06]"
        >
          <div className="max-w-6xl mx-auto">
            <div className="htp-reveal flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="max-w-xl">
                <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-[#D4AF37]">
                  Tactical Briefing
                </p>
                <h2
                  id="strategy-heading"
                  className="mt-3 text-3xl sm:text-5xl font-display font-bold tracking-[0.04em] text-[#F2F2F2] leading-[1.08]"
                >
                  Play Smart. Think Twice.
                </h2>
              </div>

              <div
                className="flex flex-wrap gap-2"
                role="tablist"
                aria-label="Strategy guides by team"
              >
                {STRATEGY_TABS.map((tab) => {
                  const active = strategyTeam === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setStrategyTeam(tab.id)}
                      style={
                        active
                          ? { borderColor: tab.color, color: tab.color }
                          : undefined
                      }
                      className={`min-h-[44px] px-4 rounded-lg border text-xs font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#17171E]'
                          : 'border-white/10 bg-[#121216] text-[#A8A8B3] hover:text-[#F2F2F2] hover:border-white/25'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              key={strategyTeam}
              role="tabpanel"
              className="htp-panel-swap mt-10 border-t border-white/[0.08] pt-8"
            >
              <p className="text-base text-[#D4D4DC] max-w-2xl">{activeStrategy.tagline}</p>
              <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-8">
                {activeStrategy.tips.map((tip, idx) => (
                  <div key={tip.title} className="pb-6 border-b border-white/[0.07]">
                    <span className="font-timer text-xs tabular-nums text-[#D4AF37]">
                      0{idx + 1}
                    </span>
                    <h3 className="mt-2 font-display text-lg font-bold text-[#F2F2F2] tracking-[0.02em]">
                      {tip.title}
                    </h3>
                    <p className="mt-2 text-sm text-[#A8A8B3] leading-relaxed">{tip.body}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 8. REAL PROGRESSION & REPLAY VALUE */}
        <section
          aria-labelledby="progression-heading"
          className="relative py-20 sm:py-24 px-4 sm:px-6 lg:px-8 border-t border-white/[0.06] bg-[#0B0B0E]"
        >
          <div className="max-w-6xl mx-auto">
            <div className="htp-reveal max-w-2xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-[#D4AF37]">
                Track Your Record
              </p>
              <h2
                id="progression-heading"
                className="mt-3 text-3xl sm:text-4xl font-display font-bold tracking-[0.04em] text-[#F2F2F2] leading-[1.1]"
              >
                Every Match Leaves a Record.
              </h2>
              <p className="mt-4 text-base text-[#A8A8B3] leading-relaxed">
                Signed-in online matches automatically record your real career performance—no
                gimmicks, just measurable deduction across every role.
              </p>
            </div>

            <div className="htp-reveal mt-10 grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="p-6 rounded-xl border border-white/10 bg-[#14141A]">
                <BarChart3 className="w-5 h-5 text-[#D4AF37]" aria-hidden="true" />
                <h3 className="mt-4 font-display text-lg font-bold text-[#F2F2F2]">
                  Role-Specific Stats
                </h3>
                <p className="mt-2 text-sm text-[#A8A8B3] leading-relaxed">
                  Tracks games played, wins, losses, win rate, wins as Mafia, Town, and Jester,
                  eliminations, and correct daytime votes.
                </p>
              </div>
              <div className="p-6 rounded-xl border border-white/10 bg-[#14141A]">
                <History className="w-5 h-5 text-[#D4AF37]" aria-hidden="true" />
                <h3 className="mt-4 font-display text-lg font-bold text-[#F2F2F2]">
                  Full Match History
                </h3>
                <p className="mt-2 text-sm text-[#A8A8B3] leading-relaxed">
                  Revisit past rooms to review the role you drew, winning faction, player count, and
                  how every game unfolded.
                </p>
              </div>
              <div className="p-6 rounded-xl border border-white/10 bg-[#14141A]">
                <Trophy className="w-5 h-5 text-[#D4AF37]" aria-hidden="true" />
                <h3 className="mt-4 font-display text-lg font-bold text-[#F2F2F2]">
                  Global Leaderboard
                </h3>
                <p className="mt-2 text-sm text-[#A8A8B3] leading-relaxed">
                  Climb the standings by reading alibis faster, pulling off clean Godfather bluffs,
                  and landing accurate votes against friends and rivals.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 9. ACCORDION FAQ */}
        <section
          id="faq"
          aria-labelledby="faq-heading"
          className="relative scroll-mt-16 py-20 sm:py-28 px-4 sm:px-6 lg:px-8 border-t border-white/[0.06]"
        >
          <div className="max-w-3xl mx-auto">
            <div className="htp-reveal">
              <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-[#D4AF37]">
                Quick Answers
              </p>
              <h2
                id="faq-heading"
                className="mt-3 text-3xl sm:text-5xl font-display font-bold tracking-[0.04em] text-[#F2F2F2] leading-[1.08]"
              >
                Frequently Asked Questions
              </h2>
            </div>

            <div className="htp-reveal mt-10 divide-y divide-white/[0.09] border-y border-white/[0.09]">
              {GUIDE_FAQS.map((item, idx) => {
                const open = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(open ? null : idx)}
                      aria-expanded={open}
                      className="w-full py-5 flex items-center justify-between gap-6 text-left min-h-[56px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] focus-visible:ring-inset"
                    >
                      <span className="text-base sm:text-lg font-semibold text-[#F2F2F2] leading-snug">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`w-5 h-5 shrink-0 text-[#D4AF37] transition-transform duration-300 ${
                          open ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    <div className="htp-accordion-body" data-open={open}>
                      <div className="htp-accordion-inner">
                        <p className="pb-5 text-sm sm:text-base text-[#B8B8C4] leading-relaxed">
                          {item.a}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 10. FINAL CONVERSION CTA */}
        <section
          aria-labelledby="final-cta-heading"
          className="relative py-24 sm:py-32 px-4 sm:px-6 lg:px-8 border-t border-white/[0.06] overflow-hidden bg-[#0E0E11]"
        >
          <img
            src={heroKeyArtImg}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-22"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-[#0E0E11] via-[#0E0E11]/78 to-[#0E0E11]"
            aria-hidden="true"
          />

          <div className="htp-reveal relative z-10 max-w-3xl mx-auto text-center">
            <Sparkles className="w-6 h-6 text-[#D4AF37] mx-auto" aria-hidden="true" />
            <h2
              id="final-cta-heading"
              className="mt-5 font-display text-4xl sm:text-6xl font-bold tracking-[0.06em] text-[#F2F2F2] leading-[1.06]"
            >
              The City Is Waiting.
            </h2>
            <p className="mt-4 text-base sm:text-lg text-[#C8C8D2] max-w-xl mx-auto leading-relaxed">
              Gather 5–15 friends, claim your secret card, and see who survives the first night.
            </p>
            <div className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-4">
              <a
                href={PLAY_GAME_HREF}
                rel="nofollow"
                className="inline-flex items-center justify-center gap-2.5 min-h-[54px] px-9 rounded-lg bg-[#B3122B] text-xs sm:text-sm font-semibold uppercase tracking-[0.18em] text-[#F2F2F2] hover:bg-[#C91632] shadow-[0_14px_40px_-14px_rgba(224,36,63,0.75)] transition-colors whitespace-nowrap"
              >
                Play Mafia G Now
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </a>
              <a
                href="/play-mafia-online"
                className="inline-flex items-center justify-center min-h-[54px] px-7 rounded-lg border border-white/25 bg-black/35 text-xs sm:text-sm font-semibold uppercase tracking-[0.16em] text-[#F2F2F2] hover:border-[#D4AF37]/70 hover:text-[#F1D98C] transition-colors whitespace-nowrap"
              >
                Browser Setup Guide
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer with Existing Internal Guide Links */}
      <footer className="border-t border-white/[0.08] bg-[#0B0B0E] py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div>
            <a
              href={HOME_HREF}
              className="font-display text-base font-bold tracking-[0.2em] text-[#F1D98C]"
            >
              MAFIA G
            </a>
            <p className="mt-2 text-xs text-[#9A9AA6]">
              Free browser-based online Mafia social deduction party game.
            </p>
          </div>
          <nav aria-label="Guides" className="flex flex-wrap gap-x-6 gap-y-3 text-xs text-[#B8B8C4]">
            <a href="/" className="hover:text-[#F1D98C] transition-colors">
              Home
            </a>
            <a href="/play-mafia-online" className="hover:text-[#F1D98C] transition-colors">
              Play Mafia Online
            </a>
            <a href="/mafia-game-with-friends" className="hover:text-[#F1D98C] transition-colors">
              Mafia With Friends
            </a>
            <a href="/mafia-game-roles" className="hover:text-[#F1D98C] transition-colors">
              Mafia Game Roles
            </a>
            <a href="/online-social-deduction-games" className="hover:text-[#F1D98C] transition-colors">
              Social Deduction Games
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
};
