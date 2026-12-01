-- =========================================================
-- Migration 031: corecturile din revizia lotului 1B / 1C-1
--
-- 1. smart_page.activa implicit TRUE: un rand nou (primul logo / prima salvare
--    din editor) facea pagina publica 404, cu tot cu linkurile din remindere.
-- 2. Programarile finalizate sau cu rezultat ITP nu se mai pot sterge (stergerea
--    lua cu ea rezultatul, pozele si venitul); raman anularea si redeschiderea.
-- 3. creeaza_programare_online():
--    - plafonul pe statie (40 / ora) se numara din rezervarile REALE, sub lacatul
--      statiei — cererile invalide nu mai pot opri programarile unei statii;
--    - lacatul comun pe zi cu CRM-ul (blocheaza_ziua_programari) si ocuparea
--      numarata prin suprapunere de interval, ca in CRM;
--    - un client existent (gasit dupa telefon) ramane neschimbat, inclusiv acordul
--      pentru SMS (un formular anonim nu poate reabona pe cineva); numele tastat,
--      daca difera, si bifa SMS ajung in observatii, pentru statie;
--    - vehiculul cautat direct pe cheia unica (numarul e normalizat, migratia 028);
--    - FOR NO KEY UPDATE (suficient pentru serializare).
-- Idempotenta.
-- =========================================================

SET LOCAL lock_timeout = '5s';

-- ── 1. Pagina noua: activa ───────────────────────────────────
ALTER TABLE public.smart_page ALTER COLUMN activa SET DEFAULT true;

-- ── 2. Programarile cu rezultat nu se sterg ──────────────────
CREATE OR REPLACE FUNCTION public.programare_are_rezultat(p_programare uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.rezultate_itp r WHERE r.programare_id = p_programare);
$$;

REVOKE ALL ON FUNCTION public.programare_are_rezultat(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.programare_are_rezultat(uuid) TO authenticated, service_role;

ALTER POLICY programari_delete ON public.programari
  USING (
    statie_id IN (SELECT public.statii_cu_permisiune('programari'))
    AND status <> 'finalizat'
    AND NOT public.programare_are_rezultat(id)
  );

-- Plafonul pe ora numara programarile online recente ale statiei.
CREATE INDEX IF NOT EXISTS idx_programari_online_recente ON public.programari (statie_id, created_at) WHERE sursa = 'online';

-- ── 3. Rezervarea online ─────────────────────────────────────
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
  v_nume_existent text;
  v_prenume_existent text;
  v_optin_existent boolean;
  v_observatii text := nullif(btrim(coalesce(p_observatii, '')), '');
  v_vehicul uuid;
  v_vehicul_existent boolean := true;
  v_programare uuid;
BEGIN
  -- Statia, blocata pana la sfarsitul tranzactiei: rezervarile ei online se fac pe rand.
  SELECT s.nr_linii INTO v_nr_linii
  FROM public.statii s
  WHERE s.id = p_statie_id AND s.activa AND s.booking_activ
  FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('eroare', 'indisponibil');
  END IF;
  IF EXISTS (SELECT 1 FROM public.smart_page sp WHERE sp.statie_id = p_statie_id AND sp.activa = false) THEN
    RETURN jsonb_build_object('eroare', 'indisponibil');
  END IF;

  IF p_data < v_azi OR p_data > v_azi + 60 OR (p_data = v_azi AND p_ora <= v_acum) OR p_ora_sfarsit <= p_ora THEN
    RETURN jsonb_build_object('eroare', 'data_invalida');
  END IF;

  -- Plafon: cel mult 40 de programari online pe ora la o statie, numarate din
  -- rezervarile facute (nu din incercari) — sub lacatul statiei, deci exact.
  IF (
    SELECT count(*) FROM public.programari p
    WHERE p.statie_id = p_statie_id AND p.sursa = 'online' AND p.created_at > now() - interval '1 hour'
  ) >= 40 THEN
    RETURN jsonb_build_object('eroare', 'limita');
  END IF;

  -- Acelasi lacat pe zi ca programarile din CRM (migratia 029).
  PERFORM public.blocheaza_ziua_programari(p_statie_id, p_data);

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
    AND p.status <> 'anulat'
    AND p.ora_start < p_ora_sfarsit AND p.ora_sfarsit > p_ora;
  IF v_ocupate >= greatest(coalesce(v_nr_linii, 1), 1) THEN
    RETURN jsonb_build_object('eroare', 'slot_ocupat');
  END IF;

  -- Clientul dupa telefon (cel mai vechi, daca sunt duplicate).
  SELECT c.id, c.nume, c.prenume, c.sms_optin
  INTO v_client, v_nume_existent, v_prenume_existent, v_optin_existent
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
  ELSE
    -- Datele clientului existent (inclusiv acordul pentru SMS) raman neschimbate: un
    -- formular anonim nu poate rescrie fisa sau reabona pe cineva. Statia vede in
    -- observatii cine s-a programat si ce a bifat.
    IF lower(btrim(coalesce(v_nume_existent, ''))) <> lower(btrim(coalesce(p_nume, '')))
       OR lower(btrim(coalesce(v_prenume_existent, ''))) <> lower(btrim(coalesce(p_prenume, ''))) THEN
      v_observatii := concat_ws(E'\n', 'Programat online de: ' || btrim(coalesce(p_prenume, '') || ' ' || coalesce(p_nume, '')), v_observatii);
    END IF;
    IF p_sms_optin AND v_optin_existent IS DISTINCT FROM true THEN
      v_observatii := concat_ws(E'\n', v_observatii, 'A bifat acordul pentru SMS-uri în formularul online (fișa clientului nu a fost modificată).');
    END IF;
  END IF;

  -- Vehiculul dupa numar (normalizat, cheia unica a statiei): daca exista deja, chiar
  -- si la alt client, programarea il refoloseste; proprietarul din CRM ramane.
  SELECT v.id INTO v_vehicul
  FROM public.vehicule v
  WHERE v.statie_id = p_statie_id AND v.nr_inmatriculare = p_nr_inmatriculare;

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
    'ITP', v_observatii, 'programat', 'online'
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
