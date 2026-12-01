import { NextResponse, after, type NextRequest } from "next/server";
import { pregatesteCheckoutAbonament } from "@/lib/abonamente";
import { createServerClient } from "@supabase/ssr";
import { stripe, PLAN_CONFIG, isValidPlan, isValidCycle, type PlanId, type BillingCycle } from "@/lib/stripe";
import { createServiceClient } from "@/lib/supabase/service";
import { sendMetaEvent } from "@/lib/meta-conversions";

export async function POST(request: NextRequest) {
  const response = NextResponse.next();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookies) =>
          cookies.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          ),
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Neautentificat" }, { status: 401 });

  const body = await request.json();
  const plan = body.plan as string;
  const cycle = (body.cycle ?? "monthly") as string;

  if (!isValidPlan(plan)) {
    return NextResponse.json({ error: "Plan invalid" }, { status: 400 });
  }
  if (!isValidCycle(cycle)) {
    return NextResponse.json({ error: "Ciclu de facturare invalid" }, { status: 400 });
  }

  const planConfig = PLAN_CONFIG[plan as PlanId];
  const priceId = planConfig.priceId[cycle as BillingCycle];

  if (!priceId) {
    return NextResponse.json({ error: "Prețul Stripe nu este configurat" }, { status: 500 });
  }

  // Fetch or create Stripe customer
  const serviceSupabase = createServiceClient();
  const { data: profile } = await serviceSupabase
    .from("profiles")
    .select("stripe_customer_id, stripe_subscription_id, email, full_name")
    .eq("id", user.id)
    .single();

  // Un abonament Stripe încă viu: planul se schimbă din portalul de facturare.
  // Un Checkout nou ar crea al doilea abonament, iar clientul ar plăti de două ori.
  const abonamentExistent =
    (profile as { stripe_subscription_id?: string | null } | null)?.stripe_subscription_id ?? null;
  if (abonamentExistent) {
    try {
      const sub = await stripe.subscriptions.retrieve(abonamentExistent);
      if (["active", "trialing", "past_due"].includes(sub.status)) {
        return NextResponse.json({ portal: true });
      }
    } catch {
      /* abonamentul nu mai există în Stripe: se poate crea unul nou */
    }
  }

  let customerId = (profile as any)?.stripe_customer_id as string | null;

  if (!customerId) {
    const customer = await stripe.customers.create({
      email: profile?.email ?? user.email,
      name: (profile as any)?.full_name ?? undefined,
      metadata: { profile_id: user.id },
    });
    customerId = customer.id;

    await serviceSupabase
      .from("profiles")
      .update({ stripe_customer_id: customerId } as never)
      .eq("id", user.id);
  }

  // Verificat în Stripe (profilul se actualizează abia după plată): abonament viu =>
  // portal; sesiunile de abonament rămase deschise se închid înaintea uneia noi.
  if ((await pregatesteCheckoutAbonament(customerId)).areAbonamentViu) {
    return NextResponse.json({ portal: true });
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://velos.ro";
  const nameParts = ((profile as any)?.full_name as string | undefined)?.trim().split(/\s+/) ?? [];
  // Doar pentru conturile cu acord de marketing (verificat în sendMetaEvent), după răspuns.
  after(() => sendMetaEvent({
    eventName: "InitiateCheckout",
    eventId: `checkout_${user.id}_${plan}_${cycle}`,
    sourceUrl: `${appUrl}/setari/abonament`,
    user: {
      email: profile?.email ?? user.email ?? undefined,
      firstName: nameParts[0],
      lastName: nameParts.slice(1).join(" ") || undefined,
      externalId: user.id,
      userAgent: request.headers.get("user-agent") ?? undefined,
      fbc: request.cookies.get("_fbc")?.value,
      fbp: request.cookies.get("_fbp")?.value,
    },
    customData: { content_name: `Plan ${plan} ${cycle}`, currency: "RON" },
  }).catch(console.error));

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    line_items: [{ price: priceId, quantity: 1 }],
    subscription_data: {
      metadata: { profile_id: user.id, plan, cycle },
    },
    metadata: { profile_id: user.id, plan, cycle, type: "subscription" },
    // session_id: pagina verifică plata la Stripe și activează abonamentul fără
    // să aștepte webhook-ul ({CHECKOUT_SESSION_ID} îl completează Stripe).
    success_url: `${appUrl}/setari/abonament?success=1&plan=${plan}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appUrl}/setari/abonament?canceled=1`,
    allow_promotion_codes: true,
    billing_address_collection: "required",
    customer_update: { name: "auto", address: "auto" },
    tax_id_collection: { enabled: true },
    locale: "ro",
  });

  return NextResponse.json({ url: session.url });
}
