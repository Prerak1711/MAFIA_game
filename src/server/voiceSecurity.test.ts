import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createMafiaServer, type MafiaServerInstance } from './appFactory.ts';
import { AuthVerificationError, type TokenVerifier } from './firebaseAdmin.ts';
import type { MintTokenParams, VoiceTransportAdapter } from './voiceService.ts';
import type { ClientGameSnapshot, VoiceTokenResponse } from '../shared/types.ts';

class SpyVoiceAdapter implements VoiceTransportAdapter {
  readonly wsUrl = 'wss://mock-mafia.livekit.cloud';
  readonly roomHmacSecret = 'spy-hmac-secret-test-key-0123456789';

  minted: MintTokenParams[] = [];
  removedParticipants: Array<{ roomName: string; uid: string }> = [];
  deletedRooms: string[] = [];

  async mintToken(params: MintTokenParams): Promise<string> {
    this.minted.push(params);
    return `lkjwt.${params.roomName}.${params.uid}`;
  }

  async removeParticipant(roomName: string, uid: string): Promise<void> {
    this.removedParticipants.push({ roomName, uid });
  }

  async deleteRoom(roomName: string): Promise<void> {
    this.deletedRooms.push(roomName);
  }

  resetLogs(): void {
    this.minted = [];
    this.removedParticipants = [];
    this.deletedRooms = [];
  }
}

const TOKENS: Record<string, string> = {
  'jwt-host-0001': 'uid_host',
  'jwt-p2-000002': 'uid_p2',
  'jwt-p3-000003': 'uid_p3',
  'jwt-p4-000004': 'uid_p4',
  'jwt-p5-000005': 'uid_p5',
  'jwt-p6-000006': 'uid_p6',
  'jwt-out-00007': 'uid_outsider',
};

const verifyToken: TokenVerifier = async (token) => {
  const uid = TOKENS[token];
  if (!uid) {
    throw new AuthVerificationError('INVALID_TOKEN', 'Invalid token.', 401);
  }
  return { uid, email: `${uid}@example.com`, emailVerified: true, name: uid };
};

async function createVoiceTestHarness() {
  let now = 1_750_000_000_000;
  let step = 0;
  const rng = () => {
    step = (step + 1) % 73;
    return step / 73;
  };
  const spyVoice = new SpyVoiceAdapter();

  const instance: MafiaServerInstance = await createMafiaServer({
    isProduction: false,
    mountFrontend: false,
    verifyToken,
    now: () => now,
    rng,
    enableTimers: false,
    voiceAdapter: spyVoice,
  });

  await new Promise<void>((resolve) => instance.server.listen(0, '127.0.0.1', () => resolve()));
  const addr = instance.server.address() as AddressInfo;

  const request = async <T = Record<string, unknown>>(
    path: string,
    opts: { method?: string; token?: string | null; body?: unknown } = {}
  ) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    const res = await fetch(`http://127.0.0.1:${addr.port}${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const json = (await res.json().catch(() => ({}))) as T;
    return { status: res.status, headers: res.headers, json };
  };

  return {
    instance,
    spyVoice,
    request,
    advanceClock: (ms: number) => {
      now += ms;
    },
    close: () => instance.close(),
  };
}

test('Voice API security: Permissions-Policy, auth, membership, spoofing rejection, and full lifecycle eviction', async () => {
  const h = await createVoiceTestHarness();
  try {
    // 1. Verify Permissions-Policy allows self microphone & health exposes voice_enabled without secrets
    const health = await h.request<{ ok: boolean; voice_enabled: boolean }>('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.voice_enabled, true);
    assert.equal(
      health.headers.get('permissions-policy'),
      'camera=(), microphone=(self), geolocation=()'
    );
    assert.equal(JSON.stringify(health.json).includes(h.spyVoice.roomHmacSecret), false);

    // 2. Create 6-player room (guarantees Godfather + Mafia + Detective + Doctor + 2 Civilians)
    const players = [
      { tok: 'jwt-host-0001', uid: 'uid_host', name: 'Host' },
      { tok: 'jwt-p2-000002', uid: 'uid_p2', name: 'P2' },
      { tok: 'jwt-p3-000003', uid: 'uid_p3', name: 'P3' },
      { tok: 'jwt-p4-000004', uid: 'uid_p4', name: 'P4' },
      { tok: 'jwt-p5-000005', uid: 'uid_p5', name: 'P5' },
      { tok: 'jwt-p6-000006', uid: 'uid_p6', name: 'P6' },
    ];
    for (const p of players) {
      await h.request('/api/profile', {
        method: 'POST',
        token: p.tok,
        body: { username: p.name, avatar_id: 1 },
      });
    }
    await h.request('/api/profile', {
      method: 'POST',
      token: 'jwt-out-00007',
      body: { username: 'Outsider', avatar_id: 2 },
    });

    const createRes = await h.request<{ snapshot: ClientGameSnapshot }>('/api/rooms', {
      method: 'POST',
      token: 'jwt-host-0001',
      body: { timer_preset: 'fast', reveal_role_on_death: true },
    });
    const roomId = createRes.json.snapshot.room!.id;
    const roomCode = createRes.json.snapshot.room!.code;

    for (const p of players.slice(1)) {
      await h.request('/api/rooms/join', {
        method: 'POST',
        token: p.tok,
        body: { code: roomCode },
      });
      await h.request(`/api/rooms/${roomId}/ready`, {
        method: 'POST',
        token: p.tok,
        body: { is_ready: true },
      });
    }

    // 3. Unauthenticated & non-member token requests are rejected
    const unauth = await h.request(`/api/rooms/${roomId}/voice/token`, { method: 'POST', body: {} });
    assert.equal(unauth.status, 401);

    const outsider = await h.request(`/api/rooms/${roomId}/voice/token`, {
      method: 'POST',
      token: 'jwt-out-00007',
      body: { channel: 'lobby', role: 'mafia' },
    });
    assert.equal(outsider.status, 403);

    // 4. Lobby voice tokens: all members share same opaque LiveKit room
    const hostLobby = await h.request<VoiceTokenResponse>(`/api/rooms/${roomId}/voice/token`, {
      method: 'POST',
      token: 'jwt-host-0001',
      body: { channel: 'night_mafia', role: 'godfather' }, // spoof attempt must be ignored
    });
    const p2Lobby = await h.request<VoiceTokenResponse>(`/api/rooms/${roomId}/voice/token`, {
      method: 'POST',
      token: 'jwt-p2-000002',
      body: {},
    });
    assert.equal(hostLobby.status, 200);
    assert.equal(hostLobby.json.allowed, true);
    assert.equal(hostLobby.json.channel_kind, 'lobby');
    assert.equal(p2Lobby.json.channel_kind, 'lobby');
    assert.equal(h.spyVoice.minted[0].roomName, h.spyVoice.minted[1].roomName);
    const lobbyLkRoom = h.spyVoice.minted[0].roomName;

    // 5. Kick & Leave eviction check (join outsider temporarily then kick)
    // First test startGame -> lobby LiveKit room is deleted immediately & role_reveal is silent
    h.spyVoice.resetLogs();
    const startRes = await h.request<{ snapshot: ClientGameSnapshot }>(
      `/api/rooms/${roomId}/start`,
      { method: 'POST', token: 'jwt-host-0001' }
    );
    assert.equal(startRes.status, 200);
    const gameId = startRes.json.snapshot.game!.id;
    assert.ok(h.spyVoice.deletedRooms.includes(lobbyLkRoom), 'Lobby LiveKit room must be deleted on startGame');

    const revealVoice = await h.request<VoiceTokenResponse>(`/api/rooms/${roomId}/voice/token`, {
      method: 'POST',
      token: 'jwt-host-0001',
      body: {},
    });
    assert.equal(revealVoice.status, 200);
    assert.equal(revealVoice.json.allowed, false);
    assert.equal(revealVoice.json.reason, 'PHASE_SILENT');
    assert.equal(revealVoice.json.token, undefined);

    // 6. Advance to Night 1 -> verify Mafia/Godfather get identical opaque room while Town roles get PHASE_SILENT
    h.advanceClock(20_000);
    h.instance.engine.advancePhase(gameId, { expectedPhase: 'role_reveal' });
    const internalGame = h.instance.engine.games.get(gameId)!;
    assert.equal(internalGame.phase, 'night');

    const mafiaPlayers = players.filter((p) => internalGame.roles[p.uid].team === 'mafia');
    const townPlayers = players.filter((p) => internalGame.roles[p.uid].team === 'town');
    assert.equal(mafiaPlayers.length, 2);
    assert.equal(townPlayers.length, 4);

    h.spyVoice.resetLogs();
    const mafiaVoiceTokens = await Promise.all(
      mafiaPlayers.map((p) =>
        h.request<VoiceTokenResponse>(`/api/rooms/${roomId}/voice/token`, {
          method: 'POST',
          token: p.tok,
          body: {},
        })
      )
    );
    assert.equal(mafiaVoiceTokens[0].json.allowed, true);
    assert.equal(mafiaVoiceTokens[0].json.channel_kind, 'night_mafia');
    assert.equal(mafiaVoiceTokens[1].json.channel_kind, 'night_mafia');
    assert.equal(h.spyVoice.minted[0].roomName, h.spyVoice.minted[1].roomName);
    const nightMafiaLkRoom = h.spyVoice.minted[0].roomName;

    // Non-Mafia (Detective, Doctor, Civilians) trying to spoof Mafia channel are uniformly denied
    for (const tp of townPlayers) {
      const res = await h.request<VoiceTokenResponse>(`/api/rooms/${roomId}/voice/token`, {
        method: 'POST',
        token: tp.tok,
        body: { channel: 'night_mafia', role: 'mafia', team: 'mafia' },
      });
      assert.equal(res.status, 200);
      assert.equal(res.json.allowed, false);
      assert.equal(res.json.reason, 'PHASE_SILENT');
      assert.equal(res.json.token, undefined);
    }

    // 7. Mafia kills a Town player at Night -> advance to Morning
    const victim = townPlayers[0];
    const survivor = townPlayers[1];
    await h.request(`/api/games/${gameId}/night-action`, {
      method: 'POST',
      token: mafiaPlayers[0].tok,
      body: { action: 'kill', target_id: victim.uid },
    });

    h.spyVoice.resetLogs();
    h.advanceClock(40_000);
    h.instance.engine.advancePhase(gameId, { expectedPhase: 'night' });
    assert.equal(internalGame.phase, 'morning');

    // Mafia night room must be deleted & victim evicted
    assert.ok(h.spyVoice.deletedRooms.includes(nightMafiaLkRoom), 'Night Mafia room must be deleted at dawn');
    assert.ok(
      h.spyVoice.removedParticipants.some((r) => r.uid === victim.uid),
      'Night kill victim must be evicted server-side'
    );

    // 8. Day phase: living player gets Town Square, dead victim gets isolated Shadow Lounge
    h.spyVoice.resetLogs();
    const survivorDay = await h.request<VoiceTokenResponse>(`/api/rooms/${roomId}/voice/token`, {
      method: 'POST',
      token: survivor.tok,
      body: {},
    });
    const deadDay = await h.request<VoiceTokenResponse>(`/api/rooms/${roomId}/voice/token`, {
      method: 'POST',
      token: victim.tok,
      body: { channel: 'day_living' }, // spoof attempt ignored
    });

    assert.equal(survivorDay.json.allowed, true);
    assert.equal(survivorDay.json.channel_kind, 'day_living');
    assert.equal(deadDay.json.allowed, true);
    assert.equal(deadDay.json.channel_kind, 'dead');
    assert.notEqual(
      h.spyVoice.minted[0].roomName,
      h.spyVoice.minted[1].roomName,
      'Dead player MUST be in a separate LiveKit room from living players during Day'
    );
    const dayLivingLkRoom = h.spyVoice.minted[0].roomName;

    // 9. Advance Morning -> Discussion -> Voting -> Eliminate survivor via vote
    h.advanceClock(15_000);
    h.instance.engine.advancePhase(gameId, { expectedPhase: 'morning' });
    h.advanceClock(90_000);
    h.instance.engine.advancePhase(gameId, { expectedPhase: 'discussion' });
    assert.equal(internalGame.phase, 'voting');

    h.spyVoice.resetLogs();
    // All alive players vote for survivor
    const aliveVoters = players.filter(
      (p) => internalGame.players.find((gp) => gp.user_id === p.uid)?.is_alive
    );
    for (const voter of aliveVoters) {
      await h.request(`/api/games/${gameId}/vote`, {
        method: 'POST',
        token: voter.tok,
        body: { target_id: survivor.uid },
      });
    }
    assert.equal(internalGame.phase, 'elimination');
    assert.ok(
      h.spyVoice.removedParticipants.some(
        (r) => r.uid === survivor.uid && r.roomName === dayLivingLkRoom
      ),
      'Eliminated player must be immediately evicted from Day LiveKit room'
    );
    assert.ok(
      h.spyVoice.deletedRooms.includes(dayLivingLkRoom),
      'Day living room must be deleted during silent elimination phase'
    );

    // Elimination phase is silent for all
    const elimVoice = await h.request<VoiceTokenResponse>(`/api/rooms/${roomId}/voice/token`, {
      method: 'POST',
      token: mafiaPlayers[0].tok,
      body: {},
    });
    assert.equal(elimVoice.json.allowed, false);
    assert.equal(elimVoice.json.reason, 'PHASE_SILENT');

    // 10. Advance past elimination -> Mafia wins (2 mafia vs 2 town => mafia >= town) -> game_over
    h.advanceClock(15_000);
    h.instance.engine.advancePhase(gameId, { expectedPhase: 'elimination' });
    assert.equal(internalGame.phase, 'game_over');

    h.spyVoice.resetLogs();
    const postLiving = await h.request<VoiceTokenResponse>(`/api/rooms/${roomId}/voice/token`, {
      method: 'POST',
      token: mafiaPlayers[0].tok,
      body: {},
    });
    const postDead = await h.request<VoiceTokenResponse>(`/api/rooms/${roomId}/voice/token`, {
      method: 'POST',
      token: victim.tok,
      body: {},
    });
    assert.equal(postLiving.json.channel_kind, 'post_game');
    assert.equal(postDead.json.channel_kind, 'post_game');
    assert.equal(h.spyVoice.minted[0].roomName, h.spyVoice.minted[1].roomName);
    const postGameLkRoom = h.spyVoice.minted[0].roomName;

    // 11. Play Again closes post_game room & increments voice_epoch for a fresh Lobby room
    h.spyVoice.resetLogs();
    await h.request(`/api/rooms/${roomId}/play-again`, {
      method: 'POST',
      token: 'jwt-host-0001',
    });
    assert.ok(h.spyVoice.deletedRooms.includes(postGameLkRoom));

    const newLobbyVoice = await h.request<VoiceTokenResponse>(`/api/rooms/${roomId}/voice/token`, {
      method: 'POST',
      token: 'jwt-host-0001',
      body: {},
    });
    assert.equal(newLobbyVoice.json.channel_kind, 'lobby');
    assert.notEqual(
      h.spyVoice.minted[0].roomName,
      lobbyLkRoom,
      'Post-match lobby must rotate voice_epoch to a brand-new opaque LiveKit room'
    );
    const newLobbyLkRoom = h.spyVoice.minted[0].roomName;

    // 12. Kicking a member immediately evicts them from Lobby LiveKit room
    h.spyVoice.resetLogs();
    await h.request(`/api/rooms/${roomId}/kick`, {
      method: 'POST',
      token: 'jwt-host-0001',
      body: { target_user_id: 'uid_p6' },
    });
    assert.ok(
      h.spyVoice.removedParticipants.some(
        (r) => r.uid === 'uid_p6' && r.roomName === newLobbyLkRoom
      ),
      'Kicked player must be immediately evicted from Lobby voice room'
    );
  } finally {
    await h.close();
  }
});
