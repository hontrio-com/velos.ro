import "server-only";

/**
 * SmartBill Cloud API client — https://ws.smartbill.ro/SBORO/api
 *
 * Env vars necesare:
 *   SMARTBILL_EMAIL          — email-ul contului SmartBill Cloud
 *   SMARTBILL_TOKEN          — token-ul API din Contul meu > Integrari > API
 *   SMARTBILL_CIF            — CIF-ul firmei emitente (platforma noastră)
 *   SMARTBILL_SERIE_FACTURA  — seria de facturi din SmartBill (ex: "FC")
 *   SMARTBILL_TVA_PROCENT    — cota TVA; nesetat / "0" = firmă NEPLĂTITOARE de TVA
 *                              (situația la 01.12.2026, confirmată de SmartBill)
 *   SMARTBILL_TVA_NUME       — denumirea cotei din SmartBill, doar pentru plătitori
 */

const SMARTBILL_BASE = "https://ws.smartbill.ro/SBORO/api";
const TIMEOUT_MS = 20_000;

function getAuthHeader(): string {
  const email = process.env.SMARTBILL_EMAIL ?? "";
  const token = process.env.SMARTBILL_TOKEN ?? "";
  return "Basic " + Buffer.from(`${email}:${token}`).toString("base64");
}

export function smartbillConfigurat(): boolean {
  return !!(
    process.env.SMARTBILL_EMAIL &&
    process.env.SMARTBILL_TOKEN &&
    process.env.SMARTBILL_CIF &&
    process.env.SMARTBILL_SERIE_FACTURA
  );
}

export interface SmartBillClientInfo {
  name: string;
  vatCode?: string;
  /** Nr. de înregistrare la Registrul Comerțului (de la ANAF). */
  regCom?: string;
  isTaxPayer?: boolean;
  address?: string;
  city?: string;
  county?: string;
  country?: string;
  email?: string;
}

export interface EmiteFacturaInput {
  client: SmartBillClientInfo;
  /** Denumirea produsului/serviciului pe factură */
  productName: string;
  /** Suma totală — exact ce a plătit clientul */
  amount: number;
  /** Codul ISO al monedei: "RON", "EUR" */
  currency: string;
  /** Mențiuni tipărite pe factură (ex. plata online, referința plății). */
  mentions?: string;
  /** Suma a fost deja încasată cu cardul (Stripe): factura se emite încasată. */
  incasataCuCardul?: boolean;
}

export interface EmiteFacturaResult {
  success: boolean;
  serie?: string;
  numar?: string;
  error?: string;
  /**
   * Cererea a plecat, dar răspunsul lipsește sau nu se poate citi: factura POATE
   * să fi fost emisă. Nu se reîncearcă automat (ar putea rezulta o factură dublă).
   */
  neconfirmat?: boolean;
}

function corpFactura(input: EmiteFacturaInput, cuIncasare: boolean) {
  const cif = process.env.SMARTBILL_CIF!;
  const serie = process.env.SMARTBILL_SERIE_FACTURA!;
  const tvaProc = parseFloat(process.env.SMARTBILL_TVA_PROCENT ?? "0") || 0;
  const currency = input.currency.toUpperCase();
  // Data din România (după miezul nopții, data UTC ar fi încă ziua de ieri).
  const azi = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Bucharest",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  return {
    companyVatCode: cif,
    client: {
      name: input.client.name,
      ...(input.client.vatCode ? { vatCode: input.client.vatCode } : {}),
      ...(input.client.regCom ? { regCom: input.client.regCom } : {}),
      isTaxPayer: input.client.isTaxPayer ?? false,
      ...(input.client.address ? { address: input.client.address } : {}),
      ...(input.client.city ? { city: input.client.city } : {}),
      ...(input.client.county ? { county: input.client.county } : {}),
      country: input.client.country ?? "Romania",
      ...(input.client.email ? { email: input.client.email } : {}),
      // Clientul se salvează în nomenclatorul SmartBill (ca până acum).
      saveToDb: true,
    },
    isDraft: false,
    issueDate: azi,
    dueDate: azi,
    seriesName: serie,
    currency,
    language: "RO",
    precision: 2,
    ...(input.mentions ? { mentions: input.mentions } : {}),
    products: [
      {
        name: input.productName,
        measuringUnitName: "buc",
        currency,
        quantity: 1,
        price: input.amount,
        isService: true,
        saveToDb: false,
        // Neplătitor de TVA: fără cote pe factură. Plătitor: prețul include TVA.
        ...(tvaProc > 0
          ? {
              isTaxIncluded: true,
              taxName: process.env.SMARTBILL_TVA_NUME ?? "Normala",
              taxPercentage: tvaProc,
            }
          : {}),
      },
    ],
    // Plata a fost încasată online, cu cardul: factura apare încasată în SmartBill.
    ...(cuIncasare ? { payment: { value: input.amount, type: "Card", isCash: false } } : {}),
  };
}

async function posteazaFactura(body: unknown): Promise<EmiteFacturaResult> {
  let res: Response;
  try {
    res = await fetch(`${SMARTBILL_BASE}/invoice`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: getAuthHeader(),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    console.error("[SmartBill] Fără răspuns:", err);
    return { success: false, neconfirmat: true, error: `Fără răspuns de la SmartBill: ${(err as Error).message}` };
  }

  let json: { errorText?: string; series?: string; number?: string } | null = null;
  try {
    json = await res.json();
  } catch {
    return { success: false, neconfirmat: true, error: `Răspuns SmartBill necitibil (HTTP ${res.status})` };
  }

  // Un număr de factură înseamnă că factura EXISTĂ — chiar dacă vine și un mesaj
  // de eroare (ex. despre încasare); tratată ca eșec, o reluare ar dubla factura.
  if (json?.number) {
    if (json.errorText) console.warn("[SmartBill] Factură emisă cu avertisment:", json.number, json.errorText);
    return { success: true, serie: json.series || process.env.SMARTBILL_SERIE_FACTURA, numar: json.number };
  }
  if (json?.errorText) {
    console.error("[SmartBill] Eroare API:", json.errorText);
    return { success: false, error: json.errorText };
  }
  return { success: false, neconfirmat: true, error: `SmartBill nu a întors numărul facturii (HTTP ${res.status})` };
}

/**
 * Emite o factură în SmartBill Cloud. Nu aruncă: orice problemă e în rezultat.
 * Dacă SmartBill refuză doar încasarea (plata cu cardul), factura se emite fără
 * ea — încasarea se poate înregistra apoi din SmartBill.
 */
export async function emiteFactura(input: EmiteFacturaInput): Promise<EmiteFacturaResult> {
  if (!smartbillConfigurat()) {
    console.warn("[SmartBill] Credentiale lipsă — factura nu va fi emisă");
    return { success: false, error: "SmartBill neconfigurat (lipsesc variabilele SMARTBILL_*)" };
  }

  const rezultat = await posteazaFactura(corpFactura(input, !!input.incasataCuCardul));
  if (
    !rezultat.success &&
    !rezultat.neconfirmat &&
    input.incasataCuCardul &&
    /încas|incas|chitan|payment/i.test(rezultat.error ?? "")
  ) {
    console.warn("[SmartBill] Încasarea a fost refuzată — reemit factura fără încasare:", rezultat.error);
    return posteazaFactura(corpFactura(input, false));
  }
  return rezultat;
}

/** PDF-ul unei facturi emise; null dacă SmartBill nu îl poate da acum. */
export async function descarcaPdfFactura(serie: string, numar: string): Promise<Buffer | null> {
  if (!smartbillConfigurat()) return null;
  const cif = process.env.SMARTBILL_CIF!;
  const url =
    `${SMARTBILL_BASE}/invoice/pdf?cif=${encodeURIComponent(cif)}` +
    `&seriesname=${encodeURIComponent(serie)}&number=${encodeURIComponent(numar)}`;
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/octet-stream", Authorization: getAuthHeader() },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error("[SmartBill] PDF indisponibil:", serie, numar, res.status);
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    // Un PDF începe cu „%PDF"; altfel e un mesaj de eroare (JSON).
    if (buf.subarray(0, 4).toString() !== "%PDF") {
      console.error("[SmartBill] PDF invalid:", serie, numar, buf.subarray(0, 200).toString());
      return null;
    }
    return buf;
  } catch (err) {
    console.error("[SmartBill] PDF eșuat:", serie, numar, err);
    return null;
  }
}

/** Verifică credențialele și seria configurată (GET /series) — pentru panoul de admin. */
export async function verificaSmartBill(): Promise<{
  ok: boolean;
  serie: string | null;
  urmatorulNumar: number | null;
  eroare: string | null;
}> {
  const serie = process.env.SMARTBILL_SERIE_FACTURA ?? null;
  if (!smartbillConfigurat()) {
    return { ok: false, serie, urmatorulNumar: null, eroare: "Lipsesc variabilele SMARTBILL_* în mediul de producție." };
  }
  try {
    const res = await fetch(
      `${SMARTBILL_BASE}/series?cif=${encodeURIComponent(process.env.SMARTBILL_CIF!)}&type=f`,
      {
        method: "GET",
        headers: { Accept: "application/json", Authorization: getAuthHeader() },
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
    const json = (await res.json().catch(() => null)) as
      | { errorText?: string; list?: { name: string; nextNumber: number }[] }
      | null;
    if (!res.ok || !json || json.errorText) {
      return { ok: false, serie, urmatorulNumar: null, eroare: json?.errorText || `HTTP ${res.status}` };
    }
    const gasita = json.list?.find((s) => s.name === serie);
    if (!gasita) {
      return { ok: false, serie, urmatorulNumar: null, eroare: `Seria „${serie}" nu există în SmartBill.` };
    }
    return { ok: true, serie, urmatorulNumar: gasita.nextNumber, eroare: null };
  } catch (err) {
    return { ok: false, serie, urmatorulNumar: null, eroare: (err as Error).message };
  }
}
