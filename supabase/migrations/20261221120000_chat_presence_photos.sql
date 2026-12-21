-- Chat: en linea, fotos y leido en el listado. Muro: orden al azar. Cuentas de bot.
-- Solo se llaman desde el servidor (service role). Compatible con la version anterior de la app (solo agrega
-- columnas al final y parametros con DEFAULT): hay que aplicarla ANTES de publicar el codigo que la usa.

-- ---- Tablas ----

-- Ultima vez que tuvo la app a la vista (NULL = nunca desde esta migracion)
ALTER TABLE users ADD COLUMN last_seen_at TIMESTAMPTZ;
-- Cuenta que publica sola en el muro: no es un invitado (no aparece en la lista ni se le escribe)
ALTER TABLE users ADD COLUMN is_bot BOOLEAN NOT NULL DEFAULT FALSE;

-- Un mensaje lleva texto, foto o las dos cosas
ALTER TABLE messages ADD COLUMN image_url VARCHAR(500);
ALTER TABLE messages DROP CONSTRAINT messages_content_length;
ALTER TABLE messages ADD CONSTRAINT messages_content_length
  CHECK (char_length(content) <= 1000 AND (char_length(content) >= 1 OR image_url IS NOT NULL));

-- ---- En linea ----

-- La app avisa cada 60 s mientras esta a la vista: con 100 s de margen un aviso demorado no apaga el circulo
CREATE FUNCTION seen_recently(p_at TIMESTAMPTZ)
RETURNS BOOLEAN
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT COALESCE(p_at > NOW() - INTERVAL '100 seconds', FALSE)
$$;

-- Escribe como mucho cada 20 s por persona, aunque la app consulte mas seguido
CREATE FUNCTION touch_presence(p_user UUID)
RETURNS TABLE (touched BOOLEAN)
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  UPDATE users SET last_seen_at = NOW()
   WHERE id = p_user AND (last_seen_at IS NULL OR last_seen_at < NOW() - INTERVAL '20 seconds');
  RETURN QUERY SELECT FOUND;
END;
$$;

-- ---- Chat ----

-- Igual que antes, mas: si el ultimo mensaje es una foto, si ya se leyo y si la otra persona esta en linea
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
  other_online BOOLEAN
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
         lm.image_url, lm.is_read, seen_recently(ou.last_seen_at)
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

-- Igual que antes, mas la foto del mensaje
DROP FUNCTION get_messages(UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, INT);
CREATE FUNCTION get_messages(
  p_user UUID,
  p_conversation UUID,
  p_before TIMESTAMPTZ DEFAULT NULL,
  p_after TIMESTAMPTZ DEFAULT NULL,
  p_limit INT DEFAULT 50
)
RETURNS TABLE (
  msg_id UUID,
  msg_from UUID,
  msg_content TEXT,
  msg_is_read BOOLEAN,
  msg_created_at TIMESTAMPTZ,
  msg_image VARCHAR
)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT t.id, t.from_user_id, t.content, t.is_read, t.created_at, t.image_url FROM (
    SELECT m.id, m.from_user_id, m.content, m.is_read, m.created_at, m.image_url
      FROM messages m
      JOIN conversations c ON c.id = m.conversation_id
     WHERE m.conversation_id = p_conversation
       AND p_user IN (c.user1_id, c.user2_id)
       AND same_wedding(c.user1_id, c.user2_id)
       AND m.deleted_at IS NULL
       AND (p_before IS NULL OR m.created_at < p_before)
       AND (p_after IS NULL OR m.created_at > p_after)
     ORDER BY m.created_at DESC
     LIMIT LEAST(GREATEST(p_limit, 1), 100)
  ) t
  ORDER BY t.created_at ASC
$$;

-- p_image = foto ya subida (opcional). Sin filas = no participa de la conversacion o es de otro casamiento.
DROP FUNCTION send_message(UUID, UUID, TEXT);
CREATE FUNCTION send_message(p_from UUID, p_conversation UUID, p_content TEXT, p_image TEXT DEFAULT NULL)
RETURNS TABLE (
  msg_id UUID,
  msg_conversation_id UUID,
  msg_from UUID,
  msg_to UUID,
  msg_content TEXT,
  msg_created_at TIMESTAMPTZ,
  msg_image VARCHAR
)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_to UUID;
  v_id UUID;
BEGIN
  SELECT CASE WHEN c.user1_id = p_from THEN c.user2_id ELSE c.user1_id END
    INTO v_to
    FROM conversations c
   WHERE c.id = p_conversation AND p_from IN (c.user1_id, c.user2_id)
     AND same_wedding(c.user1_id, c.user2_id);

  IF v_to IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO messages (conversation_id, from_user_id, to_user_id, content, image_url)
  VALUES (p_conversation, p_from, v_to, COALESCE(p_content, ''), p_image)
  RETURNING messages.id INTO v_id;

  UPDATE conversations
     SET last_message_id = v_id, last_message_at = NOW()
   WHERE conversations.id = p_conversation;

  RETURN QUERY
    SELECT m.id, m.conversation_id, m.from_user_id, m.to_user_id, m.content, m.created_at, m.image_url
      FROM messages m WHERE m.id = v_id;
END;
$$;

-- Igual que antes, pero a un bot no se le escribe
CREATE OR REPLACE FUNCTION start_conversation(p_user UUID, p_other UUID)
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
     OR EXISTS (SELECT 1 FROM users WHERE id = p_other AND is_bot)
     OR NOT EXISTS (SELECT 1 FROM profiles WHERE user_id = p_other) THEN
    RETURN;
  END IF;

  INSERT INTO conversations (user1_id, user2_id) VALUES (v_low, v_high) ON CONFLICT DO NOTHING;
  RETURN QUERY
    SELECT c.id FROM conversations c
     WHERE LEAST(c.user1_id, c.user2_id) = v_low AND GREATEST(c.user1_id, c.user2_id) = v_high;
END;
$$;

-- ---- Invitados ----

-- Igual que antes, mas si esta en linea; sin los bots
DROP FUNCTION list_guests(UUID);
CREATE FUNCTION list_guests(p_user UUID)
RETURNS TABLE (out_user UUID, out_name TEXT, out_photo TEXT, out_side TEXT, out_online BOOLEAN)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT p.user_id, p.name::TEXT, p.main_photo_url::TEXT, COALESCE(p.side, g.side), seen_recently(u.last_seen_at)
    FROM users mu
    JOIN users u ON u.wedding_id = mu.wedding_id AND u.id <> mu.id AND NOT u.is_bot
    JOIN profiles p ON p.user_id = u.id
    LEFT JOIN guests g ON g.wedding_id = u.wedding_id AND g.email = u.email
   WHERE mu.id = p_user
     AND NOT is_blocked(p_user, p.user_id)
   ORDER BY LOWER(p.name), p.user_id
$$;

-- ---- Muro al azar ----

-- El muro mezclado: cada p_seed da un orden distinto pero estable, asi se puede paginar sin repetir ni saltear.
-- p_after = sort_key de la ultima foto recibida. Lo que uno publico hace menos de 10 minutos va primero, para
-- que vea que se subio.
CREATE FUNCTION list_photos_shuffled(p_user UUID, p_seed TEXT, p_after TEXT DEFAULT NULL, p_limit INT DEFAULT 12)
RETURNS TABLE (
  photo_id UUID,
  author_id UUID,
  author_name VARCHAR,
  author_photo VARCHAR,
  photo_url VARCHAR,
  caption TEXT,
  likes_count INT,
  comments_count INT,
  liked_by_me BOOLEAN,
  created_at TIMESTAMPTZ,
  sort_key TEXT
)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT t.id, t.user_id, COALESCE(p.name, 'Invitado')::VARCHAR, p.main_photo_url,
         t.photo_url, t.caption, COALESCE(t.likes_count, 0),
         (SELECT COUNT(*)::INT FROM photo_comments c WHERE c.photo_id = t.id),
         EXISTS (SELECT 1 FROM photo_likes l WHERE l.photo_id = t.id AND l.user_id = p_user),
         t.created_at, t.k
    FROM (
      SELECT ph.*,
             CASE WHEN ph.user_id = p_user AND ph.created_at > NOW() - INTERVAL '10 minutes' THEN '0' ELSE '1' END
               || md5(p_seed || ph.id::TEXT) AS k
        FROM photos ph
        JOIN users mu ON mu.id = p_user
        JOIN users au ON au.id = ph.user_id AND au.wedding_id = mu.wedding_id
       WHERE NOT is_blocked(p_user, ph.user_id)
    ) t
    LEFT JOIN profiles p ON p.user_id = t.user_id
   WHERE p_after IS NULL OR t.k COLLATE "C" > p_after COLLATE "C"
   ORDER BY t.k COLLATE "C"
   LIMIT LEAST(GREATEST(p_limit, 1), 60)
$$;

-- ---- Permisos: solo el servidor (service role) ----
DO $$
DECLARE
  f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'seen_recently(TIMESTAMPTZ)',
    'touch_presence(UUID)',
    'list_conversations(UUID)',
    'get_messages(UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, INT)',
    'send_message(UUID, UUID, TEXT, TEXT)',
    'list_guests(UUID)',
    'list_photos_shuffled(UUID, TEXT, TEXT, INT)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon, authenticated', f);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
    END IF;
  END LOOP;
END $$;
