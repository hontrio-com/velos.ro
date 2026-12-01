"use server";

import { createClient } from "@/lib/supabase/server";
import { sendSms, getProfileIdForStatie } from "@/lib/sms";
import { areAccesActiune, MESAJ_FARA_ACCES } from "@/lib/acces-actiune";
import { createServiceClient } from "@/lib/supabase/service";
import { unu } from "@/lib/relatie";

export async function trimiteRecenzieAction(
  programareId: string
): Promise<{ success: true } | { error: string }> {
  if (!(await areAccesActiune("programari"))) return { error: MESAJ_FARA_ACCES };
  const supabase = await createClient();

  // Fetch programare cu client + vehicul + statie
  const { data: p } = await supabase
    .from("programari")
    .select(`
      id, statie_id, status,
      rezultat:rezultate_itp(rezultat),
      client:clienti(id, nume, prenume, telefon, sms_optin),
      vehicul:vehicule(nr_inmatriculare)
    `)
    .eq("id", programareId)
    .single();

  if (!p) return { error: "Programare negăsită" };

  // Recenzia se cere doar după o inspecție încheiată cu succes (nu la „Respins”).
  const rezultat = unu(p.rezultat as { rezultat: string } | { rezultat: string }[] | null)?.rezultat;
  if (p.status !== "finalizat" || (rezultat !== "admis" && rezultat !== "readmis")) return { success: true };

  const client = Array.isArray(p.client) ? p.client[0] : p.client;

  // Skip silently dacă clientul nu are telefon sau a dezactivat SMS
  if (!client?.telefon || client.sms_optin === false) return { success: true };

  // Verifică setările recenzii pentru stație
  const { data: setari } = await (supabase as any)
    .from("setari_statie")
    .select("recenzii_activ, google_review_url")
    .eq("statie_id", p.statie_id)
    .maybeSingle();

  if (!setari?.recenzii_activ || !setari.google_review_url) return { success: true };

  // Fetch statie pentru nume
  const { data: statie } = await supabase
    .from("statii")
    .select("nume")
    .eq("id", p.statie_id)
    .single();

  const vehicul = Array.isArray(p.vehicul) ? p.vehicul[0] : p.vehicul;
  const profileId = await getProfileIdForStatie(p.statie_id);
  if (!profileId) return { error: "Owner negăsit" };

  const mesaj = `Multumim ca ati ales ${statie?.nume ?? "statia noastra"} pentru ITP-ul vehiculului ${vehicul?.nr_inmatriculare ?? ""}! Ne-ar ajuta mult o recenzie: ${setari.google_review_url}`;

  // O singură recenzie pe programare: rezervare atomică (dublu-click, „Admis” apăsat
  // de două ori, rezultat reeditat). Programarea a fost citită mai sus prin RLS.
  const db = createServiceClient();
  const { data: rezervat } = await db
    .from("programari")
    .update({ recenzie_trimisa_la: new Date().toISOString() })
    .eq("id", programareId)
    .eq("statie_id", p.statie_id)
    .is("recenzie_trimisa_la", null)
    .select("id");
  if (!rezervat?.length) return { success: true };

  // Netrimis (eroare întoarsă sau aruncată): rezervarea se eliberează, se poate reîncerca.
  const elibereaza = () => db.from("programari").update({ recenzie_trimisa_la: null }).eq("id", programareId);
  let result: Awaited<ReturnType<typeof sendSms>>;
  try {
    result = await sendSms({
      telefon: client.telefon,
      mesaj,
      profileId,
      statieId: p.statie_id,
      clientId: client.id,
    });
  } catch (err) {
    await elibereaza();
    throw err;
  }

  if (!result.success) {
    await elibereaza();
    return { error: result.error ?? "Eroare SMS" };
  }
  return { success: true };
}
