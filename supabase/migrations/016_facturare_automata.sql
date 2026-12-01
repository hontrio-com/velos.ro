-- =========================================================
-- Migration 016: facturare automata SmartBill
--
-- Facturile se emit idempotent (UNIQUE(referinta) exista deja) din trei locuri:
-- webhook-ul Stripe, pagina de dupa plata si reconcilierea zilnica cu Stripe.
-- Coloanele noi descriu starea emiterii si a trimiterii pe email, ca:
--  - o emitere in curs sa nu poata fi pornita a doua oara (stare = 'in_emitere');
--  - o emitere esuata sa poata fi reluata automat (stare = 'eroare');
--  - clientul sa-si vada facturile in cont (descriere, platita_la, emisa_la).
--
-- La 01.12.2026 tabelul facturi este gol. Idempotenta. Se ruleaza integral,
-- intr-o singura tranzactie.
-- =========================================================

SET LOCAL lock_timeout = '5s';

ALTER TABLE public.facturi
  -- Implicit 'eroare': codul nou scrie mereu starea explicit; un rand scris fara
  -- stare (codul vechi, pana se termina deploy-ul) e o emitere incheiata, nu una
  -- in curs care ar ramane blocata. Cu numar SmartBill e oricum tratat ca emis.
  ADD COLUMN IF NOT EXISTS stare          text NOT NULL DEFAULT 'eroare',
  ADD COLUMN IF NOT EXISTS descriere      text,
  ADD COLUMN IF NOT EXISTS platita_la     timestamptz,
  ADD COLUMN IF NOT EXISTS emisa_la       timestamptz,
  ADD COLUMN IF NOT EXISTS trimisa_la     timestamptz,
  ADD COLUMN IF NOT EXISTS incercari      integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS actualizata_la timestamptz NOT NULL DEFAULT now();

-- Randurile existente (la 01.12.2026 tabelul e gol): cele cu numar SmartBill sunt
-- emise, restul raman 'eroare' (implicit). Sigur si la o rulare repetata: nu
-- atinge emiterile in curs.
UPDATE public.facturi
SET stare = 'emisa'
WHERE smartbill_numar IS NOT NULL AND stare <> 'emisa';

DO $func$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.facturi'::regclass AND conname = 'facturi_stare_check'
  ) THEN
    ALTER TABLE public.facturi
      ADD CONSTRAINT facturi_stare_check CHECK (stare IN ('in_emitere', 'emisa', 'eroare'));
  END IF;
END
$func$;

CREATE INDEX IF NOT EXISTS facturi_profile_created_idx
  ON public.facturi (profile_id, created_at DESC);

COMMENT ON COLUMN public.facturi.stare IS
  'in_emitere = cererea catre SmartBill e in curs; emisa = are serie si numar; eroare = SmartBill a refuzat sau raspunsul nu e sigur (vezi eroare).';
COMMENT ON COLUMN public.facturi.referinta IS
  'Plata Stripe facturata: id-ul facturii Stripe (in_...) pentru abonamente, id-ul sesiunii Checkout (cs_...) pentru SMS-uri. UNIQUE: o singura factura pe plata.';
COMMENT ON COLUMN public.facturi.trimisa_la IS
  'Cand a fost trimisa clientului pe email (PDF atasat). NULL = netrimisa inca.';

NOTIFY pgrst, 'reload schema';

-- Verificare:
--   SELECT column_name FROM information_schema.columns
--   WHERE table_schema = 'public' AND table_name = 'facturi' ORDER BY ordinal_position;
-- Rollback: coloanele pot ramane (codul vechi nu le foloseste).
