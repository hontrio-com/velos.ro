/** Planurile care se pot preselecta din landing (/register?plan=…) în onboarding. */
export type PlanPreselectat = "basic" | "pro";

/** Planul din parametrul „plan”, sau null (orice altă valoare e ignorată). */
export function planPreselectat(valoare: unknown): PlanPreselectat | null {
  return valoare === "basic" || valoare === "pro" ? valoare : null;
}

/** Pagina de onboarding, cu planul preselectat dacă există. */
export function onboardingCuPlan(plan: PlanPreselectat | null): string {
  return plan ? `/onboarding?plan=${plan}` : "/onboarding";
}
