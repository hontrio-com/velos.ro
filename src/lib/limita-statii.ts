import "server-only";

import type { createClient } from "@/lib/supabase/server";
import { getStatiiLimitForPlan } from "@/lib/stripe-config";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Câte stații ACTIVE permite planul contului (Trial / Basic 1, Pro 3, Enterprise
 * nelimitat). null = se mai poate activa una; altfel mesajul de afișat. Aceeași regulă
 * o aplică și baza de date (trigger-ul statii_limita_plan, migrația 027).
 */
export async function eroareLimitaStatii(
  supabase: Supabase,
  ownerId: string,
  exceptStatieId?: string
): Promise<string | null> {
  const [{ data: profil }, { data: active }] = await Promise.all([
    supabase.from("profiles").select("plan").eq("id", ownerId).maybeSingle(),
    supabase.from("statii").select("id").eq("owner_id", ownerId).eq("activa", true),
  ]);
  const plan = profil?.plan ?? "trial";
  const limita = getStatiiLimitForPlan(plan);
  const numar = (active ?? []).filter((s) => s.id !== exceptStatieId).length;
  if (numar < limita) return null;
  const numePlan = plan === "trial" ? "Perioada de probă" : `Planul ${plan.charAt(0).toUpperCase()}${plan.slice(1)}`;
  const urmatorul =
    plan === "pro"
      ? "Pentru mai multe stații, scrie-ne pentru planul Enterprise."
      : "Pentru mai multe, alege planul Pro din Setări → Abonament.";
  return `${numePlan} permite ${limita === 1 ? "o singură stație activă" : `${limita} stații active`}. ${urmatorul}`;
}
