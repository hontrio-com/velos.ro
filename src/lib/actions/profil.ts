"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { mesajEroare } from "@/lib/mesaj-eroare";

export async function updateProfilAction(data: {
  full_name: string;
  phone: string;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: data.full_name || null,
      phone: data.phone || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", user.id);

  if (error) return { error: mesajEroare(error, "profil") };

  revalidatePath("/setari/profil");
  return { success: true };
}
