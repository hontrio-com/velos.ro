import { NextResponse, type NextRequest } from "next/server";
import { stripe } from "@/lib/stripe";
import { createServerClient } from "@supabase/ssr";
import { createServiceClient } from "@/lib/supabase/service";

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

  // SMS-urile se consumă mereu din contul proprietarului stației: creditul
  // cumpărat de un angajat (pe propriul profil) nu s-ar folosi niciodată.
  const serviceSupabase = createServiceClient();
  const { data: cumparator } = await serviceSupabase
    .from("profiles")
    .select("role, stripe_customer_id, email, full_name")
    .eq("id", user.id)
    .maybeSingle();
  if (cumparator?.role === "angajat") {
    return NextResponse.json(
      { error: "Doar proprietarul stației poate cumpăra SMS-uri." },
      { status: 403 }
    );
  }

  // Un corp invalid nu mai dă 500; cantitatea: întreg între 50 și 100.000 (plafonul din fereastră).
  const body = (await request.json().catch(() => null)) as { cantitate?: unknown } | null;
  const cerut = Number(body?.cantitate);
  const cantitate = Math.round(cerut);
  if (!Number.isFinite(cerut) || cantitate < 50 || cantitate > 100_000) {
    return NextResponse.json({ error: "Alege între 50 și 100.000 de SMS-uri." }, { status: 400 });
  }

  // Citim prețul din admin_settings (fallback 0.05€)
  const { data: priceSetting } = await serviceSupabase
    .from("admin_settings").select("valoare").eq("cheie", "sms_pret_eur").single();
  // O valoare stricată în setări nu mai oprește plata: prețul implicit + jurnal.
  const pretSetat = Number(String(priceSetting?.valoare ?? "0.05").replace(",", "."));
  const pretPerSms = pretSetat >= 0.01 && pretSetat <= 1 ? pretSetat : 0.05;
  if (pretPerSms !== pretSetat) console.error("[checkout] sms_pret_eur invalid în setări, folosit 0.05:", priceSetting?.valoare);

  const pretTotal = Math.round(cantitate * pretPerSms * 100); // în cenți

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://velos.ro";

  // Același client Stripe ca la abonament: datele de facturare (firmă, cod fiscal,
  // adresă) introduse în Checkout ajung pe factura SmartBill.
  let customerId = cumparator?.stripe_customer_id ?? null;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: cumparator?.email ?? user.email ?? undefined,
      name: cumparator?.full_name ?? undefined,
      metadata: { profile_id: user.id },
    });
    customerId = customer.id;
    await serviceSupabase
      .from("profiles")
      .update({ stripe_customer_id: customerId } as never)
      .eq("id", user.id);
  }

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    currency: "eur",
    customer: customerId,
    customer_update: { name: "auto", address: "auto" },
    billing_address_collection: "required",
    tax_id_collection: { enabled: true },
    locale: "ro",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "eur",
          unit_amount: pretTotal,
          product_data: {
            name: `${cantitate} SMS-uri Velos CRM`,
            description: `Pachet de ${cantitate} SMS-uri (${pretPerSms.toFixed(3)}€/SMS) — nu expiră`,
          },
        },
      },
    ],
    metadata: {
      profile_id: user.id,
      cantitate: String(cantitate),
    },
    success_url: `${appUrl}/setari/abonament?sms_success=1&cantitate=${cantitate}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appUrl}/setari/abonament?sms_cancel=1`,
  });

  return NextResponse.json({ url: session.url });
}
