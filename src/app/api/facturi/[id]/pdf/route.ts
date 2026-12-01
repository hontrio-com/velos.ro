import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { stareMfaAdmin } from "@/lib/mfa-admin";
import { createServiceClient } from "@/lib/supabase/service";
import { descarcaPdfFactura } from "@/lib/smartbill";

export const dynamic = "force-dynamic";

/**
 * PDF-ul unei facturi, direct din SmartBill. Doar pentru clientul facturii
 * (sau un administrator) — id-ul facturii nu e suficient.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Factură invalidă" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Neautentificat" }, { status: 401 });

  const db = createServiceClient();
  const [{ data: factura }, { data: profil }] = await Promise.all([
    db.from("facturi").select("profile_id, smartbill_serie, smartbill_numar").eq("id", id).maybeSingle(),
    db.from("profiles").select("is_admin").eq("id", user.id).maybeSingle(),
  ]);

  // Clientul își vede facturile; adminul pe ale tuturor, doar cu verificarea în doi pași
  // proaspătă (altfel e dus la /mfa, nu primește un „nu există” derutant).
  const esteAlLui = !!factura && factura.profile_id === user.id;
  let adminVerificat = false;
  if (!esteAlLui && profil?.is_admin) {
    const mfa = await stareMfaAdmin(supabase, user);
    if (mfa !== "ok") return NextResponse.redirect(new URL(mfa === "inrolare" ? "/mfa/inrolare" : "/mfa", request.url));
    adminVerificat = true;
  }
  if (!factura || (!esteAlLui && !adminVerificat)) {
    return NextResponse.json({ error: "Factura nu există" }, { status: 404 });
  }
  if (!factura.smartbill_serie || !factura.smartbill_numar) {
    return NextResponse.json({ error: "Factura nu a fost emisă încă" }, { status: 409 });
  }

  const pdf = await descarcaPdfFactura(factura.smartbill_serie, factura.smartbill_numar);
  if (!pdf) {
    return NextResponse.json(
      { error: "PDF-ul nu poate fi descărcat acum. Încearcă din nou în câteva minute." },
      { status: 502 }
    );
  }

  const numeFisier = `Factura-${factura.smartbill_serie}-${factura.smartbill_numar}.pdf`.replace(/[^\w.-]/g, "_");
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${numeFisier}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
