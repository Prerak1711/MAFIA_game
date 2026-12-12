import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REVEAL_TIMING,
  advanceRevealState,
  computeResponsiveRevealCamera,
  createInitialRevealState,
  evaluateRevealKinematics,
  markStateAcknowledged,
  skipToFlip,
  toggleRoleConcealed,
} from './revealStateMachine.ts';
import { resolveRoleRevealTheme } from './roleRevealThemes.ts';

test('Standard reveal sequence progresses ENTERING -> SUSPENSE_SPIN -> FLIPPING -> REVEALED', () => {
  let state = createInitialRevealState({
    gameId: 'game-1',
    reducedMotion: false,
    remainingSeconds: 15,
    alreadyAcknowledged: false,
  });

  assert.equal(state.stage, 'ENTERING');

  // Step through ENTERING (0.65s) in realistic 50ms frames
  for (let i = 0; i < 14; i++) {
    state = advanceRevealState(state, 0.05);
  }
  assert.equal(state.stage, 'SUSPENSE_SPIN');

  // Step through SUSPENSE_SPIN (1.60s)
  for (let i = 0; i < 33; i++) {
    state = advanceRevealState(state, 0.05);
  }
  assert.equal(state.stage, 'FLIPPING');

  const midFlip = evaluateRevealKinematics(state, 0.56, false);
  assert.ok(midFlip.rotationY >= 0 && midFlip.rotationY <= Math.PI);

  // Step through FLIPPING (0.90s)
  for (let i = 0; i < 20; i++) {
    state = advanceRevealState(state, 0.05);
  }
  assert.equal(state.stage, 'REVEALED');

  const settled = evaluateRevealKinematics(state, 0.56, false);
  assert.equal(settled.rotationY, Math.PI);
  assert.equal(settled.roleAtmosphereMix, 1);
  assert.equal(settled.emblemEmergence, 1);
});

test('Tap-to-skip immediately jumps ENTERING or SUSPENSE_SPIN into FLIPPING without resetting REVEALED', () => {
  const entering = createInitialRevealState({
    gameId: 'game-2',
    reducedMotion: false,
    remainingSeconds: 15,
    alreadyAcknowledged: false,
  });

  const skipped = skipToFlip(entering);
  assert.equal(skipped.stage, 'FLIPPING');
  assert.equal(skipped.stageElapsed, 0);

  // Skipping again after REVEALED is a no-op
  let revealed = skipped;
  for (let i = 0; i < Math.ceil(REVEAL_TIMING.FLIP_DURATION / 0.05) + 2; i++) {
    revealed = advanceRevealState(revealed, 0.05);
  }
  assert.equal(revealed.stage, 'REVEALED');
  assert.equal(skipToFlip(revealed).stage, 'REVEALED');
});

test('Reduced motion, late join (<4.5s), and already-acknowledged snapshots skip suspense animations', () => {
  const reduced = createInitialRevealState({
    gameId: 'g-rm',
    reducedMotion: true,
    remainingSeconds: 15,
    alreadyAcknowledged: false,
  });
  assert.equal(reduced.stage, 'REVEALED');

  const lateJoin = createInitialRevealState({
    gameId: 'g-late',
    reducedMotion: false,
    remainingSeconds: 3.2,
    alreadyAcknowledged: false,
  });
  assert.equal(lateJoin.stage, 'REVEALED');

  const acked = createInitialRevealState({
    gameId: 'g-ack',
    reducedMotion: false,
    remainingSeconds: 12,
    alreadyAcknowledged: true,
  });
  assert.equal(acked.stage, 'ACKNOWLEDGED');
});

test('Privacy conceal toggle masks card face without losing ACKNOWLEDGED status', () => {
  let state = createInitialRevealState({
    gameId: 'g-priv',
    reducedMotion: true,
    remainingSeconds: 15,
    alreadyAcknowledged: false,
  });
  state = markStateAcknowledged(state);
  assert.equal(state.stage, 'ACKNOWLEDGED');

  state = toggleRoleConcealed(state);
  assert.equal(state.concealed, true);
  assert.equal(state.stage, 'ACKNOWLEDGED');

  const concealedKinematics = evaluateRevealKinematics(state, 0.56, false);
  assert.equal(concealedKinematics.rotationY, 0);
  assert.equal(concealedKinematics.emblemEmergence, 0);
});

test('Role theme registry distinguishes Godfather from Mafia and supports dynamic future roles', () => {
  const godfather = resolveRoleRevealTheme('godfather');
  const mafia = resolveRoleRevealTheme('mafia');
  const detective = resolveRoleRevealTheme('detective');
  const doctor = resolveRoleRevealTheme('doctor');
  const civilian = resolveRoleRevealTheme('civilian');
  const futureRole = resolveRoleRevealTheme('shadow_broker');

  assert.equal(godfather.emblem, 'godfather_crown');
  assert.equal(mafia.emblem, 'mafia_dagger');
  assert.notEqual(godfather.frameColor, mafia.frameColor);
  assert.equal(detective.emblem, 'detective_lens');
  assert.equal(doctor.emblem, 'doctor_shield');
  assert.equal(civilian.emblem, 'civilian_lantern');

  assert.equal(futureRole.label, 'Shadow Broker');
  assert.equal(futureRole.emblem, 'generic_sigil');
  assert.ok(futureRole.keyLightColor.startsWith('#'));

  // Portrait mobile camera pulls further back & lifts card above bottom panel
  const mobileCam = computeResponsiveRevealCamera(390 / 844);
  const desktopCam = computeResponsiveRevealCamera(1440 / 900);
  assert.ok(mobileCam.baseZ > desktopCam.baseZ);
  assert.ok(mobileCam.cardRestY > desktopCam.cardRestY);
});
