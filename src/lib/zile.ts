import { differenceInCalendarDays, parseISO } from "date-fns";
import { aziInRomania } from "@/lib/remindere-actualitate";

/**
 * Zile calendaristice de azi (în România) până la o dată „YYYY-MM-DD” (expirare ITP,
 * RCA, document). Aceeași valoare pe toate ecranele și în SMS-uri: 0 = azi, 1 = mâine,
 * negativ = a expirat (înainte, fiecare ecran calcula altfel, după ora dispozitivului).
 */
export function zilePanaLa(data: string, acum: number = Date.now()): number {
  return differenceInCalendarDays(parseISO(data.slice(0, 10)), parseISO(aziInRomania(acum)));
}
