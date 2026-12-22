-- Editar una publicacion (texto y etiquetas) y mencionar personas con @ en el texto.
-- Solo se llaman desde el servidor (service role). Compatible con la version anterior de la app (solo agrega un
-- parametro con DEFAULT): hay que aplicarla ANTES de publicar el codigo que la usa.

-- label = el nombre como quedo escrito despues del @: si la persona lo cambia en su perfil, el enlace sigue andando
CREATE TABLE photo_mentions (
  photo_id UUID NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label VARCHAR NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (photo_id, user_id)
);
CREATE INDEX idx_photo_mentions_user ON photo_mentions (user_id);
ALTER TABLE photo_mentions ENABLE ROW LEVEL SECURITY;

-- De esos invitados, los que se pueden mencionar y figuran en el texto como @Nombre
CREATE FUNCTION valid_mentions(p_user UUID, p_caption TEXT, p_people UUID[])
RETURNS TABLE (mention_user UUID, mention_label VARCHAR)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT u.id, BTRIM(p.name)::VARCHAR
    FROM users u
    JOIN profiles p ON p.user_id = u.id
   WHERE u.id = ANY (p_people) AND u.id <> p_user AND NOT u.is_bot
     AND same_wedding(p_user, u.id) AND NOT is_blocked(p_user, u.id)
     AND BTRIM(p.name) <> '' AND STRPOS(p_caption, '@' || BTRIM(p.name)) > 0
$$;

-- Igual que antes, mas p_mentions = personas mencionadas en el texto
DROP FUNCTION create_photo(UUID, TEXT, TEXT, UUID, JSONB);
CREATE FUNCTION create_photo(
  p_user UUID, p_url TEXT, p_caption TEXT, p_prompt UUID DEFAULT NULL, p_tags JSONB DEFAULT '[]'::JSONB,
  p_mentions UUID[] DEFAULT '{}'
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
  ), m AS (
    INSERT INTO photo_mentions (photo_id, user_id, label)
    SELECT n.id, v.mention_user, v.mention_label FROM n, valid_mentions(p_user, p_caption, p_mentions) v
  )
  SELECT id FROM n
$$;

-- Cambia el texto y las etiquetas de una publicacion mia. Devuelve a quienes se sumo recien (hay que avisarles):
-- quien ya estaba conserva su fecha y no recibe otro aviso. Sin filas = no existe o no es mia.
CREATE FUNCTION update_photo(p_user UUID, p_photo UUID, p_caption TEXT, p_tags JSONB, p_mentions UUID[])
RETURNS TABLE (out_tagged UUID[], out_mentioned UUID[])
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_tagged UUID[];
  v_mentioned UUID[];
BEGIN
  UPDATE photos SET caption = NULLIF(BTRIM(p_caption), '') WHERE id = p_photo AND user_id = p_user;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  DELETE FROM photo_tags t
   WHERE t.photo_id = p_photo AND t.user_id NOT IN (SELECT v.tag_user FROM valid_tags(p_user, p_tags) v);
  UPDATE photo_tags t SET x = v.tag_x, y = v.tag_y
    FROM valid_tags(p_user, p_tags) v
   WHERE t.photo_id = p_photo AND t.user_id = v.tag_user;
  WITH added AS (
    INSERT INTO photo_tags (photo_id, user_id, x, y)
    SELECT p_photo, v.tag_user, v.tag_x, v.tag_y FROM valid_tags(p_user, p_tags) v
    ON CONFLICT (photo_id, user_id) DO NOTHING
    RETURNING user_id
  ) SELECT COALESCE(ARRAY_AGG(user_id), '{}') INTO v_tagged FROM added;

  DELETE FROM photo_mentions m
   WHERE m.photo_id = p_photo
     AND (m.user_id <> ALL (p_mentions) OR STRPOS(p_caption, '@' || m.label) = 0);
  WITH added AS (
    INSERT INTO photo_mentions (photo_id, user_id, label)
    SELECT p_photo, v.mention_user, v.mention_label FROM valid_mentions(p_user, p_caption, p_mentions) v
    ON CONFLICT (photo_id, user_id) DO NOTHING
    RETURNING user_id
  ) SELECT COALESCE(ARRAY_AGG(user_id), '{}') INTO v_mentioned FROM added;

  RETURN QUERY SELECT v_tagged, v_mentioned;
END;
$$;

-- Menciones de esas fotos, con las mismas reglas que las etiquetas (list_photo_tags)
CREATE FUNCTION list_photo_mentions(p_user UUID, p_photos UUID[])
RETURNS TABLE (photo_id UUID, mention_user UUID, mention_label VARCHAR)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT m.photo_id, m.user_id, m.label
    FROM photo_mentions m
    JOIN photos ph ON ph.id = m.photo_id
   WHERE m.photo_id = ANY (p_photos)
     AND same_wedding(p_user, ph.user_id)
     AND NOT is_blocked(p_user, ph.user_id)
     AND NOT is_blocked(p_user, m.user_id)
     AND NOT is_blocked(ph.user_id, m.user_id)
   ORDER BY m.photo_id, m.label, m.user_id
$$;

-- Igual que antes, mas las menciones en el texto ('cm')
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
      UNION ALL
      -- En el texto de una publicacion, salvo que tambien este etiquetado en la foto (ya sale por eso)
      SELECT 'cm:' || ph.id, 'photo_mention', ph.user_id, ph.id, ph.photo_url, ph.caption, m.created_at, ph.user_id
        FROM photo_mentions m JOIN photos ph ON ph.id = m.photo_id
       WHERE m.user_id = p_user
         AND NOT EXISTS (SELECT 1 FROM photo_tags t WHERE t.photo_id = ph.id AND t.user_id = p_user)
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
    'valid_mentions(UUID, TEXT, UUID[])',
    'create_photo(UUID, TEXT, TEXT, UUID, JSONB, UUID[])',
    'update_photo(UUID, UUID, TEXT, JSONB, UUID[])',
    'list_photo_mentions(UUID, UUID[])',
    'notification_events(UUID)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon, authenticated', f);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
    END IF;
  END LOOP;
END $$;
