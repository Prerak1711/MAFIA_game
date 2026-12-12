import test from 'node:test';
import assert from 'node:assert/strict';
import { NoirAudioEngine, getVotingTickSoundKind } from './audio.ts';

function createMockAudioContext() {
  const counts = {
    oscillators: 0,
    bufferSources: 0,
    filters: 0,
    gains: 0,
    buffersCreated: 0,
  };

  const makeParam = () => ({
    setValueAtTime: () => {},
    linearRampToValueAtTime: () => {},
    exponentialRampToValueAtTime: () => {},
  });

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
        disconnect: () => {},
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

test('NoirAudioEngine synthesizes voting ticks and elimination drums and caches noise buffer', () => {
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

test('NoirAudioEngine respects soundEnabled: false without scheduling audio nodes', () => {
  const { ctx, counts } = createMockAudioContext();
  const engine = new NoirAudioEngine(ctx);
  engine.configure({ soundEnabled: false, musicEnabled: false, hapticsEnabled: false });

  engine.play('vote_tick');
  engine.play('vote_tick_urgent');
  engine.play('elimination_drumroll');
  engine.play('elimination_drum');

  assert.equal(counts.oscillators, 0);
  assert.equal(counts.bufferSources, 0);
});
