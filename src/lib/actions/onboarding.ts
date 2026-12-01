"use server";

import { createClient } from "@/lib/supabase/server";
import { pregatesteCheckoutAbonament } from "@/lib/abonamente";
import { createServiceClient } from "@/lib/supabase/service";
import { stripe, PLAN_CONFIG, isValidPlan, isValidCycle, type PlanId, type BillingCycle } from "@/lib/stripe";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { sendStatieNouaEmail } from "@/lib/email";
import { esteTelefonValid } from "@/lib/phone";

export interface StatieOnboardingData {
  nume: string;
  oras: string;
  telefon: string;
}

function generateSlug(name: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  const suffix = Math.random().toString(36).slice(2, 6);
  // Un nume fără litere sau cifre dădea „-xxxx”.
  return `${base || "statie"}-${suffix}`;
}

async function createStatie(
  userId: string,
  data: StatieOnboardingData,
  ownerEmail: string,
  ownerName: string
) {
  const supabase = await createClient();
  const slug = generateSlug(data.nume);

  const { data: statie, error } = await supabase
    .from("statii")
    .insert({
      owner_id: userId,
      nume: data.nume,
      slug,
      // Pagina publică, sitemap-ul și datele structurate citesc „localitate” (UX-05).
      oras: data.oras,
      localitate: data.oras,
      telefon: data.telefon || null,
    } as never)
    .select("id, slug")
    .single();

  if (error) throw new Error(error.message);

  const statieId = statie.id;
  const statieSlug = statie.slug;

  // Create default station settings row (required by reminders, SMS templates, etc.)
  await supabase.from("setari_statie").insert({ statie_id: statieId } as never);

  await sendStatieNouaEmail(ownerEmail, {
    numeProprietar: ownerName,
    numeStatie: data.nume,
    slugStatie: statieSlug,
  }).catch(console.error);

  return { id: statieId, slug: statieSlug };
}

async function markOnboardingComplete(userId: string) {
  const serviceSupabase = createServiceClient();
  const { error } = await serviceSupabase
    .from("profiles")
    .update({ onboarding_completed: true } as never)
    .eq("id", userId);
  if (error) throw new Error("Configurarea contului nu a putut fi finalizată. Încearcă din nou.");
}

/** Datele stației din formularul de onboarding, verificate pe server. */
function statieValidata(d: StatieOnboardingData): StatieOnboardingData | string {
  const nume = typeof d?.nume === "string" ? d.nume.trim() : "";
  const oras = typeof d?.oras === "string" ? d.oras.trim() : "";
  const telefon = typeof d?.telefon === "string" ? d.telefon.trim() : "";
  if (nume.length < 3 || nume.length > 100) return "Numele stației trebuie să aibă între 3 și 100 de caractere.";
  if (oras.length < 2 || oras.length > 100) return "Completează orașul stației.";
  if (telefon && (telefon.length > 30 || !esteTelefonValid(telefon))) return "Numărul de telefon al stației nu e valid.";
  return { nume, oras, telefon };
}

/**
 * Stația din onboarding: una singură per cont. O reîncercare (Înapoi din plata
 * Stripe, alt plan, dublu click) o refolosește și îi actualizează datele, în loc
 * să creeze încă o stație (eventual fără nume).
 */
async function statiaDinOnboarding(
  userId: string,
  data: StatieOnboardingData | null,
  ownerEmail: string,
  ownerName: string
): Promise<{ id: string }> {
  const supabase = await createClient();
  const { data: existenta } = await supabase
    .from("statii")
    .select("id")
    .eq("owner_id", userId)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (existenta) {
    // Revenit din plata Stripe: wizard-ul începe la alegerea planului, fără datele
    // stației — stația existentă rămâne cum e.
    if (!data) return { id: existenta.id };
    const { error } = await supabase
      .from("statii")
      .update({ nume: data.nume, oras: data.oras, localitate: data.oras, telefon: data.telefon || null } as never)
      .eq("id", existenta.id);
    if (error) throw new Error("Datele stației nu au putut fi salvate. Încearcă din nou.");
    return { id: existenta.id };
  }
  if (!data) throw new Error("Completează datele stației (nume și oraș).");
  return createStatie(userId, data, ownerEmail, ownerName);
}

/** Datele trimise de wizard: null când lipsesc (revenire din Stripe), altfel validate. */
function dateStatie(d: StatieOnboardingData): StatieOnboardingData | null | string {
  const goale = !(typeof d?.nume === "string" && d.nume.trim()) && !(typeof d?.oras === "string" && d.oras.trim());
  return goale ? null : statieValidata(d);
}

// ── Trial onboarding ────────────────────────────────────────────
export async function completeTrialOnboardingAction(
  statieData: StatieOnboardingData
): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Neautentificat" };

  const { data: profile } = await supabase
    .from("profiles")
    .select("email, full_name, onboarding_completed")
    .eq("id", user.id)
    .single();

  // Deja configurat (dublu click, reîncercare): nimic nou de creat.
  if (profile?.onboarding_completed) redirect("/dashboard");

  const validata = dateStatie(statieData);
  if (typeof validata === "string") return { error: validata };

  const ownerEmail = profile?.email ?? user.email ?? "";
  const ownerName = profile?.full_name ?? ownerEmail;

  try {
    await statiaDinOnboarding(user.id, validata, ownerEmail, ownerName);
    await markOnboardingComplete(user.id);
  } catch (e: unknown) {
    console.error("[onboarding] trial:", e);
    return { error: e instanceof Error ? e.message : "Eroare necunoscută" };
  }

  revalidatePath("/", "layout");
  redirect("/dashboard");
}

// ── Paid onboarding ─────────────────────────────────────────────
export async function startPaidOnboardingAction(
  statieData: StatieOnboardingData,
  planRaw: string,
  cycleRaw: string
): Promise<{ error?: string; checkoutUrl?: string }> {
  if (!isValidPlan(planRaw)) return { error: "Plan invalid" };
  if (!isValidCycle(cycleRaw)) return { error: "Ciclu invalid" };

  const plan = planRaw as PlanId;
  const cycle = cycleRaw as BillingCycle;
  const priceId = PLAN_CONFIG[plan].priceId[cycle];
  if (!priceId) return { error: "Prețul nu este configurat" };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Neautentificat" };

  const { data: profile } = await supabase
    .from("profiles")
    .select("stripe_customer_id, email, full_name")
    .eq("id", user.id)
    .single();

  const ownerEmail = profile?.email ?? user.email ?? "";
  const ownerName = profile?.full_name ?? ownerEmail;

  // O singură stație per cont: reîncercarea (Înapoi din Stripe) o refolosește.
  const validata = dateStatie(statieData);
  if (typeof validata === "string") return { error: validata };
  try {
    await statiaDinOnboarding(user.id, validata, ownerEmail, ownerName);
  } catch (e: unknown) {
    console.error("[onboarding] plata:", e);
    return { error: e instanceof Error ? e.message : "Eroare la creare stație" };
  }

  // NOTE: onboarding_completed is marked AFTER payment — in /onboarding/success
  // or as a backup in the checkout.session.completed webhook

  try {
    // Get or create Stripe customer
    let customerId = profile?.stripe_customer_id;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: profile?.email ?? user.email,
        metadata: { profile_id: user.id },
      });
      customerId = customer.id;

      const serviceSupabase = createServiceClient();
      await serviceSupabase
        .from("profiles")
        .update({ stripe_customer_id: customerId } as never)
        .eq("id", user.id);
    }

    // Un abonament Velos deja viu în Stripe (ex. plată reluată după ce webhook-ul a
    // întârziat): fără un al doilea; sesiunile de abonament deschise se închid.
    if ((await pregatesteCheckoutAbonament(customerId)).areAbonamentViu) {
      return { error: "Ai deja un abonament activ. Îl găsești în Setări → Abonament." };
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://velos.ro";

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      subscription_data: {
        metadata: { profile_id: user.id, plan, cycle },
      },
      metadata: { profile_id: user.id, plan, cycle, type: "subscription" },
      success_url: `${appUrl}/onboarding/success?plan=${plan}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/onboarding`,
      allow_promotion_codes: true,
      billing_address_collection: "required",
      customer_update: { name: "auto", address: "auto" },
      tax_id_collection: { enabled: true },
      locale: "ro",
    });

    return { checkoutUrl: session.url ?? undefined };
  } catch (e: unknown) {
    console.error("[onboarding] checkout:", e);
    return { error: "Plata nu a putut fi pornită. Încearcă din nou peste câteva minute." };
  }
}
