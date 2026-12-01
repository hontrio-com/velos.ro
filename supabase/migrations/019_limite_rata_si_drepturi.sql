-- =========================================================
-- Migration 019: limitarea ratei + drepturi minime (Faza 0b, audit 01.12.2026)
--
-- 1. limite_rata + consuma_limita(): contor atomic pe ferestre fixe de timp,
--    folosit de server pentru scanarea numerelor (apel AI platit), tracking,
--    resetarea parolei, inregistrare, cautarea ANAF si programarea publica.
--    Doar service_role (serverul) il poate folosi.
-- 2. Drepturi minime (SEC-18): get_sms_quota doar pentru server (oricine putea
--    citi cota altui profil), angajat_activitati scris doar de server, fara
--    TRUNCATE / REFERENCES / TRIGGER pentru anon si authenticated pe tabelele
--    din public (nici pe cele create de acum incolo).
--
-- Idempotenta. Se ruleaza integral, intr-o singura tranzactie.
-- =========================================================

SET LOCAL lock_timeout = '5s';

-- ── 1. Limitarea ratei ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.limite_rata (
  cheie     text        NOT NULL,
  fereastra timestamptz NOT NULL,
  contor    integer     NOT NULL DEFAULT 0,
  PRIMARY KEY (cheie, fereastra)
);
ALTER TABLE public.limite_rata ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.limite_rata FROM anon, authenticated;
GRANT ALL ON public.limite_rata TO service_role;
COMMENT ON TABLE public.limite_rata IS
  'Contoare pentru limitarea ratei (cheie = actiune + utilizator / IP / telefon). Scris doar prin consuma_limita().';

-- true = cererea se incadreaza in limita (si a fost numarata); false = limita depasita.
CREATE OR REPLACE FUNCTION public.consuma_limita(p_cheie text, p_fereastra_secunde integer, p_maxim integer)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE
  v_fereastra timestamptz;
  v_contor integer;
BEGIN
  IF p_cheie IS NULL OR length(p_cheie) = 0 OR length(p_cheie) > 300 OR p_fereastra_secunde < 1 OR p_maxim < 1 THEN
    RETURN false;
  END IF;
  v_fereastra := to_timestamp(floor(extract(epoch FROM now()) / p_fereastra_secunde) * p_fereastra_secunde);

  INSERT INTO limite_rata AS l (cheie, fereastra, contor)
  VALUES (p_cheie, v_fereastra, 1)
  ON CONFLICT (cheie, fereastra) DO UPDATE SET contor = l.contor + 1
  RETURNING contor INTO v_contor;

  -- Curatenie ocazionala: ferestrele mai vechi de 2 zile nu mai conteaza.
  IF random() < 0.01 THEN
    DELETE FROM limite_rata WHERE fereastra < now() - interval '2 days';
  END IF;

  RETURN v_contor <= p_maxim;
END;
$func$;

REVOKE ALL ON FUNCTION public.consuma_limita(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consuma_limita(text, integer, integer) TO service_role;

-- ── 2. Drepturi minime ───────────────────────────────────────────────────────
-- Aplicatia citeste cota doar cu clientul de service (src/lib/sms-disponibil.ts).
REVOKE EXECUTE ON FUNCTION public.get_sms_quota(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_sms_quota(uuid) TO service_role;

-- Jurnalul activitatii angajatilor il scrie doar serverul (src/lib/actions/programari.ts).
REVOKE INSERT, UPDATE, DELETE ON public.angajat_activitati FROM anon, authenticated;

-- TRUNCATE ocoleste RLS; REFERENCES / TRIGGER nu sunt folosite de aplicatie.
DO $func$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.%I FROM anon, authenticated', t.tablename);
  END LOOP;
END
$func$;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLES FROM anon, authenticated;

NOTIFY pgrst, 'reload schema';
