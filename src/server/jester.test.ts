import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MafiaGameEngine,
  buildRoleDeck,
  getRoleDistribution,
  roleToTeam,
  type CompletedMatchEvent,
} from './gameEngine.ts';
import { validateEnabledRolesInput } from './validation.ts';
import { InMemorySqlModelRepository } from './supabaseDb.ts';
import { resolveMusicTrack } from '../services/audio.ts';
import { MafiaError, type JesterVictoryPayload, type Role } from '../shared/types.ts';

function setupLobby(options: {
  playerCount?: number;
  jesterEnabled?: boolean;
  revealRoleOnDeath?: boolean;
} = {}) {
  const playerCount = options.playerCount ?? 5;
  let now = 1_700_000_000_000;
  const completed: CompletedMatchEvent[] = [];
  const engine = new MafiaGameEngine(
    {
      onMatchCompleted: (evt) => completed.push(evt),
    },
    {
      now: () => now,
      rng: () => 0.42,
    },
  );

  const userIds: string[] = [];
  for (let i = 1; i <= playerCount; i++) {
    const uid = `user-${i}`;
    userIds.push(uid);
    engine.upsertProfile(uid, `Player${i}`, (i - 1) % 12, false);
  }

  const room = engine.createRoom(userIds[0], {
    reveal_role_on_death: options.revealRoleOnDeath ?? true,
    enabled_roles:
      options.jesterEnabled !== undefined
        ? { jester: options.jesterEnabled }
        : undefined,
  });

  for (let i = 1; i < userIds.length; i++) {
    engine.joinRoom(userIds[i], room.code);
    engine.setReady(room.id, userIds[i], true);
  }

  return {
    engine,
    room,
    userIds,
    completed,
    advanceClock(ms: number) {
      now += ms;
    },
  };
}

function getPlayersByRole(
  engine: MafiaGameEngine,
  gameId: string,
  role: Role,
): string[] {
  const game = engine.games.get(gameId)!;
  return game.players
    .filter((p) => game.roles[p.user_id]?.role === role)
    .map((p) => p.user_id);
}

test('roleToTeam maps jester strictly to neutral alignment', () => {
  assert.equal(roleToTeam('jester'), 'neutral');
  assert.equal(roleToTeam('mafia'), 'mafia');
  assert.equal(roleToTeam('godfather'), 'mafia');
  assert.equal(roleToTeam('detective'), 'town');
  assert.equal(roleToTeam('doctor'), 'town');
  assert.equal(roleToTeam('civilian'), 'town');
});

test('validateEnabledRolesInput accepts boolean flags and rejects invalid input', () => {
  assert.equal(validateEnabledRolesInput(undefined), undefined);
  assert.deepEqual(validateEnabledRolesInput({ jester: true }), { jester: true });
  assert.deepEqual(validateEnabledRolesInput({ jester: false }), { jester: false });
  assert.throws(() => validateEnabledRolesInput('yes'), MafiaError);
  assert.throws(() => validateEnabledRolesInput({ jester: 'true' }), MafiaError);
  assert.throws(() => validateEnabledRolesInput({ jester: 1 }), MafiaError);
});

test('Jester defaults to disabled and is excluded from deck when OFF', () => {
  const { engine, room, userIds } = setupLobby({ playerCount: 6 });
  assert.equal(room.settings.enabled_roles.jester, false);

  const game = engine.startGame(room.id, userIds[0]);
  assert.equal(getPlayersByRole(engine, game.id, 'jester').length, 0);
});

test('Jester replaces exactly 1 Civilian across N = 5..15 without exceeding limits or Mafia balance', () => {
  for (let n = 5; n <= 15; n++) {
    const baseDist = getRoleDistribution(n);
    const jesterDist = getRoleDistribution(n, undefined, { jester: true });

    assert.equal(baseDist.jester, 0);
    assert.equal(jesterDist.jester, 1);
    assert.equal(jesterDist.civilian, baseDist.civilian - 1);
    assert.ok(jesterDist.civilian >= 1, `Expected >= 1 civilian for N=${n}`);
    assert.equal(jesterDist.mafia_team, baseDist.mafia_team);
    assert.equal(jesterDist.doctor, baseDist.doctor);
    assert.equal(jesterDist.detective, baseDist.detective);

    const deck = buildRoleDeck(n, undefined, { jester: true });
    assert.equal(deck.length, n);
    assert.equal(deck.filter((r) => r === 'jester').length, 1);
  }
});

test('updateRoomSettings preserves enabled_roles.jester when updating timer, reveal, or visibility', () => {
  const { engine, room, userIds } = setupLobby({ playerCount: 5, jesterEnabled: false });

  // Non-host cannot change enabled_roles
  assert.throws(
    () =>
      engine.updateRoomSettings(room.id, userIds[1], {
        enabled_roles: { jester: true },
      }),
    (err: unknown) => err instanceof MafiaError && err.code === 'NOT_HOST',
  );

  // Host enables Jester
  const s1 = engine.updateRoomSettings(room.id, userIds[0], {
    enabled_roles: { jester: true },
  });
  assert.equal(s1.enabled_roles.jester, true);

  // Updating other fields preserves Jester=true
  const s2 = engine.updateRoomSettings(room.id, userIds[0], { timer_preset: 'fast' });
  assert.equal(s2.enabled_roles.jester, true);
  assert.equal(s2.timer_preset, 'fast');

  const s3 = engine.updateRoomSettings(room.id, userIds[0], { visibility: 'public' });
  assert.equal(s3.enabled_roles.jester, true);

  const s4 = engine.updateRoomSettings(room.id, userIds[0], { reveal_role_on_death: false });
  assert.equal(s4.enabled_roles.jester, true);

  // Locked after game starts
  engine.startGame(room.id, userIds[0]);
  assert.throws(
    () =>
      engine.updateRoomSettings(room.id, userIds[0], {
        enabled_roles: { jester: false },
      }),
    (err: unknown) => err instanceof MafiaError && err.code === 'WRONG_PHASE',
  );
});

test('Jester sees neutral team, no teammates, no night action, and stays private to others', () => {
  const { engine, room, userIds } = setupLobby({ playerCount: 6, jesterEnabled: true });
  const game = engine.startGame(room.id, userIds[0]);
  const jesters = getPlayersByRole(engine, game.id, 'jester');
  assert.equal(jesters.length, 1);
  const jesterId = jesters[0];
  const otherId = userIds.find((id) => id !== jesterId)!;

  const jesterSnap = engine.getClientSnapshot(room.id, jesterId);
  assert.equal(jesterSnap.my_role?.role, 'jester');
  assert.equal(jesterSnap.my_role?.team, 'neutral');
  assert.deepEqual(jesterSnap.my_role?.teammates, []);

  // Other player must NOT see Jester's secret role
  const otherSnap = engine.getClientSnapshot(room.id, otherId);
  const jesterPublic = otherSnap.game?.players.find((p) => p.user_id === jesterId);
  assert.equal(jesterPublic?.revealed_role, null);

  // Move to night; Jester cannot perform any night action
  engine.advancePhase(game.id, { force: true });
  assert.equal(engine.games.get(game.id)!.phase, 'night');
  assert.throws(
    () => engine.submitNightAction(game.id, jesterId, 'kill', otherId),
    MafiaError,
  );
  assert.throws(
    () => engine.submitNightAction(game.id, jesterId, 'investigate', otherId),
    MafiaError,
  );
  assert.throws(
    () => engine.submitNightAction(game.id, jesterId, 'protect', otherId),
    MafiaError,
  );
});

test('Daytime vote elimination triggers individual Jester victory, emits event, continues main match, and isolates stats', async () => {
  const { engine, room, userIds, completed } = setupLobby({
    playerCount: 6,
    jesterEnabled: true,
  });
  const game = engine.startGame(room.id, userIds[0]);
  const jesterId = getPlayersByRole(engine, game.id, 'jester')[0];
  const mafiaId = game.players.find((p) => game.roles[p.user_id]?.team === 'mafia')!.user_id;
  const townIds = game.players
    .filter((p) => game.roles[p.user_id]?.team === 'town')
    .map((p) => p.user_id);

  // Skip through Night 1 cleanly -> Morning -> Discussion -> Voting
  engine.advancePhase(game.id, { force: true }); // role_reveal -> night
  engine.advancePhase(game.id, { force: true }); // night -> morning (no actions)
  engine.advancePhase(game.id, { force: true }); // morning -> discussion
  engine.advancePhase(game.id, { force: true }); // discussion -> voting

  // Everyone votes for the Jester
  for (const uid of userIds) {
    engine.castVote(game.id, uid, uid === jesterId ? null : jesterId);
  }

  assert.equal(game.phase, 'elimination');
  assert.equal(game.status, 'playing');
  assert.equal(game.jester_winner_user_id, jesterId);

  const jesterVictoryEvt = game.events.find((e) => e.type === 'jester_victory');
  assert.ok(jesterVictoryEvt, 'Expected jester_victory event');
  assert.equal((jesterVictoryEvt.payload as JesterVictoryPayload).user_id, jesterId);

  // Reconnection snapshot preserves jester_winner_user_id & revealed role
  const reconnectSnap = engine.getClientSnapshot(room.id, townIds[0]);
  assert.equal(reconnectSnap.game?.jester_winner_user_id, jesterId);
  const jesterEntry = reconnectSnap.game?.players.find((p) => p.user_id === jesterId);
  assert.equal(jesterEntry?.revealed_role, 'jester');

  // After elimination beat, main match CONTINUES to Night 2!
  engine.advancePhase(game.id, { force: true });
  assert.equal(game.status, 'playing');
  assert.equal(game.phase, 'night');
  assert.equal(game.day_number, 2);

  // Town votes out all Mafia -> Town wins main match
  const remainingMafia = game.players
    .filter((p) => p.is_alive && game.roles[p.user_id]?.team === 'mafia')
    .map((p) => p.user_id);

  for (const mId of remainingMafia) {
    engine.advancePhase(game.id, { force: true }); // night -> morning
    engine.advancePhase(game.id, { force: true }); // morning -> discussion
    engine.advancePhase(game.id, { force: true }); // discussion -> voting
    for (const p of game.players.filter((pl) => pl.is_alive)) {
      engine.castVote(game.id, p.user_id, p.user_id === mId ? null : mId);
    }
    engine.advancePhase(game.id, { force: true }); // elimination -> next or game_over
  }

  assert.equal(game.status, 'finished');
  assert.equal(game.winner, 'town');

  // Stats isolation: Jester got wins=1, wins_as_jester=1, wins_as_mafia=0, wins_as_town=0
  const jesterStats = engine.getPlayerStats(jesterId);
  assert.equal(jesterStats.games_played, 1);
  assert.equal(jesterStats.wins, 1);
  assert.equal(jesterStats.wins_as_jester, 1);
  assert.equal(jesterStats.wins_as_mafia, 0);
  assert.equal(jesterStats.wins_as_town, 0);

  const jesterHistory = engine.getPlayerHistory(jesterId);
  assert.equal(jesterHistory[0]?.role, 'jester');
  assert.equal(jesterHistory[0]?.team, 'neutral');
  assert.equal(jesterHistory[0]?.winner, 'town');
  assert.equal(jesterHistory[0]?.won, true);

  // Mafia lost, Town won
  assert.equal(engine.getPlayerStats(mafiaId).wins, 0);
  assert.equal(engine.getPlayerStats(townIds[0]).wins_as_town, 1);
  assert.equal(engine.getPlayerStats(townIds[0]).wins_as_jester, 0);

  // Audio track resolver gives winning Jester victory track even though winner='town'
  assert.equal(
    resolveMusicTrack({
      inRoom: true,
      gamePhase: 'game_over',
      winner: 'town',
      myTeam: 'neutral',
      didIWin: true,
    }),
    'victory',
  );

  // CompletedMatchEvent & SQL model repository persist cleanly & idempotently
  assert.equal(completed.length, 1);
  assert.equal(completed[0].jester_enabled, true);
  assert.equal(completed[0].jester_winner_user_id, jesterId);
  assert.equal(completed[0].jester_won, true);

  const repo = new InMemorySqlModelRepository();
  const r1 = await repo.recordCompletedMatch(completed[0]);
  assert.equal(r1.applied, true);
  const r2 = await repo.recordCompletedMatch(completed[0]);
  assert.equal(r2.alreadyRecorded, true);

  const bundle = await repo.getUserProfileAndStats(jesterId);
  assert.equal(bundle.stats.wins, 1);
  assert.equal(bundle.stats.wins_as_jester, 1);
  assert.equal(bundle.stats.wins_as_mafia, 0);
  assert.equal(bundle.stats.wins_as_town, 0);
  assert.equal(bundle.history[0]?.won, true);
  assert.equal(bundle.history[0]?.role, 'jester');
  assert.equal(bundle.history[0]?.team, 'neutral');
});

test('Night kill on Jester does NOT trigger Jester victory and obeys reveal_role_on_death', () => {
  const { engine, room, userIds } = setupLobby({
    playerCount: 5,
    jesterEnabled: true,
    revealRoleOnDeath: false,
  });
  const game = engine.startGame(room.id, userIds[0]);
  const jesterId = getPlayersByRole(engine, game.id, 'jester')[0];
  const mafiaId = game.players.find((p) => game.roles[p.user_id]?.team === 'mafia')!.user_id;

  engine.advancePhase(game.id, { force: true }); // role_reveal -> night
  engine.submitNightAction(game.id, mafiaId, 'kill', jesterId);
  engine.advancePhase(game.id, { force: true }); // resolve night

  assert.equal(game.players.find((p) => p.user_id === jesterId)?.is_alive, false);
  assert.equal(game.jester_winner_user_id, null);
  assert.equal(game.events.some((e) => e.type === 'jester_victory'), false);
  // Role stayed hidden because reveal_role_on_death is false
  assert.equal(game.players.find((p) => p.user_id === jesterId)?.revealed_role, null);
});

test('Tie vote and skipped vote do NOT trigger Jester victory', () => {
  const { engine, room, userIds } = setupLobby({ playerCount: 5, jesterEnabled: true });
  const game = engine.startGame(room.id, userIds[0]);
  const jesterId = getPlayersByRole(engine, game.id, 'jester')[0];
  const otherId = userIds.find((id) => id !== jesterId)!;

  // Day 1: tie (2 votes Jester, 2 votes other, 1 skip)
  engine.advancePhase(game.id, { force: true }); // night
  engine.advancePhase(game.id, { force: true }); // morning
  engine.advancePhase(game.id, { force: true }); // discussion
  engine.advancePhase(game.id, { force: true }); // voting
  const others = userIds.filter((id) => id !== jesterId);
  engine.castVote(game.id, others[0], jesterId);
  engine.castVote(game.id, others[1], jesterId);
  engine.castVote(game.id, others[2], otherId);
  engine.castVote(game.id, others[3], otherId);
  engine.castVote(game.id, jesterId, null);

  assert.equal(game.jester_winner_user_id, null);
  assert.equal(game.events.some((e) => e.type === 'jester_victory'), false);

  // Day 2: everyone skips
  engine.advancePhase(game.id, { force: true }); // elimination -> night
  engine.advancePhase(game.id, { force: true }); // night -> morning
  engine.advancePhase(game.id, { force: true }); // morning -> discussion
  engine.advancePhase(game.id, { force: true }); // discussion -> voting
  for (const uid of userIds) engine.castVote(game.id, uid, null);

  assert.equal(game.jester_winner_user_id, null);
  assert.equal(game.events.some((e) => e.type === 'jester_victory'), false);
});

test('AFK removal of Jester does NOT trigger Jester victory', () => {
  const { engine, room, userIds } = setupLobby({ playerCount: 5, jesterEnabled: true });
  const game = engine.startGame(room.id, userIds[0]);
  const jesterId = getPlayersByRole(engine, game.id, 'jester')[0];

  // Move out of role_reveal -> night first
  engine.advancePhase(game.id, { force: true }); // role_reveal -> night

  // Miss 3 daytime votes (everyone else votes skip so nobody dies by vote)
  for (let d = 0; d < 3; d++) {
    engine.advancePhase(game.id, { force: true }); // -> morning
    engine.advancePhase(game.id, { force: true }); // -> discussion
    engine.advancePhase(game.id, { force: true }); // -> voting
    for (const p of game.players.filter((pl) => pl.is_alive && pl.user_id !== jesterId)) {
      engine.castVote(game.id, p.user_id, null);
    }
    engine.advancePhase(game.id, { force: true }); // resolve voting (jester AFK++)
    if (d < 2) {
      engine.advancePhase(game.id, { force: true }); // elimination -> night
    }
  }

  const jesterPlayer = game.players.find((p) => p.user_id === jesterId)!;
  assert.equal(jesterPlayer.is_alive, false);
  assert.equal(game.jester_winner_user_id, null);
  assert.equal(game.events.some((e) => e.type === 'jester_victory'), false);
  const afkElim = game.events.find(
    (e) =>
      e.type === 'elimination' &&
      'reason' in e.payload &&
      e.payload.reason === 'afk_forfeit',
  );
  assert.ok(afkElim, 'Expected afk_forfeit elimination');
});

test('checkWinCondition excludes Jester from Town count and surviving Jester loses', () => {
  const { engine, room, userIds } = setupLobby({ playerCount: 5, jesterEnabled: true });
  const game = engine.startGame(room.id, userIds[0]);
  const jesterId = getPlayersByRole(engine, game.id, 'jester')[0];
  const mafiaId = game.players.find((p) => game.roles[p.user_id]?.team === 'mafia')!.user_id;
  const townIds = game.players
    .filter((p) => game.roles[p.user_id]?.team === 'town')
    .map((p) => p.user_id);

  // Eliminate Town until 1 Mafia, 1 Jester, 1 Town remain -> Mafia MUST win!
  for (const tId of townIds.slice(1)) {
    const p = game.players.find((pl) => pl.user_id === tId)!;
    p.is_alive = false;
  }
  assert.equal(engine.checkWinCondition(game), 'mafia');

  // If Mafia is dead and Jester + 1 Town remain -> Town wins!
  game.players.find((p) => p.user_id === mafiaId)!.is_alive = false;
  assert.equal(engine.checkWinCondition(game), 'town');

  // Let Mafia win via actual vote with Jester still alive -> Jester loses!
  game.players.find((p) => p.user_id === mafiaId)!.is_alive = true;
  game.players.find((p) => p.user_id === townIds[1])!.is_alive = true;
  engine.advancePhase(game.id, { force: true }); // night
  engine.advancePhase(game.id, { force: true }); // morning
  engine.advancePhase(game.id, { force: true }); // discussion
  engine.advancePhase(game.id, { force: true }); // voting
  // Vote out townIds[1] -> remaining alive: 1 Mafia, 1 Jester, 1 Town -> Mafia wins
  for (const p of game.players.filter((pl) => pl.is_alive)) {
    engine.castVote(game.id, p.user_id, p.user_id === townIds[1] ? null : townIds[1]);
  }
  engine.advancePhase(game.id, { force: true }); // elimination -> game_over

  assert.equal(game.status, 'finished');
  assert.equal(game.winner, 'mafia');
  assert.equal(game.jester_winner_user_id, null);
  assert.equal(engine.getPlayerStats(jesterId).wins, 0);
  assert.equal(engine.getPlayerStats(jesterId).wins_as_jester, 0);
  assert.equal(engine.getPlayerHistory(jesterId)[0]?.won, false);
  assert.equal(
    resolveMusicTrack({
      inRoom: true,
      gamePhase: 'game_over',
      winner: 'mafia',
      myTeam: 'neutral',
      didIWin: false,
    }),
    'defeat',
  );
});
