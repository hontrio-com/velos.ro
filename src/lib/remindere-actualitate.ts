// Un reminder rămas „pending" (cronul a fost oprit de lipsa de credit SMSO, de
// bugetul de timp sau de o eroare) nu trebuie trimis oricând: un „ITP expiră în 3
// zile" trimis după ce ITP-ul a fost reînnoit, sau un „aveți programare astăzi"
// trimis după programare, costă un SMS și îl încurcă pe client. Funcțiile de aici
// spun dacă reminderul mai este de actualitate în momentul trimiterii.

import { TZDate } from "@date-fns/tz";
import { differenceInCalendarDays, parseISO } from "date-fns";

const FUS_ORAR = "Europe/Bucharest";

const FORMAT_ZI = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUS_ORAR,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Data de azi în România, yyyy-MM-dd. */
export function aziInRomania(acum: number = Date.now()): string {
  return FORMAT_ZI.format(new Date(acum));
}

/** Momentul (ms) la care începe o programare: data + ora, în ora României. */
export function inceputProgramare(dataProgramare: string, oraStart: string): number {
  const [an, luna, zi] = dataProgramare.split("-").map(Number);
  const [ora, minut] = oraStart.split(":").map(Number);
  return new TZDate(an, luna - 1, zi, ora || 0, minut || 0, FUS_ORAR).getTime();
}

/**
 * Fereastra în care un reminder ITP are sens: zile până la expirare (calendaristice,
 * ora României), cu o zi de toleranță sub fereastra generatorului (cronul a putut
 * întârzia o zi). Ferestrele generatorului: migrația 007.
 */
const FEREASTRA_ITP: Record<string, { min: number; max: number }> = {
  "30_zile": { min: 24, max: 30 },
  "15_zile": { min: 11, max: 15 },
  "7_zile": { min: 4, max: 7 },
  "3_zile": { min: 1, max: 3 },
  "1_zi": { min: 0, max: 1 },
  expirat: { min: -8, max: -1 },
};

/** Programarea trebuie să înceapă peste cel puțin atât, ca reminderul să mai ajute. */
const MARJA_PROGRAMARE_MS = 30 * 60 * 1000;

export interface ReminderDeVerificat {
  tip: string;
  vehicul?: { expirare_itp?: string | null } | null;
  programare?: { data_programare?: string | null; ora_start?: string | null; status?: string | null } | null;
}

/**
 * null = reminderul se poate trimite; altfel motivul pentru care se anulează.
 */
export function motivReminderNeactual(r: ReminderDeVerificat, acum: number = Date.now()): string | null {
  if (r.tip === "ziua_programarii") {
    const p = r.programare;
    if (!p?.data_programare || !p.ora_start) return "Programarea nu mai există.";
    if (p.status && p.status !== "programat" && p.status !== "in_lucru") {
      return "Programarea a fost anulată sau încheiată.";
    }
    if (inceputProgramare(p.data_programare, p.ora_start) - acum < MARJA_PROGRAMARE_MS) {
      return "Programarea a trecut — reminderul nu mai e util.";
    }
    return null;
  }

  const fereastra = FEREASTRA_ITP[r.tip];
  if (!fereastra) return null;

  const expirare = r.vehicul?.expirare_itp;
  if (!expirare) return "Vehiculul nu mai are data de expirare ITP.";
  const zile = differenceInCalendarDays(parseISO(expirare), parseISO(aziInRomania(acum)));
  if (zile > fereastra.max) return "ITP-ul a fost reînnoit — reminderul nu mai e necesar.";
  if (zile < fereastra.min) return "Reminder întârziat — nu mai corespunde datei de expirare.";
  return null;
}
