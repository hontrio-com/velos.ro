-- =========================================================
-- Migration 017: datele de facturare ale contului (firma), preluate de la ANAF
--
-- Proprietarul contului isi trece doar CUI-ul firmei (Setari -> Abonament ->
-- Date de facturare); serverul ia denumirea, sediul social, Nr. Reg. Com. si
-- statutul de TVA din registrul public ANAF si le salveaza aici. Facturile
-- SmartBill folosesc aceste date inaintea celor din Stripe Checkout / statie.
--
-- Scriere DOAR prin server (service role), dupa verificarea la ANAF: utilizatorii
-- nu au acces direct (RLS activ, fara politici, fara privilegii pentru anon /
-- authenticated). Idempotenta. Se ruleaza integral, intr-o singura tranzactie.
-- Rollback: DROP TABLE public.date_facturare; (codul functioneaza si fara tabel).
-- =========================================================

SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.date_facturare (
  profile_id    uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  cui           text NOT NULL CHECK (cui ~ '^[0-9]{2,10}$'),
  denumire      text NOT NULL,
  nr_reg_com    text,
  adresa        text NOT NULL,
  localitate    text NOT NULL,
  judet         text,
  cod_postal    text,
  platitor_tva  boolean NOT NULL DEFAULT false,
  verificat_la  timestamptz NOT NULL DEFAULT now(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.date_facturare ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.date_facturare FROM anon, authenticated;
GRANT ALL ON public.date_facturare TO service_role;

COMMENT ON TABLE public.date_facturare IS
  'Firma pe care se emit facturile contului (o singura firma per proprietar). Date din registrul ANAF, verificate la salvare (verificat_la). Scrisa doar de server.';
COMMENT ON COLUMN public.date_facturare.cui IS
  'CUI fara prefixul RO (doar cifre). Pe factura: RO + cui daca platitor_tva.';
COMMENT ON COLUMN public.date_facturare.adresa IS
  'Sediul social: strada, numar, detalii (localitatea si judetul separat).';

NOTIFY pgrst, 'reload schema';

-- Verificare:
--   SELECT relrowsecurity FROM pg_class WHERE oid = 'public.date_facturare'::regclass;  -- true
--   SELECT grantee, privilege_type FROM information_schema.role_table_grants
--   WHERE table_schema = 'public' AND table_name = 'date_facturare';               -- doar service_role (+ postgres)
