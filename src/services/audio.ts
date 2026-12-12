export interface AudioSettings {
  soundEnabled: boolean;
  musicEnabled: boolean;
  hapticsEnabled: boolean;
}

class NoirAudioEngine {
  private ctx: AudioContext | null = null;
  private settings: AudioSettings = {
    soundEnabled: true,
    musicEnabled: false,
    hapticsEnabled: true,
  };
  private droneGain: GainNode | null = null;
  private droneOsc: OscillatorNode | null = null;

  configure(next: AudioSettings): void {
    this.settings = { ...next };
    if (next.musicEnabled) {
      this.startAmbient();
    } else {
      this.stopAmbient();
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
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

  play(
    kind: 'click' | 'flip' | 'night' | 'morning' | 'vote' | 'eliminate' | 'victory' | 'defeat' | 'error'
  ): void {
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
      delay = 0
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + delay);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + delay + duration);
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.linearRampToValueAtTime(volume, now + delay + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + duration + 0.02);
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
      case 'eliminate':
        this.haptic(25);
        tone(120, 58, 0.55, 'sawtooth', 0.07);
        tone(95, 48, 0.65, 'sine', 0.08, 0.08);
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
