-- Etiquetar personas en las publicaciones y mencionarlas en las historias. Quien es mencionado puede sumar esa
-- historia a la suya. Solo se llaman desde el servidor (service role). Compatible con la version anterior de la app
-- (solo agrega columnas al final y parametros con DEFAULT): hay que aplicarla ANTES de publicar el codigo que la usa.

-- ---- Tablas ----

-- x, y = donde va la etiqueta, como fraccion del ancho y del alto (de la foto, o de la pantalla en las historias)
CREATE TABLE photo_tags (
  photo_id UUID NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  x REAL NOT NULL CHECK (x BETWEEN 0 AND 1),
  y REAL NOT NULL CHECK (y BETWEEN 0 AND 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (photo_id, user_id)
);
CREATE INDEX idx_photo_tags_user ON photo_tags (user_id);
ALTER TABLE photo_tags ENABLE ROW LEVEL SECURITY;

CREATE TABLE story_mentions (
  story_id UUID NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  x REAL NOT NULL CHECK (x BETWEEN 0 AND 1),
  y REAL NOT NULL CHECK (y BETWEEN 0 AND 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (story_id, user_id)
);
CREATE INDEX idx_story_mentions_user ON story_mentions (user_id);
ALTER TABLE story_mentions ENABLE ROW LEVEL SECURITY;

-- La historia de otra persona que sume a la mia. Si borra la original, se va tambien la mia. Una sola vez cada una.
ALTER TABLE stories ADD COLUMN reshared_story_id UUID REFERENCES stories(id) ON DELETE CASCADE;
CREATE INDEX idx_stories_reshared ON stories (reshared_story_id);
CREATE UNIQUE INDEX idx_stories_reshared_once ON stories (user_id, reshared_story_id) WHERE reshared_story_id IS NOT NULL;

-- ---- A quien se puede etiquetar ----

-- De [{ "userId", "x", "y" }] deja solo a los invitados con perfil del mismo casamiento, sin bloqueos ni repetidos
CREATE FUNCTION valid_tags(p_user UUID, p_tags JSONB)
RETURNS TABLE (tag_user UUID, tag_x REAL, tag_y REAL)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT DISTINCT ON (u.id) u.id, (t->>'x')::REAL, (t->>'y')::REAL
    FROM jsonb_array_elements(COALESCE(p_tags, '[]'::JSONB)) t
    JOIN users u ON u.id = (t->>'userId')::UUID AND NOT u.is_bot
    JOIN profiles p ON p.user_id = u.id
   WHERE u.id <> p_user AND same_wedding(p_user, u.id) AND NOT is_blocked(p_user, u.id)
   ORDER BY u.id
$$;

-- ---- Publicaciones ----

-- Igual que antes, mas p_tags = personas etiquetadas
DROP FUNCTION create_photo(UUID, TEXT, TEXT, UUID);
CREATE FUNCTION create_photo(
  p_user UUID, p_url TEXT, p_caption TEXT, p_prompt UUID DEFAULT NULL, p_tags JSONB DEFAULT '[]'::JSONB
)
RETURNS TABLE (new_photo_id UUID)
LANGUAGE sql
SET search_path = public
AS $$
  WITH n AS (
    INSERT INTO photos (user_id, photo_url, caption, prompt_id)
    VALUES (p_user, p_url, NULLIF(BTRIM(p_caption), ''),
            (SELECT q.id FROM photo_prompts q WHERE q.id = p_prompt AND q.wedding_id = user_wedding_id(p_user)))
    RETURNING id
  ), t AS (
    INSERT INTO photo_tags (photo_id, user_id, x, y)
    SELECT n.id, v.tag_user, v.tag_x, v.tag_y FROM n, valid_tags(p_user, p_tags) v
  )
  SELECT id FROM n
$$;

-- Etiquetas de esas fotos. No salen las de alguien con un bloqueo, ni con quien mira ni con quien la publico.
CREATE FUNCTION list_photo_tags(p_user UUID, p_photos UUID[])
RETURNS TABLE (photo_id UUID, tag_user UUID, tag_name VARCHAR, tag_x REAL, tag_y REAL)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT t.photo_id, t.user_id, p.name, t.x, t.y
    FROM photo_tags t
    JOIN photos ph ON ph.id = t.photo_id
    JOIN profiles p ON p.user_id = t.user_id
   WHERE t.photo_id = ANY (p_photos)
     AND same_wedding(p_user, ph.user_id)
     AND NOT is_blocked(p_user, ph.user_id)
     AND NOT is_blocked(p_user, t.user_id)
     AND NOT is_blocked(ph.user_id, t.user_id)
   ORDER BY t.photo_id, p.name, t.user_id
$$;

-- Publicaciones donde etiquetaron a una persona (la otra pestaña de su perfil), con las columnas de list_photos
CREATE FUNCTION list_tagged_photos(p_user UUID, p_target UUID, p_limit INT DEFAULT 60)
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
  prompt_id UUID,
  prompt_body TEXT
)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT l.*
    FROM photo_tags t
    JOIN photos ph ON ph.id = t.photo_id
   CROSS JOIN LATERAL list_photos(p_user, NULL, NULL, 1, ph.id) l
   WHERE t.user_id = p_target
     AND NOT is_blocked(p_user, p_target)
     AND NOT is_blocked(ph.user_id, p_target)
   ORDER BY ph.created_at DESC
   LIMIT LEAST(GREATEST(p_limit, 1), 60)
$$;

-- Quitarme de una publicacion donde me etiquetaron
CREATE FUNCTION remove_photo_tag(p_user UUID, p_photo UUID)
RETURNS TABLE (out_photo UUID)
LANGUAGE sql
SET search_path = public
AS $$
  DELETE FROM photo_tags WHERE photo_id = p_photo AND user_id = p_user RETURNING photo_id
$$;

-- ---- Historias ----

-- Igual que antes, mas p_mentions = personas mencionadas
DROP FUNCTION create_story(UUID, TEXT, TEXT);
CREATE FUNCTION create_story(p_user UUID, p_url TEXT, p_caption TEXT, p_mentions JSONB DEFAULT '[]'::JSONB)
RETURNS TABLE (new_story_id UUID)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_id UUID;
BEGIN
  DELETE FROM stories WHERE expires_at < NOW() - INTERVAL '2 days';
  INSERT INTO stories (user_id, photo_url, caption)
  VALUES (p_user, p_url, NULLIF(BTRIM(p_caption), ''))
  RETURNING id INTO v_id;
  INSERT INTO story_mentions (story_id, user_id, x, y)
  SELECT v_id, v.tag_user, v.tag_x, v.tag_y FROM valid_tags(p_user, p_mentions) v;
  RETURN QUERY SELECT v_id;
END;
$$;

-- Menciones de las historias vigentes de un autor
CREATE FUNCTION list_story_mentions(p_user UUID, p_author UUID)
RETURNS TABLE (story_id UUID, tag_user UUID, tag_name VARCHAR, tag_x REAL, tag_y REAL)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT m.story_id, m.user_id, p.name, m.x, m.y
    FROM stories s
    JOIN story_mentions m ON m.story_id = s.id
    JOIN profiles p ON p.user_id = m.user_id
   WHERE s.user_id = p_author AND s.expires_at > NOW()
     AND same_wedding(p_user, p_author)
     AND NOT is_blocked(p_user, p_author)
     AND NOT is_blocked(p_user, m.user_id)
     AND NOT is_blocked(p_author, m.user_id)
   ORDER BY m.story_id, p.name, m.user_id
$$;

-- Suma a mi historia una donde me mencionaron. Repetirlo devuelve la misma.
-- Sin filas = no me mencionaron, vencio, la borraron o hay un bloqueo.
CREATE FUNCTION reshare_story(p_user UUID, p_story UUID)
RETURNS TABLE (new_story_id UUID)
LANGUAGE sql
SET search_path = public
AS $$
  INSERT INTO stories (user_id, photo_url, reshared_story_id)
  SELECT p_user, s.photo_url, s.id
    FROM stories s
    JOIN story_mentions m ON m.story_id = s.id AND m.user_id = p_user
   WHERE s.id = p_story AND s.expires_at > NOW()
     AND same_wedding(p_user, s.user_id) AND NOT is_blocked(p_user, s.user_id)
  ON CONFLICT (user_id, reshared_story_id) WHERE reshared_story_id IS NOT NULL
  DO UPDATE SET user_id = EXCLUDED.user_id
  RETURNING id
$$;

-- Igual que antes, sin contar tampoco las que suman la historia de alguien con quien hay un bloqueo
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
        LEFT JOIN stories o ON o.id = s.reshared_story_id
       WHERE s.expires_at > NOW()
         AND NOT is_blocked(p_user, s.user_id)
         AND (ph.id IS NULL OR NOT is_blocked(p_user, ph.user_id))
         AND (o.id IS NULL OR NOT is_blocked(p_user, o.user_id))
       GROUP BY s.user_id, p.name, p.main_photo_url
    ) t
   ORDER BY (t.author_id = p_user) DESC, t.has_unseen DESC, t.latest_at DESC
$$;

-- Igual que antes, mas la historia ajena que suma (y su texto) y si yo ya sume esta a la mia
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
  shared_avatar VARCHAR,
  origin_author UUID,
  origin_name VARCHAR,
  origin_avatar VARCHAR,
  origin_caption TEXT,
  reshared_by_me BOOLEAN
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
         CASE WHEN ph.id IS NOT NULL THEN COALESCE(p.name, 'Invitado')::VARCHAR END, p.main_photo_url,
         o.user_id, CASE WHEN o.id IS NOT NULL THEN COALESCE(op.name, 'Invitado')::VARCHAR END, op.main_photo_url,
         o.caption,
         EXISTS (SELECT 1 FROM stories r
                  WHERE r.reshared_story_id = s.id AND r.user_id = p_user AND r.expires_at > NOW())
    FROM stories s
    LEFT JOIN photos ph ON ph.id = s.shared_photo_id
    LEFT JOIN profiles p ON p.user_id = ph.user_id
    LEFT JOIN stories o ON o.id = s.reshared_story_id
    LEFT JOIN profiles op ON op.user_id = o.user_id
   WHERE s.user_id = p_author AND s.expires_at > NOW()
     AND same_wedding(p_user, p_author)
     AND NOT is_blocked(p_user, p_author)
     AND (ph.id IS NULL OR NOT is_blocked(p_user, ph.user_id))
     AND (o.id IS NULL OR NOT is_blocked(p_user, o.user_id))
   ORDER BY s.created_at ASC
$$;

-- ---- Notificaciones ----

-- Igual que antes, mas las etiquetas ('pt') y las menciones ('sm', con la historia en la clave)
CREATE OR REPLACE FUNCTION notification_events(p_user UUID)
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
      UNION ALL
      SELECT 'pt:' || ph.id, 'photo_tag', ph.user_id, ph.id, ph.photo_url, NULL::TEXT, t.created_at, ph.user_id
        FROM photo_tags t JOIN photos ph ON ph.id = t.photo_id
       WHERE t.user_id = p_user
      UNION ALL
      SELECT 'sm:' || s.id, 'story_mention', s.user_id, NULL::UUID, s.photo_url, NULL::TEXT, m.created_at, s.user_id
        FROM story_mentions m JOIN stories s ON s.id = m.story_id
       WHERE m.user_id = p_user
    ) e
   WHERE e.actor_id <> p_user
     AND same_wedding(p_user, e.actor_id)
     AND NOT is_blocked(p_user, e.actor_id)
     AND NOT is_blocked(p_user, e.owner_id)
$$;

-- ---- Permisos: solo el servidor (service role) ----
DO $$
DECLARE
  f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'valid_tags(UUID, JSONB)',
    'create_photo(UUID, TEXT, TEXT, UUID, JSONB)',
    'list_photo_tags(UUID, UUID[])',
    'list_tagged_photos(UUID, UUID, INT)',
    'remove_photo_tag(UUID, UUID)',
    'create_story(UUID, TEXT, TEXT, JSONB)',
    'list_story_mentions(UUID, UUID)',
    'reshare_story(UUID, UUID)',
    'list_story_rings(UUID)',
    'list_stories(UUID, UUID)',
    'notification_events(UUID)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon, authenticated', f);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
    END IF;
  END LOOP;
END $$;
