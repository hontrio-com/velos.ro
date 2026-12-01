"use server";
import { sendStatieNouaEmail } from "@/lib/email";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { setStatieActivaId } from "@/lib/statie-activa";
import { redirect } from "next/navigation";
import { statieBaseSchema, locatieSchema, programSchema } from "@/lib/validations/statie";
import type { Json } from "@/types/database.types";
import { areAccesActiune, MESAJ_FARA_ACCES } from "@/lib/acces-actiune";
import { createServiceClient } from "@/lib/supabase/service";
import { eroareLimitaStatii } from "@/lib/limita-statii";
import { esteSlugRezervat, MESAJ_SLUG_OCUPAT, slugStatieSchema } from "@/lib/slug-statie";
import { mesajEroare } from "@/lib/mesaj-eroare";

// ── createStatieAction ───────────────────────────────────────────
export async function createStatieAction(data: {
  nume: string;
  slug: string;
  telefon: string;
  email?: string;
  website?: string;
  cui?: string;
  nr_autorizatie_rar?: string;
  judet: string;
  localitate: string;
  adresa: string;
  cod_postal?: string;
  lat?: number;
  lng?: number;
  program_lucru: Record<string, { start: string; end: string } | null>;
  durata_slot_minute: number;
  nr_linii: number;
  logo_url?: string;
}): Promise<{ id: string; slug: string } | { error: string }> {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Neautentificat" };
  if (!(await areAccesActiune())) return { error: MESAJ_FARA_ACCES };

  // Limita de stații active a planului (o aplică și baza de date, migrația 027).
  const eroareLimita = await eroareLimitaStatii(supabase, user.id);
  if (eroareLimita) return { error: eroareLimita };

  const slugVerificat = slugStatieSchema.safeParse(data.slug);
  if (!slugVerificat.success) return { error: slugVerificat.error.issues[0]?.message ?? "Adresă invalidă" };
  // Unicitatea o garantează indexul statii_slug_key (23505 mai jos). Verificarea de
  // dinainte, cu clientul utilizatorului, nu vedea stațiile altor conturi (RLS).

  const { data: statie, error } = await supabase
    .from("statii")
    .insert({
      owner_id: user.id,
      nume: data.nume,
      slug: slugVerificat.data,
      telefon: data.telefon,
      email: data.email || null,
      website: data.website || null,
      cui: data.cui || null,
      nr_autorizatie_rar: data.nr_autorizatie_rar || null,
      judet: data.judet,
      localitate: data.localitate,
      adresa: data.adresa,
      oras: data.localitate,
      cod_postal: data.cod_postal || null,
      lat: data.lat ?? null,
      lng: data.lng ?? null,
      program_lucru: data.program_lucru as Json,
      durata_slot_minute: data.durata_slot_minute,
      nr_linii: data.nr_linii,
      logo_url: data.logo_url || null,
    })
    .select("id, slug")
    .single();

  if (error?.code === "23505") return { error: MESAJ_SLUG_OCUPAT };
  if (error) return { error: mesajEroare(error, "statii") };

  await supabase.from("setari_statie").insert({ statie_id: statie.id });

  // Send new station email to owner
  if (user.email) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .single();
    await sendStatieNouaEmail(user.email, {
      numeProprietar: profile?.full_name ?? user.email,
      numeStatie: data.nume,
      slugStatie: statie.slug,
    }).catch(console.error);
  }

  revalidatePath("/setari/statii");
  revalidatePath("/[slug]", "page");
  return { id: statie.id, slug: statie.slug };
}

// ── updateStatieAction ───────────────────────────────────────────
export async function updateStatieAction(
  id: string,
  // „activa” NU se schimbă de aici: doar prin toggleStatieActivaAction (care respectă
  // blocarea pusă de admin).
  section: "base" | "locatie" | "program" | "booking",
  data: Record<string, unknown>
): Promise<{ success: true } | { error: string }> {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Neautentificat" };
  if (!(await areAccesActiune())) return { error: MESAJ_FARA_ACCES };

  const { data: statie } = await supabase
    .from("statii")
    .select("id")
    .eq("id", id)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!statie) return { error: "Stație negăsită sau acces interzis" };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let updateData: Record<string, any> = {};

  if (section === "base") {
    const parsed = statieBaseSchema.safeParse(data);
    if (!parsed.success) return { error: parsed.error.issues[0].message };
    updateData = {
      ...parsed.data,
      email: parsed.data.email || null,
      website: parsed.data.website || null,
      cui: parsed.data.cui || null,
    };
  } else if (section === "locatie") {
    const parsed = locatieSchema.safeParse(data);
    if (!parsed.success) return { error: parsed.error.issues[0].message };
    updateData = {
      ...parsed.data,
      oras: parsed.data.localitate,
      cod_postal: parsed.data.cod_postal || null,
    };
  } else if (section === "program") {
    const parsed = programSchema.safeParse(data);
    if (!parsed.success) return { error: parsed.error.issues[0].message };
    updateData = {
      program_lucru: parsed.data.program_lucru as Json,
      durata_slot_minute: parsed.data.durata_slot_minute,
      nr_linii: parsed.data.nr_linii,
    };
  } else if (section === "booking") {
    // Înainte: slug-ul se salva fără nicio validare (spații, majuscule, rute rezervate).
    const slugVerificat = slugStatieSchema.safeParse(data.slug);
    if (!slugVerificat.success) return { error: slugVerificat.error.issues[0]?.message ?? "Adresă invalidă" };
    updateData = {
      booking_activ: Boolean(data.booking_activ),
      slug: slugVerificat.data,
      mesaj_intampinare: (data.mesaj_intampinare as string) || null,
      instructiuni_client: (data.instructiuni_client as string) || null,
      afiseaza_tarife: Boolean(data.afiseaza_tarife),
      afiseaza_program: Boolean(data.afiseaza_program),
    };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase.from("statii").update(updateData as any).eq("id", id) as any);

  if (error?.code === "23505") return { error: MESAJ_SLUG_OCUPAT };
  if (error) return { error: mesajEroare(error, "statii") };

  revalidatePath("/setari/statii");
  revalidatePath("/[slug]", "page");
  revalidatePath(`/setari/statii/${id}`);
  return { success: true };
}

// ── updateLogoAction ─────────────────────────────────────────────
export async function updateLogoAction(
  statieId: string,
  formData: FormData
): Promise<{ logo_url: string } | { error: string }> {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Neautentificat" };
  if (!(await areAccesActiune())) return { error: MESAJ_FARA_ACCES };

  const file = formData.get("file") as File;
  if (!file) return { error: "Niciun fișier selectat" };

  const ext = file.name.split(".").pop()?.toLowerCase() || "png";
  const path = `${user.id}/${statieId}/logo.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from("logo-statii")
    .upload(path, file, { upsert: true });

  if (uploadError) return { error: uploadError.message };

  const { data: { publicUrl } } = supabase.storage
    .from("logo-statii")
    .getPublicUrl(path);

  await supabase
    .from("statii")
    .update({ logo_url: publicUrl })
    .eq("id", statieId)
    .eq("owner_id", user.id);

  revalidatePath(`/setari/statii/${statieId}`);
  revalidatePath("/[slug]", "page");
  return { logo_url: publicUrl };
}

// ── deleteLogoAction ─────────────────────────────────────────────
export async function deleteLogoAction(
  statieId: string
): Promise<{ success: true } | { error: string }> {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Neautentificat" };
  if (!(await areAccesActiune())) return { error: MESAJ_FARA_ACCES };

  const { data: statie } = await supabase
    .from("statii")
    .select("logo_url")
    .eq("id", statieId)
    .eq("owner_id", user.id)
    .single();

  if (statie?.logo_url) {
    const parts = statie.logo_url.split("/logo-statii/");
    if (parts[1]) {
      await supabase.storage.from("logo-statii").remove([parts[1]]);
    }
  }

  await supabase
    .from("statii")
    .update({ logo_url: null })
    .eq("id", statieId);

  revalidatePath(`/setari/statii/${statieId}`);
  revalidatePath("/[slug]", "page");
  return { success: true };
}

// ── checkSlugUnicAction ──────────────────────────────────────────
export async function checkSlugUnicAction(
  slug: string,
  excludeId?: string
): Promise<{ available: boolean; rezervat?: boolean }> {
  // Cu clientul de service: RLS ascunde stațiile altor conturi, iar verificarea ar
  // spune „disponibil” pentru un slug ocupat. Din funcție iese doar da / nu.
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,80}$/.test(slug)) return { available: false };
  if (esteSlugRezervat(slug)) return { available: false, rezervat: true };
  const supabase = createServiceClient();

  let query = supabase
    .from("statii")
    .select("id")
    .eq("slug", slug);

  if (excludeId) {
    query = query.neq("id", excludeId);
  }

  const { data } = await query.maybeSingle();
  return { available: !data };
}

// ── deleteStatieAction ───────────────────────────────────────────
export async function deleteStatieAction(
  id: string,
  confirmNume: string
): Promise<{ error: string } | never> {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Neautentificat" };
  if (!(await areAccesActiune())) return { error: MESAJ_FARA_ACCES };

  const { data: statie } = await supabase
    .from("statii")
    .select("nume")
    .eq("id", id)
    .eq("owner_id", user.id)
    .single();

  if (!statie) return { error: "Stație negăsită" };
  if (confirmNume !== statie.nume) return { error: "Numele nu coincide" };

  const { error } = await supabase
    .from("statii")
    .delete()
    .eq("id", id)
    .eq("owner_id", user.id);

  if (error) return { error: mesajEroare(error, "statii") };

  revalidatePath("/setari/statii");
  revalidatePath("/[slug]", "page");
  redirect("/setari/statii");
}

// ── updateTarifeAction ───────────────────────────────────────────
export async function updateTarifeAction(
  statieId: string,
  tarife: Record<string, { pret: number; durata_extra: number }>
): Promise<{ success: true } | { error: string }> {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Neautentificat" };
  if (!(await areAccesActiune())) return { error: MESAJ_FARA_ACCES };

  const { error } = await supabase
    .from("setari_statie")
    .upsert(
      { statie_id: statieId, tarife: tarife as Json },
      { onConflict: "statie_id" }
    );

  if (error) return { error: mesajEroare(error, "statii") };

  revalidatePath(`/setari/statii/${statieId}`);
  revalidatePath("/[slug]", "page");
  return { success: true };
}

// ── updateSetariSmsAction ────────────────────────────────────────
export async function updateSetariSmsAction(
  statieId: string,
  data: Record<string, unknown>
): Promise<{ success: true } | { error: string }> {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Neautentificat" };
  if (!(await areAccesActiune())) return { error: MESAJ_FARA_ACCES };

  const { error } = await supabase
    .from("setari_statie")
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .upsert({ statie_id: statieId, ...data } as any, { onConflict: "statie_id" });

  if (error) return { error: mesajEroare(error, "statii") };

  revalidatePath(`/setari/statii/${statieId}`);
  revalidatePath("/[slug]", "page");
  return { success: true };
}

// ── toggleStatieActivaAction ─────────────────────────────────────
export async function toggleStatieActivaAction(
  id: string,
  activa: boolean
): Promise<{ success: true } | { error: string }> {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Neautentificat" };
  if (!(await areAccesActiune())) return { error: MESAJ_FARA_ACCES };

  if (activa) {
    // Fail closed: fără citirea stării de blocare, stația nu se reactivează.
    const { data: statie, error: eroareCitire } = await supabase
      .from("statii")
      .select("blocata_de_admin")
      .eq("id", id)
      .eq("owner_id", user.id)
      .maybeSingle();
    if (eroareCitire || !statie) {
      return { error: "Starea stației nu a putut fi schimbată. Încearcă din nou." };
    }
    if (statie.blocata_de_admin) {
      return { error: "Stația a fost dezactivată de administratorul platformei. Scrie-ne ca s-o reactivăm." };
    }
    const eroareLimita = await eroareLimitaStatii(supabase, user.id, id);
    if (eroareLimita) return { error: eroareLimita };
  }

  const { error } = await supabase
    .from("statii")
    .update({ activa })
    .eq("id", id)
    .eq("owner_id", user.id);

  if (error) {
    console.error("[statii] activare:", error.message);
    return { error: "Starea stației nu a putut fi schimbată. Încearcă din nou." };
  }

  revalidatePath("/setari/statii");
  revalidatePath("/[slug]", "page");
  return { success: true };
}

// ── updateRecenziiAction ─────────────────────────────────────────
export async function updateRecenziiAction(
  statieId: string,
  data: { recenzii_activ: boolean; google_review_url: string }
): Promise<{ success: true } | { error: string }> {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Neautentificat" };
  if (!(await areAccesActiune())) return { error: MESAJ_FARA_ACCES };

  const { data: statie } = await supabase
    .from("statii")
    .select("id")
    .eq("id", statieId)
    .eq("owner_id", user.id)
    .single();

  if (!statie) return { error: "Stație negăsită" };

  const { error } = await supabase
    .from("setari_statie")
    .upsert(
      { statie_id: statieId, ...data },
      { onConflict: "statie_id" }
    );

  if (error) return { error: mesajEroare(error, "statii") };
  revalidatePath(`/setari/statii/${statieId}`);
  revalidatePath("/[slug]", "page");
  return { success: true };
}

// ── selecteazaStatieAction ───────────────────────────────────────────────
/**
 * Schimba statia activa pentru proprietarul cu mai multe statii.
 * Selectia se pastreaza intr-un cookie citit pe server la fiecare cerere,
 * pentru ca paginile randate pe server sa arate datele statiei alese.
 */
export async function selecteazaStatieAction(
  statieId: string
): Promise<{ success: true } | { error: string }> {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Neautentificat" };
  if (!(await areAccesActiune())) return { error: MESAJ_FARA_ACCES };

  const { data: statie } = await supabase
    .from("statii")
    .select("id")
    .eq("id", statieId)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!statie) return { error: "Stație inexistentă sau fără acces" };

  await setStatieActivaId(statieId);
  revalidatePath("/", "layout");
  return { success: true };
}
