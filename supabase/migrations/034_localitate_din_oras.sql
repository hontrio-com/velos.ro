-- =========================================================
-- Migration 034: localitatea statiilor create din onboarding (UX-05)
--
-- Onboarding-ul salva doar „oras”, iar pagina publica a statiei, sitemap-ul si
-- datele structurate citesc „localitate”: 14 din 21 de statii apareau fara
-- localitate. Localitatea lipsa se completeaza din oras (codul de onboarding
-- le scrie pe amandoua de acum). Idempotenta.
-- =========================================================

SET LOCAL lock_timeout = '5s';

UPDATE public.statii
SET localitate = btrim(oras)
WHERE coalesce(btrim(localitate), '') = ''
  AND coalesce(btrim(oras), '') <> '';

NOTIFY pgrst, 'reload schema';
