import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { redirect } from "next/navigation";

export default async function OnboardingSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; session_id?: string }>;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Stația e creată, deci onboarding-ul e complet (altfel layout-ul dashboard-ului
  // ar trimite înapoi la /onboarding). Abonamentul NU se activează aici: pagina
  // Abonament verifică plata la Stripe (session_id) și abia apoi îl activează.
  const serviceSupabase = createServiceClient();
  await serviceSupabase
    .from("profiles")
    .update({ onboarding_completed: true } as never)
    .eq("id", user.id);

  const { plan, session_id } = await searchParams;
  const params = new URLSearchParams({ success: "1" });
  if (plan) params.set("plan", plan);
  if (session_id) params.set("session_id", session_id);
  redirect(`/setari/abonament?${params.toString()}`);
}
