import "server-only";

import { headers } from "next/headers";
import { createServiceClient } from "@/lib/supabase/service";
import { cheieIp } from "@/lib/cheie-ip";

/**
 * Numără o cerere și spune dacă se încadrează în limită (ferestre fixe de timp,
 * contor atomic în baza de date — funcționează pe toate instanțele Vercel).
 * La o eroare a bazei de date lasă cererea să treacă: limita protejează costuri
 * și abuzuri, nu trebuie să blocheze utilizatorii legitimi.
 */
export async function inLimita(cheie: string, fereastraSecunde: number, maxim: number): Promise<boolean> {
  const { data, error } = await createServiceClient().rpc("consuma_limita", {
    p_cheie: cheie.slice(0, 300),
    p_fereastra_secunde: fereastraSecunde,
    p_maxim: maxim,
  });
  if (error) {
    console.error("[limita-rata]", cheie.split(":")[0], error.message);
    return true;
  }
  return data === true;
}

/** IP-ul clientului (Vercel pune IP-ul real primul în x-forwarded-for). */
export async function ipClient(): Promise<string> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "necunoscut").trim().slice(0, 64);
  return cheieIp(ip);
}

/** Mesajul afișat când limita e depășită. */
export const MESAJ_LIMITA = "Prea multe încercări într-un timp scurt. Încearcă din nou peste câteva minute.";
