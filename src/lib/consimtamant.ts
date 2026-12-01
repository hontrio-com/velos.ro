// Acordul pentru cookie-urile de marketing (Meta Pixel). Fără importuri de server:
// îl folosesc și bannerul (browser), și acțiunile server (cookie-ul din cerere).

export const COOKIE_CONSIMTAMANT = "velos_consimtamant_marketing";

/** Alegerea se păstrează 6 luni, apoi se cere din nou. */
export const DURATA_CONSIMTAMANT_SECUNDE = 180 * 24 * 3600;

/** Evenimentul care redeschide bannerul („Preferințe cookie-uri”). */
export const EVENIMENT_PREFERINTE = "velos:preferinte-cookies";

export type AlegereConsimtamant = "acceptat" | "refuzat";

export function alegereDinCookie(valoare: string | null | undefined): AlegereConsimtamant | null {
  return valoare === "acceptat" || valoare === "refuzat" ? valoare : null;
}

/** ID-ul pixelului (același pentru browser și Conversions API). */
export const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID ?? "1013846584554854";
