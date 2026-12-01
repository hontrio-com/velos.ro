-- =========================================================
-- Migration 020: RLS pe multimi + permisiunile angajatilor (SEC-09, PERF-02)
--
-- 1. Politicile CRM nu mai apeleaza user_owns_statie(statie_id) pentru FIECARE
--    rand (~17 µs/rand, ~105 ms la 6.000 de vehicule): verifica
--    `statie_id IN (SELECT statii_accesibile())`, o multime calculata o data pe
--    interogare.
-- 2. Permisiunile angajatilor se aplica si in baza, nu doar in interfata:
--    - citire / adaugare / modificare: proprietarul si angajatii activi ai statiei;
--    - STERGERE: proprietarul, sau angajatul cu permisiunea sectiunii
--      (clienti / vehicule / programari / remindere);
--    - setarile statiei si conturile angajatilor: doar proprietarul.
--
-- Idempotenta. Se ruleaza integral, intr-o singura tranzactie.
-- =========================================================

SET LOCAL lock_timeout = '5s';

-- ── Multimile de statii ale contului curent ─────────────────────────────────
-- SECURITY DEFINER: citesc statii / angajati fara RLS (altfel politica de pe
-- angajati s-ar apela recursiv pe ea insasi).
CREATE OR REPLACE FUNCTION public.statii_accesibile()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $func$
  SELECT s.id FROM statii s WHERE s.owner_id = (SELECT auth.uid())
  UNION
  SELECT a.statie_id FROM angajati a WHERE a.profile_id = (SELECT auth.uid()) AND a.activ = true
$func$;

CREATE OR REPLACE FUNCTION public.statii_cu_permisiune(p_sectiune text)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $func$
  SELECT s.id FROM statii s WHERE s.owner_id = (SELECT auth.uid())
  UNION
  SELECT a.statie_id FROM angajati a
  WHERE a.profile_id = (SELECT auth.uid())
    AND a.activ = true
    AND coalesce((a.permisiuni ->> p_sectiune)::boolean, false)
$func$;

CREATE OR REPLACE FUNCTION public.statii_proprii()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $func$
  SELECT s.id FROM statii s WHERE s.owner_id = (SELECT auth.uid())
$func$;

REVOKE ALL ON FUNCTION public.statii_accesibile() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.statii_cu_permisiune(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.statii_proprii() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.statii_accesibile() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.statii_cu_permisiune(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.statii_proprii() TO authenticated, service_role;

-- ── Tabelele cu statie_id: citire/adaugare/modificare pe statiile accesibile,
--    stergere dupa permisiunea sectiunii ─────────────────────────────────────
DO $func$
DECLARE
  -- tabel, politica veche (ALL), sectiunea care permite stergerea
  t record;
BEGIN
  FOR t IN
    SELECT * FROM (VALUES
      ('clienti',            'clienti_crud',           'clienti'),
      ('vehicule',           'vehicule_crud',          'vehicule'),
      ('programari',         'programari_crud',        'programari'),
      ('remindere',          'remindere_crud',         'remindere'),
      ('mesaje',             'mesaje_crud',            'clienti'),
      ('documente_vehicule', 'statie_owner_documente', 'vehicule'),
      ('sloturi_blocate',    'sloturi_crud',           'programari')
    ) AS x(tabel, veche, sectiune)
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t.veche, t.tabel);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t.tabel || '_select', t.tabel);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t.tabel || '_insert', t.tabel);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t.tabel || '_update', t.tabel);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t.tabel || '_delete', t.tabel);

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (statie_id IN (SELECT public.statii_accesibile()))',
      t.tabel || '_select', t.tabel);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (statie_id IN (SELECT public.statii_accesibile()))',
      t.tabel || '_insert', t.tabel);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (statie_id IN (SELECT public.statii_accesibile())) WITH CHECK (statie_id IN (SELECT public.statii_accesibile()))',
      t.tabel || '_update', t.tabel);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (statie_id IN (SELECT public.statii_cu_permisiune(%L)))',
      t.tabel || '_delete', t.tabel, t.sectiune);
  END LOOP;
END
$func$;

-- ── rezultate_itp: prin programarea careia ii apartine ─────────────────────
DROP POLICY IF EXISTS rezultate_crud ON public.rezultate_itp;
DROP POLICY IF EXISTS rezultate_itp_select ON public.rezultate_itp;
DROP POLICY IF EXISTS rezultate_itp_insert ON public.rezultate_itp;
DROP POLICY IF EXISTS rezultate_itp_update ON public.rezultate_itp;
DROP POLICY IF EXISTS rezultate_itp_delete ON public.rezultate_itp;

CREATE POLICY rezultate_itp_select ON public.rezultate_itp FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.programari p
                 WHERE p.id = rezultate_itp.programare_id AND p.statie_id IN (SELECT public.statii_accesibile())));
CREATE POLICY rezultate_itp_insert ON public.rezultate_itp FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.programari p
                      WHERE p.id = rezultate_itp.programare_id AND p.statie_id IN (SELECT public.statii_accesibile())));
CREATE POLICY rezultate_itp_update ON public.rezultate_itp FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.programari p
                 WHERE p.id = rezultate_itp.programare_id AND p.statie_id IN (SELECT public.statii_accesibile())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.programari p
                      WHERE p.id = rezultate_itp.programare_id AND p.statie_id IN (SELECT public.statii_accesibile())));
CREATE POLICY rezultate_itp_delete ON public.rezultate_itp FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.programari p
                 WHERE p.id = rezultate_itp.programare_id AND p.statie_id IN (SELECT public.statii_cu_permisiune('programari'))));

-- ── setari_statie: citire pentru statie, scriere doar proprietarul ─────────
DROP POLICY IF EXISTS setari_statie_crud ON public.setari_statie;
DROP POLICY IF EXISTS setari_statie_select ON public.setari_statie;
DROP POLICY IF EXISTS setari_statie_scriere ON public.setari_statie;
CREATE POLICY setari_statie_select ON public.setari_statie FOR SELECT TO authenticated
  USING (statie_id IN (SELECT public.statii_accesibile()));
CREATE POLICY setari_statie_scriere ON public.setari_statie FOR ALL TO authenticated
  USING (statie_id IN (SELECT public.statii_proprii()))
  WITH CHECK (statie_id IN (SELECT public.statii_proprii()));

-- ── angajati: colegii se vad intre ei, conturile le gestioneaza proprietarul ─
DROP POLICY IF EXISTS angajati_crud ON public.angajati;
DROP POLICY IF EXISTS angajati_select ON public.angajati;
DROP POLICY IF EXISTS angajati_scriere ON public.angajati;
CREATE POLICY angajati_select ON public.angajati FOR SELECT TO authenticated
  USING (statie_id IN (SELECT public.statii_accesibile()));
CREATE POLICY angajati_scriere ON public.angajati FOR ALL TO authenticated
  USING (statie_id IN (SELECT public.statii_proprii()))
  WITH CHECK (statie_id IN (SELECT public.statii_proprii()));

-- ── sms_templates: citirea pe multimi (scrierea a fost restransa in 018) ─────
DROP POLICY IF EXISTS templates_read ON public.sms_templates;
CREATE POLICY templates_read ON public.sms_templates FOR SELECT TO authenticated
  USING (statie_id IS NULL OR statie_id IN (SELECT public.statii_accesibile()));

NOTIFY pgrst, 'reload schema';

-- Verificare: SELECT tablename, policyname, cmd FROM pg_policies
--   WHERE schemaname = 'public' AND (qual ~ 'user_owns_statie' OR with_check ~ 'user_owns_statie');  -- 0 randuri
