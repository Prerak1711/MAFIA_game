import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MafiaGameEngine,
  ROOM_CODE_ALPHABET,
  getRoleDistribution,
  generateRoomCode,
  type InternalGame,
} from './gameEngine.ts';
import { MafiaError, type Role } from '../shared/types.ts';

function setupLobby(engine: MafiaGameEngine, count: number) {
  const userIds: string[] = [];
  for (let i = 1; i <= count; i++) {
    const id = `u-${i}`;
    engine.upsertProfile(id, `Player${i}`, i % 12);
    userIds.push(id);
  }
  const room = engine.createRoom(userIds[0], { timer_preset: 'fast' });
  for (let i = 1; i < count; i++) {
    engine.joinRoom(userIds[i], room.code);
    engine.setReady(room.id, userIds[i], true);
  }
  return { room, userIds };
}

function assignDeterministicRoles(game: InternalGame, roleMap: Record<string, Role>) {
  game.doctor_state = null;
  for (const [uid, role] of Object.entries(roleMap)) {
    const team = role === 'mafia' || role === 'godfather' ? 'mafia' : 'town';
    game.roles[uid] = { user_id: uid, role, team };
    if (role === 'doctor') {
      game.doctor_state = {
        doctor_id: uid,
        self_protect_used: false,
        last_protected_id: null,
      };
    }
  }
}

test('§5.1 role distribution matches blueprint table for every N from 5 to 15', () => {
  const expected: Record<number, [number, number, number, number, number]> = {
    // N: [mafia_team, godfather, detective, doctor, civilian]
    5: [1, 0, 1, 1, 2],
    6: [2, 1, 1, 1, 2],
    7: [2, 1, 1, 1, 3],
    8: [2, 1, 1, 1, 4],
    9: [3, 1, 1, 1, 4],
    10: [3, 1, 1, 1, 5],
    11: [3, 1, 1, 1, 6],
    12: [4, 1, 1, 1, 6],
    13: [4, 1, 1, 1, 7],
    14: [4, 1, 1, 1, 8],
    15: [5, 1, 1, 1, 8],
  };

  for (let n = 5; n <= 15; n++) {
    const dist = getRoleDistribution(n);
    const [mTeam, gf, det, doc, civ] = expected[n];
    assert.equal(dist.mafia_team, mTeam, `N=${n} mafia_team`);
    assert.equal(dist.godfather, gf, `N=${n} godfather`);
    assert.equal(dist.mafia, mTeam - gf, `N=${n} plain mafia`);
    assert.equal(dist.detective, det, `N=${n} detective`);
    assert.equal(dist.doctor, doc, `N=${n} doctor`);
    assert.equal(dist.civilian, civ, `N=${n} civilian`);
    assert.equal(dist.mafia_team + dist.detective + dist.doctor + dist.civilian, n);
  }

  assert.throws(() => getRoleDistribution(4), MafiaError);
  assert.throws(() => getRoleDistribution(16), MafiaError);
});

test('§5.7 room code uses unambiguous 6-char alphabet without 0/O/1/I', () => {
  for (let i = 0; i < 100; i++) {
    const code = generateRoomCode();
    assert.equal(code.length, 6);
    for (const ch of code) {
      assert.ok(ROOM_CODE_ALPHABET.includes(ch));
      assert.ok(!['0', 'O', '1', 'I'].includes(ch));
    }
  }
});

test('§5.6 host migration promotes oldest connected member when host leaves', () => {
  let t = 1000;
  const engine = new MafiaGameEngine({}, { now: () => (t += 100) });
  const { room, userIds } = setupLobby(engine, 5);
  assert.equal(room.host_user_id, userIds[0]);

  engine.leaveRoom(room.id, userIds[0]);
  assert.equal(engine.rooms.get(room.id)?.host_user_id, userIds[1]);
});

test('§5.3 night resolution: doctor save blocks kill silently, detective reads Godfather as not_mafia', () => {
  const engine = new MafiaGameEngine({}, { now: () => 10_000 });
  const { room, userIds } = setupLobby(engine, 6);
  const game = engine.startGame(room.id, userIds[0]);

  // u-1: godfather, u-2: mafia, u-3: detective, u-4: doctor, u-5: civilian, u-6: civilian
  assignDeterministicRoles(game, {
    'u-1': 'godfather',
    'u-2': 'mafia',
    'u-3': 'detective',
    'u-4': 'doctor',
    'u-5': 'civilian',
    'u-6': 'civilian',
  });

  engine.advancePhase(game.id, { force: true }); // role_reveal -> night
  assert.equal(game.phase, 'night');

  // Mafia cannot target fellow mafia
  assert.throws(
    () => engine.submitNightAction(game.id, 'u-2', 'kill', 'u-1'),
    (e: unknown) => e instanceof MafiaError && e.code === 'INVALID_TARGET'
  );

  // Godfather chooses u-5, plain Mafia chooses u-6 -> tie broken by Godfather (u-5)
  engine.submitNightAction(game.id, 'u-1', 'kill', 'u-5');
  engine.submitNightAction(game.id, 'u-2', 'kill', 'u-6');

  // Detective investigates Godfather -> must read 'not_mafia'
  engine.submitNightAction(game.id, 'u-3', 'investigate', 'u-1');

  // Doctor protects u-5 -> blocks Godfather's kill!
  engine.submitNightAction(game.id, 'u-4', 'protect', 'u-5');

  // All night actors submitted -> auto-resolved to morning
  assert.equal(game.phase, 'morning');
  const u5 = game.players.find((p) => p.user_id === 'u-5')!;
  assert.equal(u5.is_alive, true, 'Doctor save keeps u-5 alive');

  const nightEvent = game.events.find((e) => e.type === 'night_result')!;
  assert.deepEqual(nightEvent.payload, { died_user_id: null, revealed_role: null });

  // Detective sees own private result ('not_mafia' for Godfather)
  const detSnap = engine.getClientSnapshot(room.id, 'u-3');
  assert.equal(detSnap.private_results.length, 1);
  assert.equal(detSnap.private_results[0].payload.target_user_id, 'u-1');
  assert.equal(detSnap.private_results[0].payload.result, 'not_mafia');

  // Other players NEVER see Detective's private result
  const civSnap = engine.getClientSnapshot(room.id, 'u-5');
  assert.equal(civSnap.private_results.length, 0);
  assert.equal(civSnap.my_role?.teammates.length, 0);

  // Mafia sees fellow Mafia teammate only
  const mafiaSnap = engine.getClientSnapshot(room.id, 'u-2');
  assert.equal(mafiaSnap.my_role?.teammates.length, 1);
  assert.equal(mafiaSnap.my_role?.teammates[0].user_id, 'u-1');
});

test('§5.3 doctor cannot protect same target consecutively or self-protect twice', () => {
  const engine = new MafiaGameEngine({}, { now: () => 20_000 });
  const { room, userIds } = setupLobby(engine, 5);
  const game = engine.startGame(room.id, userIds[0]);

  assignDeterministicRoles(game, {
    'u-1': 'mafia',
    'u-2': 'detective',
    'u-3': 'doctor',
    'u-4': 'civilian',
    'u-5': 'civilian',
  });

  // Night 1: Doctor protects self (u-3), Detective investigates plain Mafia (u-1 -> 'mafia')
  engine.advancePhase(game.id, { force: true }); // -> night
  engine.submitNightAction(game.id, 'u-1', 'kill', 'u-3');
  engine.submitNightAction(game.id, 'u-2', 'investigate', 'u-1');
  engine.submitNightAction(game.id, 'u-3', 'protect', 'u-3');

  assert.equal(game.phase, 'morning');
  const detSnap = engine.getClientSnapshot(room.id, 'u-2');
  assert.equal(detSnap.private_results[0].payload.result, 'mafia');

  // Move to Night 2 (morning -> discussion -> voting -> skip -> elimination -> night)
  engine.advancePhase(game.id, { force: true }); // -> discussion
  engine.advancePhase(game.id, { force: true }); // -> voting
  for (const id of userIds) engine.castVote(game.id, id, null); // all skip -> elimination
  assert.equal(game.phase, 'elimination');
  engine.advancePhase(game.id, { force: true }); // -> night 2
  assert.equal(game.phase, 'night');
  assert.equal(game.day_number, 2);

  // Night 2: Doctor cannot self-protect again
  assert.throws(
    () => engine.submitNightAction(game.id, 'u-3', 'protect', 'u-3'),
    (e: unknown) => e instanceof MafiaError && e.code === 'INVALID_TARGET'
  );

  // Protect u-4 on Night 2
  engine.submitNightAction(game.id, 'u-3', 'protect', 'u-4');
  engine.submitNightAction(game.id, 'u-1', 'kill', 'u-4');
  engine.submitNightAction(game.id, 'u-2', 'investigate', 'u-5');
  assert.equal(game.phase, 'morning');

  // Move to Night 3
  engine.advancePhase(game.id, { force: true }); // discussion
  engine.advancePhase(game.id, { force: true }); // voting
  for (const id of userIds) engine.castVote(game.id, id, null);
  engine.advancePhase(game.id, { force: true }); // night 3
  assert.equal(game.day_number, 3);

  // Night 3: Doctor cannot protect u-4 two consecutive nights
  assert.throws(
    () => engine.submitNightAction(game.id, 'u-3', 'protect', 'u-4'),
    (e: unknown) => e instanceof MafiaError && e.code === 'INVALID_TARGET'
  );
});

test('§5.4 & §5.5 voting ties skip elimination, strict plurality eliminates and triggers Town/Mafia win', () => {
  const engine = new MafiaGameEngine({}, { now: () => 30_000 });
  const { room, userIds } = setupLobby(engine, 5);
  const game = engine.startGame(room.id, userIds[0]);

  assignDeterministicRoles(game, {
    'u-1': 'mafia',
    'u-2': 'detective',
    'u-3': 'doctor',
    'u-4': 'civilian',
    'u-5': 'civilian',
  });

  // Skip to voting Day 1
  engine.advancePhase(game.id, { force: true }); // night
  engine.advancePhase(game.id, { force: true }); // morning (no kill)
  engine.advancePhase(game.id, { force: true }); // discussion
  engine.advancePhase(game.id, { force: true }); // voting

  // Tie vote: 2 for u-1, 2 for u-4, 1 skip -> nobody eliminated
  engine.castVote(game.id, 'u-1', 'u-4');
  engine.castVote(game.id, 'u-2', 'u-1');
  engine.castVote(game.id, 'u-3', 'u-1');
  engine.castVote(game.id, 'u-4', 'u-4');
  engine.castVote(game.id, 'u-5', null);

  assert.equal(game.phase, 'elimination');
  const tieEvent = game.events.find((e) => e.type === 'elimination')!;
  assert.deepEqual(tieEvent.payload, {
    eliminated_user_id: null,
    revealed_role: null,
    reason: 'none',
  });

  // Day 2: Strict plurality eliminates sole Mafia (u-1) -> Town wins!
  engine.advancePhase(game.id, { force: true }); // night 2
  engine.advancePhase(game.id, { force: true }); // morning 2
  engine.advancePhase(game.id, { force: true }); // discussion 2
  engine.advancePhase(game.id, { force: true }); // voting 2

  // Changing vote works without duplicates
  engine.castVote(game.id, 'u-2', 'u-4');
  engine.castVote(game.id, 'u-2', 'u-1');
  engine.castVote(game.id, 'u-3', 'u-1');
  engine.castVote(game.id, 'u-4', 'u-1');
  engine.castVote(game.id, 'u-5', null);
  engine.castVote(game.id, 'u-1', 'u-2');

  assert.equal(game.phase, 'elimination');
  engine.advancePhase(game.id, { force: true }); // triggers win check -> game_over
  assert.equal(game.phase, 'game_over');
  assert.equal(game.winner, 'town');

  // Verify stats & history were recorded
  const u2Stats = engine.getPlayerStats('u-2');
  assert.equal(u2Stats.games_played, 1);
  assert.equal(u2Stats.wins, 1);
  assert.equal(u2Stats.wins_as_town, 1);
  assert.equal(u2Stats.correct_votes, 1);
});

test('§5.5 Mafia wins when alive Mafia count >= alive non-Mafia count', () => {
  const engine = new MafiaGameEngine({}, { now: () => 40_000 });
  const { room, userIds } = setupLobby(engine, 6);
  const game = engine.startGame(room.id, userIds[0]);

  assignDeterministicRoles(game, {
    'u-1': 'godfather',
    'u-2': 'mafia',
    'u-3': 'detective',
    'u-4': 'doctor',
    'u-5': 'civilian',
    'u-6': 'civilian',
  });

  // Kill u-5 and u-6 -> leaves 2 Mafia vs 2 Town -> Mafia wins immediately!
  game.players.find((p) => p.user_id === 'u-5')!.is_alive = false;
  game.players.find((p) => p.user_id === 'u-6')!.is_alive = false;
  assert.equal(engine.checkWinCondition(game), 'mafia');
});

test('§6.1 secret chat RLS blocks civilians from reading Mafia chat and dead from posting in Day chat', () => {
  const engine = new MafiaGameEngine({}, { now: () => 50_000 });
  const { room, userIds } = setupLobby(engine, 6);
  const game = engine.startGame(room.id, userIds[0]);

  assignDeterministicRoles(game, {
    'u-1': 'godfather',
    'u-2': 'mafia',
    'u-3': 'detective',
    'u-4': 'doctor',
    'u-5': 'civilian',
    'u-6': 'civilian',
  });

  engine.advancePhase(game.id, { force: true }); // night
  engine.sendMessage(game.id, 'u-1', 'mafia', 'Strike u-5 silently');

  // Mafia teammate sees message; civilian does NOT
  const mafiaSnap = engine.getClientSnapshot(room.id, 'u-2');
  const civSnap = engine.getClientSnapshot(room.id, 'u-5');
  assert.equal(mafiaSnap.messages.length, 1);
  assert.equal(civSnap.messages.length, 0);

  // Civilian cannot post in mafia channel
  assert.throws(
    () => engine.sendMessage(game.id, 'u-5', 'mafia', 'I am sneaking in'),
    (e: unknown) => e instanceof MafiaError && e.code === 'INVALID_CHANNEL'
  );

  // Eliminate u-5, move to discussion -> dead player cannot post in day channel
  game.players.find((p) => p.user_id === 'u-5')!.is_alive = false;
  engine.advancePhase(game.id, { force: true }); // morning
  engine.advancePhase(game.id, { force: true }); // discussion
  assert.throws(
    () => engine.sendMessage(game.id, 'u-5', 'day', 'Ghosts cannot talk here'),
    (e: unknown) => e instanceof MafiaError && e.code === 'NOT_ALIVE'
  );
  // Dead player CAN post in dead channel; alive player cannot see dead channel
  engine.sendMessage(game.id, 'u-5', 'dead', 'Ghost chat');
  assert.equal(
    engine.getClientSnapshot(room.id, 'u-5').messages.some((m) => m.channel === 'dead'),
    true
  );
  assert.equal(
    engine.getClientSnapshot(room.id, 'u-3').messages.some((m) => m.channel === 'dead'),
    false
  );
});

test('Role reveal uses 15s timer, advances early once all connected humans acknowledge, and isolates secret roles', () => {
  const now = 60_000;
  const engine = new MafiaGameEngine({}, { now: () => now });
  engine.upsertProfile('h-1', 'HostOne', 0, false);
  engine.upsertProfile('h-2', 'HumanTwo', 1, false);
  engine.upsertProfile('b-1', 'BotOne', 2, true);
  engine.upsertProfile('b-2', 'BotTwo', 3, true);
  engine.upsertProfile('b-3', 'BotThree', 4, true);
  engine.upsertProfile('b-4', 'BotFour', 5, true);

  const room = engine.createRoom('h-1', { timer_preset: 'fast', reveal_role_on_death: true });
  for (const id of ['h-2', 'b-1', 'b-2', 'b-3', 'b-4']) {
    engine.joinRoom(id, room.code);
    engine.setReady(room.id, id, true);
  }

  const game = engine.startGame(room.id, 'h-1');
  assert.equal(game.phase, 'role_reveal');
  assert.equal(game.phase_ends_at, now + 15_000);

  assignDeterministicRoles(game, {
    'h-1': 'godfather',
    'h-2': 'detective',
    'b-1': 'mafia',
    'b-2': 'doctor',
    'b-3': 'civilian',
    'b-4': 'civilian',
  });

  // Strict privacy isolation: Detective never sees Godfather/Mafia roles; Godfather sees Mafia teammate only
  const hostSnap = engine.getClientSnapshot(room.id, 'h-1');
  const detSnap = engine.getClientSnapshot(room.id, 'h-2');
  assert.equal(hostSnap.my_role?.role, 'godfather');
  assert.equal(hostSnap.my_role?.teammates.length, 1);
  assert.equal(hostSnap.my_role?.teammates[0].user_id, 'b-1');
  assert.equal(detSnap.my_role?.role, 'detective');
  assert.equal(detSnap.my_role?.teammates.length, 0);
  assert.equal(detSnap.game?.players.every((p) => p.revealed_role === null), true);
  assert.equal(JSON.stringify(detSnap).includes('godfather'), false);

  // First human acknowledges (idempotent on double click) -> stays in role_reveal waiting for h-2
  engine.markRoleRevealReady(game.id, 'h-1');
  engine.markRoleRevealReady(game.id, 'h-1');
  assert.equal(game.phase, 'role_reveal');
  assert.deepEqual(engine.getClientSnapshot(room.id, 'h-2').game?.role_reveal_ready_user_ids, ['h-1']);

  // Second human acknowledges -> immediately transitions to night without waiting for bots
  engine.markRoleRevealReady(game.id, 'h-2');
  assert.equal(game.phase, 'night');

  // Calling markRoleRevealReady outside role_reveal throws WRONG_PHASE
  assert.throws(
    () => engine.markRoleRevealReady(game.id, 'h-1'),
    (e: unknown) => e instanceof MafiaError && e.code === 'WRONG_PHASE'
  );
});

test('Night action hard-lock rejects duplicate submissions per night, unlocks next night, and isolates night targets', () => {
  const engine = new MafiaGameEngine({}, { now: () => 70_000 });
  const { room, userIds } = setupLobby(engine, 6);
  const game = engine.startGame(room.id, userIds[0]);

  assignDeterministicRoles(game, {
    'u-1': 'godfather',
    'u-2': 'mafia',
    'u-3': 'detective',
    'u-4': 'doctor',
    'u-5': 'civilian',
    'u-6': 'civilian',
  });

  engine.advancePhase(game.id, { force: true }); // -> night 1
  assert.equal(game.phase, 'night');
  assert.equal(game.day_number, 1);

  // Godfather locks target u-5
  engine.submitNightAction(game.id, 'u-1', 'kill', 'u-5');
  assert.equal(engine.getClientSnapshot(room.id, 'u-1').my_night_target_id, 'u-5');

  // Second submission by Godfather on Night 1 MUST be rejected with ALREADY_SUBMITTED
  assert.throws(
    () => engine.submitNightAction(game.id, 'u-1', 'kill', 'u-6'),
    (e: unknown) => e instanceof MafiaError && e.code === 'ALREADY_SUBMITTED'
  );
  // Original locked target remains intact
  assert.equal(engine.getClientSnapshot(room.id, 'u-1').my_night_target_id, 'u-5');

  // Mafia ally sees Godfather's target consensus; Detective & Doctor see empty mafia_night_targets
  assert.deepEqual(engine.getClientSnapshot(room.id, 'u-2').mafia_night_targets, { 'u-1': 'u-5' });
  assert.deepEqual(engine.getClientSnapshot(room.id, 'u-3').mafia_night_targets, {});
  assert.deepEqual(engine.getClientSnapshot(room.id, 'u-4').mafia_night_targets, {});

  // Complete Night 1 (Doctor saves u-5 so everyone lives into Night 2)
  engine.submitNightAction(game.id, 'u-2', 'kill', 'u-5');
  engine.submitNightAction(game.id, 'u-3', 'investigate', 'u-2');
  engine.submitNightAction(game.id, 'u-4', 'protect', 'u-5');
  assert.equal(game.phase, 'morning');

  // Advance to Night 2
  engine.advancePhase(game.id, { force: true }); // discussion
  engine.advancePhase(game.id, { force: true }); // voting
  for (const id of userIds) engine.castVote(game.id, id, null); // skip
  engine.advancePhase(game.id, { force: true }); // night 2
  assert.equal(game.phase, 'night');
  assert.equal(game.day_number, 2);

  // Godfather can cleanly submit a new locked target on Night 2
  assert.equal(engine.getClientSnapshot(room.id, 'u-1').my_night_target_id, null);
  engine.submitNightAction(game.id, 'u-1', 'kill', 'u-6');
  assert.equal(engine.getClientSnapshot(room.id, 'u-1').my_night_target_id, 'u-6');

  // Detective sees Night 1 private dossier during Night 2; other roles still see empty private_results
  const detNight2 = engine.getClientSnapshot(room.id, 'u-3');
  assert.equal(detNight2.private_results.length, 1);
  assert.equal(detNight2.private_results[0].payload.target_user_id, 'u-2');
  assert.equal(detNight2.private_results[0].payload.result, 'mafia');
  assert.equal(engine.getClientSnapshot(room.id, 'u-1').private_results.length, 0);
  assert.equal(engine.getClientSnapshot(room.id, 'u-4').private_results.length, 0);
});


