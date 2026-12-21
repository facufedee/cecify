-- Ver invitados y chat con cualquiera de ellos, sin necesidad de un match.
-- Solo se llaman desde el servidor (service role). Compatible con la version anterior de la app:
-- hay que aplicarla ANTES de publicar el codigo que la usa.

-- ---- Tablas ----

-- match_id NULL = chat abierto desde el perfil de un invitado, sin match
ALTER TABLE conversations ALTER COLUMN match_id DROP NOT NULL;

-- Al eliminar una cuenta sus chats caian con el match; los que no tienen match necesitan su propia cascada
ALTER TABLE conversations DROP CONSTRAINT conversations_user1_id_fkey;
ALTER TABLE conversations DROP CONSTRAINT conversations_user2_id_fkey;
ALTER TABLE conversations
  ADD CONSTRAINT conversations_user1_id_fkey FOREIGN KEY (user1_id) REFERENCES users(id) ON DELETE CASCADE,
  ADD CONSTRAINT conversations_user2_id_fkey FOREIGN KEY (user2_id) REFERENCES users(id) ON DELETE CASCADE;

-- ---- Invitados ----

-- Los demas invitados del casamiento que ya tienen perfil. El lado es el del perfil o, si falta, el de la lista.
CREATE FUNCTION list_guests(p_user UUID)
RETURNS TABLE (out_user UUID, out_name TEXT, out_photo TEXT, out_side TEXT)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT p.user_id, p.name::TEXT, p.main_photo_url::TEXT, COALESCE(p.side, g.side)
    FROM users mu
    JOIN users u ON u.wedding_id = mu.wedding_id AND u.id <> mu.id
    JOIN profiles p ON p.user_id = u.id
    LEFT JOIN guests g ON g.wedding_id = u.wedding_id AND g.email = u.email
   WHERE mu.id = p_user
     AND NOT is_blocked(p_user, p.user_id)
   ORDER BY LOWER(p.name), p.user_id
$$;

-- ---- Chat ----

-- La conversacion con esa persona; si no existe, la crea sin match.
-- Sin filas = es uno mismo, no existe, es de otro casamiento, no tiene perfil o hay un bloqueo.
CREATE FUNCTION start_conversation(p_user UUID, p_other UUID)
RETURNS TABLE (out_id UUID)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_low UUID := LEAST(p_user, p_other);
  v_high UUID := GREATEST(p_user, p_other);
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(v_low::text || v_high::text, 0));

  IF p_user = p_other
     OR NOT same_wedding(p_user, p_other)
     OR is_blocked(p_user, p_other)
     OR NOT EXISTS (SELECT 1 FROM profiles WHERE user_id = p_other) THEN
    RETURN;
  END IF;

  INSERT INTO conversations (user1_id, user2_id) VALUES (v_low, v_high) ON CONFLICT DO NOTHING;
  RETURN QUERY
    SELECT c.id FROM conversations c
     WHERE LEAST(c.user1_id, c.user2_id) = v_low AND GREATEST(c.user1_id, c.user2_id) = v_high;
END;
$$;

-- Igual que antes, pero incluye los chats sin match: en esos NO se devuelve el contacto (match_id NULL)
CREATE OR REPLACE FUNCTION list_conversations(p_user UUID)
RETURNS TABLE (
  conversation_id UUID,
  match_id UUID,
  matched_at TIMESTAMPTZ,
  other_user_id UUID,
  other_profile_id UUID,
  other_name VARCHAR,
  other_age INT,
  other_photo VARCHAR,
  other_contact JSONB,
  last_content TEXT,
  last_from UUID,
  last_at TIMESTAMPTZ,
  unread_count INT
)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT c.id, c.match_id, COALESCE(m.created_at, c.created_at),
         p.user_id, p.id, p.name, p.age, p.main_photo_url,
         CASE WHEN c.match_id IS NOT NULL THEN p.contact_methods END,
         lm.content, lm.from_user_id, lm.created_at,
         (SELECT COUNT(*)::INT FROM messages x
           WHERE x.conversation_id = c.id AND x.to_user_id = p_user
             AND x.is_read = false AND x.deleted_at IS NULL)
    FROM conversations c
    LEFT JOIN matches m ON m.id = c.match_id
    JOIN profiles p ON p.user_id = CASE WHEN c.user1_id = p_user THEN c.user2_id ELSE c.user1_id END
    JOIN users mu ON mu.id = p_user
    JOIN users ou ON ou.id = p.user_id AND ou.wedding_id = mu.wedding_id
    LEFT JOIN LATERAL (
      SELECT x.content, x.from_user_id, x.created_at FROM messages x
       WHERE x.conversation_id = c.id AND x.deleted_at IS NULL
       ORDER BY x.created_at DESC LIMIT 1
    ) lm ON TRUE
   WHERE p_user IN (c.user1_id, c.user2_id)
   ORDER BY COALESCE(lm.created_at, m.created_at, c.created_at) DESC
$$;

-- Igual que antes, pero si ya habia un chat sin match, el match se suma a esa misma conversacion
CREATE OR REPLACE FUNCTION record_swipe(
  p_from UUID,
  p_to UUID,
  p_action swipe_action
)
RETURNS TABLE (matched BOOLEAN, match_row_id UUID, was_duplicate BOOLEAN)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_low UUID := LEAST(p_from, p_to);
  v_high UUID := GREATEST(p_from, p_to);
  v_match UUID;
  v_rows INT;
BEGIN
  IF p_from = p_to THEN
    RAISE EXCEPTION 'No podes swipearte a vos mismo';
  END IF;

  IF NOT same_wedding(p_from, p_to) OR is_blocked(p_from, p_to) THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, TRUE;
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM profiles WHERE user_id = p_from AND wants_match)
     OR NOT EXISTS (SELECT 1 FROM profiles WHERE user_id = p_to AND wants_match) THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, TRUE;
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_low::text || v_high::text, 0));

  INSERT INTO swipes (from_user_id, to_user_id, action)
  VALUES (p_from, p_to, p_action)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows = 0 THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, TRUE;
    RETURN;
  END IF;

  IF p_action = 'like' AND EXISTS (
    SELECT 1 FROM swipes
     WHERE from_user_id = p_to AND to_user_id = p_from AND action = 'like'
  ) THEN
    INSERT INTO matches (user1_id, user2_id) VALUES (v_low, v_high)
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_match;

    IF v_match IS NULL THEN
      SELECT m.id INTO v_match FROM matches m
       WHERE LEAST(m.user1_id, m.user2_id) = v_low
         AND GREATEST(m.user1_id, m.user2_id) = v_high;
    ELSE
      INSERT INTO conversations (match_id, user1_id, user2_id)
      VALUES (v_match, v_low, v_high)
      ON CONFLICT (LEAST(user1_id, user2_id), GREATEST(user1_id, user2_id))
      DO UPDATE SET match_id = EXCLUDED.match_id;
    END IF;

    RETURN QUERY SELECT TRUE, v_match, FALSE;
    RETURN;
  END IF;

  RETURN QUERY SELECT FALSE, NULL::UUID, FALSE;
END;
$$;

-- Igual que antes, pero borra tambien el chat sin match
CREATE OR REPLACE FUNCTION block_user(p_blocker UUID, p_blocked UUID)
RETURNS TABLE (ok BOOLEAN)
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF p_blocker = p_blocked THEN
    RAISE EXCEPTION 'No podes bloquearte a vos mismo';
  END IF;
  IF NOT same_wedding(p_blocker, p_blocked) THEN
    RETURN QUERY SELECT FALSE;
    RETURN;
  END IF;

  -- El mismo candado que start_conversation y record_swipe: no puede quedar un chat abierto a la par del bloqueo
  PERFORM pg_advisory_xact_lock(hashtextextended(
    LEAST(p_blocker, p_blocked)::text || GREATEST(p_blocker, p_blocked)::text, 0));

  INSERT INTO blocks (blocker_id, blocked_id) VALUES (p_blocker, p_blocked) ON CONFLICT DO NOTHING;
  DELETE FROM matches
   WHERE LEAST(user1_id, user2_id) = LEAST(p_blocker, p_blocked)
     AND GREATEST(user1_id, user2_id) = GREATEST(p_blocker, p_blocked);
  -- Los chats sin match no caen con el match
  DELETE FROM conversations
   WHERE LEAST(user1_id, user2_id) = LEAST(p_blocker, p_blocked)
     AND GREATEST(user1_id, user2_id) = GREATEST(p_blocker, p_blocked);
  RETURN QUERY SELECT TRUE;
END;
$$;

-- ---- Permisos: solo el servidor (service role) ----
-- CREATE OR REPLACE conserva los de las funciones que ya existian
DO $$
DECLARE
  f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY['list_guests(UUID)', 'start_conversation(UUID, UUID)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon, authenticated', f);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
    END IF;
  END LOOP;
END $$;
