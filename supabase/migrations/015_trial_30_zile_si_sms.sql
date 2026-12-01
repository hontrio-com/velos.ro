-- =========================================================
-- Migration 015: trial gratuit 30 de zile + reminderul "ziua programarii"
-- corectat + costul real al fiecarui SMS
--
-- 1. Conturile NOI primesc o perioada de proba de admin_settings.trial_zile
--    zile (implicit 30) in loc de 6 luni, tot FARA SMS-uri incluse
--    (trial_fara_sms = true, ca in migratia 012).
-- 2. admin_settings: trial_zile = 30 (durata pentru conturile noi); trial_luni
--    se sterge. profiles.trial_expires_at: DEFAULT now() + 30 de zile.
-- 3. Conturile create cu trialul de 6 luni (proprietari, trial_fara_sms, inca pe
--    planul trial): trialul se recalculeaza la 30 de zile de la creare. Cele mai
--    vechi de 30 de zile expira imediat si aleg un plan (pagina Abonament).
--    La 01.12.2026 nu exista niciun astfel de cont.
-- 4. genereaza_remindere_zilnice: reminderul "ziua programarii" se genereaza
--    doar pentru programarile de azi care incep peste cel putin 30 de minute
--    (ora Romaniei) si pleaca la rularea curenta. Inainte ora era interpretata
--    in UTC, iar cronul zilnic (08:00 UTC) il trimitea dupa programare (22 din
--    23 de SMS-uri). "Azi" = data din Romania pentru toate tipurile. Un reminder
--    in curs de trimitere (status 'in_trimitere', rezervat de cron / de trimiterea
--    manuala) blocheaza si el crearea unui duplicat.
-- 5. mesaje: segmente (cate SMS-uri a facturat operatorul), cost_smso
--    (transaction_cost raportat de SMSO, in unitatea SMSO) si smso_token
--    (responseToken, pentru verificarea livrarii).
-- 6. NOTIFY pgrst.
--
-- NU modifica: get_sms_quota, quota / creditul / planurile existente,
-- abonamentele Stripe. Conturile cu trial expirat sau abonament anulat sunt
-- blocate din aplicatie (src/lib/acces-cont.ts), nu din baza de date.
-- Idempotenta. Se ruleaza INTEGRAL, intr-o singura tranzactie.
-- Rollback: blocul comentat de la final.
-- =========================================================

SET LOCAL lock_timeout = '5s';

-- -- 0. Verificari -----------------------------------------------------------
DO $func$
DECLARE
  v_lipsa text;
  v_src   text;
BEGIN
  SELECT string_agg(c, ', ') INTO v_lipsa
  FROM unnest(ARRAY['role', 'plan', 'created_at', 'trial_expires_at', 'subscription_status', 'trial_fara_sms']) AS c
  WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = c
  );
  IF v_lipsa IS NOT NULL THEN
    RAISE EXCEPTION '[015] Lipsesc coloane in public.profiles: % (migratia 012 aplicata?)', v_lipsa;
  END IF;

  SELECT prosrc INTO v_src FROM pg_proc WHERE oid = 'public.set_trial_expires_at()'::regprocedure;
  IF v_src NOT LIKE '%trial_luni%' AND v_src NOT LIKE '%make_interval(days%' THEN
    RAISE EXCEPTION '[015] set_trial_expires_at live difera de versiunea din 012. Compara corpul inainte de a continua.';
  END IF;

  SELECT replace(prosrc, chr(13), '') INTO v_src FROM pg_proc WHERE oid = 'public.genereaza_remindere_zilnice(uuid)'::regprocedure;
  IF v_src NOT LIKE '%Ziua programarii (2h inainte)%' AND v_src NOT LIKE '%migratia 015%' THEN
    RAISE EXCEPTION '[015] genereaza_remindere_zilnice live difera de versiunea din 007. Compara corpul inainte de a continua.';
  END IF;

  IF to_regclass('public.mesaje') IS NULL THEN
    RAISE EXCEPTION '[015] Lipseste tabelul public.mesaje.';
  END IF;
END
$func$;

-- -- 1. Conturile noi: trial de trial_zile zile, fara SMS incluse --------------
CREATE OR REPLACE FUNCTION public.set_trial_expires_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE
  v_text text;
  v_zile integer := 30;
BEGIN
  -- INSERT ... ON CONFLICT DO UPDATE pe un profil care exista deja (ex. upsert-ul
  -- din createContAngajatAction): nu e un cont nou.
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = NEW.id) THEN
    RETURN NEW;
  END IF;

  -- Citire defensiva: orice problema cu setarea => 30 de zile. O eroare aici ar
  -- bloca TOATE inregistrarile (handle_new_user ar esua).
  BEGIN
    SELECT btrim(valoare) INTO v_text
    FROM public.admin_settings
    WHERE cheie = 'trial_zile';

    IF v_text ~ '^[0-9]{1,3}$' THEN
      v_zile := v_text::integer;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_zile := 30;
  END;

  IF v_zile < 1 OR v_zile > 365 THEN
    v_zile := 30;
  END IF;

  NEW.trial_expires_at := now() + make_interval(days => v_zile);
  NEW.trial_fara_sms := true;
  RETURN NEW;
END;
$func$;

REVOKE EXECUTE ON FUNCTION public.set_trial_expires_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_trial_expires_at() TO service_role;

-- -- 2. admin_settings + valoarea implicita a coloanei ---------------------------
-- La prima rulare trial_zile trece de la 15 (istoric, trialul vechi) la 30. O
-- rulare repetata nu suprascrie o valoare schimbata ulterior din panoul admin.
INSERT INTO public.admin_settings (cheie, valoare, descriere, updated_at)
VALUES (
  'trial_zile',
  '30',
  'Durata trialului pentru conturi noi (zile, între 1 și 365). Trialul nu include SMS-uri. Se aplică doar conturilor create după modificare.',
  now()
)
ON CONFLICT (cheie) DO UPDATE
SET valoare    = CASE WHEN public.admin_settings.valoare = '15' THEN '30' ELSE public.admin_settings.valoare END,
    descriere  = EXCLUDED.descriere,
    updated_at = now();

DELETE FROM public.admin_settings WHERE cheie = 'trial_luni';

UPDATE public.admin_settings
SET descriere = 'SMS-uri incluse în trialul vechi (conturi create înainte de 20.10.2026). Nu mai există conturi în acest trial.'
WHERE cheie = 'trial_sms_limita';

ALTER TABLE public.profiles
  ALTER COLUMN trial_expires_at SET DEFAULT (now() + INTERVAL '30 days');

COMMENT ON COLUMN public.profiles.trial_fara_sms IS
  'true = cont creat cu trialul nou (fara SMS incluse; 30 de zile din migratia 015). Cat timp plan = trial, contul trimite SMS doar din sms_credit.';

-- -- 3. Trialul de 6 luni -> 30 de zile de la crearea contului ------------------
DO $func$
DECLARE
  v_n integer;
BEGIN
  UPDATE public.profiles
  SET trial_expires_at = created_at + INTERVAL '30 days'
  WHERE role = 'owner'
    AND trial_fara_sms
    AND plan = 'trial'
    AND subscription_status = 'trial'
    AND trial_expires_at > created_at + INTERVAL '30 days';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RAISE NOTICE '[015] Conturi trecute de la trialul de 6 luni la 30 de zile: %', v_n;
END
$func$;

-- -- 4. Generatorul: reminderul "ziua programarii" -------------------------------
-- Corpul live (migratia 007) copiat EXACT; diferente: SET search_path, "today" in
-- ora Romaniei, 'in_trimitere' in verificarile de duplicat si blocul "ziua
-- programarii". Aceeasi semnatura si acelasi tip de retur => CREATE OR REPLACE
-- pastreaza drepturile existente.
CREATE OR REPLACE FUNCTION public.genereaza_remindere_zilnice(p_statie_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $func$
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
          AND r.status IN ('trimis', 'pending', 'in_trimitere')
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
          AND r.status IN ('trimis', 'pending', 'in_trimitere')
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
          AND r.status IN ('trimis', 'pending', 'in_trimitere')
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
          AND r.status IN ('trimis', 'pending', 'in_trimitere')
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
          AND r.status IN ('trimis', 'pending', 'in_trimitere')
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
          AND r.status IN ('trimis', 'pending', 'in_trimitere')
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
$func$;

-- -- 5. Costul real al fiecarui SMS --------------------------------------------
ALTER TABLE public.mesaje
  ADD COLUMN IF NOT EXISTS segmente   smallint,
  ADD COLUMN IF NOT EXISTS cost_smso  numeric(10,4),
  ADD COLUMN IF NOT EXISTS smso_token text;

COMMENT ON COLUMN public.mesaje.segmente IS
  'Cate SMS-uri (segmente de 160/153 caractere GSM-7) a avut mesajul trimis; asa factureaza operatorul.';
COMMENT ON COLUMN public.mesaje.cost_smso IS
  'transaction_cost intors de SMSO la trimitere, in unitatea SMSO (pentru reconcilierea facturii).';
COMMENT ON COLUMN public.mesaje.smso_token IS
  'responseToken SMSO: identificatorul mesajului (verificarea livrarii cu /api/v1/status).';

-- -- 6. PostgREST: reincarca schema (coloanele noi) --------------------------
NOTIFY pgrst, 'reload schema';

-- =========================================================
-- Verificare dupa aplicare:
--
--   SELECT cheie, valoare FROM public.admin_settings ORDER BY cheie;
--   -- asteptat: trial_zile = 30, fara trial_luni
--
--   SELECT count(*) FROM public.profiles
--   WHERE trial_fara_sms AND plan = 'trial' AND trial_expires_at > created_at + INTERVAL '31 days';
--   -- asteptat: 0
--
--   SELECT column_name FROM information_schema.columns
--   WHERE table_schema = 'public' AND table_name = 'mesaje'
--     AND column_name IN ('segmente', 'cost_smso', 'smso_token');
--   -- asteptat: 3 randuri
--
-- Dupa primul cont nou: trial_expires_at ~ created_at + 30 de zile, trial_fara_sms = true.
-- =========================================================
-- ROLLBACK (doar la nevoie):
--
-- -- R1. Conturile noi revin la 6 luni: re-creeaza randul trial_luni si corpul
-- --     set_trial_expires_at() din 012_trial_6_luni_fara_sms.sql (pasul 2):
-- INSERT INTO public.admin_settings (cheie, valoare, descriere)
-- VALUES ('trial_luni', '6', 'Durata trial-ului pentru conturi noi (luni, între 1 și 24).')
-- ON CONFLICT (cheie) DO NOTHING;
--
-- -- R2. Generatorul de dinainte (migratia 007), corpul live la 01.12.2026:
-- CREATE OR REPLACE FUNCTION public.genereaza_remindere_zilnice(p_statie_id uuid)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
-- AS $func$
-- DECLARE
--   today   DATE := CURRENT_DATE;
--   cnt_30z INT := 0;
--   cnt_15z INT := 0;
--   cnt_7z  INT := 0;
--   cnt_3z  INT := 0;
--   cnt_1z  INT := 0;
--   cnt_exp INT := 0;
--   cnt_azi INT := 0;
-- BEGIN
--   -- ITP 30 zile (expira in 25-30 zile)
--   WITH ins AS (
--     INSERT INTO remindere (statie_id, vehicul_id, client_id, tip, canal, data_trimitere, programat_la, status, mesaj)
--     SELECT v.statie_id, v.id, v.client_id,
--            '30_zile'::tip_reminder, 'sms'::canal_comunicare,
--            today, NOW(), 'pending', 'pending_template'
--     FROM vehicule v
--     JOIN clienti c ON c.id = v.client_id
--     LEFT JOIN setari_statie s ON s.statie_id = v.statie_id
--     WHERE (p_statie_id IS NULL OR v.statie_id = p_statie_id)
--       AND v.expirare_itp BETWEEN today + INTERVAL '25 days' AND today + INTERVAL '30 days'
--       AND c.sms_optin = true
--       AND COALESCE(s.reminder_30_zile, true) = true
--       AND NOT EXISTS (
--         SELECT 1 FROM remindere r
--         WHERE r.vehicul_id = v.id AND r.tip = '30_zile'
--           AND r.created_at > NOW() - INTERVAL '25 days'
--           AND r.status IN ('trimis', 'pending')
--       )
--     RETURNING id
--   )
--   SELECT COUNT(*) INTO cnt_30z FROM ins;
-- 
--   -- ITP 15 zile (expira in 12-15 zile)
--   WITH ins AS (
--     INSERT INTO remindere (statie_id, vehicul_id, client_id, tip, canal, data_trimitere, programat_la, status, mesaj)
--     SELECT v.statie_id, v.id, v.client_id,
--            '15_zile'::tip_reminder, 'sms'::canal_comunicare,
--            today, NOW(), 'pending', 'pending_template'
--     FROM vehicule v
--     JOIN clienti c ON c.id = v.client_id
--     LEFT JOIN setari_statie s ON s.statie_id = v.statie_id
--     WHERE (p_statie_id IS NULL OR v.statie_id = p_statie_id)
--       AND v.expirare_itp BETWEEN today + INTERVAL '12 days' AND today + INTERVAL '15 days'
--       AND c.sms_optin = true
--       AND COALESCE(s.reminder_15_zile, true) = true
--       AND NOT EXISTS (
--         SELECT 1 FROM remindere r
--         WHERE r.vehicul_id = v.id AND r.tip = '15_zile'
--           AND r.created_at > NOW() - INTERVAL '10 days'
--           AND r.status IN ('trimis', 'pending')
--       )
--     RETURNING id
--   )
--   SELECT COUNT(*) INTO cnt_15z FROM ins;
-- 
--   -- ITP 7 zile (expira in 5-7 zile)
--   WITH ins AS (
--     INSERT INTO remindere (statie_id, vehicul_id, client_id, tip, canal, data_trimitere, programat_la, status, mesaj)
--     SELECT v.statie_id, v.id, v.client_id,
--            '7_zile'::tip_reminder, 'sms'::canal_comunicare,
--            today, NOW(), 'pending', 'pending_template'
--     FROM vehicule v
--     JOIN clienti c ON c.id = v.client_id
--     LEFT JOIN setari_statie s ON s.statie_id = v.statie_id
--     WHERE (p_statie_id IS NULL OR v.statie_id = p_statie_id)
--       AND v.expirare_itp BETWEEN today + INTERVAL '5 days' AND today + INTERVAL '7 days'
--       AND c.sms_optin = true
--       AND COALESCE(s.reminder_7_zile, true) = true
--       AND NOT EXISTS (
--         SELECT 1 FROM remindere r
--         WHERE r.vehicul_id = v.id AND r.tip = '7_zile'
--           AND r.created_at > NOW() - INTERVAL '5 days'
--           AND r.status IN ('trimis', 'pending')
--       )
--     RETURNING id
--   )
--   SELECT COUNT(*) INTO cnt_7z FROM ins;
-- 
--   -- ITP 3 zile (expira in 2-3 zile) — tip nou
--   WITH ins AS (
--     INSERT INTO remindere (statie_id, vehicul_id, client_id, tip, canal, data_trimitere, programat_la, status, mesaj)
--     SELECT v.statie_id, v.id, v.client_id,
--            '3_zile'::tip_reminder, 'sms'::canal_comunicare,
--            today, NOW(), 'pending', 'pending_template'
--     FROM vehicule v
--     JOIN clienti c ON c.id = v.client_id
--     LEFT JOIN setari_statie s ON s.statie_id = v.statie_id
--     WHERE (p_statie_id IS NULL OR v.statie_id = p_statie_id)
--       AND v.expirare_itp BETWEEN today + INTERVAL '2 days' AND today + INTERVAL '3 days'
--       AND c.sms_optin = true
--       AND COALESCE(s.reminder_3_zile, false) = true
--       AND NOT EXISTS (
--         SELECT 1 FROM remindere r
--         WHERE r.vehicul_id = v.id AND r.tip = '3_zile'
--           AND r.created_at > NOW() - INTERVAL '3 days'
--           AND r.status IN ('trimis', 'pending')
--       )
--     RETURNING id
--   )
--   SELECT COUNT(*) INTO cnt_3z FROM ins;
-- 
--   -- ITP 1 zi (expira azi sau maine)
--   WITH ins AS (
--     INSERT INTO remindere (statie_id, vehicul_id, client_id, tip, canal, data_trimitere, programat_la, status, mesaj)
--     SELECT v.statie_id, v.id, v.client_id,
--            '1_zi'::tip_reminder, 'sms'::canal_comunicare,
--            today, NOW(), 'pending', 'pending_template'
--     FROM vehicule v
--     JOIN clienti c ON c.id = v.client_id
--     LEFT JOIN setari_statie s ON s.statie_id = v.statie_id
--     WHERE (p_statie_id IS NULL OR v.statie_id = p_statie_id)
--       AND v.expirare_itp BETWEEN today AND today + INTERVAL '1 day'
--       AND c.sms_optin = true
--       AND COALESCE(s.reminder_1_zi, true) = true
--       AND NOT EXISTS (
--         SELECT 1 FROM remindere r
--         WHERE r.vehicul_id = v.id AND r.tip = '1_zi'
--           AND r.created_at > NOW() - INTERVAL '2 days'
--           AND r.status IN ('trimis', 'pending')
--       )
--     RETURNING id
--   )
--   SELECT COUNT(*) INTO cnt_1z FROM ins;
-- 
--   -- ITP expirat (in ultimele 7 zile)
--   WITH ins AS (
--     INSERT INTO remindere (statie_id, vehicul_id, client_id, tip, canal, data_trimitere, programat_la, status, mesaj)
--     SELECT v.statie_id, v.id, v.client_id,
--            'expirat'::tip_reminder, 'sms'::canal_comunicare,
--            today, NOW(), 'pending', 'pending_template'
--     FROM vehicule v
--     JOIN clienti c ON c.id = v.client_id
--     LEFT JOIN setari_statie s ON s.statie_id = v.statie_id
--     WHERE (p_statie_id IS NULL OR v.statie_id = p_statie_id)
--       AND v.expirare_itp BETWEEN today - INTERVAL '7 days' AND today - INTERVAL '1 day'
--       AND c.sms_optin = true
--       AND COALESCE(s.reminder_expirat, true) = true
--       AND NOT EXISTS (
--         SELECT 1 FROM remindere r
--         WHERE r.vehicul_id = v.id AND r.tip = 'expirat'
--           AND r.created_at > NOW() - INTERVAL '7 days'
--           AND r.status IN ('trimis', 'pending')
--       )
--     RETURNING id
--   )
--   SELECT COUNT(*) INTO cnt_exp FROM ins;
-- 
--   -- Ziua programarii (2h inainte) — identic cu migratia 005, plus comutatorul
--   WITH ins AS (
--     INSERT INTO remindere (statie_id, vehicul_id, client_id, programare_id, tip, canal, data_trimitere, programat_la, status, mesaj)
--     SELECT
--       p.statie_id, p.vehicul_id, p.client_id, p.id,
--       'ziua_programarii'::tip_reminder, 'sms'::canal_comunicare,
--       today,
--       (p.data_programare || ' ' || p.ora_start)::timestamptz - INTERVAL '2 hours',
--       'pending', 'pending_template'
--     FROM programari p
--     JOIN clienti c ON c.id = p.client_id
--     LEFT JOIN setari_statie s ON s.statie_id = p.statie_id
--     WHERE
--       (p_statie_id IS NULL OR p.statie_id = p_statie_id)
--       AND p.data_programare = today
--       AND p.status IN ('programat', 'in_lucru')
--       AND c.sms_optin = true
--       AND COALESCE(s.reminder_ziua_programarii, true) = true
--       AND NOT EXISTS (
--         SELECT 1 FROM remindere r
--         WHERE r.programare_id = p.id AND r.tip = 'ziua_programarii'
--       )
--     RETURNING id
--   )
--   SELECT COUNT(*) INTO cnt_azi FROM ins;
-- 
--   -- Cheile pastreaza denumirile din migratia 005 (sunt citite de aplicatie),
--   -- cu itp_3z adaugat.
--   RETURN jsonb_build_object(
--     'itp_30z', cnt_30z,
--     'itp_15z', cnt_15z,
--     'itp_7z', cnt_7z,
--     'itp_3z', cnt_3z,
--     'itp_1z', cnt_1z,
--     'itp_expirat', cnt_exp,
--     'ziua_programarii', cnt_azi,
--     'total', cnt_30z + cnt_15z + cnt_7z + cnt_3z + cnt_1z + cnt_exp + cnt_azi
--   );
-- END;
-- $func$;
--
-- Coloanele noi din mesaje pot ramane: codul vechi nu le foloseste.
-- Pasul 3 (trialurile recalculate) nu are rollback automat.
-- =========================================================
