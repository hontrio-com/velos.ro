-- =========================================================
-- Migration 026: un vehicul sau un client cu istoric nu mai poate fi sters
-- (BUGCRM-02, BUGCRM-14)
--
-- programari.vehicul_id are ON DELETE CASCADE: stergerea unui vehicul stergea
-- tacut programarile lui, rezultatele ITP, pozele si venitul din rapoarte; iar
-- stergerea unui client (vehicule.client_id CASCADE) putea sterge programarile
-- facute de ALT client pe vehiculele lui. Cheile raman neschimbate (stergerea
-- unei statii intregi trebuie sa mearga in cascada); stergerea DIRECTA, de catre
-- utilizatori, e refuzata de RLS cand exista istoric. Verificarea e o functie
-- SECURITY DEFINER: o subinterogare simpla ar fi filtrata de RLS-ul angajatului
-- (fara permisiunea „programari” n-ar vedea istoricul si l-ar putea sterge).
-- Idempotenta.
-- =========================================================

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.vehicul_are_istoric(p_vehicul uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.programari p WHERE p.vehicul_id = p_vehicul);
$$;

CREATE OR REPLACE FUNCTION public.client_are_istoric(p_client uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.programari p WHERE p.client_id = p_client)
      OR EXISTS (
        SELECT 1
        FROM public.programari p
        JOIN public.vehicule v ON v.id = p.vehicul_id
        WHERE v.client_id = p_client
      );
$$;

REVOKE ALL ON FUNCTION public.vehicul_are_istoric(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.client_are_istoric(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vehicul_are_istoric(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.client_are_istoric(uuid) TO authenticated, service_role;

ALTER POLICY vehicule_delete ON public.vehicule
  USING (
    statie_id IN (SELECT public.statii_cu_permisiune('vehicule'))
    AND NOT public.vehicul_are_istoric(id)
  );

ALTER POLICY clienti_delete ON public.clienti
  USING (
    statie_id IN (SELECT public.statii_cu_permisiune('clienti'))
    AND NOT public.client_are_istoric(id)
  );

NOTIFY pgrst, 'reload schema';
