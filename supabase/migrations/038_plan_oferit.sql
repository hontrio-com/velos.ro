-- =========================================================
-- Migration 038: planul oferit de admin — cu termen și, la alegere, fără SMS incluse
--
-- Cerut de Robert pe 02.12.2026 pentru un client: pachetul Basic pe luna curentă, dar
-- fără SMS-uri. Un plan dat manual din panoul de admin (fără abonament Stripe) era pe
-- termen nelimitat și includea mereu SMS-urile lunare ale planului (Basic 250),
-- plătite de platformă la SMSO.
--
-- - plan_oferit_pana_la: după acest moment planul oferit se încheie: jobul zilnic
--   (expira_planuri_oferite, apelat de cronul de remindere) îl trece pe plan 'trial'
--   + status 'canceled', ca la orice anulare — contul își alege un abonament.
-- - plan_oferit_fara_sms: planul oferit nu include SMS-urile lunare (get_sms_quota
--   => 0); contul trimite doar din creditul cumpărat.
-- Amândouă contează DOAR cât contul nu are abonament Stripe (stripe_subscription_id
-- IS NULL): dacă plătește, primește planul plătit întreg, cu SMS-urile lui.
-- Le scrie doar serverul: authenticated are UPDATE pe profiles doar pentru avatar_url,
-- full_name, phone, updated_at, deci coloanele noi nu pot fi schimbate din browser.
-- get_sms_quota: restul funcției e identic cu definiția live (pg_get_functiondef,
-- 02.12.2026); CREATE OR REPLACE păstrează drepturile (EXECUTE doar service_role, 019).
-- Idempotentă.
-- =========================================================

SET LOCAL lock_timeout = '5s';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS plan_oferit_pana_la timestamptz,
  ADD COLUMN IF NOT EXISTS plan_oferit_fara_sms boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.profiles.plan_oferit_pana_la IS
  'Planul dat manual de admin (fără abonament Stripe) se încheie la acest moment: expira_planuri_oferite îl trece pe trial + canceled. NULL = fără termen.';
COMMENT ON COLUMN public.profiles.plan_oferit_fara_sms IS
  'Planul dat manual de admin (fără abonament Stripe) nu include SMS-urile lunare: get_sms_quota întoarce limita 0, contul trimite doar din credit.';

CREATE OR REPLACE FUNCTION public.get_sms_quota(p_profile_id uuid)
 RETURNS TABLE(trimise integer, limita integer, ramase integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_plan            text;
  v_trial_exp       timestamptz;
  v_fara_sms        boolean;
  v_limita          int;
  v_luna            date;
  v_trial_limit     int;
  v_abonament       text;
  v_oferit_fara_sms boolean;
BEGIN
  SELECT plan, trial_expires_at, trial_fara_sms, stripe_subscription_id, plan_oferit_fara_sms
  INTO v_plan, v_trial_exp, v_fara_sms, v_abonament, v_oferit_fara_sms
  FROM profiles WHERE id = p_profile_id;

  IF v_plan = 'trial' AND COALESCE(v_fara_sms, false) THEN
    -- Trialul nou (conturi create dupa lansare): fara SMS incluse.
    v_luna   := date_trunc('month', CURRENT_DATE)::date;
    v_limita := 0;
  ELSIF v_plan = 'trial' THEN
    SELECT valoare::int INTO v_trial_limit
    FROM admin_settings WHERE cheie = 'trial_sms_limita';
    v_trial_limit := COALESCE(v_trial_limit, 20);
    v_luna   := date_trunc('month', v_trial_exp - INTERVAL '14 days')::date;
    v_limita := CASE WHEN NOW() <= v_trial_exp THEN v_trial_limit ELSE 0 END;
  ELSE
    v_luna   := date_trunc('month', CURRENT_DATE)::date;
    v_limita := CASE v_plan
      WHEN 'basic'      THEN 250
      WHEN 'pro'        THEN 500
      WHEN 'enterprise' THEN 1000
      ELSE 0
    END;
    -- Plan oferit de admin fara SMS (migratia 038): doar creditul cumparat. Un
    -- abonament Stripe (contul plateste) primeste mereu SMS-urile planului.
    IF v_abonament IS NULL AND COALESCE(v_oferit_fara_sms, false) THEN
      v_limita := 0;
    END IF;
  END IF;

  INSERT INTO sms_quota (profile_id, luna, sms_trimise, sms_limita)
  VALUES (p_profile_id, v_luna, 0, v_limita)
  ON CONFLICT (profile_id, luna) DO UPDATE
    SET sms_limita = v_limita;

  RETURN QUERY
  SELECT q.sms_trimise, q.sms_limita, GREATEST(0, q.sms_limita - q.sms_trimise)
  FROM sms_quota q
  WHERE q.profile_id = p_profile_id AND q.luna = v_luna;
END;
$function$;

-- Planurile oferite al caror termen a trecut: trial + canceled (ca anularea din
-- 01.12.2026 si ca sfarsitul unui abonament Stripe), cu data de sfarsit pastrata in
-- subscription_ends_at. Conturile cu abonament Stripe nu se ating. Intoarce conturile
-- incheiate acum (cronul de remindere anunta adminii).
CREATE OR REPLACE FUNCTION public.expira_planuri_oferite()
 RETURNS TABLE(profile_id uuid, email text, plan_vechi text, pana_la timestamptz)
 LANGUAGE sql
 SET search_path TO 'public'
AS $function$
  WITH tinta AS (
    SELECT p.id, p.email, p.plan::text AS plan, p.plan_oferit_pana_la
    FROM public.profiles p
    WHERE p.plan_oferit_pana_la IS NOT NULL
      AND p.plan_oferit_pana_la <= now()
      AND p.stripe_subscription_id IS NULL
      AND p.plan <> 'trial'
    FOR UPDATE
  ), incheiate AS (
    UPDATE public.profiles p
    SET plan = 'trial',
        subscription_status = 'canceled',
        subscription_ends_at = t.plan_oferit_pana_la,
        plan_oferit_pana_la = NULL,
        plan_oferit_fara_sms = false
    FROM tinta t
    WHERE p.id = t.id
    RETURNING p.id, t.email, t.plan, t.plan_oferit_pana_la
  )
  SELECT i.id, i.email, i.plan, i.plan_oferit_pana_la FROM incheiate i;
$function$;

REVOKE EXECUTE ON FUNCTION public.expira_planuri_oferite() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expira_planuri_oferite() TO service_role;

NOTIFY pgrst, 'reload schema';
