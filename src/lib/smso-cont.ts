import "server-only";

// Starea contului SMSO al platformei (doar citiri: GET /credit-check și GET
// /senders — https://api-docs.smso.ro). Pentru panoul de admin: un cont fără
// credit a trecut neobservat 41 de zile (21.10 – 01.12.2026), timp în care
// niciun reminder nu a plecat.

const BAZA = "https://app.smso.ro/api/v1";

export interface SenderSmso {
  id: number;
  name: string;
  /** Prețul pe mesaj (segment) raportat de SMSO, în unitatea SMSO. */
  pricePerMessage: number | null;
}

export interface ContSmso {
  /** credit_value raportat de SMSO (unitatea nu e documentată; o afișăm ca atare). */
  credit: number | null;
  senders: SenderSmso[];
  /** Sender-ul folosit de platformă (SMSO_SENDER_NAME). */
  senderFolosit: string | null;
  eroare: string | null;
}

async function getSmso(cale: string, apiKey: string): Promise<unknown> {
  const res = await fetch(`${BAZA}/${cale}`, {
    method: "GET",
    headers: { "X-Authorization": apiKey },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`SMSO ${res.status} la /${cale}`);
  return res.json();
}

export async function citesteContSmso(): Promise<ContSmso> {
  const apiKey = process.env.SMSO_API_KEY;
  const senderFolosit = process.env.SMSO_SENDER_NAME ?? null;
  if (!apiKey) return { credit: null, senders: [], senderFolosit, eroare: "SMSO_API_KEY lipsește" };

  const [credit, senders] = await Promise.allSettled([
    getSmso("credit-check", apiKey),
    getSmso("senders", apiKey),
  ]);

  const valoare =
    credit.status === "fulfilled" ? Number((credit.value as { credit_value?: unknown })?.credit_value) : NaN;
  const lista =
    senders.status === "fulfilled" && Array.isArray(senders.value)
      ? (senders.value as { id?: unknown; name?: unknown; pricePerMessage?: unknown }[]).map((s) => ({
          id: Number(s.id),
          name: String(s.name ?? ""),
          pricePerMessage: Number.isFinite(Number(s.pricePerMessage)) ? Number(s.pricePerMessage) : null,
        }))
      : [];

  const eroare =
    credit.status === "rejected"
      ? (credit.reason as Error).message
      : senders.status === "rejected"
        ? (senders.reason as Error).message
        : null;

  return { credit: Number.isFinite(valoare) ? valoare : null, senders: lista, senderFolosit, eroare };
}
