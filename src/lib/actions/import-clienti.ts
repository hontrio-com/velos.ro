"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getStatieForUser } from "@/lib/get-user-statie";
import { areAccesActiune, MESAJ_FARA_ACCES } from "@/lib/acces-actiune";
import { capitalizeName, capitalizeNameOrNull } from "@/lib/format-name";
import {
  CAMPURI_IMPORT,
  MARIME_LOT_IMPORT,
  normalizeazaRand,
  type CampImport,
  type RandImport,
} from "@/lib/import-clienti";

export interface RezultatLotImport {
  clientiNoi: number;
  /** Clienți găsiți după telefon (în stație sau mai sus în fișier): reutilizați, neschimbați. */
  clientiExistenti: number;
  vehiculeNoi: number;
  /** Vehicule cu numărul deja în stație: neschimbate. */
  vehiculeExistente: number;
  erori: { rand: number; motiv: string }[];
  avertismente: { rand: number; motiv: string }[];
}

const CAMPURI = new Set<string>(CAMPURI_IMPORT.map((c) => c.camp));

const lotSchema = z
  .array(
    z.object({
      rand: z.number().int().positive().max(1_000_000),
      valori: z.record(z.string(), z.string().max(500)),
    })
  )
  .min(1)
  .max(MARIME_LOT_IMPORT);

function inBucati<T>(lista: T[], marime = 100): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < lista.length; i += marime) out.push(lista.slice(i, i + marime));
  return out;
}

/**
 * Un lot (cel mult MARIME_LOT_IMPORT rânduri) din importul CSV de clienți și vehicule în
 * stația activă. Rândurile se normalizează din nou aici (nu se bazează pe ce trimite
 * browserul). Clienții existenți (același telefon) și vehiculele existente (același număr)
 * rămân neschimbați: importul doar adaugă.
 */
export async function importaLotClientiAction(
  lot: unknown,
  optiuni: { smsOptinImplicit: boolean }
): Promise<RezultatLotImport | { error: string }> {
  if (!(await areAccesActiune("clienti"))) return { error: MESAJ_FARA_ACCES };
  const parsat = lotSchema.safeParse(lot);
  if (!parsat.success) return { error: "Lotul de import nu e valid. Reîncarcă pagina și încearcă din nou." };

  const statie = await getStatieForUser();
  if (!statie) return { error: "Stație negăsită" };
  const supabase = await createClient();
  const poateVehicule = await areAccesActiune("vehicule");
  const smsImplicit = optiuni?.smsOptinImplicit === true;

  const rezultat: RezultatLotImport = {
    clientiNoi: 0,
    clientiExistenti: 0,
    vehiculeNoi: 0,
    vehiculeExistente: 0,
    erori: [],
    avertismente: [],
  };

  // 1. Normalizare (aceeași regulă ca la previzualizare).
  const randuri: RandImport[] = [];
  for (const { rand, valori } of parsat.data) {
    const curat: Partial<Record<CampImport, string>> = {};
    for (const [k, v] of Object.entries(valori)) if (CAMPURI.has(k)) curat[k as CampImport] = v;
    const r = normalizeazaRand(rand, curat);
    if (!r.ok) {
      rezultat.erori.push({ rand: r.rand, motiv: r.eroare });
      continue;
    }
    randuri.push(r.rand);
    for (const a of r.avertismente) rezultat.avertismente.push({ rand, motiv: a });
  }
  if (randuri.length === 0) return rezultat;

  // 2. Clienții: cei existenți în stație după telefon (cel mai vechi, dacă sunt dubluri).
  const idDupaTelefon = new Map<string, string>();
  const telefoane = [...new Set(randuri.map((r) => r.telefon))];
  for (const bucata of inBucati(telefoane)) {
    const { data, error } = await supabase
      .from("clienti")
      .select("id, telefon")
      .eq("statie_id", statie.id)
      .in("telefon", bucata)
      .order("created_at", { ascending: true });
    if (error) return { error: "Clienții existenți nu au putut fi verificați. Încearcă din nou." };
    for (const c of data ?? []) if (!idDupaTelefon.has(c.telefon)) idDupaTelefon.set(c.telefon, c.id);
  }

  // Clienții noi: primul rând pentru fiecare telefon necunoscut.
  const acum = new Date().toISOString();
  const noi = new Map<string, RandImport>();
  for (const r of randuri) {
    if (idDupaTelefon.has(r.telefon) || noi.has(r.telefon)) continue;
    noi.set(r.telefon, r);
  }
  if (noi.size > 0) {
    const deInserat = [...noi.values()].map((r) => {
      const acord = r.sms_optin ?? smsImplicit;
      return {
        statie_id: statie.id,
        nume: capitalizeName(r.nume),
        prenume: capitalizeNameOrNull(r.prenume),
        telefon: r.telefon,
        email: r.email,
        // Explicit: implicitul coloanei e true, iar acordul vine doar din fișier / bifă.
        sms_optin: acord,
        sms_optin_la: acord ? acum : null,
        sms_optin_sursa: acord ? "import_csv" : null,
      };
    });
    const { data: inserati, error } = await supabase.from("clienti").insert(deInserat).select("id, telefon");
    if (error) return { error: "Clienții nu au putut fi salvați. Încearcă din nou." };
    for (const c of inserati ?? []) idDupaTelefon.set(c.telefon, c.id);
    rezultat.clientiNoi = inserati?.length ?? 0;
  }
  rezultat.clientiExistenti = randuri.length - rezultat.clientiNoi;

  // 3. Vehiculele: doar cele cu număr nou în stație.
  const cuVehicul = randuri.filter((r) => r.nr_inmatriculare);
  if (cuVehicul.length > 0 && !poateVehicule) {
    for (const r of cuVehicul) {
      rezultat.avertismente.push({ rand: r.rand, motiv: "vehicul ignorat (fără permisiunea Vehicule)" });
    }
  } else if (cuVehicul.length > 0) {
    const existente = new Set<string>();
    const numere = [...new Set(cuVehicul.map((r) => r.nr_inmatriculare as string))];
    for (const bucata of inBucati(numere)) {
      const { data, error } = await supabase
        .from("vehicule")
        .select("nr_inmatriculare")
        .eq("statie_id", statie.id)
        .in("nr_inmatriculare", bucata);
      if (error) return { ...rezultat, erori: [...rezultat.erori, { rand: cuVehicul[0].rand, motiv: "Vehiculele nu au putut fi verificate" }] };
      for (const v of data ?? []) existente.add(v.nr_inmatriculare);
    }

    const vazute = new Set<string>();
    const deInserat: {
      statie_id: string;
      client_id: string;
      nr_inmatriculare: string;
      marca: string | null;
      model: string | null;
      expirare_itp: string | null;
    }[] = [];
    for (const r of cuVehicul) {
      const nr = r.nr_inmatriculare as string;
      const clientId = idDupaTelefon.get(r.telefon);
      if (existente.has(nr) || vazute.has(nr) || !clientId) {
        rezultat.vehiculeExistente++;
        continue;
      }
      vazute.add(nr);
      deInserat.push({
        statie_id: statie.id,
        client_id: clientId,
        nr_inmatriculare: nr,
        marca: r.marca,
        model: r.model,
        expirare_itp: r.expirare_itp,
      });
    }
    if (deInserat.length > 0) {
      // Indexul unic (statie_id, nr_inmatriculare): un import simultan nu dublează vehiculul.
      const { data: inserate, error } = await supabase
        .from("vehicule")
        .upsert(deInserat, { onConflict: "statie_id,nr_inmatriculare", ignoreDuplicates: true })
        .select("id");
      if (error) {
        for (const r of cuVehicul) rezultat.erori.push({ rand: r.rand, motiv: "Vehiculul nu a putut fi salvat" });
      } else {
        rezultat.vehiculeNoi = inserate?.length ?? 0;
        rezultat.vehiculeExistente += deInserat.length - rezultat.vehiculeNoi;
      }
    }
  }

  revalidatePath("/clienti");
  revalidatePath("/vehicule");
  return rezultat;
}
