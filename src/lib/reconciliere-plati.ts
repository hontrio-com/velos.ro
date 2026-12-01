import "server-only";

import { stripe, planVelos } from "@/lib/stripe";
import type { createServiceClient } from "@/lib/supabase/service";
import { getInvoicePriceId, getInvoiceSubscriptionMetadata, toIso } from "@/lib/stripe-compat";
import { crediteazaAchizitieSms } from "@/lib/sms-achizitii";
import { sincronizeazaAbonament } from "@/lib/abonamente";
import { fetchAll } from "@/lib/fetch-all";
import {
  factureazaPlata,
  trimiteFacturaPeEmail,
  descriereAbonament,
  descriereSms,
  MARCAJ_NECONFIRMAT,
  type PlataDeFacturat,
} from "@/lib/facturare";

// Reconcilierea plăților Stripe cu baza de date și cu SmartBill — plasa de
// siguranță pentru evenimentele webhook pierdute (webhook-ul Stripe a fost
// configurat pe o adresă cu redirect și n-a livrat nimic până în decembrie 2026).
// Contul Stripe e folosit și de alte afaceri: se iau în calcul DOAR plățile
// clienților Velos (client Stripe legat de un profil + preț Velos / metadata Velos).

type Db = ReturnType<typeof createServiceClient>;

export interface PlataStripe extends PlataDeFacturat {
  email: string | null;
  /** Doar SMS: câte SMS-uri s-au cumpărat (pentru creditare). */
  cantitate?: number;
  paymentIntent?: string | null;
  /** Doar SMS: creditul a fost dat (există rândul în sms_purchases). */
  creditat?: boolean;
  /** Când a fost creată plata în Stripe (ISO). */
  creataLa?: string | null;
  factura: {
    id: string;
    stare: string;
    numar: string | null;
    eroare: string | null;
    trimisaLa: string | null;
  } | null;
}

type FacturaStripe = {
  id: string;
  customer: string | { id: string } | null;
  billing_reason?: string | null;
  amount_paid?: number;
  currency?: string;
  created?: number;
  status_transitions?: { paid_at?: number | null };
  lines?: { data?: { period?: { start?: number; end?: number } }[] };
};

type SesiuneStripe = {
  id: string;
  mode?: string;
  payment_status?: string;
  amount_total?: number | null;
  currency?: string | null;
  created?: number;
  customer?: string | { id: string } | null;
  payment_intent?: string | { id: string } | null;
  metadata?: Record<string, string> | null;
};

const idDin = (v: string | { id: string } | null | undefined) => (typeof v === "string" ? v : v?.id ?? null);

/** Plata unei facturi Stripe de abonament Velos; null dacă nu e a unui client Velos. */
export function plataDinFacturaStripe(
  inv: FacturaStripe,
  profil: { id: string; email: string | null } | undefined
): PlataStripe | null {
  const planInfo = planVelos(getInvoicePriceId(inv), getInvoiceSubscriptionMetadata(inv));
  if (!profil || !planInfo || !((inv.amount_paid ?? 0) > 0)) return null;
  const linie = inv.lines?.data?.[0];
  return {
    profileId: profil.id,
    email: profil.email,
    tip: inv.billing_reason === "subscription_create" ? "subscription_new" : "subscription_renewal",
    referinta: inv.id,
    suma: (inv.amount_paid ?? 0) / 100,
    moneda: (inv.currency ?? "ron").toUpperCase(),
    descriere: descriereAbonament(planInfo.plan, planInfo.cycle, toIso(linie?.period?.start), toIso(linie?.period?.end)),
    platitaLa: toIso(inv.status_transitions?.paid_at) ?? toIso(inv.created),
    stripeCustomerId: idDin(inv.customer),
    factura: null,
  };
}

/** Plata unei sesiuni Checkout de SMS Velos; null dacă nu e plătită sau nu e de SMS. */
export function plataDinSesiuneSms(
  s: SesiuneStripe,
  profil: { id: string; email: string | null } | undefined
): PlataStripe | null {
  const cantitate = parseInt(s.metadata?.cantitate ?? "0", 10);
  if (!profil || s.mode !== "payment" || s.payment_status !== "paid" || !(cantitate > 0)) return null;
  return {
    profileId: profil.id,
    email: profil.email,
    tip: "sms_purchase",
    referinta: s.id,
    suma: (s.amount_total ?? 0) / 100,
    moneda: (s.currency ?? "eur").toUpperCase(),
    descriere: descriereSms(cantitate),
    platitaLa: toIso(s.created),
    stripeCustomerId: idDin(s.customer),
    cantitate,
    paymentIntent: idDin(s.payment_intent),
    creataLa: toIso(s.created),
    factura: null,
  };
}

function inLoturi<T>(v: T[], n = 100): T[][] {
  const r: T[][] = [];
  for (let i = 0; i < v.length; i += n) r.push(v.slice(i, i + n));
  return r;
}

/** Plățile Velos încasate prin Stripe în ultimele `zile` zile, cu factura lor (dacă există). */
export async function platiStripe(db: Db, zile: number): Promise<PlataStripe[]> {
  const deLa = Math.floor(Date.now() / 1000) - Math.round(zile * 86400);

  const profiluri = await fetchAll<{ id: string; email: string | null; stripe_customer_id: string | null }>((from, to) =>
    db.from("profiles").select("id, email, stripe_customer_id").order("id", { ascending: true }).range(from, to)
  );
  const dupaClient = new Map(
    (profiluri ?? []).filter((p) => p.stripe_customer_id).map((p) => [p.stripe_customer_id as string, p])
  );
  const dupaId = new Map((profiluri ?? []).map((p) => [p.id, p]));

  const plati: PlataStripe[] = [];

  for await (const inv of stripe.invoices.list({ status: "paid", created: { gte: deLa }, limit: 100 })) {
    const f = inv as unknown as FacturaStripe;
    // Clientul: după clientul Stripe al profilului sau după profile_id din metadatele abonamentului.
    const profilId = getInvoiceSubscriptionMetadata(f)?.profile_id;
    const profil = dupaClient.get(idDin(f.customer) ?? "") ?? (profilId ? dupaId.get(profilId) : undefined);
    const plata = plataDinFacturaStripe(f, profil);
    if (plata) plati.push(plata);
  }

  for await (const ses of stripe.checkout.sessions.list({ created: { gte: deLa }, limit: 100 })) {
    const s = ses as unknown as SesiuneStripe;
    const plata = plataDinSesiuneSms(s, dupaId.get(s.metadata?.profile_id ?? ""));
    if (plata) plati.push(plata);
  }

  for (const lot of inLoturi(plati.map((p) => p.referinta))) {
    const { data } = await db
      .from("facturi")
      .select("id, referinta, stare, smartbill_serie, smartbill_numar, eroare, trimisa_la")
      .in("referinta", lot);
    for (const f of data ?? []) {
      const p = plati.find((x) => x.referinta === f.referinta);
      if (p) {
        // Are număr SmartBill => emisă, oricare ar fi starea scrisă.
        const emisa = f.stare === "emisa" || !!f.smartbill_numar;
        p.factura = {
          id: f.id,
          stare: emisa ? "emisa" : f.stare,
          numar: f.smartbill_serie && f.smartbill_numar ? `${f.smartbill_serie}-${f.smartbill_numar}` : null,
          eroare: f.eroare,
          trimisaLa: f.trimisa_la,
        };
      }
    }
  }

  const sesiuniSms = plati.filter((p) => p.tip === "sms_purchase").map((p) => p.referinta);
  for (const lot of inLoturi(sesiuniSms)) {
    const { data } = await db.from("sms_purchases").select("stripe_session_id").in("stripe_session_id", lot);
    const creditate = new Set((data ?? []).map((r) => r.stripe_session_id));
    for (const p of plati) if (p.tip === "sms_purchase") p.creditat = creditate.has(p.referinta);
  }

  return plati.sort((a, b) => (b.platitaLa ?? "").localeCompare(a.platitaLa ?? ""));
}

export interface RaportReconciliere {
  plati: number;
  facturiEmise: number;
  emailuriTrimise: number;
  crediteSms: number;
  abonamenteSincronizate: string[];
  deVerificat: string[];
  erori: string[];
}

/**
 * Pentru plățile din ultimele `zile` zile: creditează SMS-urile necreditate,
 * emite facturile lipsă, trimite facturile netrimise și sincronizează abonamentele.
 * Totul e idempotent. `pana` = momentul (ms) după care nu mai pornește lucru nou.
 */
export async function reconciliazaPlati(
  db: Db,
  {
    zile,
    pana = Number.POSITIVE_INFINITY,
    crediteazaSms = false,
  }: {
    zile: number;
    pana?: number;
    /**
     * Creditează pachetele SMS plătite și necreditate (doar cele din ultimele 7
     * zile). Doar cronul: un pachet creditat manual de admin nu are rând în
     * sms_purchases și ar fi creditat a doua oară dacă s-ar căuta mai în urmă.
     */
    crediteazaSms?: boolean;
  }
): Promise<RaportReconciliere> {
  const raport: RaportReconciliere = {
    plati: 0,
    facturiEmise: 0,
    emailuriTrimise: 0,
    crediteSms: 0,
    abonamenteSincronizate: [],
    deVerificat: [],
    erori: [],
  };

  const plati = await platiStripe(db, zile);
  raport.plati = plati.length;

  for (const p of plati) {
    if (Date.now() > pana) break;
    try {
      const recenta = !!p.creataLa && Date.now() - new Date(p.creataLa).getTime() < 7 * 86_400_000;
      if (crediteazaSms && recenta && p.tip === "sms_purchase" && p.cantitate && !p.creditat) {
        const creditat = await crediteazaAchizitieSms(db, {
          sessionId: p.referinta,
          profileId: p.profileId,
          cantitate: p.cantitate,
          pretTotal: p.suma,
          paymentIntent: p.paymentIntent ?? null,
        });
        if (creditat) raport.crediteSms++;
      }

      if (p.factura?.stare === "emisa") {
        if (!p.factura.trimisaLa) {
          const r = await trimiteFacturaPeEmail(db, p.factura.id);
          if (r.trimisa) raport.emailuriTrimise++;
        }
        continue;
      }
      if (p.factura?.eroare?.startsWith(MARCAJ_NECONFIRMAT)) {
        raport.deVerificat.push(`${p.referinta}: ${p.factura.eroare}`);
        continue;
      }

      const r = await factureazaPlata(db, p);
      if (r.stare === "emisa") raport.facturiEmise++;
      else if (r.stare === "verificare_manuala") raport.deVerificat.push(`${p.referinta}: ${r.eroare}`);
      else if (r.stare === "eroare") raport.erori.push(`${p.referinta}: ${r.eroare}`);
    } catch (err) {
      raport.erori.push(`${p.referinta}: ${(err as Error).message}`);
    }
  }

  // Abonamentele: starea din Stripe (reînnoiri, anulări, plăți restante pierdute).
  const profiluri = await fetchAll<{
    id: string;
    email: string | null;
    stripe_customer_id: string | null;
    stripe_subscription_id: string | null;
    plan: string | null;
    subscription_status: string | null;
    subscription_ends_at: string | null;
  }>((from, to) =>
    db
      .from("profiles")
      .select("id, email, stripe_customer_id, stripe_subscription_id, plan, subscription_status, subscription_ends_at")
      .not("stripe_customer_id", "is", null)
      .order("id", { ascending: true })
      .range(from, to)
  );
  for (const profil of profiluri) {
    if (Date.now() > pana) break;
    try {
      const schimbare = await sincronizeazaAbonament(db, profil);
      if (schimbare) raport.abonamenteSincronizate.push(`${profil.email}: ${schimbare}`);
    } catch (err) {
      raport.erori.push(`sincronizare ${profil.email}: ${(err as Error).message}`);
    }
  }

  return raport;
}
