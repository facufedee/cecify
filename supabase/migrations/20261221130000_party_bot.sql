-- Datos de la fiesta (cuando y donde) y el bot que publica en el muro cada dos o tres dias.
-- El bot arranca apagado: lo prende un organizador desde el panel, despues de cargar la fecha.
-- Solo se llaman desde el servidor (service role). Aplicar ANTES de publicar el codigo que la usa.

ALTER TABLE weddings
  ADD COLUMN event_at TIMESTAMPTZ,
  ADD COLUMN venue_name TEXT CHECK (length(venue_name) BETWEEN 1 AND 100),
  ADD COLUMN venue_address TEXT CHECK (length(venue_address) BETWEEN 1 AND 160),
  ADD COLUMN bot_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD CONSTRAINT weddings_bot_needs_date CHECK (NOT bot_enabled OR event_at IS NOT NULL);

-- Fotos de los novios que cargan los organizadores para que el bot las use
CREATE TABLE bot_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wedding_id UUID NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
  photo_url VARCHAR(500) NOT NULL,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_bot_photos_wedding ON bot_photos (wedding_id);
ALTER TABLE bot_photos ENABLE ROW LEVEL SECURITY;

-- Lo que ya publico (o esta publicando). photo_id NULL = a medio hacer, o la borraron del muro.
CREATE TABLE bot_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wedding_id UUID NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  photo_id UUID REFERENCES photos(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_bot_posts_wedding ON bot_posts (wedding_id, created_at DESC);
CREATE INDEX idx_bot_posts_photo ON bot_posts (photo_id);
ALTER TABLE bot_posts ENABLE ROW LEVEL SECURITY;

-- ---- Panel ----

-- Sin filas = sin permiso
CREATE FUNCTION admin_get_party(p_actor UUID)
RETURNS TABLE (out_event_at TIMESTAMPTZ, out_venue TEXT, out_address TEXT, out_bot_enabled BOOLEAN, out_last_post TIMESTAMPTZ)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT w.event_at, w.venue_name, w.venue_address, w.bot_enabled,
         (SELECT MAX(b.created_at) FROM bot_posts b WHERE b.wedding_id = w.id)
    FROM weddings w
   WHERE is_admin(p_actor) AND w.id = user_wedding_id(p_actor)
$$;

CREATE FUNCTION admin_set_party(p_actor UUID, p_event_at TIMESTAMPTZ, p_venue TEXT, p_address TEXT, p_bot BOOLEAN)
RETURNS TABLE (out_ok BOOLEAN)
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NOT is_admin(p_actor) THEN
    RETURN QUERY SELECT FALSE;
    RETURN;
  END IF;
  UPDATE weddings
     SET event_at = p_event_at,
         venue_name = NULLIF(BTRIM(p_venue), ''),
         venue_address = NULLIF(BTRIM(p_address), ''),
         bot_enabled = p_bot
   WHERE id = user_wedding_id(p_actor);
  PERFORM admin_log(p_actor, 'party_update', 'wedding', NULL, jsonb_build_object('event_at', p_event_at, 'bot', p_bot));
  RETURN QUERY SELECT TRUE;
END;
$$;

CREATE FUNCTION admin_list_bot_photos(p_actor UUID)
RETURNS TABLE (out_id UUID, out_url VARCHAR)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT b.id, b.photo_url FROM bot_photos b
   WHERE is_admin(p_actor) AND b.wedding_id = user_wedding_id(p_actor)
   ORDER BY b.created_at, b.id
$$;

-- Sin filas = sin permiso o ya hay 40
CREATE FUNCTION admin_add_bot_photo(p_actor UUID, p_url TEXT)
RETURNS TABLE (out_id UUID)
LANGUAGE sql
SET search_path = public
AS $$
  INSERT INTO bot_photos (wedding_id, photo_url)
  SELECT user_wedding_id(p_actor), p_url
   WHERE is_admin(p_actor)
     AND (SELECT COUNT(*) FROM bot_photos b WHERE b.wedding_id = user_wedding_id(p_actor)) < 40
  RETURNING id
$$;

CREATE FUNCTION admin_delete_bot_photo(p_actor UUID, p_photo UUID)
RETURNS TABLE (out_id UUID)
LANGUAGE sql
SET search_path = public
AS $$
  DELETE FROM bot_photos b
   WHERE b.id = p_photo AND is_admin(p_actor) AND b.wedding_id = user_wedding_id(p_actor)
  RETURNING b.id
$$;

-- ---- Publicar ----

-- Casamientos con fecha, con lo necesario para decidir que publicar.
-- p_wedding NULL = todos los que tienen el bot prendido; si no, ese (para "Publicar ahora", aunque este apagado).
CREATE FUNCTION bot_weddings(p_wedding UUID DEFAULT NULL)
RETURNS TABLE (
  out_wedding UUID,
  out_partner_a TEXT,
  out_partner_b TEXT,
  out_event_at TIMESTAMPTZ,
  out_venue TEXT,
  out_address TEXT,
  out_posts INT,
  out_last_post TIMESTAMPTZ,
  out_photos INT
)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT w.id, w.partner_a, w.partner_b, w.event_at, w.venue_name, w.venue_address,
         (SELECT COUNT(*)::INT FROM bot_posts b WHERE b.wedding_id = w.id),
         (SELECT MAX(b.created_at) FROM bot_posts b WHERE b.wedding_id = w.id),
         (SELECT COUNT(*)::INT FROM bot_photos f WHERE f.wedding_id = w.id)
    FROM weddings w
   WHERE w.event_at IS NOT NULL
     AND CASE WHEN p_wedding IS NULL THEN w.bot_enabled ELSE w.id = p_wedding END
$$;

-- Reserva la publicacion antes de armar la imagen. p_expected = cuantas habia al decidir: si otra corrida ya
-- reservo, no devuelve filas y no se publica dos veces. Crea la cuenta del bot la primera vez.
-- out_photo = la foto de los novios que hace mas que no se usa (solo si p_kind = 'couple').
CREATE FUNCTION bot_start_post(p_wedding UUID, p_kind TEXT, p_expected INT, p_name TEXT, p_avatar TEXT)
RETURNS TABLE (out_post UUID, out_user UUID, out_photo VARCHAR)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_post UUID;
  v_user UUID;
  v_photo VARCHAR;
BEGIN
  PERFORM 1 FROM weddings w WHERE w.id = p_wedding FOR UPDATE;
  IF NOT FOUND OR (SELECT COUNT(*) FROM bot_posts b WHERE b.wedding_id = p_wedding) <> p_expected THEN
    RETURN;
  END IF;

  SELECT u.id INTO v_user FROM users u WHERE u.wedding_id = p_wedding AND u.is_bot;
  IF v_user IS NULL THEN
    INSERT INTO users (wedding_id, email, is_bot) VALUES (p_wedding, 'bot@bot.invalid', TRUE) RETURNING id INTO v_user;
    INSERT INTO profiles (user_id, name, bio, main_photo_url, wants_match)
    VALUES (v_user, p_name, 'Soy el bot de la fiesta: cuento los días y paso los datos.', p_avatar, FALSE);
  END IF;

  IF p_kind = 'couple' THEN
    UPDATE bot_photos SET last_used_at = NOW()
     WHERE id = (SELECT f.id FROM bot_photos f WHERE f.wedding_id = p_wedding
                  ORDER BY f.last_used_at NULLS FIRST, f.created_at, f.id LIMIT 1)
    RETURNING photo_url INTO v_photo;
  END IF;

  INSERT INTO bot_posts (wedding_id, kind) VALUES (p_wedding, p_kind) RETURNING id INTO v_post;
  RETURN QUERY SELECT v_post, v_user, v_photo;
END;
$$;

CREATE FUNCTION bot_finish_post(p_post UUID, p_url TEXT, p_caption TEXT)
RETURNS TABLE (out_photo UUID)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_photo UUID;
BEGIN
  INSERT INTO photos (user_id, photo_url, caption)
  SELECT u.id, p_url, p_caption
    FROM bot_posts b JOIN users u ON u.wedding_id = b.wedding_id AND u.is_bot
   WHERE b.id = p_post AND b.photo_id IS NULL
  RETURNING id INTO v_photo;
  IF v_photo IS NULL THEN
    RETURN;
  END IF;
  UPDATE bot_posts SET photo_id = v_photo WHERE id = p_post;
  RETURN QUERY SELECT v_photo;
END;
$$;

-- Si fallo a mitad de camino, se libera para reintentar en la proxima corrida
CREATE FUNCTION bot_cancel_post(p_post UUID)
RETURNS TABLE (out_id UUID)
LANGUAGE sql
SET search_path = public
AS $$
  DELETE FROM bot_posts WHERE id = p_post AND photo_id IS NULL RETURNING id
$$;

-- ---- Metricas del panel: igual que antes, sin contar al bot como un perfil mas ----
CREATE OR REPLACE FUNCTION admin_stats(p_actor UUID)
RETURNS TABLE (
  guests_total INT,
  guests_joined INT,
  profiles_total INT,
  wants_match INT,
  only_wall INT,
  side_bride INT,
  side_groom INT,
  side_both INT,
  side_unset INT,
  matches_total INT,
  messages_total INT,
  photos_total INT,
  comments_total INT,
  stories_active INT,
  reports_open INT,
  blocks_total INT
)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  WITH me AS (SELECT user_wedding_id(p_actor) AS wedding WHERE is_admin(p_actor)),
       mine AS (SELECT u.id FROM users u JOIN me ON u.wedding_id = me.wedding),
       pr AS (SELECT p.wants_match, p.side FROM profiles p JOIN users u ON u.id = p.user_id AND NOT u.is_bot
              WHERE p.user_id IN (SELECT id FROM mine))
  SELECT (SELECT COUNT(*)::INT FROM guests g WHERE g.wedding_id = me.wedding),
         (SELECT COUNT(*)::INT FROM guests g
           WHERE g.wedding_id = me.wedding
             AND EXISTS (SELECT 1 FROM users u WHERE u.wedding_id = g.wedding_id AND u.email = g.email)),
         (SELECT COUNT(*)::INT FROM pr),
         (SELECT COUNT(*)::INT FROM pr WHERE pr.wants_match),
         (SELECT COUNT(*)::INT FROM pr WHERE NOT pr.wants_match),
         (SELECT COUNT(*)::INT FROM pr WHERE pr.side = 'bride'),
         (SELECT COUNT(*)::INT FROM pr WHERE pr.side = 'groom'),
         (SELECT COUNT(*)::INT FROM pr WHERE pr.side = 'both'),
         (SELECT COUNT(*)::INT FROM pr WHERE pr.side IS NULL),
         (SELECT COUNT(*)::INT FROM matches m
           WHERE m.user1_id IN (SELECT id FROM mine) AND m.user2_id IN (SELECT id FROM mine)),
         (SELECT COUNT(*)::INT FROM messages x
           WHERE x.deleted_at IS NULL
             AND x.from_user_id IN (SELECT id FROM mine) AND x.to_user_id IN (SELECT id FROM mine)),
         (SELECT COUNT(*)::INT FROM photos ph WHERE ph.user_id IN (SELECT id FROM mine)),
         (SELECT COUNT(*)::INT FROM photo_comments c WHERE c.user_id IN (SELECT id FROM mine)),
         (SELECT COUNT(*)::INT FROM stories s WHERE s.expires_at > NOW() AND s.user_id IN (SELECT id FROM mine)),
         (SELECT COUNT(*)::INT FROM reports r WHERE r.status = 'open' AND r.reported_user_id IN (SELECT id FROM mine)),
         (SELECT COUNT(*)::INT FROM blocks b WHERE b.blocker_id IN (SELECT id FROM mine))
    FROM me
$$;

-- ---- Permisos: solo el servidor (service role) ----
DO $$
DECLARE
  f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'admin_get_party(UUID)',
    'admin_set_party(UUID, TIMESTAMPTZ, TEXT, TEXT, BOOLEAN)',
    'admin_list_bot_photos(UUID)',
    'admin_add_bot_photo(UUID, TEXT)',
    'admin_delete_bot_photo(UUID, UUID)',
    'bot_weddings(UUID)',
    'bot_start_post(UUID, TEXT, INT, TEXT, TEXT)',
    'bot_finish_post(UUID, TEXT, TEXT)',
    'bot_cancel_post(UUID)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon, authenticated', f);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
    END IF;
  END LOOP;
END $$;
