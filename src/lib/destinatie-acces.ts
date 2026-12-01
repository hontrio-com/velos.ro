import "server-only";

import type { createClient } from "@/lib/supabase/server";
import { decizieAcces, type StareAcces } from "@/lib/acces-rute";

/**
 * Unde ajunge utilizatorul imediat după autentificare: aceeași regulă ca proxy-ul,
 * aplicată pe /dashboard. Redirectul unei acțiuni server urmează intern 307-ul
 * proxy-ului, iar fără asta bara de adrese ar rămâne pe /dashboard deși pagina
 * afișată e Abonament / Onboarding / Suspendat.
 */
export async function destinatieDupaAutentificare(
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<string> {
  const { data, error } = await supabase.rpc("stare_acces");
  if (error) return "/dashboard";
  const decizie = decizieAcces("/dashboard", (data ?? null) as unknown as StareAcces | null);
  return decizie.tip === "redirect" ? decizie.catre : "/dashboard";
}
