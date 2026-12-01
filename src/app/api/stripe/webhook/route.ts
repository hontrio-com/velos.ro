import { NextResponse, after, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { stripe, planVelos, isValidPlan } from "@/lib/stripe";
import { sendMetaEvent } from "@/lib/meta-conversions";
import { createServiceClient } from "@/lib/supabase/service";
import { getInvoicePriceId, getInvoiceSubscriptionMetadata, toIso } from "@/lib/stripe-compat";
import { crediteazaAchizitieSms } from "@/lib/sms-achizitii";
import { activeazaDinSesiune, sincronizeazaClientStripe } from "@/lib/abonamente";
import { factureazaPlata, descriereAbonament, descriereSms } from "@/lib/facturare";

export const dynamic = "force-dynamic";

// Evenimentele de configurat pe endpoint-ul din Stripe (https://www.velos.ro/api/stripe/webhook
// — fără redirect: velos.ro răspunde 307, iar Stripe nu urmează redirecturi):
//   checkout.session.completed, checkout.session.async_payment_succeeded,
//   customer.subscription.updated, customer.subscription.deleted,
//   invoice.paid, invoice.payment_failed
// Facturile SmartBill se emit idempotent (facturi.referinta UNIQUE): webhook-ul,
// pagina de după plată și reconcilierea zilnică pot încerca toate aceeași plată.

type Db = ReturnType<typeof createServiceClient>;

/** Cauta profilul dupa metadata sau, in lipsa, dupa stripe_customer_id. */
async function resolveProfileId(
  supabase: Db,
  metadataProfileId: string | undefined,
  customerId: string | null
): Promise<string | null> {
  if (metadataProfileId) return metadataProfileId;
  if (!customerId) return null;
  const { data } = await supabase
    .from("profiles")
    .select("id")
    .eq("stripe_customer_id", customerId)
    .maybeSingle();
  return data?.id ?? null;
}

function idStripe(v: string | { id: string } | null | undefined): string | null {
  if (!v) return null;
  return typeof v === "string" ? v : v.id ?? null;
}

// ── Achiziție SMS (checkout în mod "payment") ─────────────────────────────

/**
 * Creditarea trece prin adauga_credit_sms_achizitie: exact o dată per sesiune,
 * oricâte livrări ale aceluiași eveniment și oricât de repede ajunge utilizatorul
 * pe pagina de succes. Factura: tot o singură dată (factureazaPlata).
 */
async function proceseazaAchizitieSms(supabase: Db, session: Stripe.Checkout.Session) {
  const profileId = session.metadata?.profile_id;
  const cantitate = parseInt(session.metadata?.cantitate ?? "0", 10);
  if (!profileId || !cantitate || cantitate <= 0) return;

  // Metodele de plată asincrone (ex. debit SEPA) marchează sesiunea „completed"
  // înainte să ajungă banii. Creditul se dă abia la async_payment_succeeded,
  // care ajunge tot aici.
  if (session.payment_status !== "paid") {
    console.warn("[stripe/webhook] Achiziție SMS încă neplătită:", session.id, session.payment_status);
    return;
  }

  // Doar profilurile Velos (BUGBILL-22): contul Stripe e comun cu altă afacere, iar un
  // profil inexistent (șters după plată, alt sistem) ar face creditarea să eșueze la
  // nesfârșit (500 → Stripe reîncearcă 3 zile și poate dezactiva endpoint-ul).
  const { data: profilVelos } = await supabase.from("profiles").select("id").eq("id", profileId).maybeSingle();
  if (!profilVelos) {
    console.error("[stripe/webhook] Achiziție SMS pentru un profil inexistent, ignorată:", session.id);
    return;
  }

  const amount = (session.amount_total ?? 0) / 100;
  const paymentIntent = idStripe(session.payment_intent as string | { id: string } | null);

  // Eroare de bază de date => aruncă => 500 => Stripe reîncearcă (sigur: idempotent).
  await crediteazaAchizitieSms(supabase, {
    sessionId: session.id,
    profileId,
    cantitate,
    pretTotal: amount,
    paymentIntent,
  });

  // Factura nu blochează creditarea: o eroare SmartBill rămâne în facturi și se
  // reia la reconcilierea zilnică.
  const factura = await factureazaPlata(supabase, {
    profileId,
    tip: "sms_purchase",
    referinta: session.id,
    suma: amount,
    moneda: session.currency ?? "eur",
    descriere: descriereSms(cantitate),
    platitaLa: toIso(session.created) ?? new Date().toISOString(),
    stripeCustomerId: idStripe(session.customer as string | { id: string } | null),
  });
  if (factura.stare === "eroare" || factura.stare === "verificare_manuala") {
    console.error("[stripe/webhook] Factura SMS neemisă:", session.id, factura.eroare);
  }

  const { data: prof } = await supabase.from("profiles").select("email").eq("id", profileId).maybeSingle();

  // Meta — Purchase SMS (Meta deduplică după eventId); doar cu acord, după răspuns.
  after(() => sendMetaEvent({
    eventName: "Purchase",
    eventId: `sms_${session.id}`,
    sourceUrl: `${process.env.NEXT_PUBLIC_APP_URL ?? "https://velos.ro"}/remindere`,
    user: { email: prof?.email ?? undefined, externalId: profileId },
    customData: {
      value: amount,
      currency: (session.currency ?? "eur").toUpperCase(),
      content_name: `${cantitate} SMS-uri Velos`,
    },
  }).catch(console.error));
}

// ── Abonament nou (checkout în mod "subscription") ────────────────────────

async function proceseazaAbonamentNou(supabase: Db, session: Stripe.Checkout.Session) {
  const customerId = idStripe(session.customer as string | { id: string } | null);
  const profileId = await resolveProfileId(supabase, session.metadata?.profile_id, customerId);
  const subscriptionId = idStripe(session.subscription as string | { id: string } | null);

  if (!profileId || !subscriptionId || !customerId) return;
  // Doar sesiunile Velos (contul Stripe e folosit și de alte afaceri).
  const planSesiune = session.metadata?.plan;
  if (!planSesiune || !isValidPlan(planSesiune)) return;
  if (session.payment_status === "unpaid") {
    console.warn("[stripe/webhook] Abonament încă neplătit:", session.id);
    return;
  }

  // Activarea urmează abonamentul VIU din Stripe (o livrare întârziată după
  // anulare nu reactivează nimic). Eroare Stripe => aruncă => Stripe reîncearcă.
  const activare = await activeazaDinSesiune(supabase, { profileId, subscriptionId, customerId });
  if (!activare.activat) {
    console.warn("[stripe/webhook] Abonament neactivat:", subscriptionId, activare.motiv);
  }

  // Factura primei plăți — se emite oricum (plata a avut loc). Referința = factura
  // Stripe, aceeași ca la invoice.paid (subscription_create): o singură factură.
  const invoiceId = idStripe(session.invoice as string | { id: string } | null);
  if (invoiceId) {
    const factura = await factureazaPlata(supabase, {
      profileId,
      tip: "subscription_new",
      referinta: invoiceId,
      suma: (session.amount_total ?? 0) / 100,
      moneda: session.currency ?? "ron",
      descriere: descriereAbonament(
        activare.plan ?? planSesiune,
        activare.ciclu ?? session.metadata?.cycle,
        activare.perioadaStart,
        activare.perioadaEnd
      ),
      platitaLa: toIso(session.created) ?? new Date().toISOString(),
      stripeCustomerId: customerId,
    });
    if (factura.stare === "eroare" || factura.stare === "verificare_manuala") {
      console.error("[stripe/webhook] Factura abonamentului neemisă:", invoiceId, factura.eroare);
    }
  }

  if (!activare.activat) return;

  // Meta Pixel — Subscribe
  const { data: subProf } = await supabase
    .from("profiles")
    .select("email, full_name")
    .eq("id", profileId)
    .maybeSingle();
  const subNameParts = subProf?.full_name?.trim().split(/\s+/) ?? [];
  after(() => sendMetaEvent({
    eventName: "Subscribe",
    eventId: `sub_${subscriptionId}`,
    sourceUrl: `${process.env.NEXT_PUBLIC_APP_URL ?? "https://velos.ro"}/setari/abonament`,
    user: {
      email: subProf?.email ?? undefined,
      firstName: subNameParts[0],
      lastName: subNameParts.slice(1).join(" ") || undefined,
      externalId: profileId,
    },
    customData: {
      value: (session.amount_total ?? 0) / 100,
      currency: (session.currency ?? "ron").toUpperCase(),
      content_name: `Abonament ${activare.plan} ${activare.ciclu}`,
    },
  }).catch(console.error));
}

async function handleWebhook(request: NextRequest) {
  const body = await request.text();
  const sig = request.headers.get("stripe-signature");

  if (!sig) return NextResponse.json({ error: "No signature" }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch (err) {
    console.error("[stripe/webhook] Invalid signature:", err);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const supabase = createServiceClient();

  // ── Checkout finalizat: SMS (plată unică) sau abonament nou ─────────────
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.mode === "payment") await proceseazaAchizitieSms(supabase, session);
    if (session.mode === "subscription") await proceseazaAbonamentNou(supabase, session);
  }

  // ── Abonament modificat / anulat ──────────────────────────────────────
  // Nu se adoptă orbește abonamentul din eveniment: profilul se aduce la starea
  // reală din Stripe (abonamentul urmărit, sau cel mai nou viu) — evenimentele pot
  // veni în orice ordine, iar un client poate avea mai multe abonamente.
  if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    const sub = event.data.object as unknown as {
      id: string;
      customer: string | { id: string };
      metadata?: Record<string, string>;
      items?: { data?: { price?: { id?: string } }[] };
    };
    if (!planVelos(sub.items?.data?.[0]?.price?.id, sub.metadata) && !sub.metadata?.profile_id) {
      return NextResponse.json({ received: true });
    }
    const customerId = idStripe(sub.customer);
    if (customerId) {
      const schimbare = await sincronizeazaClientStripe(supabase, customerId);
      if (schimbare) console.info("[stripe/webhook] Abonament sincronizat:", sub.id, schimbare);
    }
  }

  // ── Invoice paid (prima plată sau reînnoire) ──────────────────────────
  if (event.type === "invoice.paid") {
    const invoice = event.data.object as unknown as {
      id: string;
      customer: string | null;
      billing_reason?: string | null;
      amount_paid?: number;
      currency?: string;
      status_transitions?: { paid_at?: number | null };
      lines?: { data?: { period?: { start?: number; end?: number } }[] };
    };
    const customerId = invoice.customer;
    const metadata = getInvoiceSubscriptionMetadata(invoice);
    const planInfo = planVelos(getInvoicePriceId(invoice), metadata);
    if (!customerId || !planInfo) return NextResponse.json({ received: true });

    // Profilul: după clientul Stripe sau după profile_id din metadatele abonamentului.
    const profileId = (await resolveProfileId(supabase, undefined, customerId)) ?? metadata?.profile_id ?? null;
    const { data: profile } = profileId
      ? await supabase.from("profiles").select("id").eq("id", profileId).maybeSingle()
      : { data: null };

    if (profile) {
      // Reînnoire: data de reînnoire și statusul, din Stripe.
      if (invoice.billing_reason !== "subscription_create") {
        await sincronizeazaClientStripe(supabase, customerId);
      }

      const linie = invoice.lines?.data?.[0];
      const factura = await factureazaPlata(supabase, {
        profileId: profile.id,
        tip: invoice.billing_reason === "subscription_create" ? "subscription_new" : "subscription_renewal",
        referinta: invoice.id,
        suma: (invoice.amount_paid ?? 0) / 100,
        moneda: invoice.currency ?? "ron",
        descriere: descriereAbonament(planInfo.plan, planInfo.cycle, toIso(linie?.period?.start), toIso(linie?.period?.end)),
        platitaLa: toIso(invoice.status_transitions?.paid_at) ?? new Date().toISOString(),
        stripeCustomerId: customerId,
      });
      if (factura.stare === "eroare" || factura.stare === "verificare_manuala") {
        console.error("[stripe/webhook] Factura neemisă:", invoice.id, factura.eroare);
      }
    }
  }

  // ── Invoice payment failed ────────────────────────────────────────────
  if (event.type === "invoice.payment_failed") {
    const invoice = event.data.object as unknown as { customer: string | null };
    const customerId = invoice.customer;
    if (!customerId) return NextResponse.json({ received: true });

    // Starea se citește din Stripe (BUGBILL-09): evenimentele nu vin în ordine, iar o
    // reîncercare reușită (invoice.paid) poate sosi înaintea plății eșuate; factura poate
    // fi și a celeilalte afaceri de pe contul comun. Sincronizarea scrie starea reală.
    await sincronizeazaClientStripe(supabase, customerId);
  }

  return NextResponse.json({ received: true });
}

/**
 * Wrapper cu logare: orice eroare netratata este scrisa in loguri impreuna cu
 * tipul evenimentului, apoi propagata ca 500 pentru ca Stripe sa reincerce.
 */
export async function POST(request: NextRequest) {
  try {
    return await handleWebhook(request);
  } catch (err) {
    console.error("[stripe/webhook] Eroare netratata:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Eroare interna" },
      { status: 500 }
    );
  }
}
