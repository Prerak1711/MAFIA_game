import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_AUDIO_SETTINGS,
  NoirAudioEngine,
  clampVolume,
  getVotingTickSoundKind,
  resolveMusicTrack,
} from './audio.ts';

function createMockAudioContext() {
  const counts = {
    oscillators: 0,
    bufferSources: 0,
    filters: 0,
    gains: 0,
    buffersCreated: 0,
    disconnectedGains: 0,
  };

  const makeParam = () => {
    const param = {
      value: 1,
      setValueAtTime: (val: number) => {
        param.value = val;
      },
      linearRampToValueAtTime: (val: number) => {
        param.value = val;
      },
      exponentialRampToValueAtTime: (val: number) => {
        param.value = val;
      },
      cancelScheduledValues: () => {},
    };
    return param;
  };

  const ctx = {
    currentTime: 0,
    sampleRate: 44100,
    state: 'running',
    destination: {},
    resume: async () => {},
    createOscillator: () => {
      counts.oscillators++;
      return {
        type: 'sine',
        frequency: makeParam(),
        connect: () => {},
        start: () => {},
        stop: () => {},
        disconnect: () => {},
      };
    },
    createGain: () => {
      counts.gains++;
      return {
        gain: makeParam(),
        connect: () => {},
        disconnect: () => {
          counts.disconnectedGains++;
        },
      };
    },
    createBiquadFilter: () => {
      counts.filters++;
      return {
        type: 'bandpass',
        frequency: makeParam(),
        Q: makeParam(),
        connect: () => {},
      };
    },
    createBuffer: (_channels: number, length: number, sampleRate: number) => {
      counts.buffersCreated++;
      const data = new Float32Array(length);
      return {
        sampleRate,
        getChannelData: () => data,
      };
    },
    createBufferSource: () => {
      counts.bufferSources++;
      return {
        buffer: null,
        connect: () => {},
        start: () => {},
        stop: () => {},
      };
    },
  };

  return { ctx: ctx as unknown as AudioContext, counts };
}

test('getVotingTickSoundKind maps countdown seconds to normal and urgent ticks', () => {
  assert.equal(getVotingTickSoundKind(25), null);
  assert.equal(getVotingTickSoundKind(16), null);
  assert.equal(getVotingTickSoundKind(15), 'vote_tick');
  assert.equal(getVotingTickSoundKind(11), 'vote_tick');
  assert.equal(getVotingTickSoundKind(10), 'vote_tick_urgent');
  assert.equal(getVotingTickSoundKind(1), 'vote_tick_urgent');
  assert.equal(getVotingTickSoundKind(0.2), 'vote_tick_urgent');
  assert.equal(getVotingTickSoundKind(0), null);
});

test('resolveMusicTrack maps every authoritative game state to the right soundtrack', () => {
  assert.equal(resolveMusicTrack({ inRoom: false, gamePhase: null }), 'menu');
  assert.equal(resolveMusicTrack({ inRoom: true, gamePhase: null }), 'lobby');
  assert.equal(resolveMusicTrack({ inRoom: true, gamePhase: 'lobby' }), 'lobby');
  assert.equal(resolveMusicTrack({ inRoom: true, gamePhase: 'role_reveal' }), 'night');
  assert.equal(resolveMusicTrack({ inRoom: true, gamePhase: 'night' }), 'night');
  assert.equal(resolveMusicTrack({ inRoom: true, gamePhase: 'morning' }), 'day');
  assert.equal(resolveMusicTrack({ inRoom: true, gamePhase: 'discussion' }), 'day');
  assert.equal(resolveMusicTrack({ inRoom: true, gamePhase: 'voting' }), 'voting');
  assert.equal(resolveMusicTrack({ inRoom: true, gamePhase: 'elimination' }), 'voting');
  assert.equal(
    resolveMusicTrack({
      inRoom: true,
      gamePhase: 'game_over',
      winner: 'town',
      myTeam: 'town',
    }),
    'victory'
  );
  assert.equal(
    resolveMusicTrack({
      inRoom: true,
      gamePhase: 'game_over',
      winner: 'mafia',
      myTeam: 'town',
    }),
    'defeat'
  );
});

test('clampVolume safely bounds valid and invalid volume values', () => {
  assert.equal(clampVolume(-0.4), 0);
  assert.equal(clampVolume(0.75), 0.75);
  assert.equal(clampVolume(2.5), 1);
  assert.equal(clampVolume(Number.NaN), DEFAULT_AUDIO_SETTINGS.musicVolume);
});

test('NoirAudioEngine synthesizes transition cues, voting ticks, and elimination drums with cached noise buffer', () => {
  const { ctx, counts } = createMockAudioContext();
  const engine = new NoirAudioEngine(ctx);

  engine.play('vote_tick');
  assert.equal(counts.oscillators, 1);
  assert.equal(counts.bufferSources, 1);
  assert.equal(counts.filters, 1);
  assert.equal(counts.buffersCreated, 1);

  engine.play('vote_tick_urgent');
  assert.ok(counts.oscillators >= 4);
  assert.equal(counts.bufferSources, 2);
  assert.equal(counts.buffersCreated, 1, 'noise buffer should be cached and reused');

  const beforeVotingStart = counts.oscillators;
  engine.play('voting_start');
  assert.ok(counts.oscillators - beforeVotingStart >= 4);

  const beforeDrumrollOsc = counts.oscillators;
  const beforeDrumrollNoise = counts.bufferSources;
  engine.play('elimination_drumroll');
  assert.equal(counts.oscillators - beforeDrumrollOsc, 10);
  assert.equal(counts.bufferSources - beforeDrumrollNoise, 10);

  const beforeDrumOsc = counts.oscillators;
  const beforeDrumNoise = counts.bufferSources;
  engine.play('elimination_drum');
  assert.equal(counts.oscillators - beforeDrumOsc, 5);
  assert.equal(counts.bufferSources - beforeDrumNoise, 2);
});

test('NoirAudioEngine switches phase tracks cleanly without overlap and respects mute/volume', () => {
  const { ctx, counts } = createMockAudioContext();
  const engine = new NoirAudioEngine(ctx);

  engine.setMusicTrack('menu');
  assert.equal(engine.getActiveTrack(), 'menu');
  assert.ok(counts.oscillators > 0, 'menu theme should schedule musical voices');

  engine.setMusicTrack('lobby');
  assert.equal(engine.getActiveTrack(), 'lobby');

  engine.setMusicTrack('night');
  assert.equal(engine.getActiveTrack(), 'night');

  engine.setMusicTrack('day');
  assert.equal(engine.getActiveTrack(), 'day');

  engine.setMusicTrack('voting');
  assert.equal(engine.getActiveTrack(), 'voting');

  engine.setMusicTrack('victory');
  assert.equal(engine.getActiveTrack(), 'victory');

  // Muting stops active music cleanly
  engine.configure({
    soundEnabled: true,
    musicEnabled: false,
    musicVolume: 0.55,
    hapticsEnabled: true,
  });
  assert.equal(engine.getActiveTrack(), null);

  // Unmuting resumes the desired track
  engine.configure({
    soundEnabled: true,
    musicEnabled: true,
    musicVolume: 0.8,
    hapticsEnabled: true,
  });
  assert.equal(engine.getActiveTrack(), 'victory');

  // Clean up any timers created by sequencer
  engine.stopMusic(0.01);
  assert.equal(engine.getActiveTrack(), null);
});

test('NoirAudioEngine respects autoplay gating before user gesture and soundEnabled: false', () => {
  const uninitialized = new NoirAudioEngine();
  assert.equal(uninitialized.isUnlocked(), false);
  uninitialized.setMusicTrack('night');
  assert.equal(uninitialized.getDesiredTrack(), 'night');
  assert.equal(uninitialized.getActiveTrack(), null);

  const { ctx, counts } = createMockAudioContext();
  const engine = new NoirAudioEngine(ctx);
  engine.configure({
    soundEnabled: false,
    musicEnabled: false,
    musicVolume: 0.55,
    hapticsEnabled: false,
  });

  engine.play('vote_tick');
  engine.play('vote_tick_urgent');
  engine.play('voting_start');
  engine.play('elimination_drumroll');
  engine.play('elimination_drum');

  assert.equal(counts.oscillators, 0);
  assert.equal(counts.bufferSources, 0);
});
