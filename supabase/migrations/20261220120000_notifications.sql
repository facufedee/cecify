-- Notificaciones de la app, respuestas a comentarios y me gusta en comentarios.
-- Solo se llaman desde el servidor (service role). Compatible con la version anterior de la app:
-- hay que aplicarla ANTES de publicar el codigo que la usa.

-- ---- Tablas ----

-- parent_id = comentario principal del hilo (un solo nivel); reply_to_user_id = a quien se le respondio.
-- Al borrar el principal se borra su hilo.
ALTER TABLE photo_comments ADD COLUMN parent_id UUID REFERENCES photo_comments(id) ON DELETE CASCADE;
ALTER TABLE photo_comments ADD COLUMN reply_to_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX idx_photo_comments_parent ON photo_comments (parent_id);
CREATE INDEX idx_photo_comments_reply_to ON photo_comments (reply_to_user_id);
CREATE INDEX idx_photo_comments_user ON photo_comments (user_id);

CREATE TABLE comment_likes (
  comment_id UUID NOT NULL REFERENCES photo_comments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (comment_id, user_id)
);
CREATE INDEX idx_comment_likes_user ON comment_likes (user_id);
ALTER TABLE comment_likes ENABLE ROW LEVEL SECURITY;

-- Hasta cuando vio sus notificaciones. Lo anterior a esta migracion cuenta como visto.
ALTER TABLE users ADD COLUMN notifications_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ---- Comentarios ----

-- parent_id agrupa el hilo; reply_to_name solo viene al responder a alguien que no es el autor del principal.
-- No se ven las respuestas de un hilo cuyo comentario principal esta oculto por un bloqueo.
DROP FUNCTION list_comments(UUID, UUID, INT);
CREATE FUNCTION list_comments(p_viewer UUID, p_photo UUID, p_limit INT DEFAULT 100)
RETURNS TABLE (
  comment_id UUID,
  author_id UUID,
  author_name VARCHAR,
  author_photo VARCHAR,
  body TEXT,
  created_at TIMESTAMPTZ,
  parent_id UUID,
  reply_to_name VARCHAR,
  likes_count INT,
  liked_by_me BOOLEAN
)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT c.id, c.user_id, COALESCE(p.name, 'Invitado')::VARCHAR, p.main_photo_url, c.content, c.created_at,
         c.parent_id,
         CASE WHEN c.reply_to_user_id <> root.user_id AND NOT is_blocked(p_viewer, c.reply_to_user_id)
              THEN COALESCE(rp.name, 'Invitado')::VARCHAR END,
         (SELECT COUNT(*)::INT FROM comment_likes l WHERE l.comment_id = c.id),
         EXISTS (SELECT 1 FROM comment_likes l WHERE l.comment_id = c.id AND l.user_id = p_viewer)
    FROM photo_comments c
    JOIN photos ph ON ph.id = c.photo_id
    JOIN users mu ON mu.id = p_viewer
    JOIN users ou ON ou.id = ph.user_id AND ou.wedding_id = mu.wedding_id
    JOIN users cu ON cu.id = c.user_id AND cu.wedding_id = mu.wedding_id
    LEFT JOIN profiles p ON p.user_id = c.user_id
    LEFT JOIN photo_comments root ON root.id = c.parent_id
    LEFT JOIN profiles rp ON rp.user_id = c.reply_to_user_id
   WHERE c.photo_id = p_photo
     AND NOT is_blocked(p_viewer, c.user_id)
     AND (root.id IS NULL OR NOT is_blocked(p_viewer, root.user_id))
   ORDER BY c.created_at ASC
   LIMIT LEAST(GREATEST(p_limit, 1), 200)
$$;

-- p_reply_to = comentario que se responde (NULL = comentario nuevo).
-- Sin filas = la foto o el comentario no existen, hay un bloqueo o son de otro casamiento.
DROP FUNCTION add_comment(UUID, UUID, TEXT);
CREATE FUNCTION add_comment(p_user UUID, p_photo UUID, p_content TEXT, p_reply_to UUID DEFAULT NULL)
RETURNS TABLE (
  comment_id UUID,
  created_at TIMESTAMPTZ,
  photo_owner UUID,
  out_parent UUID,
  out_reply_to UUID,
  out_reply_to_name VARCHAR
)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_owner UUID;
  v_target UUID;
  v_root UUID;
  v_root_author UUID;
  v_name VARCHAR;
BEGIN
  SELECT ph.user_id INTO v_owner FROM photos ph WHERE ph.id = p_photo;
  IF v_owner IS NULL OR NOT same_wedding(p_user, v_owner) OR is_blocked(p_user, v_owner) THEN
    RETURN;
  END IF;

  IF p_reply_to IS NOT NULL THEN
    SELECT c.user_id, root.id, root.user_id INTO v_target, v_root, v_root_author
      FROM photo_comments c
      JOIN photo_comments root ON root.id = COALESCE(c.parent_id, c.id)
     WHERE c.id = p_reply_to AND c.photo_id = p_photo;
    IF v_target IS NULL OR is_blocked(p_user, v_target) OR is_blocked(p_user, v_root_author) THEN
      RETURN;
    END IF;
    IF v_target <> v_root_author THEN
      v_name := COALESCE((SELECT p.name FROM profiles p WHERE p.user_id = v_target), 'Invitado');
    END IF;
  END IF;

  RETURN QUERY
    INSERT INTO photo_comments (photo_id, user_id, content, parent_id, reply_to_user_id)
    VALUES (p_photo, p_user, BTRIM(p_content), v_root, v_target)
    RETURNING id, photo_comments.created_at, v_owner, v_root, v_target, v_name;
END;
$$;

-- Alterna el me gusta en un comentario. Sin filas = no existe, hay un bloqueo o es de otro casamiento.
CREATE FUNCTION toggle_comment_like(p_user UUID, p_comment UUID)
RETURNS TABLE (liked BOOLEAN, total INT, comment_author UUID, comment_photo UUID)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_author UUID;
  v_photo UUID;
  v_owner UUID;
  v_removed INT;
BEGIN
  SELECT c.user_id, c.photo_id, ph.user_id INTO v_author, v_photo, v_owner
    FROM photo_comments c JOIN photos ph ON ph.id = c.photo_id
   WHERE c.id = p_comment
     FOR UPDATE OF c;
  IF v_author IS NULL OR NOT same_wedding(p_user, v_author)
     OR is_blocked(p_user, v_author) OR is_blocked(p_user, v_owner) THEN
    RETURN;
  END IF;

  DELETE FROM comment_likes l WHERE l.comment_id = p_comment AND l.user_id = p_user;
  GET DIAGNOSTICS v_removed = ROW_COUNT;
  IF v_removed = 0 THEN
    INSERT INTO comment_likes (comment_id, user_id) VALUES (p_comment, p_user);
  END IF;
  RETURN QUERY
    SELECT v_removed = 0, (SELECT COUNT(*)::INT FROM comment_likes l WHERE l.comment_id = p_comment), v_author, v_photo;
END;
$$;

-- ---- Notificaciones ----

-- Se calculan de lo que ya esta guardado: si se quita un me gusta o se borra una foto, desaparecen solas.
-- Un renglon por hecho; group_key junta los me gusta de una misma foto o comentario.
-- Nunca lo propio, ni lo de alguien con un bloqueo, ni lo de otro casamiento.
CREATE FUNCTION notification_events(p_user UUID)
RETURNS TABLE (
  group_key TEXT,
  kind TEXT,
  actor_id UUID,
  photo_id UUID,
  image_url VARCHAR,
  body TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT e.group_key, e.kind, e.actor_id, e.photo_id, e.image_url, e.body, e.created_at
    FROM (
      SELECT 'pl:' || ph.id AS group_key, 'photo_like' AS kind, l.user_id AS actor_id, ph.id AS photo_id,
             ph.photo_url AS image_url, NULL::TEXT AS body, l.created_at, ph.user_id AS owner_id
        FROM photos ph JOIN photo_likes l ON l.photo_id = ph.id
       WHERE ph.user_id = p_user
      UNION ALL
      -- En mis fotos, salvo que me respondan a mi (eso ya sale como respuesta)
      SELECT 'co:' || c.id, 'comment', c.user_id, ph.id, ph.photo_url, c.content, c.created_at, ph.user_id
        FROM photos ph JOIN photo_comments c ON c.photo_id = ph.id
       WHERE ph.user_id = p_user AND c.reply_to_user_id IS DISTINCT FROM p_user
      UNION ALL
      SELECT 're:' || c.id, 'reply', c.user_id, ph.id, ph.photo_url, c.content, c.created_at, ph.user_id
        FROM photo_comments c JOIN photos ph ON ph.id = c.photo_id
       WHERE c.reply_to_user_id = p_user
      UNION ALL
      SELECT 'cl:' || c.id, 'comment_like', l.user_id, ph.id, ph.photo_url, c.content, l.created_at, ph.user_id
        FROM photo_comments c
        JOIN comment_likes l ON l.comment_id = c.id
        JOIN photos ph ON ph.id = c.photo_id
       WHERE c.user_id = p_user
      UNION ALL
      SELECT 'sr:' || r.id, 'story_reply', r.from_user_id, NULL::UUID, s.photo_url, r.content, r.created_at, s.user_id
        FROM stories s JOIN story_replies r ON r.story_id = s.id
       WHERE s.user_id = p_user
    ) e
   WHERE e.actor_id <> p_user
     AND same_wedding(p_user, e.actor_id)
     AND NOT is_blocked(p_user, e.actor_id)
     AND NOT is_blocked(p_user, e.owner_id)
$$;

-- actor_* = la persona mas reciente del grupo; actors_count = cuantas son en total
CREATE FUNCTION list_notifications(p_user UUID, p_limit INT DEFAULT 50)
RETURNS TABLE (
  notification_key TEXT,
  kind TEXT,
  actor_id UUID,
  actor_name VARCHAR,
  actor_photo VARCHAR,
  actors_count INT,
  photo_id UUID,
  image_url VARCHAR,
  body TEXT,
  created_at TIMESTAMPTZ,
  is_new BOOLEAN
)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT g.group_key, g.kind, g.actor_id, COALESCE(p.name, 'Invitado')::VARCHAR, p.main_photo_url, g.actors,
         g.photo_id, g.image_url, g.body, g.created_at, g.created_at > u.notifications_seen_at
    FROM (
      SELECT DISTINCT ON (e.group_key) e.*, (COUNT(*) OVER (PARTITION BY e.group_key))::INT AS actors
        FROM notification_events(p_user) e
       ORDER BY e.group_key, e.created_at DESC
    ) g
    JOIN users u ON u.id = p_user
    LEFT JOIN profiles p ON p.user_id = g.actor_id
   ORDER BY g.created_at DESC, g.group_key
   LIMIT LEAST(GREATEST(p_limit, 1), 100)
$$;

CREATE FUNCTION count_new_notifications(p_user UUID)
RETURNS TABLE (total INT)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT COUNT(DISTINCT e.group_key)::INT
    FROM users u, notification_events(p_user) e
   WHERE u.id = p_user AND e.created_at > u.notifications_seen_at
$$;

-- p_until = la mas nueva que se mostro: lo que llegue despues sigue sin ver. Nunca retrocede ni va al futuro.
-- El milisegundo de mas compensa que el cliente recibe la fecha sin microsegundos.
CREATE FUNCTION mark_notifications_seen(p_user UUID, p_until TIMESTAMPTZ)
RETURNS TABLE (seen_at TIMESTAMPTZ)
LANGUAGE sql
SET search_path = public
AS $$
  UPDATE users
     SET notifications_seen_at = GREATEST(notifications_seen_at, LEAST(p_until + INTERVAL '1 millisecond', NOW()))
   WHERE id = p_user
  RETURNING notifications_seen_at
$$;

-- ---- Permisos: solo el servidor (service role) ----
DO $$
DECLARE
  f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'list_comments(UUID, UUID, INT)',
    'add_comment(UUID, UUID, TEXT, UUID)',
    'toggle_comment_like(UUID, UUID)',
    'notification_events(UUID)',
    'list_notifications(UUID, INT)',
    'count_new_notifications(UUID)',
    'mark_notifications_seen(UUID, TIMESTAMPTZ)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon, authenticated', f);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
    END IF;
  END LOOP;
END $$;
