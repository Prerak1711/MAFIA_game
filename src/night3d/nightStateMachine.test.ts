import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NIGHT_ENTRY_DURATION_SEC,
  advanceNightEntry,
  beginNightSubmit,
  createInitialNightMachine,
  getNightEntryProgress,
  handleNightSubmitError,
  selectNightTarget,
  syncNightFromSnapshot,
} from './nightStateMachine.ts';

test('Night state machine enters via ENTERING curtain sweep and settles into ACTIVE_SELECTION', () => {
  let state = createInitialNightMachine({
    gameId: 'g-1',
    dayNumber: 1,
    isAlive: true,
    actionKind: 'kill',
    serverLockedTargetId: null,
    elapsedNightSec: 0.2,
    reducedMotion: false,
  });

  assert.equal(state.stage, 'ENTERING');
  assert.equal(getNightEntryProgress(state), 0);

  state = advanceNightEntry(state, 0.2, {
    isAlive: true,
    actionKind: 'kill',
    serverLockedTargetId: null,
  });
  assert.equal(state.stage, 'ENTERING');
  assert.ok(getNightEntryProgress(state) > 0 && getNightEntryProgress(state) < 1);

  for (let i = 0; i < 8; i++) {
    state = advanceNightEntry(state, 0.25, {
      isAlive: true,
      actionKind: 'kill',
      serverLockedTargetId: null,
    });
  }
  assert.equal(state.stage, 'ACTIVE_SELECTION');
  assert.equal(getNightEntryProgress(state), 1);
  assert.equal(state.entryElapsedSec, NIGHT_ENTRY_DURATION_SEC);
});

test('Night state machine skips entry sweep on reconnect, reduced motion, or pre-locked target', () => {
  const reconnected = createInitialNightMachine({
    gameId: 'g-1',
    dayNumber: 1,
    isAlive: true,
    actionKind: 'investigate',
    serverLockedTargetId: 'u-4',
    elapsedNightSec: 0.5,
    reducedMotion: false,
  });
  assert.equal(reconnected.stage, 'LOCKED_WAITING');
  assert.equal(reconnected.lockedTargetId, 'u-4');

  const reduced = createInitialNightMachine({
    gameId: 'g-1',
    dayNumber: 1,
    isAlive: true,
    actionKind: null,
    serverLockedTargetId: null,
    elapsedNightSec: 0,
    reducedMotion: true,
  });
  assert.equal(reduced.stage, 'PASSIVE_WATCH');

  const midNight = createInitialNightMachine({
    gameId: 'g-1',
    dayNumber: 1,
    isAlive: false,
    actionKind: null,
    serverLockedTargetId: null,
    elapsedNightSec: 12,
    reducedMotion: false,
  });
  assert.equal(midNight.stage, 'FALLEN_SPECTATOR');
});

test('Hard-lock lifecycle prevents changing selection once locked and ignores same-night WS ticks', () => {
  let state = createInitialNightMachine({
    gameId: 'g-2',
    dayNumber: 1,
    isAlive: true,
    actionKind: 'protect',
    serverLockedTargetId: null,
    elapsedNightSec: 0,
    reducedMotion: true,
  });

  assert.equal(state.stage, 'ACTIVE_SELECTION');
  state = selectNightTarget(state, 'u-5');
  assert.equal(state.selectedTargetId, 'u-5');

  // WS snapshot ticks for same night do not reset stage or selection
  state = syncNightFromSnapshot(state, {
    gameId: 'g-2',
    dayNumber: 1,
    isAlive: true,
    actionKind: 'protect',
    serverLockedTargetId: null,
    elapsedNightSec: 10,
    reducedMotion: true,
    phaseIsNight: true,
    eligibleTargetIds: new Set(['u-3', 'u-5']),
  });
  assert.equal(state.stage, 'ACTIVE_SELECTION');
  assert.equal(state.selectedTargetId, 'u-5');

  // Begin submit -> SUBMITTING
  state = beginNightSubmit(state);
  assert.equal(state.stage, 'SUBMITTING');

  // Server confirms -> LOCKED_WAITING
  state = syncNightFromSnapshot(state, {
    gameId: 'g-2',
    dayNumber: 1,
    isAlive: true,
    actionKind: 'protect',
    serverLockedTargetId: 'u-5',
    elapsedNightSec: 11,
    reducedMotion: true,
    phaseIsNight: true,
    eligibleTargetIds: new Set(['u-3', 'u-5']),
  });
  assert.equal(state.stage, 'LOCKED_WAITING');
  assert.equal(state.lockedTargetId, 'u-5');

  // Attempt to change target while locked is a strict no-op
  const attempted = selectNightTarget(state, 'u-3');
  assert.equal(attempted.selectedTargetId, 'u-5');
  assert.equal(attempted.lockedTargetId, 'u-5');

  // Transition to Night 2 resets cleanly
  const night2 = syncNightFromSnapshot(state, {
    gameId: 'g-2',
    dayNumber: 2,
    isAlive: true,
    actionKind: 'protect',
    serverLockedTargetId: null,
    elapsedNightSec: 0,
    reducedMotion: false,
    phaseIsNight: true,
    eligibleTargetIds: new Set(['u-3']),
  });
  assert.equal(night2.sessionKey, 'g-2:2');
  assert.equal(night2.stage, 'ENTERING');
  assert.equal(night2.lockedTargetId, null);
});

test('Submit error recovers cleanly back to ACTIVE_SELECTION or syncs LOCKED_WAITING', () => {
  let state = createInitialNightMachine({
    gameId: 'g-3',
    dayNumber: 1,
    isAlive: true,
    actionKind: 'kill',
    serverLockedTargetId: null,
    elapsedNightSec: 5,
    reducedMotion: false,
  });

  state = selectNightTarget(state, 'u-2');
  state = beginNightSubmit(state);
  state = handleNightSubmitError(state, 'Rate limited', null);
  assert.equal(state.stage, 'ACTIVE_SELECTION');
  assert.equal(state.submitError, 'Rate limited');

  state = beginNightSubmit(state);
  state = handleNightSubmitError(state, 'Already locked', 'u-2');
  assert.equal(state.stage, 'LOCKED_WAITING');
  assert.equal(state.lockedTargetId, 'u-2');
});
