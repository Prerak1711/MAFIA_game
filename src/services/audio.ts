import type { GamePhase, MatchWinner, Team } from '../shared/types.ts';

export interface AudioSettings {
  soundEnabled: boolean;
  musicEnabled: boolean;
  musicVolume: number; // 0.0 to 1.0
  hapticsEnabled: boolean;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  soundEnabled: true,
  musicEnabled: true,
  musicVolume: 0.55,
  hapticsEnabled: true,
};

export type MusicTrackId =
  | 'menu'
  | 'lobby'
  | 'night'
  | 'day'
  | 'voting'
  | 'victory'
  | 'defeat';

export interface MusicTrackMeta {
  id: MusicTrackId;
  label: string;
  mood: string;
  loop: boolean;
}

export const MUSIC_TRACK_META: Record<MusicTrackId, MusicTrackMeta> = {
  menu: {
    id: 'menu',
    label: 'Midnight Syndicate',
    mood: 'Main Menu · Noir Theme',
    loop: true,
  },
  lobby: {
    id: 'lobby',
    label: 'The Parlor',
    mood: 'Waiting Room · Calm Suspense',
    loop: true,
  },
  night: {
    id: 'night',
    label: 'After Dark',
    mood: 'Night Phase · Cinematic Suspense',
    loop: true,
  },
  day: {
    id: 'day',
    label: 'Town Square',
    mood: 'Day Phase · Atmospheric',
    loop: true,
  },
  voting: {
    id: 'voting',
    label: 'The Verdict',
    mood: 'Voting Phase · Dramatic Tension',
    loop: true,
  },
  victory: {
    id: 'victory',
    label: 'Dawn of Victory',
    mood: 'Game Over · Victory Theme',
    loop: false,
  },
  defeat: {
    id: 'defeat',
    label: 'Fallen City',
    mood: 'Game Over · Defeat Theme',
    loop: false,
  },
};

export type SoundEffectKind =
  | 'click'
  | 'flip'
  | 'night'
  | 'morning'
  | 'voting_start'
  | 'vote'
  | 'vote_tick'
  | 'vote_tick_urgent'
  | 'eliminate'
  | 'elimination_drumroll'
  | 'elimination_drum'
  | 'reveal_riser'
  | 'reveal_flip'
  | 'reveal_godfather'
  | 'reveal_mafia'
  | 'reveal_detective'
  | 'reveal_doctor'
  | 'reveal_civilian'
  | 'reveal_generic'
  | 'night_select'
  | 'night_lock_kill'
  | 'night_lock_investigate'
  | 'night_lock_protect'
  | 'night_whisper'
  | 'victory'
  | 'defeat'
  | 'error';

/**
 * Pure state-to-track resolver synchronized directly with authoritative game phase state.
 */
export function resolveMusicTrack(params: {
  inRoom: boolean;
  gamePhase: GamePhase | null;
  winner?: MatchWinner | Team | null;
  myTeam?: Team | null;
  didIWin?: boolean | null;
}): MusicTrackId {
  const { inRoom, gamePhase, winner, myTeam, didIWin } = params;

  if (!inRoom) return 'menu';
  if (!gamePhase || gamePhase === 'lobby') return 'lobby';

  switch (gamePhase) {
    case 'role_reveal':
    case 'night':
      return 'night';
    case 'morning':
    case 'discussion':
      return 'day';
    case 'voting':
    case 'elimination':
      return 'voting';
    case 'game_over': {
      if (typeof didIWin === 'boolean') {
        return didIWin ? 'victory' : 'defeat';
      }
      if (winner && myTeam) {
        return winner === myTeam ? 'victory' : 'defeat';
      }
      return 'victory';
    }
    default:
      return 'menu';
  }
}

/**
 * Pure countdown-to-tick mapper for the Voting phase.
 * Plays an urgent double-tick in the final 10 seconds and a subtle watch tick from 11–15s.
 */
export function getVotingTickSoundKind(
  remainingSeconds: number
): 'vote_tick' | 'vote_tick_urgent' | null {
  const sec = Math.ceil(remainingSeconds);
  if (sec <= 0 || sec > 15) return null;
  if (sec <= 10) return 'vote_tick_urgent';
  return 'vote_tick';
}

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_AUDIO_SETTINGS.musicVolume;
  return Math.max(0, Math.min(1, value));
}

// Frequency table (Hz) for original D-minor / Phrygian / Dorian noir compositions
const NOTE: Record<string, number> = {
  D1: 36.71,
  Eb1: 38.89,
  E1: 41.2,
  F1: 43.65,
  G1: 49.0,
  Ab1: 51.91,
  A1: 55.0,
  Bb1: 58.27,
  B1: 61.74,
  C2: 65.41,
  Cs2: 69.3,
  D2: 73.42,
  Eb2: 77.78,
  E2: 82.41,
  F2: 87.31,
  Fs2: 92.5,
  G2: 98.0,
  Ab2: 103.83,
  A2: 110.0,
  Bb2: 116.54,
  B2: 123.47,
  C3: 130.81,
  Cs3: 138.59,
  D3: 146.83,
  Eb3: 155.56,
  E3: 164.81,
  F3: 174.61,
  Fs3: 185.0,
  G3: 196.0,
  Ab3: 207.65,
  A3: 220.0,
  Bb3: 233.08,
  B3: 246.94,
  C4: 261.63,
  Cs4: 277.18,
  D4: 293.66,
  Eb4: 311.13,
  E4: 329.63,
  F4: 349.23,
  Fs4: 369.99,
  G4: 392.0,
  Ab4: 415.3,
  A4: 440.0,
  Bb4: 466.16,
  B4: 493.88,
  C5: 523.25,
  Cs5: 554.37,
  D5: 587.33,
  Eb5: 622.25,
  E5: 659.25,
  F5: 698.46,
  Fs5: 739.99,
  G5: 783.99,
  A5: 880.0,
};

interface TrackPattern {
  bpm: number;
  stepsPerBar: number;
  totalSteps: number;
  loop: boolean;
  fadeInSec: number;
  bass: Array<string | null>;
  chords: Record<number, string[]>;
  melody: Record<number, { note: string; durationSteps: number; gain?: number }>;
  pulse?: 'heartbeat' | 'brush' | 'ostinato' | 'none';
  padCutoffHz: number;
}

const TRACK_PATTERNS: Record<MusicTrackId, TrackPattern> = {
  // 1. Main Menu: Atmospheric, mysterious D-minor noir theme with warm velvet chords
  menu: {
    bpm: 76,
    stepsPerBar: 4,
    totalSteps: 32,
    loop: true,
    fadeInSec: 1.5,
    padCutoffHz: 680,
    pulse: 'brush',
    bass: [
      'D2', null, null, 'A1', 'D2', null, 'F2', null,
      'G1', null, null, 'D2', 'G1', null, 'Bb1', null,
      'Bb1', null, null, 'F2', 'A1', null, 'E2', null,
      'D2', null, 'A1', null, 'A1', null, 'Cs2', null,
    ],
    chords: {
      0: ['D3', 'F3', 'A3', 'E4'],
      8: ['G3', 'Bb3', 'D4', 'F4'],
      16: ['Bb2', 'D3', 'F3', 'A3'],
      24: ['A2', 'Cs3', 'E3', 'G3'],
    },
    melody: {
      2: { note: 'A4', durationSteps: 3, gain: 0.09 },
      5: { note: 'F4', durationSteps: 2, gain: 0.08 },
      7: { note: 'E4', durationSteps: 3, gain: 0.08 },
      12: { note: 'D4', durationSteps: 4, gain: 0.09 },
      18: { note: 'F4', durationSteps: 3, gain: 0.085 },
      21: { note: 'E4', durationSteps: 2, gain: 0.075 },
      24: { note: 'Cs4', durationSteps: 4, gain: 0.085 },
      28: { note: 'E4', durationSteps: 3, gain: 0.075 },
    },
  },

  // 2. Waiting Room: Calm suspenseful ambient parlor underscore
  lobby: {
    bpm: 66,
    stepsPerBar: 4,
    totalSteps: 32,
    loop: true,
    fadeInSec: 1.2,
    padCutoffHz: 540,
    pulse: 'none',
    bass: [
      'D2', null, null, null, null, null, 'A1', null,
      'D2', null, null, null, null, null, 'C2', null,
      'Bb1', null, null, null, null, null, 'F2', null,
      'A1', null, null, null, null, null, 'E2', null,
    ],
    chords: {
      0: ['D3', 'A3', 'E4'],
      8: ['D3', 'F3', 'C4'],
      16: ['Bb2', 'F3', 'D4'],
      24: ['A2', 'E3', 'C4'],
    },
    melody: {
      4: { note: 'E4', durationSteps: 4, gain: 0.055 },
      12: { note: 'F4', durationSteps: 4, gain: 0.05 },
      20: { note: 'D4', durationSteps: 4, gain: 0.055 },
      28: { note: 'A4', durationSteps: 3, gain: 0.045 },
    },
  },

  // 3. Night Phase: Dark, cinematic Phrygian suspense with low heartbeat
  night: {
    bpm: 62,
    stepsPerBar: 4,
    totalSteps: 32,
    loop: true,
    fadeInSec: 1.1,
    padCutoffHz: 420,
    pulse: 'heartbeat',
    bass: [
      'D1', null, null, null, 'D1', null, 'Eb1', null,
      'D1', null, null, null, 'A1', null, null, null,
      'Eb1', null, null, null, 'Eb1', null, 'D1', null,
      'A1', null, 'Bb1', null, 'A1', null, null, null,
    ],
    chords: {
      0: ['D3', 'Eb3', 'A3'],
      8: ['D3', 'F3', 'Ab3'],
      16: ['Eb3', 'G3', 'Bb3'],
      24: ['A2', 'Eb3', 'G3'],
    },
    melody: {
      6: { note: 'Eb4', durationSteps: 3, gain: 0.065 },
      14: { note: 'D4', durationSteps: 4, gain: 0.06 },
      22: { note: 'Bb4', durationSteps: 3, gain: 0.055 },
      28: { note: 'A4', durationSteps: 4, gain: 0.06 },
    },
  },

  // 4. Day Phase: Atmospheric, less intense Dorian investigative noir groove
  day: {
    bpm: 84,
    stepsPerBar: 4,
    totalSteps: 32,
    loop: true,
    fadeInSec: 1.1,
    padCutoffHz: 820,
    pulse: 'brush',
    bass: [
      'D2', null, 'A2', null, 'C2', null, 'A2', null,
      'G2', null, 'B2', null, 'G2', null, 'F2', null,
      'E2', null, 'G2', null, 'A2', null, 'C3', null,
      'D2', null, 'F2', null, 'A2', null, 'E2', null,
    ],
    chords: {
      0: ['D3', 'F3', 'A3', 'C4'],
      8: ['G3', 'B3', 'D4', 'F4'],
      16: ['E3', 'G3', 'B3', 'D4'],
      24: ['A2', 'E3', 'G3', 'C4'],
    },
    melody: {
      2: { note: 'F4', durationSteps: 2, gain: 0.06 },
      6: { note: 'A4', durationSteps: 3, gain: 0.065 },
      12: { note: 'B4', durationSteps: 2, gain: 0.055 },
      18: { note: 'G4', durationSteps: 3, gain: 0.06 },
      24: { note: 'E4', durationSteps: 3, gain: 0.055 },
      29: { note: 'D4', durationSteps: 3, gain: 0.06 },
    },
  },

  // 5. Voting Phase: Tense, dramatic courtroom ostinato
  voting: {
    bpm: 108,
    stepsPerBar: 4,
    totalSteps: 32,
    loop: true,
    fadeInSec: 0.75,
    padCutoffHz: 980,
    pulse: 'ostinato',
    bass: [
      'D2', 'D2', 'F2', 'E2', 'D2', 'D2', 'Eb2', 'D2',
      'D2', 'D2', 'G2', 'F2', 'E2', 'Eb2', 'D2', 'A1',
      'Bb1', 'Bb1', 'D2', 'C2', 'Bb1', 'Bb1', 'A1', 'G1',
      'A1', 'A1', 'Cs2', 'E2', 'G2', 'F2', 'E2', 'A1',
    ],
    chords: {
      0: ['D3', 'F3', 'Ab3'],
      8: ['D3', 'F3', 'A3', 'C4'],
      16: ['Bb2', 'D3', 'F3', 'Ab3'],
      24: ['A2', 'Cs3', 'E3', 'Bb3'],
    },
    melody: {
      0: { note: 'A4', durationSteps: 2, gain: 0.075 },
      4: { note: 'Bb4', durationSteps: 2, gain: 0.08 },
      8: { note: 'C5', durationSteps: 3, gain: 0.085 },
      16: { note: 'D5', durationSteps: 3, gain: 0.085 },
      20: { note: 'C5', durationSteps: 2, gain: 0.075 },
      24: { note: 'Cs5', durationSteps: 4, gain: 0.09 },
      28: { note: 'E5', durationSteps: 4, gain: 0.085 },
    },
  },

  // 6. Game Over (Victory): Short triumphant noir resolution fanfare
  victory: {
    bpm: 92,
    stepsPerBar: 4,
    totalSteps: 16,
    loop: false,
    fadeInSec: 0.2,
    padCutoffHz: 1400,
    pulse: 'none',
    bass: [
      'D2', null, null, null, 'Bb1', null, null, null,
      'C2', null, null, null, 'D2', null, null, null,
    ],
    chords: {
      0: ['D3', 'F3', 'A3', 'D4'],
      4: ['Bb2', 'D3', 'F3', 'A3'],
      8: ['C3', 'E3', 'G3', 'C4'],
      12: ['D3', 'Fs3', 'A3', 'E4'],
    },
    melody: {
      0: { note: 'A4', durationSteps: 2, gain: 0.11 },
      2: { note: 'D5', durationSteps: 2, gain: 0.12 },
      4: { note: 'F5', durationSteps: 3, gain: 0.12 },
      8: { note: 'E5', durationSteps: 3, gain: 0.12 },
      12: { note: 'Fs5', durationSteps: 4, gain: 0.13 },
    },
  },

  // 7. Game Over (Defeat): Short somber minor elegy
  defeat: {
    bpm: 70,
    stepsPerBar: 4,
    totalSteps: 16,
    loop: false,
    fadeInSec: 0.25,
    padCutoffHz: 520,
    pulse: 'none',
    bass: [
      'D2', null, null, null, 'C2', null, null, null,
      'Bb1', null, null, null, 'A1', null, 'D1', null,
    ],
    chords: {
      0: ['D3', 'F3', 'A3'],
      4: ['C3', 'E3', 'G3'],
      8: ['Bb2', 'D3', 'F3'],
      12: ['A2', 'Cs3', 'E3'],
    },
    melody: {
      0: { note: 'F4', durationSteps: 3, gain: 0.1 },
      4: { note: 'E4', durationSteps: 3, gain: 0.095 },
      8: { note: 'D4', durationSteps: 3, gain: 0.09 },
      12: { note: 'Cs4', durationSteps: 2, gain: 0.085 },
      14: { note: 'D4', durationSteps: 3, gain: 0.09 },
    },
  },
};

interface ActiveTrackSession {
  trackId: MusicTrackId;
  busGain: GainNode;
  timerId: ReturnType<typeof setInterval> | null;
  stopped: boolean;
  fadeOut: (fadeOutSec: number) => void;
  setVolume?: (volume: number) => void;
}

export class NoirAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterMusicGain: GainNode | null = null;
  private settings: AudioSettings = { ...DEFAULT_AUDIO_SETTINGS };

  private desiredTrack: MusicTrackId = 'menu';
  private activeSession: ActiveTrackSession | null = null;
  private unlocked = false;
  private unlockListenersArmed = false;
  private voiceDuckMultiplier = 1.0;

  // Optional external audio asset map (falls back gracefully to procedural Web Audio if missing)
  private externalTrackUrls: Partial<Record<MusicTrackId, string>> = {};
  private failedExternalTracks = new Set<MusicTrackId>();

  constructor(customContext?: AudioContext) {
    if (customContext) {
      this.ctx = customContext;
      this.unlocked = true;
    }
  }

  /**
   * Registers one-time global interaction listeners to comply with browser autoplay policies.
   * Music fades in smoothly on the player's very first pointer/keyboard interaction.
   */
  armAutoplayUnlock(): () => void {
    if (typeof window === 'undefined' || this.unlocked || this.unlockListenersArmed) {
      return () => {};
    }
    this.unlockListenersArmed = true;

    const handleGesture = () => {
      this.unlockFromUserGesture();
      cleanup();
    };

    const cleanup = () => {
      window.removeEventListener('pointerdown', handleGesture, true);
      window.removeEventListener('keydown', handleGesture, true);
      window.removeEventListener('touchstart', handleGesture, true);
      this.unlockListenersArmed = false;
    };

    window.addEventListener('pointerdown', handleGesture, { capture: true, passive: true });
    window.addEventListener('keydown', handleGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', handleGesture, { capture: true, passive: true });

    return cleanup;
  }

  unlockFromUserGesture(): void {
    this.unlocked = true;
    const ctx = this.ensureContext();
    if (ctx && this.settings.musicEnabled && this.settings.musicVolume > 0) {
      this.syncMusicPlayback();
    }
  }

  isUnlocked(): boolean {
    return this.unlocked;
  }

  getActiveTrack(): MusicTrackId | null {
    return this.activeSession && !this.activeSession.stopped
      ? this.activeSession.trackId
      : null;
  }

  getDesiredTrack(): MusicTrackId {
    return this.desiredTrack;
  }

  private getEffectiveMusicVolume(): number {
    if (!this.settings.musicEnabled) return 0;
    return clampVolume(this.settings.musicVolume * this.voiceDuckMultiplier);
  }

  private applyMasterMusicGain(rampSec = 0.14): void {
    const effective = this.getEffectiveMusicVolume();
    if (this.masterMusicGain && this.ctx) {
      const targetGain = effective > 0 ? effective : 0.0001;
      try {
        const now = this.ctx.currentTime;
        this.masterMusicGain.gain.cancelScheduledValues?.(now);
        this.masterMusicGain.gain.setValueAtTime(
          Math.max(0.0001, this.masterMusicGain.gain.value || 0.0001),
          now
        );
        this.masterMusicGain.gain.linearRampToValueAtTime(
          Math.max(0.0001, targetGain),
          now + rampSec
        );
      } catch {
        // Ignore on minimal mock contexts
      }
    }

    if (this.activeSession?.setVolume) {
      this.activeSession.setVolume(effective);
    }
  }

  /**
   * Gently ducks background music while voice participants are speaking
   * without mutating the user's saved musicVolume setting.
   */
  setVoiceDucking(active: boolean): void {
    const nextMultiplier = active ? 0.32 : 1.0;
    if (Math.abs(this.voiceDuckMultiplier - nextMultiplier) < 0.001) return;
    this.voiceDuckMultiplier = nextMultiplier;
    this.applyMasterMusicGain(active ? 0.18 : 0.45);
  }

  getVoiceDuckMultiplier(): number {
    return this.voiceDuckMultiplier;
  }

  configure(next: AudioSettings): void {
    const normalized: AudioSettings = {
      soundEnabled: Boolean(next.soundEnabled),
      musicEnabled: Boolean(next.musicEnabled),
      musicVolume: clampVolume(next.musicVolume ?? DEFAULT_AUDIO_SETTINGS.musicVolume),
      hapticsEnabled: Boolean(next.hapticsEnabled),
    };
    this.settings = normalized;

    this.applyMasterMusicGain(0.12);

    if (!normalized.musicEnabled || normalized.musicVolume <= 0) {
      this.stopMusic(0.35);
    } else if (this.unlocked) {
      this.syncMusicPlayback();
    }
  }

  /**
   * Synchronizes background music to the current authoritative game phase track.
   * Crossfades smoothly with zero track overlap.
   */
  setMusicTrack(trackId: MusicTrackId): void {
    const changed = this.desiredTrack !== trackId;
    this.desiredTrack = trackId;

    if (!this.settings.musicEnabled || this.settings.musicVolume <= 0) {
      this.stopMusic(0.35);
      return;
    }

    if (!this.unlocked) {
      return;
    }

    if (!changed && this.activeSession && !this.activeSession.stopped) {
      return;
    }

    this.syncMusicPlayback();
  }

  /**
   * Optional helper if external royalty-free MP3/OGG tracks are registered.
   * Gracefully falls back to synthesized Web Audio if any file is missing or fails to load.
   */
  registerExternalTrack(trackId: MusicTrackId, url: string): void {
    this.externalTrackUrls[trackId] = url;
    this.failedExternalTracks.delete(trackId);
  }

  stopMusic(fadeOutSec = 0.65): void {
    if (this.activeSession) {
      const prev = this.activeSession;
      this.activeSession = null;
      prev.fadeOut(fadeOutSec);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.ensureMasterMusicGain(this.ctx);
      return this.ctx;
    }
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.ensureMasterMusicGain(this.ctx);
      return this.ctx;
    } catch {
      return null;
    }
  }

  private ensureMasterMusicGain(ctx: AudioContext): GainNode {
    if (this.masterMusicGain) return this.masterMusicGain;
    const master = ctx.createGain();
    const initial = Math.max(0.0001, this.getEffectiveMusicVolume());
    master.gain.setValueAtTime(initial, ctx.currentTime);
    master.connect(ctx.destination);
    this.masterMusicGain = master;
    return master;
  }

  private syncMusicPlayback(): void {
    if (!this.settings.musicEnabled || this.settings.musicVolume <= 0) {
      this.stopMusic(0.35);
      return;
    }

    const trackId = this.desiredTrack;
    if (this.activeSession && !this.activeSession.stopped && this.activeSession.trackId === trackId) {
      return;
    }

    // Fade out any currently playing track cleanly to prevent overlap
    if (this.activeSession) {
      const outgoing = this.activeSession;
      this.activeSession = null;
      outgoing.fadeOut(0.8);
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    const externalUrl = this.externalTrackUrls[trackId];
    if (externalUrl && !this.failedExternalTracks.has(trackId) && typeof Audio !== 'undefined') {
      try {
        this.startExternalTrackWithFallback(trackId, externalUrl, ctx);
        return;
      } catch {
        this.failedExternalTracks.add(trackId);
      }
    }

    this.startProceduralTrack(trackId, ctx);
  }

  private startExternalTrackWithFallback(
    trackId: MusicTrackId,
    url: string,
    ctx: AudioContext
  ): void {
    const audioEl = new Audio(url);
    audioEl.loop = MUSIC_TRACK_META[trackId].loop;
    audioEl.crossOrigin = 'anonymous';
    audioEl.volume = 0;

    let fadedOut = false;
    let fadeTimer: ReturnType<typeof setInterval> | null = null;
    const busGain = ctx.createGain();

    const clearFade = () => {
      if (fadeTimer !== null) {
        clearInterval(fadeTimer);
        fadeTimer = null;
      }
    };

    const rampVolume = (target: number, durationSec: number, onDone?: () => void) => {
      clearFade();
      const clampedTarget = clampVolume(target);
      const startVol = audioEl.volume;
      const steps = Math.max(1, Math.round(durationSec / 0.04));
      let step = 0;
      fadeTimer = setInterval(() => {
        step += 1;
        const progress = Math.min(1, step / steps);
        audioEl.volume = clampVolume(startVol + (clampedTarget - startVol) * progress);
        if (progress >= 1) {
          clearFade();
          onDone?.();
        }
      }, 40);
    };

    const session: ActiveTrackSession = {
      trackId,
      busGain,
      timerId: null,
      stopped: false,
      setVolume: (nextVol: number) => {
        if (session.stopped || fadedOut) return;
        rampVolume(nextVol, 0.14);
      },
      fadeOut: (fadeOutSec: number) => {
        if (fadedOut) return;
        fadedOut = true;
        session.stopped = true;
        rampVolume(0, Math.max(0.15, fadeOutSec), () => {
          try {
            audioEl.pause();
            audioEl.currentTime = 0;
          } catch {
            // Ignore
          }
        });
      },
    };
    this.activeSession = session;

    audioEl.addEventListener(
      'error',
      () => {
        clearFade();
        this.failedExternalTracks.add(trackId);
        if (this.activeSession === session && !session.stopped) {
          this.activeSession = null;
          this.startProceduralTrack(trackId, ctx);
        }
      },
      { once: true }
    );

    audioEl
      .play()
      .then(() => {
        if (session.stopped) {
          audioEl.pause();
          return;
        }
        const target = this.getEffectiveMusicVolume();
        rampVolume(target, 0.85);
      })
      .catch(() => {
        clearFade();
        this.failedExternalTracks.add(trackId);
        if (this.activeSession === session && !session.stopped) {
          this.activeSession = null;
          this.startProceduralTrack(trackId, ctx);
        }
      });
  }

  private startProceduralTrack(trackId: MusicTrackId, ctx: AudioContext): void {
    const pattern = TRACK_PATTERNS[trackId];
    const master = this.ensureMasterMusicGain(ctx);

    const busGain = ctx.createGain();
    const startTime = ctx.currentTime;
    busGain.gain.setValueAtTime(0.0001, startTime);
    busGain.gain.linearRampToValueAtTime(1.0, startTime + pattern.fadeInSec);
    busGain.connect(master);

    const stepDurationSec = 60 / pattern.bpm / 2; // 8th-note steps
    let stepIndex = 0;
    let nextStepTime = startTime + 0.04;

    const session: ActiveTrackSession = {
      trackId,
      busGain,
      timerId: null,
      stopped: false,
      fadeOut: (fadeOutSec: number) => {
        if (session.stopped) return;
        session.stopped = true;
        if (session.timerId !== null) {
          clearInterval(session.timerId);
          session.timerId = null;
        }
        try {
          const now = ctx.currentTime;
          busGain.gain.cancelScheduledValues?.(now);
          busGain.gain.setValueAtTime(Math.max(0.0001, busGain.gain.value || 0.5), now);
          busGain.gain.linearRampToValueAtTime(0.0001, now + Math.max(0.05, fadeOutSec));
        } catch {
          // Ignore on minimal mocks
        }
        setTimeout(() => {
          try {
            busGain.disconnect();
          } catch {
            // Ignore
          }
        }, Math.ceil((fadeOutSec + 0.15) * 1000));
      },
    };

    const scheduleStep = (step: number, when: number) => {
      if (session.stopped) return;

      // 1. Bass voice (warm filtered upright/cello bass)
      const bassNote = pattern.bass[step];
      if (bassNote && NOTE[bassNote]) {
        this.scheduleMusicalVoice(ctx, busGain, {
          freq: NOTE[bassNote],
          when,
          duration: stepDurationSec * (pattern.pulse === 'ostinato' ? 0.85 : 2.2),
          type: pattern.pulse === 'ostinato' ? 'sawtooth' : 'triangle',
          cutoffHz: pattern.pulse === 'ostinato' ? 320 : 240,
          volume: pattern.pulse === 'ostinato' ? 0.16 : 0.2,
          attack: 0.025,
        });
      }

      // 2. Lush velvet chord pad
      const chord = pattern.chords[step];
      if (chord) {
        const chordDuration = stepDurationSec * 7.8;
        chord.forEach((noteName, idx) => {
          const freq = NOTE[noteName];
          if (!freq) return;
          this.scheduleMusicalVoice(ctx, busGain, {
            freq,
            when: when + idx * 0.018,
            duration: chordDuration,
            type: idx % 2 === 0 ? 'triangle' : 'sine',
            cutoffHz: pattern.padCutoffHz,
            volume: 0.068 / Math.sqrt(chord.length),
            attack: Math.min(0.65, chordDuration * 0.28),
          });
        });
      }

      // 3. Lead motif (muted Rhodes / noir chime)
      const lead = pattern.melody[step];
      if (lead && NOTE[lead.note]) {
        const leadDur = stepDurationSec * lead.durationSteps;
        this.scheduleMusicalVoice(ctx, busGain, {
          freq: NOTE[lead.note],
          when,
          duration: leadDur,
          type: 'sine',
          cutoffHz: 1800,
          volume: lead.gain ?? 0.08,
          attack: 0.03,
        });
        // Subtle 2nd-harmonic shimmer for noir electric-piano warmth
        this.scheduleMusicalVoice(ctx, busGain, {
          freq: NOTE[lead.note] * 2,
          when,
          duration: leadDur * 0.55,
          type: 'triangle',
          cutoffHz: 1500,
          volume: (lead.gain ?? 0.08) * 0.22,
          attack: 0.015,
        });
      }

      // 4. Subtle rhythmic texture per mood
      if (pattern.pulse === 'heartbeat' && (step % 8 === 0 || step % 8 === 2)) {
        this.scheduleHeartbeat(ctx, busGain, when, step % 8 === 0 ? 0.14 : 0.08);
      } else if (pattern.pulse === 'brush' && step % 4 === 2) {
        this.scheduleSoftBrush(ctx, busGain, when, 0.025);
      } else if (pattern.pulse === 'ostinato' && step % 2 === 0) {
        this.scheduleSoftBrush(ctx, busGain, when, step % 4 === 0 ? 0.042 : 0.022);
      }
    };

    const pump = () => {
      if (session.stopped) return;
      const horizon = ctx.currentTime + 0.22;
      let safety = 0;
      while (nextStepTime <= horizon && safety < 8) {
        safety++;
        if (stepIndex >= pattern.totalSteps) {
          if (pattern.loop) {
            stepIndex = 0;
          } else {
            // One-shot game-over theme finished scheduling -> clean teardown after tail
            if (session.timerId !== null) {
              clearInterval(session.timerId);
              session.timerId = null;
            }
            const remainingMs = Math.max(
              300,
              Math.ceil((nextStepTime - ctx.currentTime + 1.8) * 1000)
            );
            setTimeout(() => {
              if (this.activeSession === session) {
                session.fadeOut(0.6);
                this.activeSession = null;
              }
            }, remainingMs);
            return;
          }
        }
        scheduleStep(stepIndex, nextStepTime);
        stepIndex += 1;
        nextStepTime += stepDurationSec;
      }
    };

    this.activeSession = session;
    pump();

    if (typeof setInterval !== 'undefined') {
      session.timerId = setInterval(pump, 90);
    }
  }

  private scheduleMusicalVoice(
    ctx: AudioContext,
    destination: AudioNode,
    opts: {
      freq: number;
      when: number;
      duration: number;
      type: OscillatorType;
      cutoffHz: number;
      volume: number;
      attack: number;
    }
  ): void {
    try {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = opts.type;
      osc.frequency.setValueAtTime(opts.freq, opts.when);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(opts.cutoffHz, opts.when);
      filter.Q.setValueAtTime(0.8, opts.when);

      const safeAttack = Math.min(opts.attack, opts.duration * 0.45);
      gain.gain.setValueAtTime(0.0001, opts.when);
      gain.gain.linearRampToValueAtTime(opts.volume, opts.when + safeAttack);
      gain.gain.exponentialRampToValueAtTime(0.0001, opts.when + opts.duration);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(destination);

      osc.start(opts.when);
      osc.stop(opts.when + opts.duration + 0.04);
    } catch {
      // Ignore audio scheduling errors cleanly
    }
  }

  private scheduleHeartbeat(
    ctx: AudioContext,
    destination: AudioNode,
    when: number,
    volume: number
  ): void {
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(64, when);
      osc.frequency.exponentialRampToValueAtTime(34, when + 0.24);
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.linearRampToValueAtTime(volume, when + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.28);
      osc.connect(gain);
      gain.connect(destination);
      osc.start(when);
      osc.stop(when + 0.3);
    } catch {
      // Ignore
    }
  }

  private scheduleSoftBrush(
    ctx: AudioContext,
    destination: AudioNode,
    when: number,
    volume: number
  ): void {
    try {
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2400, when);
      filter.Q.setValueAtTime(1.6, when);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.linearRampToValueAtTime(volume, when + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.09);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(destination);
      src.start(when);
      src.stop(when + 0.11);
    } catch {
      // Ignore
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * 0.6));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      channel[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  haptic(ms = 12): void {
    if (!this.settings.hapticsEnabled) return;
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(ms);
      } catch {
        // Ignore on unsupported devices
      }
    }
  }

  play(kind: SoundEffectKind): void {
    if (!this.settings.soundEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    const tone = (
      freq: number,
      endFreq: number,
      duration: number,
      type: OscillatorType,
      volume: number,
      delay = 0,
      attack = 0.015
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + delay);
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, endFreq),
        now + delay + duration
      );
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.linearRampToValueAtTime(
        volume,
        now + delay + Math.min(attack, duration * 0.4)
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + duration + 0.02);
    };

    const noiseBurst = (opts: {
      delay?: number;
      duration: number;
      filterType: BiquadFilterType;
      frequency: number;
      q?: number;
      volume: number;
    }) => {
      const delay = opts.delay ?? 0;
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);

      const filter = ctx.createBiquadFilter();
      filter.type = opts.filterType;
      filter.frequency.setValueAtTime(opts.frequency, now + delay);
      if (opts.q !== undefined) {
        filter.Q.setValueAtTime(opts.q, now + delay);
      }

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.linearRampToValueAtTime(opts.volume, now + delay + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + opts.duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now + delay);
      src.stop(now + delay + opts.duration + 0.02);
    };

    const drumStrike = (opts: {
      delay?: number;
      startFreq: number;
      endFreq: number;
      duration: number;
      volume: number;
      noiseFreq?: number;
      noiseVol?: number;
    }) => {
      const delay = opts.delay ?? 0;
      tone(opts.startFreq, opts.endFreq, opts.duration, 'sine', opts.volume, delay, 0.006);
      tone(
        opts.startFreq * 1.48,
        opts.endFreq * 1.32,
        opts.duration * 0.65,
        'triangle',
        opts.volume * 0.45,
        delay,
        0.005
      );
      if (opts.noiseVol && opts.noiseVol > 0) {
        noiseBurst({
          delay,
          duration: Math.min(0.16, opts.duration * 0.45),
          filterType: 'lowpass',
          frequency: opts.noiseFreq ?? 950,
          q: 1.2,
          volume: opts.noiseVol,
        });
      }
    };

    switch (kind) {
      case 'click':
        this.haptic(8);
        tone(280, 180, 0.06, 'triangle', 0.06);
        break;
      case 'flip':
        this.haptic(16);
        tone(190, 440, 0.18, 'sine', 0.08);
        tone(520, 680, 0.14, 'triangle', 0.05, 0.07);
        break;
      case 'night':
        // Subtle nocturnal transition swell
        tone(146.83, 73.42, 0.85, 'sine', 0.095);
        tone(220, 155.56, 0.75, 'triangle', 0.045, 0.08);
        noiseBurst({
          delay: 0.04,
          duration: 0.45,
          filterType: 'lowpass',
          frequency: 420,
          q: 1.1,
          volume: 0.035,
        });
        break;
      case 'morning':
        // Subtle warm dawn transition chime
        tone(293.66, 440, 0.5, 'sine', 0.07);
        tone(440, 587.33, 0.55, 'sine', 0.055, 0.12);
        tone(659.25, 659.25, 0.6, 'triangle', 0.032, 0.24);
        break;
      case 'voting_start':
        // Subtle courtroom gavel + low brass sting when voting opens
        this.haptic(14);
        drumStrike({
          delay: 0,
          startFreq: 165,
          endFreq: 78,
          duration: 0.24,
          volume: 0.11,
          noiseFreq: 1400,
          noiseVol: 0.065,
        });
        tone(220, 233.08, 0.42, 'triangle', 0.06, 0.08, 0.03);
        tone(329.63, 311.13, 0.45, 'sine', 0.045, 0.12, 0.03);
        break;
      case 'vote':
        this.haptic(12);
        tone(210, 130, 0.12, 'triangle', 0.08);
        break;
      case 'vote_tick':
        tone(1180, 720, 0.032, 'triangle', 0.055, 0, 0.002);
        noiseBurst({
          duration: 0.022,
          filterType: 'bandpass',
          frequency: 2900,
          q: 4.5,
          volume: 0.045,
        });
        break;
      case 'vote_tick_urgent':
        this.haptic(6);
        tone(1560, 940, 0.035, 'triangle', 0.075, 0, 0.002);
        noiseBurst({
          duration: 0.026,
          filterType: 'bandpass',
          frequency: 3400,
          q: 5,
          volume: 0.065,
        });
        tone(96, 56, 0.09, 'sine', 0.07, 0.01, 0.005);
        tone(1120, 760, 0.025, 'triangle', 0.038, 0.11, 0.002);
        break;
      case 'elimination_drumroll': {
        const offsets = [0, 0.14, 0.27, 0.39, 0.5, 0.6, 0.69, 0.77, 0.84, 0.9];
        offsets.forEach((delay, idx) => {
          const progress = idx / (offsets.length - 1);
          noiseBurst({
            delay,
            duration: 0.055,
            filterType: 'bandpass',
            frequency: 1150 + progress * 900,
            q: 2.2,
            volume: 0.028 + progress * 0.055,
          });
          tone(
            135 + progress * 45,
            82 + progress * 18,
            0.09,
            'sine',
            0.035 + progress * 0.05,
            delay,
            0.004
          );
        });
        break;
      }
      case 'elimination_drum':
      case 'eliminate':
        this.haptic(35);
        drumStrike({
          delay: 0,
          startFreq: 122,
          endFreq: 38,
          duration: 0.72,
          volume: 0.16,
          noiseFreq: 820,
          noiseVol: 0.09,
        });
        drumStrike({
          delay: 0.16,
          startFreq: 98,
          endFreq: 34,
          duration: 0.85,
          volume: 0.11,
          noiseFreq: 620,
          noiseVol: 0.05,
        });
        tone(110, 73, 0.68, 'sawtooth', 0.035, 0.04, 0.04);
        break;
      case 'reveal_riser':
        // Soft atmospheric breath + sub-bass swell as sealed card emerges from darkness
        tone(55, 110, 0.88, 'sine', 0.065, 0, 0.28);
        tone(146.83, 220, 0.78, 'triangle', 0.032, 0.08, 0.24);
        noiseBurst({
          delay: 0.05,
          duration: 0.65,
          filterType: 'lowpass',
          frequency: 520,
          q: 1.4,
          volume: 0.03,
        });
        break;
      case 'reveal_flip':
        this.haptic(18);
        noiseBurst({
          delay: 0,
          duration: 0.18,
          filterType: 'bandpass',
          frequency: 1700,
          q: 2.2,
          volume: 0.055,
        });
        tone(180, 420, 0.16, 'sine', 0.065, 0.02, 0.012);
        break;
      case 'reveal_godfather':
        // Regal low timpani + crimson-gold brass fifth & champagne shimmer
        this.haptic(28);
        drumStrike({
          delay: 0,
          startFreq: 112,
          endFreq: 42,
          duration: 0.72,
          volume: 0.14,
          noiseFreq: 760,
          noiseVol: 0.06,
        });
        tone(146.83, 146.83, 0.85, 'sawtooth', 0.038, 0.04, 0.06);
        tone(220, 220, 0.82, 'triangle', 0.055, 0.07, 0.06);
        tone(587.33, 554.37, 0.75, 'sine', 0.04, 0.14, 0.04);
        break;
      case 'reveal_mafia':
        // Sinister minor-second noir sting + sub impact
        this.haptic(24);
        drumStrike({
          delay: 0,
          startFreq: 105,
          endFreq: 38,
          duration: 0.62,
          volume: 0.13,
          noiseFreq: 680,
          noiseVol: 0.055,
        });
        tone(146.83, 138.59, 0.75, 'sawtooth', 0.036, 0.04, 0.05);
        tone(311.13, 293.66, 0.68, 'triangle', 0.045, 0.09, 0.04);
        break;
      case 'reveal_detective':
        // Crisp investigative glass-bell minor-9th chord
        this.haptic(16);
        tone(329.63, 329.63, 0.55, 'sine', 0.06, 0, 0.015);
        tone(493.88, 493.88, 0.62, 'triangle', 0.05, 0.08, 0.015);
        tone(739.99, 739.99, 0.78, 'sine', 0.045, 0.16, 0.02);
        break;
      case 'reveal_doctor':
        // Warm restorative emerald triad swell
        this.haptic(16);
        tone(293.66, 293.66, 0.75, 'sine', 0.055, 0, 0.08);
        tone(369.99, 369.99, 0.78, 'sine', 0.05, 0.09, 0.08);
        tone(440, 440, 0.85, 'triangle', 0.045, 0.18, 0.08);
        break;
      case 'reveal_civilian':
        // Warm golden lantern cadence
        this.haptic(14);
        tone(220, 220, 0.65, 'sine', 0.055, 0, 0.04);
        tone(329.63, 329.63, 0.72, 'triangle', 0.048, 0.1, 0.04);
        tone(440, 440, 0.62, 'sine', 0.038, 0.2, 0.04);
        break;
      case 'reveal_generic':
        this.haptic(14);
        tone(246.94, 246.94, 0.6, 'sine', 0.055, 0, 0.04);
        tone(369.99, 369.99, 0.68, 'triangle', 0.045, 0.12, 0.04);
        break;
      case 'night_select':
        this.haptic(8);
        tone(240, 196, 0.08, 'triangle', 0.032, 0, 0.006);
        break;
      case 'night_lock_kill':
        this.haptic(24);
        drumStrike({
          delay: 0,
          startFreq: 108,
          endFreq: 40,
          duration: 0.45,
          volume: 0.11,
          noiseFreq: 680,
          noiseVol: 0.045,
        });
        tone(146.83, 138.59, 0.42, 'sawtooth', 0.028, 0.03, 0.03);
        break;
      case 'night_lock_investigate':
        this.haptic(14);
        tone(329.63, 329.63, 0.28, 'sine', 0.045, 0, 0.01);
        tone(493.88, 523.25, 0.34, 'triangle', 0.038, 0.07, 0.015);
        break;
      case 'night_lock_protect':
        this.haptic(14);
        tone(293.66, 293.66, 0.38, 'sine', 0.045, 0, 0.04);
        tone(440, 440, 0.42, 'sine', 0.036, 0.08, 0.04);
        break;
      case 'night_whisper':
        tone(520, 440, 0.09, 'sine', 0.026, 0, 0.008);
        break;
      case 'victory':
        tone(293.66, 293.66, 0.35, 'triangle', 0.07, 0);
        tone(369.99, 369.99, 0.35, 'triangle', 0.07, 0.12);
        tone(440, 440, 0.45, 'triangle', 0.08, 0.24);
        tone(587.33, 587.33, 0.65, 'sine', 0.085, 0.36);
        break;
      case 'defeat':
        tone(246, 220, 0.4, 'sawtooth', 0.045, 0);
        tone(196, 174, 0.5, 'triangle', 0.06, 0.18);
        tone(146.83, 110, 0.75, 'sine', 0.07, 0.36);
        break;
      case 'error':
        this.haptic(20);
        tone(175, 130, 0.16, 'square', 0.05);
        break;
    }
  }
}

export const audioEngine = new NoirAudioEngine();

// Auto-register public/audio/mafia-theme.mp3 for the lobby soundtrack only when present
// in the project at build time, avoiding 404 console errors while seamlessly falling back
// to the procedural Web Audio noir score if absent or unplayable.
try {
  const bundledAudio =
    typeof import.meta !== 'undefined' &&
    typeof (import.meta as unknown as { glob?: (p: string) => Record<string, unknown> }).glob ===
      'function'
      ? (import.meta as unknown as { glob: (p: string) => Record<string, unknown> }).glob(
          '/public/audio/mafia-theme.mp3'
        )
      : {};
  if (Object.keys(bundledAudio).length > 0) {
    audioEngine.registerExternalTrack('lobby', '/audio/mafia-theme.mp3');
  }
} catch {
  // Ignore outside Vite bundler (e.g. Node unit tests)
}
