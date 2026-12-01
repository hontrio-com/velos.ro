/** Cookie-ul care păstrează pagina cerută peste autentificarea cu Google (OAuth). */
export const COOKIE_NEXT = "velos_next";

const BAZA = "https://www.velos.ro";
// Paginile unde nu are sens să revii după autentificare (sau care ar face o buclă).
const EXCLUSE = ["/login", "/register", "/forgot-password", "/reset-password", "/auth", "/api", "/mfa"];

/**
 * Pagina din aplicație la care revine utilizatorul după autentificare (?next=), sau null.
 * Doar o cale internă („/programari?id=…”): niciodată alt domeniu („//evil.com”,
 * „/\evil.com”, „https://…”, „/\t/evil.com”), paginile de autentificare sau API-ul.
 */
export function caleInternaSigura(cale: string | null | undefined): string | null {
  if (typeof cale !== "string" || cale.length === 0 || cale.length > 512) return null;
  if (!cale.startsWith("/") || cale.startsWith("//")) return null;
  // Backslash (normalizat de browser la „/”) și caractere de control (eliminate de
  // parserul de URL, „/\t/x” devine „//x”): refuzate, nu curățate.
  if (/[\\\u0000-\u001f\u007f]/.test(cale)) return null;

  let url: URL;
  try {
    url = new URL(cale, BAZA);
  } catch {
    return null;
  }
  if (url.origin !== BAZA) return null;
  if (EXCLUSE.some((r) => url.pathname === r || url.pathname.startsWith(`${r}/`))) return null;
  const rezultat = `${url.pathname}${url.search}${url.hash}`;
  // „/.//evil.com”, „/..//evil.com”: după normalizare ar deveni „//evil.com” (alt domeniu).
  if (rezultat.startsWith("//")) return null;
  return rezultat;
}
