import "server-only";

import { createServiceClient } from "@/lib/supabase/service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Destinatarul unui SMS scris manual: DOAR un client al stației, care acceptă
 * SMS-uri, la telefonul salvat în fișa lui — nu numărul trimis din browser (care
 * putea fi orice număr, cu orice text, pe costul stației).
 */
export async function destinatarSmsManual(
  statieId: string,
  clientId: string
): Promise<{ telefon: string } | { eroare: string }> {
  if (!UUID.test(clientId ?? "")) return { eroare: "Client invalid." };

  const { data: client, error } = await createServiceClient()
    .from("clienti")
    .select("telefon, sms_optin")
    .eq("id", clientId)
    .eq("statie_id", statieId)
    .maybeSingle();

  if (error) return { eroare: "Clientul nu a putut fi verificat. Încearcă din nou." };
  if (!client) return { eroare: "Clientul nu aparține stației tale." };
  if (client.sms_optin === false) return { eroare: "Clientul nu acceptă SMS-uri (s-a dezabonat)." };
  if (!client.telefon?.trim()) return { eroare: "Clientul nu are un număr de telefon." };
  return { telefon: client.telefon.trim() };
}
