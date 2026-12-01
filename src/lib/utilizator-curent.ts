import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/**
 * Utilizatorul autentificat, verificat la Supabase Auth o singură dată pe cerere:
 * layout-ul, getStatieForUser și paginile îl folosesc împreună (înainte, fiecare
 * făcea propriul drum la Auth, unul după altul).
 */
export const utilizatorCurent = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});
