"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { cereMfaAdmin } from "@/lib/mfa-admin";
import { createServiceClient } from "@/lib/supabase/service";
import { sendContSuspendatEmail, sendContReactivatEmail } from "@/lib/email";
import type { Json } from "@/types/database.types";
import { valideazaTermenPlanOferit } from "@/lib/plan-oferit";

interface AdminUser { id: string; email: string }

async function requireAdmin(): Promise<AdminUser> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Neautentificat");

  const { data: profile } = await supabase
    .from("profiles").select("is_admin").eq("id", user.id).single();
  if (!profile?.is_admin) throw new Error("Acces interzis");
  await cereMfaAdmin(supabase, user);
  return { id: user.id, email: user.email ?? "" };
}

async function logAudit(
  admin: AdminUser,
  actiune: string,
  targetType: string,
  targetId: string,
  targetLabel: string,
  detalii?: { [cheie: string]: Json | undefined }
) {
  try {
    const supabase = createServiceClient();
    await supabase.from("admin_audit_log").insert({
      admin_id: admin.id,
      admin_email: admin.email,
      actiune,
      target_type: targetType,
      target_id: targetId,
      target_label: targetLabel,
      detalii: detalii ?? null,
    });
  } catch { /* audit failure nu blochează acțiunea */ }
}

// ── Utilizatori ─────────────────────────────────────────────────

/** Planul oferit (dat manual, fără abonament Stripe) — migrația 038. */
export interface OptiuniPlanOferit {
  /** Ultima zi a planului, „YYYY-MM-DD” (calendarul României); gol = fără termen. */
  panaLa?: string | null;
  /** Planul nu include SMS-urile lunare: contul trimite doar din credit. */
  faraSms?: boolean;
}

const PLANURI_ADMIN = ["trial", "basic", "pro", "enterprise"] as const;

export async function updateUserPlan(
  profileId: string,
  plan: string,
  optiuni: OptiuniPlanOferit = {}
): Promise<{ error?: string }> {
  const admin = await requireAdmin();
  if (!(PLANURI_ADMIN as readonly string[]).includes(plan)) return { error: "Plan necunoscut." };
  const supabase = createServiceClient();
  const { data: old } = await supabase
    .from("profiles")
    .select("plan, email, subscription_status, stripe_subscription_id, plan_oferit_pana_la, plan_oferit_fara_sms")
    .eq("id", profileId)
    .single();
  if (!old) return { error: "Utilizator negăsit." };
  // Statusul urmează planul (accesul se decide după amândouă, src/lib/acces-cont.ts):
  // un plan plătit dat manual unui cont fără abonament activ îl deblochează, iar
  // „trial" readuce contul la perioada de probă (care expiră la trial_expires_at).
  // Un abonament Stripe activ / cu plata în curs își păstrează statusul: clientul
  // plătește în continuare, deci nu-l blocăm din panoul de admin.
  const statusVechi = old?.subscription_status ?? "trial";
  const abonamentStripeInCurs =
    !!old?.stripe_subscription_id && (statusVechi === "active" || statusVechi === "past_due");
  if (abonamentStripeInCurs && plan === "trial") {
    // Pe „trial" contul s-ar bloca (trialul lui a expirat), deși Stripe îl taxează în continuare.
    return { error: "Contul are un abonament Stripe activ: anulează-l din Stripe, nu din panou." };
  }
  const statusNou = abonamentStripeInCurs
    ? statusVechi
    : plan === "trial"
      ? "trial"
      : ["trial", "trial_expired", "canceled"].includes(statusVechi)
        ? "active"
        : statusVechi;
  // Termenul și SMS-urile contează doar la un plan plătit dat manual (fără abonament
  // Stripe): cine plătește primește planul întreg. Fiecare schimbare din panou le
  // stabilește din nou (golite = plan fără termen, cu SMS-urile planului).
  const oferit = plan !== "trial" && !old.stripe_subscription_id;
  if (!oferit && (optiuni.panaLa || optiuni.faraSms)) {
    return {
      error: old.stripe_subscription_id
        ? "Contul plătește prin Stripe: perioada și SMS-urile urmează abonamentul."
        : "Perioada de probă nu are termen sau SMS-uri de ales aici.",
    };
  }
  let panaLa: string | null = null;
  if (oferit && optiuni.panaLa) {
    const termen = valideazaTermenPlanOferit(optiuni.panaLa);
    if ("eroare" in termen) return { error: termen.eroare };
    panaLa = termen.iso;
  }
  const faraSms = oferit && optiuni.faraSms === true;

  const { error } = await supabase.from("profiles")
    .update({
      plan: plan as (typeof PLANURI_ADMIN)[number],
      subscription_status: statusNou,
      plan_oferit_pana_la: panaLa,
      plan_oferit_fara_sms: faraSms,
    })
    .eq("id", profileId);
  if (error) throw new Error(error.message);
  // Momentele, nu textele: baza întoarce „…+00:00”, iar termenul nou e „…Z”.
  const termenVechi = old.plan_oferit_pana_la ? Date.parse(old.plan_oferit_pana_la) : null;
  const oferitSchimbat =
    (panaLa ? Date.parse(panaLa) : null) !== termenVechi || faraSms !== old.plan_oferit_fara_sms;
  await logAudit(admin, "change_plan", "user", profileId, old.email ?? profileId, {
    old_plan: old.plan, new_plan: plan,
    ...(statusNou !== statusVechi ? { old_status: statusVechi, new_status: statusNou } : {}),
    ...(oferitSchimbat
      ? {
          old_plan_oferit_pana_la: old.plan_oferit_pana_la, new_plan_oferit_pana_la: panaLa,
          old_plan_oferit_fara_sms: old.plan_oferit_fara_sms, new_plan_oferit_fara_sms: faraSms,
        }
      : {}),
  });
  revalidatePath("/admin/utilizatori");
  return {};
}

/** Cel mult atât credit SMS dat manual într-o operație (o greșeală de tastare nu dă milioane). */
const MAX_CREDIT_MANUAL = 100_000;

/** Număr întreg între min și MAX_CREDIT_MANUAL (NaN, zecimale și text sunt refuzate). */
function cantitateCreditValida(n: unknown, min: number): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= min && n <= MAX_CREDIT_MANUAL;
}

export async function addSmsCredit(profileId: string, amount: number) {
  const admin = await requireAdmin();
  if (!cantitateCreditValida(amount, 1)) {
    throw new Error(`Cantitate invalidă: un număr întreg între 1 și ${MAX_CREDIT_MANUAL}.`);
  }
  const supabase = createServiceClient();
  // Creștere atomică în bază (aceeași funcție ca la restituirea creditului): două
  // adăugări simultane nu se mai suprascriu una pe alta, ca la citire + scriere.
  const { data: creditNou, error } = await supabase.rpc("restituie_credit_sms", {
    p_profile_id: profileId,
    p_count: amount,
  });
  if (error) throw new Error(error.message);
  if (typeof creditNou !== "number" || creditNou < 0) throw new Error("Utilizator negăsit");
  const { data } = await supabase.from("profiles").select("email").eq("id", profileId).maybeSingle();
  await logAudit(admin, "add_sms_credit", "user", profileId, data?.email ?? profileId, {
    amount, old_credit: creditNou - amount, new_credit: creditNou,
  });
  revalidatePath("/admin/utilizatori");
  revalidatePath("/admin/sms");
}

export async function setSmsCredit(profileId: string, amount: number) {
  const admin = await requireAdmin();
  // Înainte: NaN (câmp gol) trecea de „amount < 0”, update-ul eșua în tăcere (coloana
  // e NOT NULL), iar jurnalul și interfața raportau succes.
  if (!cantitateCreditValida(amount, 0)) {
    throw new Error(`Cantitate invalidă: un număr întreg între 0 și ${MAX_CREDIT_MANUAL}.`);
  }
  const supabase = createServiceClient();
  const { data, error: eroareCitire } = await supabase
    .from("profiles").select("sms_credit, email").eq("id", profileId).maybeSingle();
  if (eroareCitire) throw new Error(eroareCitire.message);
  if (!data) throw new Error("Utilizator negăsit");
  const { error } = await supabase.from("profiles").update({ sms_credit: amount }).eq("id", profileId);
  if (error) throw new Error(error.message);
  await logAudit(admin, "set_sms_credit", "user", profileId, data.email ?? profileId, {
    old_credit: data?.sms_credit, new_credit: amount,
  });
  revalidatePath("/admin/utilizatori");
  revalidatePath("/admin/sms");
}

export async function toggleAdminRole(profileId: string, isAdmin: boolean) {
  const admin = await requireAdmin();
  // Panoul nu poate rămâne fără niciun admin dintr-o greșeală de clic.
  if (!isAdmin && profileId === admin.id) throw new Error("Nu îți poți elimina propriile drepturi de admin.");
  const supabase = createServiceClient();
  const { data } = await supabase.from("profiles").select("email").eq("id", profileId).maybeSingle();
  if (!data) throw new Error("Utilizator negăsit");
  const { error } = await supabase.from("profiles").update({ is_admin: isAdmin }).eq("id", profileId);
  if (error) throw new Error(error.message);
  await logAudit(admin, isAdmin ? "grant_admin" : "revoke_admin", "user", profileId, data.email ?? profileId);
  revalidatePath("/admin/utilizatori");
}

export async function suspendUser(profileId: string, reason: string) {
  const admin = await requireAdmin();
  const motiv = typeof reason === "string" ? reason.trim() : "";
  if (!motiv) throw new Error("Motivul suspendării este obligatoriu.");
  if (motiv.length > 500) throw new Error("Motivul e prea lung (maximum 500 de caractere).");
  if (profileId === admin.id) throw new Error("Nu îți poți suspenda propriul cont.");
  const supabase = createServiceClient();
  const { data } = await supabase.from("profiles").select("email, full_name").eq("id", profileId).maybeSingle();
  if (!data) throw new Error("Utilizator negăsit");
  const { error } = await supabase.from("profiles").update({
    suspended_at: new Date().toISOString(),
    suspend_reason: motiv,
  }).eq("id", profileId);
  if (error) throw new Error(error.message);
  await logAudit(admin, "suspend_user", "user", profileId, data.email ?? profileId, { reason: motiv });
  revalidatePath("/admin/utilizatori");

  if (data?.email) {
    await sendContSuspendatEmail(data.email, {
      numeComplet: data.full_name ?? data.email,
      motiv,
    }).catch(console.error);
  }
}

export async function unsuspendUser(profileId: string) {
  const admin = await requireAdmin();
  const supabase = createServiceClient();
  const { data } = await supabase.from("profiles").select("email, full_name").eq("id", profileId).maybeSingle();
  if (!data) throw new Error("Utilizator negăsit");
  const { error } = await supabase.from("profiles").update({
    suspended_at: null,
    suspend_reason: null,
  }).eq("id", profileId);
  if (error) throw new Error(error.message);
  await logAudit(admin, "unsuspend_user", "user", profileId, data.email ?? profileId);
  revalidatePath("/admin/utilizatori");

  if (data?.email) {
    await sendContReactivatEmail(data.email, {
      numeComplet: data.full_name ?? data.email,
    }).catch(console.error);
  }
}

// ── Stații ──────────────────────────────────────────────────────

export async function toggleStation(statieId: string, activa: boolean) {
  const admin = await requireAdmin();
  const supabase = createServiceClient();
  const { data } = await supabase.from("statii").select("nume").eq("id", statieId).single();
  // Dezactivată de admin = blocată: proprietarul nu o mai poate reactiva (migrația 021).
  const { error } = await supabase.from("statii").update({ activa, blocata_de_admin: !activa }).eq("id", statieId);
  // Fără jurnal „reușit” pentru o schimbare care nu s-a făcut.
  if (error) throw new Error(error.message);
  await logAudit(admin, activa ? "activate_station" : "deactivate_station", "statie", statieId, data?.nume ?? statieId);
  revalidatePath("/admin/statii");
  revalidatePath("/[slug]", "page");
}

export async function deleteStation(statieId: string) {
  const admin = await requireAdmin();
  const supabase = createServiceClient();
  const { data } = await supabase.from("statii").select("nume").eq("id", statieId).single();
  const { error } = await supabase.from("statii").delete().eq("id", statieId);
  if (error) throw new Error(error.message);
  await logAudit(admin, "delete_station", "statie", statieId, data?.nume ?? statieId);
  revalidatePath("/admin/statii");
  revalidatePath("/[slug]", "page");
}

export async function getStatieStats(statieId: string): Promise<{
  programariCount: number;
  angajatiCount: number;
  clientiUnici: number;
  ultimaProgramare: string | null;
}> {
  await requireAdmin();
  const supabase = createServiceClient();
  const [
    { count: programariCount },
    { count: angajatiCount },
    { data: programariData },
  ] = await Promise.all([
    supabase.from("programari").select("*", { count: "exact", head: true }).eq("statie_id", statieId),
    supabase.from("angajati").select("*", { count: "exact", head: true }).eq("statie_id", statieId),
    supabase.from("programari").select("client_id, created_at")
      .eq("statie_id", statieId).order("created_at", { ascending: false }).limit(500),
  ]);
  const clientiUnici = new Set(programariData?.map((p) => p.client_id).filter(Boolean)).size;
  return {
    programariCount: programariCount ?? 0,
    angajatiCount: angajatiCount ?? 0,
    clientiUnici,
    ultimaProgramare: programariData?.[0]?.created_at ?? null,
  };
}

// ── Admin Settings ───────────────────────────────────────────────

export async function updateAdminSetting(
  cheie: string,
  valoare: string
): Promise<{ error?: string }> {
  const admin = await requireAdmin();

  // Doar setările cunoscute, fiecare validată (BUGBILL-19): un preț „0,06” sau „abc”
  // ajungea în checkout ca 0 / NaN și oprea plata SMS-urilor pentru toți clienții.
  if (!["trial_zile", "sms_pret_eur", "trial_sms_limita"].includes(cheie)) {
    return { error: "Setare necunoscută." };
  }
  let deSalvat = valoare;
  if (cheie === "sms_pret_eur") {
    const text = String(valoare).trim().replace(",", ".");
    const pret = Number(text);
    if (!/^\d+(\.\d{1,4})?$/.test(text) || !(pret >= 0.01 && pret <= 1)) {
      return { error: "Prețul unui SMS: între 0,01 și 1 €, ex. 0.05." };
    }
    deSalvat = String(pret);
  }
  if (cheie === "trial_sms_limita") {
    const text = String(valoare).trim();
    if (!/^\d{1,5}$/.test(text) || Number(text) > 10_000) {
      return { error: "SMS-urile din trial: un număr întreg între 0 și 10.000." };
    }
    deSalvat = String(Number(text));
  }
  if (cheie === "trial_zile") {
    // Aceeași regulă ca set_trial_expires_at (migrația 015): ^[0-9]{1,3}$ și 1..365,
    // altfel triggerul pune 30 de zile fără nicio eroare. Fără parseInt/Number pe
    // textul brut: „3.5", „1e1" ar trece aici, dar triggerul le-ar ignora.
    const text = String(valoare).trim();
    if (!/^\d{1,3}$/.test(text) || Number(text) < 1 || Number(text) > 365) {
      return { error: "Durata trialului: un număr întreg de zile, între 1 și 365." };
    }
    deSalvat = String(Number(text)); // „030" → „30"
  }

  const supabase = createServiceClient();
  const { error } = await supabase.from("admin_settings").upsert(
    { cheie, valoare: deSalvat, updated_at: new Date().toISOString() },
    { onConflict: "cheie" }
  );
  if (error) {
    console.error(`[admin] Setarea ${cheie} nu a fost salvată:`, error.message);
    return { error: "Nu am putut salva setarea. Încearcă din nou." };
  }
  await logAudit(admin, "update_setting", "setting", cheie, cheie, { valoare: deSalvat });
  revalidatePath("/admin/setari");
  return {};
}

// ── Broadcast / Notificări ──────────────────────────────────────

export async function sendBroadcast(data: {
  titlu: string;
  mesaj: string;
  tip: string;
  target: string;
}): Promise<{ count: number }> {
  const admin = await requireAdmin();
  const supabase = createServiceClient();

  let query = supabase.from("profiles").select("id").is("suspended_at", null);
  if (data.target !== "all") {
    query = query.eq("plan", data.target);
  }
  const { data: profiles } = await query;
  if (!profiles || profiles.length === 0) return { count: 0 };

  await supabase.from("notificari").insert(
    profiles.map((p) => ({
      profile_id: p.id,
      titlu: data.titlu,
      mesaj: data.mesaj,
      tip: data.tip as "info" | "warning" | "success" | "update",
    }))
  );

  await logAudit(admin, "send_broadcast", "broadcast", "all", data.titlu, {
    target: data.target,
    tip: data.tip,
    destinatari: profiles.length,
  });

  return { count: profiles.length };
}

// ── Audit Log ────────────────────────────────────────────────────

/** Un rând din jurnal; detalii (jsonb) e obiectul scris de logAudit, sau null. */
type RandAudit = {
  id: string;
  admin_email: string;
  actiune: string;
  target_type: string | null;
  target_label: string | null;
  detalii: Record<string, unknown> | null;
  created_at: string;
};

export async function getAuditLog(limit = 200): Promise<RandAudit[]> {
  await requireAdmin();
  const supabase = createServiceClient();
  const { data } = await supabase
    .from("admin_audit_log")
    .select("id, admin_email, actiune, target_type, target_label, detalii, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as RandAudit[];
}
