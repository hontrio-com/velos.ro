-- =========================================================
-- Migration 027: limita de statii active pe plan, aplicata si in baza de date
-- (BUGCRM-08, BUGBILL-06)
--
-- Trial / Basic: 1 statie activa, Pro: 3, Enterprise: nelimitat (ca in
-- src/lib/stripe-config.ts). Pana acum nu era aplicata nicaieri: un cont Basic
-- putea avea oricate statii. Trigger-ul refuza o statie NOUA activa sau
-- REACTIVAREA uneia peste limita, doar pentru utilizatori (PostgREST / RLS);
-- adminul, scripturile si migratiile (service_role, postgres) nu sunt limitate.
-- Statiile existente raman cum sunt (fara dezactivari automate).
-- Idempotenta.
-- =========================================================

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.verifica_limita_statii()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_plan text;
  v_limita integer;
  v_active integer;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF NOT NEW.activa OR (TG_OP = 'UPDATE' AND OLD.activa) THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(p.plan, 'trial') INTO v_plan FROM public.profiles p WHERE p.id = NEW.owner_id;
  v_limita := CASE coalesce(v_plan, 'trial') WHEN 'enterprise' THEN NULL WHEN 'pro' THEN 3 ELSE 1 END;
  IF v_limita IS NULL THEN
    RETURN NEW;
  END IF;

  -- Doua cereri simultane ale aceluiasi cont nu trec amandoua de limita.
  PERFORM pg_advisory_xact_lock(hashtext('statii-limita:' || NEW.owner_id::text));
  SELECT count(*) INTO v_active
  FROM public.statii s
  WHERE s.owner_id = NEW.owner_id AND s.activa AND s.id <> NEW.id;

  IF v_active >= v_limita THEN
    RAISE EXCEPTION 'Planul contului permite % stații active. Pentru mai multe, alege un plan superior din Setări → Abonament.', v_limita
      USING ERRCODE = 'P0001', HINT = 'limita_statii';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS statii_limita_plan ON public.statii;
CREATE TRIGGER statii_limita_plan
  BEFORE INSERT OR UPDATE OF activa ON public.statii
  FOR EACH ROW EXECUTE FUNCTION public.verifica_limita_statii();

NOTIFY pgrst, 'reload schema';
