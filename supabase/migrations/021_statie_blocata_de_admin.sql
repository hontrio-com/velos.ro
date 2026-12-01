-- =========================================================
-- Migration 021: statia dezactivata de admin ramane dezactivata (SEC-19)
--
-- Pana acum adminul punea activa = false, iar proprietarul o putea reactiva
-- singur (din setari sau direct prin API). Acum:
-- - blocata_de_admin = true tine statia inactiva (constrangerea din baza);
-- - proprietarii modifica doar campurile statiei, nu blocarea, nici owner_id /
--   id / created_at (drepturi pe coloane).
--
-- Idempotenta. Se ruleaza integral, intr-o singura tranzactie.
-- =========================================================

SET LOCAL lock_timeout = '5s';

ALTER TABLE public.statii
  ADD COLUMN IF NOT EXISTS blocata_de_admin boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.statii.blocata_de_admin IS
  'Dezactivata de administratorul platformei: nu poate fi reactivata de proprietar (statii_blocata_inactiva).';

DO $func$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'statii_blocata_inactiva') THEN
    ALTER TABLE public.statii
      ADD CONSTRAINT statii_blocata_inactiva CHECK (NOT (activa AND blocata_de_admin));
  END IF;
END
$func$;

REVOKE UPDATE ON public.statii FROM anon, authenticated;
GRANT UPDATE (
  nume, slug, adresa, oras, judet, telefon, email, program_lucru, durata_slot_minute, culoare,
  activa, updated_at, lat, lng, cod_postal, localitate, logo_url, nr_autorizatie_rar, cui, website,
  nr_linii, booking_activ, mesaj_intampinare, instructiuni_client, afiseaza_tarife, afiseaza_program
) ON public.statii TO authenticated;

NOTIFY pgrst, 'reload schema';
