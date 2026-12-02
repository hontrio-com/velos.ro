import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { getStatieForUser } from "@/lib/get-user-statie";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import {
  format,
  startOfMonth,
  endOfMonth,
  subMonths,
  subDays,
  addDays,
  getDaysInMonth,
} from "date-fns";
import { TZDate } from "@date-fns/tz";
import { aziInRomania } from "@/lib/remindere-actualitate";
import { areAccesActiune } from "@/lib/acces-actiune";
import { ro } from "date-fns/locale";
import { KpiCards } from "@/components/dashboard/kpi-cards";
import { ProgramariAzi } from "@/components/dashboard/programari-azi";
import { CalendarProgramari } from "@/components/dashboard/calendar-programari";
import { ExpirareCurande } from "@/components/dashboard/expirare-curande";
import type { ZiData } from "@/components/dashboard/grafic-lunar";
import { GraficLunarLazy, SmartPageWidgetLazy } from "@/components/dashboard/grafice-lazy";
import { ActivitateRecenta } from "@/components/dashboard/activitate-recenta";
import { QuickActions } from "@/components/dashboard/quick-actions";
import { SmartPageBanner } from "@/components/dashboard/smart-page-banner";
import { FadeUp } from "@/components/layout/fade-up";
import { PrimiiPasi, type PasConfigurare } from "@/components/dashboard/primii-pasi";
import { createServiceClient } from "@/lib/supabase/service";
import { areFaraSmsIncluse } from "@/lib/sms-disponibil-shared";

export const metadata: Metadata = { title: "Dashboard" };

function getGreeting(name: string | null | undefined, hour: number): string {
  const firstName = name?.split(" ")[0] ?? null;
  const salut =
    hour >= 5 && hour < 12
      ? "Bună dimineața"
      : hour >= 12 && hour < 18
        ? "Bună ziua"
        : hour >= 18 && hour < 22
          ? "Bună seara"
          : "Noapte bună";
  return firstName ? `${salut}, ${firstName}!` : `${salut}!`;
}

function calcTrend(current: number, prev: number): number | null {
  if (prev === 0) return null;
  return Math.round(((current - prev) / prev) * 100);
}

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const [profileResult, statie, veziVenituri] = await Promise.all([
    supabase
      .from("profiles")
      .select("full_name, role, plan, sms_credit, trial_fara_sms, plan_oferit_fara_sms, stripe_subscription_id")
      .eq("id", user.id)
      .single(),
    getStatieForUser(),
    // Veniturile (cardul, graficul, luna trecută): doar proprietarul și angajații cu
    // permisiunea „rapoarte” (UX-29).
    areAccesActiune("rapoarte"),
  ]);
  const profile = profileResult?.data as {
    full_name: string | null;
    role: string;
    plan: string | null;
    sms_credit: number | null;
    trial_fara_sms: boolean | null;
    plan_oferit_fara_sms: boolean | null;
    stripe_subscription_id: string | null;
  } | null;

  if (!statie) {
    // Employees without a station should be signed out (deactivated/removed)
    if (profile?.role === "angajat") {
      await supabase.auth.signOut();
      redirect("/login");
    }
    redirect("/setari/statii/noua");
  }

  // Ora României, nu a serverului (UTC): după miezul nopții, „azi” rămânea ziua de ieri
  // până la 02:00–03:00, iar salutul și luna se calculau tot în UTC (BUGCRM-21).
  const acum = TZDate.tz("Europe/Bucharest");
  const azi = format(acum, "yyyy-MM-dd");
  const ieri = format(subDays(acum, 1), "yyyy-MM-dd");
  const lunaStart = format(startOfMonth(acum), "yyyy-MM-dd");
  const lunaEnd = format(endOfMonth(acum), "yyyy-MM-dd");
  const lunaPreStart = format(startOfMonth(subMonths(acum, 1)), "yyyy-MM-dd");
  const lunaPreEnd = format(endOfMonth(subMonths(acum, 1)), "yyyy-MM-dd");
  const in30 = format(addDays(acum, 30), "yyyy-MM-dd");
  const lunaLabel = format(acum, "MMMM yyyy", { locale: ro });
  const lunaLabelCap = lunaLabel.charAt(0).toUpperCase() + lunaLabel.slice(1);
  const dataAzi = format(acum, "EEEE, d MMMM yyyy", { locale: ro });
  const dataAziCap = dataAzi.charAt(0).toUpperCase() + dataAzi.slice(1);

  // Smart Page: citită în aceeași rundă cu restul (înainte, după — PERF-14).
  const svc = createServiceClient();
  const now = new Date();
  const ago7 = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const ago30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  // „Primii pași” (UX-16): doar pentru proprietar, care configurează stația.
  // Ascunsă de proprietar (cookie, citit aici: fără clipirea unei liste ascunse).
  const primiiPasiAscunsi = (await cookies()).get(`velos_primii_pasi_${statie.id}`)?.value === "1";
  const esteProprietar = profile?.role !== "angajat";

  const [
    programariAziResult,
    finalizateAziResult,
    finalizateIeriResult,
    programariIeriResult,
    remindereResult,
    vehiculeExpiraResult,
    vehiculeExpirateResult,
    programariLunaResult,
    programariLunaPreResult,
    activitateResult,
    smartPageResult,
    smartViewsResult,
    pasiStatieResult,
    pasiClientiResult,
    pasiProgramariResult,
    pasiRemindereResult,
  ] = await Promise.all([
    supabase
      .from("programari")
      .select(
        "id, ora_start, ora_sfarsit, status, tip_serviciu, client:clienti(id,nume,prenume,telefon), vehicul:vehicule(id,nr_inmatriculare,marca,model), rezultate_itp(rezultat)"
      )
      .eq("statie_id", statie.id)
      .eq("data_programare", azi)
      .order("ora_start"),

    supabase
      .from("programari")
      .select("pret")
      .eq("statie_id", statie.id)
      .eq("data_programare", azi)
      .eq("status", "finalizat"),

    supabase
      .from("programari")
      .select("id", { count: "exact", head: true })
      .eq("statie_id", statie.id)
      .eq("data_programare", ieri)
      .eq("status", "finalizat"),

    supabase
      .from("programari")
      .select("id", { count: "exact", head: true })
      .eq("statie_id", statie.id)
      .eq("data_programare", ieri),

    supabase
      .from("remindere")
      .select("id", { count: "exact", head: true })
      .eq("statie_id", statie.id)
      .eq("data_trimitere", azi)
      .eq("trimis", false),

    supabase
      .from("vehicule")
      .select(
        "id, nr_inmatriculare, marca, model, expirare_itp, client:clienti(id,nume,prenume,telefon)"
      )
      .eq("statie_id", statie.id)
      .gte("expirare_itp", azi)
      .lte("expirare_itp", in30)
      .order("expirare_itp")
      .limit(8),

    supabase
      .from("vehicule")
      .select(
        "id, nr_inmatriculare, marca, model, expirare_itp, client:clienti(id,nume,prenume,telefon)"
      )
      .eq("statie_id", statie.id)
      .not("expirare_itp", "is", null)
      .lt("expirare_itp", azi)
      .order("expirare_itp", { ascending: false })
      .limit(5),

    supabase
      .from("programari")
      .select("data_programare, status, pret")
      .eq("statie_id", statie.id)
      .gte("data_programare", lunaStart)
      .lte("data_programare", lunaEnd),

    supabase
      .from("programari")
      .select("status, pret")
      .eq("statie_id", statie.id)
      .gte("data_programare", lunaPreStart)
      .lte("data_programare", lunaPreEnd),

    supabase
      .from("programari")
      .select(
        "id, status, updated_at, client:clienti(nume, prenume), vehicul:vehicule(nr_inmatriculare)"
      )
      .eq("statie_id", statie.id)
      .order("updated_at", { ascending: false })
      .limit(8),
    svc.from("smart_page").select("id, activa").eq("statie_id", statie.id).maybeSingle(),
    svc.from("smart_page_views").select("viewed_at").eq("statie_id", statie.id).gte("viewed_at", ago30).order("viewed_at", { ascending: true }),
    esteProprietar
      ? supabase.from("statii").select("adresa, localitate, program_lucru, booking_activ").eq("id", statie.id).maybeSingle()
      : null,
    esteProprietar
      ? supabase.from("clienti").select("id", { count: "exact", head: true }).eq("statie_id", statie.id)
      : null,
    esteProprietar
      ? supabase.from("programari").select("id", { count: "exact", head: true }).eq("statie_id", statie.id)
      : null,
    esteProprietar
      ? supabase
          .from("remindere")
          .select("id", { count: "exact", head: true })
          .eq("statie_id", statie.id)
          .in("status", ["trimis", "livrat"])
      : null,
  ]);

  const hasSmartPage = !!smartPageResult?.data;
  // Pagina publică e vizibilă dacă nu a fost dezactivată din editor (fără rând = pagina implicită).
  const paginaPublica = (smartPageResult?.data as { activa?: boolean } | null)?.activa !== false;

  // „Primii pași”: ce mai e de configurat la o stație nouă (lista dispare când e gata).
  const detaliiStatie = pasiStatieResult?.data as
    | { adresa: string | null; localitate: string | null; program_lucru: Record<string, unknown> | null; booking_activ: boolean | null }
    | null
    | undefined;
  const areProgram = Object.values(detaliiStatie?.program_lucru ?? {}).some((zi) => zi !== null);
  // SMS-uri disponibile: credit cumpărat sau un plan cu SMS-uri incluse (nu trialul fără
  // SMS și nici un plan oferit fără SMS).
  const areSms =
    (profile?.sms_credit ?? 0) > 0 || (!!profile?.plan && profile.plan !== "trial" && !areFaraSmsIncluse(profile));
  const pasiConfigurare: PasConfigurare[] | null = esteProprietar && !primiiPasiAscunsi
    ? [
        {
          cheie: "statie",
          titlu: "Completează adresa și programul stației",
          descriere: "Apar pe pagina publică și stabilesc orele în care se pot face programări.",
          href: `/setari/statii/${statie.id}`,
          gata: !!detaliiStatie?.adresa?.trim() && !!detaliiStatie?.localitate?.trim() && areProgram,
        },
        {
          cheie: "clienti",
          titlu: "Adaugă sau importă clienții",
          descriere: "Din Clienți: unul câte unul sau dintr-un fișier CSV exportat din Excel.",
          href: "/clienti",
          gata: (pasiClientiResult?.count ?? 0) > 0,
        },
        {
          cheie: "pagina",
          titlu: "Activează programările online",
          descriere: "Trimite clienților linkul paginii publice sau pune codul QR la recepție.",
          href: "/smart-page",
          gata: paginaPublica && detaliiStatie?.booking_activ !== false,
        },
        {
          cheie: "programare",
          titlu: "Fă prima programare",
          descriere: "Din Programări sau direct din calendarul de mai jos.",
          href: "/programari",
          gata: (pasiProgramariResult?.count ?? 0) > 0,
        },
        areSms
          ? {
              cheie: "sms",
              titlu: "Pregătește SMS-urile de reamintire",
              descriere: "Verifică mesajele din Remindere: pleacă automat înainte de expirarea ITP.",
              href: "/remindere",
              gata: true,
            }
          : {
              cheie: "sms",
              titlu: "Cumpără SMS-uri pentru remindere",
              descriere: "Reminderele de ITP pleacă automat doar cu SMS-uri disponibile în cont.",
              href: "/setari/abonament",
              gata: (pasiRemindereResult?.count ?? 0) > 0,
            },
      ]
    : null;
  // Ziua (în România) a fiecărei vizite, calculată o singură dată.
  const smartViews = ((smartViewsResult?.data ?? []) as { viewed_at: string }[]).map((r) => ({
    viewed_at: r.viewed_at,
    zi: aziInRomania(Date.parse(r.viewed_at)),
  }));

  const smartTotalToday = smartViews.filter((r) => r.zi === azi).length;
  const smartTotal7d = smartViews.filter((r) => r.viewed_at >= ago7).length;
  const smartTotal30d = smartViews.length;

  // Build last 7 days sparkline
  const smartByDay7 = Array.from({ length: 7 }, (_, i) => {
    const dateStr = format(subDays(acum, 6 - i), "yyyy-MM-dd");
    return { date: dateStr, views: smartViews.filter((r) => r.zi === dateStr).length };
  });

  // Compute KPI values
  const programariAzi = programariAziResult.data ?? [];
  const programariAziCount = programariAzi.length;
  const finalizateAziArr = finalizateAziResult.data ?? [];
  const finalizateAziCount = finalizateAziArr.length;

  // Venitul contorizează toate programările active (nu anulate/neprezent)
  // Venitul = doar programările finalizate (încasate), ca în Rapoarte.
  const contorizeazaVenit = (s: string) => s === "finalizat";

  // Luna curentă stats
  const programariLuna = programariLunaResult.data ?? [];
  const venitLuna = programariLuna
    .filter((p) => contorizeazaVenit(p.status))
    .reduce((s, p) => s + Number(p.pret ?? 0), 0);
  const finalizateLuna = programariLuna.filter((p) => p.status === "finalizat").length;

  // Luna trecută stats
  const programariLunaPre = programariLunaPreResult.data ?? [];
  const venitLunaPre = programariLunaPre
    .filter((p) => contorizeazaVenit(p.status))
    .reduce((s, p) => s + Number(p.pret ?? 0), 0);
  const finalizateLunaPre = programariLunaPre
    .filter((p) => p.status === "finalizat").length;

  // Trends
  const trendProgramari = calcTrend(
    programariAziCount,
    programariIeriResult.count ?? 0
  );
  const trendFinalizate = calcTrend(
    finalizateAziCount,
    finalizateIeriResult.count ?? 0
  );
  const trendVenit = calcTrend(venitLuna, venitLunaPre);

  // Grafic lunar: one entry per day of month
  const daysInMonth = getDaysInMonth(acum);
  const monthStr = format(acum, "yyyy-MM");
  const graficData: ZiData[] = Array.from({ length: daysInMonth }, (_, i) => {
    const dayNum = i + 1;
    const dateKey = `${monthStr}-${String(dayNum).padStart(2, "0")}`;
    const rows = programariLuna.filter((p) => p.data_programare === dateKey);
    return {
      zi: String(dayNum),
      programari: rows.length,
      finalizate: rows.filter((p) => p.status === "finalizat").length,
      venit: veziVenituri
        ? rows.filter((p) => contorizeazaVenit(p.status)).reduce((s, p) => s + Number(p.pret ?? 0), 0)
        : 0,
    };
  });

  // Rezumat lună
  const totalLuna = programariLuna.length;
  const anulateLuna = programariLuna.filter((p) => p.status === "anulat").length;
  const neprezentLuna = programariLuna.filter((p) => p.status === "neprezent").length;
  const rataSucces =
    totalLuna - anulateLuna > 0
      ? Math.round((finalizateLuna / (totalLuna - anulateLuna)) * 100)
      : 0;

  // Normalize activitate data (Supabase returns object or array for relations)
  type RawActivitate = {
    id: string;
    status: string;
    updated_at: string;
    client: { nume: string; prenume: string | null } | { nume: string; prenume: string | null }[] | null;
    vehicul: { nr_inmatriculare: string } | { nr_inmatriculare: string }[] | null;
  };

  const activitate = (activitateResult.data ?? []).map((item: RawActivitate) => ({
    id: item.id,
    status: item.status,
    updated_at: item.updated_at,
    client: Array.isArray(item.client)
      ? (item.client[0] ?? null)
      : item.client,
    vehicul: Array.isArray(item.vehicul)
      ? (item.vehicul[0] ?? null)
      : item.vehicul,
  }));

  return (
    <div className="space-y-6">
      {/* Salut */}
      <FadeUp delay={0}>
        <h1 className="text-xl font-semibold text-[#111318] tracking-tight">
          {getGreeting(profile?.full_name, acum.getHours())}
        </h1>
        <p className="text-sm text-[#6B7280] mt-0.5">
          {dataAziCap} · {statie.nume}
        </p>
      </FadeUp>

      {pasiConfigurare && (
        <FadeUp delay={0.04}>
          <PrimiiPasi statieId={statie.id} pasi={pasiConfigurare} />
        </FadeUp>
      )}

      {/* Banner Smart Page / Programări */}
      {paginaPublica && statie.slug && (
        <FadeUp delay={0.08}>
          <SmartPageBanner slug={statie.slug} numeStatie={statie.nume} />
        </FadeUp>
      )}

      {/* KPI Cards */}
      <KpiCards
        programariAzi={programariAziCount}
        finalizateAzi={finalizateAziCount}
        venitLuna={veziVenituri ? venitLuna : null}
        remindereAzi={remindereResult.count ?? 0}
        trendProgramari={trendProgramari}
        trendFinalizate={trendFinalizate}
        trendVenit={trendVenit}
        lunaCurenta={lunaLabelCap}
      />

      {/* Calendar programări — vezi programările existente și fă altele noi */}
      <FadeUp delay={0.26}>
        <CalendarProgramari statieId={statie.id} />
      </FadeUp>

      {/* Programări azi + ITP atenție */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        <FadeUp delay={0.32} className="xl:col-span-3">
          <ProgramariAzi programari={programariAzi} />
        </FadeUp>
        <FadeUp delay={0.38} className="xl:col-span-2">
          <ExpirareCurande
            vehiculeExpira={vehiculeExpiraResult.data ?? []}
            vehiculeExpirate={vehiculeExpirateResult.data ?? []}
          />
        </FadeUp>
      </div>

      {/* Grafic lunar */}
      <FadeUp delay={0.44}>
        <GraficLunarLazy data={graficData} lunaLabel={lunaLabelCap} />
      </FadeUp>

      {/* Activitate + rezumat */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <FadeUp delay={0.5}>
          <ActivitateRecenta items={activitate} />
        </FadeUp>

        <div className="flex flex-col gap-6">
          {hasSmartPage && statie.slug && (
            <FadeUp delay={0.52}>
              <SmartPageWidgetLazy
                slug={statie.slug}
                totalToday={smartTotalToday}
                total7d={smartTotal7d}
                total30d={smartTotal30d}
                byDay7={smartByDay7}
              />
            </FadeUp>
          )}

        <FadeUp delay={0.54}>
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 h-full">
            <p className="text-base font-semibold text-[#111318] mb-4">
              Rezumat {lunaLabelCap}
            </p>
            <div className="grid grid-cols-2 gap-px bg-[#F7F8FA] rounded-lg overflow-hidden border border-[#E5E7EB]">
              {[
                { label: "Programate", value: totalLuna },
                { label: "Finalizate", value: finalizateLuna },
                { label: "No-show", value: neprezentLuna },
                { label: "Rată succes", value: `${rataSucces}%` },
              ].map(({ label, value }) => (
                <div key={label} className="bg-white px-4 py-4">
                  <p className="text-2xl font-semibold text-[#111318] leading-none mb-1">
                    {value}
                  </p>
                  <p className="text-[11px] text-[#6B7280] font-medium">{label}</p>
                </div>
              ))}
            </div>
            {finalizateLunaPre > 0 && (
              <p className="text-xs text-[#6B7280] mt-3 text-center">
                Luna trecută: {finalizateLunaPre} finalizate
                {veziVenituri ? ` · ${venitLunaPre.toLocaleString("ro-RO")} RON` : ""}
              </p>
            )}
          </div>
        </FadeUp>
        </div>
      </div>

      <QuickActions statieId={statie.id} />
    </div>
  );
}
