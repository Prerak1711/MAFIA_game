import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PLAYERS,
  MIN_CITIZENS,
  MIN_PLAYERS,
  calculateCitizenCount,
  getDefaultRoleConfig,
  getRoleLimitsForPlayerCount,
  getRoleStepperBounds,
  validateRoleConfig,
} from './roleConfig';

test('getRoleLimitsForPlayerCount matches exact specification table for 5-15 players', () => {
  assert.equal(getRoleLimitsForPlayerCount(4), null);
  assert.equal(getRoleLimitsForPlayerCount(16), null);

  assert.deepEqual(getRoleLimitsForPlayerCount(5), {
    minMafia: 1,
    maxMafia: 1,
    minDoctors: 0,
    maxDoctors: 1,
    minDetectives: 0,
    maxDetectives: 1,
    minCitizens: MIN_CITIZENS,
  });

  for (const n of [6, 7]) {
    assert.deepEqual(getRoleLimitsForPlayerCount(n), {
      minMafia: 1,
      maxMafia: 2,
      minDoctors: 0,
      maxDoctors: 1,
      minDetectives: 0,
      maxDetectives: 1,
      minCitizens: MIN_CITIZENS,
    });
  }

  for (const n of [8, 9, 10]) {
    assert.deepEqual(getRoleLimitsForPlayerCount(n), {
      minMafia: 2,
      maxMafia: 3,
      minDoctors: 0,
      maxDoctors: 2,
      minDetectives: 0,
      maxDetectives: 1,
      minCitizens: MIN_CITIZENS,
    });
  }

  for (const n of [11, 12]) {
    assert.deepEqual(getRoleLimitsForPlayerCount(n), {
      minMafia: 3,
      maxMafia: 3,
      minDoctors: 0,
      maxDoctors: 2,
      minDetectives: 0,
      maxDetectives: 1,
      minCitizens: MIN_CITIZENS,
    });
  }

  for (const n of [13, 14, 15]) {
    assert.deepEqual(getRoleLimitsForPlayerCount(n), {
      minMafia: 3,
      maxMafia: 4,
      minDoctors: 0,
      maxDoctors: 2,
      minDetectives: 0,
      maxDetectives: 2,
      minCitizens: MIN_CITIZENS,
    });
  }
});

test('getDefaultRoleConfig produces strictly valid configurations for every player count 5..15', () => {
  for (let n = MIN_PLAYERS; n <= MAX_PLAYERS; n += 1) {
    const config = getDefaultRoleConfig(n);
    const result = validateRoleConfig(n, config);
    assert.equal(result.valid, true, `Default config for ${n} players failed: ${result.errors.join(', ')}`);
    assert.ok(result.citizens >= MIN_CITIZENS);
  }
});

test('validateRoleConfig accepts all specification valid matrix configurations', () => {
  const validCases = [
    { players: 5, config: { mafia: 1, doctor: 1, detective: 1 }, expectedCitizens: 2 },
    { players: 6, config: { mafia: 2, doctor: 1, detective: 1 }, expectedCitizens: 2 },
    { players: 8, config: { mafia: 2, doctor: 2, detective: 1 }, expectedCitizens: 3 },
    { players: 10, config: { mafia: 3, doctor: 2, detective: 1 }, expectedCitizens: 4 },
    { players: 12, config: { mafia: 3, doctor: 2, detective: 1 }, expectedCitizens: 6 },
    { players: 15, config: { mafia: 4, doctor: 2, detective: 2 }, expectedCitizens: 7 },
    { players: 5, config: { mafia: 1, doctor: 0, detective: 0 }, expectedCitizens: 4 },
  ];

  for (const item of validCases) {
    const res = validateRoleConfig(item.players, item.config);
    assert.equal(res.valid, true, `Expected valid for ${item.players}P: ${res.errors.join(', ')}`);
    assert.equal(res.citizens, item.expectedCitizens);
    assert.equal(calculateCitizenCount(item.players, item.config), item.expectedCitizens);
  }
});

test('validateRoleConfig rejects invalid configurations with clear error messages', () => {
  // Too few players
  assert.equal(validateRoleConfig(4, { mafia: 1, doctor: 1, detective: 1 }).valid, false);
  // Too many players
  assert.equal(validateRoleConfig(16, { mafia: 4, doctor: 2, detective: 2 }).valid, false);
  // Zero mafia
  assert.equal(validateRoleConfig(6, { mafia: 0, doctor: 1, detective: 1 }).valid, false);
  // Below minMafia for 8 players
  const belowMinMafia = validateRoleConfig(8, { mafia: 1, doctor: 1, detective: 1 });
  assert.equal(belowMinMafia.valid, false);
  assert.match(belowMinMafia.errors[0], /Minimum 2 Mafia/i);
  // Above maxMafia for 5 players
  assert.equal(validateRoleConfig(5, { mafia: 2, doctor: 0, detective: 0 }).valid, false);
  // Above maxDoctors for 7 players
  assert.equal(validateRoleConfig(7, { mafia: 2, doctor: 2, detective: 1 }).valid, false);
  // Above maxDetectives for 12 players
  assert.equal(validateRoleConfig(12, { mafia: 3, doctor: 2, detective: 2 }).valid, false);
  // Fewer than 2 citizens remaining (e.g., 6P with 2M 1D 1Det = 2 citizens OK, but 5P with 2M 1D 1Det = 1 citizen)
  const lowCitizens = validateRoleConfig(5, { mafia: 2, doctor: 1, detective: 1 });
  assert.equal(lowCitizens.valid, false);
  assert.ok(lowCitizens.errors.some((e) => /At least 2 Citizens/i.test(e)));
  // Negative counts
  assert.equal(validateRoleConfig(8, { mafia: 2, doctor: -1, detective: 1 }).valid, false);
  // Non-integer counts
  assert.equal(validateRoleConfig(8, { mafia: 2.5, doctor: 1, detective: 1 }).valid, false);
});

test('validateRoleConfig allowUnderMinPlayers permits pre-configuring a waiting lobby', () => {
  const res = validateRoleConfig(3, { mafia: 1, doctor: 1, detective: 1 }, { allowUnderMinPlayers: true });
  assert.equal(res.valid, true);
  assert.equal(res.citizens, 2);

  const invalidWaiting = validateRoleConfig(3, { mafia: 2, doctor: 1, detective: 1 }, { allowUnderMinPlayers: true });
  assert.equal(invalidWaiting.valid, false);
});

test('getRoleStepperBounds disables increment when max or min-citizens cap is reached', () => {
  // 5P with 1M, 1Doc, 1Det -> 2 Citizens (at min citizens cap)
  const bounds5 = getRoleStepperBounds(5, { mafia: 1, doctor: 1, detective: 1 });
  assert.equal(bounds5.mafia.canIncrement, false);
  assert.equal(bounds5.mafia.canDecrement, false);
  assert.equal(bounds5.doctor.canIncrement, false);
  assert.equal(bounds5.doctor.canDecrement, true);
  assert.equal(bounds5.detective.canIncrement, false);
  assert.equal(bounds5.detective.canDecrement, true);

  // 8P with 1M (stale from 5P), 1Doc, 1Det -> 5 Citizens
  const bounds8Stale = getRoleStepperBounds(8, { mafia: 1, doctor: 1, detective: 1 });
  assert.equal(bounds8Stale.mafia.canIncrement, true);
  assert.equal(bounds8Stale.mafia.canDecrement, false);
  assert.equal(bounds8Stale.doctor.canIncrement, true);
  assert.equal(bounds8Stale.detective.canIncrement, false); // max 1 at 8P

  // 15P with 4M, 2Doc, 2Det -> 7 Citizens (all at max)
  const bounds15Max = getRoleStepperBounds(15, { mafia: 4, doctor: 2, detective: 2 });
  assert.equal(bounds15Max.mafia.canIncrement, false);
  assert.equal(bounds15Max.mafia.canDecrement, true);
  assert.equal(bounds15Max.doctor.canIncrement, false);
  assert.equal(bounds15Max.doctor.canDecrement, true);
  assert.equal(bounds15Max.detective.canIncrement, false);
  assert.equal(bounds15Max.detective.canDecrement, true);
});
