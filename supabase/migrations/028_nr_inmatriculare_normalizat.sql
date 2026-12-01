-- =========================================================
-- Migration 028: numarul de inmatriculare intr-o singura forma (BUGCRM-13)
--
-- Se scria in 6 feluri („B 123 ABC”, „B-123-ABC”, „b123abc”): cautarea si
-- verificarea „exista deja” rataceau vehiculul, iar acelasi vehicul putea aparea
-- de doua ori. Forma de stocare: litere mari si cifre, fara spatii sau cratime
-- („B123ABC”); un trigger o aplica la orice scriere (formulare, import, programare
-- online), iar constrangerea UNIQUE (statie_id, nr_inmatriculare) devine reala.
-- Randurile vechi se corecteaza (verificat: fara conflicte dupa normalizare).
-- Idempotenta.
-- =========================================================

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.normalizeaza_nr_inmatriculare(p_nr text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT upper(regexp_replace(coalesce(p_nr, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

CREATE OR REPLACE FUNCTION public.vehicule_nr_normalizat()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.nr_inmatriculare := public.normalizeaza_nr_inmatriculare(NEW.nr_inmatriculare);
  IF NEW.nr_inmatriculare = '' THEN
    RAISE EXCEPTION 'Numărul de înmatriculare nu poate fi gol.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.vehicule_nr_normalizat() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS vehicule_nr_normalizat ON public.vehicule;
CREATE TRIGGER vehicule_nr_normalizat
  BEFORE INSERT OR UPDATE OF nr_inmatriculare ON public.vehicule
  FOR EACH ROW EXECUTE FUNCTION public.vehicule_nr_normalizat();

UPDATE public.vehicule
SET nr_inmatriculare = public.normalizeaza_nr_inmatriculare(nr_inmatriculare)
WHERE nr_inmatriculare IS DISTINCT FROM public.normalizeaza_nr_inmatriculare(nr_inmatriculare);

NOTIFY pgrst, 'reload schema';
