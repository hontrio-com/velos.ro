import "server-only";

import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Verificarea TOTP rămâne valabilă pentru zona de admin atâtea ore, apoi se cere din nou. */
export const ORE_VALABILITATE_MFA = 12;

/**
 * Starea verificării în doi pași pentru un admin:
 * - „inrolare”: nu are încă un factor TOTP verificat;
 * - „verificare”: are factor, dar sesiunea nu e aal2 sau codul e mai vechi de 12 ore;
 * - „ok”: sesiune aal2, cu codul TOTP introdus în ultimele 12 ore.
 *
 * `user` e contul întors de getUser() la această cerere (citit de pe server): factorii
 * se iau de acolo, nu din copia contului salvată în cookie, care poate fi veche (ex.
 * factorul a fost activat de pe alt dispozitiv). Nivelul sesiunii (aal) și momentul
 * codului vin din tokenul de acces pe care getUser() tocmai l-a validat.
 */
export async function stareMfaAdmin(supabase: Supabase, user: User): Promise<"ok" | "inrolare" | "verificare"> {
  const areFactor = (user.factors ?? []).some((f) => f.factor_type === "totp" && f.status === "verified");
  if (!areFactor) return "inrolare";

  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !data || data.currentLevel !== "aal2") return "verificare";

  const metode = (data.currentAuthenticationMethods as Array<{ method?: string; timestamp?: number } | string>).map(
    (m) => (typeof m === "string" ? { method: m, timestamp: undefined } : m)
  );
  const totp = metode.find((m) => m.method === "totp" || m.method === "mfa/totp");
  if (!totp?.timestamp) return "verificare";
  return Date.now() - totp.timestamp * 1000 <= ORE_VALABILITATE_MFA * 3_600_000 ? "ok" : "verificare";
}

/**
 * Pentru paginile și acțiunile de admin: fără verificarea în doi pași proaspătă,
 * adminul e dus la /mfa (sau la activarea ei), nu primește o eroare generică.
 * redirect() aruncă: se apelează în afara unui try/catch.
 */
export async function cereMfaAdmin(supabase: Supabase, user: User): Promise<void> {
  const stare = await stareMfaAdmin(supabase, user);
  if (stare === "inrolare") redirect("/mfa/inrolare");
  if (stare === "verificare") redirect("/mfa");
}
