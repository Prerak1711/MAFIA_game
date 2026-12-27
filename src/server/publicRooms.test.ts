import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { MafiaGameEngine, MAX_PLAYERS, ROOM_EXPIRY_MS } from './gameEngine.ts';
import { createMafiaServer, type MafiaServerInstance } from './appFactory.ts';
import { AuthVerificationError, type TokenVerifier } from './firebaseAdmin.ts';
import {
  MafiaError,
  type ClientGameSnapshot,
  type PublicRoomSummary,
  type Room,
} from '../shared/types.ts';

function registerUsers(engine: MafiaGameEngine, prefix: string, count: number): string[] {
  const ids: string[] = [];
  for (let i = 1; i <= count; i++) {
    const uid = `${prefix}_${i}`;
    engine.upsertProfile(uid, `${prefix}${i}`, i % 12);
    ids.push(uid);
  }
  return ids;
}

const TOKENS: Record<string, { uid: string; email: string; name: string }> = {
  'tok-host-pub-0001': { uid: 'uid_host', email: 'host@private.test', name: 'AliceHost' },
  'tok-p2-pub-000002': { uid: 'uid_p2', email: 'p2@private.test', name: 'BobHost' },
  'tok-p3-pub-000003': { uid: 'uid_p3', email: 'p3@private.test', name: 'CarolPlayer' },
  'tok-p4-pub-000004': { uid: 'uid_p4', email: 'p4@private.test', name: 'DavePlayer' },
  'tok-p5-pub-000005': { uid: 'uid_p5', email: 'p5@private.test', name: 'EvePlayer' },
  'tok-p6-pub-000006': { uid: 'uid_p6', email: 'p6@private.test', name: 'FrankPlayer' },
  'tok-outsider-0007': { uid: 'uid_outsider', email: 'outsider@private.test', name: 'GraceScout' },
};

const mockVerifyToken: TokenVerifier = async (token: string) => {
  const entry = TOKENS[token];
  if (!entry) {
    throw new AuthVerificationError('INVALID_TOKEN', 'Invalid token', 401);
  }
  return {
    uid: entry.uid,
    email: entry.email,
    emailVerified: true,
    name: entry.name,
  };
};

async function startTestServer() {
  let now = 1_760_000_000_000;
  let rngStep = 0;
  const instance: MafiaServerInstance = await createMafiaServer({
    isProduction: false,
    mountFrontend: false,
    verifyToken: mockVerifyToken,
    now: () => now,
    rng: () => {
      rngStep = (rngStep + 1) % 97;
      return rngStep / 97;
    },
    enableTimers: false,
    rateLimitPolicies: {
      roomCreate: { windowMs: 60_000, maxPerUid: 100, maxPerIp: 200 },
      roomJoin: { windowMs: 60_000, maxPerUid: 100, maxPerIp: 200 },
      roomJoinFailed: { windowMs: 60_000, maxPerUid: 100, maxPerIp: 200 },
      roomBrowse: { windowMs: 60_000, maxPerUid: 100, maxPerIp: 200 },
      roomAdmin: { windowMs: 60_000, maxPerUid: 100, maxPerIp: 200 },
    },
  });

  await new Promise<void>((resolve) => {
    instance.server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = instance.server.address() as AddressInfo;
  return {
    instance,
    baseUrl: `http://127.0.0.1:${addr.port}`,
    advanceClock: (ms: number) => {
      now += ms;
    },
    close: () => instance.close(),
  };
}

async function apiJson<T = Record<string, unknown>>(
  baseUrl: string,
  path: string,
  opts: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; body: T }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const body = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, body };
}

test('default room visibility is private and public rooms appear with minimal safe DTO', () => {
  const now = 1_760_000_000_000;
  const engine = new MafiaGameEngine({}, { now: () => now });
  const [hostA, hostB] = registerUsers(engine, 'host', 2);

  const defaultPrivateRoom = engine.createRoom(hostA, { timer_preset: 'normal' });
  assert.equal(defaultPrivateRoom.visibility, 'private');

  const publicRoom = engine.createRoom(hostB, {
    timer_preset: 'fast',
    visibility: 'public',
  });
  assert.equal(publicRoom.visibility, 'public');

  const listed = engine.listPublicRooms();
  assert.equal(listed.length, 1);

  const summary = listed[0];
  assert.equal(summary.id, publicRoom.id);
  assert.equal(summary.host_username, 'host2');
  assert.equal(summary.player_count, 1);
  assert.equal(summary.max_players, MAX_PLAYERS);
  assert.equal(summary.available_seats, MAX_PLAYERS - 1);
  assert.equal(summary.timer_preset, 'fast');
  assert.equal(summary.visibility, 'public');

  // Strict privacy: DTO must NEVER include invite code, host UID, email, or secret data
  const rawKeys = Object.keys(summary).sort();
  assert.deepEqual(rawKeys, [
    'available_seats',
    'created_at',
    'host_username',
    'id',
    'max_players',
    'player_count',
    'timer_preset',
    'visibility',
  ]);
  assert.equal(JSON.stringify(summary).includes(publicRoom.code), false);
  assert.equal(JSON.stringify(summary).includes(hostB), false);
});

test('full, started, closed, expired, and disconnected-only rooms never appear in public list', () => {
  let now = 1_760_000_000_000;
  const engine = new MafiaGameEngine({}, { now: () => now, roomExpiryMs: ROOM_EXPIRY_MS });
  const users = registerUsers(engine, 'u', 30);

  // 1. Full public room (15/15)
  const fullRoom = engine.createRoom(users[0], { visibility: 'public' });
  for (let i = 1; i < MAX_PLAYERS; i++) {
    engine.joinPublicRoom(users[i], fullRoom.id);
  }
  assert.equal(engine.listPublicRooms().some((r) => r.id === fullRoom.id), false);

  // 2. Started public room
  const startedRoom = engine.createRoom(users[15], { visibility: 'public' });
  for (let i = 16; i <= 19; i++) {
    engine.joinPublicRoom(users[i], startedRoom.id);
    engine.setReady(startedRoom.id, users[i], true);
  }
  assert.equal(engine.listPublicRooms().some((r) => r.id === startedRoom.id), true);
  engine.startGame(startedRoom.id, users[15]);
  assert.equal(engine.listPublicRooms().some((r) => r.id === startedRoom.id), false);

  // 3. Closed public room (host leaves when alone)
  const closedRoom = engine.createRoom(users[20], { visibility: 'public' });
  assert.equal(engine.listPublicRooms().some((r) => r.id === closedRoom.id), true);
  engine.leaveRoom(closedRoom.id, users[20]);
  assert.equal(engine.listPublicRooms().some((r) => r.id === closedRoom.id), false);

  // 4. Disconnected-only public room (no active human)
  const inactiveRoom = engine.createRoom(users[21], { visibility: 'public' });
  assert.equal(engine.listPublicRooms().some((r) => r.id === inactiveRoom.id), true);
  engine.heartbeat(inactiveRoom.id, users[21], false);
  assert.equal(engine.listPublicRooms().some((r) => r.id === inactiveRoom.id), false);
  // Reconnecting restores visibility
  engine.heartbeat(inactiveRoom.id, users[21], true);
  assert.equal(engine.listPublicRooms().some((r) => r.id === inactiveRoom.id), true);

  // 5. Expired public room
  now += ROOM_EXPIRY_MS + 1000;
  assert.equal(engine.listPublicRooms().some((r) => r.id === inactiveRoom.id), false);
  engine.tick();
  assert.equal(engine.rooms.has(inactiveRoom.id), false);
});

test('public rooms can be joined without a code while private room IDs are rejected uniformly', () => {
  const engine = new MafiaGameEngine();
  const [hostPub, hostPriv, joiner] = registerUsers(engine, 'p', 3);

  const publicRoom = engine.createRoom(hostPub, { visibility: 'public' });
  const privateRoom = engine.createRoom(hostPriv, { visibility: 'private' });

  // Joining private room via public room ID MUST throw ROOM_NOT_FOUND
  assert.throws(
    () => engine.joinPublicRoom(joiner, privateRoom.id),
    (e: unknown) => e instanceof MafiaError && e.code === 'ROOM_NOT_FOUND'
  );

  // Joining unknown ID throws the same uniform ROOM_NOT_FOUND
  assert.throws(
    () => engine.joinPublicRoom(joiner, 'missing-room-id'),
    (e: unknown) => e instanceof MafiaError && e.code === 'ROOM_NOT_FOUND'
  );

  // Joining public room by ID succeeds without needing its invite code
  const joined = engine.joinPublicRoom(joiner, publicRoom.id);
  assert.equal(joined.id, publicRoom.id);
  assert.equal(engine.listPublicRooms()[0].player_count, 2);
  assert.equal(engine.listPublicRooms()[0].available_seats, MAX_PLAYERS - 2);

  // Existing join-by-code still works for private rooms
  const joinedPrivate = engine.joinRoom(joiner, privateRoom.code);
  assert.equal(joinedPrivate.id, privateRoom.id);
});

test('last-seat capacity race is prevented and player counts update on join/leave/disconnect', () => {
  const engine = new MafiaGameEngine();
  const users = registerUsers(engine, 'r', 17);

  const room = engine.createRoom(users[0], { visibility: 'public' });
  for (let i = 1; i < MAX_PLAYERS - 1; i++) {
    engine.joinPublicRoom(users[i], room.id);
  }
  assert.equal(engine.listPublicRooms()[0].player_count, 14);
  assert.equal(engine.listPublicRooms()[0].available_seats, 1);

  // Two contenders race for the 15th seat synchronously
  const contenders = [users[14], users[15]];
  const outcomes = contenders.map((uid) => {
    try {
      engine.joinPublicRoom(uid, room.id);
      return { uid, ok: true as const };
    } catch (err) {
      return { uid, ok: false as const, code: err instanceof MafiaError ? err.code : 'ERR' };
    }
  });

  const winners = outcomes.filter((o) => o.ok);
  const losers = outcomes.filter((o) => !o.ok);
  assert.equal(winners.length, 1);
  assert.equal(losers.length, 1);
  assert.equal((losers[0] as { code: string }).code, 'ROOM_FULL');
  assert.equal((engine.roomMembers.get(room.id) ?? []).length, MAX_PLAYERS);
  assert.equal(engine.listPublicRooms().length, 0);

  // Leaving frees the seat and restores public listing with updated count
  engine.leaveRoom(room.id, winners[0].uid);
  const afterLeave = engine.listPublicRooms();
  assert.equal(afterLeave.length, 1);
  assert.equal(afterLeave[0].player_count, 14);
  assert.equal(afterLeave[0].available_seats, 1);
});

test('visibility changes require host authorization and are locked once a match starts', () => {
  const engine = new MafiaGameEngine();
  const users = registerUsers(engine, 'v', 5);
  const room = engine.createRoom(users[0], { visibility: 'private' });
  for (let i = 1; i < 5; i++) {
    engine.joinRoom(users[i], room.code);
    engine.setReady(room.id, users[i], true);
  }

  // Non-host cannot modify visibility
  assert.throws(
    () => engine.updateRoomVisibility(room.id, users[1], 'public'),
    (e: unknown) => e instanceof MafiaError && e.code === 'NOT_HOST'
  );
  assert.throws(
    () => engine.updateRoomSettings(room.id, users[1], { visibility: 'public' }),
    (e: unknown) => e instanceof MafiaError && e.code === 'NOT_HOST'
  );

  // Host toggles private -> public -> private -> public in lobby
  engine.updateRoomVisibility(room.id, users[0], 'public');
  assert.equal(engine.listPublicRooms().length, 1);
  engine.updateRoomVisibility(room.id, users[0], 'private');
  assert.equal(engine.listPublicRooms().length, 0);
  engine.updateRoomSettings(room.id, users[0], { visibility: 'public' });
  assert.equal(engine.listPublicRooms().length, 1);

  // Start match -> visibility locked & room disappears from public discovery
  engine.startGame(room.id, users[0]);
  assert.equal(engine.listPublicRooms().length, 0);
  assert.throws(
    () => engine.updateRoomVisibility(room.id, users[0], 'private'),
    (e: unknown) => e instanceof MafiaError && e.code === 'WRONG_PHASE'
  );
});

test('HTTP API enforces auth, minimal DTO, visibility authorization, and concurrent last-seat join safety', async () => {
  const { instance, baseUrl, close } = await startTestServer();
  try {
    // 1. Unauthenticated access to /api/rooms/public is rejected
    const unauth = await apiJson(baseUrl, '/api/rooms/public');
    assert.equal(unauth.status, 401);

    // 2. Create private room (default) and public room
    const privCreate = await apiJson<{ room: Room; snapshot: ClientGameSnapshot }>(
      baseUrl,
      '/api/rooms',
      {
        method: 'POST',
        token: 'tok-host-pub-0001',
        body: { timer_preset: 'normal', reveal_role_on_death: true },
      }
    );
    assert.equal(privCreate.status, 200);
    assert.equal(privCreate.body.room.visibility, 'private');

    const pubCreate = await apiJson<{ room: Room; snapshot: ClientGameSnapshot }>(
      baseUrl,
      '/api/rooms',
      {
        method: 'POST',
        token: 'tok-p2-pub-000002',
        body: { timer_preset: 'slow', reveal_role_on_death: true, visibility: 'public' },
      }
    );
    assert.equal(pubCreate.status, 200);
    assert.equal(pubCreate.body.room.visibility, 'public');

    // 3. Authenticated listing returns ONLY the public room without sensitive fields
    const listRes = await apiJson<{ rooms: PublicRoomSummary[]; server_time: number }>(
      baseUrl,
      '/api/rooms/public',
      { token: 'tok-outsider-0007' }
    );
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.rooms.length, 1);
    assert.equal(listRes.body.rooms[0].id, pubCreate.body.room.id);
    assert.equal(listRes.body.rooms[0].timer_preset, 'slow');
    const serialized = JSON.stringify(listRes.body.rooms[0]);
    assert.equal(serialized.includes(pubCreate.body.room.code), false);
    assert.equal(serialized.includes('uid_p2'), false);
    assert.equal(serialized.includes('p2@private.test'), false);

    // 4. Joining private room via public endpoint is always rejected (404)
    const joinPrivAsPub = await apiJson(
      baseUrl,
      `/api/rooms/${privCreate.body.room.id}/join-public`,
      { method: 'POST', token: 'tok-outsider-0007' }
    );
    assert.equal(joinPrivAsPub.status, 404);

    // 5. Joining private room via invitation code still works
    const joinPrivByCode = await apiJson<{ room: Room }>(baseUrl, '/api/rooms/join', {
      method: 'POST',
      token: 'tok-p3-pub-000003',
      body: { code: privCreate.body.room.code },
    });
    assert.equal(joinPrivByCode.status, 200);
    assert.equal(joinPrivByCode.body.room.id, privCreate.body.room.id);

    // 6. Unauthorized player cannot change room visibility (403)
    const unauthVis = await apiJson(
      baseUrl,
      `/api/rooms/${privCreate.body.room.id}/visibility`,
      {
        method: 'POST',
        token: 'tok-p3-pub-000003',
        body: { visibility: 'public' },
      }
    );
    assert.equal(unauthVis.status, 403);

    // 7. Invalid visibility payload is rejected (400)
    const invalidVis = await apiJson(
      baseUrl,
      `/api/rooms/${privCreate.body.room.id}/visibility`,
      {
        method: 'POST',
        token: 'tok-host-pub-0001',
        body: { visibility: 'friends_only' },
      }
    );
    assert.equal(invalidVis.status, 400);

    // 8. Fill public room to 14/15 and send two concurrent HTTP join-public requests for seat #15
    for (let i = 1; i <= 13; i++) {
      const botId = `bot_seat_${i}`;
      instance.engine.upsertProfile(botId, `Bot${i}`, i % 12, true);
      instance.engine.joinPublicRoom(botId, pubCreate.body.room.id);
    }

    const [raceA, raceB] = await Promise.all([
      apiJson(baseUrl, `/api/rooms/${pubCreate.body.room.id}/join-public`, {
        method: 'POST',
        token: 'tok-p4-pub-000004',
      }),
      apiJson(baseUrl, `/api/rooms/${pubCreate.body.room.id}/join-public`, {
        method: 'POST',
        token: 'tok-p5-pub-000005',
      }),
    ]);

    const statuses = [raceA.status, raceB.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409]);
    assert.equal(
      (instance.engine.roomMembers.get(pubCreate.body.room.id) ?? []).length,
      MAX_PLAYERS
    );

    // Full room must no longer appear in /api/rooms/public
    const afterFull = await apiJson<{ rooms: PublicRoomSummary[] }>(
      baseUrl,
      '/api/rooms/public',
      { token: 'tok-p6-pub-000006' }
    );
    assert.equal(afterFull.status, 200);
    assert.equal(afterFull.body.rooms.length, 0);

    // 9. Host toggles private room to public -> appears in discovery immediately
    const hostVis = await apiJson<{ room: Room }>(
      baseUrl,
      `/api/rooms/${privCreate.body.room.id}/visibility`,
      {
        method: 'POST',
        token: 'tok-host-pub-0001',
        body: { visibility: 'public' },
      }
    );
    assert.equal(hostVis.status, 200);
    assert.equal(hostVis.body.room.visibility, 'public');

    const afterToggle = await apiJson<{ rooms: PublicRoomSummary[] }>(
      baseUrl,
      '/api/rooms/public',
      { token: 'tok-p6-pub-000006' }
    );
    assert.equal(afterToggle.status, 200);
    assert.equal(afterToggle.body.rooms.length, 1);
    assert.equal(afterToggle.body.rooms[0].id, privCreate.body.room.id);
    assert.equal(afterToggle.body.rooms[0].player_count, 2);
  } finally {
    await close();
  }
});
