import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createMafiaServer, type MafiaServerInstance } from './appFactory.ts';
import { AuthVerificationError, type TokenVerifier } from './firebaseAdmin.ts';
import {
  getSupabaseConfig,
  InMemorySqlModelRepository,
  isSupabaseSchemaError,
  type CompletedMatchPayload,
  type PersistentDatabaseRepository,
} from './supabaseDb.ts';

const TEST_USERS = {
  alice: { uid: 'google-uid-alice', email: 'alice@example.com', name: 'Alice Vance', emailVerified: true },
  bob: { uid: 'google-uid-bob', email: 'bob@example.com', name: 'Bob Marlowe', emailVerified: true },
} as const;

const mockVerifyToken: TokenVerifier = async (token: string) => {
  if (token === 'token-alice') return { ...TEST_USERS.alice };
  if (token === 'token-bob') return { ...TEST_USERS.bob };
  throw new AuthVerificationError('INVALID_TOKEN', 'Invalid token', 401);
};

async function startTestServer(
  db: InMemorySqlModelRepository,
  now?: () => number
): Promise<{
  instance: MafiaServerInstance;
  baseUrl: string;
}> {
  const instance = await createMafiaServer({
    isProduction: false,
    mountFrontend: false,
    verifyToken: mockVerifyToken,
    database: db,
    now,
    enableTimers: false,
  });
  await new Promise<void>((resolve) => instance.server.listen(0, '127.0.0.1', resolve));
  const addr = instance.server.address() as AddressInfo;
  return { instance, baseUrl: `http://127.0.0.1:${addr.port}` };
}

test('getSupabaseConfig accepts new SUPABASE_SECRET_KEY (sb_secret_*) and strips quotes', () => {
  const cfg = getSupabaseConfig({
    SUPABASE_URL: ' "https://example.supabase.co/" ',
    SUPABASE_SECRET_KEY: '"sb_secret_test_key_123456"',
  });

  assert.ok(cfg);
  assert.equal(cfg.url, 'https://example.supabase.co');
  assert.equal(cfg.secretKey, 'sb_secret_test_key_123456');
  assert.equal(cfg.keyType, 'secret');
});

test('getSupabaseConfig prefers SUPABASE_SECRET_KEY over legacy SUPABASE_SERVICE_ROLE_KEY', () => {
  const cfg = getSupabaseConfig({
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SECRET_KEY: 'sb_secret_preferred_key',
    SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.legacy',
  });

  assert.ok(cfg);
  assert.equal(cfg.secretKey, 'sb_secret_preferred_key');
  assert.equal(cfg.keyType, 'secret');
});

test('getSupabaseConfig falls back to legacy SUPABASE_SERVICE_ROLE_KEY when SUPABASE_SECRET_KEY is absent', () => {
  const cfg = getSupabaseConfig({
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.legacy',
  });

  assert.ok(cfg);
  assert.equal(cfg.secretKey, 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.legacy');
  assert.equal(cfg.keyType, 'legacy_service_role');
});

test('getSupabaseConfig rejects browser publishable keys (sb_publishable_*)', () => {
  const cfg = getSupabaseConfig({
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SECRET_KEY: 'sb_publishable_do_not_use_on_server',
  });

  assert.equal(cfg, null);
});

test('getSupabaseConfig normalizes SUPABASE_URL when accidental /rest/v1 path is appended', () => {
  const cfg = getSupabaseConfig({
    SUPABASE_URL: 'https://demo-project.supabase.co/rest/v1/',
    SUPABASE_SECRET_KEY: 'sb_secret_test_key_norm',
  });

  assert.ok(cfg);
  assert.equal(cfg.url, 'https://demo-project.supabase.co');
});

test('isSupabaseSchemaError detects PostgREST PGRST205/PGRST204 and PostgreSQL 42P01/42703 schema errors', () => {
  assert.equal(
    isSupabaseSchemaError({
      code: 'PGRST205',
      message: "Could not find the table 'public.users' in the schema cache",
    }),
    true
  );
  assert.equal(
    isSupabaseSchemaError({
      code: '42P01',
      message: 'relation "public.users" does not exist',
    }),
    true
  );
  assert.equal(
    isSupabaseSchemaError({
      code: '42703',
      message: 'column users.games_won does not exist',
    }),
    true
  );
  assert.equal(
    isSupabaseSchemaError({
      code: 'PGRST204',
      message: "Could not find the 'games_won' column of 'users' in the schema cache",
    }),
    true
  );
  assert.equal(
    isSupabaseSchemaError({
      code: 'PGRST125',
      message: 'Invalid path specified in request URL',
    }),
    false
  );
});

test('End-to-end DB integration: Google login persistence, match stats, server restart survival, exact-once idempotency, and PII isolation', async () => {
  const sharedDb = new InMemorySqlModelRepository();
  const s1 = await startTestServer(sharedDb);

  try {
    // 1. Health endpoint reports live database connectivity and schema readiness
    const healthRes = await fetch(`${s1.baseUrl}/api/health?check_db=1`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as {
      ok: boolean;
      database_configured: boolean;
      database_connected: boolean;
      database_schema_ready: boolean;
    };
    assert.equal(health.ok, true);
    assert.equal(health.database_configured, true);
    assert.equal(health.database_connected, true);
    assert.equal(health.database_schema_ready, true);

    // 2. Unauthenticated profile requests are strictly rejected
    const unauthRes = await fetch(`${s1.baseUrl}/api/profile`);
    assert.equal(unauthRes.status, 401);

    // 3. First Google login auto-creates and persists user profile in `users` table
    const loginRes = await fetch(`${s1.baseUrl}/api/profile`, {
      headers: { Authorization: 'Bearer token-alice' },
    });
    assert.equal(loginRes.status, 200);
    const loginBody = (await loginRes.json()) as {
      profile: { id: string; username: string; avatar_id: number };
      stats: { games_played: number; wins: number; losses: number; win_rate: number };
      history: unknown[];
    };
    assert.equal(loginBody.profile.id, TEST_USERS.alice.uid);
    assert.equal(loginBody.profile.username, 'Alice Vance');
    assert.equal(loginBody.stats.games_played, 0);
    assert.equal(loginBody.stats.wins, 0);
    assert.equal(loginBody.stats.losses, 0);
    assert.equal(loginBody.stats.win_rate, 0);

    // Update profile alias & avatar
    const updateRes = await fetch(`${s1.baseUrl}/api/profile`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-alice',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username: 'Inspector Alice', avatar_id: 4 }),
    });
    assert.equal(updateRes.status, 200);

    // 4. Record completed match #1 (Alice wins as Detective, Bob loses as Godfather)
    const match1: CompletedMatchPayload = {
      match_id: 'match-001',
      room_id: 'room-001',
      room_code: 'MAFIA1',
      winner_team: 'town',
      days_played: 3,
      player_count: 5,
      human_count: 2,
      started_at: '2026-12-12T10:00:00.000Z',
      ended_at: '2026-12-12T10:12:00.000Z',
      players: [
        {
          user_id: TEST_USERS.alice.uid,
          email: TEST_USERS.alice.email,
          username: 'Inspector Alice',
          avatar_id: 4,
          role: 'detective',
          team: 'town',
          survived: true,
          won: true,
          kills: 0,
          correct_votes: 2,
        },
        {
          user_id: TEST_USERS.bob.uid,
          email: TEST_USERS.bob.email,
          username: 'Bob Marlowe',
          avatar_id: 1,
          role: 'godfather',
          team: 'mafia',
          survived: false,
          won: false,
          kills: 1,
          correct_votes: 0,
        },
      ],
    };

    const firstWrite = await sharedDb.recordCompletedMatch(match1);
    assert.equal(firstWrite.applied, true);
    assert.equal(firstWrite.alreadyRecorded, false);
    assert.equal(firstWrite.playersRecorded, 2);

    // 5. Idempotency check: re-recording the exact same match_id MUST NOT double-count stats
    const duplicateWrite = await sharedDb.recordCompletedMatch(match1);
    assert.equal(duplicateWrite.applied, false);
    assert.equal(duplicateWrite.alreadyRecorded, true);
    assert.equal(duplicateWrite.playersRecorded, 0);

    // Record completed match #2 (Alice loses as Civilian -> 1W 1L = 50% win_rate)
    const match2: CompletedMatchPayload = {
      match_id: 'match-002',
      room_id: 'room-002',
      room_code: 'MAFIA2',
      winner_team: 'mafia',
      days_played: 2,
      player_count: 5,
      human_count: 2,
      started_at: '2026-12-12T11:00:00.000Z',
      ended_at: '2026-12-12T11:10:00.000Z',
      players: [
        {
          user_id: TEST_USERS.alice.uid,
          email: TEST_USERS.alice.email,
          username: 'Inspector Alice',
          avatar_id: 4,
          role: 'civilian',
          team: 'town',
          survived: false,
          won: false,
          kills: 0,
          correct_votes: 0,
        },
        {
          user_id: TEST_USERS.bob.uid,
          email: TEST_USERS.bob.email,
          username: 'Bob Marlowe',
          avatar_id: 1,
          role: 'mafia',
          team: 'mafia',
          survived: true,
          won: true,
          kills: 1,
          correct_votes: 0,
        },
      ],
    };

    const secondWrite = await sharedDb.recordCompletedMatch(match2);
    assert.equal(secondWrite.applied, true);
    assert.equal(secondWrite.playersRecorded, 2);
  } finally {
    await s1.instance.close();
  }

  // 6. Simulate Render restart & browser refresh: boot brand-new server with empty in-memory state
  const s2 = await startTestServer(sharedDb);
  try {
    const refreshRes = await fetch(`${s2.baseUrl}/api/profile`, {
      headers: { Authorization: 'Bearer token-alice' },
    });
    assert.equal(refreshRes.status, 200);
    const restored = (await refreshRes.json()) as {
      profile: { id: string; username: string; avatar_id: number };
      stats: {
        games_played: number;
        wins: number;
        losses: number;
        win_rate: number;
        wins_as_town: number;
        correct_votes: number;
      };
      history: Array<{ game_id: string; role: string; won: boolean }>;
    };

    assert.equal(restored.profile.username, 'Inspector Alice');
    assert.equal(restored.profile.avatar_id, 4);
    assert.equal(restored.stats.games_played, 2);
    assert.equal(restored.stats.wins, 1);
    assert.equal(restored.stats.losses, 1);
    assert.equal(restored.stats.win_rate, 50);
    assert.equal(restored.stats.wins_as_town, 1);
    assert.equal(restored.stats.correct_votes, 2);
    assert.equal(restored.history.length, 2);
    assert.equal(restored.history[0].game_id, 'match-002');
    assert.equal(restored.history[1].game_id, 'match-001');

    // 7. Public leaderboard returns accurate stats and NEVER leaks private emails
    const lbRes = await fetch(`${s2.baseUrl}/api/leaderboard`);
    assert.equal(lbRes.status, 200);
    const lbJson = (await lbRes.json()) as {
      leaderboard: Array<Record<string, unknown>>;
    };
    assert.equal(lbJson.leaderboard.length, 2);
    for (const entry of lbJson.leaderboard) {
      assert.equal('email' in entry, false, 'Public leaderboard must never leak user email');
      assert.equal(entry.games_played, 2);
      assert.equal(entry.wins, 1);
      assert.equal(entry.losses, 1);
      assert.equal(entry.win_rate, 50);
    }
  } finally {
    await s2.instance.close();
  }
});

test('Game engine finishGame automatically persists match outcome via onMatchCompleted and survives restart', async () => {
  const sharedDb = new InMemorySqlModelRepository();
  let fakeNow = Date.parse('2026-12-13T12:00:00.000Z');
  const s1 = await startTestServer(sharedDb, () => fakeNow);

  try {
    // 1. Alice creates a 5-player room via HTTP (auto-ensuring her DB user profile)
    const createRes = await fetch(`${s1.baseUrl}/api/rooms`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-alice',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ timer_preset: 'fast', reveal_role_on_death: true }),
    });
    assert.equal(createRes.status, 200);
    const { room } = (await createRes.json()) as { room: { id: string } };

    // 2. Fill with 4 bots and start the match
    s1.instance.bots.addBotsToRoom(room.id, 4);
    const started = s1.instance.engine.startGame(room.id, TEST_USERS.alice.uid);
    s1.instance.engine.markRoleRevealReady(started.id, TEST_USERS.alice.uid);

    // 3. Drive match cleanly to game_over by resolving votes until a team wins
    let guard = 0;
    while (guard < 25) {
      guard += 1;
      const g = s1.instance.engine.games.get(started.id)!;
      if (g.status === 'finished') break;
      if (g.phase === 'voting') {
        const alive = g.players.filter((p) => p.is_alive);
        const mafia = alive.find((p) => g.roles[p.user_id].team === 'mafia');
        const target = mafia ?? alive[0];
        for (const voter of alive) {
          if (voter.user_id !== target.user_id) {
            try {
              s1.instance.engine.castVote(g.id, voter.user_id, target.user_id);
            } catch {
              // Already voted
            }
          }
        }
      }
      fakeNow = g.phase_ends_at + 1000;
      s1.instance.engine.advancePhaseByHost(g.id, TEST_USERS.alice.uid, g.phase);
    }

    const finishedGame = s1.instance.engine.games.get(started.id)!;
    assert.equal(finishedGame.status, 'finished');
    await s1.instance.flushPendingPersistence();

    assert.equal(sharedDb.matchesTable.size, 1);
    assert.equal(sharedDb.matchPlayersTable.size, 1); // Only the 1 human player (bots excluded)
  } finally {
    await s1.instance.close();
  }

  // Verify survival after server restart
  const s2 = await startTestServer(sharedDb);
  try {
    const profileRes = await fetch(`${s2.baseUrl}/api/profile`, {
      headers: { Authorization: 'Bearer token-alice' },
    });
    assert.equal(profileRes.status, 200);
    const data = (await profileRes.json()) as {
      stats: { games_played: number; wins: number; losses: number; win_rate: number };
      history: Array<{ game_id: string }>;
    };
    assert.equal(data.stats.games_played, 1);
    assert.equal(data.stats.wins + data.stats.losses, 1);
    assert.equal(data.stats.win_rate, data.stats.wins === 1 ? 100 : 0);
    assert.equal(data.history.length, 1);
  } finally {
    await s2.instance.close();
  }
});

test('API routes return HTTP 200 gracefully (not 500) when Supabase tables have not been migrated yet', async () => {
  const missingTableError = Object.assign(
    new Error("Could not find the table 'public.users' in the schema cache"),
    { code: 'PGRST205' }
  );

  const missingSchemaRepo: PersistentDatabaseRepository = {
    isConfigured: true,
    providerName: 'supabase',
    async verifyConnection() {
      return {
        ok: true,
        schemaReady: false,
        provider: 'supabase',
        missingTables: ['users', 'matches', 'match_players'],
        error: 'Missing tables: users, matches, match_players.',
      };
    },
    async ensureUser() {
      throw missingTableError;
    },
    async upsertUserProfile() {
      throw missingTableError;
    },
    async getUserProfileAndStats() {
      throw missingTableError;
    },
    async recordCompletedMatch() {
      throw missingTableError;
    },
    async getLeaderboard() {
      throw missingTableError;
    },
  };

  const instance = await createMafiaServer({
    isProduction: false,
    mountFrontend: false,
    verifyToken: mockVerifyToken,
    database: missingSchemaRepo,
    enableTimers: false,
  });
  await new Promise<void>((resolve) => instance.server.listen(0, '127.0.0.1', resolve));
  const addr = instance.server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. /api/health?check_db=1 reports connected=true, schema_ready=false, and missing tables
    const healthRes = await fetch(`${baseUrl}/api/health?check_db=1`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as {
      ok: boolean;
      database_connected: boolean;
      database_schema_ready: boolean;
      missing_tables?: string[];
    };
    assert.equal(health.ok, true);
    assert.equal(health.database_connected, true);
    assert.equal(health.database_schema_ready, false);
    assert.deepEqual(health.missing_tables, ['users', 'matches', 'match_players']);

    // 2. GET /api/leaderboard returns 200 with empty array instead of 500
    const lbRes = await fetch(`${baseUrl}/api/leaderboard`);
    assert.equal(lbRes.status, 200);
    const lb = (await lbRes.json()) as { leaderboard: unknown[] };
    assert.deepEqual(lb.leaderboard, []);

    // 3. GET /api/profile returns 200 with fallback profile instead of 500
    const getProfileRes = await fetch(`${baseUrl}/api/profile`, {
      headers: { Authorization: 'Bearer token-alice' },
    });
    assert.equal(getProfileRes.status, 200);
    const getProfile = (await getProfileRes.json()) as {
      profile: { id: string; username: string };
      stats: { games_played: number; wins: number; losses: number; win_rate: number };
    };
    assert.equal(getProfile.profile.id, TEST_USERS.alice.uid);
    assert.equal(getProfile.stats.games_played, 0);

    // 4. POST /api/profile returns 200 and updates fallback profile cleanly instead of 500
    const postProfileRes = await fetch(`${baseUrl}/api/profile`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-alice',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username: 'Detective Alice', avatar_id: 2 }),
    });
    assert.equal(postProfileRes.status, 200);
    const postProfile = (await postProfileRes.json()) as {
      profile: { id: string; username: string; avatar_id: number };
    };
    assert.equal(postProfile.profile.username, 'Detective Alice');
    assert.equal(postProfile.profile.avatar_id, 2);
  } finally {
    await instance.close();
  }
});
