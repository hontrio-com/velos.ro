import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { getStatieForUser } from "@/lib/get-user-statie";
import { redirect } from "next/navigation";
import { PageTransition } from "@/components/layout/page-transition";
import { AngajatiClient } from "@/components/angajati/angajati-client";

export const metadata: Metadata = { title: "Angajați" };

export default async function AngajatiPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Stația aleasă în comutator (nu prima stație a contului); angajații nu gestionează angajați.
  const statie = await getStatieForUser();
  if (!statie) redirect("/setari/statii");
  if (statie.owner_profile_id !== user.id) redirect("/dashboard");

  return (
    <PageTransition>
      <div className="px-4 lg:px-6 py-4">
        <AngajatiClient statieId={statie.id} statieNume={statie.nume} />
      </div>
    </PageTransition>
  );
}
