import { z } from "zod";

/**
 * Adresele pe care o stație NU le poate lua ca pagină publică (velos.ro/<slug>): o rută a
 * aplicației are prioritate față de [slug], deci pagina stației nu s-ar mai vedea.
 * Rutele din src/app sunt verificate de tests/slug-statie.test.mts (o rută nouă fără
 * intrare aici pică testul).
 */
export const SLUGURI_REZERVATE: ReadonlySet<string> = new Set([
  // rutele aplicației (src/app, inclusiv grupurile (admin), (auth), (dashboard))
  "abonament-expirat", "admin", "ajutor", "angajati", "api", "auth", "booking", "calendar",
  "clienti", "confidentialitate", "cookies", "dashboard", "forgot-password", "gdpr", "login",
  "mesaje", "mfa", "onboarding", "programari", "rapoarte", "register", "remindere",
  "reset-password", "setari", "smart-page", "suspendat", "termeni", "vehicule",
  // tehnice și rute probabile în viitor
  "_next", "app", "www", "contact", "despre", "preturi", "pricing", "blog", "suport", "status",
  "cont", "logout", "signup", "signin", "static", "public", "assets",
]);

export const MESAJ_SLUG_REZERVAT = "Adresa aceasta e rezervată de platformă. Alege alta.";
export const MESAJ_SLUG_OCUPAT = "Adresa e deja folosită de altă stație. Alege alta.";

export function esteSlugRezervat(slug: string): boolean {
  return SLUGURI_REZERVATE.has(slug.trim().toLowerCase());
}

/** Adresa paginii publice a stației: aceeași regulă în wizard, Setări și pe server. */
export const slugStatieSchema = z
  .string()
  .trim()
  .min(3, "Minim 3 caractere")
  .max(60, "Maxim 60 caractere")
  .regex(/^[a-z0-9-]+$/, "Doar litere mici, cifre și cratime")
  .refine((s) => !esteSlugRezervat(s), MESAJ_SLUG_REZERVAT);
