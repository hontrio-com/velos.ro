// Datele unei firme din registrul public ANAF al contribuabililor (serviciul
// PlatitorTvaRest v9). Fără dependențe: se poate folosi și testa oriunde.
import { adresaPentruFactura } from "@/lib/adresa-factura";

export interface FirmaAnaf {
  /** CUI fără prefixul RO (doar cifre). */
  cui: string;
  denumire: string;
  nrRegCom: string | null;
  /** Stradă, număr și detalii — sediul social. */
  adresa: string;
  localitate: string;
  judet: string | null;
  codPostal: string | null;
  platitorTva: boolean;
  /** Contribuabil declarat inactiv fiscal (se poate factura, dar e bine de știut). */
  inactiv: boolean;
}

export type RezultatAnaf =
  | { ok: true; firma: FirmaAnaf }
  | {
      ok: false;
      motiv: "cui_invalid" | "negasit" | "radiata" | "fara_adresa" | "indisponibil";
      mesaj: string;
    };

/** „RO 123 456" / „ro123456" / „123456" → „123456"; null dacă nu arată a CUI. */
export function cuiDinText(text: string): string | null {
  const t = text.replace(/[\s.-]/g, "").toUpperCase().replace(/^RO/, "");
  return /^[0-9]{2,10}$/.test(t) ? t : null;
}

const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

type FirmaGasita = {
  date_generale?: {
    cui?: number | string;
    denumire?: string;
    adresa?: string;
    nrRegCom?: string;
    codPostal?: string;
    stare_inregistrare?: string;
  };
  inregistrare_scop_Tva?: { scpTVA?: boolean };
  stare_inactiv?: { statusInactivi?: boolean; dataRadiere?: string };
  adresa_sediu_social?: {
    sdenumire_Strada?: string;
    snumar_Strada?: string;
    sdetalii_Adresa?: string;
    sdenumire_Localitate?: string;
    sdenumire_Judet?: string;
    scod_Postal?: string;
  };
};

const INDISPONIBIL = "ANAF nu răspunde acum. Încearcă din nou în câteva minute.";

/** Firma cu CUI-ul dat (doar cifre) din răspunsul ANAF `{ found: [...], notFound: [...] }`. */
export function firmaDinRaspunsAnaf(raspuns: unknown, cui: string): RezultatAnaf {
  const r = raspuns as { found?: unknown } | null;
  if (!r || typeof r !== "object" || !Array.isArray(r.found)) {
    return { ok: false, motiv: "indisponibil", mesaj: INDISPONIBIL };
  }
  const f = (r.found as FirmaGasita[]).find((x) => String(x?.date_generale?.cui ?? "") === cui);
  if (!f) {
    return { ok: false, motiv: "negasit", mesaj: `CUI-ul ${cui} nu apare în registrul ANAF. Verifică cifrele.` };
  }

  const g = f.date_generale ?? {};
  const stare = text(g.stare_inregistrare);
  if (/RADIERE|RADIAT/i.test(stare) || text(f.stare_inactiv?.dataRadiere)) {
    return { ok: false, motiv: "radiata", mesaj: `Firma cu CUI-ul ${cui} este radiată (ANAF: ${stare || "radiere"}).` };
  }

  const denumire = text(g.denumire);
  const s = f.adresa_sediu_social ?? {};
  const strada = text(s.sdenumire_Strada);
  const numar = text(s.snumar_Strada);
  const detalii = text(s.sdetalii_Adresa);
  // Județul și localitatea în forma de pe factură (București: sectorul; diacritice cu virgulă).
  const { judet, localitate } = adresaPentruFactura(text(s.sdenumire_Judet), text(s.sdenumire_Localitate));
  // Sediul social pe câmpuri; fără stradă (unele sate), adresa completă din datele generale.
  const adresa =
    [strada && (numar ? `${strada} nr. ${numar}` : strada), detalii].filter(Boolean).join(", ") || text(g.adresa);
  if (!denumire || !adresa || !localitate) {
    return {
      ok: false,
      motiv: "fara_adresa",
      mesaj: "ANAF nu are denumirea sau adresa completă a sediului pentru acest CUI. Scrie-ne și emitem factura manual.",
    };
  }

  return {
    ok: true,
    firma: {
      cui,
      denumire,
      nrRegCom: text(g.nrRegCom) || null,
      adresa,
      localitate,
      judet,
      codPostal: text(s.scod_Postal) || text(g.codPostal) || null,
      platitorTva: f.inregistrare_scop_Tva?.scpTVA === true,
      inactiv: f.stare_inactiv?.statusInactivi === true,
    },
  };
}
