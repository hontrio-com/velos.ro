import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { stareMfaAdmin } from "@/lib/mfa-admin";
import { AuthCard } from "@/components/auth/auth-card";
import { MfaInrolare } from "@/components/auth/mfa-inrolare";

export const metadata: Metadata = { title: "Activează verificarea în doi pași", robots: { index: false } };

export default async function MfaInrolarePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profil } = await supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle();
  if (!profil?.is_admin) redirect("/dashboard");

  // Doar fără un factor verificat: altfel e verificarea obișnuită (nu se poate înlocui factorul de aici).
  if ((await stareMfaAdmin(supabase, user)) !== "inrolare") redirect("/mfa");

  return (
    <AuthCard>
      <MfaInrolare />
    </AuthCard>
  );
}
