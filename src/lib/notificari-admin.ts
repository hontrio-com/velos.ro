import "server-only";

import type { createServiceClient } from "@/lib/supabase/service";

type Db = ReturnType<typeof createServiceClient>;

/**
 * Notificare în platformă pentru administratori (clopoțelul din antet), cel mult
 * una la 20 de ore pentru același titlu. Nu aruncă.
 */
export async function anuntaAdministratorii(db: Db, titlu: string, mesaj: string): Promise<void> {
  try {
    const { data: admini } = await db.from("profiles").select("id").eq("is_admin", true);
    const deLa = new Date(Date.now() - 20 * 3600 * 1000).toISOString();
    for (const a of admini ?? []) {
      const { count } = await db
        .from("notificari")
        .select("id", { count: "exact", head: true })
        .eq("profile_id", a.id)
        .eq("titlu", titlu)
        .gte("created_at", deLa);
      if ((count ?? 0) > 0) continue;
      await db.from("notificari").insert({ profile_id: a.id, titlu, mesaj, tip: "warning" });
    }
  } catch (err) {
    console.error("[notificari-admin] Notificarea administratorilor a eșuat:", err);
  }
}
