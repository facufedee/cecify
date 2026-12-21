-- Quienes son los novios entre los invitados: la app los distingue con una insignia junto al nombre.
-- Los elige un organizador en el panel (nadie se la puede poner solo).
-- Solo se llaman desde el servidor (service role). Aplicar ANTES de publicar el codigo que la usa.

ALTER TABLE weddings
  ADD COLUMN partner_a_user UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN partner_b_user UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN partner_a_label TEXT NOT NULL DEFAULT 'novia' CHECK (partner_a_label IN ('novia', 'novio')),
  ADD COLUMN partner_b_label TEXT NOT NULL DEFAULT 'novio' CHECK (partner_b_label IN ('novia', 'novio')),
  ADD CONSTRAINT weddings_couple_distinct CHECK (partner_a_user <> partner_b_user);
CREATE INDEX idx_weddings_partner_a_user ON weddings (partner_a_user);
CREATE INDEX idx_weddings_partner_b_user ON weddings (partner_b_user);

-- Los novios del casamiento de quien pregunta. out_partner: 'a' o 'b'. Sin filas = todavia no se eligieron.
CREATE FUNCTION wedding_couple(p_user UUID)
RETURNS TABLE (out_partner TEXT, out_user UUID, out_profile UUID, out_label TEXT)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT s.partner, s.user_id, p.id, s.label
    FROM weddings w
    CROSS JOIN LATERAL (VALUES ('a', w.partner_a_user, w.partner_a_label),
                               ('b', w.partner_b_user, w.partner_b_label)) AS s(partner, user_id, label)
    JOIN profiles p ON p.user_id = s.user_id
   WHERE w.id = user_wedding_id(p_user)
   ORDER BY s.partner
$$;

-- Todos los que tienen perfil, para elegir (a diferencia de list_guests, incluye a quien pregunta)
CREATE FUNCTION admin_list_people(p_actor UUID)
RETURNS TABLE (out_user UUID, out_name TEXT)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT u.id, p.name::TEXT
    FROM users u JOIN profiles p ON p.user_id = u.id
   WHERE is_admin(p_actor) AND u.wedding_id = user_wedding_id(p_actor) AND NOT u.is_bot
   ORDER BY LOWER(p.name), u.id
$$;

-- NULL en un usuario = sin elegir. out_status: ok | forbidden | invalid
CREATE FUNCTION admin_set_couple(p_actor UUID, p_a UUID, p_a_label TEXT, p_b UUID, p_b_label TEXT)
RETURNS TABLE (out_status TEXT)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_wedding UUID := user_wedding_id(p_actor);
BEGIN
  IF NOT is_admin(p_actor) THEN
    RETURN QUERY SELECT 'forbidden'::TEXT;
    RETURN;
  END IF;
  IF p_a = p_b OR EXISTS (
    SELECT 1 FROM unnest(ARRAY[p_a, p_b]) AS x(id)
     WHERE x.id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM users u JOIN profiles p ON p.user_id = u.id
        WHERE u.id = x.id AND u.wedding_id = v_wedding AND NOT u.is_bot)
  ) THEN
    RETURN QUERY SELECT 'invalid'::TEXT;
    RETURN;
  END IF;
  UPDATE weddings
     SET partner_a_user = p_a, partner_a_label = p_a_label, partner_b_user = p_b, partner_b_label = p_b_label
   WHERE id = v_wedding;
  PERFORM admin_log(p_actor, 'couple_update', 'wedding', v_wedding::TEXT);
  RETURN QUERY SELECT 'ok'::TEXT;
END;
$$;

-- ---- Permisos: solo el servidor (service role) ----
DO $$
DECLARE
  f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'wedding_couple(UUID)',
    'admin_list_people(UUID)',
    'admin_set_couple(UUID, UUID, TEXT, UUID, TEXT)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon, authenticated', f);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
    END IF;
  END LOOP;
END $$;
