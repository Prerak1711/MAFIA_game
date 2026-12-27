import test from 'node:test';
import assert from 'node:assert/strict';
import { getLiveKitConfig, normalizeLiveKitUrls } from './voiceConfig.ts';
import {
  computeActiveVoiceScopeKeys,
  deriveOpaqueLiveKitRoomName,
  resolveVoiceAccess,
  type VoiceGameContext,
} from './voiceAccess.ts';
import { buildRoomSettings, type Room, type RoomMember } from '../shared/types.ts';

function makeRoom(overrides: Partial<Room> = {}): Room {
  return {
    id: 'room-1',
    code: 'ABCDEF',
    host_user_id: 'u_host',
    visibility: 'private',
    status: 'lobby',
    settings: buildRoomSettings('normal', true),
    created_at: '2026-01-01T00:00:00.000Z',
    active_game_id: null,
    voice_epoch: 0,
    ...overrides,
  };
}

function makeMembers(): RoomMember[] {
  const base = {
    room_id: 'room-1',
    avatar_id: 0,
    is_bot: false,
    is_ready: true,
    is_connected: true,
    last_seen: 1000,
    joined_at: 1000,
  };
  return [
    { ...base, user_id: 'u_godfather', username: 'Don' },
    { ...base, user_id: 'u_mafia', username: 'Capo' },
    { ...base, user_id: 'u_detective', username: 'Reed' },
    { ...base, user_id: 'u_doctor', username: 'Moreau' },
    { ...base, user_id: 'u_civ', username: 'Clara' },
    { ...base, user_id: 'u_dead', username: 'Ghost' },
    { ...base, user_id: 'bot_1', username: 'Bot1', is_bot: true },
  ];
}

function makeGame(phase: VoiceGameContext['phase']): VoiceGameContext {
  const players = [
    { user_id: 'u_godfather', username: 'Don', is_alive: true },
    { user_id: 'u_mafia', username: 'Capo', is_alive: true },
    { user_id: 'u_detective', username: 'Reed', is_alive: true },
    { user_id: 'u_doctor', username: 'Moreau', is_alive: true },
    { user_id: 'u_civ', username: 'Clara', is_alive: true },
    { user_id: 'u_dead', username: 'Ghost', is_alive: false },
  ].map((p, idx) => ({
    game_id: 'game-99',
    user_id: p.user_id,
    username: p.username,
    avatar_id: idx,
    is_bot: false,
    seat: idx + 1,
    is_alive: p.is_alive,
    is_connected: true,
    afk_count: 0,
    revealed_role: null,
    died_on_day: p.is_alive ? null : 1,
  }));

  return {
    id: 'game-99',
    room_id: 'room-1',
    phase,
    day_number: 2,
    status: phase === 'game_over' ? 'finished' : 'playing',
    players,
    roles: {
      u_godfather: { user_id: 'u_godfather', role: 'godfather', team: 'mafia' },
      u_mafia: { user_id: 'u_mafia', role: 'mafia', team: 'mafia' },
      u_detective: { user_id: 'u_detective', role: 'detective', team: 'town' },
      u_doctor: { user_id: 'u_doctor', role: 'doctor', team: 'town' },
      u_civ: { user_id: 'u_civ', role: 'civilian', team: 'town' },
      u_dead: { user_id: 'u_dead', role: 'civilian', team: 'town' },
    },
  };
}

test('normalizeLiveKitUrls normalizes wss/https URLs and rejects invalid protocols', () => {
  const norm = normalizeLiveKitUrls('wss://demo.livekit.cloud/');
  assert.deepEqual(norm, {
    wsUrl: 'wss://demo.livekit.cloud',
    httpUrl: 'https://demo.livekit.cloud',
  });
  assert.equal(normalizeLiveKitUrls('ftp://bad.host'), null);
  assert.equal(normalizeLiveKitUrls(''), null);
});

test('getLiveKitConfig gracefully returns null when credentials absent or disabled', () => {
  assert.equal(getLiveKitConfig({}), null);
  assert.equal(
    getLiveKitConfig({
      LIVEKIT_URL: 'wss://demo.livekit.cloud',
      LIVEKIT_API_KEY: 'key',
      LIVEKIT_API_SECRET: 'secret',
      VOICE_CHAT_ENABLED: 'false',
    }),
    null
  );
  const cfg = getLiveKitConfig({
    LIVEKIT_URL: 'wss://demo.livekit.cloud',
    LIVEKIT_API_KEY: 'API123',
    LIVEKIT_API_SECRET: 'SECRET456',
  });
  assert.ok(cfg);
  assert.equal(cfg.httpUrl, 'https://demo.livekit.cloud');
  assert.equal(cfg.roomHmacSecret, 'SECRET456');
});

test('deriveOpaqueLiveKitRoomName produces unguessable opaque names with no plaintext role leakage', () => {
  const secret = 'test-hmac-secret-32-bytes';
  const mafiaRoom = deriveOpaqueLiveKitRoomName('game:game-99:d2:mafia', secret);
  const dayRoom = deriveOpaqueLiveKitRoomName('game:game-99:d2:day', secret);
  assert.match(mafiaRoom, /^mf_[a-f0-9]{24}$/);
  assert.ok(!mafiaRoom.includes('mafia'));
  assert.ok(!mafiaRoom.includes('game-99'));
  assert.notEqual(mafiaRoom, dayRoom);
  assert.equal(mafiaRoom, deriveOpaqueLiveKitRoomName('game:game-99:d2:mafia', secret));
});

test('resolveVoiceAccess grants Lobby voice to all human members and denies bots/outsiders', () => {
  const room = makeRoom({ status: 'lobby', voice_epoch: 1 });
  const members = makeMembers();

  const civ = resolveVoiceAccess({ room, members, game: null, userId: 'u_civ' });
  assert.equal(civ.allowed, true);
  assert.equal(civ.channelKind, 'lobby');
  assert.equal(civ.roomScopeKey, 'lobby:room-1:1');

  const bot = resolveVoiceAccess({ room, members, game: null, userId: 'bot_1' });
  assert.equal(bot.allowed, false);
  assert.equal(bot.reason, 'BOT_NOT_ALLOWED');

  const outsider = resolveVoiceAccess({ room, members, game: null, userId: 'u_outsider' });
  assert.equal(outsider.allowed, false);
  assert.equal(outsider.reason, 'NOT_IN_ROOM');
});

test('resolveVoiceAccess enforces absolute silence during role_reveal and elimination', () => {
  const room = makeRoom({ status: 'playing', active_game_id: 'game-99' });
  const members = makeMembers();

  for (const phase of ['role_reveal', 'elimination'] as const) {
    const game = makeGame(phase);
    for (const uid of ['u_godfather', 'u_mafia', 'u_detective', 'u_doctor', 'u_civ', 'u_dead']) {
      const res = resolveVoiceAccess({ room, members, game, userId: uid });
      assert.equal(res.allowed, false, `${uid} must be silent during ${phase}`);
      assert.equal(res.channelKind, 'none');
      assert.equal(res.reason, 'PHASE_SILENT');
      assert.equal(res.roomScopeKey, null);
    }
    assert.deepEqual(computeActiveVoiceScopeKeys(room, game), []);
  }
});

test('resolveVoiceAccess isolates Mafia Night voice, Dead Lounge, and silences living Town at night', () => {
  const room = makeRoom({ status: 'playing', active_game_id: 'game-99' });
  const members = makeMembers();
  const game = makeGame('night');

  const gf = resolveVoiceAccess({ room, members, game, userId: 'u_godfather' });
  const mafia = resolveVoiceAccess({ room, members, game, userId: 'u_mafia' });
  assert.equal(gf.allowed, true);
  assert.equal(gf.channelKind, 'night_mafia');
  assert.equal(gf.roomScopeKey, mafia.roomScopeKey);

  // Detective, Doctor, Civilian are silenced identically (zero role leakage)
  for (const townUid of ['u_detective', 'u_doctor', 'u_civ']) {
    const res = resolveVoiceAccess({ room, members, game, userId: townUid });
    assert.equal(res.allowed, false);
    assert.equal(res.reason, 'PHASE_SILENT');
    assert.equal(res.roomScopeKey, null);
  }

  // Dead player gets isolated Shadow Lounge distinct from Mafia
  const dead = resolveVoiceAccess({ room, members, game, userId: 'u_dead' });
  assert.equal(dead.allowed, true);
  assert.equal(dead.channelKind, 'dead');
  assert.notEqual(dead.roomScopeKey, gf.roomScopeKey);
});

test('resolveVoiceAccess separates living Town Square and Dead Shadow Lounge during Morning, Discussion, Voting', () => {
  const room = makeRoom({ status: 'playing', active_game_id: 'game-99' });
  const members = makeMembers();

  const livingScopes = new Set<string>();
  for (const phase of ['morning', 'discussion', 'voting'] as const) {
    const game = makeGame(phase);
    const living = resolveVoiceAccess({ room, members, game, userId: 'u_civ' });
    const mafiaLiving = resolveVoiceAccess({ room, members, game, userId: 'u_mafia' });
    const dead = resolveVoiceAccess({ room, members, game, userId: 'u_dead' });

    assert.equal(living.allowed, true);
    assert.equal(living.channelKind, 'day_living');
    assert.equal(living.roomScopeKey, mafiaLiving.roomScopeKey);
    livingScopes.add(living.roomScopeKey!);

    assert.equal(dead.allowed, true);
    assert.equal(dead.channelKind, 'dead');
    assert.notEqual(dead.roomScopeKey, living.roomScopeKey);
  }

  // Morning, Discussion, Voting share one seamless room scope per day
  assert.equal(livingScopes.size, 1);
});

test('resolveVoiceAccess reunites all living and dead players in Post-Match Lounge on game_over', () => {
  const room = makeRoom({ status: 'finished', active_game_id: 'game-99' });
  const members = makeMembers();
  const game = makeGame('game_over');

  const living = resolveVoiceAccess({ room, members, game, userId: 'u_civ' });
  const dead = resolveVoiceAccess({ room, members, game, userId: 'u_dead' });

  assert.equal(living.allowed, true);
  assert.equal(living.channelKind, 'post_game');
  assert.equal(dead.allowed, true);
  assert.equal(dead.channelKind, 'post_game');
  assert.equal(living.roomScopeKey, dead.roomScopeKey);
});
