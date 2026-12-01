"use server";

import { createClient } from "@/lib/supabase/server";
import { getStatieForUser } from "@/lib/get-user-statie";
import { revalidatePath } from "next/cache";
import { clientSchema } from "@/lib/validations/client";
import { capitalizeName } from "@/lib/format-name";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/service";
import { caiDocumenteVehicule, stergeFisiereDocumente } from "@/lib/documente-storage";
import { mesajEroare } from "@/lib/mesaj-eroare";
import { areAccesActiune, MESAJ_FARA_ACCES } from "@/lib/acces-actiune";
import type { ClientRow } from "@/components/clienti/clienti-columns";

/** Aplică Title Case pe nume/prenume înainte de salvare (păstrează valorile goale ca atare). */
function normalizeNames<T extends { nume: string; prenume?: string | undefined }>(data: T): T {
  return {
    ...data,
    nume: capitalizeName(data.nume),
    prenume: data.prenume ? capitalizeName(data.prenume) : data.prenume,
  };
}

async function getStatieId() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const statie = await getStatieForUser();
  return { supabase, statieId: statie?.id ?? null };
}

export async function createClientAction(formData: unknown) {
  const parsed = clientSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Date invalide" };
  }

  const { supabase, statieId } = await getStatieId();
  if (!statieId) return { error: "Stație negăsită" };

  const { data, error } = await supabase
    .from("clienti")
    .insert({ ...normalizeNames(parsed.data), statie_id: statieId })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      return { error: "Există deja un client cu acest telefon" };
    }
    return { error: mesajEroare(error, "clienti") };
  }

  revalidatePath("/clienti");
  return { id: data.id };
}

export async function updateClientAction(id: string, formData: unknown) {
  const parsed = clientSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Date invalide" };
  }

  const { supabase, statieId } = await getStatieId();
  if (!statieId) return { error: "Stație negăsită" };

  const { data: actualizat, error } = await supabase
    .from("clienti")
    .update(normalizeNames(parsed.data))
    .eq("id", id)
    .eq("statie_id", statieId)
    .select("id");

  if (error) return { error: mesajEroare(error, "clienti") };
  // 0 rânduri: clientul e la altă stație decât cea activă (comutată în alt tab) sau a
  // fost șters. Înainte apărea „Salvat” fără să se fi scris nimic.
  if (!actualizat?.length) return { error: "Clientul nu mai e la stația activă (poate ai schimbat stația în alt tab). Reîncarcă pagina." };

  revalidatePath("/clienti");
  revalidatePath(`/clienti/${id}`);
  return { success: true };
}

/**
 * Șterge un client FĂRĂ istoric. Cu programări (ale lui sau făcute pe vehiculele lui),
 * ștergerea ar lua cu ea inspecțiile și venitul: se refuză (și RLS-ul, migrația 026).
 */
export async function deleteClientAction(id: string): Promise<{ success: true } | { error: string }> {
  const { supabase, statieId } = await getStatieId();
  if (!statieId) return { error: "Stație negăsită" };

  // Numărat cu clientul de service: un angajat fără permisiunea „programări” nu le vede.
  const svc = createServiceClient();
  const { data: vehicule } = await svc.from("vehicule").select("id").eq("client_id", id).eq("statie_id", statieId);
  const idVehicule = (vehicule ?? []).map((v) => v.id);
  const [{ count: aleLui }, { count: peVehicule }] = await Promise.all([
    svc.from("programari").select("id", { count: "exact", head: true }).eq("client_id", id).eq("statie_id", statieId),
    idVehicule.length
      ? svc.from("programari").select("id", { count: "exact", head: true }).in("vehicul_id", idVehicule)
      : Promise.resolve({ count: 0 }),
  ]);
  const total = Math.max(aleLui ?? 0, peVehicule ?? 0);
  if (total > 0) {
    return {
      error: "Clientul are programări în istoric (inspecții, rezultate ITP) și nu poate fi șters, ca să nu se piardă istoricul.",
    };
  }

  // Vehiculele clientului se șterg în cascadă, cu documentele lor: fișierele din storage nu.
  const fisiere = await caiDocumenteVehicule(statieId, idVehicule);

  const { data: sterse, error } = await supabase
    .from("clienti")
    .delete()
    .eq("id", id)
    .eq("statie_id", statieId)
    .select("id");

  if (error) {
    console.error("[clienti] stergere:", error.code, error.message);
    return {
      error:
        error.code === "23503"
          ? "Clientul are programări în istoric și nu poate fi șters."
          : "Clientul nu a putut fi șters. Încearcă din nou.",
    };
  }
  if (!sterse?.length) return { error: "Clientul nu a putut fi șters (are istoric sau nu ai permisiunea)." };
  await stergeFisiereDocumente(fisiere);

  revalidatePath("/clienti");
  return { success: true };
}

export async function updateNoteClientAction(id: string, observatii: string) {
  const { supabase, statieId } = await getStatieId();
  if (!statieId) return { error: "Stație negăsită" };

  if (typeof observatii !== "string" || observatii.length > 10_000) {
    return { error: "Notele sunt prea lungi (maximum 10.000 de caractere)." };
  }

  const { data: actualizat, error } = await supabase
    .from("clienti")
    .update({ observatii })
    .eq("id", id)
    .eq("statie_id", statieId)
    .select("id");

  if (error) return { error: mesajEroare(error, "clienti") };
  if (!actualizat?.length) return { error: "Clientul nu mai e la stația activă (poate ai schimbat stația în alt tab). Reîncarcă pagina." };
  return { success: true };
}

/**
 * Toți clienții stației care se potrivesc căutării (pentru „Export CSV”): lista din pagină
 * are doar pagina curentă (PERF-05). Pe loturi de 200, cel mult 20.000 de rânduri.
 */
export async function exportClientiAction(
  cautare: string
): Promise<{ randuri: ClientRow[]; trunchiat: boolean } | { error: string }> {
  const { supabase, statieId } = await getStatieId();
  if (!statieId) return { error: "Stație negăsită" };
  if (!(await areAccesActiune("clienti"))) return { error: MESAJ_FARA_ACCES };

  const text = typeof cautare === "string" ? cautare.trim().slice(0, 100) : "";
  const randuri: ClientRow[] = [];
  for (let deplasare = 0; deplasare < 20_000; deplasare += 200) {
    const { data, error } = await supabase.rpc("lista_clienti_pagina", {
      p_statie_id: statieId,
      p_cautare: text || null,
      p_sortare: "created_at",
      p_crescator: false,
      p_limita: 200,
      p_deplasare: deplasare,
    });
    if (error) return { error: mesajEroare(error, "export-clienti") };
    for (const c of data ?? []) {
      randuri.push({
        id: c.id,
        statie_id: c.statie_id,
        nume: c.nume,
        prenume: c.prenume,
        telefon: c.telefon,
        email: c.email,
        sms_optin: c.sms_optin ?? true,
        created_at: c.created_at,
        nr_vehicule: c.nr_vehicule,
        nr_programari: c.nr_programari,
        ultima_programare: c.ultima_programare,
        total_cheltuit: Number(c.total_cheltuit ?? 0),
      });
    }
    if ((data?.length ?? 0) < 200) return { randuri, trunchiat: false };
  }
  return { randuri, trunchiat: true };
}
