-- =============================================================================
-- MAFIA Multiplayer — Permanent PostgreSQL Schema (Supabase)
-- Migration: 001_init_mafia_schema.sql
--
-- Security Model:
-- - All database reads and writes execute exclusively on the Render Node.js
--   backend using SUPABASE_SECRET_KEY (`sb_secret_...`, which authenticates as
--   the PostgreSQL `service_role`) after verifying Google / Firebase ID tokens
--   server-side.
-- - Direct browser access via `anon` or `authenticated` Supabase roles is
--   strictly denied by Row Level Security (RLS) and REVOKE statements so
--   private user emails and server-authoritative match statistics can never
--   be read or tampered with from a client.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. public.users — Permanent player profiles & aggregated career statistics
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY CHECK (char_length(id) BETWEEN 1 AND 128),
  email TEXT CHECK (email IS NULL OR char_length(email) <= 254),
  username TEXT NOT NULL CHECK (char_length(btrim(username)) BETWEEN 2 AND 20),
  avatar_id INTEGER NOT NULL DEFAULT 0 CHECK (avatar_id BETWEEN 0 AND 11),
  games_played INTEGER NOT NULL DEFAULT 0 CHECK (games_played >= 0),
  games_won INTEGER NOT NULL DEFAULT 0 CHECK (games_won >= 0 AND games_won <= games_played),
  games_lost INTEGER NOT NULL DEFAULT 0 CHECK (
    games_lost >= 0
    AND games_lost <= games_played
    AND (games_won + games_lost) <= games_played
  ),
  wins_as_mafia INTEGER NOT NULL DEFAULT 0 CHECK (wins_as_mafia >= 0),
  wins_as_town INTEGER NOT NULL DEFAULT 0 CHECK (wins_as_town >= 0),
  kills INTEGER NOT NULL DEFAULT 0 CHECK (kills >= 0),
  correct_votes INTEGER NOT NULL DEFAULT 0 CHECK (correct_votes >= 0),
  win_rate NUMERIC(5, 2) GENERATED ALWAYS AS (
    CASE
      WHEN games_played > 0 THEN ROUND((games_won::numeric / games_played::numeric) * 100.0, 2)
      ELSE 0.00
    END
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade-safe column additions if an older public.users table already existed
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS username TEXT NOT NULL DEFAULT 'Operative';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS avatar_id INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS games_played INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS games_won INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS games_lost INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS wins_as_mafia INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS wins_as_town INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS kills INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS correct_votes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS win_rate NUMERIC(5, 2) GENERATED ALWAYS AS (
  CASE
    WHEN games_played > 0 THEN ROUND((games_won::numeric / games_played::numeric) * 100.0, 2)
    ELSE 0.00
  END
) STORED;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- -----------------------------------------------------------------------------
-- 2. public.matches — Completed server-authoritative matches (idempotent PK)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.matches (
  id TEXT PRIMARY KEY CHECK (char_length(id) BETWEEN 1 AND 128),
  room_id TEXT NOT NULL CHECK (char_length(room_id) BETWEEN 1 AND 128),
  room_code TEXT NOT NULL CHECK (char_length(room_code) BETWEEN 1 AND 16),
  winner_team TEXT NOT NULL CHECK (winner_team IN ('mafia', 'town')),
  days_played INTEGER NOT NULL CHECK (days_played BETWEEN 1 AND 200),
  player_count INTEGER NOT NULL CHECK (player_count BETWEEN 5 AND 15),
  human_count INTEGER NOT NULL DEFAULT 1 CHECK (human_count >= 0 AND human_count <= 15),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status = 'completed'),
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 3. public.match_players — Per-player assigned roles & match outcomes
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.match_players (
  id BIGSERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  username_snapshot TEXT NOT NULL CHECK (char_length(btrim(username_snapshot)) BETWEEN 2 AND 20),
  avatar_id_snapshot INTEGER NOT NULL DEFAULT 0 CHECK (avatar_id_snapshot BETWEEN 0 AND 11),
  role TEXT NOT NULL CHECK (role IN ('mafia', 'godfather', 'detective', 'doctor', 'civilian')),
  team TEXT NOT NULL CHECK (team IN ('mafia', 'town')),
  survived BOOLEAN NOT NULL DEFAULT FALSE,
  won BOOLEAN NOT NULL DEFAULT FALSE,
  kills INTEGER NOT NULL DEFAULT 0 CHECK (kills >= 0),
  correct_votes INTEGER NOT NULL DEFAULT 0 CHECK (correct_votes >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_match_players_match_user UNIQUE (match_id, user_id),
  CONSTRAINT chk_match_players_role_team CHECK (
    (role IN ('mafia', 'godfather') AND team = 'mafia')
    OR (role IN ('detective', 'doctor', 'civilian') AND team = 'town')
  )
);

-- -----------------------------------------------------------------------------
-- 4. Performance Indexes
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_users_leaderboard
  ON public.users (games_won DESC, win_rate DESC, games_played DESC, id ASC);

CREATE INDEX IF NOT EXISTS idx_matches_ended_at
  ON public.matches (ended_at DESC);

CREATE INDEX IF NOT EXISTS idx_match_players_user_created
  ON public.match_players (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_match_players_match_id
  ON public.match_players (match_id);

-- -----------------------------------------------------------------------------
-- 5. Row Level Security (RLS) & Strict Backend-Only Access Policies
-- -----------------------------------------------------------------------------
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_players ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.users FORCE ROW LEVEL SECURITY;
ALTER TABLE public.matches FORCE ROW LEVEL SECURITY;
ALTER TABLE public.match_players FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.users FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.matches FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.match_players FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.match_players_id_seq FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.users TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.matches TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.match_players TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.match_players_id_seq TO service_role;

DROP POLICY IF EXISTS "users_deny_client_access" ON public.users;
CREATE POLICY "users_deny_client_access"
  ON public.users
  FOR ALL
  TO anon, authenticated
  USING (FALSE)
  WITH CHECK (FALSE);

DROP POLICY IF EXISTS "users_service_role_full_access" ON public.users;
CREATE POLICY "users_service_role_full_access"
  ON public.users
  FOR ALL
  TO service_role
  USING (TRUE)
  WITH CHECK (TRUE);

DROP POLICY IF EXISTS "matches_deny_client_access" ON public.matches;
CREATE POLICY "matches_deny_client_access"
  ON public.matches
  FOR ALL
  TO anon, authenticated
  USING (FALSE)
  WITH CHECK (FALSE);

DROP POLICY IF EXISTS "matches_service_role_full_access" ON public.matches;
CREATE POLICY "matches_service_role_full_access"
  ON public.matches
  FOR ALL
  TO service_role
  USING (TRUE)
  WITH CHECK (TRUE);

DROP POLICY IF EXISTS "match_players_deny_client_access" ON public.match_players;
CREATE POLICY "match_players_deny_client_access"
  ON public.match_players
  FOR ALL
  TO anon, authenticated
  USING (FALSE)
  WITH CHECK (FALSE);

DROP POLICY IF EXISTS "match_players_service_role_full_access" ON public.match_players;
CREATE POLICY "match_players_service_role_full_access"
  ON public.match_players
  FOR ALL
  TO service_role
  USING (TRUE)
  WITH CHECK (TRUE);

-- -----------------------------------------------------------------------------
-- 6. Atomic, Idempotent Match Completion RPC
--    Ensures a completed match ID can NEVER increment statistics more than once,
--    even under concurrent retries, reconnects, or duplicate server callbacks.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_completed_match(
  p_match JSONB,
  p_players JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_match_id TEXT;
  v_inserted_match_id TEXT;
  v_player JSONB;
  v_user_id TEXT;
  v_username TEXT;
  v_avatar_id INTEGER;
  v_role TEXT;
  v_team TEXT;
  v_survived BOOLEAN;
  v_won BOOLEAN;
  v_kills INTEGER;
  v_correct_votes INTEGER;
  v_inserted_mp_id BIGINT;
  v_recorded_count INTEGER := 0;
BEGIN
  v_match_id := NULLIF(btrim(COALESCE(p_match->>'id', '')), '');
  IF v_match_id IS NULL THEN
    RAISE EXCEPTION 'Match id is required';
  END IF;

  -- Idempotency gate: claim match id atomically
  INSERT INTO public.matches (
    id,
    room_id,
    room_code,
    winner_team,
    days_played,
    player_count,
    human_count,
    status,
    started_at,
    ended_at
  )
  VALUES (
    v_match_id,
    COALESCE(p_match->>'room_id', 'unknown'),
    COALESCE(p_match->>'room_code', '------'),
    p_match->>'winner_team',
    GREATEST(1, LEAST(200, COALESCE((p_match->>'days_played')::INTEGER, 1))),
    GREATEST(5, LEAST(15, COALESCE((p_match->>'player_count')::INTEGER, 5))),
    GREATEST(0, LEAST(15, COALESCE((p_match->>'human_count')::INTEGER, 0))),
    'completed',
    NULLIF(p_match->>'started_at', '')::TIMESTAMPTZ,
    COALESCE(NULLIF(p_match->>'ended_at', '')::TIMESTAMPTZ, NOW())
  )
  ON CONFLICT (id) DO NOTHING
  RETURNING id INTO v_inserted_match_id;

  IF v_inserted_match_id IS NULL THEN
    RETURN jsonb_build_object(
      'applied', FALSE,
      'already_recorded', TRUE,
      'players_recorded', 0
    );
  END IF;

  IF jsonb_typeof(p_players) = 'array' THEN
    FOR v_player IN SELECT * FROM jsonb_array_elements(p_players)
    LOOP
      v_user_id := NULLIF(btrim(COALESCE(v_player->>'user_id', '')), '');
      IF v_user_id IS NULL THEN
        CONTINUE;
      END IF;

      v_username := LEFT(btrim(COALESCE(v_player->>'username', 'Operative')), 20);
      IF char_length(v_username) < 2 THEN
        v_username := 'Operative';
      END IF;
      v_avatar_id := GREATEST(0, LEAST(11, COALESCE((v_player->>'avatar_id')::INTEGER, 0)));
      v_role := v_player->>'role';
      v_team := v_player->>'team';
      v_survived := COALESCE((v_player->>'survived')::BOOLEAN, FALSE);
      v_won := COALESCE((v_player->>'won')::BOOLEAN, FALSE);
      v_kills := GREATEST(0, COALESCE((v_player->>'kills')::INTEGER, 0));
      v_correct_votes := GREATEST(0, COALESCE((v_player->>'correct_votes')::INTEGER, 0));

      -- Ensure user profile row exists before linking match_players
      INSERT INTO public.users (id, email, username, avatar_id)
      VALUES (
        v_user_id,
        NULLIF(btrim(COALESCE(v_player->>'email', '')), ''),
        v_username,
        v_avatar_id
      )
      ON CONFLICT (id) DO NOTHING;

      -- Insert player outcome idempotently per (match_id, user_id)
      INSERT INTO public.match_players (
        match_id,
        user_id,
        username_snapshot,
        avatar_id_snapshot,
        role,
        team,
        survived,
        won,
        kills,
        correct_votes
      )
      VALUES (
        v_match_id,
        v_user_id,
        v_username,
        v_avatar_id,
        v_role,
        v_team,
        v_survived,
        v_won,
        v_kills,
        v_correct_votes
      )
      ON CONFLICT (match_id, user_id) DO NOTHING
      RETURNING id INTO v_inserted_mp_id;

      IF v_inserted_mp_id IS NOT NULL THEN
        UPDATE public.users
        SET
          games_played = games_played + 1,
          games_won = games_won + (CASE WHEN v_won THEN 1 ELSE 0 END),
          games_lost = games_lost + (CASE WHEN v_won THEN 0 ELSE 1 END),
          wins_as_mafia = wins_as_mafia + (CASE WHEN v_won AND v_team = 'mafia' THEN 1 ELSE 0 END),
          wins_as_town = wins_as_town + (CASE WHEN v_won AND v_team = 'town' THEN 1 ELSE 0 END),
          kills = kills + v_kills,
          correct_votes = correct_votes + v_correct_votes,
          updated_at = NOW()
        WHERE id = v_user_id;

        v_recorded_count := v_recorded_count + 1;
      END IF;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'applied', TRUE,
    'already_recorded', FALSE,
    'players_recorded', v_recorded_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_completed_match(JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_completed_match(JSONB, JSONB) TO service_role;

-- Refresh PostgREST schema cache immediately so Render detects the schema without restart
NOTIFY pgrst, 'reload schema';

COMMIT;
