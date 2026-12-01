-- =========================================================
-- Migration 023: un singur SMS de recenzie pe programare
--
-- trimiteRecenzieAction trimitea SMS-ul (platit) la fiecare apel: dublu-click,
-- „Admis” apasat de doua ori sau rezultat reeditat => recenzie ceruta de mai
-- multe ori aceluiasi client. Acum se rezerva atomic pe programare.
-- Idempotenta.
-- =========================================================

SET LOCAL lock_timeout = '5s';

ALTER TABLE public.programari
  ADD COLUMN IF NOT EXISTS recenzie_trimisa_la timestamptz;
COMMENT ON COLUMN public.programari.recenzie_trimisa_la IS
  'Cand a plecat SMS-ul de recenzie Google pentru aceasta programare (o singura data).';

NOTIFY pgrst, 'reload schema';
