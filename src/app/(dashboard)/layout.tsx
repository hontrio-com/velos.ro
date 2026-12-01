import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { TrialBanner } from "@/components/dashboard/trial-banner";
import { BannerDateFacturare } from "@/components/dashboard/banner-date-facturare";
import { stareBannerFacturare } from "@/lib/banner-facturare";
import { ImpersonationBanner } from "@/components/layout/impersonation-banner";
import { getImpersonare } from "@/lib/impersonation";
import { getStatieForUser } from "@/lib/get-user-statie";
import { getInfoTrial } from "@/lib/sms-disponibil";
import type { SubscriptionStatus } from "@/lib/stripe";
import { stareEfectiva, areAcces } from "@/lib/acces-cont";
import { utilizatorCurent } from "@/lib/utilizator-curent";

// Routes that are accessible even when trial expired / subscription canceled
const BILLING_EXEMPT = ["/setari/abonament", "/setari/profil", "/suspendat"];

// Routes only accessible by the station owner
const OWNER_ONLY_ROUTES = ["/angajati", "/setari", "/smart-page", "/rapoarte", "/remindere"];

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [supabase, user] = await Promise.all([createClient(), utilizatorCurent()]);

  if (!user) redirect("/login");

  // Citite deodată (înainte: una după alta, ~7 drumuri la Supabase înaintea primului
  // byte). Stațiile și stația activă se citesc din start: majoritatea conturilor sunt
  // proprietari; pentru un angajat, citirea e ieftină și ignorată.
  const [impersonare, { data: profileRaw }, { data: statiiProprietar }, statieActiva] = await Promise.all([
    getImpersonare(),
    (supabase as any)
      .from("profiles")
      .select("full_name, suspended_at, plan, subscription_status, trial_expires_at, onboarding_completed, role, owner_profile_id, is_admin")
      .eq("id", user.id)
      .single(),
    supabase.from("statii").select("id, nume, activa").eq("owner_id", user.id).order("created_at"),
    getStatieForUser(),
  ]);
  const impersonareBanner = impersonare ? (
    <ImpersonationBanner
      targetEmail={impersonare.target_email}
      targetName={impersonare.target_name}
      adminEmail={impersonare.admin_email}
      expiresAt={impersonare.expires_at}
    />
  ) : null;

  const profile = profileRaw as {
    full_name: string | null;
    suspended_at: string | null;
    plan: string;
    subscription_status: string;
    trial_expires_at: string | null;
    onboarding_completed: boolean;
    role: "owner" | "angajat";
    owner_profile_id: string | null;
    is_admin: boolean | null;
  } | null;

  if (profile?.suspended_at) redirect("/suspendat");

  const role: "owner" | "angajat" = profile?.role ?? "owner";

  // ── Angajat flow ──────────────────────────────────────────────────────────
  if (role === "angajat") {
    // Use service client to bypass RLS — angajati policy only allows owners,
    // so the regular client would return null for the employee's own record.
    const db = createServiceClient();
    const { data: angajatRaw } = await db
      .from("angajati")
      .select("statie_id, permisiuni, statii(id, nume, activa, owner_id)")
      .eq("profile_id", user.id)
      .eq("activ", true)
      .maybeSingle();

    type StatieAngajat = { id: string; nume: string; activa: boolean; owner_id: string };
    const angajat = angajatRaw as { statie_id: string; permisiuni: Record<string, boolean> | null; statii: StatieAngajat | StatieAngajat[] | null } | null;

    // Sign out and redirect to login — avoids redirect loop since we sign out first
    if (!angajat) {
      await supabase.auth.signOut();
      redirect("/login");
    }

    const statieRaw = Array.isArray(angajat.statii) ? angajat.statii[0] : angajat.statii;

    // Proprietarul stației fără plan valabil (trial încheiat, abonament anulat sau
    // cont suspendat): angajatul nu poate alege un plan, deci nu intră în platformă.
    if (statieRaw?.owner_id) {
      const { data: owner } = await db
        .from("profiles")
        .select("plan, subscription_status, trial_expires_at, suspended_at")
        .eq("id", statieRaw.owner_id)
        .maybeSingle();
      if (owner && (owner.suspended_at || !areAcces(stareEfectiva(owner)))) {
        redirect("/abonament-expirat");
      }
    }
    const statii = statieRaw ? [statieRaw as { id: string; nume: string; activa: boolean }] : [];
    const permisiuni = angajat.permisiuni ?? {};

    // Route-level access control for employees
    const headersList = await headers();
    const pathname = headersList.get("x-pathname") ?? "";

    // Check if employee is trying to access an owner-only route
    const isOwnerOnlyRoute = OWNER_ONLY_ROUTES.some((r) => pathname.startsWith(r));
    // Check if the specific section is in their permissions
    const routePermissionMap: Record<string, string> = {
      "/programari": "programari",
      "/clienti": "clienti",
      "/vehicule": "vehicule",
      "/rapoarte": "rapoarte",
      "/remindere": "remindere",
    };
    const requiredPermission = Object.entries(routePermissionMap).find(([r]) =>
      pathname.startsWith(r)
    )?.[1];

    if (
      (isOwnerOnlyRoute && !requiredPermission) ||
      (requiredPermission && !permisiuni[requiredPermission])
    ) {
      redirect("/dashboard");
    }

    return (
      <DashboardShell
        userEmail={user.email}
        userName={profile?.full_name ?? undefined}
        statii={statii}
        permisiuni={permisiuni}
        role="angajat"
      >
        {impersonareBanner}
        {children}
      </DashboardShell>
    );
  }

  // ── Owner flow ────────────────────────────────────────────────────────────

  // Statia efectiv folosita de paginile randate pe server (statieActiva, citita mai sus)
  // — comutatorul trebuie sa arate exact statia ale carei date sunt afisate.
  const statii = statiiProprietar;

  // Redirect to onboarding if not completed yet
  if (!profile?.onboarding_completed) redirect("/onboarding");

  // Subscription gating
  const trialEndsAt = profile?.trial_expires_at ?? null;
  const currentPlan = profile?.plan ?? "trial";

  // Aceeași regulă ca pagina Abonament și cronul de remindere (src/lib/acces-cont.ts).
  const effectiveStatus: SubscriptionStatus = stareEfectiva(profile);

  // Fără plan valabil (trial încheiat sau abonament anulat): doar pagina
  // Abonament, unde își alege un plan. Datele rămân neatinse.
  if (!areAcces(effectiveStatus)) {
    const headersList = await headers();
    const pathname = headersList.get("x-pathname") ?? "";
    const isBillingExempt = BILLING_EXEMPT.some((r) => pathname.startsWith(r));
    if (!isBillingExempt) redirect("/setari/abonament");
  }

  // Trial fără SMS incluse (conturi noi, migrația 012) — doar pentru textul
  // bannerului. Citire separată și tolerantă: NU în select-ul de profil de mai sus
  // (dacă migrația lipsește, acel select ar eșua → bucla /onboarding <-> /dashboard).
  // „Adaugă CUI-ul firmei": facturile se emit automat pe firmă (datele de la ANAF).
  // Cele două bannere se citesc deodată.
  const [{ trialFaraSms }, bannerFacturare] = await Promise.all([
    currentPlan === "trial" ? getInfoTrial(user.id) : Promise.resolve({ trialFaraSms: false }),
    stareBannerFacturare(user.id),
  ]);

  return (
    <DashboardShell
      userEmail={user.email}
      userName={profile?.full_name ?? undefined}
      statii={statii ?? []}
      statieActivaId={statieActiva?.id ?? null}
      permisiuni={null}
      role="owner"
      isAdmin={profile?.is_admin === true}
    >
      {impersonareBanner}
      <TrialBanner
        subscriptionStatus={effectiveStatus}
        trialEndsAt={trialEndsAt}
        plan={profile?.plan ?? "trial"}
        trialFaraSms={trialFaraSms}
      />
      {bannerFacturare.arata && <BannerDateFacturare facturiBlocate={bannerFacturare.facturiBlocate} />}
      {children}
    </DashboardShell>
  );
}
