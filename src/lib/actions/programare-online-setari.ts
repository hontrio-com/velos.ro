"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { areAccesActiune, MESAJ_FARA_ACCES } from "@/lib/acces-actiune";
import { acumInRomania, adaugaZile, esteDataIso } from "@/lib/sloturi";

export interface ZiInchisa {
  id: string;
  data: string;
  motiv: string | null;
}

type Rezultat<T = undefined> = (T extends undefined ? { success: true } : { success: true; data: T }) | { error: string };

type Supabase = Awaited<ReturnType<typeof createClient>>;
type Context = { ok: false; error: string } | { ok: true; supabase: Supabase; statie: { id: string; slug: string } };

/** Clientul Supabase al proprietarului stației, sau eroarea de afișat. */
async function proprietarStatie(statieId: string): Promise<Context> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Neautentificat" };
  if (!(await areAccesActiune())) return { ok: false, error: MESAJ_FARA_ACCES };
  const { data: statie } = await supabase
    .from("statii")
    .select("id, slug")
    .eq("id", statieId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!statie) return { ok: false, error: "Stație negăsită sau acces interzis" };
  return { ok: true, supabase, statie };
}

/** Pornește / oprește programările online din pagina publică a stației. */
export async function setProgramareOnlineAction(statieId: string, activ: boolean): Promise<Rezultat> {
  const ctx = await proprietarStatie(statieId);
  if (!ctx.ok) return { error: ctx.error };
  const { error } = await ctx.supabase.from("statii").update({ booking_activ: activ }).eq("id", statieId);
  if (error) {
    console.error("[programare-online] comutare:", error.message);
    return { error: "Setarea nu a putut fi salvată. Încearcă din nou." };
  }
  revalidatePath(`/${ctx.statie.slug}`);
  revalidatePath(`/setari/statii/${statieId}`);
  return { success: true };
}

/** Zilele închise toată ziua, de azi încolo. */
export async function getZileInchiseAction(statieId: string): Promise<Rezultat<ZiInchisa[]>> {
  const ctx = await proprietarStatie(statieId);
  if (!ctx.ok) return { error: ctx.error };
  const { data, error } = await ctx.supabase
    .from("sloturi_blocate")
    .select("id, data, motiv, ora_start, ora_sfarsit")
    .eq("statie_id", statieId)
    .gte("data", acumInRomania().data)
    .order("data")
    .limit(400);
  if (error) return { error: "Zilele închise nu au putut fi încărcate." };
  return {
    success: true,
    data: (data ?? [])
      .filter((b) => b.ora_start.slice(0, 5) === "00:00" && b.ora_sfarsit.slice(0, 5) >= "23:59")
      .map((b) => ({ id: b.id, data: b.data, motiv: b.motiv })),
  };
}

/**
 * Adaugă zile închise (toată ziua). Zilele deja închise se sar. În programarea
 * online nu se mai pot alege; programările deja făcute rămân și trebuie mutate.
 */
export async function adaugaZileInchiseAction(
  statieId: string,
  zile: { data: string; motiv?: string | null }[]
): Promise<Rezultat<{ adaugate: number }>> {
  const ctx = await proprietarStatie(statieId);
  if (!ctx.ok) return { error: ctx.error };
  if (!Array.isArray(zile) || zile.length === 0) return { error: "Nicio zi aleasă." };
  if (zile.length > 60) return { error: "Cel mult 60 de zile odată." };

  const azi = acumInRomania().data;
  const limita = adaugaZile(azi, 2 * 366);
  const curate = new Map<string, string | null>();
  for (const z of zile) {
    if (typeof z?.data !== "string" || !esteDataIso(z.data) || z.data < azi || z.data > limita) {
      return { error: "Data aleasă nu e validă (doar de azi, cel mult 2 ani înainte)." };
    }
    const motiv = typeof z.motiv === "string" ? z.motiv.trim().slice(0, 100) : "";
    curate.set(z.data, motiv || null);
  }

  const { data: existente } = await ctx.supabase
    .from("sloturi_blocate")
    .select("data, ora_start, ora_sfarsit")
    .eq("statie_id", statieId)
    .in("data", [...curate.keys()]);
  for (const b of existente ?? []) {
    if (b.ora_start.slice(0, 5) === "00:00" && b.ora_sfarsit.slice(0, 5) >= "23:59") curate.delete(b.data);
  }
  if (curate.size === 0) return { success: true, data: { adaugate: 0 } };

  const { error } = await ctx.supabase.from("sloturi_blocate").insert(
    [...curate.entries()].map(([data, motiv]) => ({
      statie_id: statieId,
      data,
      ora_start: "00:00:00",
      ora_sfarsit: "23:59:59",
      motiv,
    }))
  );
  if (error) {
    console.error("[zile-inchise] adaugare:", error.message);
    return { error: "Zilele nu au putut fi salvate. Încearcă din nou." };
  }
  revalidatePath(`/${ctx.statie.slug}`);
  return { success: true, data: { adaugate: curate.size } };
}

export async function stergeZiInchisaAction(statieId: string, id: string): Promise<Rezultat> {
  const ctx = await proprietarStatie(statieId);
  if (!ctx.ok) return { error: ctx.error };
  const { error } = await ctx.supabase.from("sloturi_blocate").delete().eq("id", id).eq("statie_id", statieId);
  if (error) return { error: "Ziua nu a putut fi ștearsă. Încearcă din nou." };
  revalidatePath(`/${ctx.statie.slug}`);
  return { success: true };
}
