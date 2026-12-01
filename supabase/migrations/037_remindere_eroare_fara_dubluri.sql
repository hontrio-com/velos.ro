-- =========================================================
-- Migration 037: un reminder ITP esuat nu se mai recreeaza zilnic (BUGBILL-15)
--
-- Verificarea de duplicat a generatorului ignora statusul eroare: un reminder ITP
-- esuat (telefon invalid, cota depasita, refuz SMSO) era recreat in fiecare zi cat
-- timp vehiculul era in fereastra (565 de randuri de eroare dublate in 238 de grupuri
-- la 01.12.2026). Acum un reminder cu eroare blocheaza regenerarea in fereastra lui,
-- ca unul trimis. Erorile temporare SMSO (409, 429, 5xx, retea) nu mai devin eroare:
-- cronul le lasa pending si le reincearca (expira dupa 7 zile, ca pana acum), iar
-- operatorul poate retrimite manual un reminder cu eroare din pagina Remindere.
-- Restul functiei e identic cu definitia live (pg_get_functiondef, 01.12.2026);
-- CREATE OR REPLACE pastreaza drepturile (EXECUTE doar service_role, migratia 018).
-- Idempotenta.
-- =========================================================

SET LOCAL lock_timeout = '5s';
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
          AND (r.status IN ('trimis', 'pending', 'in_trimitere', 'eroare') OR (r.status = 'anulat' AND r.anulat_manual))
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
          AND (r.status IN ('trimis', 'pending', 'in_trimitere', 'eroare') OR (r.status = 'anulat' AND r.anulat_manual))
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
          AND (r.status IN ('trimis', 'pending', 'in_trimitere', 'eroare') OR (r.status = 'anulat' AND r.anulat_manual))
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
          AND (r.status IN ('trimis', 'pending', 'in_trimitere', 'eroare') OR (r.status = 'anulat' AND r.anulat_manual))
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
      AND v.expirare_itp = today + 1
      AND c.sms_optin = true
      AND COALESCE(s.reminder_1_zi, true) = true
      AND NOT EXISTS (
        SELECT 1 FROM remindere r
        WHERE r.vehicul_id = v.id AND r.tip = '1_zi'
          AND r.created_at > NOW() - INTERVAL '2 days'
          AND (r.status IN ('trimis', 'pending', 'in_trimitere', 'eroare') OR (r.status = 'anulat' AND r.anulat_manual))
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
          AND (r.status IN ('trimis', 'pending', 'in_trimitere', 'eroare') OR (r.status = 'anulat' AND r.anulat_manual))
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
      AND p.data_programare = today + 1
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

NOTIFY pgrst, 'reload schema';
