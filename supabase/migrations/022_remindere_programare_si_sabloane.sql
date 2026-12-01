-- =========================================================
-- Migration 022: remindere corecte (Faza 1 din auditul din 01.12.2026)
--
-- 1. Reminderul pentru programare pleaca CU O ZI INAINTE (la rularea zilnica),
--    pentru programarile de a doua zi. Inainte: doar pentru programarile de azi
--    care incepeau dupa ora cronului + 30 min => ~jumatate nu-l primeau (BUGBILL-04).
-- 2. Reminderul „1 zi” = exact ajunul expirarii (pleca si in ziua expirarii cu
--    textul „expira MAINE”, A2-080).
-- 3. Sabloanele globale (folosite de statiile fara sabloane proprii) = cele scurte
--    din cod: un singur SMS, fara „MAINE”, cu data explicita.
--
-- Idempotenta. Se ruleaza integral, intr-o singura tranzactie.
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
      AND v.expirare_itp = today + 1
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

REVOKE EXECUTE ON FUNCTION public.genereaza_remindere_zilnice(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.genereaza_remindere_zilnice(uuid) TO service_role;

UPDATE public.sms_templates SET mesaj = 'Buna ziua, {{nume}}! ITP-ul vehiculului {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare online: {{link_programare}} sau tel. {{telefon_statie}}', updated_at = now()
  WHERE statie_id IS NULL AND tip = '30_zile' AND mesaj IS DISTINCT FROM 'Buna ziua, {{nume}}! ITP-ul vehiculului {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare online: {{link_programare}} sau tel. {{telefon_statie}}';
INSERT INTO public.sms_templates (statie_id, tip, mesaj)
  SELECT NULL, '30_zile', 'Buna ziua, {{nume}}! ITP-ul vehiculului {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare online: {{link_programare}} sau tel. {{telefon_statie}}'
  WHERE NOT EXISTS (SELECT 1 FROM public.sms_templates WHERE statie_id IS NULL AND tip = '30_zile');
UPDATE public.sms_templates SET mesaj = 'Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare: {{link_programare}} sau {{telefon_statie}}', updated_at = now()
  WHERE statie_id IS NULL AND tip = '15_zile' AND mesaj IS DISTINCT FROM 'Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare: {{link_programare}} sau {{telefon_statie}}';
INSERT INTO public.sms_templates (statie_id, tip, mesaj)
  SELECT NULL, '15_zile', 'Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare: {{link_programare}} sau {{telefon_statie}}'
  WHERE NOT EXISTS (SELECT 1 FROM public.sms_templates WHERE statie_id IS NULL AND tip = '15_zile');
UPDATE public.sms_templates SET mesaj = 'Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare: {{link_programare}} sau {{telefon_statie}}', updated_at = now()
  WHERE statie_id IS NULL AND tip = '7_zile' AND mesaj IS DISTINCT FROM 'Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare: {{link_programare}} sau {{telefon_statie}}';
INSERT INTO public.sms_templates (statie_id, tip, mesaj)
  SELECT NULL, '7_zile', 'Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare: {{link_programare}} sau {{telefon_statie}}'
  WHERE NOT EXISTS (SELECT 1 FROM public.sms_templates WHERE statie_id IS NULL AND tip = '7_zile');
UPDATE public.sms_templates SET mesaj = 'Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare: {{link_programare}} sau {{telefon_statie}}', updated_at = now()
  WHERE statie_id IS NULL AND tip = '3_zile' AND mesaj IS DISTINCT FROM 'Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare: {{link_programare}} sau {{telefon_statie}}';
INSERT INTO public.sms_templates (statie_id, tip, mesaj)
  SELECT NULL, '3_zile', 'Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare: {{link_programare}} sau {{telefon_statie}}'
  WHERE NOT EXISTS (SELECT 1 FROM public.sms_templates WHERE statie_id IS NULL AND tip = '3_zile');
UPDATE public.sms_templates SET mesaj = 'Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare urgenta: {{link_programare}} sau {{telefon_statie}}', updated_at = now()
  WHERE statie_id IS NULL AND tip = '1_zi' AND mesaj IS DISTINCT FROM 'Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare urgenta: {{link_programare}} sau {{telefon_statie}}';
INSERT INTO public.sms_templates (statie_id, tip, mesaj)
  SELECT NULL, '1_zi', 'Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare urgenta: {{link_programare}} sau {{telefon_statie}}'
  WHERE NOT EXISTS (SELECT 1 FROM public.sms_templates WHERE statie_id IS NULL AND tip = '1_zi');
UPDATE public.sms_templates SET mesaj = 'Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} a expirat pe {{data_expirare}}. Programare: {{link_programare}} sau {{telefon_statie}}', updated_at = now()
  WHERE statie_id IS NULL AND tip = 'expirat' AND mesaj IS DISTINCT FROM 'Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} a expirat pe {{data_expirare}}. Programare: {{link_programare}} sau {{telefon_statie}}';
INSERT INTO public.sms_templates (statie_id, tip, mesaj)
  SELECT NULL, 'expirat', 'Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} a expirat pe {{data_expirare}}. Programare: {{link_programare}} sau {{telefon_statie}}'
  WHERE NOT EXISTS (SELECT 1 FROM public.sms_templates WHERE statie_id IS NULL AND tip = 'expirat');
UPDATE public.sms_templates SET mesaj = 'Programare confirmata la {{statie}}: {{nr_inmatriculare}}, {{data}}, ora {{ora}}. Pentru modificari: {{telefon_statie}}', updated_at = now()
  WHERE statie_id IS NULL AND tip = 'confirmare_programare' AND mesaj IS DISTINCT FROM 'Programare confirmata la {{statie}}: {{nr_inmatriculare}}, {{data}}, ora {{ora}}. Pentru modificari: {{telefon_statie}}';
INSERT INTO public.sms_templates (statie_id, tip, mesaj)
  SELECT NULL, 'confirmare_programare', 'Programare confirmata la {{statie}}: {{nr_inmatriculare}}, {{data}}, ora {{ora}}. Pentru modificari: {{telefon_statie}}'
  WHERE NOT EXISTS (SELECT 1 FROM public.sms_templates WHERE statie_id IS NULL AND tip = 'confirmare_programare');
UPDATE public.sms_templates SET mesaj = 'Reminder: aveti programare ITP {{data}}, ora {{ora}}, la {{statie}} pentru {{nr_inmatriculare}}. Tel: {{telefon_statie}}', updated_at = now()
  WHERE statie_id IS NULL AND tip = 'ziua_programarii' AND mesaj IS DISTINCT FROM 'Reminder: aveti programare ITP {{data}}, ora {{ora}}, la {{statie}} pentru {{nr_inmatriculare}}. Tel: {{telefon_statie}}';
INSERT INTO public.sms_templates (statie_id, tip, mesaj)
  SELECT NULL, 'ziua_programarii', 'Reminder: aveti programare ITP {{data}}, ora {{ora}}, la {{statie}} pentru {{nr_inmatriculare}}. Tel: {{telefon_statie}}'
  WHERE NOT EXISTS (SELECT 1 FROM public.sms_templates WHERE statie_id IS NULL AND tip = 'ziua_programarii');

NOTIFY pgrst, 'reload schema';
