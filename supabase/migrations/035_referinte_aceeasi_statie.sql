-- =========================================================
-- Migration 035: clientul, vehiculul si programarea raman in aceeasi statie
--
-- Nimic din baza nu impiedica legarea unui vehicul (sau a unei programari) de
-- clientul / vehiculul ALTEI statii: cheile straine verifica doar ca randul
-- exista. Acum, un vehicul se poate lega doar de un client din statia lui, iar o
-- programare doar de clientul si vehiculul statiei ei. Doar pentru utilizatori
-- (PostgREST / RLS); adminul, scripturile, migratiile si functiile SECURITY
-- DEFINER (service_role, postgres) nu sunt verificate, ca la migratia 027.
-- In productie nu exista nicio legatura intre statii (verificat la 01.12.2026).
-- Idempotenta.
-- =========================================================

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.verifica_vehicul_aceeasi_statie()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF NEW.client_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.clienti c WHERE c.id = NEW.client_id AND c.statie_id = NEW.statie_id
  ) THEN
    RAISE EXCEPTION 'Clientul ales nu aparține stației vehiculului. Reîncarcă pagina.'
      USING ERRCODE = 'P0001', HINT = 'alta_statie';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS vehicule_aceeasi_statie ON public.vehicule;
CREATE TRIGGER vehicule_aceeasi_statie
  BEFORE INSERT OR UPDATE OF client_id, statie_id ON public.vehicule
  FOR EACH ROW EXECUTE FUNCTION public.verifica_vehicul_aceeasi_statie();

CREATE OR REPLACE FUNCTION public.verifica_programare_aceeasi_statie()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF NEW.client_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.clienti c WHERE c.id = NEW.client_id AND c.statie_id = NEW.statie_id
  ) THEN
    RAISE EXCEPTION 'Clientul ales nu aparține stației programării. Reîncarcă pagina.'
      USING ERRCODE = 'P0001', HINT = 'alta_statie';
  END IF;
  IF NEW.vehicul_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.vehicule v WHERE v.id = NEW.vehicul_id AND v.statie_id = NEW.statie_id
  ) THEN
    RAISE EXCEPTION 'Vehiculul ales nu aparține stației programării. Reîncarcă pagina.'
      USING ERRCODE = 'P0001', HINT = 'alta_statie';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS programari_aceeasi_statie ON public.programari;
CREATE TRIGGER programari_aceeasi_statie
  BEFORE INSERT OR UPDATE OF client_id, vehicul_id, statie_id ON public.programari
  FOR EACH ROW EXECUTE FUNCTION public.verifica_programare_aceeasi_statie();

-- Functiile trigger nu se apeleaza direct (nici prin RPC).
REVOKE EXECUTE ON FUNCTION public.verifica_vehicul_aceeasi_statie() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.verifica_programare_aceeasi_statie() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
