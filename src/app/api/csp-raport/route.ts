import { inLimita, ipClient } from "@/lib/limita-rata";

export const dynamic = "force-dynamic";

/**
 * Rapoartele Content-Security-Policy (politica e deocamdată doar „Report-Only”, vezi
 * next.config.ts): fiecare încălcare ajunge în jurnalul serverului, ca politica să
 * poată fi trecută pe blocare fără să strice ceva. Fără date personale: doar
 * directiva, sursa blocată și calea paginii.
 */
export async function POST(request: Request) {
  if (!(await inLimita(`csp:${await ipClient()}`, 600, 30))) return new Response(null, { status: 204 });

  let corp: unknown;
  try {
    corp = await request.json();
  } catch {
    return new Response(null, { status: 204 });
  }

  // Formatul vechi: { "csp-report": {...} }; Reporting API: [{ type: "csp-violation", body: {...} }].
  const rapoarte: Record<string, unknown>[] = Array.isArray(corp)
    ? corp.map((r) => (r && typeof r === "object" ? ((r as { body?: unknown }).body as Record<string, unknown>) : null)).filter(Boolean) as Record<string, unknown>[]
    : corp && typeof corp === "object" && (corp as Record<string, unknown>)["csp-report"]
      ? [(corp as Record<string, unknown>)["csp-report"] as Record<string, unknown>]
      : [];

  for (const r of rapoarte.slice(0, 5)) {
    const pagina = String(r["document-uri"] ?? r.documentURL ?? "");
    let cale = "";
    try {
      cale = new URL(pagina).pathname;
    } catch {
      cale = "";
    }
    console.warn(
      "[csp]",
      JSON.stringify({
        directiva: r["violated-directive"] ?? r["effective-directive"] ?? r.effectiveDirective ?? null,
        blocat: String(r["blocked-uri"] ?? r.blockedURL ?? "").slice(0, 200),
        pagina: cale.slice(0, 200),
      })
    );
  }
  return new Response(null, { status: 204 });
}
