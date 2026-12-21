-- Invitados nuevos (el numerito del menu) y ultima vez en linea en el chat.
-- Solo se llaman desde el servidor (service role). Compatible con la version anterior de la app (solo agrega
-- columnas al final): hay que aplicarla ANTES de publicar el codigo que la usa.

-- Hasta cuando miro la lista de invitados: quien entro despues es nuevo. Los que ya estaban no cuentan.
ALTER TABLE users ADD COLUMN guests_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Igual que antes, mas la ultima vez que la otra persona tuvo la app a la vista
DROP FUNCTION list_conversations(UUID);
CREATE FUNCTION list_conversations(p_user UUID)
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
  unread_count INT,
  last_image VARCHAR,
  last_is_read BOOLEAN,
  other_online BOOLEAN,
  other_last_seen TIMESTAMPTZ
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
             AND x.is_read = false AND x.deleted_at IS NULL),
         lm.image_url, lm.is_read, seen_recently(ou.last_seen_at), ou.last_seen_at
    FROM conversations c
    LEFT JOIN matches m ON m.id = c.match_id
    JOIN profiles p ON p.user_id = CASE WHEN c.user1_id = p_user THEN c.user2_id ELSE c.user1_id END
    JOIN users mu ON mu.id = p_user
    JOIN users ou ON ou.id = p.user_id AND ou.wedding_id = mu.wedding_id
    LEFT JOIN LATERAL (
      SELECT x.content, x.from_user_id, x.created_at, x.image_url, x.is_read FROM messages x
       WHERE x.conversation_id = c.id AND x.deleted_at IS NULL
       ORDER BY x.created_at DESC LIMIT 1
    ) lm ON TRUE
   WHERE p_user IN (c.user1_id, c.user2_id)
   ORDER BY COALESCE(lm.created_at, m.created_at, c.created_at) DESC
$$;

-- Igual que antes, mas si entro despues de la ultima vez que mire la lista
DROP FUNCTION list_guests(UUID);
CREATE FUNCTION list_guests(p_user UUID)
RETURNS TABLE (out_user UUID, out_name TEXT, out_photo TEXT, out_side TEXT, out_online BOOLEAN, out_new BOOLEAN)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT p.user_id, p.name::TEXT, p.main_photo_url::TEXT, COALESCE(p.side, g.side), seen_recently(u.last_seen_at),
         p.created_at > mu.guests_seen_at
    FROM users mu
    JOIN users u ON u.wedding_id = mu.wedding_id AND u.id <> mu.id AND NOT u.is_bot
    JOIN profiles p ON p.user_id = u.id
    LEFT JOIN guests g ON g.wedding_id = u.wedding_id AND g.email = u.email
   WHERE mu.id = p_user
     AND NOT is_blocked(p_user, p.user_id)
   ORDER BY LOWER(p.name), p.user_id
$$;

CREATE FUNCTION count_new_guests(p_user UUID)
RETURNS TABLE (out_count INT)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT COUNT(*)::INT FROM list_guests(p_user) WHERE out_new
$$;

CREATE FUNCTION mark_guests_seen(p_user UUID)
RETURNS TABLE (out_seen_at TIMESTAMPTZ)
LANGUAGE sql
SET search_path = public
AS $$
  UPDATE users SET guests_seen_at = NOW() WHERE id = p_user RETURNING guests_seen_at
$$;

-- ---- Permisos: solo el servidor (service role) ----
DO $$
DECLARE
  f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'list_conversations(UUID)',
    'list_guests(UUID)',
    'count_new_guests(UUID)',
    'mark_guests_seen(UUID)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon, authenticated', f);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
    END IF;
  END LOOP;
END $$;
