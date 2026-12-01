-- =========================================================
-- Migration 032: lista de clienti agregata in baza (PERF-05)
--
-- Pagina Clienti descarca toti clientii statiei (3.700+ la statiile mari) cu
-- vehiculele si programarile imbricate, ca sa le numere in JavaScript (~1,27 MB).
-- Acum baza intoarce direct randurile agregate (numar de vehicule si de programari,
-- ultima programare, totalul din programarile finalizate), iar KPI-urile vin
-- dintr-o singura interogare. SECURITY INVOKER: RLS-ul se aplica.
-- Idempotenta.
-- =========================================================

SET LOCAL lock_timeout = '5s';

-- idx_programari_statie e prefixul celorlalti indecsi pe (statie_id, ...).
DROP INDEX IF EXISTS public.idx_programari_statie;

CREATE OR REPLACE FUNCTION public.lista_clienti(p_statie_id uuid)
RETURNS TABLE (
  id uuid,
  statie_id uuid,
  nume text,
  prenume text,
  telefon text,
  email text,
  sms_optin boolean,
  created_at timestamptz,
  nr_vehicule integer,
  nr_programari integer,
  ultima_programare date,
  total_cheltuit numeric
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    c.id, c.statie_id, c.nume, c.prenume, c.telefon, c.email, c.sms_optin, c.created_at,
    coalesce(v.nr, 0)::integer,
    coalesce(p.nr, 0)::integer,
    p.ultima,
    coalesce(p.total, 0)
  FROM public.clienti c
  LEFT JOIN (
    SELECT ve.client_id, count(*) AS nr
    FROM public.vehicule ve
    WHERE ve.statie_id = p_statie_id
    GROUP BY ve.client_id
  ) v ON v.client_id = c.id
  LEFT JOIN (
    SELECT pr.client_id, count(*) AS nr, max(pr.data_programare) AS ultima,
           sum(pr.pret) FILTER (WHERE pr.status = 'finalizat') AS total
    FROM public.programari pr
    WHERE pr.statie_id = p_statie_id
    GROUP BY pr.client_id
  ) p ON p.client_id = c.id
  WHERE c.statie_id = p_statie_id
  ORDER BY c.created_at DESC, c.id;
$$;

CREATE OR REPLACE FUNCTION public.statistici_clienti(p_statie_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH luna AS (SELECT date_trunc('month', (now() AT TIME ZONE 'Europe/Bucharest'))::date AS inceput)
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM public.clienti c WHERE c.statie_id = p_statie_id),
    'cu_sms', (SELECT count(*) FROM public.clienti c WHERE c.statie_id = p_statie_id AND c.sms_optin),
    'activi_luna', (
      SELECT count(DISTINCT pr.client_id) FROM public.programari pr, luna
      WHERE pr.statie_id = p_statie_id AND pr.data_programare >= luna.inceput
    )
  );
$$;

REVOKE ALL ON FUNCTION public.lista_clienti(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.statistici_clienti(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lista_clienti(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.statistici_clienti(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
