"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { cereMfaAdmin } from "@/lib/mfa-admin";
import { stripe } from "@/lib/stripe";
import { getInvoiceSubscriptionMetadata } from "@/lib/stripe-compat";
import { factureazaPlata, trimiteFacturaPeEmail, type TipFactura } from "@/lib/facturare";
import {
  platiStripe,
  plataDinFacturaStripe,
  plataDinSesiuneSms,
  reconciliazaPlati,
  type PlataStripe,
  type RaportReconciliere,
} from "@/lib/reconciliere-plati";

async function cereAdmin(): Promise<{ id: string; email: string } | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await createServiceClient()
    .from("profiles")
    .select("is_admin, email")
    .eq("id", user.id)
    .single();
  if (!profile?.is_admin) return null;
  // Verificarea în doi pași, proaspătă (ca pentru paginile /admin); altfel, la /mfa.
  await cereMfaAdmin(supabase, user);
  return { id: user.id, email: profile.email ?? user.email ?? "" };
}

async function jurnal(admin: { id: string; email: string }, actiune: string, tinta: string, detalii: Record<string, unknown>) {
  try {
    await createServiceClient().from("admin_audit_log").insert({
      admin_id: admin.id,
      admin_email: admin.email,
      actiune,
      target_type: "factura",
      target_id: tinta,
      target_label: tinta,
      detalii,
    } as never);
  } catch {
    /* jurnalul nu blochează acțiunea */
  }
}

type RezultatAdmin = { success: boolean; serie?: string; numar?: string; error?: string };

/**
 * Reia emiterea unei facturi eșuate. `confirmat`: adminul a verificat în SmartBill
 * că factura NU există — necesar pentru o emitere neconfirmată sau întreruptă.
 */
export async function retryFacturaAction(facturaId: string, confirmat = false): Promise<RezultatAdmin> {
  const admin = await cereAdmin();
  if (!admin) return { success: false, error: "Acces interzis" };

  const db = createServiceClient();
  const { data: f } = await db.from("facturi").select("*").eq("id", facturaId).maybeSingle();
  if (!f) return { success: false, error: "Factura negăsită" };
  if (!f.profile_id) return { success: false, error: "Factura nu are client" };

  const r = await factureazaPlata(
    db,
    {
      profileId: f.profile_id,
      tip: f.tip as TipFactura,
      referinta: f.referinta,
      suma: Number(f.suma),
      moneda: f.moneda,
      descriere: f.descriere ?? "Servicii Velos CRM",
      platitaLa: f.platita_la,
    },
    { fortat: true, confirmatVerificare: confirmat === true }
  );
  await jurnal(admin, "retry_factura", f.referinta, { rezultat: r.stare, confirmat: confirmat === true });
  revalidatePath("/admin/facturi");

  if (r.stare === "emisa") return { success: true, serie: r.serie, numar: r.numar };
  if (r.stare === "deja_emisa") return { success: true };
  return { success: false, error: "eroare" in r ? r.eroare : r.stare === "in_curs" ? "Emiterea e deja în curs." : "Plata nu se facturează." };
}

/** Retrimite pe email o factură emisă. */
export async function retrimiteFacturaAction(facturaId: string): Promise<{ success: boolean; error?: string }> {
  const admin = await cereAdmin();
  if (!admin) return { success: false, error: "Acces interzis" };
  const r = await trimiteFacturaPeEmail(createServiceClient(), facturaId, { retrimite: true });
  await jurnal(admin, "retrimite_factura", facturaId, { trimisa: r.trimisa });
  revalidatePath("/admin/facturi");
  return r.trimisa ? { success: true } : { success: false, error: r.eroare };
}

export interface PlataAdmin {
  referinta: string;
  tip: string;
  email: string | null;
  descriere: string;
  suma: number;
  moneda: string;
  platitaLa: string | null;
  factura: PlataStripe["factura"];
  /** Doar SMS: creditul a fost dat clientului. */
  creditat?: boolean;
}

/** Plățile Velos din Stripe din ultimele `zile` zile, cu starea facturii fiecăreia. */
export async function verificaPlatiStripeAction(
  zile: number
): Promise<{ plati?: PlataAdmin[]; error?: string }> {
  const admin = await cereAdmin();
  if (!admin) return { error: "Acces interzis" };
  try {
    const plati = await platiStripe(createServiceClient(), Math.min(Math.max(zile, 1), 400));
    return {
      plati: plati.map((p) => ({
        referinta: p.referinta,
        tip: p.tip,
        email: p.email,
        descriere: p.descriere,
        suma: p.suma,
        moneda: p.moneda,
        platitaLa: p.platitaLa,
        factura: p.factura,
        creditat: p.creditat,
      })),
    };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

/**
 * Emite factura unei plăți Stripe (ex. plățile de dinainte de repararea
 * webhook-ului). Datele se citesc din nou din Stripe — nu din browser.
 */
export async function emiteFacturaPlataAction(referinta: string, confirmat = false): Promise<RezultatAdmin> {
  const admin = await cereAdmin();
  if (!admin) return { success: false, error: "Acces interzis" };
  if (!/^(in|cs)_[A-Za-z0-9_]+$/.test(referinta)) return { success: false, error: "Referință invalidă" };

  const db = createServiceClient();
  let plata: PlataStripe | null = null;
  try {
    if (referinta.startsWith("in_")) {
      const inv = (await stripe.invoices.retrieve(referinta)) as unknown as Parameters<typeof plataDinFacturaStripe>[0] & {
        status?: string;
      };
      if (inv.status !== "paid") return { success: false, error: "Factura Stripe nu e plătită." };
      const customerId = typeof inv.customer === "string" ? inv.customer : inv.customer?.id;
      const { data: dupaClient } = await db
        .from("profiles")
        .select("id, email")
        .eq("stripe_customer_id", customerId ?? "")
        .maybeSingle();
      const profileIdMeta = getInvoiceSubscriptionMetadata(inv)?.profile_id;
      const { data: dupaMeta } =
        !dupaClient && profileIdMeta
          ? await db.from("profiles").select("id, email").eq("id", profileIdMeta).maybeSingle()
          : { data: null };
      plata = plataDinFacturaStripe(inv, dupaClient ?? dupaMeta ?? undefined);
    } else {
      const s = (await stripe.checkout.sessions.retrieve(referinta)) as unknown as Parameters<typeof plataDinSesiuneSms>[0];
      const { data: profil } = await db
        .from("profiles")
        .select("id, email")
        .eq("id", s.metadata?.profile_id ?? "")
        .maybeSingle();
      plata = plataDinSesiuneSms(s, profil ?? undefined);
    }
  } catch (err) {
    return { success: false, error: `Stripe: ${(err as Error).message}` };
  }
  if (!plata) return { success: false, error: "Nu e o plată Velos plătită (sau clientul nu mai există)." };

  const r = await factureazaPlata(db, plata, { fortat: true, confirmatVerificare: confirmat === true });
  await jurnal(admin, "emite_factura", referinta, { rezultat: r.stare, suma: plata.suma, moneda: plata.moneda, confirmat: confirmat === true });
  revalidatePath("/admin/facturi");

  if (r.stare === "emisa") return { success: true, serie: r.serie, numar: r.numar };
  if (r.stare === "deja_emisa") return { success: true };
  return { success: false, error: "eroare" in r ? r.eroare : r.stare === "in_curs" ? "Emiterea e deja în curs." : "Plata nu se facturează." };
}

/** Reconcilierea completă pe ultimele `zile` zile: credit SMS, facturi lipsă, abonamente. */
export async function reconciliazaAcumAction(
  zile: number
): Promise<{ raport?: RaportReconciliere; error?: string }> {
  const admin = await cereAdmin();
  if (!admin) return { error: "Acces interzis" };
  try {
    // Fără creditare SMS: un pachet creditat manual de admin (fără rând în
    // sms_purchases) ar fi creditat a doua oară. Creditarea o face doar cronul, pe 7 zile.
    const raport = await reconciliazaPlati(createServiceClient(), {
      zile: Math.min(Math.max(zile, 1), 400),
      pana: Date.now() + 50_000,
      crediteazaSms: false,
    });
    await jurnal(admin, "reconciliere_plati", `${zile} zile`, { ...raport });
    revalidatePath("/admin/facturi");
    return { raport };
  } catch (err) {
    return { error: (err as Error).message };
  }
}
