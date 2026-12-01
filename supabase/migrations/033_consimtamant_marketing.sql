-- =========================================================
-- Migration 033: acordul pentru marketing (Meta) salvat pe profil (CFG-01, CFG-03)
--
-- Evenimentele Conversions API (inregistrare, checkout, plata) trimiteau la Meta
-- emailul si numele (hash) fara consimtamant. De acum pleaca doar pentru conturile
-- care au acceptat cookie-urile de marketing (bannerul de pe prima pagina /
-- inregistrare); momentul acordului se pastreaza aici. Coloana nu e in drepturile
-- de UPDATE ale utilizatorilor: o seteaza doar serverul.
-- Idempotenta.
-- =========================================================

SET LOCAL lock_timeout = '5s';

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS consimtamant_marketing_la timestamptz;
COMMENT ON COLUMN public.profiles.consimtamant_marketing_la IS
  'Cand a acceptat contul cookie-urile de marketing (Meta Pixel / Conversions API); null = fara acord.';

NOTIFY pgrst, 'reload schema';
