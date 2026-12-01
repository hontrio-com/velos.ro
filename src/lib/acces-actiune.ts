import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { areAccesLaDate, type StareAcces } from "@/lib/acces-rute";

export type SectiuneAngajat = "programari" | "clienti" | "vehicule" | "rapoarte" | "remindere";

export const MESAJ_FARA_ACCES = "Contul nu are acces la această acțiune (plan inactiv, cont suspendat sau fără permisiune).";

/** Starea contului curent (rpc stare_acces), o singură citire pe cerere. null = fără sesiune sau eroare. */
export const stareAccesCurenta = cache(async (): Promise<{ stare: StareAcces | null; eroare: boolean }> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stare_acces");
  if (error) {
    console.error("[acces] stare_acces:", error.message);
    return { stare: null, eroare: true };
  }
  return { stare: (data ?? null) as unknown as StareAcces | null, eroare: false };
});

/**
 * Prima verificare din acțiunile server care lucrează cu datele stației: plan
 * valabil, cont nesuspendat, angajat activ — și, pentru angajați, permisiunea
 * secțiunii. Documentația Next cere verificarea în FIECARE acțiune: o acțiune
 * poate fi apelată direct, nu doar din pagina care o afișează.
 */
export async function areAccesActiune(sectiune?: SectiuneAngajat): Promise<boolean> {
  const { stare } = await stareAccesCurenta();
  if (!stare || !areAccesLaDate(stare)) return false;
  if (sectiune && stare.rol === "angajat" && !stare.permisiuni?.[sectiune]) return false;
  return true;
}

/** Varianta care aruncă (pentru funcțiile de context folosite de mai multe acțiuni). */
export async function cereAccesActiune(sectiune?: SectiuneAngajat): Promise<void> {
  if (!(await areAccesActiune(sectiune))) throw new Error(MESAJ_FARA_ACCES);
}
