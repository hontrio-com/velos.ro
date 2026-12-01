-- =========================================================
-- Migration 024: tichetele de suport cer MFA pentru admini + emailuri normalizate
--
-- 1. Politicile prin care adminii citesc tichetele tuturor statiilor cer acum si
--    sesiune aal2 (verificarea in doi pasi), ca paginile /admin: cine are doar
--    parola unui admin nu mai poate citi tichetele direct prin API / Realtime.
-- 2. profiles.email mereu cu litere mici, fara spatii (asa le pastreaza si
--    Supabase Auth): un trigger normalizeaza orice scriere, iar randurile vechi
--    se corecteaza. Cautarile dupa email („Am uitat parola”, confirmarea,
--    verificarea „exista deja un cont”) nu mai rateaza un cont.
-- Idempotenta.
-- =========================================================

SET LOCAL lock_timeout = '5s';

-- ── 1. Tichete: adminii doar cu MFA ─────────────────────────
ALTER POLICY admin_select_tichete ON public.tichete
  USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.is_admin = true)
    AND coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
  );

ALTER POLICY admin_select_mesaje ON public.tichete_mesaje
  USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.is_admin = true)
    AND coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
  );

-- ── 2. Emailuri normalizate in profiles ─────────────────────
CREATE OR REPLACE FUNCTION public.profiles_email_normalizat()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.email IS NOT NULL THEN
    NEW.email := lower(btrim(NEW.email));
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.profiles_email_normalizat() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS profiles_email_normalizat ON public.profiles;
CREATE TRIGGER profiles_email_normalizat
  BEFORE INSERT OR UPDATE OF email ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_email_normalizat();

UPDATE public.profiles SET email = lower(btrim(email)) WHERE email <> lower(btrim(email));

CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles (email);

NOTIFY pgrst, 'reload schema';
