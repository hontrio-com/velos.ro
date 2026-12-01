"use server";

import { createClient } from "@/lib/supabase/server";
import { getStatieForUser } from "@/lib/get-user-statie";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { sendSms } from "@/lib/sms";
import { destinatarSmsManual } from "@/lib/sms-destinatar";
import { cereAccesActiune } from "@/lib/acces-actiune";

async function getContext() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await cereAccesActiune("clienti");

  const statie = await getStatieForUser();
  // Always bill SMS against the station owner, not the employee
  const profileId = statie?.owner_profile_id ?? user.id;
  return { supabase, user, statieId: statie?.id ?? null, profileId };
}

const sendSchema = z.object({
  client_id: z.string().uuid(),
  /** Ignorat: SMS-ul pleacă doar la telefonul salvat al clientului. */
  telefon: z.string().optional(),
  mesaj: z.string().min(1, "Mesajul nu poate fi gol").max(500),
});

export async function sendMesajAction(formData: unknown) {
  const parsed = sendSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Date invalide" };
  }

  const { statieId, profileId } = await getContext();
  if (!statieId) return { error: "Stație negăsită" };

  const { client_id, mesaj } = parsed.data;

  const destinatar = await destinatarSmsManual(statieId, client_id);
  if ("eroare" in destinatar) return { error: destinatar.eroare };

  const result = await sendSms({
    telefon: destinatar.telefon,
    mesaj,
    profileId,
    statieId,
    clientId: client_id,
  });

  if (!result.success) {
    // quotaDepasita + trialFaraSms: UI-ul oferă „Cumpără SMS-uri" (conturi fără SMS incluse).
    return {
      error: result.error ?? "Eroare la trimiterea SMS-ului",
      quotaDepasita: result.quotaDepasita,
      trialFaraSms: result.trialFaraSms,
    };
  }

  revalidatePath(`/clienti/${client_id}`);
  return { success: true };
}
