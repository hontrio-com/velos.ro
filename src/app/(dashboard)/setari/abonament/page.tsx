import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { redirect } from "next/navigation";
import { PageTransition } from "@/components/layout/page-transition";
import { AbonamentClient, type FacturaClient } from "@/components/setari/abonament/abonament-client";
import type { SubscriptionStatus } from "@/lib/stripe";
import { fulfillSmsSessionAction, fulfillSubscriptionSessionAction } from "@/lib/actions/billing";
import { getInfoTrial } from "@/lib/sms-disponibil";
import { stareEfectiva } from "@/lib/acces-cont";
import { PREFIX_DATE_FACTURARE } from "@/lib/validare-facturare";
import type { DateFacturareClient } from "@/components/setari/abonament/date-facturare-card";

export const metadata: Metadata = { title: "Abonament" };

/** Firma pe care se emit facturile contului. Fără migrația 017: null. */
async function dateFacturareCont(profileId: string): Promise<DateFacturareClient | null> {
  const { data, error } = await createServiceClient()
    .from("date_facturare")
    .select("cui, denumire, nr_reg_com, adresa, localitate, judet, platitor_tva")
    .eq("profile_id", profileId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    cui: data.cui,
    denumire: data.denumire,
    nrRegCom: data.nr_reg_com,
    adresa: data.adresa,
    localitate: data.localitate,
    judet: data.judet,
    platitorTva: data.platitor_tva,
  };
}

/** Facturile contului (cele mai noi întâi). Fără migrația 016: coloanele de bază. */
async function facturiCont(profileId: string): Promise<FacturaClient[]> {
  const db = createServiceClient();
  const { data, error } = await db
    .from("facturi")
    .select("id, tip, descriere, suma, moneda, stare, eroare, smartbill_serie, smartbill_numar, emisa_la, platita_la, created_at")
    .eq("profile_id", profileId)
    .order("created_at", { ascending: false })
    .limit(60);
  if (!error) {
    return (data ?? []).map((f) => ({
      id: f.id,
      tip: f.tip,
      descriere: f.descriere,
      suma: Number(f.suma),
      moneda: f.moneda,
      emisa: f.stare === "emisa" && !!f.smartbill_numar,
      numar: f.smartbill_serie && f.smartbill_numar ? `${f.smartbill_serie}-${f.smartbill_numar}` : null,
      data: f.emisa_la ?? f.platita_la ?? f.created_at,
      // Doar marcajul; textul erorii (intern) nu ajunge la client.
      blocataDate:
        f.stare === "eroare" && !f.smartbill_numar && (f.eroare ?? "").startsWith(PREFIX_DATE_FACTURARE),
    }));
  }
  const { data: vechi } = await db
    .from("facturi")
    .select("id, tip, suma, moneda, smartbill_serie, smartbill_numar, created_at")
    .eq("profile_id", profileId)
    .order("created_at", { ascending: false })
    .limit(60);
  return (vechi ?? []).map((f) => ({
    id: f.id,
    tip: f.tip,
    descriere: null,
    suma: Number(f.suma),
    moneda: f.moneda,
    emisa: !!f.smartbill_numar,
    numar: f.smartbill_serie && f.smartbill_numar ? `${f.smartbill_serie}-${f.smartbill_numar}` : null,
    data: f.created_at,
  }));
}

export default async function AbonamentPage({
  searchParams,
}: {
  searchParams: Promise<{ success?: string; canceled?: string; plan?: string; sms_success?: string; cantitate?: string; session_id?: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { success, canceled, sms_success, session_id } = await searchParams;

  // Fallback fulfillment: credit SMS if webhook didn't fire (runs BEFORE profile fetch).
  // Bannerul de după plată se bazează pe rezultat (creditat / plată în curs), nu pe URL.
  const achizitieSms =
    sms_success && session_id
      ? await fulfillSmsSessionAction(session_id).catch((err) => {
          console.error(err);
          return null;
        })
      : null;

  // Abonament: activat aici, după ce Stripe confirmă plata — nu mai depinde de webhook.
  const activare =
    success && session_id && !sms_success
      ? await fulfillSubscriptionSessionAction(session_id).catch((err) => {
          console.error(err);
          return null;
        })
      : null;

  // Fetch profile AFTER fulfillment so plan / sms_credit reflect the updated values
  const [{ data: profile }, facturi, dateFacturare] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "plan, email, subscription_status, trial_expires_at, billing_cycle, subscription_ends_at, stripe_customer_id, sms_credit, stripe_subscription_id, plan_oferit_pana_la, plan_oferit_fara_sms"
      )
      .eq("id", user.id)
      .single(),
    facturiCont(user.id),
    dateFacturareCont(user.id),
  ]);

  const trialEndsAt = profile?.trial_expires_at ?? null;
  const currentPlan = profile?.plan ?? "trial";

  // Aceeași regulă ca layout-ul (blocarea accesului) și cronul de remindere.
  const effectiveStatus: SubscriptionStatus = stareEfectiva(profile);

  // Plan plătit dat de admin, fără abonament Stripe (migrația 038): fără „reînnoire
  // automată”; poate avea termen și poate fi fără SMS incluse.
  const planOferit = currentPlan !== "trial" && !profile?.stripe_subscription_id;

  // Trial fără SMS incluse (conturi noi) — doar pentru texte; conturile vechi → false.
  const { trialFaraSms } =
    currentPlan === "trial" ? await getInfoTrial(user.id) : { trialFaraSms: false };

  // Mesajul de după plata abonamentului: doar ce s-a confirmat efectiv.
  const abonamentActivat =
    !!success && (activare?.success === true || (!session_id && currentPlan !== "trial"));
  const abonamentNeconfirmat: "in_asteptare" | "neconfirmat" | null =
    success && session_id && !abonamentActivat
      ? activare?.pending ? "in_asteptare" : "neconfirmat"
      : null;

  return (
    <PageTransition>
      <div className="px-4 lg:px-6 py-4">
        <div className="mb-6">
          <h1 className="text-xl font-bold text-[#111318]">Abonament</h1>
          <p className="text-sm text-[#6B7280] mt-1">
            Gestionează planul tău și facturarea
          </p>
        </div>
        <AbonamentClient
          currentPlan={profile?.plan ?? "trial"}
          subscriptionStatus={effectiveStatus}
          trialEndsAt={trialEndsAt}
          billingCycle={profile?.billing_cycle ?? "monthly"}
          subscriptionEndsAt={profile?.subscription_ends_at ?? null}
          planOferit={planOferit}
          planOferitPanaLa={planOferit ? (profile?.plan_oferit_pana_la ?? null) : null}
          planOferitFaraSms={planOferit && !!profile?.plan_oferit_fara_sms}
          hasStripeCustomer={!!profile?.stripe_customer_id}
          email={profile?.email ?? user.email ?? ""}
          smsCredit={profile?.sms_credit ?? 0}
          successPlan={abonamentActivat ? currentPlan : null}
          abonamentNeconfirmat={abonamentNeconfirmat}
          wasCanceled={!!canceled}
          smsSuccessCantitate={achizitieSms?.success ? (achizitieSms.cantitate ?? null) : null}
          smsAchizitieNeconfirmata={
            sms_success && !achizitieSms?.success
              ? achizitieSms?.pending ? "in_asteptare" : "neconfirmata"
              : null
          }
          trialFaraSms={trialFaraSms}
          facturi={facturi}
          dateFacturare={dateFacturare}
        />
      </div>
    </PageTransition>
  );
}
