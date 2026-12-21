-- Chat: responder un mensaje, reaccionar con un emoji y datos para romper el hielo. Muro: consignas de fotos.
-- Solo se llaman desde el servidor (service role). Compatible con la version anterior de la app (solo agrega
-- columnas al final y parametros con DEFAULT): hay que aplicarla ANTES de publicar el codigo que la usa.

-- ---- Tablas ----

ALTER TABLE messages ADD COLUMN reply_to UUID REFERENCES messages(id) ON DELETE SET NULL;
CREATE INDEX idx_messages_reply_to ON messages (reply_to);

-- Una reaccion por persona y mensaje: elegir otra reemplaza la anterior
CREATE TABLE message_reactions (
  message_id UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL CHECK (char_length(emoji) BETWEEN 1 AND 8),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (message_id, user_id)
);
CREATE INDEX idx_message_reactions_user ON message_reactions (user_id);
ALTER TABLE message_reactions ENABLE ROW LEVEL SECURITY;

-- "Tu mejor paso de baile": las fotos que responden quedan agrupadas
CREATE TABLE photo_prompts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wedding_id UUID NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 3 AND 80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_photo_prompts_wedding ON photo_prompts (wedding_id, created_at DESC);
ALTER TABLE photo_prompts ENABLE ROW LEVEL SECURITY;

ALTER TABLE photos ADD COLUMN prompt_id UUID REFERENCES photo_prompts(id) ON DELETE SET NULL;
CREATE INDEX idx_photos_prompt ON photos (prompt_id, created_at DESC);

-- ---- Chat ----

-- Igual que antes, mas el mensaje al que responde (NULL = no responde a ninguno, o lo borraron)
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
  reply_image VARCHAR
)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT t.id, t.from_user_id, t.content, t.is_read, t.created_at, t.image_url,
         r.id, r.from_user_id, LEFT(r.content, 200), r.image_url
    FROM (
      SELECT m.id, m.from_user_id, m.content, m.is_read, m.created_at, m.image_url, m.reply_to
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
   ORDER BY t.created_at ASC
$$;

-- Igual que antes, mas p_reply = mensaje al que responde. Si no es de esta conversacion se ignora.
DROP FUNCTION send_message(UUID, UUID, TEXT, TEXT);
CREATE FUNCTION send_message(
  p_from UUID, p_conversation UUID, p_content TEXT, p_image TEXT DEFAULT NULL, p_reply UUID DEFAULT NULL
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
  reply_image VARCHAR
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

  INSERT INTO messages (conversation_id, from_user_id, to_user_id, content, image_url, reply_to)
  VALUES (p_conversation, p_from, v_to, COALESCE(p_content, ''), p_image,
          (SELECT r.id FROM messages r
            WHERE r.id = p_reply AND r.conversation_id = p_conversation AND r.deleted_at IS NULL))
  RETURNING messages.id INTO v_id;

  UPDATE conversations
     SET last_message_id = v_id, last_message_at = NOW()
   WHERE conversations.id = p_conversation;

  RETURN QUERY
    SELECT m.id, m.conversation_id, m.from_user_id, m.to_user_id, m.content, m.created_at, m.image_url,
           r.id, r.from_user_id, LEFT(r.content, 200), r.image_url
      FROM messages m LEFT JOIN messages r ON r.id = m.reply_to
     WHERE m.id = v_id;
END;
$$;

-- p_emoji NULL = sacar la reaccion. Sin filas = el mensaje no existe o no participa de esa conversacion.
-- out_author = quien escribio el mensaje; out_other = la otra persona del chat.
CREATE FUNCTION react_message(p_user UUID, p_message UUID, p_emoji TEXT)
RETURNS TABLE (out_conversation UUID, out_other UUID, out_author UUID)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_conversation UUID;
  v_other UUID;
  v_author UUID;
BEGIN
  SELECT c.id, CASE WHEN c.user1_id = p_user THEN c.user2_id ELSE c.user1_id END, m.from_user_id
    INTO v_conversation, v_other, v_author
    FROM messages m JOIN conversations c ON c.id = m.conversation_id
   WHERE m.id = p_message AND m.deleted_at IS NULL
     AND p_user IN (c.user1_id, c.user2_id)
     AND same_wedding(c.user1_id, c.user2_id);
  IF v_conversation IS NULL THEN
    RETURN;
  END IF;

  IF p_emoji IS NULL THEN
    DELETE FROM message_reactions WHERE message_id = p_message AND user_id = p_user;
  ELSE
    INSERT INTO message_reactions (message_id, user_id, emoji) VALUES (p_message, p_user, p_emoji)
    ON CONFLICT (message_id, user_id) DO UPDATE SET emoji = EXCLUDED.emoji, created_at = NOW();
  END IF;
  RETURN QUERY SELECT v_conversation, v_other, v_author;
END;
$$;

-- Las reacciones del chat (las 500 ultimas: de sobra para lo que se tiene en pantalla)
CREATE FUNCTION list_message_reactions(p_user UUID, p_conversation UUID)
RETURNS TABLE (out_message UUID, out_user UUID, out_emoji TEXT)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT x.message_id, x.user_id, x.emoji
    FROM message_reactions x
    JOIN messages m ON m.id = x.message_id AND m.deleted_at IS NULL
    JOIN conversations c ON c.id = m.conversation_id
   WHERE c.id = p_conversation
     AND p_user IN (c.user1_id, c.user2_id)
     AND same_wedding(c.user1_id, c.user2_id)
   ORDER BY x.created_at DESC
   LIMIT 500
$$;

-- Con que romper el hielo en un chat vacio. Los intereses en comun, solo si hay match (sin match no se muestran).
-- out_couple: 'me' u 'other' si uno de los dos se casa.
CREATE FUNCTION icebreaker_info(p_user UUID, p_conversation UUID)
RETURNS TABLE (
  out_common TEXT[],
  out_my_side TEXT,
  out_other_side TEXT,
  out_couple TEXT,
  out_partner_a TEXT,
  out_partner_b TEXT,
  out_event_at TIMESTAMPTZ
)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT CASE WHEN c.match_id IS NULL THEN ARRAY[]::TEXT[] ELSE ARRAY(
           SELECT i FROM jsonb_array_elements_text(COALESCE(mp.interests, '[]'::JSONB)) AS i
            WHERE COALESCE(op.interests, '[]'::JSONB) ? i ORDER BY i) END,
         COALESCE(mp.side, mg.side)::TEXT, COALESCE(op.side, og.side)::TEXT,
         CASE WHEN ou.id IN (w.partner_a_user, w.partner_b_user) THEN 'other'
              WHEN mu.id IN (w.partner_a_user, w.partner_b_user) THEN 'me' END,
         w.partner_a::TEXT, w.partner_b::TEXT, w.event_at
    FROM conversations c
    JOIN users mu ON mu.id = p_user
    JOIN users ou ON ou.id = CASE WHEN c.user1_id = p_user THEN c.user2_id ELSE c.user1_id END
                 AND ou.wedding_id = mu.wedding_id
    JOIN weddings w ON w.id = mu.wedding_id
    LEFT JOIN profiles mp ON mp.user_id = mu.id
    LEFT JOIN profiles op ON op.user_id = ou.id
    LEFT JOIN guests mg ON mg.wedding_id = mu.wedding_id AND mg.email = mu.email
    LEFT JOIN guests og ON og.wedding_id = ou.wedding_id AND og.email = ou.email
   WHERE c.id = p_conversation AND p_user IN (c.user1_id, c.user2_id)
$$;

-- ---- Consignas de fotos ----

-- Las del casamiento de quien mira, la mas nueva primero. La foto con que la anuncia el bot no cuenta.
CREATE FUNCTION list_photo_prompts(p_user UUID)
RETURNS TABLE (out_id UUID, out_body TEXT, out_photos INT, out_created_at TIMESTAMPTZ)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT q.id, q.body,
         (SELECT COUNT(*)::INT FROM photos ph JOIN users u ON u.id = ph.user_id
           WHERE ph.prompt_id = q.id AND NOT u.is_bot AND NOT is_blocked(p_user, ph.user_id)),
         q.created_at
    FROM photo_prompts q
   WHERE q.wedding_id = user_wedding_id(p_user)
   ORDER BY q.created_at DESC, q.id
   LIMIT 60
$$;

-- Las fotos que ya se subieron quedan en el muro, sin la consigna. Sin filas = sin permiso o no existe.
CREATE FUNCTION admin_delete_prompt(p_actor UUID, p_prompt UUID)
RETURNS TABLE (out_id UUID)
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NOT is_admin(p_actor) THEN
    RETURN;
  END IF;
  DELETE FROM photo_prompts WHERE id = p_prompt AND wedding_id = user_wedding_id(p_actor);
  IF NOT FOUND THEN
    RETURN;
  END IF;
  PERFORM admin_log(p_actor, 'prompt_delete', 'prompt', p_prompt::TEXT);
  RETURN QUERY SELECT p_prompt;
END;
$$;

-- p_prompt = consigna a la que responde; si es de otro casamiento o la borraron, la foto se publica igual sin ella
DROP FUNCTION create_photo(UUID, TEXT, TEXT);
CREATE FUNCTION create_photo(p_user UUID, p_url TEXT, p_caption TEXT, p_prompt UUID DEFAULT NULL)
RETURNS TABLE (new_photo_id UUID)
LANGUAGE sql
SET search_path = public
AS $$
  INSERT INTO photos (user_id, photo_url, caption, prompt_id)
  VALUES (p_user, p_url, NULLIF(BTRIM(p_caption), ''),
          (SELECT q.id FROM photo_prompts q WHERE q.id = p_prompt AND q.wedding_id = user_wedding_id(p_user)))
  RETURNING id
$$;

-- Igual que antes, mas la consigna de cada foto. Con p_prompt, solo las que la responden (sin la del bot).
DROP FUNCTION list_photos(UUID, TIMESTAMPTZ, UUID, INT, UUID);
CREATE FUNCTION list_photos(
  p_user UUID,
  p_before TIMESTAMPTZ DEFAULT NULL,
  p_author UUID DEFAULT NULL,
  p_limit INT DEFAULT 12,
  p_photo UUID DEFAULT NULL,
  p_prompt UUID DEFAULT NULL
)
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
  SELECT ph.id, ph.user_id, COALESCE(p.name, 'Invitado')::VARCHAR, p.main_photo_url,
         ph.photo_url, ph.caption, COALESCE(ph.likes_count, 0),
         (SELECT COUNT(*)::INT FROM photo_comments c WHERE c.photo_id = ph.id),
         EXISTS (SELECT 1 FROM photo_likes l WHERE l.photo_id = ph.id AND l.user_id = p_user),
         ph.created_at, q.id, q.body
    FROM photos ph
    JOIN users mu ON mu.id = p_user
    JOIN users au ON au.id = ph.user_id AND au.wedding_id = mu.wedding_id
    LEFT JOIN profiles p ON p.user_id = ph.user_id
    LEFT JOIN photo_prompts q ON q.id = ph.prompt_id
   WHERE (p_photo IS NULL OR ph.id = p_photo)
     AND (p_before IS NULL OR ph.created_at < p_before)
     AND (p_author IS NULL OR ph.user_id = p_author)
     AND (p_prompt IS NULL OR (ph.prompt_id = p_prompt AND NOT au.is_bot))
     AND NOT is_blocked(p_user, ph.user_id)
   ORDER BY ph.created_at DESC
   LIMIT LEAST(GREATEST(p_limit, 1), 60)
$$;

-- Igual que antes, mas la consigna de cada foto
DROP FUNCTION list_photos_shuffled(UUID, TEXT, TEXT, INT);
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
  sort_key TEXT,
  prompt_id UUID,
  prompt_body TEXT
)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT t.id, t.user_id, COALESCE(p.name, 'Invitado')::VARCHAR, p.main_photo_url,
         t.photo_url, t.caption, COALESCE(t.likes_count, 0),
         (SELECT COUNT(*)::INT FROM photo_comments c WHERE c.photo_id = t.id),
         EXISTS (SELECT 1 FROM photo_likes l WHERE l.photo_id = t.id AND l.user_id = p_user),
         t.created_at, t.k, q.id, q.body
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
    LEFT JOIN photo_prompts q ON q.id = t.prompt_id
   WHERE p_after IS NULL OR t.k COLLATE "C" > p_after COLLATE "C"
   ORDER BY t.k COLLATE "C"
   LIMIT LEAST(GREATEST(p_limit, 1), 60)
$$;

-- ---- Bot ----

-- Igual que antes, pero las consignas que lanza un organizador ('launched') no atrasan lo que le toca al bot
CREATE OR REPLACE FUNCTION bot_weddings(p_wedding UUID DEFAULT NULL)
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
         (SELECT MAX(b.created_at) FROM bot_posts b WHERE b.wedding_id = w.id AND b.kind <> 'launched'),
         (SELECT COUNT(*)::INT FROM bot_photos f WHERE f.wedding_id = w.id)
    FROM weddings w
   WHERE w.event_at IS NOT NULL
     AND CASE WHEN p_wedding IS NULL THEN w.bot_enabled ELSE w.id = p_wedding END
$$;

-- Igual que antes; p_prompt = texto de la consigna que se abre con esta publicacion
DROP FUNCTION bot_finish_post(UUID, TEXT, TEXT);
CREATE FUNCTION bot_finish_post(p_post UUID, p_url TEXT, p_caption TEXT, p_prompt TEXT DEFAULT NULL)
RETURNS TABLE (out_photo UUID)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_photo UUID;
  v_user UUID;
  v_wedding UUID;
  v_prompt UUID;
BEGIN
  SELECT u.id, b.wedding_id INTO v_user, v_wedding
    FROM bot_posts b JOIN users u ON u.wedding_id = b.wedding_id AND u.is_bot
   WHERE b.id = p_post AND b.photo_id IS NULL
     FOR UPDATE OF b;
  IF v_user IS NULL THEN
    RETURN;
  END IF;
  IF p_prompt IS NOT NULL THEN
    INSERT INTO photo_prompts (wedding_id, body) VALUES (v_wedding, p_prompt) RETURNING id INTO v_prompt;
  END IF;
  INSERT INTO photos (user_id, photo_url, caption, prompt_id)
  VALUES (v_user, p_url, p_caption, v_prompt) RETURNING id INTO v_photo;
  UPDATE bot_posts SET photo_id = v_photo WHERE id = p_post;
  RETURN QUERY SELECT v_photo;
END;
$$;

-- ---- Permisos: solo el servidor (service role) ----
DO $$
DECLARE
  f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'get_messages(UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, INT)',
    'send_message(UUID, UUID, TEXT, TEXT, UUID)',
    'react_message(UUID, UUID, TEXT)',
    'list_message_reactions(UUID, UUID)',
    'icebreaker_info(UUID, UUID)',
    'list_photo_prompts(UUID)',
    'admin_delete_prompt(UUID, UUID)',
    'create_photo(UUID, TEXT, TEXT, UUID)',
    'list_photos(UUID, TIMESTAMPTZ, UUID, INT, UUID, UUID)',
    'list_photos_shuffled(UUID, TEXT, TEXT, INT)',
    'bot_finish_post(UUID, TEXT, TEXT, TEXT)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon, authenticated', f);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
    END IF;
  END LOOP;
END $$;
