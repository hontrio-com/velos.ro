import "server-only";

import { cookies } from "next/headers";
import { createServiceClient } from "@/lib/supabase/service";
import { COOKIE_ASCUNDE_BANNER_FACTURARE, PREFIX_DATE_FACTURARE } from "@/lib/validare-facturare";

/**
 * Atenționarea „Adaugă CUI-ul firmei" din dashboard: proprietarii care nu și-au
 * trecut firma. Cu facturi oprite pentru date lipsă nu se poate ascunde.
 * Tolerantă: fără migrația 017 (sau la orice eroare de citire) nu apare.
 */
export async function stareBannerFacturare(
  profileId: string
): Promise<{ arata: boolean; facturiBlocate: number }> {
  const db = createServiceClient();
  const { data, error } = await db
    .from("date_facturare")
    .select("profile_id")
    .eq("profile_id", profileId)
    .maybeSingle();
  if (error || data) return { arata: false, facturiBlocate: 0 };

  const { count, error: eroareFacturi } = await db
    .from("facturi")
    .select("id", { count: "exact", head: true })
    .eq("profile_id", profileId)
    .eq("stare", "eroare")
    .like("eroare", `${PREFIX_DATE_FACTURARE}%`);
  const facturiBlocate = eroareFacturi ? 0 : count ?? 0;

  if (facturiBlocate === 0 && (await cookies()).get(COOKIE_ASCUNDE_BANNER_FACTURARE)?.value === "1") {
    return { arata: false, facturiBlocate: 0 };
  }
  return { arata: true, facturiBlocate };
}
