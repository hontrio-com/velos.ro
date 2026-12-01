import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { cereMfaAdmin } from "@/lib/mfa-admin";

/**
 * Prima instrucțiune din FIECARE pagină /admin. Layout-ul (admin) nu e o barieră:
 * Next.js nu îl re-execută la navigarea în aplicație, iar o cerere RSC poate cere
 * doar segmentul paginii. Paginile citesc cu clientul de service (fără RLS), deci
 * verificarea trebuie să stea lângă date. O singură citire pe cerere.
 */
export const cereAdminPagina = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profil } = await supabase
    .from("profiles")
    .select("is_admin, full_name, email")
    .eq("id", user.id)
    .maybeSingle();
  if (!profil?.is_admin) redirect("/dashboard");

  // Verificarea în doi pași (TOTP), proaspătă: contul de admin vede toate datele.
  await cereMfaAdmin(supabase, user);

  return { user, profil };
});
