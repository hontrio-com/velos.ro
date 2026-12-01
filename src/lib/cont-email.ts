import "server-only";

import type { User } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";
import { inLimita } from "@/lib/limita-rata";
import { sendBunVenitEmail } from "@/lib/email";

/** Adresă normalizată: fără spații, cu litere mici (așa o păstrează Supabase Auth). */
export function normalizeazaEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function emailValid(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * Contul cu această adresă și dacă adresa e confirmată; null = nu există.
 * profiles.email e mereu cu litere mici (trigger în baza de date, migrația 024).
 * Folosit ca nimeni să nu poată prelua un cont neconfirmat (reînregistrare sau
 * invitație de angajat pe aceeași adresă).
 */
export async function contDupaEmail(email: string): Promise<{ id: string; numeComplet: string | null; confirmat: boolean } | null> {
  const db = createServiceClient();
  const { data: profil } = await db
    .from("profiles")
    .select("id, full_name")
    .eq("email", normalizeazaEmail(email))
    .maybeSingle();
  if (!profil) return null;
  const { data } = await db.auth.admin.getUserById(profil.id);
  if (!data?.user) return null;
  return { id: profil.id, numeComplet: profil.full_name, confirmat: !!data.user.email_confirmed_at };
}

/**
 * Emailul de bun venit, o singură dată, pentru un proprietar de cont a cărui adresă
 * tocmai a fost confirmată (link de confirmare, „Confirmă și alege parola” sau primul
 * login cu Google). Angajații invitați nu-l primesc. Nu aruncă.
 */
export async function trimiteBunVenitDacaAbiaConfirmat(user: User): Promise<void> {
  try {
    if (!user.email || !user.email_confirmed_at) return;
    if (Date.now() - Date.parse(user.email_confirmed_at) > 10 * 60_000) return;
    const { data: profil } = await createServiceClient()
      .from("profiles")
      .select("role, full_name")
      .eq("id", user.id)
      .maybeSingle();
    if (profil?.role === "angajat") return;
    if (!(await inLimita(`bun-venit:${user.id}`, 30 * 86_400, 1))) return;
    const nume =
      profil?.full_name ??
      (user.user_metadata?.full_name as string | undefined) ??
      (user.user_metadata?.name as string | undefined) ??
      user.email;
    const r = await sendBunVenitEmail(user.email, nume);
    if (!r.success) console.error("[bun-venit] emailul nu a plecat:", r.error);
  } catch (err) {
    console.error("[bun-venit]", err);
  }
}
