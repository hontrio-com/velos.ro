import { JUDETE } from "@/lib/data/judete";

const faraDiacritice = (t: string) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** „ş”/„ţ” cu sedilă (cum le dă ANAF) → „ș”/„ț” cu virgulă, forma corectă în română. */
export function cuVirgule(text: string): string {
  return text.replace(/ş/g, "ș").replace(/Ş/g, "Ș").replace(/ţ/g, "ț").replace(/Ţ/g, "Ț");
}

/**
 * Județul și localitatea de la ANAF în forma de pe factură (BUGBILL-24): „MUNICIPIUL
 * BUCUREŞTI” + „Sector 6 Mun. Bucureşti” → „București” + „Sector 6” (e-Factura cere
 * sectorul ca localitate în București); „JUDEȚUL ILFOV” / „ILFOV” → „Ilfov”; diacriticele
 * cu sedilă → cu virgulă. Ce nu se recunoaște rămâne neschimbat.
 */
export function adresaPentruFactura(
  judet: string | null | undefined,
  localitate: string | null | undefined
): { judet: string | null; localitate: string | null } {
  const j = cuVirgule((judet ?? "").trim());
  const l = cuVirgule((localitate ?? "").trim());
  const jSimplu = faraDiacritice(j);

  if (jSimplu.includes("bucuresti") || faraDiacritice(l).includes("bucuresti")) {
    const sector = l.match(/sector(?:ul)?\s*([1-6])\b/i);
    return { judet: "București", localitate: sector ? `Sector ${sector[1]}` : "București" };
  }

  const fara = jSimplu.replace(/^(judetul|jud\.?)\s+/, "");
  const judetOficial = JUDETE.find((x) => faraDiacritice(x) === fara) ?? null;
  return { judet: judetOficial ?? (j || null), localitate: l || null };
}
