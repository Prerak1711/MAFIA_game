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
  game.doctor_states = {};
  for (const [uid, role] of Object.entries(roleMap)) {
    const team = role === 'mafia' || role === 'godfather' ? 'mafia' : 'town';
    game.roles[uid] = { user_id: uid, role, team };
    if (role === 'doctor') {
      game.doctor_states[uid] = {
        doctor_id: uid,
        last_protected_id: null,
      };
    }
  }
}

test('§5.1 role distribution respects custom role configs and balanced defaults for 5..15 players', () => {
  // Default configs for all 5..15 must be valid and sum to N
  for (let n = 5; n <= 15; n++) {
    const dist = getRoleDistribution(n);
    assert.equal(dist.mafia_team + dist.detective + dist.doctor + dist.civilian, n);
    assert.ok(dist.civilian >= 2, `N=${n} must have >= 2 citizens`);
    assert.ok(dist.mafia_team * 2 < n, `N=${n} mafia must be < half`);
    assert.equal(dist.godfather, dist.mafia_team >= 2 ? 1 : 0);
  }

  // Explicit custom configurations from specification matrix
  assert.deepEqual(getRoleDistribution(8, { mafia: 2, doctor: 2, detective: 1 }), {
    mafia_team: 2,
    godfather: 1,
    mafia: 1,
    detective: 1,
    doctor: 2,
    jester: 0,
    civilian: 3,
  });
  assert.deepEqual(getRoleDistribution(15, { mafia: 4, doctor: 2, detective: 2 }), {
    mafia_team: 4,
    godfather: 1,
    mafia: 3,
    detective: 2,
    doctor: 2,
    jester: 0,
    civilian: 7,
  });

  assert.throws(() => getRoleDistribution(4), MafiaError);
  assert.throws(() => getRoleDistribution(16), MafiaError);
  assert.throws(
    () => getRoleDistribution(6, { mafia: 2, doctor: 2, detective: 1 }),
    (e: unknown) => e instanceof MafiaError && e.code === 'INVALID_ROLE_CONFIG',
  );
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

test('§5.3 doctor cannot ever self-protect and cannot protect same target two nights in a row', () => {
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

  // Night 1: Doctor self-protection MUST be forbidden even on Night 1
  engine.advancePhase(game.id, { force: true }); // -> night
  assert.throws(
    () => engine.submitNightAction(game.id, 'u-3', 'protect', 'u-3'),
    (e: unknown) => e instanceof MafiaError && e.code === 'INVALID_TARGET'
  );

  // Doctor protects u-4 on Night 1, blocking Mafia hit on u-4
  engine.submitNightAction(game.id, 'u-1', 'kill', 'u-4');
  engine.submitNightAction(game.id, 'u-2', 'investigate', 'u-1');
  engine.submitNightAction(game.id, 'u-3', 'protect', 'u-4');

  assert.equal(game.phase, 'morning');
  assert.equal(game.players.find((p) => p.user_id === 'u-4')?.is_alive, true);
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

  // Night 2: Doctor snapshot reflects can_self_protect: false and last_protected_id: u-4
  const docSnap = engine.getClientSnapshot(room.id, 'u-3');
  assert.deepEqual(docSnap.my_role?.doctor_constraints, {
    can_self_protect: false,
    last_protected_id: 'u-4',
  });

  // Night 2: Doctor still cannot self-protect AND cannot repeat u-4
  assert.throws(
    () => engine.submitNightAction(game.id, 'u-3', 'protect', 'u-3'),
    (e: unknown) => e instanceof MafiaError && e.code === 'INVALID_TARGET'
  );
  assert.throws(
    () => engine.submitNightAction(game.id, 'u-3', 'protect', 'u-4'),
    (e: unknown) => e instanceof MafiaError && e.code === 'INVALID_TARGET'
  );

  // Doctor skips Night 2 (force advance without Doctor submitting) -> clears consecutive lock
  engine.submitNightAction(game.id, 'u-1', 'kill', 'u-5');
  engine.submitNightAction(game.id, 'u-2', 'investigate', 'u-4');
  engine.advancePhase(game.id, { force: true }); // resolves Night 2 -> morning 2
  assert.equal(game.phase, 'morning');
  assert.equal(game.doctor_states['u-3'].last_protected_id, null);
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

test('Custom role config: host-only updates, player-count invalidation blocks start, timer patch preserves config', () => {
  let completedPayload: { mafia_count: number; doctor_count: number; detective_count: number } | null = null;
  const engine = new MafiaGameEngine(
    {
      onMatchCompleted: (evt) => {
        completedPayload = {
          mafia_count: evt.mafia_count,
          doctor_count: evt.doctor_count,
          detective_count: evt.detective_count,
        };
      },
    },
    { now: () => 80_000 },
  );
  const { room, userIds } = setupLobby(engine, 8);

  // Non-host cannot modify role configuration
  assert.throws(
    () =>
      engine.updateRoomSettings(room.id, userIds[1], {
        role_config: { mafia: 2, doctor: 2, detective: 1 },
      }),
    (e: unknown) => e instanceof MafiaError && e.code === 'NOT_HOST',
  );

  // Host configures 8P with 2 Mafia, 2 Doctors, 1 Detective (3 Citizens)
  engine.updateRoomSettings(room.id, userIds[0], {
    role_config: { mafia: 2, doctor: 2, detective: 1 },
  });

  // Changing timer_preset MUST preserve custom role_config
  engine.updateRoomSettings(room.id, userIds[0], { timer_preset: 'slow' });
  assert.deepEqual(room.settings.role_config, { mafia: 2, doctor: 2, detective: 1 });

  // Kick 2 players -> 6 players total -> 2 Doctors is now invalid for 6 players (max 1)
  engine.kickMember(room.id, userIds[0], userIds[7]);
  engine.kickMember(room.id, userIds[0], userIds[6]);
  assert.throws(
    () => engine.startGame(room.id, userIds[0]),
    (e: unknown) => e instanceof MafiaError && e.code === 'INVALID_ROLE_CONFIG',
  );

  // Re-add 2 players back to 8P and mark ready -> start succeeds with exact role counts
  engine.joinRoom(userIds[6], room.code);
  engine.setReady(room.id, userIds[6], true);
  engine.joinRoom(userIds[7], room.code);
  engine.setReady(room.id, userIds[7], true);

  const game = engine.startGame(room.id, userIds[0]);
  const counts = Object.values(game.roles).reduce<Record<string, number>>((acc, r) => {
    acc[r.role] = (acc[r.role] ?? 0) + 1;
    return acc;
  }, {});
  assert.equal((counts.godfather ?? 0) + (counts.mafia ?? 0), 2);
  assert.equal(counts.doctor, 2);
  assert.equal(counts.detective, 1);
  assert.equal(counts.civilian, 3);
  assert.equal(Object.keys(game.doctor_states).length, 2);

  // Role configuration is locked after match starts
  assert.throws(
    () =>
      engine.updateRoomSettings(room.id, userIds[0], {
        role_config: { mafia: 2, doctor: 1, detective: 1 },
      }),
    (e: unknown) => e instanceof MafiaError && e.code === 'WRONG_PHASE',
  );

  // Finish game to verify match completion emits role counts
  for (const p of game.players) {
    if (game.roles[p.user_id].team === 'mafia') p.is_alive = false;
  }
  engine.advancePhase(game.id, { force: true }); // role_reveal -> night
  engine.advancePhase(game.id, { force: true }); // night resolution -> win check -> game_over
  assert.equal(game.phase, 'game_over');
  assert.deepEqual(completedPayload, { mafia_count: 2, doctor_count: 2, detective_count: 1 });
});

test('Multi-Doctor (2 Doctors) & Multi-Detective (2 Detectives) resolve independently in one night', () => {
  const engine = new MafiaGameEngine({}, { now: () => 90_000 });
  const { room, userIds } = setupLobby(engine, 13);
  engine.updateRoomSettings(room.id, userIds[0], {
    role_config: { mafia: 3, doctor: 2, detective: 2 },
  });
  const game = engine.startGame(room.id, userIds[0]);

  assignDeterministicRoles(game, {
    'u-1': 'godfather',
    'u-2': 'mafia',
    'u-3': 'mafia',
    'u-4': 'doctor',
    'u-5': 'doctor',
    'u-6': 'detective',
    'u-7': 'detective',
    'u-8': 'civilian',
    'u-9': 'civilian',
    'u-10': 'civilian',
    'u-11': 'civilian',
    'u-12': 'civilian',
    'u-13': 'civilian',
  });

  engine.advancePhase(game.id, { force: true }); // -> night 1

  // Neither Doctor sees the other as a teammate
  assert.equal(engine.getClientSnapshot(room.id, 'u-4').my_role?.teammates.length, 0);
  assert.equal(engine.getClientSnapshot(room.id, 'u-5').my_role?.teammates.length, 0);

  // Mafia targets u-9; Doctor 1 protects u-8, Doctor 2 protects u-9 -> u-9 MUST survive!
  engine.submitNightAction(game.id, 'u-1', 'kill', 'u-9');
  engine.submitNightAction(game.id, 'u-2', 'kill', 'u-9');
  engine.submitNightAction(game.id, 'u-3', 'kill', 'u-9');
  engine.submitNightAction(game.id, 'u-4', 'protect', 'u-8');
  engine.submitNightAction(game.id, 'u-5', 'protect', 'u-9');
  // Both Detectives investigate different targets
  engine.submitNightAction(game.id, 'u-6', 'investigate', 'u-2'); // plain mafia -> mafia
  engine.submitNightAction(game.id, 'u-7', 'investigate', 'u-1'); // godfather -> not_mafia

  assert.equal(game.phase, 'morning');
  assert.equal(game.players.find((p) => p.user_id === 'u-9')?.is_alive, true);

  // Both Detectives receive only their own private result
  const det6 = engine.getClientSnapshot(room.id, 'u-6');
  const det7 = engine.getClientSnapshot(room.id, 'u-7');
  assert.equal(det6.private_results.length, 1);
  assert.equal(det6.private_results[0].payload.target_user_id, 'u-2');
  assert.equal(det6.private_results[0].payload.result, 'mafia');
  assert.equal(det7.private_results.length, 1);
  assert.equal(det7.private_results[0].payload.target_user_id, 'u-1');
  assert.equal(det7.private_results[0].payload.result, 'not_mafia');

  // Move to Night 2 and verify independent consecutive-night locks per Doctor
  engine.advancePhase(game.id, { force: true }); // discussion
  engine.advancePhase(game.id, { force: true }); // voting
  for (const id of userIds) engine.castVote(game.id, id, null);
  engine.advancePhase(game.id, { force: true }); // night 2

  // Doctor 1 (u-4) cannot repeat u-8, CAN protect u-9 (which Doctor 2 protected last night)
  assert.throws(
    () => engine.submitNightAction(game.id, 'u-4', 'protect', 'u-8'),
    (e: unknown) => e instanceof MafiaError && e.code === 'INVALID_TARGET',
  );
  // Doctor 2 (u-5) cannot repeat u-9, CAN protect u-8
  assert.throws(
    () => engine.submitNightAction(game.id, 'u-5', 'protect', 'u-9'),
    (e: unknown) => e instanceof MafiaError && e.code === 'INVALID_TARGET',
  );
  // Both Doctors can even protect the same player u-10 safely
  engine.submitNightAction(game.id, 'u-4', 'protect', 'u-10');
  engine.submitNightAction(game.id, 'u-5', 'protect', 'u-10');
  engine.submitNightAction(game.id, 'u-1', 'kill', 'u-10');
  engine.submitNightAction(game.id, 'u-2', 'kill', 'u-10');
  engine.submitNightAction(game.id, 'u-3', 'kill', 'u-10');
  engine.submitNightAction(game.id, 'u-6', 'investigate', 'u-8');
  engine.submitNightAction(game.id, 'u-7', 'investigate', 'u-9');

  assert.equal(game.phase, 'morning');
  assert.equal(game.players.find((p) => p.user_id === 'u-10')?.is_alive, true);

  // Dead Doctor cannot submit protect action
  engine.advancePhase(game.id, { force: true }); // discussion
  engine.advancePhase(game.id, { force: true }); // voting
  for (const id of userIds) engine.castVote(game.id, id, null);
  engine.advancePhase(game.id, { force: true }); // night 3
  game.players.find((p) => p.user_id === 'u-4')!.is_alive = false;
  assert.throws(
    () => engine.submitNightAction(game.id, 'u-4', 'protect', 'u-11'),
    (e: unknown) => e instanceof MafiaError && e.code === 'NOT_ALIVE',
  );
});



