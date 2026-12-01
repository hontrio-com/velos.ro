-- =========================================================
-- Migration 018: securitate (Faza 0 din auditul din 01.12.2026)
--
-- 1. sms_templates: sabloanele GLOBALE (statie_id NULL) nu mai pot fi scrise
--    de utilizatori. Pana acum orice cont putea UPDATE / INSERT / DELETE pe ele,
--    iar cronul le trimite clientilor a 19 din 21 de statii (SEC-01).
-- 2. genereaza_remindere_zilnice: executabila doar de service_role (era si de
--    anon: SEC-03 / A2-076); un singur generator odata (lacat), iar un reminder
--    anulat de operator nu mai e regenerat (A2-077).
-- 3. Storage: documente-vehicule doar pentru statia proprie (proprietar sau
--    angajat activ), smart-page-media scris doar in folderul propriu / al
--    statiei proprii (SEC-04 / SEC-05 / A2-073).
-- 4. remindere_de_trimis(): selectia echitabila a cronului (cate un reminder pe
--    statie, pe rand, doar din ultimele 7 zile) — un singur cont nu mai poate
--    bloca coada platformei (SEC-14).
-- 5. stare_acces(): starea contului curent intr-un singur apel, pentru
--    middleware (blocarea conturilor expirate / suspendate si a paginilor admin
--    la FIECARE cerere, nu doar in layout — SEC-02 / SEC-08 / BUGBILL-02).
-- 6. user_owns_statie: search_path fix (SECURITY DEFINER).
--
-- Idempotenta. Se ruleaza integral, intr-o singura tranzactie.
-- =========================================================

SET LOCAL lock_timeout = '5s';

-- ── 1. sms_templates ─────────────────────────────────────────────────────────
DROP POLICY IF EXISTS templates_update ON public.sms_templates;
DROP POLICY IF EXISTS templates_delete ON public.sms_templates;
DROP POLICY IF EXISTS templates_write ON public.sms_templates;

CREATE POLICY templates_update ON public.sms_templates
  FOR UPDATE TO authenticated
  USING (statie_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.statii s WHERE s.id = sms_templates.statie_id AND s.owner_id = (SELECT auth.uid())))
  WITH CHECK (statie_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.statii s WHERE s.id = sms_templates.statie_id AND s.owner_id = (SELECT auth.uid())));

CREATE POLICY templates_delete ON public.sms_templates
  FOR DELETE TO authenticated
  USING (statie_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.statii s WHERE s.id = sms_templates.statie_id AND s.owner_id = (SELECT auth.uid())));

CREATE POLICY templates_write ON public.sms_templates
  FOR INSERT TO authenticated
  WITH CHECK (statie_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.statii s WHERE s.id = sms_templates.statie_id AND s.owner_id = (SELECT auth.uid())));

-- Anonimii nu au ce cauta pe sabloane (nu exista nicio politica pentru ei).
REVOKE ALL ON public.sms_templates FROM anon;

-- ── 2. Generatorul de remindere ──────────────────────────────────────────────
-- Anularea facuta de operator (butonul „Anulează”) blocheaza regenerarea in
-- fereastra reminderului; anularile automate ale cronului (statie oprita, trial
-- expirat, reminder neactual) NU — dupa plata, reminderele revin.
ALTER TABLE public.remindere
  ADD COLUMN IF NOT EXISTS anulat_manual boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.remindere.anulat_manual IS
  'true = anulat de operator din aplicatie; generatorul nu il mai recreeaza in fereastra lui.';

CREATE OR REPLACE FUNCTION public.genereaza_remindere_zilnice(p_statie_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  -- Data de azi in Romania (baza ruleaza in UTC): ferestrele ITP si ziua
  -- programarii se socotesc pe calendarul statiei.
  today   DATE := (NOW() AT TIME ZONE 'Europe/Bucharest')::date;
  cnt_30z INT := 0;
  cnt_15z INT := 0;
  cnt_7z  INT := 0;
  cnt_3z  INT := 0;
  cnt_1z  INT := 0;
  cnt_exp INT := 0;
  cnt_azi INT := 0;
BEGIN
  -- Un singur generator odata (cronul + butonul din aplicatie): fara remindere dublate.
  PERFORM pg_advisory_xact_lock(hashtext('genereaza_remindere_zilnice'));

  -- ITP 30 zile (expira in 25-30 zile)
  WITH ins AS (
    INSERT INTO remindere (statie_id, vehicul_id, client_id, tip, canal, data_trimitere, programat_la, status, mesaj)
    SELECT v.statie_id, v.id, v.client_id,
           '30_zile'::tip_reminder, 'sms'::canal_comunicare,
           today, NOW(), 'pending', 'pending_template'
    FROM vehicule v
    JOIN clienti c ON c.id = v.client_id
    LEFT JOIN setari_statie s ON s.statie_id = v.statie_id
    WHERE (p_statie_id IS NULL OR v.statie_id = p_statie_id)
      AND v.expirare_itp BETWEEN today + INTERVAL '25 days' AND today + INTERVAL '30 days'
      AND c.sms_optin = true
      AND COALESCE(s.reminder_30_zile, true) = true
      AND NOT EXISTS (
        SELECT 1 FROM remindere r
        WHERE r.vehicul_id = v.id AND r.tip = '30_zile'
          AND r.created_at > NOW() - INTERVAL '25 days'
          AND (r.status IN ('trimis', 'pending', 'in_trimitere') OR (r.status = 'anulat' AND r.anulat_manual))
      )
    RETURNING id
  )
  SELECT COUNT(*) INTO cnt_30z FROM ins;

  -- ITP 15 zile (expira in 12-15 zile)
  WITH ins AS (
    INSERT INTO remindere (statie_id, vehicul_id, client_id, tip, canal, data_trimitere, programat_la, status, mesaj)
    SELECT v.statie_id, v.id, v.client_id,
           '15_zile'::tip_reminder, 'sms'::canal_comunicare,
           today, NOW(), 'pending', 'pending_template'
    FROM vehicule v
    JOIN clienti c ON c.id = v.client_id
    LEFT JOIN setari_statie s ON s.statie_id = v.statie_id
    WHERE (p_statie_id IS NULL OR v.statie_id = p_statie_id)
      AND v.expirare_itp BETWEEN today + INTERVAL '12 days' AND today + INTERVAL '15 days'
      AND c.sms_optin = true
      AND COALESCE(s.reminder_15_zile, true) = true
      AND NOT EXISTS (
        SELECT 1 FROM remindere r
        WHERE r.vehicul_id = v.id AND r.tip = '15_zile'
          AND r.created_at > NOW() - INTERVAL '10 days'
          AND (r.status IN ('trimis', 'pending', 'in_trimitere') OR (r.status = 'anulat' AND r.anulat_manual))
      )
    RETURNING id
  )
  SELECT COUNT(*) INTO cnt_15z FROM ins;

  -- ITP 7 zile (expira in 5-7 zile)
  WITH ins AS (
    INSERT INTO remindere (statie_id, vehicul_id, client_id, tip, canal, data_trimitere, programat_la, status, mesaj)
    SELECT v.statie_id, v.id, v.client_id,
           '7_zile'::tip_reminder, 'sms'::canal_comunicare,
           today, NOW(), 'pending', 'pending_template'
    FROM vehicule v
    JOIN clienti c ON c.id = v.client_id
    LEFT JOIN setari_statie s ON s.statie_id = v.statie_id
    WHERE (p_statie_id IS NULL OR v.statie_id = p_statie_id)
      AND v.expirare_itp BETWEEN today + INTERVAL '5 days' AND today + INTERVAL '7 days'
      AND c.sms_optin = true
      AND COALESCE(s.reminder_7_zile, true) = true
      AND NOT EXISTS (
        SELECT 1 FROM remindere r
        WHERE r.vehicul_id = v.id AND r.tip = '7_zile'
          AND r.created_at > NOW() - INTERVAL '5 days'
          AND (r.status IN ('trimis', 'pending', 'in_trimitere') OR (r.status = 'anulat' AND r.anulat_manual))
      )
    RETURNING id
  )
  SELECT COUNT(*) INTO cnt_7z FROM ins;

  -- ITP 3 zile (expira in 2-3 zile) — tip nou
  WITH ins AS (
    INSERT INTO remindere (statie_id, vehicul_id, client_id, tip, canal, data_trimitere, programat_la, status, mesaj)
    SELECT v.statie_id, v.id, v.client_id,
           '3_zile'::tip_reminder, 'sms'::canal_comunicare,
           today, NOW(), 'pending', 'pending_template'
    FROM vehicule v
    JOIN clienti c ON c.id = v.client_id
    LEFT JOIN setari_statie s ON s.statie_id = v.statie_id
    WHERE (p_statie_id IS NULL OR v.statie_id = p_statie_id)
      AND v.expirare_itp BETWEEN today + INTERVAL '2 days' AND today + INTERVAL '3 days'
      AND c.sms_optin = true
      AND COALESCE(s.reminder_3_zile, false) = true
      AND NOT EXISTS (
        SELECT 1 FROM remindere r
        WHERE r.vehicul_id = v.id AND r.tip = '3_zile'
          AND r.created_at > NOW() - INTERVAL '3 days'
          AND (r.status IN ('trimis', 'pending', 'in_trimitere') OR (r.status = 'anulat' AND r.anulat_manual))
      )
    RETURNING id
  )
  SELECT COUNT(*) INTO cnt_3z FROM ins;

  -- ITP 1 zi (expira azi sau maine)
  WITH ins AS (
    INSERT INTO remindere (statie_id, vehicul_id, client_id, tip, canal, data_trimitere, programat_la, status, mesaj)
    SELECT v.statie_id, v.id, v.client_id,
           '1_zi'::tip_reminder, 'sms'::canal_comunicare,
           today, NOW(), 'pending', 'pending_template'
    FROM vehicule v
    JOIN clienti c ON c.id = v.client_id
    LEFT JOIN setari_statie s ON s.statie_id = v.statie_id
    WHERE (p_statie_id IS NULL OR v.statie_id = p_statie_id)
      AND v.expirare_itp BETWEEN today AND today + INTERVAL '1 day'
      AND c.sms_optin = true
      AND COALESCE(s.reminder_1_zi, true) = true
      AND NOT EXISTS (
        SELECT 1 FROM remindere r
        WHERE r.vehicul_id = v.id AND r.tip = '1_zi'
          AND r.created_at > NOW() - INTERVAL '2 days'
          AND (r.status IN ('trimis', 'pending', 'in_trimitere') OR (r.status = 'anulat' AND r.anulat_manual))
      )
    RETURNING id
  )
  SELECT COUNT(*) INTO cnt_1z FROM ins;

  -- ITP expirat (in ultimele 7 zile)
  WITH ins AS (
    INSERT INTO remindere (statie_id, vehicul_id, client_id, tip, canal, data_trimitere, programat_la, status, mesaj)
    SELECT v.statie_id, v.id, v.client_id,
           'expirat'::tip_reminder, 'sms'::canal_comunicare,
           today, NOW(), 'pending', 'pending_template'
    FROM vehicule v
    JOIN clienti c ON c.id = v.client_id
    LEFT JOIN setari_statie s ON s.statie_id = v.statie_id
    WHERE (p_statie_id IS NULL OR v.statie_id = p_statie_id)
      AND v.expirare_itp BETWEEN today - INTERVAL '7 days' AND today - INTERVAL '1 day'
      AND c.sms_optin = true
      AND COALESCE(s.reminder_expirat, true) = true
      AND NOT EXISTS (
        SELECT 1 FROM remindere r
        WHERE r.vehicul_id = v.id AND r.tip = 'expirat'
          AND r.created_at > NOW() - INTERVAL '7 days'
          AND (r.status IN ('trimis', 'pending', 'in_trimitere') OR (r.status = 'anulat' AND r.anulat_manual))
      )
    RETURNING id
  )
  SELECT COUNT(*) INTO cnt_exp FROM ins;

  -- Ziua programarii (migratia 015): doar programarile de azi care incep peste
  -- cel putin 30 de minute (ora Romaniei), trimise la rularea curenta a cronului.
  -- Inainte ora era citita in UTC (cu 2-3 ore gresit), programat_la cadea dupa
  -- rularea zilnica de la 08:00 UTC, iar SMS-ul pleca dupa programare.
  WITH ins AS (
    INSERT INTO remindere (statie_id, vehicul_id, client_id, programare_id, tip, canal, data_trimitere, programat_la, status, mesaj)
    SELECT
      p.statie_id, p.vehicul_id, p.client_id, p.id,
      'ziua_programarii'::tip_reminder, 'sms'::canal_comunicare,
      today,
      NOW(),
      'pending', 'pending_template'
    FROM programari p
    JOIN clienti c ON c.id = p.client_id
    LEFT JOIN setari_statie s ON s.statie_id = p.statie_id
    WHERE
      (p_statie_id IS NULL OR p.statie_id = p_statie_id)
      AND p.data_programare = today
      AND ((p.data_programare + p.ora_start) AT TIME ZONE 'Europe/Bucharest') > NOW() + INTERVAL '30 minutes'
      AND p.status IN ('programat', 'in_lucru')
      AND c.sms_optin = true
      AND COALESCE(s.reminder_ziua_programarii, true) = true
      AND NOT EXISTS (
        SELECT 1 FROM remindere r
        WHERE r.programare_id = p.id AND r.tip = 'ziua_programarii'
      )
    RETURNING id
  )
  SELECT COUNT(*) INTO cnt_azi FROM ins;

  -- Cheile pastreaza denumirile din migratia 005 (sunt citite de aplicatie),
  -- cu itp_3z adaugat.
  RETURN jsonb_build_object(
    'itp_30z', cnt_30z,
    'itp_15z', cnt_15z,
    'itp_7z', cnt_7z,
    'itp_3z', cnt_3z,
    'itp_1z', cnt_1z,
    'itp_expirat', cnt_exp,
    'ziua_programarii', cnt_azi,
    'total', cnt_30z + cnt_15z + cnt_7z + cnt_3z + cnt_1z + cnt_exp + cnt_azi
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.genereaza_remindere_zilnice(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.genereaza_remindere_zilnice(uuid) TO service_role;

-- ── 3. Storage ───────────────────────────────────────────────────────────────
-- Statia dintr-un segment al caii („<statie>/<vehicul>/fisier"); NULL daca nu e un uuid.
CREATE OR REPLACE FUNCTION public.statie_din_cale(p_cale text, p_pozitie integer)
RETURNS uuid
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $func$
  SELECT CASE
    WHEN split_part(p_cale, '/', p_pozitie) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN split_part(p_cale, '/', p_pozitie)::uuid
  END
$func$;

-- documente-vehicule (privat): doar statia proprie. Stergerea trece prin server
-- (dupa verificarea randului din documente_vehicule), deci fara DELETE direct.
DROP POLICY IF EXISTS statie_owner_select ON storage.objects;
DROP POLICY IF EXISTS statie_owner_upload ON storage.objects;
DROP POLICY IF EXISTS statie_owner_delete ON storage.objects;
DROP POLICY IF EXISTS documente_vehicule_select ON storage.objects;
DROP POLICY IF EXISTS documente_vehicule_insert ON storage.objects;

CREATE POLICY documente_vehicule_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'documente-vehicule' AND public.user_owns_statie(public.statie_din_cale(name, 1)));

CREATE POLICY documente_vehicule_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documente-vehicule' AND public.user_owns_statie(public.statie_din_cale(name, 1)));

-- smart-page-media (public la citire): scris doar de PROPRIETARUL statiei, in
-- „<proprietar>/<statie>/..." (editorul Smart Page e doar al proprietarului).
CREATE OR REPLACE FUNCTION public.user_proprietar_statie(p_statie_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $func$
  SELECT EXISTS (SELECT 1 FROM statii WHERE id = p_statie_id AND owner_id = auth.uid())
$func$;
REVOKE ALL ON FUNCTION public.user_proprietar_statie(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.user_proprietar_statie(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS smart_page_media_auth_insert ON storage.objects;
DROP POLICY IF EXISTS smart_page_media_auth_update ON storage.objects;
DROP POLICY IF EXISTS smart_page_media_auth_delete ON storage.objects;

CREATE POLICY smart_page_media_auth_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'smart-page-media'
    AND split_part(name, '/', 1) = (SELECT auth.uid())::text
    AND public.user_proprietar_statie(public.statie_din_cale(name, 2)));

CREATE POLICY smart_page_media_auth_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'smart-page-media' AND public.user_proprietar_statie(public.statie_din_cale(name, 2)))
  WITH CHECK (bucket_id = 'smart-page-media'
    AND split_part(name, '/', 1) = (SELECT auth.uid())::text
    AND public.user_proprietar_statie(public.statie_din_cale(name, 2)));

CREATE POLICY smart_page_media_auth_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'smart-page-media' AND public.user_proprietar_statie(public.statie_din_cale(name, 2)));

-- ── 4. Selectia echitabila pentru cron ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.remindere_de_trimis(p_limita_statie integer, p_limita_totala integer)
RETURNS TABLE (id uuid)
LANGUAGE sql
STABLE
SET search_path = public
AS $func$
  SELECT x.id
  FROM (
    SELECT r.id, r.programat_la,
           row_number() OVER (PARTITION BY r.statie_id ORDER BY r.programat_la, r.id) AS rn
    FROM remindere r
    WHERE r.status = 'pending'
      AND r.programat_la <= now()
      AND r.programat_la > now() - interval '7 days'
  ) x
  WHERE x.rn <= p_limita_statie
  -- Pe rand intre statii: primul reminder al fiecarei statii, apoi al doilea...
  ORDER BY x.rn, x.programat_la, x.id
  LIMIT p_limita_totala
$func$;

REVOKE ALL ON FUNCTION public.remindere_de_trimis(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remindere_de_trimis(integer, integer) TO service_role;

-- ── 5. Starea contului curent (middleware) ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.stare_acces()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE
  v_uid uuid := auth.uid();
  v_rol text;
  v_plan text;
  v_status text;
  v_trial timestamptz;
  v_suspendat boolean;
  v_onboarding boolean;
  v_admin boolean;
  v_permisiuni jsonb;
  v_owner uuid;
  v_o_plan text;
  v_o_status text;
  v_o_trial timestamptz;
  v_o_suspendat boolean;
BEGIN
  IF v_uid IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT coalesce(p.role, 'owner'), p.plan, p.subscription_status, p.trial_expires_at,
         p.suspended_at IS NOT NULL, coalesce(p.onboarding_completed, false), coalesce(p.is_admin, false)
    INTO v_rol, v_plan, v_status, v_trial, v_suspendat, v_onboarding, v_admin
  FROM profiles p
  WHERE p.id = v_uid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('exista', false);
  END IF;

  IF v_rol = 'angajat' THEN
    SELECT a.permisiuni::jsonb, s.owner_id
      INTO v_permisiuni, v_owner
    FROM angajati a
    JOIN statii s ON s.id = a.statie_id
    WHERE a.profile_id = v_uid AND a.activ = true
    ORDER BY a.created_at
    LIMIT 1;

    IF v_owner IS NOT NULL THEN
      SELECT o.plan, o.subscription_status, o.trial_expires_at, o.suspended_at IS NOT NULL
        INTO v_o_plan, v_o_status, v_o_trial, v_o_suspendat
      FROM profiles o
      WHERE o.id = v_owner;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'exista', true,
    'rol', v_rol,
    'is_admin', v_admin,
    'suspendat', v_suspendat,
    'onboarding', v_onboarding,
    'plan', v_plan,
    'status', v_status,
    'trial_expira', v_trial,
    'angajat_activ', v_owner IS NOT NULL,
    'permisiuni', coalesce(v_permisiuni, '{}'::jsonb),
    'owner_plan', v_o_plan,
    'owner_status', v_o_status,
    'owner_trial_expira', v_o_trial,
    'owner_suspendat', coalesce(v_o_suspendat, false)
  );
END;
$func$;

REVOKE ALL ON FUNCTION public.stare_acces() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stare_acces() TO authenticated, service_role;

-- ── 6. search_path fix ───────────────────────────────────────────────────────
ALTER FUNCTION public.user_owns_statie(uuid) SET search_path = public;

NOTIFY pgrst, 'reload schema';

-- Verificare:
--   SELECT policyname, cmd, qual, with_check FROM pg_policies WHERE tablename = 'sms_templates';
--   SELECT has_function_privilege('anon', 'public.genereaza_remindere_zilnice(uuid)', 'EXECUTE');  -- false
--   SELECT policyname FROM pg_policies WHERE schemaname = 'storage';
