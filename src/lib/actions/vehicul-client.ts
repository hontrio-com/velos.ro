"use server";

import { createClient } from "@/lib/supabase/server";
import { getStatieForUser } from "@/lib/get-user-statie";
import { normalizeazaTelefon } from "@/lib/phone";
import { normalizeazaNr } from "@/lib/nr-inmatriculare";
import { capitalizeName } from "@/lib/format-name";

export interface VehiculCuClient {
  id: string;
  nr_inmatriculare: string;
  marca: string | null;
  model: string | null;
  an_fabricatie: number | null;
  tip_vehicul: string | null;
  expirare_itp: string | null;
  client: { id: string; nume: string; prenume: string | null; telefon: string } | null;
}

const COLOANE_VEHICUL =
  "id, nr_inmatriculare, marca, model, an_fabricatie, tip_vehicul, expirare_itp, client:clienti(id, nume, prenume, telefon)";

type Rezultat = { ok: true; vehicul: VehiculCuClient; existent: boolean } | { ok: false; error: string };

/**
 * Vehiculul pentru o programare nouă din CRM: dacă numărul există deja în stație, îl
 * întoarce (cu proprietarul lui), nu creează un duplicat; altfel îl creează la clientul
 * cu acest telefon (cel mai vechi, dacă sunt mai mulți) sau la un client nou. Telefonul
 * și numărul se normalizează ca peste tot (aceeași formă ca în bază).
 */
export async function gasesteSauCreeazaVehiculAction(input: {
  statieId: string;
  nr: string;
  marca?: string | null;
  model?: string | null;
  an?: number | null;
  nume: string;
  telefon: string;
}): Promise<Rezultat> {
  const supabase = await createClient();
  const statie = await getStatieForUser();
  if (!statie || statie.id !== input.statieId) return { ok: false, error: "Stație negăsită sau acces interzis" };

  const nr = normalizeazaNr(input.nr);
  if (nr.length < 2 || nr.length > 12) return { ok: false, error: "Numărul de înmatriculare nu e valid." };

  const unic = (v: unknown): VehiculCuClient => {
    const r = v as VehiculCuClient & { client: VehiculCuClient["client"] | VehiculCuClient["client"][] };
    return { ...r, client: Array.isArray(r.client) ? (r.client[0] ?? null) : r.client };
  };

  const { data: existent } = await supabase
    .from("vehicule")
    .select(COLOANE_VEHICUL)
    .eq("statie_id", statie.id)
    .eq("nr_inmatriculare", nr)
    .maybeSingle();
  if (existent) return { ok: true, vehicul: unic(existent), existent: true };

  const nume = (input.nume ?? "").trim();
  if (nume.length < 2) return { ok: false, error: "Completează numele proprietarului." };
  const telefon = normalizeazaTelefon(input.telefon ?? "");
  if (!telefon) return { ok: false, error: "Numărul de telefon nu e valid." };
  const an = input.an && Number.isInteger(input.an) && input.an >= 1950 && input.an <= new Date().getFullYear() + 1 ? input.an : null;

  const { data: clientExistent } = await supabase
    .from("clienti")
    .select("id")
    .eq("statie_id", statie.id)
    .eq("telefon", telefon)
    .order("created_at")
    .limit(1)
    .maybeSingle();

  let clientId = clientExistent?.id ?? null;
  if (!clientId) {
    const { data: creat, error } = await supabase
      .from("clienti")
      .insert({ statie_id: statie.id, nume: capitalizeName(nume), telefon })
      .select("id")
      .single();
    if (error || !creat) {
      console.error("[vehicul-client] client:", error?.message);
      return { ok: false, error: "Clientul nu a putut fi salvat (verifică permisiunile)." };
    }
    clientId = creat.id;
  }

  const { data: vehicul, error } = await supabase
    .from("vehicule")
    .insert({
      statie_id: statie.id,
      client_id: clientId,
      nr_inmatriculare: nr,
      marca: input.marca?.trim() || null,
      model: input.model?.trim() || null,
      an_fabricatie: an,
    })
    .select(COLOANE_VEHICUL)
    .single();

  if (error || !vehicul) {
    // Adăugat între timp de altcineva (UNIQUE pe stație + număr): îl folosim pe acela.
    if (error?.code === "23505") {
      const { data: intreTimp } = await supabase
        .from("vehicule")
        .select(COLOANE_VEHICUL)
        .eq("statie_id", statie.id)
        .eq("nr_inmatriculare", nr)
        .maybeSingle();
      if (intreTimp) return { ok: true, vehicul: unic(intreTimp), existent: true };
    }
    console.error("[vehicul-client] vehicul:", error?.message);
    return { ok: false, error: "Vehiculul nu a putut fi salvat (verifică permisiunile)." };
  }
  return { ok: true, vehicul: unic(vehicul), existent: false };
}
