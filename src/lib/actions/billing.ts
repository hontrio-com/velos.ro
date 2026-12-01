"use server";

import { after } from "next/server";
import type Stripe from "stripe";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { stripe, isValidPlan } from "@/lib/stripe";
import { crediteazaAchizitieSms } from "@/lib/sms-achizitii";
import { activeazaDinSesiune } from "@/lib/abonamente";
import { factureazaPlata, descriereAbonament, descriereSms } from "@/lib/facturare";
import { toIso } from "@/lib/stripe-compat";

/**
 * Fulfills an SMS purchase session idempotently.
 * Called from the success page as a fallback in case the webhook failed.
 *
 * Creditarea trece prin adauga_credit_sms_achizitie (migrația 012): webhook-ul și
 * această funcție pot rula simultan, dar contul se creditează o singură dată.
 * Aici DOAR se creditează (soldul apare imediat pe pagina de succes); factura o
 * emite exclusiv webhook-ul, la fiecare sesiune plătită.
 *
 * `pending: true` — sesiune finalizată, dar plata asincronă (ex. debit SEPA) nu a
 * fost încă confirmată; creditul vine din webhook la async_payment_succeeded.
 */
export async function fulfillSmsSessionAction(
  sessionId: string
): Promise<{ success: boolean; cantitate?: number; alreadyFulfilled?: boolean; pending?: boolean }> {
  if (!sessionId?.startsWith("cs_")) {
    return { success: false };
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false };

  const serviceClient = createServiceClient();

  // Scurtătură: webhook-ul a ajuns deja — nu mai întrebăm Stripe.
  // Doar achizițiile proprii: cantitatea întoarsă ajunge în bannerul paginii.
  const { data: existing } = await serviceClient
    .from("sms_purchases")
    .select("cantitate")
    .eq("stripe_session_id", sessionId)
    .eq("profile_id", user.id)
    .maybeSingle();

  if (existing) {
    return { success: true, cantitate: existing.cantitate, alreadyFulfilled: true };
  }

  // Not fulfilled yet — verify with Stripe
  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch {
    return { success: false };
  }

  if (session.payment_status !== "paid" || session.mode !== "payment") {
    // Plată asincronă în curs: sesiunea e finalizată, dar banii nu au ajuns încă.
    const inAsteptare =
      session.mode === "payment" &&
      session.status === "complete" &&
      session.payment_status === "unpaid" &&
      session.metadata?.profile_id === user.id;
    return inAsteptare ? { success: false, pending: true } : { success: false };
  }

  // Verify the session belongs to the logged-in user
  const profileId = session.metadata?.profile_id;
  if (profileId !== user.id) {
    return { success: false };
  }

  const cantitate = parseInt(session.metadata?.cantitate ?? "0", 10);
  if (!cantitate || cantitate <= 0) return { success: false };

  let creditat: boolean;
  try {
    creditat = await crediteazaAchizitieSms(serviceClient, {
      sessionId: session.id,
      profileId: user.id,
      cantitate,
      pretTotal: (session.amount_total ?? 0) / 100,
      paymentIntent:
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : session.payment_intent?.id ?? null,
    });
  } catch (err) {
    console.error("[billing] Creditare SMS eșuată (rămâne pe seama webhook-ului):", sessionId, err);
    return { success: false };
  }

  // Factura (idempotentă — webhook-ul poate încerca aceeași plată): după răspuns,
  // ca pagina să nu aștepte SmartBill. Fără webhook, aici se emite.
  after(async () => {
    await factureazaPlata(serviceClient, {
      profileId: user.id,
      tip: "sms_purchase",
      referinta: session.id,
      suma: (session.amount_total ?? 0) / 100,
      moneda: session.currency ?? "eur",
      descriere: descriereSms(cantitate),
      platitaLa: toIso(session.created) ?? new Date().toISOString(),
      stripeCustomerId: typeof session.customer === "string" ? session.customer : session.customer?.id ?? null,
    }).catch((err) => console.error("[billing] Factura SMS:", session.id, err));
  });

  // Webhook-ul a creditat între timp.
  if (!creditat) return { success: true, cantitate, alreadyFulfilled: true };

  return { success: true, cantitate };
}

/**
 * Activează abonamentul la întoarcerea din Stripe Checkout, fără să aștepte
 * webhook-ul (care poate întârzia sau lipsi). Idempotent: webhook-ul face același
 * lucru. Verifică la Stripe că sesiunea e plătită și aparține utilizatorului.
 *
 * `pending: true` — sesiune finalizată, dar plata nu e încă confirmată.
 */
export async function fulfillSubscriptionSessionAction(
  sessionId: string
): Promise<{ success: boolean; plan?: string; pending?: boolean }> {
  if (!sessionId?.startsWith("cs_")) return { success: false };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false };

  type SesiuneAbonament = {
    id: string;
    mode: string;
    status: string;
    payment_status: string;
    created: number;
    currency: string | null;
    amount_total: number | null;
    metadata: Record<string, string> | null;
    customer: string | { id: string } | null;
    subscription: string | { id: string } | null;
    invoice: string | { id: string } | null;
  };
  let session: SesiuneAbonament;
  try {
    session = (await stripe.checkout.sessions.retrieve(sessionId)) as unknown as SesiuneAbonament;
  } catch {
    return { success: false };
  }

  if (session.mode !== "subscription" || session.metadata?.profile_id !== user.id) return { success: false };
  if (session.status !== "complete") return { success: false };
  if (session.payment_status === "unpaid") return { success: false, pending: true };

  const plan = session.metadata?.plan;
  const id = (v: string | { id: string } | null) => (typeof v === "string" ? v : v?.id ?? null);
  const subscriptionId = id(session.subscription);
  const customerId = id(session.customer);
  if (!plan || !isValidPlan(plan) || !subscriptionId || !customerId) return { success: false };

  // Activarea urmează abonamentul VIU din Stripe: o sesiune veche (redeschisă din
  // istoric după anulare) nu reactivează nimic; planul se ia din abonament.
  const serviceClient = createServiceClient();
  let activare: Awaited<ReturnType<typeof activeazaDinSesiune>>;
  try {
    activare = await activeazaDinSesiune(serviceClient, { profileId: user.id, subscriptionId, customerId });
  } catch (err) {
    console.error("[billing] Activare eșuată (rămâne pe seama webhook-ului):", sessionId, err);
    return { success: false };
  }

  // Factura primei plăți (plata a avut loc, indiferent de activare) — după răspuns.
  const invoiceId = id(session.invoice);
  if (invoiceId) {
    after(async () => {
      await factureazaPlata(serviceClient, {
        profileId: user.id,
        tip: "subscription_new",
        referinta: invoiceId,
        suma: (session.amount_total ?? 0) / 100,
        moneda: session.currency ?? "ron",
        descriere: descriereAbonament(
          activare.plan ?? plan,
          activare.ciclu ?? session.metadata?.cycle,
          activare.perioadaStart,
          activare.perioadaEnd
        ),
        platitaLa: toIso(session.created) ?? new Date().toISOString(),
        stripeCustomerId: customerId,
      }).catch((err) => console.error("[billing] Factura abonamentului:", invoiceId, err));
    });
  }

  if (!activare.activat) return { success: false };
  return { success: true, plan: activare.plan };
}
