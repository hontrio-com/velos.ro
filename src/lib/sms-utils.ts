import { format, parseISO, differenceInCalendarDays } from "date-fns";
import { ro } from "date-fns/locale";

export function formatPhoneForSmso(telefon: string): string {
  const clean = telefon.replace(/\D/g, "");
  if (clean.startsWith("40")) return "+" + clean;
  if (clean.startsWith("0")) return "+4" + clean;
  return "+4" + clean;
}

export function interpolateTemplate(
  template: string,
  vars: Record<string, string | number | null | undefined>
): string {
  return Object.entries(vars).reduce(
    (text, [key, value]) =>
      text.replace(new RegExp(`\\{\\{${key}\\}\\}`, "g"), String(value ?? "")),
    template
  );
}

// ── Lungimea și costul unui SMS ──────────────────────────────────────────────
//
// Operatorii (și SMSO) facturează pe SEGMENT, nu pe mesaj:
//  - alfabetul GSM-7: 160 de caractere într-un singur SMS, 153 pe segment când
//    mesajul are mai multe părți;
//  - un singur caracter din afara GSM-7 (ă, ș, ț, î, â, emoji, ghilimele „curbe")
//    trece TOT mesajul în Unicode (UCS-2): 70 de caractere / 67 pe segment.
// Un reminder obișnuit de ~150 de caractere costă 1 segment fără diacritice și
// 3 cu o singură diacritică. De aceea orice SMS trece prin normalizeazaSms()
// înainte să plece: textul ajunge la client fără diacritice, dar costă de 2-6
// ori mai puțin.

/** Setul de bază GSM 03.38: fiecare caracter ocupă o unitate. */
const GSM7_BAZA = new Set(
  Array.from(
    "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡" +
      "ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"
  )
);

/** Extensia GSM 03.38: fiecare caracter ocupă DOUĂ unități (ESC + caracter). */
const GSM7_EXTINS = new Set(Array.from("^{}\\[~]|€"));

/** Înlocuiri explicite: diacriticele românești (ambele forme) și tipografia uzuală. */
const INLOCUIRI: Record<string, string> = {
  ă: "a", Ă: "A", â: "a", Â: "A", î: "i", Î: "I",
  ș: "s", Ș: "S", ş: "s", Ş: "S", ț: "t", Ț: "T", ţ: "t", Ţ: "T",
  "‘": "'", "’": "'", "‚": "'", "‛": "'", "′": "'", "`": "'", "´": "'",
  "“": '"', "”": '"', "„": '"', "‟": '"', "″": '"', "«": '"', "»": '"',
  "–": "-", "—": "-", "―": "-", "−": "-", "‐": "-", "‑": "-",
  "…": "...", "•": "-", "·": "-", "×": "x",
  "\t": " ", "\u00A0": " ", "\u202F": " ", "\u2007": " ", "\u2009": " ",
  "\u200A": " ", "\u2002": " ", "\u2003": " ",
  "\u200B": "", "\u200C": "", "\u200D": "", "\uFEFF": "", "\uFE0F": "",
};

function unitatiGsm7(ch: string): number | null {
  if (GSM7_BAZA.has(ch)) return 1;
  if (GSM7_EXTINS.has(ch)) return 2;
  return null;
}

/**
 * Textul trimis efectiv: doar caractere GSM-7. Diacriticele devin litere simple
 * (ă→a, ș/ş→s, ț/ţ→t), ghilimelele și liniuțele „tipografice" devin ' " -,
 * iar emoji și orice alt caracter fără echivalent sunt eliminate.
 */
export function normalizeazaSms(text: string): string {
  let rezultat = "";
  for (const ch of text) {
    if (unitatiGsm7(ch) !== null) {
      rezultat += ch;
      continue;
    }
    const inlocuit = INLOCUIRI[ch];
    if (inlocuit !== undefined) {
      rezultat += inlocuit;
      continue;
    }
    // Alte litere cu accent (á, ő, ç ...): litera de bază, dacă e în GSM-7.
    const baza = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (baza && Array.from(baza).every((c) => unitatiGsm7(c) !== null)) {
      rezultat += baza;
    }
    // Altfel (emoji, simboluri): caracterul se elimină.
  }
  return rezultat
    .replace(/ {2,}/g, " ")
    .replace(/ +\n/g, "\n")
    .replace(/\n +/g, "\n")
    .trim();
}

function segmenteGsm7(unitati: number): number {
  if (unitati === 0) return 1;
  return unitati <= 160 ? 1 : Math.ceil(unitati / 153);
}

/** Segmentele unui text trimis ca atare (fără normalizare) — doar pentru comparație. */
function segmenteBrute(text: string): number {
  let unitati = 0;
  for (const ch of text) {
    const u = unitatiGsm7(ch);
    if (u === null) {
      // Unicode: 70 de caractere UTF-16 într-un SMS, 67 pe segment.
      const lungime = text.length;
      return lungime <= 70 ? 1 : Math.ceil(lungime / 67);
    }
    unitati += u;
  }
  return segmenteGsm7(unitati);
}

export interface AnalizaSms {
  /** Textul care pleacă efectiv (doar GSM-7). */
  text: string;
  /** Lungimea în unități GSM-7 (caracterele din extensie, ex. € [ ], contează dublu). */
  caractere: number;
  /** Câte SMS-uri (segmente) facturează operatorul pentru text. */
  segmente: number;
  /** Caractere rămase până la următorul segment. */
  ramase: number;
  /** Textul original avea diacritice, emoji sau alte caractere care au fost înlocuite. */
  modificat: boolean;
  /** Segmentele pe care le-ar fi costat textul original, trimis fără normalizare. */
  segmenteFaraNormalizare: number;
}

export function analizeazaSms(original: string): AnalizaSms {
  const text = normalizeazaSms(original);
  let caractere = 0;
  for (const ch of text) caractere += unitatiGsm7(ch) ?? 0;
  const segmente = segmenteGsm7(caractere);
  const ramase = caractere <= 160 ? 160 - caractere : segmente * 153 - caractere;
  return {
    text,
    caractere,
    segmente,
    ramase,
    modificat: Array.from(original).some((ch) => unitatiGsm7(ch) === null),
    segmenteFaraNormalizare: segmenteBrute(original.trim()),
  };
}

/**
 * true: un mesaj consumă câte o unitate (din SMS-urile incluse sau din credit)
 * pentru FIECARE segment, exact cum factureaza SMSO. false: o unitate pe mesaj,
 * oricât de lung (regula de dinainte; platforma plătea diferența).
 */
export const SMS_TAXARE_PE_SEGMENT = true;

/** Plafon de siguranță: un singur mesaj nu poate depăși atâtea segmente. */
export const SMS_MAX_SEGMENTE = 6;

/** Câte unități (SMS-uri) consumă un mesaj din SMS-urile incluse / din credit. */
export function unitatiFacturate(analiza: Pick<AnalizaSms, "segmente">): number {
  return SMS_TAXARE_PE_SEGMENT ? Math.max(1, analiza.segmente) : 1;
}

/** Pentru contoarele din interfață: lungimea textului CARE PLEACĂ (normalizat). */
export function countSmsChars(text: string): {
  chars: number;
  smsCount: number;
  remaining: number;
  /** Textul pierde diacriticele / emoji la trimitere. */
  modificat: boolean;
  /** Segmentele textului dacă ar fi fost trimis cu diacritice / emoji. */
  smsCountFaraNormalizare: number;
} {
  const a = analizeazaSms(text);
  return {
    chars: a.caractere,
    smsCount: a.segmente,
    remaining: a.ramase,
    modificat: a.modificat,
    smsCountFaraNormalizare: a.segmenteFaraNormalizare,
  };
}

export function getPrenume(numeComplet: string): string {
  return numeComplet.split(" ")[0] ?? numeComplet;
}

/**
 * Construiește URL-ul paginii de programare online (Smart Page / booking).
 * Acesta este SINGURUL loc unde se definește structura URL-ului.
 * Dacă se schimbă domeniul sau calea, modifici DOAR această funcție.
 */
export function getBookingUrl(slug: string): string {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://velos.ro";
  return `${appUrl}/${slug}`;
}

/**
 * Linkul din SMS: „velos.ro/statie" — fără „https://www." (12 caractere mai puțin
 * în fiecare mesaj). Telefoanele îl recunosc ca link, iar velos.ro redirecționează
 * spre https://www.velos.ro/statie.
 */
export function getBookingUrlSms(slug: string): string {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://velos.ro";
  let host = "velos.ro";
  try {
    host = new URL(appUrl).host.replace(/^www\./, "");
  } catch {
    /* rămâne velos.ro */
  }
  return `${host}/${slug}`;
}

/** Un șablon de reminder trebuie să încapă în atâtea SMS-uri, oricare ar fi clientul. */
export const SMS_MAX_SEGMENTE_SABLON = 1;

/**
 * Valorile cele mai lungi realiste ale variabilelor de client (prenume de 12
 * litere, număr cu cratime, ziua cea mai lungă) — 99% din clienți au prenumele
 * sub 11 litere. Datele stației se iau reale.
 */
const VALORI_MAXIME_CLIENT = {
  nume: "Alexandrinaa",
  nr_inmatriculare: "CL-123-ABC",
  data_expirare: "04.12.2026",
  zile_ramase: "30",
  data: "miercuri 04 dec. 2026",
  ora: "10:30",
};

/** Textul unui șablon în cel mai rău caz (client cu valori lungi, datele reale ale stației). */
export function textSablonCelMaiRauCaz(
  sablon: string,
  statie: { nume: string; telefon?: string | null; slug?: string | null }
): string {
  return interpolateTemplate(sablon, {
    ...VALORI_MAXIME_CLIENT,
    statie: statie.nume,
    telefon_statie: statie.telefon ?? "",
    link_programare: statie.slug ? getBookingUrlSms(statie.slug) : "",
  });
}

/** Lungimea unui șablon în cel mai rău caz, cu datele reale ale stației. */
export function analizeazaSablon(
  sablon: string,
  statie: { nume: string; telefon?: string | null; slug?: string | null }
): AnalizaSms {
  return analizeazaSms(textSablonCelMaiRauCaz(sablon, statie));
}

/** Data de azi în România (yyyy-MM-dd), independent de fusul orar al serverului. */
function aziInRomania(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Bucharest",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function buildTemplateVars(params: {
  clientNume: string;
  nrInmatriculare: string;
  expirareItp?: string | null;
  dataProgramare?: string | null;
  oraProgramare?: string | null;
  statieNume: string;
  statieTelefon?: string | null;
  statieSlug?: string | null;
}): Record<string, string> {
  // Zile calendaristice (data de azi din România), nu perioade de 24 h: un ITP
  // care expiră peste 3 zile apare „3 zile" și la 10:00, nu „2 zile".
  const zileRamase = params.expirareItp
    ? differenceInCalendarDays(parseISO(params.expirareItp), parseISO(aziInRomania()))
    : 0;

  return {
    nume: getPrenume(params.clientNume),
    nr_inmatriculare: params.nrInmatriculare,
    data_expirare: params.expirareItp
      ? format(parseISO(params.expirareItp + "T12:00:00"), "dd.MM.yyyy")
      : "",
    zile_ramase: String(zileRamase),
    data: params.dataProgramare
      ? format(
          parseISO(params.dataProgramare + "T12:00:00"),
          "EEEE dd MMM yyyy",
          { locale: ro }
        )
      : "",
    ora: params.oraProgramare
      ? params.oraProgramare.slice(0, 5)
      : "",
    statie: params.statieNume,
    telefon_statie: params.statieTelefon ?? "",
    link_programare: params.statieSlug ? getBookingUrlSms(params.statieSlug) : "",
  };
}
