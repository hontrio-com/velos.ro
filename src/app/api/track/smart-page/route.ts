import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { inLimita, ipClient } from "@/lib/limita-rata";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function detectSource(referer: string | null): string {
  if (!referer) return "direct";
  const r = referer.toLowerCase();
  if (r.includes("google.")) return "google";
  if (r.includes("facebook.com") || r.includes("fb.com") || r.includes("l.facebook")) return "facebook";
  if (r.includes("instagram.com")) return "instagram";
  if (r.includes("tiktok.com")) return "tiktok";
  if (r.includes("whatsapp.com") || r.includes("wa.me")) return "whatsapp";
  if (r.includes("twitter.com") || r.includes("t.co") || r.includes("x.com")) return "twitter";
  if (r.includes("velos.ro") || r.includes("localhost")) return "internal";
  return "other";
}

function detectDevice(ua: string | null): string {
  if (!ua) return "desktop";
  const u = ua.toLowerCase();
  if (/tablet|ipad|playbook|silk/.test(u)) return "tablet";
  if (/mobile|android|iphone|ipod|blackberry|opera mini|iemobile|windows phone/.test(u)) return "mobile";
  return "desktop";
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { statieId, referer: bodyReferer } = body;
    if (typeof statieId !== "string" || !UUID.test(statieId)) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    // Vizitele unui IP pe o stație: cel mult 30 pe oră (statisticile nu se umflă cu un script).
    if (!(await inLimita(`track:${await ipClient()}:${statieId}`, 3600, 30))) {
      return NextResponse.json({ ok: true });
    }

    const ua = req.headers.get("user-agent");

    // Use document.referrer sent by client (actual traffic source), not the fetch referer
    const source = detectSource(typeof bodyReferer === "string" ? bodyReferer : null);

    const device = detectDevice(ua);

    const supabase = createServiceClient();
    // Doar paginile publice active.
    const { data: pagina } = await supabase
      .from("smart_page")
      .select("statie_id")
      .eq("statie_id", statieId)
      .eq("activa", true)
      .maybeSingle();
    if (!pagina) return NextResponse.json({ ok: true });

    await (supabase as any).from("smart_page_views").insert({
      statie_id: statieId,
      source,
      device,
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false });
  }
}
