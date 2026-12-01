import "server-only";

import type { createServiceClient } from "@/lib/supabase/service";
import { stareEfectiva, areAcces } from "@/lib/acces-cont";
import { fetchAll } from "@/lib/fetch-all";
import { acumInRomania, sloturiZi, adaugaZile, ZILE_REZERVARE, type ProgramLucru, type SlotCalculat } from "@/lib/sloturi";

type Db = ReturnType<typeof createServiceClient>;

export interface StatieRezervare {
  id: string;
  nume: string;
  adresa: string | null;
  telefon: string | null;
  program_lucru: ProgramLucru | null;
  durata_slot_minute: number | null;
  nr_linii: number | null;
  owner_id: string;
}

/** Proprietarul poate primi programări: nesuspendat, cu abonament sau perioadă de probă valabilă. */
export function proprietarCuAcces(
  p: { plan?: string | null; subscription_status?: string | null; trial_expires_at?: string | null; suspended_at?: string | null } | null
): boolean {
  return !!p && !p.suspended_at && areAcces(stareEfectiva(p));
}

/**
 * Stația, dacă primește acum programări online: activă, cu programarea online
 * pornită, pagina publică nedezactivată și proprietarul cu acces. Altfel null.
 */
export async function statiePentruRezervare(db: Db, statieId: string): Promise<StatieRezervare | null> {
  const { data: statie } = await db
    .from("statii")
    .select("id, nume, adresa, telefon, program_lucru, durata_slot_minute, nr_linii, owner_id, booking_activ")
    .eq("id", statieId)
    .eq("activa", true)
    .maybeSingle();
  if (!statie?.booking_activ) return null;

  const [{ data: pagina }, { data: proprietar }] = await Promise.all([
    db.from("smart_page").select("activa").eq("statie_id", statieId).maybeSingle(),
    db
      .from("profiles")
      .select("plan, subscription_status, trial_expires_at, suspended_at")
      .eq("id", statie.owner_id)
      .maybeSingle(),
  ]);
  if (pagina && pagina.activa === false) return null;
  if (!proprietarCuAcces(proprietar)) return null;

  return {
    id: statie.id,
    nume: statie.nume,
    adresa: statie.adresa,
    telefon: statie.telefon,
    program_lucru: statie.program_lucru as ProgramLucru | null,
    durata_slot_minute: statie.durata_slot_minute,
    nr_linii: statie.nr_linii,
    owner_id: statie.owner_id,
  };
}

/** Sloturile unei zile pentru rezervarea online, cu ocuparea și blocările din bază. */
export async function sloturiPentruRezervare(
  db: Db,
  statie: StatieRezervare,
  data: string
): Promise<{ inchis: boolean; sloturi: SlotCalculat[] }> {
  const acum = acumInRomania();
  const [programari, { data: blocari }] = await Promise.all([
    fetchAll<{ ora_start: string }>((de, pana) =>
      db
        .from("programari")
        .select("ora_start")
        .eq("statie_id", statie.id)
        .eq("data_programare", data)
        .neq("status", "anulat")
        .order("id", { ascending: true })
        .range(de, pana)
    ),
    db.from("sloturi_blocate").select("ora_start, ora_sfarsit").eq("statie_id", statie.id).eq("data", data),
  ]);

  const ocupate: Record<string, number> = {};
  for (const p of programari) {
    const cheie = p.ora_start.slice(0, 5);
    ocupate[cheie] = (ocupate[cheie] ?? 0) + 1;
  }

  return sloturiZi({
    program: statie.program_lucru,
    data,
    durata: statie.durata_slot_minute ?? 30,
    nrLinii: statie.nr_linii ?? 1,
    ocupate,
    blocari: blocari ?? [],
    azi: acum.data,
    minuteAcum: acum.minute,
  });
}

/** Zilele închise toată ziua (sărbători, concedii) din fereastra de rezervare, pentru calendar. */
export async function zileInchiseViitoare(db: Db, statieId: string): Promise<string[]> {
  const azi = acumInRomania().data;
  const { data } = await db
    .from("sloturi_blocate")
    .select("data, ora_start, ora_sfarsit")
    .eq("statie_id", statieId)
    .gte("data", azi)
    .lte("data", adaugaZile(azi, ZILE_REZERVARE))
    .order("data");
  return [
    ...new Set(
      (data ?? [])
        .filter((b) => b.ora_start.slice(0, 5) === "00:00" && b.ora_sfarsit.slice(0, 5) >= "23:59")
        .map((b) => b.data)
    ),
  ];
}
