import { esteRutaAdmin, esteRutaDashboard, potriveste } from "@/lib/acces-rute";

/**
 * Rutele pe care proxy-ul le tratează ca aplicație (cu sesiune). Potrivire pe SEGMENTE: o
 * pagină publică de stație cu slug-ul „programari-itp-ab12” nu e ruta „/programari” (cu
 * startsWith, vizitatorii ei erau trimiși la login).
 */
export const RUTE_PROTEJATE = [
  "/dashboard",
  "/programari",
  "/clienti",
  "/vehicule",
  "/remindere",
  "/mesaje",
  "/rapoarte",
  "/setari",
  "/calendar",
  "/smart-page",
  "/admin",
  "/onboarding",
];

export const RUTE_AUTENTIFICARE = ["/login", "/register", "/forgot-password"];

const RUTE_STARE_CONT = ["/mfa", "/abonament-expirat", "/suspendat"];

/** O pagină care cere sesiune: fără ea, trimite la login. */
export function esteRutaProtejata(cale: string): boolean {
  return RUTE_PROTEJATE.some((r) => potriveste(cale, r)) || esteRutaDashboard(cale);
}

/** Paginile de autentificare: cu sesiune, trimit la Dashboard. */
export function esteRutaAutentificare(cale: string): boolean {
  return RUTE_AUTENTIFICARE.some((r) => potriveste(cale, r));
}

/** Rutele care au nevoie de sesiune: aplicația, autentificarea și paginile de stare a contului. */
export function esteRutaAplicatie(cale: string): boolean {
  return (
    esteRutaDashboard(cale) ||
    esteRutaAdmin(cale) ||
    esteRutaProtejata(cale) ||
    esteRutaAutentificare(cale) ||
    RUTE_STARE_CONT.some((r) => potriveste(cale, r))
  );
}
