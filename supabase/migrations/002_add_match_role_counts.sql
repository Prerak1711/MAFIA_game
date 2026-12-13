-- =============================================================================
-- Mafia Game — Custom Role Configuration Match Metadata Migration
-- Adds mafia_count, doctor_count, detective_count to public.matches and updates
-- public.record_completed_match(JSONB, JSONB) idempotently.
-- Safe to run multiple times on existing databases.
-- =============================================================================

ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS mafia_count INTEGER NOT NULL DEFAULT 0 CHECK (mafia_count >= 0 AND mafia_count <= 4),
  ADD COLUMN IF NOT EXISTS doctor_count INTEGER NOT NULL DEFAULT 0 CHECK (doctor_count >= 0 AND doctor_count <= 2),
  ADD COLUMN IF NOT EXISTS detective_count INTEGER NOT NULL DEFAULT 0 CHECK (detective_count >= 0 AND detective_count <= 2);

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
    mafia_count,
    doctor_count,
    detective_count,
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
