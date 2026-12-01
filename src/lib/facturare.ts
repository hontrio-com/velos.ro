import "server-only";

import * as React from "react";
import { stripe, PLAN_CONFIG } from "@/lib/stripe";
import type { createServiceClient } from "@/lib/supabase/service";
import { emiteFactura, descarcaPdfFactura, type SmartBillClientInfo } from "@/lib/smartbill";
import { problemaDateFacturare, PREFIX_DATE_FACTURARE } from "@/lib/validare-facturare";
import { sendEmail } from "@/lib/resend";
import { FacturaEmail } from "@/emails/factura";
import { adresaPentruFactura } from "@/lib/adresa-factura";

// Facturarea automată a plăților Stripe în SmartBill.
//
// O plată = o factură: facturi.referinta e UNIQUE (id-ul facturii Stripe „in_..."
// pentru abonamente, id-ul sesiunii Checkout „cs_..." pentru SMS-uri). Rândul se
// inserează ÎNAINTE de apelul SmartBill (stare „in_emitere"), deci webhook-ul,
// pagina de după plată și reconcilierea zilnică pot încerca toate în același timp:
// doar unul emite. După emitere, factura PDF pleacă pe email clientului.

type Db = ReturnType<typeof createServiceClient>;

export type TipFactura = "sms_purchase" | "subscription_new" | "subscription_renewal";

export interface PlataDeFacturat {
  profileId: string;
  tip: TipFactura;
  /** in_... (abonamente) sau cs_... (SMS). O singură factură pe referință. */
  referinta: string;
  /** Suma încasată, în moneda plății. */
  suma: number;
  moneda: string;
  /** Produsul de pe factură. */
  descriere: string;
  /** Când a fost încasată plata (ISO). */
  platitaLa: string | null;
  stripeCustomerId?: string | null;
}

export type RezultatFacturare =
  | { stare: "emisa"; facturaId: string; serie: string; numar: string }
  | { stare: "deja_emisa"; facturaId: string }
  | { stare: "in_curs"; facturaId: string }
  | { stare: "verificare_manuala"; facturaId: string; eroare: string }
  | { stare: "eroare"; facturaId: string | null; eroare: string }
  | { stare: "ignorata"; motiv: string };

/** Prefixul erorilor după care factura POATE fi emisă (fără răspuns de la SmartBill). */
export const MARCAJ_NECONFIRMAT = "NECONFIRMAT: ";

/** O emitere „in_emitere" mai veche de atât a rămas de la un proces întrerupt. */
const EMITERE_BLOCATA_MS = 15 * 60 * 1000;

/** Reîncercările automate (webhook / reconciliere) ale unei erori sigure. Adminul poate forța mai multe. */
const MAX_INCERCARI_AUTOMATE = 5;

const TARI: Record<string, string> = { RO: "Romania", MD: "Moldova", BG: "Bulgaria", HU: "Hungary", DE: "Germany", IT: "Italy", FR: "France", ES: "Spain", AT: "Austria", GB: "United Kingdom" };

export function dataRo(iso: string | null | undefined): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("ro-RO", {
    timeZone: "Europe/Bucharest",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function dataScurta(iso: string): string {
  return new Date(iso).toLocaleDateString("ro-RO", {
    timeZone: "Europe/Bucharest",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function sumaRo(suma: number, moneda: string): string {
  return `${suma.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${moneda.toUpperCase()}`;
}

/** „Abonament Velos CRM - Plan Basic (lunar), perioada 27.11.2026 - 27.12.2026" */
export function descriereAbonament(
  plan: string | null | undefined,
  ciclu: string | null | undefined,
  perioadaStart?: string | null,
  perioadaEnd?: string | null
): string {
  const nume = plan && plan in PLAN_CONFIG ? PLAN_CONFIG[plan as keyof typeof PLAN_CONFIG].name : plan ?? "";
  const baza = `Abonament Velos CRM - Plan ${nume} (${ciclu === "yearly" ? "anual" : "lunar"})`;
  return perioadaStart && perioadaEnd
    ? `${baza}, perioada ${dataScurta(perioadaStart)} - ${dataScurta(perioadaEnd)}`
    : baza;
}

export function descriereSms(cantitate: number): string {
  return `${cantitate} SMS-uri Velos CRM (credit SMS)`;
}

/** CUI fără spații, cu majuscule; null dacă lipsește. */
function normalizeazaCui(cui: string | null | undefined): string | null {
  const t = (cui ?? "").replace(/\s+/g, "").toUpperCase();
  return t || null;
}

/**
 * Datele de pe factură. Prioritate: firma trecută de client în Setări → Abonament
 * (verificată la ANAF), apoi firma introdusă în Stripe Checkout (nume + cod fiscal,
 * adresa de facturare), apoi datele stației, apoi profilul.
 */
async function dateFacturare(
  db: Db,
  profileId: string,
  stripeCustomerId?: string | null
): Promise<SmartBillClientInfo & { numeContact: string }> {
  const [{ data: profil }, { data: statii }, { data: firma }] = await Promise.all([
    db.from("profiles").select("email, full_name, stripe_customer_id").eq("id", profileId).maybeSingle(),
    db
      .from("statii")
      .select("nume, cui, adresa, oras, judet, email, activa")
      .eq("owner_id", profileId)
      .order("created_at", { ascending: true })
      .limit(5),
    // Fără migrația 017 interogarea dă eroare => firma = null => sursele de mai jos.
    db
      .from("date_facturare")
      .select("cui, denumire, nr_reg_com, adresa, localitate, judet, platitor_tva")
      .eq("profile_id", profileId)
      .maybeSingle(),
  ]);
  const statie = (statii ?? []).find((s) => s.activa) ?? statii?.[0] ?? null;

  // 0. Firma confirmată de client, cu datele oficiale de la ANAF.
  if (firma) {
    // Și pentru datele salvate înainte de normalizare (BUGBILL-24).
    const adresaOficiala = adresaPentruFactura(firma.judet, firma.localitate);
    return {
      name: firma.denumire,
      vatCode: firma.platitor_tva ? `RO${firma.cui}` : firma.cui,
      isTaxPayer: firma.platitor_tva,
      ...(firma.nr_reg_com ? { regCom: firma.nr_reg_com } : {}),
      address: firma.adresa,
      city: adresaOficiala.localitate ?? firma.localitate,
      county: adresaOficiala.judet ?? undefined,
      country: "Romania",
      email: profil?.email ?? statie?.email ?? undefined,
      numeContact: profil?.full_name || firma.denumire,
    };
  }

  type ClientStripe = {
    deleted?: boolean;
    name?: string | null;
    email?: string | null;
    address?: { line1?: string | null; line2?: string | null; city?: string | null; state?: string | null; country?: string | null } | null;
    tax_ids?: { data?: { type: string; value: string }[] };
  };
  let client: ClientStripe | null = null;
  const customerId = stripeCustomerId ?? profil?.stripe_customer_id ?? null;
  if (customerId) {
    try {
      const c = (await stripe.customers.retrieve(customerId, { expand: ["tax_ids"] })) as unknown as ClientStripe;
      if (!c.deleted) client = c;
    } catch (err) {
      console.error("[facturare] Clientul Stripe nu a putut fi citit:", customerId, err);
    }
  }

  const codFiscalStripe =
    client?.tax_ids?.data?.find((t) => t.type === "eu_vat")?.value ??
    client?.tax_ids?.data?.find((t) => t.type === "ro_tin")?.value ??
    null;
  // Identitatea fiscală dintr-o SINGURĂ sursă (nume + cod fiscal + adresă), ca pe
  // factură să nu apară numele unei firme cu adresa alteia:
  //  1. firma introdusă în Stripe Checkout (are cod fiscal);
  //  2. altfel firma stației (are CUI);
  //  3. altfel fără cod fiscal: numele din Stripe / stație / profil.
  const cuiStripe = normalizeazaCui(codFiscalStripe);
  const cuiStatie = normalizeazaCui(statie?.cui);
  const adresaStripe = client?.address?.line1 ? client.address : null;
  const adresaStatie = statie?.adresa
    ? { address: statie.adresa, city: statie.oras ?? undefined, county: statie.judet ?? undefined }
    : null;
  const dinStripe = adresaStripe
    ? {
        address: [adresaStripe.line1, adresaStripe.line2].filter(Boolean).join(", "),
        city: adresaStripe.city ?? undefined,
        county: adresaStripe.state ?? undefined,
        country: adresaStripe.country ? TARI[adresaStripe.country] ?? adresaStripe.country : "Romania",
      }
    : null;

  let name: string;
  let vatCode: string | null;
  let adresa: { address?: string; city?: string; county?: string; country?: string } | null;
  if (cuiStripe) {
    name = client?.name || statie?.nume || profil?.full_name || "Client Velos";
    vatCode = cuiStripe;
    // Adresa stației doar dacă e aceeași firmă (același cod fiscal).
    adresa = dinStripe ?? (cuiStatie === cuiStripe ? adresaStatie : null);
  } else if (cuiStatie) {
    name = statie?.nume || client?.name || profil?.full_name || "Client Velos";
    vatCode = cuiStatie;
    adresa = adresaStatie;
  } else {
    name = client?.name || statie?.nume || profil?.full_name || profil?.email || "Client Velos";
    vatCode = null;
    adresa = dinStripe ?? adresaStatie;
  }

  return {
    name: name.trim(),
    ...(vatCode ? { vatCode } : {}),
    // Plătitor de TVA = cod fiscal cu prefixul RO.
    isTaxPayer: /^RO[0-9]/.test(vatCode ?? ""),
    address: adresa?.address,
    city: adresa?.city,
    county: adresa?.county,
    country: adresa?.country ?? "Romania",
    email: profil?.email ?? client?.email ?? statie?.email ?? undefined,
    numeContact: profil?.full_name || name,
  };
}

/**
 * Emite factura unei plăți (o singură dată) și o trimite pe email. Nu aruncă.
 * Reluările automate (webhook / reconciliere) nu ating niciodată o emitere
 * neconfirmată sau întreruptă — acolo factura POATE exista deja în SmartBill.
 */
export async function factureazaPlata(
  db: Db,
  p: PlataDeFacturat,
  opts: {
    /** Admin: reia și o eroare peste limita de reîncercări automate. */
    fortat?: boolean;
    /**
     * Admin, după ce a verificat în SmartBill că factura NU există: permite reluarea
     * unei emiteri neconfirmate sau întrerupte (altfel ar putea ieși o factură dublă).
     */
    confirmatVerificare?: boolean;
  } = {}
): Promise<RezultatFacturare> {
  if (!(p.suma > 0)) return { stare: "ignorata", motiv: "Plată de 0 — fără factură." };

  const acum = new Date().toISOString();

  // ── 1. Rezervarea emiterii ────────────────────────────────────────────────
  const { data: nou, error: errIns } = await db
    .from("facturi")
    .insert({
      profile_id: p.profileId,
      tip: p.tip,
      referinta: p.referinta,
      suma: p.suma,
      moneda: p.moneda.toUpperCase(),
      descriere: p.descriere,
      platita_la: p.platitaLa,
      stare: "in_emitere",
      incercari: 1,
      actualizata_la: acum,
    })
    .select("id")
    .maybeSingle();

  let facturaId: string;
  if (nou) {
    facturaId = nou.id;
  } else {
    if (errIns && errIns.code !== "23505") {
      return { stare: "eroare", facturaId: null, eroare: `facturi: ${errIns.message}` };
    }
    // Plata are deja un rând: emisă, în curs sau eșuată.
    const { data: ex } = await db
      .from("facturi")
      .select("id, stare, eroare, incercari, actualizata_la, trimisa_la, smartbill_numar")
      .eq("referinta", p.referinta)
      .maybeSingle();
    if (!ex) return { stare: "eroare", facturaId: null, eroare: "Rândul facturii nu a putut fi citit." };

    // Are număr SmartBill => factura există, oricare ar fi starea scrisă.
    if (ex.stare === "emisa" || ex.smartbill_numar) {
      if (!ex.trimisa_la) await trimiteFacturaPeEmail(db, ex.id);
      return { stare: "deja_emisa", facturaId: ex.id };
    }

    const blocata =
      ex.stare === "in_emitere" && new Date(ex.actualizata_la).getTime() < Date.now() - EMITERE_BLOCATA_MS;
    if (ex.stare === "in_emitere" && !blocata) {
      return { stare: "in_curs", facturaId: ex.id };
    }
    if (blocata && !opts.confirmatVerificare) {
      // Procesul s-a oprit între cererea către SmartBill și salvare: factura POATE
      // exista. Devine „de verificat" — nimic nu o mai reia fără confirmarea adminului.
      const eroare = `${MARCAJ_NECONFIRMAT}emiterea a fost întreruptă — verifică în SmartBill dacă factura există înainte de reemitere.`;
      await db
        .from("facturi")
        .update({ stare: "eroare", eroare, actualizata_la: acum })
        .eq("id", ex.id)
        .eq("stare", "in_emitere")
        .eq("actualizata_la", ex.actualizata_la);
      return { stare: "verificare_manuala", facturaId: ex.id, eroare };
    }
    const neconfirmata = (ex.eroare ?? "").startsWith(MARCAJ_NECONFIRMAT);
    if (neconfirmata && !opts.confirmatVerificare) {
      return { stare: "verificare_manuala", facturaId: ex.id, eroare: ex.eroare ?? "" };
    }
    if (!opts.fortat && !opts.confirmatVerificare && (ex.incercari ?? 0) >= MAX_INCERCARI_AUTOMATE) {
      return { stare: "eroare", facturaId: ex.id, eroare: ex.eroare ?? "Prea multe încercări eșuate." };
    }

    // Reluare: doar dacă starea e încă cea citită (alt proces n-a luat-o între timp).
    // Eroarea veche se șterge, ca o reluare întreruptă să nu pară o eroare obișnuită.
    const { data: reluata } = await db
      .from("facturi")
      .update({ stare: "in_emitere", eroare: null, incercari: (ex.incercari ?? 0) + 1, actualizata_la: acum })
      .eq("id", ex.id)
      .eq("stare", ex.stare)
      .eq("actualizata_la", ex.actualizata_la)
      .is("smartbill_numar", null)
      .select("id");
    if (!reluata?.length) return { stare: "in_curs", facturaId: ex.id };
    facturaId = ex.id;
  }

  // ── 2. Emiterea în SmartBill ─────────────────────────────────────────────
  const client = await dateFacturare(db, p.profileId, p.stripeCustomerId);
  // Cod fiscal greșit sau fără adresă: NU se emite. Rămâne „eroare" (sigur: nimic
  // n-a plecat spre SmartBill), deci o reluare o emite după corectarea datelor.
  const problema = problemaDateFacturare(client);
  if (problema) {
    await db
      .from("facturi")
      .update({ stare: "eroare", eroare: problema, actualizata_la: new Date().toISOString() })
      .eq("id", facturaId);
    return { stare: "eroare", facturaId, eroare: problema };
  }
  const dataPlatii = dataRo(p.platitaLa);
  const rezultat = await emiteFactura({
    client,
    productName: p.descriere,
    amount: p.suma,
    currency: p.moneda,
    incasataCuCardul: true,
    mentions: `Plătit online cu cardul${dataPlatii ? ` pe ${dataPlatii}` : ""}. Referință plată: ${p.referinta}.`,
  });

  if (rezultat.success && rezultat.numar) {
    const serie = rezultat.serie || process.env.SMARTBILL_SERIE_FACTURA || "";
    // Factura EXISTĂ în SmartBill: salvarea se reîncearcă, altfel o reluare ar
    // emite-o de două ori (după 15 minute rândul devine oricum „de verificat").
    let salvata = false;
    for (let incercare = 1; incercare <= 3 && !salvata; incercare++) {
      const { error } = await db
        .from("facturi")
        .update({
          stare: "emisa",
          smartbill_serie: serie,
          smartbill_numar: rezultat.numar,
          emisa_la: new Date().toISOString(),
          eroare: null,
          actualizata_la: new Date().toISOString(),
        })
        .eq("id", facturaId);
      if (!error) salvata = true;
      else if (incercare < 3) await new Promise((r) => setTimeout(r, 500 * incercare));
      else {
        console.error(
          "[facturare] CRITIC: factura a fost emisă în SmartBill, dar nu a putut fi salvată:",
          p.referinta,
          serie,
          rezultat.numar,
          error.message
        );
      }
    }
    if (salvata) await trimiteFacturaPeEmail(db, facturaId);
    return { stare: "emisa", facturaId, serie, numar: rezultat.numar };
  }

  const eroare = rezultat.neconfirmat
    ? `${MARCAJ_NECONFIRMAT}${rezultat.error ?? "fără răspuns"} — verifică în SmartBill dacă factura există înainte de reîncercare.`
    : rezultat.error ?? "Eroare SmartBill necunoscută";
  await db
    .from("facturi")
    .update({ stare: "eroare", eroare, actualizata_la: new Date().toISOString() })
    .eq("id", facturaId);
  return rezultat.neconfirmat
    ? { stare: "verificare_manuala", facturaId, eroare }
    : { stare: "eroare", facturaId, eroare };
}

/**
 * Emite facturile unui cont oprite pentru date de facturare lipsă / greșite —
 * după ce clientul și-a trecut firma. Doar rândurile oprite ÎNAINTE de SmartBill
 * (stare „eroare", fără număr, eroarea începe cu PREFIX_DATE_FACTURARE), deci nu
 * pot dubla o factură. Întoarce câte s-au emis.
 */
export async function reemiteFacturiBlocate(db: Db, profileId: string): Promise<number> {
  const [{ data: randuri }, { data: profil }] = await Promise.all([
    db
      .from("facturi")
      .select("tip, referinta, suma, moneda, descriere, platita_la")
      .eq("profile_id", profileId)
      .eq("stare", "eroare")
      .is("smartbill_numar", null)
      .like("eroare", `${PREFIX_DATE_FACTURARE}%`)
      .order("created_at", { ascending: true }),
    db.from("profiles").select("stripe_customer_id").eq("id", profileId).maybeSingle(),
  ]);
  let emise = 0;
  for (const r of randuri ?? []) {
    const rezultat = await factureazaPlata(
      db,
      {
        profileId,
        tip: r.tip as TipFactura,
        referinta: r.referinta,
        suma: Number(r.suma),
        moneda: r.moneda,
        descriere: r.descriere ?? "Servicii Velos CRM",
        platitaLa: r.platita_la,
        stripeCustomerId: profil?.stripe_customer_id ?? null,
      },
      // Pornită de client: peste limita reluărilor automate (emiterile neconfirmate rămân protejate).
      { fortat: true }
    );
    if (rezultat.stare === "emisa") emise++;
    else console.error("[facturare] Reemitere eșuată după datele firmei:", r.referinta, rezultat);
  }
  return emise;
}

/**
 * Trimite pe email o factură emisă (PDF atașat; dacă SmartBill nu dă PDF-ul,
 * emailul are doar linkul către cont). O singură dată: trimisa_la e rezervat
 * atomic înainte de trimitere și eliberat dacă trimiterea eșuează.
 */
export async function trimiteFacturaPeEmail(
  db: Db,
  facturaId: string,
  opts: { retrimite?: boolean } = {}
): Promise<{ trimisa: boolean; eroare?: string }> {
  const acum = new Date().toISOString();
  let rezervare = db
    .from("facturi")
    .update({ trimisa_la: acum })
    .eq("id", facturaId)
    .eq("stare", "emisa");
  if (!opts.retrimite) rezervare = rezervare.is("trimisa_la", null);
  const { data: rows } = await rezervare.select(
    "id, profile_id, smartbill_serie, smartbill_numar, suma, moneda, descriere, platita_la, trimisa_la"
  );
  const f = rows?.[0];
  if (!f) return { trimisa: false, eroare: "Factura nu e emisă sau a fost deja trimisă." };

  const elibereaza = async () => {
    await db.from("facturi").update({ trimisa_la: null }).eq("id", facturaId).eq("trimisa_la", acum);
  };

  try {
    if (!f.profile_id || !f.smartbill_serie || !f.smartbill_numar) {
      await elibereaza();
      return { trimisa: false, eroare: "Factura nu are client sau număr." };
    }
    const { data: profil } = await db
      .from("profiles")
      .select("email, full_name")
      .eq("id", f.profile_id)
      .maybeSingle();
    if (!profil?.email) {
      await elibereaza();
      return { trimisa: false, eroare: "Clientul nu are email." };
    }

    const pdf = await descarcaPdfFactura(f.smartbill_serie, f.smartbill_numar);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://www.velos.ro";
    const rezultat = await sendEmail({
      to: profil.email,
      subject: `Factura ${f.smartbill_serie}-${f.smartbill_numar} — Velos.ro`,
      react: React.createElement(FacturaEmail, {
        numeClient: profil.full_name ?? profil.email,
        serie: f.smartbill_serie,
        numar: f.smartbill_numar,
        descriere: f.descriere ?? "Servicii Velos CRM",
        suma: sumaRo(Number(f.suma), f.moneda),
        dataPlatii: dataRo(f.platita_la),
        pdfAtasat: !!pdf,
        appUrl,
      }),
      ...(pdf
        ? {
            attachments: [
              {
                filename: `Factura-${f.smartbill_serie}-${f.smartbill_numar}.pdf`,
                content: pdf,
                contentType: "application/pdf",
              },
            ],
          }
        : {}),
    });
    if (!rezultat.success) {
      await elibereaza();
      return { trimisa: false, eroare: rezultat.error ?? "Emailul nu a putut fi trimis." };
    }
    return { trimisa: true };
  } catch (err) {
    console.error("[facturare] Trimiterea facturii pe email a eșuat:", facturaId, err);
    await elibereaza();
    return { trimisa: false, eroare: (err as Error).message };
  }
}
