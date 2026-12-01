-- =========================================================
-- Migration 029: programarile din CRM verificate pe server (BUGCRM-18, BUGCRM-17)
--
-- Pana acum programarea din CRM se salva fara nicio verificare: in afara
-- programului, intr-o zi inchisa, peste numarul de linii sau a doua oara pentru
-- acelasi vehicul in aceeasi zi; iar doua salvari simultane (receptia + un client
-- online) puteau ocupa aceeasi linie. Acum:
-- - avertismente_programare(): verificarile (suprapunere de interval, nu doar
--   aceeasi ora de inceput);
-- - programeaza_crm() / reprogrameaza_crm(): verificare + scriere sub un lacat pe
--   (statie, zi), comun cu programarea online; cu avertismente, nu se salveaza
--   decat cu p_forteaza (personalul confirma „Salveaza oricum”).
-- SECURITY INVOKER: RLS-ul (permisiunea „programari” a angajatului) se aplica.
-- Idempotenta.
-- =========================================================

SET LOCAL lock_timeout = '5s';

-- Lacatul comun pe ziua unei statii (CRM + online): rezervarile aceleiasi zile se
-- verifica si se scriu pe rand.
CREATE OR REPLACE FUNCTION public.blocheaza_ziua_programari(p_statie_id uuid, p_data date)
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
  SELECT pg_advisory_xact_lock(hashtext('programari:' || p_statie_id::text || ':' || p_data::text));
$$;

CREATE OR REPLACE FUNCTION public.avertismente_programare(
  p_statie_id uuid,
  p_vehicul_id uuid,
  p_data date,
  p_ora time,
  p_ora_sfarsit time,
  p_exclude uuid DEFAULT NULL
)
RETURNS text[]
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_program jsonb;
  v_nr_linii integer;
  v_interval jsonb;
  v_ocupate integer;
  v_rez text[] := '{}';
BEGIN
  SELECT s.program_lucru, s.nr_linii INTO v_program, v_nr_linii FROM public.statii s WHERE s.id = p_statie_id;

  v_interval := v_program -> ((ARRAY['duminica','luni','marti','miercuri','joi','vineri','sambata'])[extract(dow FROM p_data)::int + 1]);
  IF v_interval IS NULL OR jsonb_typeof(v_interval) <> 'object'
     OR p_ora < (v_interval ->> 'start')::time OR p_ora_sfarsit > (v_interval ->> 'end')::time THEN
    v_rez := v_rez || 'in_afara_programului'::text;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.sloturi_blocate b
    WHERE b.statie_id = p_statie_id AND b.data = p_data
      AND b.ora_start < p_ora_sfarsit AND b.ora_sfarsit > p_ora
  ) THEN
    v_rez := v_rez || 'zi_inchisa'::text;
  END IF;

  SELECT count(*) INTO v_ocupate
  FROM public.programari p
  WHERE p.statie_id = p_statie_id AND p.data_programare = p_data
    AND p.status <> 'anulat'
    AND p.ora_start < p_ora_sfarsit AND p.ora_sfarsit > p_ora
    AND p.id IS DISTINCT FROM p_exclude;
  IF v_ocupate >= greatest(coalesce(v_nr_linii, 1), 1) THEN
    v_rez := v_rez || 'slot_plin'::text;
  END IF;

  IF p_vehicul_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.programari p
    WHERE p.vehicul_id = p_vehicul_id AND p.data_programare = p_data
      AND p.status IN ('programat', 'in_lucru')
      AND p.id IS DISTINCT FROM p_exclude
  ) THEN
    v_rez := v_rez || 'vehicul_deja_programat'::text;
  END IF;

  RETURN v_rez;
END;
$$;

-- Reminderele „ziua programarii” ale unei programari mutate sau anulate: cele
-- netrimise se sterg (altfel ar pleca cu data veche / pentru o programare anulata);
-- la reprogramare, cele trimise se detaseaza (raman in istoric, iar generatorul poate
-- crea reminderul pentru noua data). SECURITY DEFINER: si un angajat fara permisiunea
-- „remindere” trebuie sa le poata curata; se verifica permisiunea „programari”.
CREATE OR REPLACE FUNCTION public.reseteaza_remindere_programare(p_programare_id uuid, p_detaseaza_trimise boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.programari p
    WHERE p.id = p_programare_id
      AND p.statie_id IN (SELECT public.statii_cu_permisiune('programari'))
  ) THEN
    RETURN;
  END IF;
  DELETE FROM public.remindere
  WHERE programare_id = p_programare_id AND tip = 'ziua_programarii'
    AND status IN ('pending', 'eroare', 'anulat');
  IF p_detaseaza_trimise THEN
    UPDATE public.remindere SET programare_id = NULL
    WHERE programare_id = p_programare_id AND tip = 'ziua_programarii' AND status = 'trimis';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.programeaza_crm(
  p_statie_id uuid,
  p_client_id uuid,
  p_vehicul_id uuid,
  p_data date,
  p_ora time,
  p_ora_sfarsit time,
  p_tip_serviciu text,
  p_pret numeric,
  p_observatii text,
  p_angajat_id uuid,
  p_forteaza boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_avertismente text[];
  v_id uuid;
BEGIN
  IF p_ora_sfarsit <= p_ora THEN
    RETURN jsonb_build_object('eroare', 'ora_invalida');
  END IF;
  PERFORM public.blocheaza_ziua_programari(p_statie_id, p_data);

  v_avertismente := public.avertismente_programare(p_statie_id, p_vehicul_id, p_data, p_ora, p_ora_sfarsit, NULL);
  IF cardinality(v_avertismente) > 0 AND NOT coalesce(p_forteaza, false) THEN
    RETURN jsonb_build_object('avertismente', to_jsonb(v_avertismente));
  END IF;

  INSERT INTO public.programari (
    statie_id, client_id, vehicul_id, data_programare, ora_start, ora_sfarsit,
    tip_serviciu, pret, observatii, angajat_id, status, sursa
  )
  VALUES (
    p_statie_id, p_client_id, p_vehicul_id, p_data, p_ora, p_ora_sfarsit,
    coalesce(nullif(p_tip_serviciu, ''), 'ITP'), p_pret, p_observatii, p_angajat_id, 'programat', 'crm'
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('programare_id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.reprogrameaza_crm(
  p_programare_id uuid,
  p_data date,
  p_ora time,
  p_ora_sfarsit time,
  p_forteaza boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_statie uuid;
  v_vehicul uuid;
  v_status text;
  v_avertismente text[];
BEGIN
  SELECT p.statie_id, p.vehicul_id, p.status::text INTO v_statie, v_vehicul, v_status
  FROM public.programari p WHERE p.id = p_programare_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('eroare', 'negasita');
  END IF;
  IF v_status NOT IN ('programat', 'in_lucru') THEN
    RETURN jsonb_build_object('eroare', 'status_final');
  END IF;
  IF p_ora_sfarsit <= p_ora THEN
    RETURN jsonb_build_object('eroare', 'ora_invalida');
  END IF;
  PERFORM public.blocheaza_ziua_programari(v_statie, p_data);

  v_avertismente := public.avertismente_programare(v_statie, v_vehicul, p_data, p_ora, p_ora_sfarsit, p_programare_id);
  IF cardinality(v_avertismente) > 0 AND NOT coalesce(p_forteaza, false) THEN
    RETURN jsonb_build_object('avertismente', to_jsonb(v_avertismente));
  END IF;

  UPDATE public.programari
  SET data_programare = p_data, ora_start = p_ora, ora_sfarsit = p_ora_sfarsit,
      status = 'programat', sms_reminder_trimis = false
  WHERE id = p_programare_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('eroare', 'negasita');
  END IF;
  PERFORM public.reseteaza_remindere_programare(p_programare_id, true);

  RETURN jsonb_build_object('programare_id', p_programare_id);
END;
$$;

REVOKE ALL ON FUNCTION public.reseteaza_remindere_programare(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reseteaza_remindere_programare(uuid, boolean) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.blocheaza_ziua_programari(uuid, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.avertismente_programare(uuid, uuid, date, time, time, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.programeaza_crm(uuid, uuid, uuid, date, time, time, text, numeric, text, uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reprogrameaza_crm(uuid, date, time, time, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.blocheaza_ziua_programari(uuid, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.avertismente_programare(uuid, uuid, date, time, time, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.programeaza_crm(uuid, uuid, uuid, date, time, time, text, numeric, text, uuid, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reprogrameaza_crm(uuid, date, time, time, boolean) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
