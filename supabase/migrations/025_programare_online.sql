-- =========================================================
-- Migration 025: programarea online respecta setarile statiei, e atomica si
-- cere consimtamant explicit pentru SMS (BUGCRM-10, SEC-06, REG1-48,
-- REG2-03, REG2-05, REG2-41, UX-03)
--
-- 1. statii.booking_activ: pana acum ignorat — programarea online mergea la
--    TOATE statiile active. Ca nimeni sa nu piarda programari, pornit peste tot
--    (comportamentul de azi) si implicit pentru statiile noi; de acum se poate
--    opri din Setari → Statie → Program.
-- 2. programari.sursa: 'crm' (introdusa de statie) sau 'online'.
-- 3. clienti.sms_optin_la / sms_optin_sursa: cand si de unde a venit acordul.
-- 4. creeaza_programare_online(): rezervarea intr-o singura tranzactie, cu
--    statia blocata (doi vizitatori nu mai pot lua acelasi ultim loc), fara
--    clienti orfani si cu vehiculul existent refolosit (numarul de inmatriculare
--    e unic in statie). Doar service_role: serverul valideaza, limiteaza si apoi
--    o apeleaza.
-- Idempotenta.
-- =========================================================

SET LOCAL lock_timeout = '5s';

-- ── 1. Programarea online: pornita (comportamentul de pana acum) ──
ALTER TABLE public.statii ALTER COLUMN booking_activ SET DEFAULT true;
UPDATE public.statii SET booking_activ = true WHERE booking_activ IS DISTINCT FROM true;

-- ── 2. Sursa programarii ─────────────────────────────────────
ALTER TABLE public.programari ADD COLUMN IF NOT EXISTS sursa text NOT NULL DEFAULT 'crm';
DO $func$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programari_sursa_valida') THEN
    ALTER TABLE public.programari ADD CONSTRAINT programari_sursa_valida CHECK (sursa IN ('crm', 'online'));
  END IF;
END
$func$;
COMMENT ON COLUMN public.programari.sursa IS 'crm = introdusa de statie; online = rezervata de client din pagina publica.';

-- ── 3. Consimtamantul pentru SMS ─────────────────────────────
ALTER TABLE public.clienti ADD COLUMN IF NOT EXISTS sms_optin_la timestamptz;
ALTER TABLE public.clienti ADD COLUMN IF NOT EXISTS sms_optin_sursa text;
COMMENT ON COLUMN public.clienti.sms_optin_la IS 'Cand a fost dat acordul pentru SMS-uri (null = necunoscut, ex. date vechi sau importate).';
COMMENT ON COLUMN public.clienti.sms_optin_sursa IS 'De unde vine acordul: programare_online, crm, import.';

-- ── 4. Rezervarea online, atomica ────────────────────────────
CREATE OR REPLACE FUNCTION public.creeaza_programare_online(
  p_statie_id uuid,
  p_data date,
  p_ora time,
  p_ora_sfarsit time,
  p_nume text,
  p_prenume text,
  p_telefon text,
  p_email text,
  p_nr_inmatriculare text,
  p_marca text,
  p_observatii text,
  p_sms_optin boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_nr_linii integer;
  v_azi date := (now() AT TIME ZONE 'Europe/Bucharest')::date;
  v_acum time := (now() AT TIME ZONE 'Europe/Bucharest')::time;
  v_ocupate integer;
  v_client uuid;
  v_client_nou boolean := false;
  v_vehicul uuid;
  v_vehicul_existent boolean := true;
  v_programare uuid;
BEGIN
  -- Statia, blocata pana la sfarsitul tranzactiei: rezervarile ei se fac pe rand.
  SELECT s.nr_linii INTO v_nr_linii
  FROM public.statii s
  WHERE s.id = p_statie_id AND s.activa AND s.booking_activ
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('eroare', 'indisponibil');
  END IF;
  IF EXISTS (SELECT 1 FROM public.smart_page sp WHERE sp.statie_id = p_statie_id AND sp.activa = false) THEN
    RETURN jsonb_build_object('eroare', 'indisponibil');
  END IF;

  IF p_data < v_azi OR p_data > v_azi + 60 OR (p_data = v_azi AND p_ora <= v_acum) OR p_ora_sfarsit <= p_ora THEN
    RETURN jsonb_build_object('eroare', 'data_invalida');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.sloturi_blocate b
    WHERE b.statie_id = p_statie_id AND b.data = p_data
      AND b.ora_start < p_ora_sfarsit AND b.ora_sfarsit > p_ora
  ) THEN
    RETURN jsonb_build_object('eroare', 'slot_ocupat');
  END IF;

  SELECT count(*) INTO v_ocupate
  FROM public.programari p
  WHERE p.statie_id = p_statie_id AND p.data_programare = p_data
    AND p.ora_start = p_ora AND p.status <> 'anulat';
  IF v_ocupate >= greatest(coalesce(v_nr_linii, 1), 1) THEN
    RETURN jsonb_build_object('eroare', 'slot_ocupat');
  END IF;

  -- Clientul dupa telefon (cel mai vechi, daca sunt duplicate). Datele unui client
  -- existent NU se schimba dintr-un formular anonim; doar acordul pentru SMS, daca
  -- l-a bifat acum.
  SELECT c.id INTO v_client
  FROM public.clienti c
  WHERE c.statie_id = p_statie_id AND c.telefon = p_telefon
  ORDER BY c.created_at
  LIMIT 1;

  IF v_client IS NULL THEN
    INSERT INTO public.clienti (statie_id, nume, prenume, telefon, email, sms_optin, sms_optin_la, sms_optin_sursa)
    VALUES (
      p_statie_id, p_nume, p_prenume, p_telefon, p_email, p_sms_optin,
      CASE WHEN p_sms_optin THEN now() END,
      CASE WHEN p_sms_optin THEN 'programare_online' END
    )
    RETURNING id INTO v_client;
    v_client_nou := true;
  ELSIF p_sms_optin THEN
    UPDATE public.clienti
    SET sms_optin = true, sms_optin_la = now(), sms_optin_sursa = 'programare_online'
    WHERE id = v_client AND sms_optin IS DISTINCT FROM true;
  END IF;

  -- Vehiculul dupa numar, in toata statia (numarul e unic in statie): daca exista
  -- deja, chiar si la alt client, programarea il refoloseste; proprietarul din CRM
  -- ramane neschimbat.
  SELECT v.id INTO v_vehicul
  FROM public.vehicule v
  WHERE v.statie_id = p_statie_id
    AND upper(regexp_replace(v.nr_inmatriculare, '[^A-Za-z0-9]', '', 'g')) = p_nr_inmatriculare
  ORDER BY v.created_at
  LIMIT 1;

  IF v_vehicul IS NULL THEN
    INSERT INTO public.vehicule (statie_id, client_id, nr_inmatriculare, marca)
    VALUES (p_statie_id, v_client, p_nr_inmatriculare, p_marca)
    RETURNING id INTO v_vehicul;
    v_vehicul_existent := false;
  END IF;

  INSERT INTO public.programari (
    statie_id, client_id, vehicul_id, data_programare, ora_start, ora_sfarsit,
    tip_serviciu, observatii, status, sursa
  )
  VALUES (
    p_statie_id, v_client, v_vehicul, p_data, p_ora, p_ora_sfarsit,
    'ITP', p_observatii, 'programat', 'online'
  )
  RETURNING id INTO v_programare;

  RETURN jsonb_build_object(
    'programare_id', v_programare,
    'client_nou', v_client_nou,
    'vehicul_existent', v_vehicul_existent
  );
END;
$$;

REVOKE ALL ON FUNCTION public.creeaza_programare_online(uuid, date, time, time, text, text, text, text, text, text, text, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.creeaza_programare_online(uuid, date, time, time, text, text, text, text, text, text, text, boolean)
  TO service_role;

NOTIFY pgrst, 'reload schema';
