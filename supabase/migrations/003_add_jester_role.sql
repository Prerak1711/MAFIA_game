-- =============================================================================
-- MafiaG — Jester Independent Role Migration
-- Migration: 003_add_jester_role.sql
--
-- Adds full persistent support for the Jester ('neutral' team) role:
-- - Adds wins_as_jester to public.users (isolated from wins_as_mafia / wins_as_town)
-- - Adds jester_enabled, jester_winner_user_id, jester_won to public.matches
-- - Relaxes match_players CHECK constraints to permit ('jester', 'neutral')
-- - Updates public.record_completed_match(JSONB, JSONB) idempotently
-- - Safe to run multiple times on existing databases
-- =============================================================================

BEGIN;

-- 1. User stats: isolate Jester individual victories from Mafia/Town counters
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS wins_as_jester INTEGER NOT NULL DEFAULT 0 CHECK (wins_as_jester >= 0);

-- 2. Match metadata: record whether Jester was enabled and who fooled the town
ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS jester_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS jester_winner_user_id TEXT CHECK (
    jester_winner_user_id IS NULL OR char_length(jester_winner_user_id) BETWEEN 1 AND 128
  ),
  ADD COLUMN IF NOT EXISTS jester_won BOOLEAN NOT NULL DEFAULT FALSE;

-- 3. Update match_players role/team CHECK constraints safely & idempotently
ALTER TABLE public.match_players DROP CONSTRAINT IF EXISTS match_players_role_check;
ALTER TABLE public.match_players DROP CONSTRAINT IF EXISTS match_players_team_check;
ALTER TABLE public.match_players DROP CONSTRAINT IF EXISTS chk_match_players_role_team;

-- Drop any auto-named CHECK constraints on role/team columns if present
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'match_players'
      AND con.contype = 'c'
      AND (
        pg_get_constraintdef(con.oid) ILIKE '%role%'
        OR pg_get_constraintdef(con.oid) ILIKE '%team%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.match_players DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.match_players
  ADD CONSTRAINT match_players_role_check
    CHECK (role IN ('mafia', 'godfather', 'detective', 'doctor', 'civilian', 'jester')),
  ADD CONSTRAINT match_players_team_check
    CHECK (team IN ('mafia', 'town', 'neutral')),
  ADD CONSTRAINT chk_match_players_role_team CHECK (
    (role IN ('mafia', 'godfather') AND team = 'mafia')
    OR (role IN ('detective', 'doctor', 'civilian') AND team = 'town')
    OR (role = 'jester' AND team = 'neutral')
  );

-- 4. Update atomic idempotent match completion RPC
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

  INSERT INTO public.matches (
    id,
    room_id,
    room_code,
    winner_team,
    days_played,
    player_count,
    human_count,
    mafia_count,
    doctor_count,
    detective_count,
    jester_enabled,
    jester_winner_user_id,
    jester_won,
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
    GREATEST(0, LEAST(4, COALESCE((p_match->>'mafia_count')::INTEGER, 0))),
    GREATEST(0, LEAST(2, COALESCE((p_match->>'doctor_count')::INTEGER, 0))),
    GREATEST(0, LEAST(2, COALESCE((p_match->>'detective_count')::INTEGER, 0))),
    COALESCE((p_match->>'jester_enabled')::BOOLEAN, FALSE),
    NULLIF(btrim(COALESCE(p_match->>'jester_winner_user_id', '')), ''),
    COALESCE((p_match->>'jester_won')::BOOLEAN, FALSE),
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

      INSERT INTO public.users (id, email, username, avatar_id)
      VALUES (
        v_user_id,
        NULLIF(btrim(COALESCE(v_player->>'email', '')), ''),
        v_username,
        v_avatar_id
      )
      ON CONFLICT (id) DO NOTHING;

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
          wins_as_jester = wins_as_jester + (CASE WHEN v_won AND v_team = 'neutral' THEN 1 ELSE 0 END),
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

NOTIFY pgrst, 'reload schema';

COMMIT;
