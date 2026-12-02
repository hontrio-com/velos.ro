// Planul oferit de admin (migrația 038): un plan plătit dat manual din panou, fără
// abonament Stripe, cu termen și, la alegere, fără SMS-urile lunare incluse. Termenul
// se alege ca zi din calendarul României și ține până la sfârșitul ei; după el, cronul
// zilnic încheie planul (expira_planuri_oferite). Fără importuri de server: folosit de
// acțiunea de admin, de pagini și de teste.

import { TZDate } from "@date-fns/tz";

const FUS = "Europe/Bucharest";

/** Cel mult atâtea zile înainte se poate oferi un plan (o greșeală de tastare nu dă ani). */
export const MAX_ZILE_PLAN_OFERIT = 366;

/**
 * „2026-12-31” (o zi din calendarul României, ca din <input type="date">) → ultima
 * secundă a acelei zile, ora României, ca ISO („2026-12-31T21:59:59.000Z” iarna).
 * null pentru un text care nu e o dată reală (ex. „2026-02-31”).
 */
export function sfarsitulZileiRomania(zi: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(zi.trim());
  if (!m) return null;
  const [an, luna, z] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new TZDate(an, luna - 1, z, 23, 59, 59, FUS);
  if (d.getFullYear() !== an || d.getMonth() !== luna - 1 || d.getDate() !== z) return null;
  return new Date(d.getTime()).toISOString();
}

/** Termenul ales în panou: azi sau o zi din viitor, cel mult MAX_ZILE_PLAN_OFERIT. */
export function valideazaTermenPlanOferit(
  zi: string,
  acum: number = Date.now()
): { iso: string } | { eroare: string } {
  const iso = sfarsitulZileiRomania(zi);
  if (!iso) return { eroare: "Data de încheiere a planului nu e validă." };
  const t = new Date(iso).getTime();
  if (t <= acum) return { eroare: "Data de încheiere a planului trebuie să fie azi sau o zi din viitor." };
  if (t - acum > MAX_ZILE_PLAN_OFERIT * 86_400_000) {
    return { eroare: `Un plan se poate oferi pentru cel mult ${MAX_ZILE_PLAN_OFERIT} de zile odată.` };
  }
  return { iso };
}

/** Momentul (ISO) → ziua lui din calendarul României, „YYYY-MM-DD” (pentru <input type="date">). */
export function ziRomania(iso: string | number | Date): string {
  const d = new TZDate(new Date(iso).getTime(), FUS);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** „31 dec. 2026” — ziua termenului, în calendarul României (la fel pe server și în browser). */
export function dataScurtaRo(iso: string): string {
  return new Date(iso).toLocaleDateString("ro-RO", {
    timeZone: FUS,
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
