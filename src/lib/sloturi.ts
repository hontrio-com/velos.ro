// Sloturile de programare ale unei zile: sursa unică pentru pagina publică (afișare)
// și pentru server (validarea rezervării). Fără importuri de server: se testează direct.

export type ProgramLucru = Record<string, { start: string; end: string } | null>;

/** Interval blocat (zi închisă = 00:00–23:59:59), ore „HH:MM” sau „HH:MM:SS”. */
export interface Blocare {
  ora_start: string;
  ora_sfarsit: string;
}

export interface SlotCalculat {
  slot: string;
  libere: number;
  total: number;
}

const ZILE = ["duminica", "luni", "marti", "miercuri", "joi", "vineri", "sambata"] as const;

/** Rezervările online: de azi până la atâtea zile înainte. */
export const ZILE_REZERVARE = 60;
/** Azi se pot rezerva doar sloturile care încep peste cel puțin atâtea minute. */
export const MARJA_MINUTE_AZI = 30;

export function esteDataIso(data: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return false;
  const [a, l, z] = data.split("-").map(Number);
  const d = new Date(Date.UTC(a, l - 1, z));
  return d.getUTCFullYear() === a && d.getUTCMonth() === l - 1 && d.getUTCDate() === z;
}

/** Cheia zilei din program_lucru („luni” … „duminica”) pentru o dată „YYYY-MM-DD”. */
export function cheieZi(data: string): (typeof ZILE)[number] {
  const [a, l, z] = data.split("-").map(Number);
  return ZILE[new Date(Date.UTC(a, l - 1, z)).getUTCDay()];
}

export function adaugaZile(data: string, zile: number): string {
  const [a, l, z] = data.split("-").map(Number);
  return new Date(Date.UTC(a, l - 1, z + zile)).toISOString().slice(0, 10);
}

export function minuteDin(ora: string): number {
  const [h, m] = ora.split(":").map(Number);
  return h * 60 + (m || 0);
}

export function oraDin(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

/** Data și minutul curent în România (serverele rulează în UTC). */
export function acumInRomania(acum: Date = new Date()): { data: string; minute: number } {
  const parti = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Bucharest",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(acum)
      .map((p) => [p.type, p.value])
  );
  return { data: `${parti.year}-${parti.month}-${parti.day}`, minute: Number(parti.hour) * 60 + Number(parti.minute) };
}

/**
 * Sloturile unei zile. `inchis` = nu se poate rezerva deloc în ziua aceasta (în afara
 * ferestrei de rezervare, zi fără program, zi închisă sau toate sloturile trecute /
 * blocate). Sloturile trecute (sau prea apropiate, azi) și cele blocate nu apar.
 */
export function sloturiZi(p: {
  program: ProgramLucru | null | undefined;
  data: string;
  durata: number;
  nrLinii: number;
  /** Programările existente (neanulate) ale zilei: un slot e ocupat de cele care se suprapun cu el. */
  programari: { ora_start: string; ora_sfarsit: string }[];
  blocari: Blocare[];
  azi: string;
  minuteAcum: number;
}): { inchis: boolean; sloturi: SlotCalculat[] } {
  const inchis = { inchis: true, sloturi: [] as SlotCalculat[] };
  if (!esteDataIso(p.data) || p.data < p.azi || p.data > adaugaZile(p.azi, ZILE_REZERVARE)) return inchis;

  const program = p.program?.[cheieZi(p.data)];
  if (!program?.start || !program?.end) return inchis;

  const durata = Number.isFinite(p.durata) && p.durata >= 5 ? Math.floor(p.durata) : 30;
  const total = Number.isFinite(p.nrLinii) && p.nrLinii >= 1 ? Math.floor(p.nrLinii) : 1;
  const inceput = minuteDin(program.start);
  const sfarsit = minuteDin(program.end);
  const primulPermis = p.data === p.azi ? p.minuteAcum + MARJA_MINUTE_AZI : -1;
  const blocari = p.blocari.map((b) => [minuteDin(b.ora_start), minuteDin(b.ora_sfarsit)] as const);
  const intervale = p.programari.map((x) => [minuteDin(x.ora_start), minuteDin(x.ora_sfarsit)] as const);

  const sloturi: SlotCalculat[] = [];
  for (let m = inceput; m + durata <= sfarsit; m += durata) {
    if (m <= primulPermis) continue;
    if (blocari.some(([s, e]) => s < m + durata && e > m)) continue;
    const slot = oraDin(m);
    const ocupate = intervale.filter(([s, e]) => s < m + durata && e > m).length;
    sloturi.push({ slot, libere: Math.max(0, total - ocupate), total });
  }
  return sloturi.length ? { inchis: false, sloturi } : inchis;
}
