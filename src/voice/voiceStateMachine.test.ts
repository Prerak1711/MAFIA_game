import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampVoiceVolume,
  computeDesiredVoiceState,
  isEditableKeyboardTarget,
  resolveDeafenToggle,
  shouldAutoRetryDisconnect,
} from './voiceStateMachine.ts';
import { NoirAudioEngine } from '../services/audio.ts';
import { buildRoomSettings, type GamePublicState, type Room } from '../shared/types.ts';

function makeRoom(status: Room['status'] = 'lobby', voiceEpoch = 0): Room {
  return {
    id: 'r1',
    code: 'MAFIA1',
    host_user_id: 'u1',
    visibility: 'private',
    status,
    settings: buildRoomSettings('normal', true),
    created_at: '2026-01-01T00:00:00.000Z',
    active_game_id: status === 'lobby' ? null : 'g1',
    voice_epoch: voiceEpoch,
  };
}

function makeGame(phase: GamePublicState['phase'], isAlive = true): GamePublicState {
  return {
    id: 'g1',
    room_id: 'r1',
    phase,
    phase_ends_at: 2000,
    server_time: 1000,
    day_number: 1,
    status: phase === 'game_over' ? 'finished' : 'playing',
    winner: phase === 'game_over' ? 'town' : null,
    jester_winner_user_id: null,
    started_at: '2026-01-01T00:00:00.000Z',
    ended_at: null,
    players: [
      {
        game_id: 'g1',
        user_id: 'u1',
        username: 'Player1',
        avatar_id: 0,
        is_bot: false,
        seat: 1,
        is_alive: isAlive,
        is_connected: true,
        afk_count: 0,
        revealed_role: null,
        died_on_day: isAlive ? null : 1,
      },
    ],
    events: [],
    voted_count: 0,
    eligible_voters_count: 1,
    night_submitted_count: 0,
    night_eligible_count: 1,
    role_reveal_ready_user_ids: [],
    discussion_ready_user_ids: [],
  };
}

test('computeDesiredVoiceState keeps Morning, Discussion, Voting on one seamless revision', () => {
  const room = makeRoom('playing');
  const myRole = { game_id: 'g1', user_id: 'u1', role: 'civilian' as const, team: 'town' as const, teammates: [] };

  const morning = computeDesiredVoiceState({
    room,
    game: makeGame('morning', true),
    myRole,
    currentUserId: 'u1',
    isOnlineAuthenticated: true,
  });
  const discussion = computeDesiredVoiceState({
    room,
    game: makeGame('discussion', true),
    myRole,
    currentUserId: 'u1',
    isOnlineAuthenticated: true,
  });
  const voting = computeDesiredVoiceState({
    room,
    game: makeGame('voting', true),
    myRole,
    currentUserId: 'u1',
    isOnlineAuthenticated: true,
  });

  assert.equal(morning.expectedChannelKind, 'day_living');
  assert.equal(morning.revisionKey, discussion.revisionKey);
  assert.equal(discussion.revisionKey, voting.revisionKey);
});

test('computeDesiredVoiceState enforces silence on role_reveal, elimination, and non-Mafia night', () => {
  const room = makeRoom('playing');
  const townRole = { game_id: 'g1', user_id: 'u1', role: 'detective' as const, team: 'town' as const, teammates: [] };
  const mafiaRole = { game_id: 'g1', user_id: 'u1', role: 'mafia' as const, team: 'mafia' as const, teammates: [] };

  assert.equal(
    computeDesiredVoiceState({
      room,
      game: makeGame('role_reveal', true),
      myRole: mafiaRole,
      currentUserId: 'u1',
      isOnlineAuthenticated: true,
    }).shouldRequestToken,
    false
  );

  assert.equal(
    computeDesiredVoiceState({
      room,
      game: makeGame('elimination', true),
      myRole: townRole,
      currentUserId: 'u1',
      isOnlineAuthenticated: true,
    }).shouldRequestToken,
    false
  );

  assert.equal(
    computeDesiredVoiceState({
      room,
      game: makeGame('night', true),
      myRole: townRole,
      currentUserId: 'u1',
      isOnlineAuthenticated: true,
    }).shouldRequestToken,
    false
  );

  const mafiaNight = computeDesiredVoiceState({
    room,
    game: makeGame('night', true),
    myRole: mafiaRole,
    currentUserId: 'u1',
    isOnlineAuthenticated: true,
  });
  assert.equal(mafiaNight.shouldRequestToken, true);
  assert.equal(mafiaNight.expectedChannelKind, 'night_mafia');
});

test('computeDesiredVoiceState routes dead players to Shadow Lounge and disables offline solo mode', () => {
  const room = makeRoom('playing');
  const deadDay = computeDesiredVoiceState({
    room,
    game: makeGame('discussion', false),
    myRole: null,
    currentUserId: 'u1',
    isOnlineAuthenticated: true,
  });
  assert.equal(deadDay.shouldRequestToken, true);
  assert.equal(deadDay.expectedChannelKind, 'dead');

  const offline = computeDesiredVoiceState({
    room: makeRoom('lobby'),
    game: null,
    myRole: null,
    currentUserId: 'u1',
    isOnlineAuthenticated: false,
  });
  assert.equal(offline.shouldRequestToken, false);
});

test('deafen/mute coupling, duplicate-tab retry guard, PTT input guard, and volume clamp', () => {
  assert.deepEqual(resolveDeafenToggle({ isDeafened: false, isMicMuted: false }), {
    isDeafened: true,
    isMicMuted: true,
  });
  assert.deepEqual(resolveDeafenToggle({ isDeafened: true, isMicMuted: true }), {
    isDeafened: false,
    isMicMuted: true,
  });

  assert.equal(shouldAutoRetryDisconnect('DUPLICATE_IDENTITY'), false);
  assert.equal(shouldAutoRetryDisconnect('PARTICIPANT_REMOVED'), false);
  assert.equal(shouldAutoRetryDisconnect('ROOM_DELETED'), false);
  assert.equal(shouldAutoRetryDisconnect('SIGNAL_CLOSE'), true);

  assert.equal(isEditableKeyboardTarget({ tagName: 'INPUT' }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'textarea' }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'BUTTON' }), false);

  assert.equal(clampVoiceVolume(-0.4), 0);
  assert.equal(clampVoiceVolume(1.5), 1);
  assert.equal(clampVoiceVolume(Number.NaN), 0.85);
});

test('NoirAudioEngine smoothly ducks music multiplier during voice speech and restores cleanly', () => {
  const engine = new NoirAudioEngine();
  assert.equal(engine.getVoiceDuckMultiplier(), 1.0);
  engine.setVoiceDucking(true);
  assert.equal(engine.getVoiceDuckMultiplier(), 0.32);
  engine.setVoiceDucking(false);
  assert.equal(engine.getVoiceDuckMultiplier(), 1.0);
});
