import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import {
  createMafiaServer,
  type CreateMafiaServerOptions,
  type MafiaServerInstance,
} from './appFactory.ts';
import { AuthVerificationError, type TokenVerifier } from './firebaseAdmin.ts';
import { WS_BEARER_PREFIX, WS_SUBPROTOCOL } from './authMiddleware.ts';
import type { ClientGameSnapshot } from '../shared/types.ts';

interface TestHarness {
  instance: MafiaServerInstance;
  baseUrl: string;
  wsUrl: string;
  advanceClock: (ms: number) => void;
  close: () => Promise<void>;
}

const VALID_TOKENS: Record<string, { uid: string; email: string }> = {
  'tok-host': { uid: 'uid_host', email: 'host@example.com' },
  'tok-p2': { uid: 'uid_p2', email: 'p2@example.com' },
  'tok-p3': { uid: 'uid_p3', email: 'p3@example.com' },
  'tok-p4': { uid: 'uid_p4', email: 'p4@example.com' },
  'tok-p5': { uid: 'uid_p5', email: 'p5@example.com' },
  'tok-p6': { uid: 'uid_p6', email: 'p6@example.com' },
  'tok-outsider': { uid: 'uid_outsider', email: 'outsider@example.com' },
};

const mockVerifyToken: TokenVerifier = async (token: string) => {
  if (token === 'tok-expired-000000000000') {
    throw new AuthVerificationError(
      'TOKEN_EXPIRED',
      'Authentication session expired. Please sign in again.',
      401
    );
  }
  const entry = VALID_TOKENS[token];
  if (!entry) {
    throw new AuthVerificationError(
      'INVALID_TOKEN',
      'Invalid or unauthorized authentication token.',
      401
    );
  }
  return {
    uid: entry.uid,
    email: entry.email,
    emailVerified: true,
    name: entry.uid,
  };
};

// Pad tokens past WS_BEARER_PREFIX minimum length check (> 10 chars)
const TOK = {
  host: 'tok-host-verified-jwt-001',
  p2: 'tok-p2-verified-jwt-0002',
  p3: 'tok-p3-verified-jwt-0003',
  p4: 'tok-p4-verified-jwt-0004',
  p5: 'tok-p5-verified-jwt-0005',
  p6: 'tok-p6-verified-jwt-0006',
  outsider: 'tok-outsider-jwt-0000007',
  expired: 'tok-expired-000000000000',
  invalid: 'tok-invalid-tampered-999',
};

VALID_TOKENS[TOK.host] = { uid: 'uid_host', email: 'host@example.com' };
VALID_TOKENS[TOK.p2] = { uid: 'uid_p2', email: 'p2@example.com' };
VALID_TOKENS[TOK.p3] = { uid: 'uid_p3', email: 'p3@example.com' };
VALID_TOKENS[TOK.p4] = { uid: 'uid_p4', email: 'p4@example.com' };
VALID_TOKENS[TOK.p5] = { uid: 'uid_p5', email: 'p5@example.com' };
VALID_TOKENS[TOK.p6] = { uid: 'uid_p6', email: 'p6@example.com' };
VALID_TOKENS[TOK.outsider] = { uid: 'uid_outsider', email: 'outsider@example.com' };

async function startTestServer(options?: {
  rateLimitPolicies?: CreateMafiaServerOptions['rateLimitPolicies'];
  registerTestRoutes?: CreateMafiaServerOptions['registerTestRoutes'];
}): Promise<TestHarness> {
  let now = 1_750_000_000_000;
  let rngStep = 0;
  const deterministicRng = () => {
    rngStep = (rngStep + 1) % 97;
    return rngStep / 97;
  };

  const instance = await createMafiaServer({
    isProduction: false,
    mountFrontend: false,
    verifyToken: mockVerifyToken,
    now: () => now,
    rng: deterministicRng,
    enableTimers: false,
    rateLimitPolicies: options?.rateLimitPolicies,
    registerTestRoutes: options?.registerTestRoutes,
  });

  await new Promise<void>((resolve) => {
    instance.server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = instance.server.address() as AddressInfo;
  return {
    instance,
    baseUrl: `http://127.0.0.1:${addr.port}`,
    wsUrl: `ws://127.0.0.1:${addr.port}/ws`,
    advanceClock: (ms: number) => {
      now += ms;
    },
    close: () => instance.close(),
  };
}

async function apiJson<T = Record<string, unknown>>(
  baseUrl: string,
  path: string,
  opts: {
    method?: string;
    token?: string | null;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
): Promise<{ status: number; headers: Headers; body: T }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(opts.headers ?? {}),
  };
  if (opts.token) {
    headers.Authorization = `Bearer ${opts.token}`;
  }
  const res = await fetch(`${baseUrl}${path}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const body = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, headers: res.headers, body };
}

async function setupSixPlayerGame(baseUrl: string): Promise<{
  roomId: string;
  roomCode: string;
  gameId: string;
}> {
  const players = [
    { token: TOK.host, name: 'HostAlpha' },
    { token: TOK.p2, name: 'PlayerTwo' },
    { token: TOK.p3, name: 'PlayerThree' },
    { token: TOK.p4, name: 'PlayerFour' },
    { token: TOK.p5, name: 'PlayerFive' },
    { token: TOK.p6, name: 'PlayerSix' },
    { token: TOK.outsider, name: 'OutsiderX' },
  ];
  for (const p of players) {
    const res = await apiJson(baseUrl, '/api/profile', {
      method: 'POST',
      token: p.token,
      body: { username: p.name, avatar_id: 1 },
    });
    assert.equal(res.status, 200);
  }

  const createRes = await apiJson<{ room: { id: string; code: string } }>(baseUrl, '/api/rooms', {
    method: 'POST',
    token: TOK.host,
    body: { timer_preset: 'fast', reveal_role_on_death: true },
  });
  assert.equal(createRes.status, 200);
  const roomId = createRes.body.room.id;
  const roomCode = createRes.body.room.code;

  for (const tok of [TOK.p2, TOK.p3, TOK.p4, TOK.p5, TOK.p6]) {
    const joinRes = await apiJson(baseUrl, '/api/rooms/join', {
      method: 'POST',
      token: tok,
      body: { code: roomCode },
    });
    assert.equal(joinRes.status, 200);
    const readyRes = await apiJson(baseUrl, `/api/rooms/${roomId}/ready`, {
      method: 'POST',
      token: tok,
      body: { is_ready: true },
    });
    assert.equal(readyRes.status, 200);
  }

  const startRes = await apiJson<{ snapshot: ClientGameSnapshot }>(
    baseUrl,
    `/api/rooms/${roomId}/start`,
    { method: 'POST', token: TOK.host }
  );
  assert.equal(startRes.status, 200);
  const gameId = startRes.body.snapshot.game?.id;
  assert.ok(gameId);
  return { roomId, roomCode, gameId };
}

function expectWsRejected(
  url: string,
  options?: {
    protocols?: string[];
    headers?: Record<string, string>;
  }
): Promise<number> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, options?.protocols, {
      headers: options?.headers,
    });
    let settled = false;
    ws.on('open', () => {
      if (!settled) {
        settled = true;
        ws.close();
        reject(new Error('Expected WebSocket handshake to be rejected, but it opened.'));
      }
    });
    ws.on('unexpected-response', (_req, res) => {
      if (!settled) {
        settled = true;
        resolve(res.statusCode ?? 0);
      }
    });
    ws.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
  });
}

test('1-4. Missing auth, invalid/expired tokens, UID spoofing, and CORS header hardening', async () => {
  const h = await startTestServer();
  try {
    // Public endpoints stay reachable without auth
    const health = await apiJson<{ ok: boolean }>(h.baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);

    const lb = await apiJson(h.baseUrl, '/api/leaderboard');
    assert.equal(lb.status, 200);

    // 1. Missing auth on protected endpoints -> 401 AUTH_REQUIRED
    for (const [method, path] of [
      ['GET', '/api/profile'],
      ['POST', '/api/profile'],
      ['GET', '/api/active-game'],
      ['POST', '/api/rooms'],
      ['POST', '/api/rooms/join'],
      ['POST', '/api/rooms/room-1/reaction'],
      ['POST', '/api/games/game-1/advance'],
    ] as const) {
      const res = await apiJson<{ error: { code: string } }>(h.baseUrl, path, {
        method,
        headers: { 'x-user-id': 'uid_host' }, // spoofed header must be rejected
        body: method === 'POST' ? {} : undefined,
      });
      assert.equal(res.status, 401, `${method} ${path} should return 401 without Bearer token`);
      assert.equal(res.body.error.code, 'AUTH_REQUIRED');
    }

    // 2. Invalid Firebase token -> 401 INVALID_TOKEN
    const badTok = await apiJson<{ error: { code: string } }>(h.baseUrl, '/api/profile', {
      token: TOK.invalid,
    });
    assert.equal(badTok.status, 401);
    assert.equal(badTok.body.error.code, 'INVALID_TOKEN');

    // 3. Expired Firebase token -> 401 TOKEN_EXPIRED
    const expTok = await apiJson<{ error: { code: string } }>(h.baseUrl, '/api/profile', {
      token: TOK.expired,
    });
    assert.equal(expTok.status, 401);
    assert.equal(expTok.body.error.code, 'TOKEN_EXPIRED');

    // 4. UID spoofing attempt with valid attacker token + victim x-user-id / body user_id
    await apiJson(h.baseUrl, '/api/profile', {
      method: 'POST',
      token: TOK.host,
      body: { username: 'RealVictim', avatar_id: 3 },
    });

    const spoofWrite = await apiJson<{ profile: { id: string; username: string } }>(
      h.baseUrl,
      '/api/profile?userId=uid_host',
      {
        method: 'POST',
        token: TOK.outsider,
        headers: { 'x-user-id': 'uid_host' },
        body: { user_id: 'uid_host', id: 'uid_host', username: 'AttackerName', avatar_id: 1 },
      }
    );
    assert.equal(spoofWrite.status, 200);
    // Must strictly bind to attacker's verified UID, never victim's
    assert.equal(spoofWrite.body.profile.id, 'uid_outsider');

    const victimCheck = await apiJson<{ profile: { id: string; username: string } }>(
      h.baseUrl,
      '/api/profile',
      { token: TOK.host }
    );
    assert.equal(victimCheck.body.profile.username, 'RealVictim');

    // CORS preflight: allowed origin receives Authorization (NO x-user-id); evil origin -> 403
    const allowedPreflight = await fetch(`${h.baseUrl}/api/rooms`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://mafiagame-mu.vercel.app' },
    });
    assert.equal(allowedPreflight.status, 204);
    const allowHeaders = allowedPreflight.headers.get('access-control-allow-headers') ?? '';
    assert.match(allowHeaders, /Authorization/);
    assert.doesNotMatch(allowHeaders.toLowerCase(), /x-user-id/);

    const evilPreflight = await fetch(`${h.baseUrl}/api/rooms`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil-attacker.example' },
    });
    assert.equal(evilPreflight.status, 403);
  } finally {
    await h.close();
  }
});

test('5-7. Room membership, reaction validation, host-only controls, and /advance authorization', async () => {
  const h = await startTestServer();
  try {
    // Setup a room in lobby first for lobby host checks
    for (const [token, username] of [
      [TOK.host, 'HostBoss'],
      [TOK.p2, 'MemberTwo'],
      [TOK.outsider, 'SneakyOutsider'],
    ] as const) {
      await apiJson(h.baseUrl, '/api/profile', {
        method: 'POST',
        token,
        body: { username, avatar_id: 0 },
      });
    }

    const created = await apiJson<{ room: { id: string; code: string } }>(h.baseUrl, '/api/rooms', {
      method: 'POST',
      token: TOK.host,
      body: { timer_preset: 'fast', reveal_role_on_death: true },
    });
    const lobbyRoomId = created.body.room.id;
    const lobbyCode = created.body.room.code;

    await apiJson(h.baseUrl, '/api/rooms/join', {
      method: 'POST',
      token: TOK.p2,
      body: { code: lobbyCode },
    });

    // 5. Unauthorized room access by non-member -> 403 NOT_IN_ROOM (identical for real & fake roomId)
    for (const endpoint of [
      `/api/rooms/${lobbyRoomId}/reaction`,
      `/api/rooms/nonexistent-room-id/reaction`,
      `/api/rooms/${lobbyRoomId}/ready`,
      `/api/rooms/${lobbyRoomId}/heartbeat`,
      `/api/rooms/${lobbyRoomId}/leave`,
      `/api/rooms/${lobbyRoomId}/play-again`,
    ]) {
      const res = await apiJson<{ error: { code: string } }>(h.baseUrl, endpoint, {
        method: 'POST',
        token: TOK.outsider,
        body: { emoji: 'Suspect', is_ready: true },
      });
      assert.equal(res.status, 403, `${endpoint} must reject non-member with 403`);
      assert.equal(res.body.error.code, 'NOT_IN_ROOM');
    }

    // Reaction input validation for authenticated member
    const badEmoji = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/rooms/${lobbyRoomId}/reaction`,
      {
        method: 'POST',
        token: TOK.p2,
        body: { emoji: '<script>alert(1)</script>' },
      }
    );
    assert.equal(badEmoji.status, 400);

    const badTarget = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/rooms/${lobbyRoomId}/reaction`,
      {
        method: 'POST',
        token: TOK.p2,
        body: { emoji: 'Suspect', target_name: 'NotInThisRoom' },
      }
    );
    assert.equal(badTarget.status, 400);

    const goodReaction = await apiJson<{ ok: boolean }>(
      h.baseUrl,
      `/api/rooms/${lobbyRoomId}/reaction`,
      {
        method: 'POST',
        token: TOK.p2,
        body: { emoji: 'Suspect', target_name: 'HostBoss' },
      }
    );
    assert.equal(goodReaction.status, 200);
    assert.equal(goodReaction.body.ok, true);

    // 6. Unauthorized host actions by non-host member -> 403 NOT_HOST
    for (const [path, body] of [
      [`/api/rooms/${lobbyRoomId}/kick`, { target_user_id: 'uid_host' }],
      [`/api/rooms/${lobbyRoomId}/settings`, { timer_preset: 'slow' }],
      [`/api/rooms/${lobbyRoomId}/bots`, { count: 2 }],
      [`/api/rooms/${lobbyRoomId}/start`, {}],
    ] as const) {
      const res = await apiJson<{ error: { code: string } }>(h.baseUrl, path, {
        method: 'POST',
        token: TOK.p2,
        body,
      });
      assert.equal(res.status, 403, `Non-host ${path} must return 403`);
      assert.equal(res.body.error.code, 'NOT_HOST');
    }

    // 7. Start a real 6-player match and test /api/games/:gameId/advance authorization
    const { gameId } = await setupSixPlayerGame(h.baseUrl);

    // Non-member advance -> 403 NOT_IN_ROOM
    const outsiderAdv = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/games/${gameId}/advance`,
      { method: 'POST', token: TOK.outsider, body: { expected_phase: 'role_reveal' } }
    );
    assert.equal(outsiderAdv.status, 403);
    assert.equal(outsiderAdv.body.error.code, 'NOT_IN_ROOM');

    // Non-host member advance -> 403 NOT_HOST (even after timer expires)
    h.advanceClock(16_000);
    const memberAdv = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/games/${gameId}/advance`,
      { method: 'POST', token: TOK.p2, body: { expected_phase: 'role_reveal' } }
    );
    assert.equal(memberAdv.status, 403);
    assert.equal(memberAdv.body.error.code, 'NOT_HOST');

    // Host advance with wrong expected_phase -> 409 WRONG_PHASE
    const wrongPhaseAdv = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/games/${gameId}/advance`,
      { method: 'POST', token: TOK.host, body: { expected_phase: 'voting' } }
    );
    assert.equal(wrongPhaseAdv.status, 409);
    assert.equal(wrongPhaseAdv.body.error.code, 'WRONG_PHASE');

    // Valid host advance after timer expiry -> 200 moves to night
    const validAdv = await apiJson<{ snapshot: ClientGameSnapshot }>(
      h.baseUrl,
      `/api/games/${gameId}/advance`,
      { method: 'POST', token: TOK.host, body: { expected_phase: 'role_reveal' } }
    );
    assert.equal(validAdv.status, 200);
    assert.equal(validAdv.body.snapshot.game?.phase, 'night');

    // Premature host advance on night phase (timer not expired) -> 409 WRONG_PHASE
    const earlyAdv = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/games/${gameId}/advance`,
      { method: 'POST', token: TOK.host, body: { expected_phase: 'night' } }
    );
    assert.equal(earlyAdv.status, 409);
    assert.equal(earlyAdv.body.error.code, 'WRONG_PHASE');

    // Duplicate stale expected_phase replay -> 409 WRONG_PHASE
    const staleAdv = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/games/${gameId}/advance`,
      { method: 'POST', token: TOK.host, body: { expected_phase: 'role_reveal' } }
    );
    assert.equal(staleAdv.status, 409);
  } finally {
    await h.close();
  }
});

test('8. Private game state isolation: roles, Mafia chat/targets, and Detective investigations never leak', async () => {
  const h = await startTestServer();
  try {
    const { gameId } = await setupSixPlayerGame(h.baseUrl);
    h.advanceClock(16_000);
    await apiJson(h.baseUrl, `/api/games/${gameId}/advance`, {
      method: 'POST',
      token: TOK.host,
      body: { expected_phase: 'role_reveal' },
    });

    const playerTokens = [
      { uid: 'uid_host', token: TOK.host },
      { uid: 'uid_p2', token: TOK.p2 },
      { uid: 'uid_p3', token: TOK.p3 },
      { uid: 'uid_p4', token: TOK.p4 },
      { uid: 'uid_p5', token: TOK.p5 },
      { uid: 'uid_p6', token: TOK.p6 },
    ];

    const snapshots = new Map<string, ClientGameSnapshot>();
    for (const p of playerTokens) {
      const res = await apiJson<{ snapshot: ClientGameSnapshot }>(h.baseUrl, '/api/active-game', {
        token: p.token,
      });
      assert.equal(res.status, 200);
      snapshots.set(p.uid, res.body.snapshot);
    }

    const mafiaPlayers = playerTokens.filter((p) => snapshots.get(p.uid)?.my_role?.team === 'mafia');
    const detective = playerTokens.find((p) => snapshots.get(p.uid)?.my_role?.role === 'detective')!;
    const doctor = playerTokens.find((p) => snapshots.get(p.uid)?.my_role?.role === 'doctor')!;
    const civilian = playerTokens.find((p) => snapshots.get(p.uid)?.my_role?.role === 'civilian')!;

    assert.equal(mafiaPlayers.length, 2);
    assert.ok(detective && doctor && civilian);

    // Mafia sends secret Mafia chat and targets civilian
    const mafiaMsg = await apiJson(h.baseUrl, `/api/games/${gameId}/messages`, {
      method: 'POST',
      token: mafiaPlayers[0].token,
      body: { channel: 'mafia', body: 'Secret mafia plan' },
    });
    assert.equal(mafiaMsg.status, 200);

    // Civilian attempting to post in Mafia chat -> 403 INVALID_CHANNEL
    const civMafiaChat = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/games/${gameId}/messages`,
      {
        method: 'POST',
        token: civilian.token,
        body: { channel: 'mafia', body: 'Let me in!' },
      }
    );
    assert.equal(civMafiaChat.status, 403);
    assert.equal(civMafiaChat.body.error.code, 'INVALID_CHANNEL');

    // Outsider attempting game actions -> 403 NOT_IN_ROOM
    const outsiderVote = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/games/${gameId}/night-action`,
      {
        method: 'POST',
        token: TOK.outsider,
        body: { action: 'kill', target_id: civilian.uid },
      }
    );
    assert.equal(outsiderVote.status, 403);
    assert.equal(outsiderVote.body.error.code, 'NOT_IN_ROOM');

    // First Mafia submits kill target
    await apiJson(h.baseUrl, `/api/games/${gameId}/night-action`, {
      method: 'POST',
      token: mafiaPlayers[0].token,
      body: { action: 'kill', target_id: civilian.uid },
    });

    // Verify Civilian snapshot does NOT contain Mafia teammates, Mafia chat, or Mafia night targets
    const civSnap = (
      await apiJson<{ snapshot: ClientGameSnapshot }>(h.baseUrl, '/api/active-game', {
        token: civilian.token,
      })
    ).body.snapshot;
    assert.equal(civSnap.my_role?.teammates.length, 0);
    assert.deepEqual(civSnap.mafia_night_targets, {});
    assert.equal(civSnap.messages.some((m) => m.channel === 'mafia'), false);

    // Complete remaining night actions (Detective investigates mafia[0], Doctor protects civilian)
    await apiJson(h.baseUrl, `/api/games/${gameId}/night-action`, {
      method: 'POST',
      token: mafiaPlayers[1].token,
      body: { action: 'kill', target_id: civilian.uid },
    });
    await apiJson(h.baseUrl, `/api/games/${gameId}/night-action`, {
      method: 'POST',
      token: detective.token,
      body: { action: 'investigate', target_id: mafiaPlayers[0].uid },
    });
    await apiJson(h.baseUrl, `/api/games/${gameId}/night-action`, {
      method: 'POST',
      token: doctor.token,
      body: { action: 'protect', target_id: civilian.uid },
    });

    // Detective gets private investigation result; Civilian & Mafia get zero private results
    const detAfter = (
      await apiJson<{ snapshot: ClientGameSnapshot }>(h.baseUrl, '/api/active-game', {
        token: detective.token,
      })
    ).body.snapshot;
    assert.equal(detAfter.game?.phase, 'morning');
    assert.equal(detAfter.private_results.length, 1);

    for (const p of [civilian, doctor, mafiaPlayers[0]]) {
      const snap = (
        await apiJson<{ snapshot: ClientGameSnapshot }>(h.baseUrl, '/api/active-game', {
          token: p.token,
        })
      ).body.snapshot;
      assert.equal(snap.private_results.length, 0, `${p.uid} must not see Detective results`);
    }
  } finally {
    await h.close();
  }
});

test('9. WebSocket authentication, query-param spoof rejection, Origin validation, and snapshot isolation', async () => {
  const h = await startTestServer();
  try {
    const { roomId } = await setupSixPlayerGame(h.baseUrl);

    // Missing token -> 401
    assert.equal(await expectWsRejected(h.wsUrl), 401);

    // Legacy ?userId=victim query param spoof -> 401
    assert.equal(await expectWsRejected(`${h.wsUrl}?userId=uid_host`), 401);

    // Invalid token -> 401
    assert.equal(
      await expectWsRejected(h.wsUrl, {
        protocols: [WS_SUBPROTOCOL, `${WS_BEARER_PREFIX}${TOK.invalid}`],
      }),
      401
    );

    // Expired token -> 401
    assert.equal(
      await expectWsRejected(h.wsUrl, {
        headers: { Authorization: `Bearer ${TOK.expired}` },
      }),
      401
    );

    // Disallowed Origin -> 403
    assert.equal(
      await expectWsRejected(h.wsUrl, {
        protocols: [WS_SUBPROTOCOL, `${WS_BEARER_PREFIX}${TOK.host}`],
        headers: { Origin: 'https://evil-phishing.example' },
      }),
      403
    );

    // Valid authenticated WebSocket via Sec-WebSocket-Protocol (browser pattern)
    const hostMessages: Array<{ type: string; data?: ClientGameSnapshot }> = [];
    const hostWs = await new Promise<WebSocket>((resolve, reject) => {
      const ws = new WebSocket(h.wsUrl, [WS_SUBPROTOCOL, `${WS_BEARER_PREFIX}${TOK.host}`], {
        headers: { Origin: 'https://mafiagame-mu.vercel.app' },
      });
      ws.on('open', () => resolve(ws));
      ws.on('error', reject);
      ws.on('message', (raw) => {
        hostMessages.push(JSON.parse(String(raw)));
      });
    });

    // Server must echo only application subprotocol, NEVER the bearer token
    assert.equal(hostWs.protocol, WS_SUBPROTOCOL);

    // Valid authenticated Outsider WS — must NOT receive snapshots or reactions from host's room
    const outsiderMessages: Array<{ type: string; data?: unknown }> = [];
    const outsiderWs = await new Promise<WebSocket>((resolve, reject) => {
      const ws = new WebSocket(h.wsUrl, [WS_SUBPROTOCOL, `${WS_BEARER_PREFIX}${TOK.outsider}`], {
        headers: { Origin: 'https://mafiagame-mu.vercel.app' },
      });
      ws.on('open', () => resolve(ws));
      ws.on('error', reject);
      ws.on('message', (raw) => {
        outsiderMessages.push(JSON.parse(String(raw)));
      });
    });

    // Trigger a reaction inside host's room
    await apiJson(h.baseUrl, `/api/rooms/${roomId}/reaction`, {
      method: 'POST',
      token: TOK.host,
      body: { emoji: 'Alert' },
    });

    // Outsider tries ping spoofing host's roomId
    outsiderWs.send(JSON.stringify({ type: 'ping', roomId }));
    await new Promise((r) => setTimeout(r, 120));

    // Host receives its own isolated snapshot + reaction
    const hostSnapMsg = hostMessages.find((m) => m.type === 'snapshot');
    assert.ok(hostSnapMsg?.data);
    assert.equal(hostSnapMsg.data.my_role?.user_id, 'uid_host');
    assert.ok(hostMessages.some((m) => m.type === 'reaction'));

    // Outsider receives ONLY pong, NEVER host's snapshot or reaction
    assert.equal(outsiderMessages.some((m) => m.type === 'snapshot'), false);
    assert.equal(outsiderMessages.some((m) => m.type === 'reaction'), false);
    assert.ok(outsiderMessages.some((m) => m.type === 'pong'));

    hostWs.close();
    outsiderWs.close();
  } finally {
    await h.close();
  }
});

test('10-11. Rate limiting (non-bypassable via x-user-id), error leakage prevention, and payload bounds', async () => {
  const h = await startTestServer({
    rateLimitPolicies: {
      reaction: { windowMs: 60_000, maxPerUid: 3, maxPerIp: 20 },
      roomJoinFailed: { windowMs: 60_000, maxPerUid: 2, maxPerIp: 20 },
      wsConnect: { windowMs: 60_000, maxPerUid: 2, maxPerIp: 2 },
    },
    registerTestRoutes: (app) => {
      app.get('/api/test-crash', () => {
        throw new Error('FATAL postgres://admin:supersecret@db.internal:5432/mafia');
      });
    },
  });

  try {
    await apiJson(h.baseUrl, '/api/profile', {
      method: 'POST',
      token: TOK.host,
      body: { username: 'RateHost', avatar_id: 1 },
    });
    const created = await apiJson<{ room: { id: string } }>(h.baseUrl, '/api/rooms', {
      method: 'POST',
      token: TOK.host,
      body: {},
    });
    const roomId = created.body.room.id;

    // 10a. Reaction rate limit cannot be bypassed by rotating x-user-id headers
    for (let i = 0; i < 3; i++) {
      const ok = await apiJson(h.baseUrl, `/api/rooms/${roomId}/reaction`, {
        method: 'POST',
        token: TOK.host,
        headers: { 'x-user-id': `fake-id-${i}` },
        body: { emoji: 'Trust' },
      });
      assert.equal(ok.status, 200);
    }
    const throttled = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/rooms/${roomId}/reaction`,
      {
        method: 'POST',
        token: TOK.host,
        headers: { 'x-user-id': 'brand-new-spoofed-id' },
        body: { emoji: 'Trust' },
      }
    );
    assert.equal(throttled.status, 429);
    assert.equal(throttled.body.error.code, 'RATE_LIMITED');
    assert.ok(Number(throttled.headers.get('retry-after')) >= 1);

    // 10b. Failed room join brute-force throttle
    for (let i = 0; i < 2; i++) {
      const miss = await apiJson(h.baseUrl, '/api/rooms/join', {
        method: 'POST',
        token: TOK.host,
        body: { code: 'ZZZZZZ' },
      });
      assert.equal(miss.status, 404);
    }
    const bruteBlocked = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      '/api/rooms/join',
      {
        method: 'POST',
        token: TOK.host,
        body: { code: 'ZZZZZZ' },
      }
    );
    assert.equal(bruteBlocked.status, 429);
    assert.equal(bruteBlocked.body.error.code, 'RATE_LIMITED');

    // 10c. WebSocket IP rate limit kicks in after 2 attempts
    assert.equal(await expectWsRejected(h.wsUrl), 401);
    assert.equal(await expectWsRejected(h.wsUrl), 401);
    assert.equal(await expectWsRejected(h.wsUrl), 429);

    // 11a. Generic 500 error never leaks stack traces, connection strings, or internal details
    const crash = await apiJson<{ error: { code: string; message: string } }>(
      h.baseUrl,
      '/api/test-crash'
    );
    assert.equal(crash.status, 500);
    assert.equal(crash.body.error.code, 'INTERNAL_ERROR');
    assert.equal(crash.body.error.message, 'An internal server error occurred.');
    assert.doesNotMatch(JSON.stringify(crash.body), /postgres|supersecret|stack/i);

    // 11b. Oversized JSON payload (> 16kb) -> 413
    const huge = await apiJson<{ error: { code: string } }>(h.baseUrl, '/api/profile', {
      method: 'POST',
      token: TOK.host,
      body: { username: 'A'.repeat(25_000), avatar_id: 1 },
    });
    assert.equal(huge.status, 413);
    assert.equal(huge.body.error.code, 'PAYLOAD_TOO_LARGE');

    // 11c. Malformed JSON -> 400
    const badJsonRes = await fetch(`${h.baseUrl}/api/profile`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TOK.host}`,
      },
      body: '{"broken":',
    });
    assert.equal(badJsonRes.status, 400);
  } finally {
    await h.close();
  }
});

test('12. Legitimate authenticated multiplayer game flow works end-to-end', async () => {
  const h = await startTestServer();
  try {
    const players = [
      { token: TOK.host, uid: 'uid_host', name: 'DonHost' },
      { token: TOK.p2, uid: 'uid_p2', name: 'AgentTwo' },
      { token: TOK.p3, uid: 'uid_p3', name: 'AgentThree' },
      { token: TOK.p4, uid: 'uid_p4', name: 'AgentFour' },
      { token: TOK.p5, uid: 'uid_p5', name: 'AgentFive' },
    ];

    for (const p of players) {
      const res = await apiJson(h.baseUrl, '/api/profile', {
        method: 'POST',
        token: p.token,
        body: { username: p.name, avatar_id: 2 },
      });
      assert.equal(res.status, 200);
    }

    const created = await apiJson<{ room: { id: string; code: string } }>(h.baseUrl, '/api/rooms', {
      method: 'POST',
      token: TOK.host,
      body: { timer_preset: 'fast', reveal_role_on_death: true },
    });
    const { id: roomId, code } = created.body.room;

    for (const p of players.slice(1)) {
      assert.equal(
        (await apiJson(h.baseUrl, '/api/rooms/join', { method: 'POST', token: p.token, body: { code } })).status,
        200
      );
      assert.equal(
        (await apiJson(h.baseUrl, `/api/rooms/${roomId}/ready`, { method: 'POST', token: p.token, body: { is_ready: true } })).status,
        200
      );
    }

    const startRes = await apiJson<{ snapshot: ClientGameSnapshot }>(
      h.baseUrl,
      `/api/rooms/${roomId}/start`,
      { method: 'POST', token: TOK.host }
    );
    assert.equal(startRes.status, 200);
    const gameId = startRes.body.snapshot.game!.id;

    // Advance role_reveal -> night after timer
    h.advanceClock(16_000);
    const toNight = await apiJson<{ snapshot: ClientGameSnapshot }>(
      h.baseUrl,
      `/api/games/${gameId}/advance`,
      { method: 'POST', token: TOK.host, body: { expected_phase: 'role_reveal' } }
    );
    assert.equal(toNight.status, 200);
    assert.equal(toNight.body.snapshot.game?.phase, 'night');

    // Look up each player's own role via their own authenticated snapshot
    const roles = new Map<string, string>();
    for (const p of players) {
      const snap = (
        await apiJson<{ snapshot: ClientGameSnapshot }>(h.baseUrl, '/api/active-game', {
          token: p.token,
        })
      ).body.snapshot;
      roles.set(p.uid, snap.my_role!.role);
    }

    const mafia = players.find((p) => roles.get(p.uid) === 'mafia')!;
    const detective = players.find((p) => roles.get(p.uid) === 'detective')!;
    const doctor = players.find((p) => roles.get(p.uid) === 'doctor')!;
    const civilian = players.find((p) => roles.get(p.uid) === 'civilian')!;

    // Night actions -> auto-advances to morning (Doctor saves Civilian so all 5 live into Day 1)
    assert.equal(
      (
        await apiJson(h.baseUrl, `/api/games/${gameId}/night-action`, {
          method: 'POST',
          token: mafia.token,
          body: { action: 'kill', target_id: civilian.uid },
        })
      ).status,
      200
    );
    assert.equal(
      (
        await apiJson(h.baseUrl, `/api/games/${gameId}/night-action`, {
          method: 'POST',
          token: detective.token,
          body: { action: 'investigate', target_id: mafia.uid },
        })
      ).status,
      200
    );
    const nightDone = await apiJson<{ snapshot: ClientGameSnapshot }>(
      h.baseUrl,
      `/api/games/${gameId}/night-action`,
      {
        method: 'POST',
        token: doctor.token,
        body: { action: 'protect', target_id: civilian.uid },
      }
    );
    assert.equal(nightDone.status, 200);
    assert.equal(nightDone.body.snapshot.game?.phase, 'morning');

    // Advance morning -> discussion
    h.advanceClock(10_000);
    const toDiscussion = await apiJson<{ snapshot: ClientGameSnapshot }>(
      h.baseUrl,
      `/api/games/${gameId}/advance`,
      { method: 'POST', token: TOK.host, body: { expected_phase: 'morning' } }
    );
    assert.equal(toDiscussion.body.snapshot.game?.phase, 'discussion');

    // Day chat + valid reaction + all players mark discussion ready -> voting
    assert.equal(
      (
        await apiJson(h.baseUrl, `/api/games/${gameId}/messages`, {
          method: 'POST',
          token: detective.token,
          body: { channel: 'day', body: 'I found the Mafia!' },
        })
      ).status,
      200
    );
    assert.equal(
      (
        await apiJson(h.baseUrl, `/api/rooms/${roomId}/reaction`, {
          method: 'POST',
          token: civilian.token,
          body: { emoji: 'Suspect', target_name: mafia.name },
        })
      ).status,
      200
    );

    let lastPhase = 'discussion';
    for (const p of players) {
      const r = await apiJson<{ snapshot: ClientGameSnapshot }>(
        h.baseUrl,
        `/api/games/${gameId}/discussion-ready`,
        { method: 'POST', token: p.token }
      );
      assert.equal(r.status, 200);
      lastPhase = r.body.snapshot.game!.phase;
    }
    assert.equal(lastPhase, 'voting');

    // All town players vote out Mafia -> elimination -> host advances -> game_over (Town wins!)
    for (const p of players) {
      const target = p.uid === mafia.uid ? civilian.uid : mafia.uid;
      const v = await apiJson<{ snapshot: ClientGameSnapshot }>(
        h.baseUrl,
        `/api/games/${gameId}/vote`,
        { method: 'POST', token: p.token, body: { target_id: target } }
      );
      assert.equal(v.status, 200);
      lastPhase = v.body.snapshot.game!.phase;
    }
    assert.equal(lastPhase, 'elimination');

    h.advanceClock(10_000);
    const over = await apiJson<{ snapshot: ClientGameSnapshot }>(
      h.baseUrl,
      `/api/games/${gameId}/advance`,
      { method: 'POST', token: TOK.host, body: { expected_phase: 'elimination' } }
    );
    assert.equal(over.status, 200);
    assert.equal(over.body.snapshot.game?.phase, 'game_over');
    assert.equal(over.body.snapshot.game?.winner, 'town');
  } finally {
    await h.close();
  }
});

test('13. Cold-start verified Firebase users can create and join rooms without prior profile call or x-user-id', async () => {
  const h = await startTestServer();
  try {
    // Neither host nor p2 has called POST /api/profile yet (simulates fresh Render cold start)
    const createRes = await apiJson<{
      room: { id: string; code: string; host_user_id: string };
      snapshot: ClientGameSnapshot;
    }>(h.baseUrl, '/api/rooms', {
      method: 'POST',
      token: TOK.host,
      body: { timer_preset: 'normal', reveal_role_on_death: true },
    });
    assert.equal(createRes.status, 200);
    assert.equal(createRes.body.room.host_user_id, 'uid_host');
    assert.equal(createRes.body.snapshot.members.length, 1);
    assert.equal(createRes.body.snapshot.members[0].user_id, 'uid_host');

    const joinRes = await apiJson<{
      room: { id: string };
      snapshot: ClientGameSnapshot;
    }>(h.baseUrl, '/api/rooms/join', {
      method: 'POST',
      token: TOK.p2,
      body: { code: createRes.body.room.code },
    });
    assert.equal(joinRes.status, 200);
    assert.equal(joinRes.body.snapshot.members.length, 2);
    assert.ok(joinRes.body.snapshot.members.some((m) => m.user_id === 'uid_p2'));
  } finally {
    await h.close();
  }
});

test('14. Custom role configuration API enforces host-only control, backend validation, and post-start lock', async () => {
  const h = await startTestServer();
  try {
    const createRes = await apiJson<{
      room: { id: string; code: string };
      snapshot: ClientGameSnapshot;
    }>(h.baseUrl, '/api/rooms', {
      method: 'POST',
      token: TOK.host,
      body: {
        timer_preset: 'fast',
        reveal_role_on_death: true,
        role_config: { mafia: 1, doctor: 1, detective: 1 },
      },
    });
    assert.equal(createRes.status, 200);
    const { id: roomId, code: roomCode } = createRes.body.room;

    // Join 5 more players (total 6 players)
    for (const tok of [TOK.p2, TOK.p3, TOK.p4, TOK.p5, TOK.p6]) {
      const jr = await apiJson(h.baseUrl, '/api/rooms/join', {
        method: 'POST',
        token: tok,
        body: { code: roomCode },
      });
      assert.equal(jr.status, 200);
      const rr = await apiJson(h.baseUrl, `/api/rooms/${roomId}/ready`, {
        method: 'POST',
        token: tok,
        body: { is_ready: true },
      });
      assert.equal(rr.status, 200);
    }

    // Non-host cannot change role_config -> 403 NOT_HOST
    const nonHostRes = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/rooms/${roomId}/settings`,
      {
        method: 'POST',
        token: TOK.p2,
        body: { role_config: { mafia: 2, doctor: 1, detective: 1 } },
      },
    );
    assert.equal(nonHostRes.status, 403);
    assert.equal(nonHostRes.body.error.code, 'NOT_HOST');

    // Host submitting invalid config for 6 players (2 doctors > max 1) -> 400 INVALID_ROLE_CONFIG
    const invalidRes = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/rooms/${roomId}/settings`,
      {
        method: 'POST',
        token: TOK.host,
        body: { role_config: { mafia: 2, doctor: 2, detective: 1 } },
      },
    );
    assert.equal(invalidRes.status, 400);
    assert.equal(invalidRes.body.error.code, 'INVALID_ROLE_CONFIG');

    // Host submitting valid 6P config (2 Mafia, 1 Doctor, 1 Detective, 2 Citizens) -> 200
    const validRes = await apiJson<{ snapshot: ClientGameSnapshot }>(
      h.baseUrl,
      `/api/rooms/${roomId}/settings`,
      {
        method: 'POST',
        token: TOK.host,
        body: { role_config: { mafia: 2, doctor: 1, detective: 1 } },
      },
    );
    assert.equal(validRes.status, 200);
    assert.deepEqual(validRes.body.snapshot.room?.settings.role_config, {
      mafia: 2,
      doctor: 1,
      detective: 1,
    });

    // Start game -> 200
    const startRes = await apiJson<{ snapshot: ClientGameSnapshot }>(
      h.baseUrl,
      `/api/rooms/${roomId}/start`,
      { method: 'POST', token: TOK.host },
    );
    assert.equal(startRes.status, 200);

    // Post-start role_config update MUST be rejected -> 409 WRONG_PHASE
    const lockedRes = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/rooms/${roomId}/settings`,
      {
        method: 'POST',
        token: TOK.host,
        body: { role_config: { mafia: 1, doctor: 1, detective: 1 } },
      },
    );
    assert.equal(lockedRes.status, 409);
    assert.equal(lockedRes.body.error.code, 'WRONG_PHASE');
  } finally {
    await h.close();
  }
});

test('15. Anti-replay rejects stale expected_day and expected_phase on night-action, vote, and messages', async () => {
  const h = await startTestServer();
  try {
    const tokens = [TOK.host, TOK.p2, TOK.p3, TOK.p4, TOK.p5];
    const uids = ['uid_host', 'uid_p2', 'uid_p3', 'uid_p4', 'uid_p5'];
    for (let i = 0; i < tokens.length; i++) {
      await apiJson(h.baseUrl, '/api/profile', {
        method: 'POST',
        token: tokens[i],
        body: { username: `Replay${i}`, avatar_id: i },
      });
    }

    const createRes = await apiJson<{ room: { id: string; code: string } }>(
      h.baseUrl,
      '/api/rooms',
      { method: 'POST', token: TOK.host, body: { timer_preset: 'fast' } }
    );
    const { id: roomId, code } = createRes.body.room;

    for (const tok of tokens.slice(1)) {
      await apiJson(h.baseUrl, '/api/rooms/join', {
        method: 'POST',
        token: tok,
        body: { code },
      });
      await apiJson(h.baseUrl, `/api/rooms/${roomId}/ready`, {
        method: 'POST',
        token: tok,
        body: { is_ready: true },
      });
    }

    const startRes = await apiJson<{ snapshot: ClientGameSnapshot }>(
      h.baseUrl,
      `/api/rooms/${roomId}/start`,
      { method: 'POST', token: TOK.host }
    );
    const gameId = startRes.body.snapshot.game!.id;

    // Move directly to night (day 1) — role_reveal fast timer is 15s
    h.advanceClock(20_000);
    await apiJson(h.baseUrl, `/api/games/${gameId}/advance`, {
      method: 'POST',
      token: TOK.host,
      body: { expected_phase: 'role_reveal' },
    });

    const game = h.instance.engine.games.get(gameId)!;
    const mafiaUid = uids.find((u) => game.roles[u].team === 'mafia')!;
    const townUid = uids.find((u) => game.roles[u].team === 'town')!;
    const mafiaTok = tokens[uids.indexOf(mafiaUid)];
    const townTok = tokens[uids.indexOf(townUid)];

    // Stale expected_day on night-action -> 409 WRONG_PHASE
    const staleNight = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/games/${gameId}/night-action`,
      {
        method: 'POST',
        token: mafiaTok,
        body: { action: 'kill', target_id: townUid, expected_phase: 'night', expected_day: 2 },
      }
    );
    assert.equal(staleNight.status, 409);
    assert.equal(staleNight.body.error.code, 'WRONG_PHASE');

    // Stale expected_phase on Mafia whisper -> 409 WRONG_PHASE
    const staleMsg = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/games/${gameId}/messages`,
      {
        method: 'POST',
        token: mafiaTok,
        body: { channel: 'mafia', body: 'Hello', expected_phase: 'discussion', expected_day: 1 },
      }
    );
    assert.equal(staleMsg.status, 409);
    assert.equal(staleMsg.body.error.code, 'WRONG_PHASE');

    // Advance to voting
    h.advanceClock(60_000);
    await apiJson(h.baseUrl, `/api/games/${gameId}/advance`, {
      method: 'POST',
      token: TOK.host,
      body: { expected_phase: 'night' },
    });
    h.advanceClock(60_000);
    await apiJson(h.baseUrl, `/api/games/${gameId}/advance`, {
      method: 'POST',
      token: TOK.host,
      body: { expected_phase: 'morning' },
    });
    h.advanceClock(120_000);
    await apiJson(h.baseUrl, `/api/games/${gameId}/advance`, {
      method: 'POST',
      token: TOK.host,
      body: { expected_phase: 'discussion' },
    });

    // Stale expected_day on vote -> 409 WRONG_PHASE
    const staleVote = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/games/${gameId}/vote`,
      {
        method: 'POST',
        token: townTok,
        body: { target_id: mafiaUid, expected_phase: 'voting', expected_day: 9 },
      }
    );
    assert.equal(staleVote.status, 409);
    assert.equal(staleVote.body.error.code, 'WRONG_PHASE');
  } finally {
    await h.close();
  }
});

test('16. Eliminated players cannot speak in day or mafia chat, vote, or submit night actions', async () => {
  const h = await startTestServer();
  try {
    const tokens = [TOK.host, TOK.p2, TOK.p3, TOK.p4, TOK.p5, TOK.p6];
    const uids = ['uid_host', 'uid_p2', 'uid_p3', 'uid_p4', 'uid_p5', 'uid_p6'];
    for (let i = 0; i < tokens.length; i++) {
      await apiJson(h.baseUrl, '/api/profile', {
        method: 'POST',
        token: tokens[i],
        body: { username: `Ghost${i}`, avatar_id: i },
      });
    }
    const createRes = await apiJson<{ room: { id: string; code: string } }>(
      h.baseUrl,
      '/api/rooms',
      {
        method: 'POST',
        token: TOK.host,
        body: { timer_preset: 'fast' },
      }
    );
    const { id: roomId, code } = createRes.body.room;
    for (const tok of tokens.slice(1)) {
      await apiJson(h.baseUrl, '/api/rooms/join', { method: 'POST', token: tok, body: { code } });
      await apiJson(h.baseUrl, `/api/rooms/${roomId}/ready`, {
        method: 'POST',
        token: tok,
        body: { is_ready: true },
      });
    }
    const cfgRes = await apiJson(h.baseUrl, `/api/rooms/${roomId}/settings`, {
      method: 'POST',
      token: TOK.host,
      body: { role_config: { mafia: 2, doctor: 1, detective: 1 } },
    });
    assert.equal(cfgRes.status, 200);
    const startRes = await apiJson<{ snapshot: ClientGameSnapshot }>(
      h.baseUrl,
      `/api/rooms/${roomId}/start`,
      { method: 'POST', token: TOK.host }
    );
    const gameId = startRes.body.snapshot.game!.id;
    const game = h.instance.engine.games.get(gameId)!;
    const mafiaUid = uids.find((u) => game.roles[u].team === 'mafia')!;
    const townUid = uids.find((u) => game.roles[u].team === 'town')!;
    const deadMafia = game.players.find((p) => p.user_id === mafiaUid)!;
    deadMafia.is_alive = false;
    const deadMafiaTok = tokens[uids.indexOf(mafiaUid)];

    // Night phase (1 of 2 Mafia eliminated so match remains active)
    h.advanceClock(20_000);
    await apiJson(h.baseUrl, `/api/games/${gameId}/advance`, {
      method: 'POST',
      token: TOK.host,
      body: { expected_phase: 'role_reveal' },
    });

    const deadKill = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/games/${gameId}/night-action`,
      { method: 'POST', token: deadMafiaTok, body: { action: 'kill', target_id: townUid } }
    );
    assert.equal(deadKill.status, 403);
    assert.equal(deadKill.body.error.code, 'NOT_ALIVE');

    const deadMafiaChat = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/games/${gameId}/messages`,
      { method: 'POST', token: deadMafiaTok, body: { channel: 'mafia', body: 'leak' } }
    );
    assert.equal(deadMafiaChat.status, 403);
    assert.equal(deadMafiaChat.body.error.code, 'INVALID_CHANNEL');

    // Day phase: eliminated player cannot send day chat or vote, but CAN use dead chat
    h.advanceClock(60_000);
    await apiJson(h.baseUrl, `/api/games/${gameId}/advance`, {
      method: 'POST',
      token: TOK.host,
      body: { expected_phase: 'night' },
    });
    h.advanceClock(60_000);
    await apiJson(h.baseUrl, `/api/games/${gameId}/advance`, {
      method: 'POST',
      token: TOK.host,
      body: { expected_phase: 'morning' },
    });
    const deadDayChat = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/games/${gameId}/messages`,
      { method: 'POST', token: deadMafiaTok, body: { channel: 'day', body: 'spoil' } }
    );
    assert.equal(deadDayChat.status, 403);
    assert.equal(deadDayChat.body.error.code, 'NOT_ALIVE');

    const okDeadChat = await apiJson(h.baseUrl, `/api/games/${gameId}/messages`, {
      method: 'POST',
      token: deadMafiaTok,
      body: { channel: 'dead', body: 'ghost lounge' },
    });
    assert.equal(okDeadChat.status, 200);

    h.advanceClock(120_000);
    await apiJson(h.baseUrl, `/api/games/${gameId}/advance`, {
      method: 'POST',
      token: TOK.host,
      body: { expected_phase: 'discussion' },
    });
    const deadVote = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      `/api/games/${gameId}/vote`,
      { method: 'POST', token: deadMafiaTok, body: { target_id: townUid } }
    );
    assert.equal(deadVote.status, 403);
    assert.equal(deadVote.body.error.code, 'NOT_ALIVE');
  } finally {
    await h.close();
  }
});

test('17. WS X-Forwarded-For spoofing cannot bypass IP rate limit and perMessageDeflate is disabled', async () => {
  const h = await startTestServer({
    rateLimitPolicies: {
      wsConnect: { windowMs: 60_000, maxPerIp: 2, maxPerUid: 20 },
    },
  });
  try {
    assert.equal(
      (h.instance.wss.options as { perMessageDeflate?: boolean }).perMessageDeflate,
      false
    );

    const openWithXff = (spoofedLeft: string) =>
      new Promise<number>((resolve) => {
        const ws = new WebSocket(h.wsUrl, [WS_SUBPROTOCOL, `${WS_BEARER_PREFIX}${TOK.host}`], {
          headers: { 'x-forwarded-for': `${spoofedLeft}, 198.51.100.7` },
        });
        ws.on('open', () => {
          ws.close();
          resolve(101);
        });
        ws.on('unexpected-response', (_req, res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        });
        ws.on('error', () => {
          // handled by unexpected-response
        });
      });

    assert.equal(await openWithXff('10.0.0.1'), 101);
    assert.equal(await openWithXff('10.0.0.2'), 101);
    // Rotating leftmost IP must still hit the 429 rate limit for rightmost hop 198.51.100.7
    assert.equal(await openWithXff('10.0.0.3'), 429);
  } finally {
    await h.close();
  }
});

test('18. Production mode rejects missing WS Origin, allows https://www.mafiag.me, and redacts health details', async () => {
  const prodServer = await createMafiaServer({
    isProduction: true,
    mountFrontend: false,
    verifyToken: mockVerifyToken,
    enableTimers: false,
    database: {
      isConfigured: true,
      providerName: 'supabase-mock',
      verifyConnection: async () => ({
        ok: false,
        schemaReady: false,
        provider: 'supabase-mock',
        missingTables: ['mafia_users'],
        error: 'internal postgres detail',
      }),
      ensureUser: async () => {
        throw new Error('unused');
      },
      upsertUserProfile: async () => {
        throw new Error('unused');
      },
      getUserProfileAndStats: async () => {
        throw new Error('unused');
      },
      getLeaderboard: async () => [],
      recordCompletedMatch: async () => ({
        applied: true,
        alreadyRecorded: false,
        playersRecorded: 0,
      }),
    },
  });

  await new Promise<void>((resolve) => {
    prodServer.server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = prodServer.server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsUrl = `ws://127.0.0.1:${addr.port}/ws`;

  try {
    // Missing Origin MUST be rejected in production WS upgrade
    const missingOriginStatus = await new Promise<number>((resolve) => {
      const ws = new WebSocket(wsUrl, [WS_SUBPROTOCOL, `${WS_BEARER_PREFIX}${TOK.host}`]);
      ws.on('open', () => {
        ws.close();
        resolve(101);
      });
      ws.on('unexpected-response', (_req, res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      ws.on('error', () => {});
    });
    assert.equal(missingOriginStatus, 403);

    // Custom domain https://www.mafiag.me MUST be allowed on WS upgrade
    const customDomainStatus = await new Promise<number>((resolve) => {
      const ws = new WebSocket(wsUrl, [WS_SUBPROTOCOL, `${WS_BEARER_PREFIX}${TOK.host}`], {
        origin: 'https://www.mafiag.me',
      });
      ws.on('open', () => {
        ws.close();
        resolve(101);
      });
      ws.on('unexpected-response', (_req, res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      ws.on('error', () => {});
    });
    assert.equal(customDomainStatus, 101);

    // /api/health hides missing_tables and database_issue in production and sends strict API CSP
    const healthRes = await fetch(`${baseUrl}/api/health?check_db=1`, {
      headers: { Origin: 'https://www.mafiag.me' },
    });
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('access-control-allow-origin'), 'https://www.mafiag.me');
    assert.equal(
      healthRes.headers.get('content-security-policy'),
      "default-src 'none'; frame-ancestors 'none'"
    );
    assert.equal(healthRes.headers.get('x-permitted-cross-domain-policies'), 'none');
    const healthBody = (await healthRes.json()) as Record<string, unknown>;
    assert.equal(healthBody.missing_tables, undefined);
    assert.equal(healthBody.database_issue, undefined);
  } finally {
    await prodServer.close();
  }
});

test('19. WebSocket inbound message flood closes socket with policy violation code 1008', async () => {
  const h = await startTestServer();
  try {
    const closeCode = await new Promise<number>((resolve, reject) => {
      const ws = new WebSocket(h.wsUrl, [WS_SUBPROTOCOL, `${WS_BEARER_PREFIX}${TOK.host}`]);
      const timer = setTimeout(() => {
        ws.terminate();
        reject(new Error('Expected WS flood close within 3s'));
      }, 3000);
      ws.on('open', () => {
        for (let i = 0; i < 25; i++) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      });
      ws.on('close', (code) => {
        clearTimeout(timer);
        resolve(code);
      });
      ws.on('error', () => {});
    });
    assert.equal(closeCode, 1008);
  } finally {
    await h.close();
  }
});

test('20. Unicode zero-width/bidi characters are stripped and chatMessage rate limit triggers 429', async () => {
  const h = await startTestServer();
  try {
    const profRes = await apiJson<{ profile: { username: string } }>(
      h.baseUrl,
      '/api/profile',
      {
        method: 'POST',
        token: TOK.host,
        body: { username: 'A\u202E\u200Blex\uFEFF', avatar_id: 0 },
      }
    );
    assert.equal(profRes.status, 200);
    assert.equal(profRes.body.profile.username, 'Alex');

    // Setup 5-player room and enter discussion
    const tokens = [TOK.host, TOK.p2, TOK.p3, TOK.p4, TOK.p5];
    const createRes = await apiJson<{ room: { id: string; code: string } }>(
      h.baseUrl,
      '/api/rooms',
      { method: 'POST', token: TOK.host, body: { timer_preset: 'fast' } }
    );
    const { id: roomId, code } = createRes.body.room;
    for (const tok of tokens.slice(1)) {
      await apiJson(h.baseUrl, '/api/rooms/join', { method: 'POST', token: tok, body: { code } });
      await apiJson(h.baseUrl, `/api/rooms/${roomId}/ready`, {
        method: 'POST',
        token: tok,
        body: { is_ready: true },
      });
    }
    const startRes = await apiJson<{ snapshot: ClientGameSnapshot }>(
      h.baseUrl,
      `/api/rooms/${roomId}/start`,
      { method: 'POST', token: TOK.host }
    );
    const gameId = startRes.body.snapshot.game!.id;
    const game = h.instance.engine.games.get(gameId)!;
    // Keep everyone alive through role_reveal (15s fast timer) -> night -> morning -> discussion
    game.players.forEach((p) => (p.is_alive = true));
    h.advanceClock(20_000);
    await apiJson(h.baseUrl, `/api/games/${gameId}/advance`, {
      method: 'POST',
      token: TOK.host,
      body: { expected_phase: 'role_reveal' },
    });
    h.advanceClock(60_000);
    await apiJson(h.baseUrl, `/api/games/${gameId}/advance`, {
      method: 'POST',
      token: TOK.host,
      body: { expected_phase: 'night' },
    });
    h.advanceClock(60_000);
    await apiJson(h.baseUrl, `/api/games/${gameId}/advance`, {
      method: 'POST',
      token: TOK.host,
      body: { expected_phase: 'morning' },
    });

    const msgRes = await apiJson<{ message: { body: string } }>(
      h.baseUrl,
      `/api/games/${gameId}/messages`,
      {
        method: 'POST',
        token: TOK.host,
        body: { channel: 'day', body: 'hi\u202E\u200B there\uFEFF' },
      }
    );
    assert.equal(msgRes.status, 200);
    assert.equal(msgRes.body.message.body, 'hi there');

    // Remaining 7 allowed messages succeed, 9th within 10s hits chatMessage 429
    let hit429 = false;
    for (let i = 0; i < 10; i++) {
      const r = await apiJson(h.baseUrl, `/api/games/${gameId}/messages`, {
        method: 'POST',
        token: TOK.host,
        body: { channel: 'day', body: `spam ${i}` },
      });
      if (r.status === 429) {
        hit429 = true;
        break;
      }
    }
    assert.equal(hit429, true);
  } finally {
    await h.close();
  }
});

test('21. joinRoom rejects expired rooms with ROOM_NOT_FOUND', async () => {
  const h = await startTestServer();
  try {
    await apiJson(h.baseUrl, '/api/profile', {
      method: 'POST',
      token: TOK.host,
      body: { username: 'HostExp', avatar_id: 0 },
    });
    await apiJson(h.baseUrl, '/api/profile', {
      method: 'POST',
      token: TOK.p2,
      body: { username: 'LateJoin', avatar_id: 1 },
    });
    const createRes = await apiJson<{ room: { id: string; code: string } }>(
      h.baseUrl,
      '/api/rooms',
      { method: 'POST', token: TOK.host, body: { timer_preset: 'fast' } }
    );
    const { code } = createRes.body.room;

    // Advance clock past room expiry (2 hours + buffer)
    h.advanceClock(3 * 60 * 60 * 1000);

    const joinRes = await apiJson<{ error: { code: string } }>(
      h.baseUrl,
      '/api/rooms/join',
      { method: 'POST', token: TOK.p2, body: { code } }
    );
    assert.equal(joinRes.status, 404);
    assert.equal(joinRes.body.error.code, 'ROOM_NOT_FOUND');
  } finally {
    await h.close();
  }
});



