import test from 'node:test';
import assert from 'node:assert/strict';
import type { ClientGameSnapshot, GamePlayerPublic } from '../shared/types.ts';
import {
  FALLEN_SPECTATOR_CONFIG,
  buildDoctorRuleHint,
  evaluateNightTargets,
  resolveNightRoleConfig,
} from './nightRoleRegistry.ts';

function makePlayers(): GamePlayerPublic[] {
  return [
    { game_id: 'g-1', user_id: 'u-1', username: 'DonVito', avatar_id: 0, is_bot: false, seat: 1, is_alive: true, is_connected: true, afk_count: 0, revealed_role: null, died_on_day: null },
    { game_id: 'g-1', user_id: 'u-2', username: 'Silvio', avatar_id: 1, is_bot: true, seat: 2, is_alive: true, is_connected: true, afk_count: 0, revealed_role: null, died_on_day: null },
    { game_id: 'g-1', user_id: 'u-3', username: 'Marlowe', avatar_id: 2, is_bot: true, seat: 3, is_alive: true, is_connected: true, afk_count: 0, revealed_role: null, died_on_day: null },
    { game_id: 'g-1', user_id: 'u-4', username: 'DrHale', avatar_id: 3, is_bot: true, seat: 4, is_alive: true, is_connected: true, afk_count: 0, revealed_role: null, died_on_day: null },
    { game_id: 'g-1', user_id: 'u-5', username: 'Clara', avatar_id: 4, is_bot: true, seat: 5, is_alive: true, is_connected: true, afk_count: 0, revealed_role: null, died_on_day: null },
    { game_id: 'g-1', user_id: 'u-6', username: 'Fallen', avatar_id: 5, is_bot: true, seat: 6, is_alive: false, is_connected: true, afk_count: 0, revealed_role: 'civilian', died_on_day: 1 },
  ];
}

function makeSnapshot(overrides: Partial<ClientGameSnapshot> = {}): ClientGameSnapshot {
  return {
    room: null,
    members: [],
    game: {
      id: 'g-1',
      room_id: 'r-1',
      phase: 'night',
      day_number: 2,
      phase_ends_at: Date.now() + 30_000,
      server_time: Date.now(),
      status: 'playing',
      winner: null,
      jester_winner_user_id: null,
      started_at: new Date().toISOString(),
      ended_at: null,
      players: makePlayers(),
      events: [],
      voted_count: 0,
      eligible_voters_count: 5,
      night_submitted_count: 1,
      night_eligible_count: 4,
      role_reveal_ready_user_ids: [],
      discussion_ready_user_ids: [],
    },
    my_role: null,
    my_night_target_id: null,
    mafia_night_targets: {},
    my_vote_target_id: undefined,
    private_results: [],
    messages: [],
    ...overrides,
  };
}

test('Godfather & Mafia exclude self and teammates while surfacing live Syndicate votes', () => {
  const snap = makeSnapshot({
    my_role: {
      game_id: 'g-1',
      user_id: 'u-1',
      role: 'godfather',
      team: 'mafia',
      teammates: [{ user_id: 'u-2', username: 'Silvio', role: 'mafia' }],
    },
    mafia_night_targets: { 'u-2': 'u-5' },
  });

  const cfg = resolveNightRoleConfig('godfather', true);
  assert.equal(cfg.actionKind, 'kill');
  assert.equal(cfg.drawerKind, 'mafia');

  const options = evaluateNightTargets(snap, 'u-1');
  // Only 5 living players appear (u-6 is dead)
  assert.equal(options.length, 5);
  assert.equal(options.find((o) => o.player.user_id === 'u-1')?.eligible, false);
  assert.equal(options.find((o) => o.player.user_id === 'u-2')?.eligible, false);
  assert.equal(options.find((o) => o.player.user_id === 'u-2')?.isMafiaAlly, true);
  assert.equal(options.find((o) => o.player.user_id === 'u-5')?.eligible, true);
  assert.equal(options.find((o) => o.player.user_id === 'u-5')?.allyVoters[0].username, 'Silvio');
});

test('Detective excludes self and uses Case Dossier drawer', () => {
  const snap = makeSnapshot({
    my_role: { game_id: 'g-1', user_id: 'u-3', role: 'detective', team: 'town', teammates: [] },
  });
  const cfg = resolveNightRoleConfig('detective', true);
  assert.equal(cfg.actionKind, 'investigate');
  assert.equal(cfg.drawerKind, 'dossier');

  const options = evaluateNightTargets(snap, 'u-3');
  assert.equal(options.find((o) => o.player.user_id === 'u-3')?.eligible, false);
  assert.equal(options.find((o) => o.player.user_id === 'u-1')?.eligible, true);
});

test('Doctor strictly forbids self-protection and enforces last_protected_id constraint', () => {
  const snap = makeSnapshot({
    my_role: {
      game_id: 'g-1',
      user_id: 'u-4',
      role: 'doctor',
      team: 'town',
      teammates: [],
      doctor_constraints: {
        can_self_protect: false,
        last_protected_id: 'u-5',
      },
    },
  });

  const options = evaluateNightTargets(snap, 'u-4');
  assert.equal(options.find((o) => o.player.user_id === 'u-4')?.eligible, false);
  assert.equal(options.find((o) => o.player.user_id === 'u-4')?.disabledReason, 'Cannot protect yourself');
  assert.equal(options.find((o) => o.player.user_id === 'u-5')?.eligible, false);
  assert.equal(options.find((o) => o.player.user_id === 'u-5')?.disabledReason, 'Protected last night');
  assert.equal(options.find((o) => o.player.user_id === 'u-3')?.eligible, true);

  const hint = buildDoctorRuleHint(snap);
  assert.ok(hint?.includes('Cannot protect yourself'));
  assert.ok(hint?.includes('Clara'));
});

test('Fallen players resolve to FALLEN_SPECTATOR and unknown roles fall back safely to civilian', () => {
  assert.equal(resolveNightRoleConfig('godfather', false), FALLEN_SPECTATOR_CONFIG);
  assert.equal(resolveNightRoleConfig('unknown_future_role', true).actionKind, null);
});
