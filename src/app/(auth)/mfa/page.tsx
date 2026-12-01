import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { stareMfaAdmin } from "@/lib/mfa-admin";
import { AuthCard } from "@/components/auth/auth-card";
import { MfaVerificare } from "@/components/auth/mfa-verificare";

export const metadata: Metadata = { title: "Verificare în doi pași", robots: { index: false } };

export default async function MfaPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profil } = await supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle();
  if (!profil?.is_admin) redirect("/dashboard");

  const stare = await stareMfaAdmin(supabase, user);
  if (stare === "inrolare") redirect("/mfa/inrolare");
  if (stare === "ok") redirect("/admin");

  return (
    <AuthCard>
      <MfaVerificare />
    </AuthCard>
  );
}
