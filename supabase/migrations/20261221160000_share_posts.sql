-- Compartir una publicacion del muro: por mensaje o en la propia historia.
-- Solo se llaman desde el servidor (service role). Compatible con la version anterior de la app (solo agrega
-- columnas al final y parametros con DEFAULT): hay que aplicarla ANTES de publicar el codigo que la usa.

-- Si se borra la publicacion, el mensaje queda ("ya no esta disponible") y la historia que la compartia se va con ella
ALTER TABLE messages ADD COLUMN shared_photo_id UUID REFERENCES photos(id) ON DELETE SET NULL;
CREATE INDEX idx_messages_shared_photo ON messages (shared_photo_id);
ALTER TABLE stories ADD COLUMN shared_photo_id UUID REFERENCES photos(id) ON DELETE CASCADE;
CREATE INDEX idx_stories_shared_photo ON stories (shared_photo_id);

-- ---- Chat ----

-- Igual que antes, mas la publicacion compartida (NULL = no comparte, la borraron o hay un bloqueo con su autor)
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
  msg_image VARCHAR,
  reply_id UUID,
  reply_from UUID,
  reply_content TEXT,
  reply_image VARCHAR,
  shared_photo UUID,
  shared_url VARCHAR,
  shared_author UUID,
  shared_name VARCHAR,
  shared_avatar VARCHAR
)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT t.id, t.from_user_id, t.content, t.is_read, t.created_at, t.image_url,
         r.id, r.from_user_id, LEFT(r.content, 200), r.image_url,
         ph.id, ph.photo_url, ph.user_id,
         CASE WHEN ph.id IS NOT NULL THEN COALESCE(p.name, 'Invitado')::VARCHAR END, p.main_photo_url
    FROM (
      SELECT m.id, m.from_user_id, m.content, m.is_read, m.created_at, m.image_url, m.reply_to, m.shared_photo_id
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
    LEFT JOIN messages r ON r.id = t.reply_to AND r.deleted_at IS NULL
    LEFT JOIN photos ph ON ph.id = t.shared_photo_id AND NOT is_blocked(p_user, ph.user_id)
    LEFT JOIN profiles p ON p.user_id = ph.user_id
   ORDER BY t.created_at ASC
$$;

-- Igual que antes, mas p_shared = publicacion que comparte. Se ignora si quien la manda no la puede ver.
-- La devuelta llega tambien a la otra persona en vivo: solo trae la publicacion si la pueden ver los dos.
DROP FUNCTION send_message(UUID, UUID, TEXT, TEXT, UUID);
CREATE FUNCTION send_message(
  p_from UUID, p_conversation UUID, p_content TEXT, p_image TEXT DEFAULT NULL, p_reply UUID DEFAULT NULL,
  p_shared UUID DEFAULT NULL
)
RETURNS TABLE (
  msg_id UUID,
  msg_conversation_id UUID,
  msg_from UUID,
  msg_to UUID,
  msg_content TEXT,
  msg_created_at TIMESTAMPTZ,
  msg_image VARCHAR,
  reply_id UUID,
  reply_from UUID,
  reply_content TEXT,
  reply_image VARCHAR,
  shared_photo UUID,
  shared_url VARCHAR,
  shared_author UUID,
  shared_name VARCHAR,
  shared_avatar VARCHAR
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

  INSERT INTO messages (conversation_id, from_user_id, to_user_id, content, image_url, reply_to, shared_photo_id)
  VALUES (p_conversation, p_from, v_to, COALESCE(p_content, ''), p_image,
          (SELECT r.id FROM messages r
            WHERE r.id = p_reply AND r.conversation_id = p_conversation AND r.deleted_at IS NULL),
          (SELECT x.id FROM photos x
            WHERE x.id = p_shared AND same_wedding(p_from, x.user_id) AND NOT is_blocked(p_from, x.user_id)))
  RETURNING messages.id INTO v_id;

  UPDATE conversations
     SET last_message_id = v_id, last_message_at = NOW()
   WHERE conversations.id = p_conversation;

  RETURN QUERY
    SELECT m.id, m.conversation_id, m.from_user_id, m.to_user_id, m.content, m.created_at, m.image_url,
           r.id, r.from_user_id, LEFT(r.content, 200), r.image_url,
           ph.id, ph.photo_url, ph.user_id,
           CASE WHEN ph.id IS NOT NULL THEN COALESCE(p.name, 'Invitado')::VARCHAR END, p.main_photo_url
      FROM messages m
      LEFT JOIN messages r ON r.id = m.reply_to
      LEFT JOIN photos ph ON ph.id = m.shared_photo_id AND NOT is_blocked(v_to, ph.user_id)
      LEFT JOIN profiles p ON p.user_id = ph.user_id
     WHERE m.id = v_id;
END;
$$;

-- ---- Historias ----

-- La publicacion de otra persona (o propia) en mi historia. Sin filas = no existe o no la puedo ver.
CREATE FUNCTION share_photo_to_story(p_user UUID, p_photo UUID, p_caption TEXT)
RETURNS TABLE (new_story_id UUID)
LANGUAGE sql
SET search_path = public
AS $$
  INSERT INTO stories (user_id, photo_url, caption, shared_photo_id)
  SELECT p_user, ph.photo_url, NULLIF(BTRIM(p_caption), ''), ph.id
    FROM photos ph
   WHERE ph.id = p_photo AND same_wedding(p_user, ph.user_id) AND NOT is_blocked(p_user, ph.user_id)
  RETURNING id
$$;

-- Igual que antes, sin contar las que comparten algo de alguien con quien hay un bloqueo
CREATE OR REPLACE FUNCTION list_story_rings(p_user UUID)
RETURNS TABLE (
  author_id UUID,
  author_name VARCHAR,
  author_photo VARCHAR,
  stories_count INT,
  latest_at TIMESTAMPTZ,
  has_unseen BOOLEAN
)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT t.author_id, t.author_name, t.author_photo, t.stories_count, t.latest_at, t.has_unseen
    FROM (
      SELECT s.user_id AS author_id,
             COALESCE(p.name, 'Invitado')::VARCHAR AS author_name,
             p.main_photo_url AS author_photo,
             COUNT(*)::INT AS stories_count,
             MAX(s.created_at) AS latest_at,
             BOOL_OR(s.user_id <> p_user AND NOT EXISTS (
               SELECT 1 FROM story_views v WHERE v.story_id = s.id AND v.viewer_id = p_user
             )) AS has_unseen
        FROM stories s
        JOIN users mu ON mu.id = p_user
        JOIN users au ON au.id = s.user_id AND au.wedding_id = mu.wedding_id
        LEFT JOIN profiles p ON p.user_id = s.user_id
        LEFT JOIN photos ph ON ph.id = s.shared_photo_id
       WHERE s.expires_at > NOW()
         AND NOT is_blocked(p_user, s.user_id)
         AND (ph.id IS NULL OR NOT is_blocked(p_user, ph.user_id))
       GROUP BY s.user_id, p.name, p.main_photo_url
    ) t
   ORDER BY (t.author_id = p_user) DESC, t.has_unseen DESC, t.latest_at DESC
$$;

-- Igual que antes, mas la publicacion que comparte
DROP FUNCTION list_stories(UUID, UUID);
CREATE FUNCTION list_stories(p_user UUID, p_author UUID)
RETURNS TABLE (
  story_id UUID,
  photo_url VARCHAR,
  caption TEXT,
  created_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  seen_by_me BOOLEAN,
  views_count INT,
  shared_photo UUID,
  shared_url VARCHAR,
  shared_author UUID,
  shared_name VARCHAR,
  shared_avatar VARCHAR
)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT s.id, s.photo_url, s.caption, s.created_at, s.expires_at,
         (s.user_id = p_user OR EXISTS (
           SELECT 1 FROM story_views v WHERE v.story_id = s.id AND v.viewer_id = p_user
         )),
         CASE WHEN s.user_id = p_user
              THEN (SELECT COUNT(*)::INT FROM story_views v WHERE v.story_id = s.id)
              ELSE NULL END,
         ph.id, ph.photo_url, ph.user_id,
         CASE WHEN ph.id IS NOT NULL THEN COALESCE(p.name, 'Invitado')::VARCHAR END, p.main_photo_url
    FROM stories s
    LEFT JOIN photos ph ON ph.id = s.shared_photo_id
    LEFT JOIN profiles p ON p.user_id = ph.user_id
   WHERE s.user_id = p_author AND s.expires_at > NOW()
     AND same_wedding(p_user, p_author)
     AND NOT is_blocked(p_user, p_author)
     AND (ph.id IS NULL OR NOT is_blocked(p_user, ph.user_id))
   ORDER BY s.created_at ASC
$$;

-- ---- Permisos: solo el servidor (service role) ----
DO $$
DECLARE
  f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'get_messages(UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, INT)',
    'send_message(UUID, UUID, TEXT, TEXT, UUID, UUID)',
    'share_photo_to_story(UUID, UUID, TEXT)',
    'list_story_rings(UUID)',
    'list_stories(UUID, UUID)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon, authenticated', f);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
    END IF;
  END LOOP;
END $$;
