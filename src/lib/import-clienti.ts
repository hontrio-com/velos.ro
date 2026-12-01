import { esteTelefonValid, normalizeazaTelefon } from "@/lib/phone";
import { normalizeazaNr } from "@/lib/nr-inmatriculare";

/**
 * Importul de clienți și vehicule dintr-un CSV: detectarea coloanelor și normalizarea unui
 * rând. Fără dependențe de browser sau server — folosit de fereastra de import (previzualizare)
 * și, din nou, de acțiunea server (care nu se bazează pe ce trimite browserul).
 */

export type CampImport =
  | "nume"
  | "prenume"
  | "telefon"
  | "email"
  | "nr_inmatriculare"
  | "marca"
  | "model"
  | "expirare_itp"
  | "sms_optin";

export const CAMPURI_IMPORT: { camp: CampImport; eticheta: string; obligatoriu?: boolean; sinonime: string[] }[] = [
  { camp: "nume", eticheta: "Nume", obligatoriu: true, sinonime: ["nume", "nume complet", "client", "nume client", "name", "full name", "last name", "nume si prenume"] },
  { camp: "prenume", eticheta: "Prenume", sinonime: ["prenume", "first name", "given name"] },
  { camp: "telefon", eticheta: "Telefon", obligatoriu: true, sinonime: ["telefon", "tel", "mobil", "nr telefon", "numar telefon", "phone", "mobile", "telefon mobil"] },
  { camp: "email", eticheta: "Email", sinonime: ["email", "e-mail", "mail", "adresa email"] },
  { camp: "nr_inmatriculare", eticheta: "Nr. înmatriculare", sinonime: ["nr inmatriculare", "numar inmatriculare", "nr auto", "numar auto", "inmatriculare", "nr", "numar", "plate", "license plate"] },
  { camp: "marca", eticheta: "Marcă", sinonime: ["marca", "marcă", "make", "brand"] },
  { camp: "model", eticheta: "Model", sinonime: ["model"] },
  { camp: "expirare_itp", eticheta: "Expirare ITP", sinonime: ["expirare itp", "itp", "data itp", "valabilitate itp", "itp expira", "expira itp", "scadenta itp", "data expirare itp"] },
  { camp: "sms_optin", eticheta: "Acord SMS", sinonime: ["acord sms", "sms", "accepta sms", "sms optin", "consimtamant sms"] },
];

export type MapareColoane = Partial<Record<CampImport, string>>;

/** „Nr. Înmatriculare ” → „nr inmatriculare” (fără diacritice, punctuație și spații duble). */
function cheie(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Potrivește antetele fișierului cu câmpurile importului, după nume uzuale. */
export function detecteazaColoane(antete: string[]): MapareColoane {
  const mapare: MapareColoane = {};
  const folosite = new Set<string>();
  for (const { camp, sinonime } of CAMPURI_IMPORT) {
    const chei = sinonime.map(cheie);
    const gasit = antete.find((a) => !folosite.has(a) && chei.includes(cheie(a)));
    if (gasit) {
      mapare[camp] = gasit;
      folosite.add(gasit);
    }
  }
  return mapare;
}

/** O dată din CSV („31.12.2026”, „31/12/2026”, „2026-12-31”, „31-12-26”) → „YYYY-MM-DD”, sau null. */
export function parseazaData(valoare: string | null | undefined): string | null {
  const v = (valoare ?? "").trim();
  if (!v) return null;
  let an: number, luna: number, zi: number;
  let m = v.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[ T].*)?$/);
  if (m) {
    [an, luna, zi] = [Number(m[1]), Number(m[2]), Number(m[3])];
  } else if ((m = v.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{2}|\d{4})(?:[ T].*)?$/))) {
    [zi, luna, an] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (an < 100) an += 2000;
  } else {
    return null;
  }
  if (an < 1990 || an > 2100 || luna < 1 || luna > 12 || zi < 1 || zi > 31) return null;
  const d = new Date(Date.UTC(an, luna - 1, zi));
  if (d.getUTCFullYear() !== an || d.getUTCMonth() !== luna - 1 || d.getUTCDate() !== zi) return null; // 31.02
  return `${an}-${String(luna).padStart(2, "0")}-${String(zi).padStart(2, "0")}`;
}

/** „da”, „x”, „1”, „true” → true; „nu”, „0”, „false” → false; altceva → null. */
export function parseazaDa(valoare: string | null | undefined): boolean | null {
  const v = cheie(valoare ?? "");
  if (["da", "x", "1", "true", "yes", "y", "acord"].includes(v)) return true;
  if (["nu", "0", "false", "no", "n"].includes(v)) return false;
  return null;
}

export interface RandImport {
  /** Numărul rândului din fișier (antetul = rândul 1), pentru raportul de erori. */
  rand: number;
  nume: string;
  prenume: string | null;
  telefon: string;
  email: string | null;
  nr_inmatriculare: string | null;
  marca: string | null;
  model: string | null;
  expirare_itp: string | null;
  sms_optin: boolean | null;
}

export type RezultatRand =
  | { ok: true; rand: RandImport; avertismente: string[] }
  | { ok: false; rand: number; eroare: string };

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
};

/**
 * Valorile unui rând (după mapare) → rândul normalizat, sau motivul pentru care nu se poate
 * importa. Câmpurile opționale invalide (email, dată) se ignoră, cu avertisment.
 */
export function normalizeazaRand(rand: number, valori: Partial<Record<CampImport, unknown>>): RezultatRand {
  const nume = text(valori.nume, 100);
  if (!nume || nume.length < 2) return { ok: false, rand, eroare: "Lipsește numele" };

  const telefonBrut = text(valori.telefon, 30);
  if (!telefonBrut) return { ok: false, rand, eroare: "Lipsește telefonul" };
  if (!esteTelefonValid(telefonBrut)) return { ok: false, rand, eroare: `Telefon invalid: ${telefonBrut}` };
  const telefon = normalizeazaTelefon(telefonBrut);
  if (!telefon) return { ok: false, rand, eroare: `Telefon invalid: ${telefonBrut}` };

  const avertismente: string[] = [];

  let email = text(valori.email, 200)?.toLowerCase() ?? null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    avertismente.push(`email ignorat (${email})`);
    email = null;
  }

  const nrBrut = text(valori.nr_inmatriculare, 30);
  let nr: string | null = nrBrut ? normalizeazaNr(nrBrut) : null;
  if (nr && (nr.length < 2 || nr.length > 15)) {
    avertismente.push(`nr. de înmatriculare ignorat (${nrBrut})`);
    nr = null;
  }

  const dataBruta = text(valori.expirare_itp, 30);
  const expirare = parseazaData(dataBruta);
  // Data ITP contează doar pentru un vehicul (fără număr, nu se salvează nimic).
  if (nr && dataBruta && !expirare) avertismente.push(`data ITP ignorată (${dataBruta})`);

  return {
    ok: true,
    rand: {
      rand,
      nume,
      prenume: text(valori.prenume, 100),
      telefon,
      email,
      nr_inmatriculare: nr,
      // Marca / modelul / data ITP au sens doar cu un vehicul.
      marca: nr ? text(valori.marca, 60) : null,
      model: nr ? text(valori.model, 60) : null,
      expirare_itp: nr ? expirare : null,
      sms_optin: parseazaDa(typeof valori.sms_optin === "string" ? valori.sms_optin : null),
    },
    avertismente,
  };
}

/** Cel mult atâtea rânduri într-un import și într-un lot trimis serverului. */
export const MAX_RANDURI_IMPORT = 5000;
export const MARIME_LOT_IMPORT = 200;
