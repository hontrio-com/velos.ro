"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ExternalLink, AlertTriangle, CheckCircle2, XCircle, Clock, CreditCard, RefreshCw, ShoppingCart } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { format, parseISO } from "date-fns";
import { ro } from "date-fns/locale";
import type { SubscriptionStatus } from "@/lib/stripe";
import { CumparaSmsModal } from "@/components/sms/cumpara-sms-modal";
import { DateFacturareCard, type DateFacturareClient } from "@/components/setari/abonament/date-facturare-card";
import { PRET_SMS_AFISAT, dataLungaRo, smsText } from "@/lib/sms-disponibil-shared";

// ─── Plan definitions ────────────────────────────────────────────────────────

const PLANS = [
  {
    id: "basic",
    name: "Basic",
    price: { monthly: 149, yearly: 119 },
    description: "Pentru stațiile cu un singur punct de lucru.",
    features: [
      "250 SMS-uri / lună",
      "1 stație ITP",
      "Programări online",
      "CRM complet",
      "Rapoarte de bază",
      "Suport prin email",
    ],
    cta: "Alege Basic",
    highlight: false,
  },
  {
    id: "pro",
    name: "Pro",
    price: { monthly: 249, yearly: 199 },
    description: "Cel mai ales de stațiile în creștere.",
    features: [
      "500 SMS-uri / lună",
      "3 stații ITP",
      "Programări online",
      "CRM complet",
      "Rapoarte avansate",
      "Export PDF și CSV",
      "Suport prioritar",
    ],
    cta: "Alege Pro",
    highlight: true,
  },
  {
    id: "enterprise",
    name: "Enterprise",
    price: { monthly: 499, yearly: 399 },
    description: "Pentru rețele mari cu nevoi specifice.",
    features: [
      "1000 SMS-uri / lună",
      "Stații nelimitate",
      "Programări online",
      "CRM complet",
      "Rapoarte avansate",
      "Export PDF și CSV",
      "Suport dedicat",
      "Onboarding personalizat",
    ],
    cta: "Alege Enterprise",
    highlight: false,
  },
] as const;

type PlanId = (typeof PLANS)[number]["id"];

const STATUS_CONFIG: Record<SubscriptionStatus, { label: string; color: string; bg: string; borderColor: string; icon: React.ElementType }> = {
  trial:         { label: "Trial activ",    color: "#1877F2", bg: "#EFF6FF", borderColor: "#BFDBFE", icon: Clock },
  active:        { label: "Activ",          color: "#059669", bg: "#ECFDF5", borderColor: "#A7F3D0", icon: CheckCircle2 },
  past_due:      { label: "Plată eșuată",   color: "#DC2626", bg: "#FEF2F2", borderColor: "#FECACA", icon: XCircle },
  canceled:      { label: "Anulat",         color: "#EA580C", bg: "#FFF7ED", borderColor: "#FED7AA", icon: AlertTriangle },
  trial_expired: { label: "Trial expirat",  color: "#DC2626", bg: "#FEF2F2", borderColor: "#FECACA", icon: XCircle },
};

// ─── Props ───────────────────────────────────────────────────────────────────

interface AbonamentClientProps {
  currentPlan: string;
  subscriptionStatus: SubscriptionStatus;
  trialEndsAt: string | null;
  billingCycle: string;
  subscriptionEndsAt: string | null;
  /** Plan plătit dat de echipa Velos, fără abonament Stripe: nu se reînnoiește automat. */
  planOferit?: boolean;
  /** Ultimul moment al planului dat de echipă (ISO); null = fără termen. */
  planOferitPanaLa?: string | null;
  /** Planul dat de echipă nu include SMS-urile lunare (doar credit). */
  planOferitFaraSms?: boolean;
  hasStripeCustomer: boolean;
  email: string;
  smsCredit: number;
  successPlan: string | null;
  wasCanceled: boolean;
  smsSuccessCantitate: number | null;
  /**
   * Revenire de la plata SMS fără credit adăugat: „in_asteptare" = plată asincronă
   * (ex. debit direct) încă neconfirmată; „neconfirmata" = plata nu a putut fi verificată.
   */
  smsAchizitieNeconfirmata?: "in_asteptare" | "neconfirmata" | null;
  /** Cont din trialul nou, fără SMS incluse (migrația 012). Conturile vechi: false → pagina neschimbată. */
  trialFaraSms?: boolean;
  /**
   * Revenire de la plata abonamentului fără activare confirmată: „in_asteptare" =
   * plata nu e încă confirmată de bancă; „neconfirmat" = plata nu a putut fi verificată.
   */
  abonamentNeconfirmat?: "in_asteptare" | "neconfirmat" | null;
  /** Facturile contului, cele mai noi întâi. */
  facturi?: FacturaClient[];
  /** Firma pe care se emit facturile (de la ANAF); null = netrecută încă. */
  dateFacturare?: DateFacturareClient | null;
}

/** O factură, așa cum o vede clientul în Setări → Abonament. */
export interface FacturaClient {
  id: string;
  tip: string;
  descriere: string | null;
  suma: number;
  moneda: string;
  /** Emisă în SmartBill (are număr și PDF). */
  emisa: boolean;
  /** „FC-647" */
  numar: string | null;
  data: string | null;
  /** Oprită până își trece clientul firma (date de facturare lipsă / greșite). */
  blocataDate?: boolean;
}

const TIP_FACTURA: Record<string, string> = {
  subscription_new: "Abonament",
  subscription_renewal: "Reînnoire abonament",
  sms_purchase: "Credit SMS",
};

// ─── Component ───────────────────────────────────────────────────────────────

export function AbonamentClient({
  currentPlan,
  subscriptionStatus,
  trialEndsAt,
  billingCycle,
  subscriptionEndsAt,
  planOferit = false,
  planOferitPanaLa = null,
  planOferitFaraSms = false,
  hasStripeCustomer,
  email,
  smsCredit,
  successPlan,
  wasCanceled,
  smsSuccessCantitate,
  smsAchizitieNeconfirmata = null,
  trialFaraSms = false,
  abonamentNeconfirmat = null,
  facturi = [],
  dateFacturare = null,
}: AbonamentClientProps) {
  const router = useRouter();
  const [yearly, setYearly] = useState(billingCycle === "yearly");
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [smsModalOpen, setSmsModalOpen] = useState(false);

  const statusInfo = STATUS_CONFIG[subscriptionStatus];
  const StatusIcon = statusInfo.icon;

  // Trialul nou (fără SMS incluse): texte proprii; restul paginii e neschimbat.
  const trialNou = trialFaraSms && (subscriptionStatus === "trial" || subscriptionStatus === "trial_expired");
  // Trialul nou expirat: reminderele automate sunt oprite (cron); celelalte trimiteri (ex. ale angajaților) folosesc în continuare creditul.
  const trialNouExpirat = trialNou && subscriptionStatus === "trial_expired";

  async function handleSelectPlan(planId: string) {
    if (planId === currentPlan && subscriptionStatus === "active") return;

    if (planId === "enterprise") {
      window.location.href = `mailto:contact@velos.ro?subject=Plan%20Enterprise%20-%20${encodeURIComponent(email)}`;
      return;
    }

    setLoadingPlan(planId);
    try {
      const res = await fetch("/api/stripe/subscription-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: planId, cycle: yearly ? "yearly" : "monthly" }),
      });
      const { url, error, portal } = await res.json();
      // Contul are deja un abonament Stripe: planul se schimbă din portalul de
      // facturare (un al doilea abonament ar însemna plată dublă).
      if (portal) {
        handleBillingPortal();
        return;
      }
      if (error) throw new Error(error);
      if (url) window.location.href = url;
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingPlan(null);
    }
  }

  function handleBillingPortal() {
    // Adresa curată de întoarcere (fără session_id / parametrii de după plată).
    router.push(
      "/api/stripe/billing-portal?returnUrl=" + encodeURIComponent(`${window.location.origin}/setari/abonament`)
    );
  }

  // După întoarcerea din Stripe, parametrii (session_id, success...) se scot din
  // adresă fără reîncărcare: un refresh, butonul Înapoi sau un bookmark nu mai
  // reprocesează plata. Mesajele afișate rămân pe ecran.
  useEffect(() => {
    if (window.location.search) {
      window.history.replaceState(null, "", window.location.pathname + window.location.hash);
    }
  }, []);

  const currentPlanName = PLANS.find((p) => p.id === currentPlan)?.name ?? currentPlan;

  return (
    <div className="space-y-6 max-w-5xl">

      {/* Notifications */}
      {successPlan && (
        <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-4 py-3 flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 text-[#059669] shrink-0" />
          <div>
            <p className="text-sm font-semibold text-[#065F46]">Abonament activat cu succes!</p>
            <p className="text-xs text-[#047857]">Planul tău a fost actualizat. Poți folosi toate funcțiile platformei.</p>
          </div>
        </div>
      )}
      {smsSuccessCantitate != null && smsSuccessCantitate > 0 && (
        <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-4 py-3 flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 text-[#059669] shrink-0" />
          <div>
            <p className="text-sm font-semibold text-[#065F46]">{smsSuccessCantitate} SMS-uri adăugate cu succes!</p>
            <p className="text-xs text-[#047857]">Creditul tău SMS a fost actualizat. SMS-urile nu expiră niciodată.</p>
          </div>
        </div>
      )}
      {smsAchizitieNeconfirmata === "in_asteptare" && (
        <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-4 py-3 flex items-center gap-3">
          <Clock className="h-5 w-5 text-[#B45309] shrink-0" />
          <p className="text-sm text-[#92400E]">
            Plata este în curs de procesare. Creditul SMS apare automat în cont după confirmarea plății (la plata prin debit direct poate dura câteva zile lucrătoare).
          </p>
        </div>
      )}
      {smsAchizitieNeconfirmata === "neconfirmata" && (
        <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-4 py-3 flex items-center gap-3">
          <AlertTriangle className="h-5 w-5 text-[#B45309] shrink-0" />
          <p className="text-sm text-[#92400E]">
            Nu am putut confirma încă plata. Dacă ai plătit, creditul SMS apare automat în cont în câteva minute.
          </p>
        </div>
      )}
      {abonamentNeconfirmat === "in_asteptare" && (
        <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-4 py-3 flex items-center gap-3">
          <Clock className="h-5 w-5 text-[#B45309] shrink-0" />
          <p className="text-sm text-[#92400E]">
            Plata este în curs de confirmare. Abonamentul se activează automat imediat ce banca o confirmă.
          </p>
        </div>
      )}
      {abonamentNeconfirmat === "neconfirmat" && (
        <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-4 py-3 flex items-center gap-3">
          <AlertTriangle className="h-5 w-5 text-[#B45309] shrink-0" />
          <p className="text-sm text-[#92400E]">
            Nu am putut confirma încă plata. Dacă ai plătit, abonamentul se activează automat în câteva
            minute — reîncarcă pagina sau scrie-ne la support@velos.ro.
          </p>
        </div>
      )}
      {wasCanceled && (
        <div className="rounded-xl bg-[#FFF7ED] border border-[#FED7AA] px-4 py-3 flex items-center gap-3">
          <AlertTriangle className="h-5 w-5 text-[#C2410C] shrink-0" />
          <p className="text-sm text-[#92400E]">Plata a fost anulată. Poți alege un plan oricând.</p>
        </div>
      )}

      {/* Current plan card */}
      <div
        className="rounded-xl border p-5 flex flex-col sm:flex-row sm:items-center gap-4"
        style={{ background: statusInfo.bg, borderColor: statusInfo.borderColor }}
      >
        <div
          className="flex h-10 w-10 items-center justify-center rounded-xl shrink-0"
          style={{ background: `${statusInfo.color}20` }}
        >
          <StatusIcon className="h-5 w-5" style={{ color: statusInfo.color }} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-bold text-[#111318]">
              {trialNou ? "Perioadă de probă gratuită" : `Plan ${currentPlanName}`}
            </p>
            <Badge
              className="text-xs font-semibold h-5 px-2 border-0"
              style={{ backgroundColor: `${statusInfo.color}20`, color: statusInfo.color }}
            >
              {statusInfo.label}
            </Badge>
          </div>
          {subscriptionStatus === "trial" && trialEndsAt && (trialNou ? (
            <p className="text-xs text-[#6B7280] mt-0.5">
              Gratuită până pe{" "}
              <strong className="text-[#374151]">{dataLungaRo(trialEndsAt)}</strong>
              {" "}· Ai acces la toate funcțiile. SMS-urile nu sunt incluse și se cumpără separat.
            </p>
          ) : (
            <p className="text-xs text-[#6B7280] mt-0.5">
              Trial activ până pe{" "}
              <strong className="text-[#374151]">
                {format(parseISO(trialEndsAt), "d MMMM yyyy", { locale: ro })}
              </strong>
            </p>
          ))}
          {subscriptionStatus === "active" && planOferit && (
            <p className="text-xs text-[#6B7280] mt-0.5">
              {planOferitPanaLa ? (
                <>
                  Acordat de echipa Velos până pe{" "}
                  <strong className="text-[#374151]">{dataLungaRo(planOferitPanaLa)}</strong>
                </>
              ) : (
                "Acordat de echipa Velos"
              )}
              {planOferitFaraSms ? " · SMS-urile nu sunt incluse și se cumpără separat." : "."}
              {planOferitPanaLa && " După această dată, alege un plan ca să continui."}
            </p>
          )}
          {subscriptionStatus === "active" && !planOferit && subscriptionEndsAt && (
            <p className="text-xs text-[#6B7280] mt-0.5">
              Reînnoire automată pe{" "}
              <strong className="text-[#374151]">
                {format(parseISO(subscriptionEndsAt), "d MMMM yyyy", { locale: ro })}
              </strong>
              {" "}· Facturare {yearly ? "anuală" : "lunară"}
            </p>
          )}
          {subscriptionStatus === "past_due" && (
            <p className="text-xs text-[#DC2626] mt-0.5">
              Ultima plată a eșuat. Actualizează metoda de plată pentru a evita suspendarea.
            </p>
          )}
          {subscriptionStatus === "canceled" && (
            <p className="text-xs text-[#DC2626] mt-0.5">
              Abonamentul s-a încheiat
              {subscriptionEndsAt && (
                <>
                  {" "}pe{" "}
                  <strong className="text-[#374151]">
                    {format(parseISO(subscriptionEndsAt), "d MMMM yyyy", { locale: ro })}
                  </strong>
                </>
              )}
              . Alege un plan pentru a continua să folosești platforma — datele tale sunt păstrate.
            </p>
          )}
          {subscriptionStatus === "trial_expired" && (
            <p className="text-xs text-[#DC2626] mt-0.5">
              {trialNou
                ? "Perioada de probă gratuită s-a încheiat. Alege un plan pentru a continua — planurile includ SMS-uri lunare. Reminderele automate sunt oprite până alegi un plan."
                : "Perioada de trial a expirat. Alege un plan pentru a continua."}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {trialNou && subscriptionStatus === "trial" && (
            <Button size="sm" variant="outline" onClick={() => setSmsModalOpen(true)} className="gap-1.5">
              <ShoppingCart className="h-3.5 w-3.5" />
              Cumpără SMS-uri
            </Button>
          )}
          {subscriptionStatus === "past_due" && (
            <Button size="sm" variant="destructive" onClick={handleBillingPortal} className="gap-1.5">
              <CreditCard className="h-3.5 w-3.5" />
              Actualizează plata
            </Button>
          )}
          {subscriptionStatus === "active" && hasStripeCustomer && (
            <Button size="sm" variant="outline" onClick={handleBillingPortal} className="gap-1.5">
              <ExternalLink className="h-3.5 w-3.5" />
              Gestionează facturarea
            </Button>
          )}
          {subscriptionStatus === "canceled" && (
            <Button size="sm" className="gap-1.5" onClick={() => handleSelectPlan(currentPlan !== "trial" ? currentPlan : "basic")}>
              <RefreshCw className="h-3.5 w-3.5" />
              Reactivează
            </Button>
          )}
        </div>
      </div>

      {/* Billing toggle */}
      <div className="flex items-center gap-3">
        <span className={cn("text-sm font-medium", !yearly ? "text-[#111318]" : "text-[#6B7280]")}>Lunar</span>
        <Switch checked={yearly} onCheckedChange={setYearly} />
        <span className={cn("text-sm font-medium", yearly ? "text-[#111318]" : "text-[#6B7280]")}>Anual</span>
        {yearly && (
          <Badge variant="secondary" className="text-[#059669] bg-[#059669]/10 border-0 text-xs">
            {trialNou ? "Economisești ~20%" : "2 luni gratuit"}
          </Badge>
        )}
      </div>

      {trialNou && subscriptionStatus === "trial" && (
        <p className="text-xs text-[#6B7280] -mt-3">
          Planurile plătite includ SMS-uri lunare. Dacă alegi un plan acum, abonamentul pornește
          imediat și perioada de probă gratuită se încheie.
        </p>
      )}

      {/* Plans grid — same style as landing page */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-2">
        {PLANS.map((plan) => {
          const price = yearly ? plan.price.yearly : plan.price.monthly;
          const isCurrent = plan.id === currentPlan && subscriptionStatus === "active";
          const isLoading = loadingPlan === plan.id;
          const isDisabled = isCurrent || isLoading;

          return (
            <Card
              key={plan.id}
              className={cn(
                "relative flex flex-col",
                plan.highlight && !isCurrent && "border-2 border-[#1877F2] shadow-lg",
                isCurrent && "ring-2 ring-[#1877F2]"
              )}
            >
              <CardContent className={cn("flex flex-col flex-1 gap-5", plan.highlight ? "pt-4" : "pt-6")}>
                {plan.highlight && (
                  <div className="flex justify-center">
                    <Badge className="px-3 py-1 text-xs font-bold">Recomandat</Badge>
                  </div>
                )}
                {isCurrent && (
                  <div className="absolute -top-2.5 right-3">
                    <Badge className="px-3 py-0.5 text-[10px] font-bold bg-[#1877F2]">Activ</Badge>
                  </div>
                )}

                <div>
                  <h3 className="text-base font-bold text-[#111318] mb-1">{plan.name}</h3>
                  <p className="text-xs text-[#6B7280] leading-relaxed">{plan.description}</p>
                </div>

                <div>
                  <div className="flex items-end gap-1">
                    <span className="text-3xl font-bold text-[#111318]">{price} lei</span>
                    <span className="text-sm text-[#6B7280] mb-1">/lună</span>
                  </div>
                  {yearly && plan.price.monthly > 0 && (
                    <p className="text-xs text-[#6B7280] mt-0.5 line-through">{plan.price.monthly} lei/lună</p>
                  )}
                </div>

                <ul className="space-y-2.5 flex-1">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2.5">
                      <Check className="h-4 w-4 mt-0.5 shrink-0 text-[#1877F2]" />
                      <span className="text-sm text-[#374151]">{f}</span>
                    </li>
                  ))}
                </ul>

                <Button
                  variant={plan.highlight && !isCurrent ? "default" : "outline"}
                  className="w-full justify-center py-2.5 h-auto text-sm font-semibold"
                  disabled={isDisabled}
                  onClick={() => handleSelectPlan(plan.id)}
                >
                  {isLoading ? "Se procesează..." : isCurrent ? "Plan curent" : plan.cta}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <p className="text-sm text-[#6B7280]">
        Prețurile abonamentelor sunt în lei și sunt finale: furnizorul nu este plătitor de TVA.
        Creditul SMS se plătește în euro. Factura se emite automat la fiecare plată. Poți anula oricând.
      </p>

      {/* SMS Credit */}
      <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-[#111318]">
            {trialNou || planOferitFaraSms ? "Credit SMS" : "Credit SMS suplimentar"}
          </p>
          <p className="text-xs text-[#6B7280] mt-0.5">
            {trialNou
              ? trialNouExpirat
                ? smsCredit > 0
                  ? `Ai ${smsText(smsCredit)} în credit. Creditul nu expiră.`
                  : "Creditul SMS cumpărat nu expiră."
                : smsCredit > 0
                  ? `Ai ${smsText(smsCredit)} în credit. Creditul nu expiră și rămâne în cont și după ce alegi un plan.`
                  : `Perioada de probă nu include SMS-uri. Cumpără credit ca să trimiți remindere și mesaje clienților — ${PRET_SMS_AFISAT}/SMS, creditul nu expiră.`
              : smsCredit > 0
                ? planOferitFaraSms
                  ? `Ai ${smsText(smsCredit)} în credit. Creditul nu expiră.`
                  : `Ai ${smsCredit} SMS-uri cumpărate suplimentar care nu expiră.`
                : planOferitFaraSms
                  ? `Planul tău nu include SMS-uri. Cumpără credit ca să trimiți remindere și mesaje clienților — ${PRET_SMS_AFISAT}/SMS, creditul nu expiră.`
                  : "Nu ai SMS-uri suplimentare. Le poți cumpăra în orice moment."}
          </p>
        </div>
        <Button
          size="sm"
          variant={((trialNou && !trialNouExpirat) || planOferitFaraSms) && smsCredit <= 0 ? "default" : "outline"}
          onClick={() => setSmsModalOpen(true)}
          className="shrink-0"
        >
          Cumpără SMS-uri
        </Button>
      </div>

      {/* Facturi */}
      <DateFacturareCard date={dateFacturare} facturiBlocate={facturi.filter((f) => f.blocataDate).length} />

      <div id="facturi" className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden scroll-mt-20">
        <div className="px-5 py-4 border-b border-[#F3F4F6]">
          <h3 className="text-sm font-semibold text-[#111318]">Facturi</h3>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Factura se emite automat la fiecare plată și se trimite pe email ({email}).
          </p>
        </div>
        {facturi.length === 0 ? (
          <p className="px-5 py-6 text-sm text-[#6B7280]">Nu ai încă nicio factură.</p>
        ) : (
          <ul className="divide-y divide-[#F3F4F6]">
            {facturi.map((f) => (
              <li key={f.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-[#111318] truncate">
                    {f.descriere ?? TIP_FACTURA[f.tip] ?? "Servicii Velos CRM"}
                  </p>
                  <p className="text-xs text-[#6B7280]">
                    {f.data ? format(parseISO(f.data), "d MMMM yyyy", { locale: ro }) : "—"}
                    {f.numar ? ` · Factura ${f.numar}` : ""}
                  </p>
                </div>
                <p className="text-sm font-semibold text-[#111318] whitespace-nowrap">
                  {f.suma.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{" "}
                  {f.moneda}
                </p>
                {f.emisa ? (
                  <a
                    href={`/api/facturi/${f.id}/pdf`}
                    className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#1877F2] border border-[#BFDBFE] hover:bg-[#EFF6FF] rounded-lg px-3 py-1.5 whitespace-nowrap transition-colors"
                  >
                    Descarcă PDF
                  </a>
                ) : f.blocataDate ? (
                  <a
                    href="#date-facturare"
                    className="text-xs font-medium text-[#B45309] hover:underline whitespace-nowrap"
                  >
                    Așteaptă datele firmei
                  </a>
                ) : (
                  <span className="text-xs text-[#6B7280] whitespace-nowrap">Se emite…</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* FAQ */}
      <div className="bg-white border border-[#E5E7EB] rounded-xl p-5">
        <h3 className="text-sm font-semibold text-[#111318] mb-4">Întrebări frecvente</h3>
        <div className="grid gap-4 sm:grid-cols-2 text-xs text-[#6B7280]">
          {(trialNou
            ? [
                ["Perioada de probă include SMS-uri?", `Nu. În perioada de probă ai acces la toate funcțiile, dar SMS-urile către clienți se trimit din creditul SMS cumpărat (${PRET_SMS_AFISAT}/SMS). Creditul nu expiră.`],
                ["Ce se întâmplă cu creditul SMS dacă aleg un plan?", "Rămâne în cont. Planurile plătite includ SMS-uri lunare, iar creditul cumpărat se folosește după ce se termină SMS-urile incluse în luna respectivă."],
                ["Pot anula oricând?", "Da. Poți anula din portalul de facturare Stripe. Accesul rămâne activ până la sfârșitul perioadei plătite."],
                ["Ce se întâmplă la finalul perioadei de probă?", "Datele nu se șterg. Alegi un plan oricând pentru a continua să folosești platforma."],
              ]
            : [
                ["Pot anula oricând?", "Da. Poți anula din portalul de facturare Stripe. Accesul rămâne activ până la sfârșitul perioadei plătite."],
                ["Cum se resetează SMS-urile?", "Quota de SMS-uri din plan se resetează în prima zi a fiecărei luni. Credit-ul suplimentar cumpărat nu expiră niciodată."],
                ["Pot schimba planul?", "Da, oricând. La upgrade plătești diferența proporțional. La downgrade, noul plan intră în vigoare de la reînnoire."],
                ["Ce se întâmplă la expirare trial?", "Datele nu se șterg. Poți alege un plan oricând pentru a recăpăta accesul complet."],
              ]
          ).map(([q, a]) => (
            <div key={q}>
              <p className="font-medium text-[#374151] mb-1">{q}</p>
              <p>{a}</p>
            </div>
          ))}
        </div>
      </div>

      <CumparaSmsModal open={smsModalOpen} onClose={() => setSmsModalOpen(false)} />
    </div>
  );
}
