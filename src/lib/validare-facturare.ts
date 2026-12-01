// Validarea datelor cumpărătorului înainte de emiterea unei facturi. Fără
// dependențe de server: se poate folosi și testa oriunde.

import type { SmartBillClientInfo } from "@/lib/smartbill";

/**
 * Începutul erorii unei facturi oprite pentru date de facturare lipsă / greșite
 * (fără niciun apel SmartBill): după ce clientul își trece firma, se reemite sigur.
 */
export const PREFIX_DATE_FACTURARE = "Date de facturare de corectat";

/** Cookie-ul care ascunde 7 zile atenționarea „Adaugă CUI-ul firmei" din dashboard. */
export const COOKIE_ASCUNDE_BANNER_FACTURARE = "velos_ascunde_banner_cui";

/**
 * Cifra de control a unui cod fiscal (CUI / CIF) românesc, cu sau fără prefixul
 * RO. Algoritmul oficial: cheia 753217532 aplicată cifrelor fără cea de control,
 * aliniate la dreapta; (suma × 10) mod 11, iar 10 devine 0.
 */
export function cuiRomanValid(cod: string): boolean {
  const cifre = cod.trim().toUpperCase().replace(/^RO/, "");
  if (!/^[0-9]{2,10}$/.test(cifre)) return false;
  const cheie = "753217532";
  const corp = cifre.slice(0, -1).padStart(9, "0");
  let suma = 0;
  for (let i = 0; i < 9; i++) suma += Number(corp[i]) * Number(cheie[i]);
  return ((suma * 10) % 11) % 10 === Number(cifre[cifre.length - 1]);
}

/**
 * Ce trebuie corectat în datele cumpărătorului înainte de emitere; null = se
 * poate emite. O factură cu un cod fiscal greșit sau fără adresa cumpărătorului
 * nu respectă art. 319 din Codul fiscal și e respinsă în e-Factura: mai bine
 * emisă după corectare decât stornată.
 */
export function problemaDateFacturare(c: SmartBillClientInfo): string | null {
  const probleme: string[] = [];
  // Doar codurile românești (RO + cifre sau doar cifre): cele străine au alte reguli.
  if (c.vatCode && /^(RO)?[0-9]+$/.test(c.vatCode) && !cuiRomanValid(c.vatCode)) {
    probleme.push(`codul fiscal „${c.vatCode}” nu este valid (cifra de control nu se potrivește)`);
  }
  if (!c.address?.trim() || !c.city?.trim()) {
    probleme.push("lipsește adresa cumpărătorului (stradă și localitate)");
  }
  if (!probleme.length) return null;
  return (
    `${PREFIX_DATE_FACTURARE}: ${probleme.join("; ")}. ` +
    "Clientul își trece CUI-ul în Setări → Abonament → Date de facturare (datele se preiau de la ANAF) și factura se emite automat; " +
    "sau corectează datele în Stripe (clientul → cod fiscal și adresă) și reemite factura."
  );
}
