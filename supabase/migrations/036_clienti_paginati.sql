-- =========================================================
-- Migration 036: lista de clienti paginata, cautata si sortata in baza (PERF-05)
--
-- Pagina Clienti primea toti clientii statiei (3.700+ la statiile mari, ~1,1 MB in
-- payload-ul RSC), iar cautarea, sortarea si paginarea se faceau in browser. Acum
-- baza intoarce doar pagina ceruta (25 de randuri), cu totalul pentru paginare.
-- Cautare: nume, prenume, „nume prenume”, email, cifrele telefonului (min. 3) si
-- numarul de inmatriculare al vehiculelor clientului (min. 2 caractere).
-- Sortare doar pe coloanele din lista; ordinea e stabila (created_at, id).
-- SECURITY INVOKER: RLS-ul se aplica. Aditiva: lista_clienti ramane neschimbata.
-- Idempotenta.
-- =========================================================

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.lista_clienti_pagina(
  p_statie_id uuid,
  p_cautare text DEFAULT NULL,
  p_sortare text DEFAULT 'created_at',
  p_crescator boolean DEFAULT false,
  p_limita integer DEFAULT 25,
  p_deplasare integer DEFAULT 0
)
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
  total_cheltuit numeric,
  total bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH q AS (
    SELECT
      t.text,
      -- caracterele speciale ale lui LIKE (\ % _) sunt cautate ca text
      replace(replace(replace(t.text, '\', '\\'), '%', '\%'), '_', '\_') AS model,
      regexp_replace(coalesce(t.text, ''), '[^0-9]', '', 'g') AS cifre,
      -- doar un text care arata ca un telefon se compara cu telefonul (altfel „B 123 ABC”
      -- ar potrivi toate telefoanele care contin 123)
      coalesce(t.text ~ '^[0-9 +()./-]+$', false) AS e_telefon,
      upper(regexp_replace(coalesce(t.text, ''), '[^A-Za-z0-9]', '', 'g')) AS nr
    FROM (SELECT nullif(btrim(left(coalesce(p_cautare, ''), 100)), '') AS text) t
  ),
  filtrati AS (
    SELECT c.id, c.statie_id, c.nume, c.prenume, c.telefon, c.email, c.sms_optin, c.created_at
    FROM public.clienti c, q
    WHERE c.statie_id = p_statie_id
      AND (
        q.text IS NULL
        OR c.nume ILIKE '%' || q.model || '%'
        OR c.prenume ILIKE '%' || q.model || '%'
        OR (c.nume || ' ' || coalesce(c.prenume, '')) ILIKE '%' || q.model || '%'
        OR (coalesce(c.prenume, '') || ' ' || c.nume) ILIKE '%' || q.model || '%'
        OR c.email ILIKE '%' || q.model || '%'
        OR (q.e_telefon AND length(q.cifre) >= 3 AND regexp_replace(c.telefon, '[^0-9]', '', 'g') LIKE '%' || q.cifre || '%')
        OR (
          length(q.nr) >= 2
          AND EXISTS (
            SELECT 1 FROM public.vehicule ve
            WHERE ve.client_id = c.id AND ve.statie_id = p_statie_id
              AND ve.nr_inmatriculare LIKE '%' || q.nr || '%'
          )
        )
      )
  ),
  agregat AS (
    SELECT
      f.*,
      coalesce(v.nr, 0)::integer AS nr_vehicule,
      coalesce(p.nr, 0)::integer AS nr_programari,
      p.ultima AS ultima_programare,
      coalesce(p.total, 0) AS total_cheltuit
    FROM filtrati f
    LEFT JOIN (
      SELECT ve.client_id, count(*) AS nr
      FROM public.vehicule ve
      WHERE ve.statie_id = p_statie_id
      GROUP BY ve.client_id
    ) v ON v.client_id = f.id
    LEFT JOIN (
      SELECT pr.client_id, count(*) AS nr, max(pr.data_programare) AS ultima,
             sum(pr.pret) FILTER (WHERE pr.status = 'finalizat') AS total
      FROM public.programari pr
      WHERE pr.statie_id = p_statie_id
      GROUP BY pr.client_id
    ) p ON p.client_id = f.id
  )
  SELECT
    a.id, a.statie_id, a.nume, a.prenume, a.telefon, a.email, a.sms_optin, a.created_at,
    a.nr_vehicule, a.nr_programari, a.ultima_programare, a.total_cheltuit,
    count(*) OVER () AS total
  FROM agregat a
  ORDER BY
    CASE WHEN p_crescator AND p_sortare = 'nume' THEN lower(a.nume || ' ' || coalesce(a.prenume, '')) END ASC,
    CASE WHEN NOT p_crescator AND p_sortare = 'nume' THEN lower(a.nume || ' ' || coalesce(a.prenume, '')) END DESC,
    CASE WHEN p_crescator AND p_sortare = 'telefon' THEN a.telefon END ASC,
    CASE WHEN NOT p_crescator AND p_sortare = 'telefon' THEN a.telefon END DESC,
    CASE WHEN p_crescator AND p_sortare = 'nr_vehicule' THEN a.nr_vehicule END ASC,
    CASE WHEN NOT p_crescator AND p_sortare = 'nr_vehicule' THEN a.nr_vehicule END DESC,
    CASE WHEN p_crescator AND p_sortare = 'nr_programari' THEN a.nr_programari END ASC,
    CASE WHEN NOT p_crescator AND p_sortare = 'nr_programari' THEN a.nr_programari END DESC,
    CASE WHEN p_crescator AND p_sortare = 'total_cheltuit' THEN a.total_cheltuit END ASC,
    CASE WHEN NOT p_crescator AND p_sortare = 'total_cheltuit' THEN a.total_cheltuit END DESC,
    CASE WHEN p_crescator AND p_sortare = 'sms_optin' THEN a.sms_optin END ASC,
    CASE WHEN NOT p_crescator AND p_sortare = 'sms_optin' THEN a.sms_optin END DESC,
    CASE WHEN p_crescator AND p_sortare = 'created_at' THEN a.created_at END ASC,
    a.created_at DESC,
    a.id
  LIMIT greatest(1, least(coalesce(p_limita, 25), 200))
  OFFSET greatest(0, coalesce(p_deplasare, 0));
$$;

REVOKE ALL ON FUNCTION public.lista_clienti_pagina(uuid, text, text, boolean, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lista_clienti_pagina(uuid, text, text, boolean, integer, integer) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
