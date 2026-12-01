import "server-only";

import { cuiRomanValid } from "@/lib/validare-facturare";
import { cuiDinText, firmaDinRaspunsAnaf, type RezultatAnaf } from "@/lib/anaf-firma";

// Registrul public ANAF al contribuabililor — gratuit, fără cheie de acces.
// Limitele ANAF: cel mult 100 de CUI-uri pe cerere și o cerere pe secundă.
const ANAF_URL = "https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva";
const TIMEOUT_MS = 10_000;

/** Caută firma după CUI (cu sau fără RO) la ANAF. Nu aruncă. */
export async function cautaFirmaAnaf(textCui: string): Promise<RezultatAnaf> {
  const cui = cuiDinText(textCui);
  if (!cui || !cuiRomanValid(cui)) {
    return {
      ok: false,
      motiv: "cui_invalid",
      mesaj: "CUI-ul nu este valid. Verifică cifrele (ex. 12345678 sau RO12345678).",
    };
  }
  // Data din România: ANAF răspunde pentru o zi dată, iar după miezul nopții UTC e încă „ieri".
  const azi = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Bucharest",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  try {
    const res = await fetch(ANAF_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify([{ cui: Number(cui), data: azi }]),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error("[ANAF] HTTP", res.status, "pentru CUI", cui);
      return { ok: false, motiv: "indisponibil", mesaj: "ANAF nu răspunde acum. Încearcă din nou în câteva minute." };
    }
    return firmaDinRaspunsAnaf(await res.json(), cui);
  } catch (err) {
    console.error("[ANAF] Fără răspuns pentru CUI", cui, err);
    return { ok: false, motiv: "indisponibil", mesaj: "ANAF nu răspunde acum. Încearcă din nou în câteva minute." };
  }
}
