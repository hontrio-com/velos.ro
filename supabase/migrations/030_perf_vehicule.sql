-- =========================================================
-- Migration 030: lista de vehicule fara descarcarea intregii statii (PERF-03, PERF-18)
--
-- Pagina Vehicule descarca toate vehiculele statiei (6.000+ la statiile mari, de
-- doua ori: lista + statisticile) — 86,5% din timpul bazei de date al aplicatiei.
-- Acum lista se pagineaza in baza, iar contoarele vin dintr-o singura interogare:
-- - indecsi pe (statie, data adaugarii) si (statie, expirarea ITP);
-- - statistici_vehicule(): totalul si categoriile ITP, cu data Romaniei;
-- - indecsii dublati (idx_vehicule_nr = cheia unica; idx_vehicule_statie = prefixul
--   indecsilor compusi) se sterg.
-- SECURITY INVOKER: RLS-ul se aplica (fiecare vede doar statiile lui).
-- Idempotenta.
-- =========================================================

SET LOCAL lock_timeout = '5s';

CREATE INDEX IF NOT EXISTS idx_vehicule_statie_creat ON public.vehicule (statie_id, created_at DESC, id);
CREATE INDEX IF NOT EXISTS idx_vehicule_statie_expirare ON public.vehicule (statie_id, expirare_itp);
DROP INDEX IF EXISTS public.idx_vehicule_nr;
DROP INDEX IF EXISTS public.idx_vehicule_statie;

CREATE OR REPLACE FUNCTION public.statistici_vehicule(p_statie_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH azi AS (SELECT (now() AT TIME ZONE 'Europe/Bucharest')::date AS d)
  SELECT jsonb_build_object(
    'total', count(*),
    'expirati', count(*) FILTER (WHERE v.expirare_itp < azi.d),
    'expira_curand', count(*) FILTER (WHERE v.expirare_itp >= azi.d AND v.expirare_itp <= azi.d + 30),
    'valabile', count(*) FILTER (WHERE v.expirare_itp > azi.d + 30),
    'fara_itp', count(*) FILTER (WHERE v.expirare_itp IS NULL)
  )
  FROM public.vehicule v, azi
  WHERE v.statie_id = p_statie_id;
$$;

REVOKE ALL ON FUNCTION public.statistici_vehicule(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.statistici_vehicule(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
