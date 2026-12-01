"use server";

import { createClient } from "@/lib/supabase/server";
import { getStatieForUser } from "@/lib/get-user-statie";
import { revalidatePath } from "next/cache";
import { vehiculSchema } from "@/lib/validations/vehicul";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/service";
import { caiDocumenteVehicule, stergeFisiereDocumente } from "@/lib/documente-storage";
import { mesajEroare } from "@/lib/mesaj-eroare";

async function getStatieId() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const statie = await getStatieForUser();
  return { supabase, statieId: statie?.id ?? null };
}

export async function createVehiculAction(formData: unknown) {
  const parsed = vehiculSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Date invalide" };
  }

  const { supabase, statieId } = await getStatieId();
  if (!statieId) return { error: "Stație negăsită" };

  const payload = {
    ...parsed.data,
    statie_id: statieId,
    expirare_itp: parsed.data.expirare_itp || null,
    expirare_rca: parsed.data.expirare_rca || null,
    expirare_rovinieta: parsed.data.expirare_rovinieta || null,
    serie_sasiu: parsed.data.serie_sasiu || null,
    culoare: parsed.data.culoare || null,
    combustibil: parsed.data.combustibil || null,
    observatii: parsed.data.observatii || null,
  };

  const { data, error } = await supabase
    .from("vehicule")
    .insert(payload)
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      return { error: "Există deja un vehicul cu acest număr de înmatriculare" };
    }
    return { error: mesajEroare(error, "vehicule") };
  }

  revalidatePath("/vehicule");
  revalidatePath(`/clienti/${parsed.data.client_id}`);
  return { id: data.id };
}

export async function updateVehiculAction(id: string, formData: unknown) {
  const parsed = vehiculSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Date invalide" };
  }

  const { supabase, statieId } = await getStatieId();
  if (!statieId) return { error: "Stație negăsită" };

  const payload = {
    ...parsed.data,
    expirare_itp: parsed.data.expirare_itp || null,
    expirare_rca: parsed.data.expirare_rca || null,
    expirare_rovinieta: parsed.data.expirare_rovinieta || null,
    serie_sasiu: parsed.data.serie_sasiu || null,
    culoare: parsed.data.culoare || null,
    combustibil: parsed.data.combustibil || null,
    observatii: parsed.data.observatii || null,
  };

  const { data: actualizat, error } = await supabase
    .from("vehicule")
    .update(payload)
    .eq("id", id)
    .eq("statie_id", statieId)
    .select("id");

  if (error?.code === "23505") {
    return { error: "Există deja un vehicul cu acest număr de înmatriculare" };
  }
  if (error) return { error: mesajEroare(error, "vehicule") };
  if (!actualizat?.length) {
    return { error: "Vehiculul nu mai e la stația activă (poate ai schimbat stația în alt tab). Reîncarcă pagina." };
  }

  revalidatePath("/vehicule");
  revalidatePath(`/vehicule/${id}`);
  revalidatePath(`/clienti/${parsed.data.client_id}`);
  return { success: true };
}

/**
 * Șterge un vehicul FĂRĂ istoric. Cu programări (orice status), ștergerea ar lua cu ea
 * inspecțiile, rezultatele ITP, pozele și venitul din rapoarte: se refuză (și RLS-ul
 * o refuză, migrația 026).
 */
export async function deleteVehiculAction(id: string): Promise<{ success: true } | { error: string }> {
  const { supabase, statieId } = await getStatieId();
  if (!statieId) return { error: "Stație negăsită" };

  // Numărat cu clientul de service: un angajat fără permisiunea „programări” nu le vede.
  const { count } = await createServiceClient()
    .from("programari")
    .select("id", { count: "exact", head: true })
    .eq("vehicul_id", id)
    .eq("statie_id", statieId);
  if ((count ?? 0) > 0) {
    return {
      error: `Vehiculul are ${count} ${count === 1 ? "programare" : "programări"} în istoric (inspecții, rezultate ITP, poze) și nu poate fi șters, ca să nu se piardă istoricul.`,
    };
  }

  // Fișierele documentelor (rândurile dispar în cascadă, fișierele din storage nu).
  const fisiere = await caiDocumenteVehicule(statieId, [id]);

  const { data: sterse, error } = await supabase
    .from("vehicule")
    .delete()
    .eq("id", id)
    .eq("statie_id", statieId)
    .select("id");

  if (error) {
    console.error("[vehicule] stergere:", error.message);
    return { error: "Vehiculul nu a putut fi șters. Încearcă din nou." };
  }
  if (!sterse?.length) return { error: "Vehiculul nu a putut fi șters (are istoric sau nu ai permisiunea)." };
  await stergeFisiereDocumente(fisiere);

  revalidatePath("/vehicule");
  return { success: true };
}
