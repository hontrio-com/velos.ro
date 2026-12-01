import "server-only";

import { createServiceClient } from "@/lib/supabase/service";
import type { ImpersonareMeta } from "@/lib/impersonation-shared";

/**
 * Jurnalul acțiunilor făcute de un admin în contul unui client (impersonare).
 * Cookie-ul de impersonare îl poate fabrica oricine pentru propriul browser, deci
 * adminul NU se ia din cookie: se caută pornirea impersonării scrisă de server
 * (impersonate_start), pentru exact această sesiune. Fără ea nu se scrie nimic.
 */
export async function jurnalizeazaActiuneImpersonare(
  meta: ImpersonareMeta,
  utilizatorId: string,
  pagina: string,
  actiuneServer: string
): Promise<void> {
  if (!meta.session_id || utilizatorId !== meta.target_id) return;
  try {
    const db = createServiceClient();
    const { data: pornire } = await db
      .from("admin_audit_log")
      .select("admin_id, admin_email, target_label")
      .eq("actiune", "impersonate_start")
      .eq("target_id", utilizatorId)
      .contains("detalii", { session_id: meta.session_id })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!pornire) return;

    await db.from("admin_audit_log").insert({
      admin_id: pornire.admin_id,
      admin_email: pornire.admin_email,
      actiune: "impersonate_action",
      target_type: "user",
      target_id: utilizatorId,
      target_label: pornire.target_label,
      detalii: { pagina: pagina.slice(0, 200), actiune_server: actiuneServer.slice(0, 100) },
    });
  } catch (err) {
    console.error("[impersonare] jurnalul acțiunii a eșuat:", err);
  }
}
