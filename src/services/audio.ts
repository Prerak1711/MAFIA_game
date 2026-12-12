export interface AudioSettings {
  soundEnabled: boolean;
  musicEnabled: boolean;
  hapticsEnabled: boolean;
}

export type SoundEffectKind =
  | 'click'
  | 'flip'
  | 'night'
  | 'morning'
  | 'vote'
  | 'vote_tick'
  | 'vote_tick_urgent'
  | 'eliminate'
  | 'elimination_drumroll'
  | 'elimination_drum'
  | 'victory'
  | 'defeat'
  | 'error';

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

export class NoirAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private settings: AudioSettings = {
    soundEnabled: true,
    musicEnabled: false,
    hapticsEnabled: true,
  };
  private droneGain: GainNode | null = null;
  private droneOsc: OscillatorNode | null = null;

  constructor(customContext?: AudioContext) {
    if (customContext) {
      this.ctx = customContext;
    }
  }

  configure(next: AudioSettings): void {
    this.settings = { ...next };
    if (next.musicEnabled) {
      this.startAmbient();
    } else {
      this.stopAmbient();
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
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
      gain.gain.linearRampToValueAtTime(volume, now + delay + Math.min(attack, duration * 0.4));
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
      // Resonant drum skin pitch drop
      tone(opts.startFreq, opts.endFreq, opts.duration, 'sine', opts.volume, delay, 0.006);
      // Warm harmonic drum body
      tone(
        opts.startFreq * 1.48,
        opts.endFreq * 1.32,
        opts.duration * 0.65,
        'triangle',
        opts.volume * 0.45,
        delay,
        0.005
      );
      // Mallet / snare skin transient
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
        tone(150, 92, 0.7, 'sine', 0.09);
        tone(220, 146, 0.65, 'triangle', 0.04, 0.1);
        break;
      case 'morning':
        tone(330, 440, 0.45, 'sine', 0.07);
        tone(494, 587, 0.5, 'sine', 0.05, 0.12);
        break;
      case 'vote':
        this.haptic(12);
        tone(210, 130, 0.12, 'triangle', 0.08);
        break;
      case 'vote_tick':
        // Crisp courtroom pocket-watch tick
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
        // Final-10s double-accent clock tick with tense low pulse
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
        // Accelerating 10-tap noir snare & timpani swell leading into the verdict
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
        // Heavy courtroom timpani + bass drum impact with dark reverberant tail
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
        // Secondary reverberant timpani strike for theatrical weight
        drumStrike({
          delay: 0.16,
          startFreq: 98,
          endFreq: 34,
          duration: 0.85,
          volume: 0.11,
          noiseFreq: 620,
          noiseVol: 0.05,
        });
        // Low ominous brass swell
        tone(110, 73, 0.68, 'sawtooth', 0.035, 0.04, 0.04);
        break;
      case 'victory':
        tone(262, 262, 0.35, 'triangle', 0.07, 0);
        tone(330, 330, 0.35, 'triangle', 0.07, 0.12);
        tone(392, 392, 0.45, 'triangle', 0.08, 0.24);
        tone(523, 523, 0.6, 'sine', 0.08, 0.36);
        break;
      case 'defeat':
        tone(246, 220, 0.4, 'sawtooth', 0.05, 0);
        tone(196, 174, 0.5, 'triangle', 0.06, 0.18);
        tone(146, 110, 0.7, 'sine', 0.07, 0.36);
        break;
      case 'error':
        this.haptic(20);
        tone(175, 130, 0.16, 'square', 0.05);
        break;
    }
  }

  private startAmbient(): void {
    if (this.droneOsc) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(65.4, ctx.currentTime);
      gain.gain.setValueAtTime(0.025, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      this.droneOsc = osc;
      this.droneGain = gain;
    } catch {
      // Ignore autoplay restrictions until user gesture
    }
  }

  private stopAmbient(): void {
    if (this.droneOsc) {
      try {
        this.droneOsc.stop();
        this.droneOsc.disconnect();
      } catch {
        // Ignore
      }
      this.droneOsc = null;
    }
    if (this.droneGain) {
      this.droneGain.disconnect();
      this.droneGain = null;
    }
  }
}

export const audioEngine = new NoirAudioEngine();
