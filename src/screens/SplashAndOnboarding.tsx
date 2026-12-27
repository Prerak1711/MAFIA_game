import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowRight, ChevronLeft, ChevronRight, EyeOff, Moon, Scale } from 'lucide-react';
import { AvatarPickerGrid, resolveAvatarPreset } from '../components/Avatars';
import { ActionButton, MafiaEmblem } from '../components/DesignSystem';
import { LandingSeoContent } from '../components/LandingSeoContent';
import mafiaKeyArtUrl from '../assets/images/mafia_key_art_1797050346173.jpg';

const KEY_ART_URL = mafiaKeyArtUrl;

interface SplashScreenProps {
  onEnter: () => void;
  loading?: boolean;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onEnter, loading = false }) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          tag === 'BUTTON' ||
          tag === 'A' ||
          tag === 'SUMMARY' ||
          tag === 'DETAILS'
        ) {
          return;
        }
        e.preventDefault();
        onEnter();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onEnter]);

  return (
    <main className="w-full bg-[#0E0E11] text-[#F2F2F2]">
      {/* Above-the-fold cinematic hero (unchanged viewport composition) */}
      <div className="relative min-h-screen w-full overflow-hidden flex flex-col justify-between">
        {/* Full-bleed neo-noir key art backdrop */}
        {!imgError ? (
          <img
            src={KEY_ART_URL}
            alt="MafiaG online multiplayer Mafia game — rain-slicked midnight alleyway under a crescent moon"
            width={1376}
            height={768}
            fetchPriority="high"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#1A0D12] via-[#0E0E11] to-[#080B14]" />
        )}

        {/* Calm negative-space scrim on left 55% so typography stays effortlessly legible */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0A0A0E] via-[#0A0A0E]/82 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0E] via-transparent to-[#0A0A0E]/50" />

        <header className="relative z-10 px-6 sm:px-12 pt-8 flex items-center justify-between gap-4">
          <MafiaEmblem compact />
          <nav
            aria-label="Guide sections"
            className="hidden sm:flex items-center gap-6 pr-36 text-xs font-medium text-[#C7C7D2]"
          >
            <a href="#about" className="hover:text-[#F1D98C] transition-colors">
              About
            </a>
            <a href="#how-to-play" className="hover:text-[#F1D98C] transition-colors">
              How to Play
            </a>
            <a href="#roles" className="hover:text-[#F1D98C] transition-colors">
              Roles
            </a>
            <a href="#faq" className="hover:text-[#F1D98C] transition-colors">
              FAQ
            </a>
          </nav>
        </header>

        {/* Left-third anchored hero lockup */}
        <section
          aria-labelledby="hero-heading"
          className="relative z-10 px-6 sm:px-12 py-12 max-w-2xl space-y-6"
        >
          <div className="space-y-4">
            <h1
              id="hero-heading"
              className="font-display text-4xl sm:text-6xl font-bold tracking-[0.08em] text-[#F2F2F2] leading-[1.08]"
            >
              Trust No One After Dark.
            </h1>
            <p className="text-base sm:text-lg text-[#C7C7D2] max-w-lg leading-relaxed">
              MafiaG is a free browser multiplayer Mafia game for 5 to 15 players. Create a private
              room, play with friends, and survive secret night plots, dawn revelations, and
              decisive votes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <ActionButton
              data-start="true"
              disabled={loading}
              onClick={onEnter}
              className="px-8 text-base"
            >
              {loading ? 'Restoring Session…' : 'Enter the City'}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </ActionButton>
            <a
              href="#how-to-play"
              className="inline-flex items-center gap-2 min-h-[52px] px-5 py-3 rounded-[14px] text-sm font-semibold text-[#F1D98C] bg-[#17171C]/75 hover:bg-[#1F1F26] border border-[#D4AF37]/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
            >
              How to Play
              <ArrowDown className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>
        </section>

        {/* Clean flat control hint in bottom safe margin */}
        <div className="relative z-10 px-6 sm:px-12 pb-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[#A0A0AB]">
          <span>Press Enter or Space to begin · 5–15 Players · Private 6-Char Room Codes</span>
          <span>Godfather · Mafia · Detective · Doctor · Civilian · Jester</span>
        </div>
      </div>

      {/* Below-the-fold public guide for visitors & search engines */}
      <LandingSeoContent onEnter={onEnter} loading={loading} />
    </main>
  );
};

interface OnboardingScreenProps {
  initialUsername?: string;
  initialAvatarId?: number;
  onComplete: (username: string, avatarId: number) => Promise<void>;
  onGoogleSignIn?: () => Promise<void>;
  signingInWithGoogle?: boolean;
  googleEmail?: string | null;
}

const RULE_SLIDES = [
  {
    icon: EyeOff,
    title: 'Secret Identities',
    body: 'Every player receives a private role held strictly on the server: Mafia, Godfather, Detective, Doctor, or Civilian. No rival device ever sees your card.',
  },
  {
    icon: Moon,
    title: 'Night Operations',
    body: 'Under cover of night, Mafia members coordinate a target in private chat, the Detective investigates one suspect, and the Doctor protects one life.',
  },
  {
    icon: Scale,
    title: 'Dawn & Verdict',
    body: 'At sunrise, casualties are announced. Debate alibis in Town Square and cast your vote—strict plurality eliminates a suspect, while ties spare everyone.',
  },
];

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({
  initialUsername = '',
  initialAvatarId = 0,
  onComplete,
  onGoogleSignIn,
  signingInWithGoogle = false,
  googleEmail = null,
}) => {
  const [slideIndex, setSlideIndex] = useState(0);
  const [username, setUsername] = useState(initialUsername);
  const [avatarId, setAvatarId] = useState(initialAvatarId);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialUsername && !username) {
      setUsername(initialUsername);
    }
  }, [initialUsername, username]);

  useEffect(() => {
    setAvatarId(initialAvatarId);
  }, [initialAvatarId]);

  const slide = RULE_SLIDES[slideIndex];
  const SlideIcon = slide.icon;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = username.trim();
    if (trimmed.length < 2) {
      setError('Enter an alias between 2 and 20 characters.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onComplete(trimmed, avatarId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#0E0E11] px-4 sm:px-8 py-8 flex items-center justify-center">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left: 3 Swipeable Rule Cards */}
        <section className="lg:col-span-5 bg-[#17171C] border border-[#282834] rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-6">
            <MafiaEmblem compact />

            <div className="pt-4 space-y-4">
              <div className="w-12 h-12 rounded-xl bg-[#1F1F26] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37]">
                <SlideIcon className="w-6 h-6" />
              </div>
              <p className="text-xs text-[#D4AF37]">
                Rule {slideIndex + 1} of {RULE_SLIDES.length}
              </p>
              <h1 className="font-display text-3xl font-bold text-[#F2F2F2]">
                {slide.title}
              </h1>
              <p className="text-sm text-[#A0A0AB] leading-relaxed">{slide.body}</p>
            </div>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-[#252530]">
            <div className="flex items-center gap-2">
              {RULE_SLIDES.map((s, idx) => (
                <button
                  key={s.title}
                  type="button"
                  aria-label={`View rule ${idx + 1}: ${s.title}`}
                  onClick={() => setSlideIndex(idx)}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    idx === slideIndex ? 'w-7 bg-[#D4AF37]' : 'w-2 bg-[#3A3A48]'
                  }`}
                />
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Previous rule"
                disabled={slideIndex === 0}
                onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
                className="w-10 h-10 rounded-xl bg-[#1F1F26] hover:bg-[#2A2A36] disabled:opacity-35 flex items-center justify-center text-[#F2F2F2] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next rule"
                disabled={slideIndex === RULE_SLIDES.length - 1}
                onClick={() => setSlideIndex((i) => Math.min(RULE_SLIDES.length - 1, i + 1))}
                className="w-10 h-10 rounded-xl bg-[#1F1F26] hover:bg-[#2A2A36] disabled:opacity-35 flex items-center justify-center text-[#F2F2F2] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>

        {/* Right: Identity & 12 Preset Avatar Picker */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-[#17171C] border border-[#282834] rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6"
        >
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#F2F2F2]">
                Choose Your Alias & Portrait
              </h2>
              <p className="text-sm text-[#A0A0AB] mt-1">
                Your identity persists across rooms, leaderboards, and match history.
              </p>
            </div>

            <div className="space-y-2">
              <label htmlFor="onboarding-username" className="block text-sm font-medium text-[#F2F2F2]">
                Player Name
              </label>
              <input
                id="onboarding-username"
                type="text"
                maxLength={20}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. Inspector Vance"
                autoComplete="nickname"
                className="w-full h-12 px-4 rounded-xl bg-[#0E0E11] border border-[#2E2E3B] focus:border-[#D4AF37] text-[#F2F2F2] placeholder:text-[#5A5A66] focus:outline-none"
              />
              {error && (
                <p role="alert" className="text-xs text-[#F85149]">
                  {error}
                </p>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-[#F2F2F2]">Select Portrait</span>
                <span className="text-xs font-medium text-[#F5C518]">
                  {resolveAvatarPreset(avatarId).label}
                </span>
              </div>
              <AvatarPickerGrid
                selectedAvatarId={avatarId}
                onSelect={setAvatarId}
                showLabels
              />
            </div>
          </div>

          <div className="space-y-3">
            <ActionButton type="submit" fullWidth disabled={saving}>
              {saving ? 'Saving Profile…' : 'Confirm Identity'}
              <ArrowRight className="w-4 h-4" />
            </ActionButton>

            {onGoogleSignIn && !googleEmail && (
              <button
                type="button"
                disabled={signingInWithGoogle}
                onClick={() => void onGoogleSignIn()}
                className="w-full h-11 px-4 rounded-xl bg-[#1F1F26] hover:bg-[#282833] border border-[#2F2F3D] text-sm font-medium text-[#F2F2F2] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {signingInWithGoogle ? 'Connecting Google Account…' : 'Sign in with Google to Sync Cloud Progress'}
              </button>
            )}

            {googleEmail && (
              <p className="text-xs text-center text-[#A0A0AB]">
                Cloud sync active for <span className="text-[#F1D98C]">{googleEmail}</span>
              </p>
            )}
          </div>
        </form>
      </div>
    </main>
  );
};
