import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  GameHistoryEntry,
  LeaderboardEntry,
  MatchWinner,
  PlayerStats,
  Profile,
  Role,
  Team,
} from '../shared/types.ts';

export interface SupabaseConfig {
  url: string;
  /** Backend-only Supabase secret key (`sb_secret_...` preferred, legacy `service_role` JWT supported) */
  secretKey: string;
  keyType: 'secret' | 'legacy_service_role';
}

export interface CompletedMatchPlayerPayload {
  user_id: string;
  email?: string | null;
  username: string;
  avatar_id: number;
  role: Role;
  team: Team;
  survived: boolean;
  won: boolean;
  kills: number;
  correct_votes: number;
}

export interface CompletedMatchPayload {
  match_id: string;
  room_id: string;
  room_code: string;
  winner_team: MatchWinner;
  jester_enabled?: boolean;
  jester_winner_user_id?: string | null;
  jester_won?: boolean;
  days_played: number;
  player_count: number;
  human_count: number;
  mafia_count?: number;
  doctor_count?: number;
  detective_count?: number;
  started_at: string;
  ended_at: string;
  players: CompletedMatchPlayerPayload[];
}

export interface ProfileStatsHistoryBundle {
  profile: Profile | null;
  stats: PlayerStats;
  history: GameHistoryEntry[];
}

export interface MatchPersistenceResult {
  applied: boolean;
  alreadyRecorded: boolean;
  playersRecorded: number;
}

export interface DatabaseHealthResult {
  ok: boolean;
  schemaReady: boolean;
  provider: string;
  missingTables: string[];
  error?: string;
}

export interface PersistentDatabaseRepository {
  readonly isConfigured: boolean;
  readonly providerName: string;
  verifyConnection(): Promise<DatabaseHealthResult>;
  ensureUser(input: {
    uid: string;
    email: string | null;
    username: string;
    avatar_id: number;
  }): Promise<Profile>;
  upsertUserProfile(input: {
    uid: string;
    email: string | null;
    username: string;
    avatar_id: number;
  }): Promise<Profile>;
  getUserProfileAndStats(uid: string): Promise<ProfileStatsHistoryBundle>;
  getLeaderboard(limit?: number): Promise<LeaderboardEntry[]>;
  recordCompletedMatch(payload: CompletedMatchPayload): Promise<MatchPersistenceResult>;
}

function cleanEnv(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Reads Supabase PostgreSQL credentials strictly from server-side process.env.
 * Prefers the modern `SUPABASE_SECRET_KEY` (`sb_secret_...`) and falls back to
 * legacy `SUPABASE_SERVICE_ROLE_KEY` for backward compatibility.
 * Never reads VITE_* variables, rejects publishable (`sb_publishable_...`) keys,
 * and never exposes backend keys to clients.
 */
export function getSupabaseConfig(
  env: Record<string, string | undefined> = process.env
): SupabaseConfig | null {
  const url = cleanEnv(env.SUPABASE_URL);
  const explicitSecret = cleanEnv(env.SUPABASE_SECRET_KEY);
  const legacyServiceRole = cleanEnv(env.SUPABASE_SERVICE_ROLE_KEY);
  const secretKey = explicitSecret || legacyServiceRole;

  if (!url || !secretKey) {
    return null;
  }

  // Never allow a browser publishable key in the privileged server slot
  if (secretKey.startsWith('sb_publishable_')) {
    console.warn(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'warn',
        event: 'supabase_invalid_key_type',
        detail:
          'SUPABASE_SECRET_KEY received a publishable key (sb_publishable_*). Use a server-only secret key (sb_secret_*).',
      })
    );
    return null;
  }

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }

    // Supabase project URLs must be the base origin (https://<project-ref>.supabase.co).
    // Pasting a REST endpoint like https://<ref>.supabase.co/rest/v1 causes PostgREST PGRST125.
    let normalizedUrl: string;
    if (
      parsed.hostname.endsWith('.supabase.co') ||
      parsed.hostname.endsWith('.supabase.in')
    ) {
      normalizedUrl = parsed.origin;
    } else {
      normalizedUrl = `${parsed.origin}${parsed.pathname}`
        .replace(/\/(rest|auth|storage|realtime|functions|graphql)\/v\d+.*$/i, '')
        .replace(/\/+$/, '');
    }

    const keyType: SupabaseConfig['keyType'] = secretKey.startsWith('sb_secret_')
      ? 'secret'
      : 'legacy_service_role';
    return {
      url: normalizedUrl,
      secretKey,
      keyType,
    };
  } catch {
    return null;
  }
}

export function computeWinRate(gamesPlayed: number, gamesWon: number): number {
  if (gamesPlayed <= 0) return 0;
  return Math.round((gamesWon / gamesPlayed) * 10000) / 100;
}

export function buildEmptyPlayerStats(userId: string): PlayerStats {
  return {
    user_id: userId,
    games_played: 0,
    wins: 0,
    losses: 0,
    win_rate: 0,
    wins_as_mafia: 0,
    wins_as_town: 0,
    wins_as_jester: 0,
    kills: 0,
    correct_votes: 0,
  };
}

function sanitizeUsername(raw: string): string {
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 20);
  return cleaned.length >= 2 ? cleaned : 'Operative';
}

function clampAvatar(raw: number): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(11, n));
}

function extractDbErrorMeta(err: unknown): { code: string; message: string; hint: string } {
  const raw =
    err && typeof err === 'object' && 'cause' in err && (err as { cause?: unknown }).cause
      ? (err as { cause: unknown }).cause
      : err;
  if (raw && typeof raw === 'object') {
    const rec = raw as { code?: unknown; message?: unknown; hint?: unknown };
    return {
      code: typeof rec.code === 'string' ? rec.code : '',
      message: typeof rec.message === 'string' ? rec.message : '',
      hint: typeof rec.hint === 'string' ? rec.hint : '',
    };
  }
  return {
    code: '',
    message: err instanceof Error ? err.message : 'Database request failed',
    hint: '',
  };
}

/**
 * Returns true when a Supabase/PostgREST error indicates missing tables or columns
 * (e.g. migration 001_init_mafia_schema.sql has not yet been executed in Supabase).
 */
export function isSupabaseSchemaError(err: unknown): boolean {
  const { code, message } = extractDbErrorMeta(err);
  if (code === '42P01' || code === '42703' || code === 'PGRST205' || code === 'PGRST204') {
    return true;
  }
  const lower = message.toLowerCase();
  return (
    lower.includes('could not find the table') ||
    lower.includes('schema cache') ||
    (lower.includes('relation') && lower.includes('does not exist')) ||
    (lower.includes('column') && lower.includes('does not exist'))
  );
}

function logDbError(operation: string, err: unknown): void {
  const meta = extractDbErrorMeta(err);
  if (isSupabaseSchemaError(err)) {
    console.warn(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'warn',
        event: 'database_schema_mismatch',
        operation,
        code: meta.code || undefined,
        detail: meta.message || 'Database schema not ready',
        action: 'Run supabase/migrations/001_init_mafia_schema.sql in Supabase SQL Editor.',
      })
    );
    return;
  }
  console.error(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'error',
      event: 'database_operation_failed',
      operation,
      code: meta.code || undefined,
      detail: meta.message || 'Database request failed',
      hint: meta.hint || undefined,
    })
  );
}

interface UserRow {
  id: string;
  username: string;
  avatar_id: number;
  games_played: number;
  games_won: number;
  games_lost: number;
  wins_as_mafia: number;
  wins_as_town: number;
  wins_as_jester?: number;
  kills: number;
  correct_votes: number;
  win_rate: number | string;
  created_at: string;
}

interface MatchPlayerJoinRow {
  match_id: string;
  user_id: string;
  role: Role;
  team: Team;
  survived: boolean;
  won: boolean;
  created_at: string;
  matches:
    | {
        winner_team: MatchWinner;
        days_played: number;
        player_count: number;
        ended_at: string;
      }
    | Array<{
        winner_team: MatchWinner;
        days_played: number;
        player_count: number;
        ended_at: string;
      }>
    | null;
}

/**
 * Production Supabase PostgreSQL repository backed by SUPABASE_SECRET_KEY
 * (`sb_secret_...`, with legacy `SUPABASE_SERVICE_ROLE_KEY` fallback).
 */
export class SupabaseDatabaseRepository implements PersistentDatabaseRepository {
  readonly isConfigured = true;
  readonly providerName = 'supabase_postgres';
  private readonly client: SupabaseClient;

  constructor(config: SupabaseConfig) {
    this.client = createClient(config.url, config.secretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }

  async verifyConnection(): Promise<DatabaseHealthResult> {
    const tableProbes: Array<{ table: string; columns: string }> = [
      {
        table: 'users',
        columns:
          'id, email, username, avatar_id, games_played, games_won, games_lost, wins_as_mafia, wins_as_town, kills, correct_votes, win_rate, created_at',
      },
      {
        table: 'matches',
        columns: 'id, room_id, room_code, winner_team, days_played, player_count, ended_at',
      },
      {
        table: 'match_players',
        columns: 'id, match_id, user_id, role, team, survived, won, created_at',
      },
    ];
    const missingTables: string[] = [];
    const schemaIssues: string[] = [];

    try {
      for (const probe of tableProbes) {
        const { error } = await this.client
          .from(probe.table)
          .select(probe.columns)
          .limit(1);

        if (error) {
          const code = (error as { code?: string }).code ?? '';
          const msg = error.message ?? '';
          const details = (error as { details?: string }).details ?? '';
          const hint = (error as { hint?: string }).hint ?? '';
          const lower = msg.toLowerCase();
          if (
            code === '42P01' ||
            code === 'PGRST205' ||
            lower.includes('could not find the table') ||
            (lower.includes('relation') && lower.includes('does not exist'))
          ) {
            missingTables.push(probe.table);
            continue;
          }
          if (
            code === '42703' ||
            code === 'PGRST204' ||
            (lower.includes('column') && lower.includes('does not exist'))
          ) {
            schemaIssues.push(`[${code || '42703'}] ${probe.table}: ${msg}`);
            continue;
          }
          logDbError(`verifyConnection:${probe.table}`, error);
          return {
            ok: false,
            schemaReady: false,
            provider: this.providerName,
            missingTables,
            error: `[${code || 'DB_ERROR'}] ${probe.table}: ${msg}${details ? ` (${details})` : ''}${hint ? ` [hint: ${hint}]` : ''}`.slice(0, 260),
          };
        }
      }

      if (missingTables.length > 0 || schemaIssues.length > 0) {
        const parts: string[] = [];
        if (missingTables.length > 0) {
          parts.push(`Missing tables: ${missingTables.join(', ')}`);
        }
        if (schemaIssues.length > 0) {
          parts.push(schemaIssues.join('; '));
        }
        return {
          ok: true,
          schemaReady: false,
          provider: this.providerName,
          missingTables,
          error: parts.join(' | ').slice(0, 260),
        };
      }

      return {
        ok: true,
        schemaReady: true,
        provider: this.providerName,
        missingTables: [],
      };
    } catch (err) {
      logDbError('verifyConnection', err);
      return {
        ok: false,
        schemaReady: false,
        provider: this.providerName,
        missingTables,
        error: 'Database connection check failed.',
      };
    }
  }

  async ensureUser(input: {
    uid: string;
    email: string | null;
    username: string;
    avatar_id: number;
  }): Promise<Profile> {
    try {
      const { data: existing, error: selectErr } = await this.client
        .from('users')
        .select('id, username, avatar_id, created_at')
        .eq('id', input.uid)
        .maybeSingle();

      if (selectErr) throw selectErr;
      if (existing) {
        return {
          id: existing.id,
          username: existing.username,
          avatar_id: clampAvatar(existing.avatar_id),
          created_at: existing.created_at,
        };
      }

      const username = sanitizeUsername(input.username);
      const avatarId = clampAvatar(input.avatar_id);

      const { data: inserted, error: insertErr } = await this.client
        .from('users')
        .upsert(
          {
            id: input.uid,
            email: input.email ? input.email.trim().slice(0, 254) : null,
            username,
            avatar_id: avatarId,
          },
          { onConflict: 'id', ignoreDuplicates: true }
        )
        .select('id, username, avatar_id, created_at')
        .maybeSingle();

      if (insertErr) throw insertErr;
      if (inserted) {
        return {
          id: inserted.id,
          username: inserted.username,
          avatar_id: clampAvatar(inserted.avatar_id),
          created_at: inserted.created_at,
        };
      }

      // Row created concurrently — re-read cleanly
      const { data: refetch, error: refetchErr } = await this.client
        .from('users')
        .select('id, username, avatar_id, created_at')
        .eq('id', input.uid)
        .single();

      if (refetchErr) throw refetchErr;
      return {
        id: refetch.id,
        username: refetch.username,
        avatar_id: clampAvatar(refetch.avatar_id),
        created_at: refetch.created_at,
      };
    } catch (err) {
      logDbError('ensureUser', err);
      throw new Error('Failed to load or create player profile.', { cause: err });
    }
  }

  async upsertUserProfile(input: {
    uid: string;
    email: string | null;
    username: string;
    avatar_id: number;
  }): Promise<Profile> {
    try {
      const username = sanitizeUsername(input.username);
      const avatarId = clampAvatar(input.avatar_id);
      const nowIso = new Date().toISOString();

      const { data, error } = await this.client
        .from('users')
        .upsert(
          {
            id: input.uid,
            email: input.email ? input.email.trim().slice(0, 254) : null,
            username,
            avatar_id: avatarId,
            updated_at: nowIso,
          },
          { onConflict: 'id' }
        )
        .select('id, username, avatar_id, created_at')
        .single();

      if (error) throw error;
      return {
        id: data.id,
        username: data.username,
        avatar_id: clampAvatar(data.avatar_id),
        created_at: data.created_at,
      };
    } catch (err) {
      logDbError('upsertUserProfile', err);
      throw new Error('Failed to save player profile.', { cause: err });
    }
  }

  async getUserProfileAndStats(uid: string): Promise<ProfileStatsHistoryBundle> {
    try {
      const [userResult, historyResult] = await Promise.all([
        this.client
          .from('users')
          .select(
            'id, username, avatar_id, games_played, games_won, games_lost, wins_as_mafia, wins_as_town, wins_as_jester, kills, correct_votes, win_rate, created_at'
          )
          .eq('id', uid)
          .maybeSingle<UserRow>(),
        this.client
          .from('match_players')
          .select(
            'match_id, user_id, role, team, survived, won, created_at, matches(winner_team, days_played, player_count, ended_at)'
          )
          .eq('user_id', uid)
          .order('created_at', { ascending: false })
          .limit(30),
      ]);

      if (userResult.error) throw userResult.error;
      if (historyResult.error) throw historyResult.error;

      const userRow = userResult.data;
      const profile: Profile | null = userRow
        ? {
            id: userRow.id,
            username: userRow.username,
            avatar_id: clampAvatar(userRow.avatar_id),
            created_at: userRow.created_at,
          }
        : null;

      const gamesPlayed = Number(userRow?.games_played ?? 0);
      const gamesWon = Number(userRow?.games_won ?? 0);
      const gamesLost = Number(userRow?.games_lost ?? Math.max(0, gamesPlayed - gamesWon));
      const winRate =
        userRow?.win_rate !== undefined
          ? Number(userRow.win_rate)
          : computeWinRate(gamesPlayed, gamesWon);

      const stats: PlayerStats = {
        user_id: uid,
        games_played: gamesPlayed,
        wins: gamesWon,
        losses: gamesLost,
        win_rate: winRate,
        wins_as_mafia: Number(userRow?.wins_as_mafia ?? 0),
        wins_as_town: Number(userRow?.wins_as_town ?? 0),
        wins_as_jester: Number(userRow?.wins_as_jester ?? 0),
        kills: Number(userRow?.kills ?? 0),
        correct_votes: Number(userRow?.correct_votes ?? 0),
      };

      const rows = (historyResult.data ?? []) as unknown as MatchPlayerJoinRow[];
      const history: GameHistoryEntry[] = rows.map((row) => {
        const matchMeta = Array.isArray(row.matches) ? row.matches[0] : row.matches;
        const fallbackWinner: MatchWinner =
          row.team === 'mafia' ? (row.won ? 'mafia' : 'town') : row.team === 'town' ? (row.won ? 'town' : 'mafia') : 'town';
        return {
          game_id: row.match_id,
          user_id: row.user_id,
          role: row.role,
          team: row.team,
          winner: matchMeta?.winner_team ?? fallbackWinner,
          survived: Boolean(row.survived),
          won: Boolean(row.won),
          days_played: Number(matchMeta?.days_played ?? 1),
          player_count: Number(matchMeta?.player_count ?? 5),
          ended_at: matchMeta?.ended_at ?? row.created_at,
        };
      });

      return { profile, stats, history };
    } catch (err) {
      logDbError('getUserProfileAndStats', err);
      throw new Error('Failed to load player statistics.', { cause: err });
    }
  }

  async getLeaderboard(limit = 50): Promise<LeaderboardEntry[]> {
    try {
      const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
      // Strictly select non-PII columns — never expose email on public leaderboard
      const { data, error } = await this.client
        .from('users')
        .select('id, username, avatar_id, games_played, games_won, games_lost, win_rate')
        .order('games_won', { ascending: false })
        .order('win_rate', { ascending: false })
        .order('games_played', { ascending: false })
        .order('id', { ascending: true })
        .limit(safeLimit);

      if (error) throw error;

      return (data ?? []).map((row, idx) => {
        const gamesPlayed = Number(row.games_played ?? 0);
        const wins = Number(row.games_won ?? 0);
        const losses = Number(row.games_lost ?? Math.max(0, gamesPlayed - wins));
        const winRate =
          row.win_rate !== undefined ? Number(row.win_rate) : computeWinRate(gamesPlayed, wins);
        return {
          user_id: row.id,
          username: row.username,
          avatar_id: clampAvatar(row.avatar_id),
          games_played: gamesPlayed,
          wins,
          losses,
          win_rate: winRate,
          rank: idx + 1,
        };
      });
    } catch (err) {
      logDbError('getLeaderboard', err);
      throw new Error('Failed to load leaderboard.', { cause: err });
    }
  }

  async recordCompletedMatch(payload: CompletedMatchPayload): Promise<MatchPersistenceResult> {
    try {
      const pMatch = {
        id: payload.match_id,
        room_id: payload.room_id,
        room_code: payload.room_code,
        winner_team: payload.winner_team,
        days_played: payload.days_played,
        player_count: payload.player_count,
        human_count: payload.human_count,
        mafia_count: payload.mafia_count ?? 0,
        doctor_count: payload.doctor_count ?? 0,
        detective_count: payload.detective_count ?? 0,
        jester_enabled: Boolean(payload.jester_enabled),
        jester_winner_user_id: payload.jester_winner_user_id ?? null,
        jester_won: Boolean(payload.jester_won),
        started_at: payload.started_at,
        ended_at: payload.ended_at,
      };

      const pPlayers = payload.players.map((p) => ({
        user_id: p.user_id,
        email: p.email ?? null,
        username: sanitizeUsername(p.username),
        avatar_id: clampAvatar(p.avatar_id),
        role: p.role,
        team: p.team,
        survived: Boolean(p.survived),
        won: Boolean(p.won),
        kills: Math.max(0, Math.floor(p.kills)),
        correct_votes: Math.max(0, Math.floor(p.correct_votes)),
      }));

      const { data, error } = await this.client.rpc('record_completed_match', {
        p_match: pMatch,
        p_players: pPlayers,
      });

      if (error) throw error;

      const parsed = (data ?? {}) as {
        applied?: boolean;
        already_recorded?: boolean;
        players_recorded?: number;
      };

      return {
        applied: Boolean(parsed.applied),
        alreadyRecorded: Boolean(parsed.already_recorded),
        playersRecorded: Number(parsed.players_recorded ?? 0),
      };
    } catch (err) {
      logDbError('recordCompletedMatch', err);
      throw new Error('Failed to persist completed match statistics.', { cause: err });
    }
  }
}

/**
 * Deterministic in-memory model of the PostgreSQL schema (`users`, `matches`,
 * `match_players`, generated `win_rate`, composite uniqueness, and idempotent
 * `recordCompletedMatch`) used by automated backend tests to verify full-stack
 * persistence across server restarts without requiring live external network calls.
 */
export class InMemorySqlModelRepository implements PersistentDatabaseRepository {
  readonly isConfigured = true;
  readonly providerName = 'in_memory_sql_model';

  async verifyConnection(): Promise<DatabaseHealthResult> {
    return {
      ok: true,
      schemaReady: true,
      provider: this.providerName,
      missingTables: [],
    };
  }

  readonly usersTable = new Map<
    string,
    {
      id: string;
      email: string | null;
      username: string;
      avatar_id: number;
      games_played: number;
      games_won: number;
      games_lost: number;
      wins_as_mafia: number;
      wins_as_town: number;
      wins_as_jester: number;
      kills: number;
      correct_votes: number;
      created_at: string;
      updated_at: string;
    }
  >();

  readonly matchesTable = new Map<
    string,
    {
      id: string;
      room_id: string;
      room_code: string;
      winner_team: MatchWinner;
      jester_enabled: boolean;
      jester_winner_user_id: string | null;
      jester_won: boolean;
      days_played: number;
      player_count: number;
      human_count: number;
      mafia_count: number;
      doctor_count: number;
      detective_count: number;
      status: 'completed';
      started_at: string;
      ended_at: string;
    }
  >();

  readonly matchPlayersTable = new Map<
    string,
    {
      match_id: string;
      user_id: string;
      username_snapshot: string;
      avatar_id_snapshot: number;
      role: Role;
      team: Team;
      survived: boolean;
      won: boolean;
      kills: number;
      correct_votes: number;
      created_at: string;
    }
  >();

  async ensureUser(input: {
    uid: string;
    email: string | null;
    username: string;
    avatar_id: number;
  }): Promise<Profile> {
    const existing = this.usersTable.get(input.uid);
    if (existing) {
      return {
        id: existing.id,
        username: existing.username,
        avatar_id: existing.avatar_id,
        created_at: existing.created_at,
      };
    }
    const now = new Date().toISOString();
    const row = {
      id: input.uid,
      email: input.email,
      username: sanitizeUsername(input.username),
      avatar_id: clampAvatar(input.avatar_id),
      games_played: 0,
      games_won: 0,
      games_lost: 0,
      wins_as_mafia: 0,
      wins_as_town: 0,
      wins_as_jester: 0,
      kills: 0,
      correct_votes: 0,
      created_at: now,
      updated_at: now,
    };
    this.usersTable.set(input.uid, row);
    return {
      id: row.id,
      username: row.username,
      avatar_id: row.avatar_id,
      created_at: row.created_at,
    };
  }

  async upsertUserProfile(input: {
    uid: string;
    email: string | null;
    username: string;
    avatar_id: number;
  }): Promise<Profile> {
    const now = new Date().toISOString();
    const existing = this.usersTable.get(input.uid);
    if (existing) {
      existing.username = sanitizeUsername(input.username);
      existing.avatar_id = clampAvatar(input.avatar_id);
      if (input.email) existing.email = input.email;
      existing.updated_at = now;
      return {
        id: existing.id,
        username: existing.username,
        avatar_id: existing.avatar_id,
        created_at: existing.created_at,
      };
    }
    return this.ensureUser(input);
  }

  async getUserProfileAndStats(uid: string): Promise<ProfileStatsHistoryBundle> {
    const row = this.usersTable.get(uid);
    const profile: Profile | null = row
      ? {
          id: row.id,
          username: row.username,
          avatar_id: row.avatar_id,
          created_at: row.created_at,
        }
      : null;

    const stats: PlayerStats = row
      ? {
          user_id: uid,
          games_played: row.games_played,
          wins: row.games_won,
          losses: row.games_lost,
          win_rate: computeWinRate(row.games_played, row.games_won),
          wins_as_mafia: row.wins_as_mafia,
          wins_as_town: row.wins_as_town,
          wins_as_jester: row.wins_as_jester,
          kills: row.kills,
          correct_votes: row.correct_votes,
        }
      : buildEmptyPlayerStats(uid);

    const history: GameHistoryEntry[] = Array.from(this.matchPlayersTable.values())
      .filter((mp) => mp.user_id === uid)
      .map((mp) => {
        const match = this.matchesTable.get(mp.match_id);
        const fallbackWinner: MatchWinner =
          mp.team === 'mafia' ? (mp.won ? 'mafia' : 'town') : mp.team === 'town' ? (mp.won ? 'town' : 'mafia') : 'town';
        return {
          game_id: mp.match_id,
          user_id: mp.user_id,
          role: mp.role,
          team: mp.team,
          winner: match?.winner_team ?? fallbackWinner,
          survived: mp.survived,
          won: mp.won,
          days_played: match?.days_played ?? 1,
          player_count: match?.player_count ?? 5,
          ended_at: match?.ended_at ?? mp.created_at,
        };
      })
      .sort((a, b) => b.ended_at.localeCompare(a.ended_at))
      .slice(0, 30);

    return { profile, stats, history };
  }

  async getLeaderboard(limit = 50): Promise<LeaderboardEntry[]> {
    const rows = Array.from(this.usersTable.values())
      .map((row) => ({
        user_id: row.id,
        username: row.username,
        avatar_id: row.avatar_id,
        games_played: row.games_played,
        wins: row.games_won,
        losses: row.games_lost,
        win_rate: computeWinRate(row.games_played, row.games_won),
      }))
      .sort((a, b) => {
        if (b.wins !== a.wins) return b.wins - a.wins;
        if (b.win_rate !== a.win_rate) return b.win_rate - a.win_rate;
        if (b.games_played !== a.games_played) return b.games_played - a.games_played;
        return a.user_id.localeCompare(b.user_id);
      })
      .slice(0, limit);

    return rows.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  }

  async recordCompletedMatch(payload: CompletedMatchPayload): Promise<MatchPersistenceResult> {
    if (this.matchesTable.has(payload.match_id)) {
      return { applied: false, alreadyRecorded: true, playersRecorded: 0 };
    }

    this.matchesTable.set(payload.match_id, {
      id: payload.match_id,
      room_id: payload.room_id,
      room_code: payload.room_code,
      winner_team: payload.winner_team,
      jester_enabled: Boolean(payload.jester_enabled),
      jester_winner_user_id: payload.jester_winner_user_id ?? null,
      jester_won: Boolean(payload.jester_won),
      days_played: payload.days_played,
      player_count: payload.player_count,
      human_count: payload.human_count,
      mafia_count: payload.mafia_count ?? 0,
      doctor_count: payload.doctor_count ?? 0,
      detective_count: payload.detective_count ?? 0,
      status: 'completed',
      started_at: payload.started_at,
      ended_at: payload.ended_at,
    });

    let recorded = 0;
    for (const p of payload.players) {
      await this.ensureUser({
        uid: p.user_id,
        email: p.email ?? null,
        username: p.username,
        avatar_id: p.avatar_id,
      });

      const compositeKey = `${payload.match_id}:${p.user_id}`;
      if (this.matchPlayersTable.has(compositeKey)) {
        continue;
      }

      this.matchPlayersTable.set(compositeKey, {
        match_id: payload.match_id,
        user_id: p.user_id,
        username_snapshot: sanitizeUsername(p.username),
        avatar_id_snapshot: clampAvatar(p.avatar_id),
        role: p.role,
        team: p.team,
        survived: p.survived,
        won: p.won,
        kills: Math.max(0, Math.floor(p.kills)),
        correct_votes: Math.max(0, Math.floor(p.correct_votes)),
        created_at: payload.ended_at,
      });

      const userRow = this.usersTable.get(p.user_id)!;
      userRow.games_played += 1;
      if (p.won) {
        userRow.games_won += 1;
        if (p.team === 'mafia') userRow.wins_as_mafia += 1;
        else if (p.team === 'neutral') userRow.wins_as_jester += 1;
        else userRow.wins_as_town += 1;
      } else {
        userRow.games_lost += 1;
      }
      userRow.kills += Math.max(0, Math.floor(p.kills));
      userRow.correct_votes += Math.max(0, Math.floor(p.correct_votes));
      userRow.updated_at = payload.ended_at;
      recorded += 1;
    }

    return { applied: true, alreadyRecorded: false, playersRecorded: recorded };
  }
}

export function createSupabaseRepositoryFromEnv(
  env: Record<string, string | undefined> = process.env
): PersistentDatabaseRepository | null {
  const config = getSupabaseConfig(env);
  if (!config) return null;
  return new SupabaseDatabaseRepository(config);
}
