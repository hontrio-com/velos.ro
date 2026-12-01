// Cine poate deschide ce rută — decizia luată în middleware la FIECARE cerere
// (pagini, navigări RSC, acțiuni server), pentru că layout-urile nu se re-execută
// la navigarea în aplicație și nu pot fi o barieră de securitate.
// Fără importuri de server: funcții pure, testabile direct.

import { stareEfectiva, areAcces } from "@/lib/acces-cont";

/** Ce întoarce funcția SQL `stare_acces()` pentru utilizatorul curent (migrația 018). */
export interface StareAcces {
  exista: boolean;
  rol?: "owner" | "angajat";
  is_admin?: boolean;
  suspendat?: boolean;
  onboarding?: boolean;
  plan?: string | null;
  status?: string | null;
  trial_expira?: string | null;
  angajat_activ?: boolean;
  permisiuni?: Record<string, boolean> | null;
  owner_plan?: string | null;
  owner_status?: string | null;
  owner_trial_expira?: string | null;
  owner_suspendat?: boolean;
}

export type DecizieAcces =
  | { tip: "continua" }
  | { tip: "redirect"; catre: string }
  /** Angajat dezactivat: sesiunea se închide. */
  | { tip: "deconectare" };

/** Rutele aplicației pentru stații (grupul (dashboard)). */
const RUTE_DASHBOARD = [
  "/dashboard",
  "/programari",
  "/calendar",
  "/clienti",
  "/vehicule",
  "/remindere",
  "/mesaje",
  "/rapoarte",
  "/setari",
  "/smart-page",
  "/angajati",
  "/ajutor",
];

/** Rămân deschise și fără un plan valabil: aici își alege planul. */
const FARA_PLAN_VALABIL = ["/setari/abonament", "/setari/profil"];

/** Doar proprietarul (sau angajatul cu permisiunea rutei, dacă are una). */
const DOAR_PROPRIETAR = ["/angajati", "/setari", "/smart-page", "/rapoarte", "/remindere"];

/** Permisiunea de angajat cerută de rută. Calendarul arată (și modifică) programările. */
const PERMISIUNE_RUTA: [string, string][] = [
  ["/programari", "programari"],
  ["/calendar", "programari"],
  ["/clienti", "clienti"],
  ["/vehicule", "vehicule"],
  ["/rapoarte", "rapoarte"],
  ["/remindere", "remindere"],
];

/** Ruta e chiar prefixul sau o subpagină a lui (pe segmente: „/programari-x” nu e „/programari”). */
export const potriveste = (cale: string, prefix: string) => cale === prefix || cale.startsWith(`${prefix}/`);

export const esteRutaAdmin = (cale: string) => potriveste(cale, "/admin");
export const esteRutaDashboard = (cale: string) => RUTE_DASHBOARD.some((r) => potriveste(cale, r));

const continua: DecizieAcces = { tip: "continua" };
const redirect = (catre: string): DecizieAcces => ({ tip: "redirect", catre });

/** Contul poate lucra cu datele stației (proprietar cu plan valabil / angajat activ al unei astfel de stații). */
export function areAccesLaDate(s: StareAcces | null, acum: number = Date.now()): boolean {
  if (!s?.exista || s.suspendat) return false;
  if (s.rol === "angajat") {
    if (!s.angajat_activ || s.owner_suspendat) return false;
    return areAcces(
      stareEfectiva({ plan: s.owner_plan, subscription_status: s.owner_status, trial_expires_at: s.owner_trial_expira }, acum)
    );
  }
  return areAcces(stareEfectiva({ plan: s.plan, subscription_status: s.status, trial_expires_at: s.trial_expira }, acum));
}

/**
 * Decizia pentru o cerere autentificată. `s` = null: starea nu s-a putut citi —
 * /admin rămâne închis, restul merge mai departe (layout-ul și paginile verifică și ele).
 */
export function decizieAcces(cale: string, s: StareAcces | null, acum: number = Date.now()): DecizieAcces {
  const admin = esteRutaAdmin(cale);
  if (!admin && !esteRutaDashboard(cale)) return continua;

  if (admin) return s?.exista && s.is_admin ? continua : redirect("/dashboard");
  if (!s?.exista) return continua;

  if (s.suspendat) return redirect("/suspendat");

  if (s.rol === "angajat") {
    if (!s.angajat_activ) return { tip: "deconectare" };
    if (!areAccesLaDate(s, acum)) return redirect("/abonament-expirat");
    const permisiuni = s.permisiuni ?? {};
    const cheie = PERMISIUNE_RUTA.find(([r]) => potriveste(cale, r))?.[1];
    const doarProprietar = DOAR_PROPRIETAR.some((r) => potriveste(cale, r));
    if ((doarProprietar && !cheie) || (cheie && !permisiuni[cheie])) return redirect("/dashboard");
    return continua;
  }

  if (!s.onboarding) return redirect("/onboarding");
  if (!areAccesLaDate(s, acum) && !FARA_PLAN_VALABIL.some((r) => potriveste(cale, r))) {
    return redirect("/setari/abonament");
  }
  return continua;
}
