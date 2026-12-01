import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { getStatieForUser } from "@/lib/get-user-statie";
import { utilizatorCurent } from "@/lib/utilizator-curent";
import { notFound, redirect } from "next/navigation";
import { PageTransition } from "@/components/layout/page-transition";
import { VehiculProfilClient } from "@/components/vehicule/profil/vehicul-profil-client";

interface Props { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("vehicule").select("nr_inmatriculare").eq("id", id).single();
  return { title: data ? `Vehicul ${data.nr_inmatriculare}` : "Vehicul" };
}

export default async function VehiculProfilPage({ params }: Props) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const supabase = await createClient();

  // Utilizatorul (din cache-ul cererii), stația activă și vehiculul, în paralel (PERF-14).
  const [user, statie, { data: vehicul }] = await Promise.all([
    utilizatorCurent(),
    getStatieForUser(),
    supabase
      .from("vehicule")
      .select(`
        id, statie_id, nr_inmatriculare, marca, model, an_fabricatie,
        serie_sasiu, vin, culoare, tip_vehicul, combustibil, capacitate_cilindrica,
        masa_maxima, kilometraj,
        expirare_itp, expirare_rca, expirare_rovinieta,
        expirare_revizie, expirare_tahograf, expirare_iscir,
        tip_proprietar, denumire_firma, cui_firma,
        observatii, note_interne, created_at,
        client:clienti(id, statie_id, nume, prenume, telefon, email, cnp, adresa)
      `)
      .eq("id", id)
      .maybeSingle(),
  ]);
  if (!user) redirect("/login");
  if (!vehicul) notFound();

  // Vehiculul stației active (ca la /clienti/[id]): proprietar sau angajat. Permisiunea
  // „vehicule” a angajatului o aplică deja RLS-ul la citirea de mai sus.
  if (!statie || vehicul.statie_id !== statie.id) notFound();
  const esteProprietar = statie.owner_profile_id === user.id;

  // Istoricul de la celelalte stații ale contului: doar pentru proprietar.
  const { data: userStatii } = esteProprietar
    ? await supabase.from("statii").select("id, nume").eq("owner_id", user.id)
    : { data: [{ id: statie.id, nume: statie.nume }] };

  const client = Array.isArray(vehicul.client) ? vehicul.client[0] : vehicul.client;

  return (
    <PageTransition>
      <VehiculProfilClient
        vehicul={{ ...vehicul, client }}
        userStatii={userStatii ?? []}
      />
    </PageTransition>
  );
}
