-- Videos (reels) y musica en las publicaciones. Un reel es una publicacion comun: photo_url es su portada, asi que
-- me gusta, comentarios, etiquetas, avisos y compartir funcionan igual. Solo se llaman desde el servidor (service
-- role). Compatible con la version anterior de la app (solo agrega tablas y funciones): hay que aplicarla ANTES de
-- publicar el codigo que la usa.

-- ---- Tablas ----

-- La biblioteca de musica de cada casamiento: la cargan los invitados y la usan todos
CREATE TABLE songs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wedding_id UUID NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
  artist TEXT CHECK (artist IS NULL OR char_length(artist) BETWEEN 1 AND 80),
  audio_url TEXT NOT NULL,
  duration REAL NOT NULL CHECK (duration > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_songs_wedding ON songs (wedding_id, created_at DESC);
CREATE INDEX idx_songs_user ON songs (user_id);
ALTER TABLE songs ENABLE ROW LEVEL SECURITY;

-- video_url NULL = es una foto con musica. clip = recorte, velocidad, filtro y textos (lib/media.ts): se aplican al
-- reproducir, el video no se modifica. Si se borra la cancion, la publicacion queda sin musica.
CREATE TABLE photo_media (
  photo_id UUID PRIMARY KEY REFERENCES photos(id) ON DELETE CASCADE,
  video_url TEXT,
  clip JSONB,
  song_id UUID REFERENCES songs(id) ON DELETE SET NULL,
  song_start REAL NOT NULL DEFAULT 0 CHECK (song_start >= 0),
  CHECK ((video_url IS NULL) = (clip IS NULL))
);
CREATE INDEX idx_photo_media_song ON photo_media (song_id);
CREATE INDEX idx_photo_media_video ON photo_media (photo_id) WHERE video_url IS NOT NULL;
ALTER TABLE photo_media ENABLE ROW LEVEL SECURITY;

-- ---- Publicaciones ----

-- Publica con video, con musica o con las dos cosas. Una cancion de otro casamiento se ignora.
CREATE FUNCTION create_media_photo(
  p_user UUID, p_url TEXT, p_caption TEXT, p_prompt UUID, p_tags JSONB, p_mentions UUID[],
  p_video TEXT, p_clip JSONB, p_song UUID, p_song_start REAL
)
RETURNS TABLE (new_photo_id UUID)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_id UUID;
BEGIN
  SELECT c.new_photo_id INTO v_id FROM create_photo(p_user, p_url, p_caption, p_prompt, p_tags, p_mentions) c;
  INSERT INTO photo_media (photo_id, video_url, clip, song_id, song_start)
  VALUES (v_id, p_video, p_clip,
          (SELECT s.id FROM songs s WHERE s.id = p_song AND s.wedding_id = user_wedding_id(p_user)),
          COALESCE(p_song_start, 0));
  RETURN QUERY SELECT v_id;
END;
$$;

-- El video y la musica de esas publicaciones
CREATE FUNCTION list_photo_media(p_user UUID, p_photos UUID[])
RETURNS TABLE (
  photo_id UUID, video_url TEXT, clip JSONB,
  song_id UUID, song_title TEXT, song_artist TEXT, song_url TEXT, song_duration REAL, song_start REAL
)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT m.photo_id, m.video_url, m.clip, s.id, s.title, s.artist, s.audio_url, s.duration, m.song_start
    FROM photo_media m
    JOIN photos ph ON ph.id = m.photo_id
    LEFT JOIN songs s ON s.id = m.song_id
   WHERE m.photo_id = ANY (p_photos)
     AND same_wedding(p_user, ph.user_id)
     AND NOT is_blocked(p_user, ph.user_id)
$$;

-- Reels, los mas nuevos primero, con las columnas de list_photos. p_song = los que usan esa cancion.
CREATE FUNCTION list_reels(p_user UUID, p_before TIMESTAMPTZ DEFAULT NULL, p_song UUID DEFAULT NULL, p_limit INT DEFAULT 8)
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
    FROM (
      SELECT ph.id, ph.created_at
        FROM photo_media m
        JOIN photos ph ON ph.id = m.photo_id
       WHERE m.video_url IS NOT NULL
         AND (p_song IS NULL OR m.song_id = p_song)
         AND (p_before IS NULL OR ph.created_at < p_before)
         AND same_wedding(p_user, ph.user_id)
         AND NOT is_blocked(p_user, ph.user_id)
       ORDER BY ph.created_at DESC
       LIMIT LEAST(GREATEST(p_limit, 1), 60)
    ) r
   CROSS JOIN LATERAL list_photos(p_user, NULL, NULL, 1, r.id) l
   ORDER BY r.created_at DESC
$$;

-- ---- Musica ----

CREATE FUNCTION create_song(p_user UUID, p_title TEXT, p_artist TEXT, p_url TEXT, p_duration REAL)
RETURNS TABLE (new_song_id UUID)
LANGUAGE sql
SET search_path = public
AS $$
  INSERT INTO songs (wedding_id, user_id, title, artist, audio_url, duration)
  VALUES (user_wedding_id(p_user), p_user, BTRIM(p_title), NULLIF(BTRIM(p_artist), ''), p_url, p_duration)
  RETURNING id
$$;

-- La biblioteca del casamiento: primero las mas usadas. No salen las que subio alguien con quien hay un bloqueo.
CREATE FUNCTION list_songs(p_user UUID)
RETURNS TABLE (song_id UUID, title TEXT, artist TEXT, audio_url TEXT, duration REAL, uses INT, mine BOOLEAN)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT s.id, s.title, s.artist, s.audio_url, s.duration,
         (SELECT COUNT(*)::INT FROM photo_media m WHERE m.song_id = s.id), s.user_id = p_user
    FROM songs s
   WHERE s.wedding_id = user_wedding_id(p_user) AND NOT is_blocked(p_user, s.user_id)
   ORDER BY 6 DESC, s.created_at DESC
   LIMIT 300
$$;

-- La borra quien la subio, o un organizador de ese casamiento. Devuelve la url para limpiar el archivo.
CREATE FUNCTION delete_song(p_user UUID, p_song UUID)
RETURNS TABLE (deleted_url TEXT)
LANGUAGE sql
SET search_path = public
AS $$
  DELETE FROM songs s
   WHERE s.id = p_song
     AND (s.user_id = p_user OR (is_admin(p_user) AND s.wedding_id = user_wedding_id(p_user)))
  RETURNING s.audio_url
$$;

-- ---- Panel ----

-- El video de una publicacion, para moderarlo
CREATE FUNCTION admin_photo_media(p_actor UUID, p_photo UUID)
RETURNS TABLE (video_url TEXT, song_title TEXT, song_artist TEXT, song_url TEXT)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT m.video_url, s.title, s.artist, s.audio_url
    FROM photo_media m
    JOIN photos ph ON ph.id = m.photo_id
    LEFT JOIN songs s ON s.id = m.song_id
   WHERE m.photo_id = p_photo AND is_admin(p_actor) AND same_wedding(p_actor, ph.user_id)
$$;

-- ---- Archivos ----

-- Bucket publico, como el de las fotos. El navegador sube directo con una direccion firmada por el servidor (Vercel
-- no deja pasar mas de ~4,5 MB). 50 MB es el tope por archivo del plan gratis de Supabase. En la base local no hay
-- schema storage.
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES ('media', 'media', true, 52428800,
            ARRAY['video/mp4', 'video/quicktime', 'video/webm', 'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/wav'])
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

-- ---- Permisos: solo el servidor (service role) ----
DO $$
DECLARE
  f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'create_media_photo(UUID, TEXT, TEXT, UUID, JSONB, UUID[], TEXT, JSONB, UUID, REAL)',
    'list_photo_media(UUID, UUID[])',
    'list_reels(UUID, TIMESTAMPTZ, UUID, INT)',
    'create_song(UUID, TEXT, TEXT, TEXT, REAL)',
    'list_songs(UUID)',
    'delete_song(UUID, UUID)',
    'admin_photo_media(UUID, UUID)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon, authenticated', f);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
    END IF;
  END LOOP;
END $$;
