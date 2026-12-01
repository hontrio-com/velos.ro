import "server-only";

import { createServiceClient } from "@/lib/supabase/service";

/**
 * Căile fișierelor (bucket-ul documente-vehicule) pentru vehiculele date, citite ÎNAINTE
 * de o ștergere: rândurile din documente_vehicule dispar în cascadă odată cu vehiculul,
 * dar fișierele din storage nu.
 */
export async function caiDocumenteVehicule(statieId: string, vehiculIds: string[]): Promise<string[]> {
  if (vehiculIds.length === 0) return [];
  const { data } = await createServiceClient()
    .from("documente_vehicule")
    .select("fisier_path")
    .eq("statie_id", statieId)
    .in("vehicul_id", vehiculIds);
  // Doar căile din folderul stației (ca la ștergerea unui document, migrația 018).
  return (data ?? [])
    .map((d) => d.fisier_path)
    .filter((c): c is string => typeof c === "string" && c.startsWith(`${statieId}/`));
}

/** Șterge fișierele din storage după ce rândurile lor au fost șterse. Nu aruncă. */
export async function stergeFisiereDocumente(cai: string[]): Promise<void> {
  if (cai.length === 0) return;
  try {
    for (let i = 0; i < cai.length; i += 100) {
      const { error } = await createServiceClient().storage.from("documente-vehicule").remove(cai.slice(i, i + 100));
      if (error) console.error("[documente] fișierele nu au putut fi șterse:", error.message);
    }
  } catch (err) {
    console.error("[documente] fișierele nu au putut fi șterse:", err);
  }
}
