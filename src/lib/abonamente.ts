import "server-only";

import { stripe, planVelos } from "@/lib/stripe";
import type { createServiceClient } from "@/lib/supabase/service";
import { getPeriodEnd, getPeriodStart, toIso } from "@/lib/stripe-compat";
import { anuntaAdministratorii } from "@/lib/notificari-admin";

// Starea abonamentelor Stripe în baza de date — folosită de webhook, de pagina de
// după plată (când webhook-ul întârzie sau lipsește) și de reconcilierea zilnică.
// Regula: contul urmează ce e VIU în Stripe acum, nu ce spune o sesiune Checkout
// sau un eveniment vechi (o sesiune poate fi redeschisă din istoricul browserului).

type Db = ReturnType<typeof createServiceClient>;

/** Statusurile Stripe în care abonamentul dă acces. Restul (canceled, unpaid, incomplete_expired, paused...) = încheiat. */
const STATUSURI_VII = ["active", "trialing", "past_due"];

export interface AbonamentActiv {
  profileId: string;
  plan: string;
  ciclu: string;
  subscriptionId: string;
  customerId: string;
  perioadaStart: string | null;
  perioadaEnd: string | null;
  /** Statusul din profil: active / trial (trialing Stripe) / past_due. Implicit active. */
  status?: string;
}

/** Activează (idempotent) un abonament plătit. */
export async function activeazaAbonament(db: Db, a: AbonamentActiv): Promise<void> {
  const { error } = await db
    .from("profiles")
    .update({
      plan: a.plan,
      subscription_status: a.status ?? "active",
      stripe_customer_id: a.customerId,
      stripe_subscription_id: a.subscriptionId,
      billing_cycle: a.ciclu,
      ...(a.perioadaEnd ? { subscription_ends_at: a.perioadaEnd } : {}),
      onboarding_completed: true,
    } as never)
    .eq("id", a.profileId);
  if (error) throw new Error(`Activarea abonamentului a eșuat: ${error.message}`);

  await db.from("subscriptions").upsert(
    {
      profile_id: a.profileId,
      stripe_subscription_id: a.subscriptionId,
      stripe_customer_id: a.customerId,
      plan: a.plan,
      billing_cycle: a.ciclu,
      status: a.status === "past_due" ? "past_due" : a.status === "trial" ? "trialing" : "active",
      current_period_start: a.perioadaStart,
      current_period_end: a.perioadaEnd,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "stripe_subscription_id" }
  );
}

type AbonamentStripe = {
  id: string;
  status: string;
  created?: number;
  customer: string | { id: string };
  metadata?: Record<string, string> | null;
  ended_at?: number | null;
  canceled_at?: number | null;
  items?: { data?: { price?: { id?: string } }[] };
};

function statusDinStripe(s: string): string {
  return s === "past_due" ? "past_due" : s === "trialing" ? "trial" : "active";
}

export interface RezultatActivare {
  activat: boolean;
  plan?: string;
  ciclu?: string;
  perioadaStart?: string | null;
  perioadaEnd?: string | null;
  motiv?: string;
}

/**
 * Activează abonamentul unei sesiuni Checkout plătite — DOAR dacă abonamentul e
 * încă viu în Stripe (o sesiune veche, redeschisă după anulare, nu reactivează
 * nimic) și nu ar înlocui un abonament mai nou al aceluiași cont. Planul se ia
 * din abonament (preț / metadate), nu din sesiune.
 */
export async function activeazaDinSesiune(
  db: Db,
  s: { profileId: string; subscriptionId: string; customerId: string }
): Promise<RezultatActivare> {
  const sub = (await stripe.subscriptions.retrieve(s.subscriptionId)) as unknown as AbonamentStripe;
  if (!STATUSURI_VII.includes(sub.status)) {
    return { activat: false, motiv: `abonamentul Stripe este ${sub.status}` };
  }
  const planInfo = planVelos(sub.items?.data?.[0]?.price?.id, sub.metadata);
  if (!planInfo) return { activat: false, motiv: "nu e un abonament Velos" };

  const { data: profil } = await db
    .from("profiles")
    .select("stripe_subscription_id")
    .eq("id", s.profileId)
    .maybeSingle();
  if (profil?.stripe_subscription_id && profil.stripe_subscription_id !== sub.id) {
    try {
      const urmarit = (await stripe.subscriptions.retrieve(profil.stripe_subscription_id)) as unknown as AbonamentStripe;
      if (STATUSURI_VII.includes(urmarit.status) && (urmarit.created ?? 0) > (sub.created ?? 0)) {
        return { activat: false, motiv: "contul are deja un abonament mai nou" };
      }
    } catch {
      /* abonamentul urmărit nu mai există în Stripe: îl înlocuim */
    }
  }

  const perioadaStart = getPeriodStart(sub);
  const perioadaEnd = getPeriodEnd(sub);
  await activeazaAbonament(db, {
    profileId: s.profileId,
    plan: planInfo.plan,
    ciclu: planInfo.cycle,
    subscriptionId: sub.id,
    customerId: s.customerId,
    perioadaStart,
    perioadaEnd,
    status: statusDinStripe(sub.status),
  });
  return { activat: true, plan: planInfo.plan, ciclu: planInfo.cycle, perioadaStart, perioadaEnd };
}

/**
 * Aduce profilul la starea reală din Stripe (evenimente webhook pierdute sau în
 * altă ordine, mai multe abonamente pe același client):
 *  - abonamentul urmărit e încă viu → rămâne el (plan, status, reînnoire din Stripe);
 *  - altfel cel mai nou abonament Velos viu (activ / în probă, apoi cu plata restantă);
 *  - niciunul viu, dar profilul urmărea unul → plan „trial", status „canceled";
 *  - fără abonament Stripe urmărit și fără unul viu → nu atinge nimic (planurile
 *    date manual de admin rămân).
 * Întoarce o descriere a schimbării sau null dacă nu s-a schimbat nimic.
 */
export async function sincronizeazaAbonament(
  db: Db,
  profil: {
    id: string;
    stripe_customer_id: string | null;
    stripe_subscription_id: string | null;
    plan: string | null;
    subscription_status: string | null;
    subscription_ends_at: string | null;
  }
): Promise<string | null> {
  if (!profil.stripe_customer_id) return null;

  const lista = await stripe.subscriptions.list({
    customer: profil.stripe_customer_id,
    status: "all",
    limit: 20,
  });
  const abonamente = lista.data as unknown as AbonamentStripe[];
  const planul = (s: AbonamentStripe) => planVelos(s.items?.data?.[0]?.price?.id, s.metadata);
  const deVelos = abonamente.filter((s) => !!planul(s));
  // Două abonamente Velos vii pe același client = plată dublă: adminii află imediat.
  const vii = deVelos.filter((s) => STATUSURI_VII.includes(s.status));
  if (vii.length > 1) {
    await anuntaAdministratorii(
      db,
      "Abonament Stripe dublat",
      `Profilul ${profil.id} are ${vii.length} abonamente Velos active în Stripe (${vii.map((s) => s.id).join(", ")}). Anulează-l pe cel în plus, cu rambursare.`
    );
  }
  const curent =
    deVelos.find((s) => s.id === profil.stripe_subscription_id && STATUSURI_VII.includes(s.status)) ??
    deVelos.find((s) => s.status === "active" || s.status === "trialing") ??
    deVelos.find((s) => s.status === "past_due");

  if (curent) {
    const planInfo = planul(curent)!;
    const status = statusDinStripe(curent.status);
    const perioadaEnd = getPeriodEnd(curent);
    const neschimbat =
      profil.plan === planInfo.plan &&
      profil.subscription_status === status &&
      profil.stripe_subscription_id === curent.id &&
      (!perioadaEnd || profil.subscription_ends_at?.slice(0, 16) === perioadaEnd.slice(0, 16));
    if (neschimbat) return null;

    await db
      .from("profiles")
      .update({
        plan: planInfo.plan,
        billing_cycle: planInfo.cycle,
        subscription_status: status,
        stripe_subscription_id: curent.id,
        ...(perioadaEnd ? { subscription_ends_at: perioadaEnd } : {}),
      } as never)
      .eq("id", profil.id);
    await db.from("subscriptions").upsert(
      {
        profile_id: profil.id,
        stripe_subscription_id: curent.id,
        stripe_customer_id: profil.stripe_customer_id,
        plan: planInfo.plan,
        billing_cycle: planInfo.cycle,
        status: curent.status,
        current_period_start: getPeriodStart(curent),
        current_period_end: perioadaEnd,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "stripe_subscription_id" }
    );
    return `${planInfo.plan}/${status} până la ${perioadaEnd ?? "?"}`;
  }

  // Niciun abonament viu: dacă profilul urmărea unul, acela s-a încheiat.
  if (profil.stripe_subscription_id) {
    let urmarit = abonamente.find((s) => s.id === profil.stripe_subscription_id);
    if (urmarit && STATUSURI_VII.includes(urmarit.status)) {
      // Viu, dar prețul nu e recunoscut ca plan Velos (ex. un preț nou neadăugat în
      // configurare): clientul plătește, deci nu-l retrogradăm; adminii află (BUGBILL-11).
      await anuntaAdministratorii(
        db,
        "Abonament Stripe nerecunoscut",
        `Profilul ${profil.id} are abonamentul ${urmarit.id} activ în Stripe, dar prețul lui nu e un plan Velos cunoscut. Contul NU a fost retrogradat; verifică prețurile din configurare (stripe-config).`
      );
      return null;
    }
    if (!urmarit) {
      // Nu e în lista clientului (alt client Stripe?): îl citim direct; dacă e viu, nu atingem nimic.
      try {
        urmarit = (await stripe.subscriptions.retrieve(profil.stripe_subscription_id)) as unknown as AbonamentStripe;
        if (STATUSURI_VII.includes(urmarit.status)) return null;
      } catch {
        /* nu mai există în Stripe */
      }
    }
    await db
      .from("profiles")
      .update({
        plan: "trial",
        subscription_status: "canceled",
        stripe_subscription_id: null,
        subscription_ends_at:
          toIso(urmarit?.ended_at ?? urmarit?.canceled_at) ?? profil.subscription_ends_at ?? new Date().toISOString(),
      } as never)
      .eq("id", profil.id);
    await db
      .from("subscriptions")
      .update({
        status: urmarit?.status ?? "canceled",
        canceled_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("stripe_subscription_id", profil.stripe_subscription_id);
    return `abonamentul ${profil.stripe_subscription_id} s-a încheiat (${urmarit?.status ?? "negăsit în Stripe"})`;
  }
  return null;
}

/** Sincronizează profilul unui client Stripe (după id-ul clientului). */
/**
 * Înainte de un Checkout de abonament, verificat în STRIPE (nu în profil, care se
 * actualizează abia după plată / webhook): un abonament Velos încă viu => planul se
 * schimbă din portal. Sesiunile de plată de abonament rămase deschise se închid,
 * altfel clientul ar putea plăti două (două taburi) și ar avea două abonamente.
 */
export async function pregatesteCheckoutAbonament(customerId: string): Promise<{ areAbonamentViu: boolean }> {
  const lista = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 20 });
  const vii = (lista.data as unknown as AbonamentStripe[]).filter(
    (s) => STATUSURI_VII.includes(s.status) && !!planVelos(s.items?.data?.[0]?.price?.id, s.metadata)
  );
  if (vii.length > 0) return { areAbonamentViu: true };

  const deschise = await stripe.checkout.sessions.list({ customer: customerId, status: "open", limit: 20 });
  for (const sesiune of deschise.data) {
    // Doar sesiunile Velos (contul Stripe e folosit și de alte afaceri).
    if (sesiune.mode === "subscription" && sesiune.metadata?.profile_id) {
      await stripe.checkout.sessions.expire(sesiune.id).catch(() => null);
    }
  }
  return { areAbonamentViu: false };
}

export async function sincronizeazaClientStripe(db: Db, customerId: string): Promise<string | null> {
  const { data: profil } = await db
    .from("profiles")
    .select("id, stripe_customer_id, stripe_subscription_id, plan, subscription_status, subscription_ends_at")
    .eq("stripe_customer_id", customerId)
    .maybeSingle();
  if (!profil) return null;
  return sincronizeazaAbonament(db, profil);
}
