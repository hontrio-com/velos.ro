"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { cautaFirmaAnaf } from "@/lib/anaf";
import type { FirmaAnaf } from "@/lib/anaf-firma";
import { reemiteFacturiBlocate } from "@/lib/facturare";
import { PREFIX_DATE_FACTURARE } from "@/lib/validare-facturare";
import { inLimita, MESAJ_LIMITA } from "@/lib/limita-rata";

const DOAR_PROPRIETARUL = "Doar proprietarul contului poate schimba datele de facturare.";

/** Proprietarul contului curent (și în impersonare: sesiunea e a clientului). */
async function proprietarCurent(): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profil } = await createServiceClient().from("profiles").select("role").eq("id", user.id).maybeSingle();
  return profil && (profil.role ?? "owner") === "owner" ? user.id : null;
}

const cuiAcceptat = (cui: unknown): cui is string => typeof cui === "string" && cui.trim().length > 0 && cui.length <= 20;

/** Caută firma la ANAF, fără să salveze nimic — pentru confirmarea din formular. */
export async function cautaFirmaAction(
  cui: string
): Promise<{ success: true; firma: FirmaAnaf } | { success: false; error: string }> {
  const profileId = await proprietarCurent();
  if (!profileId) return { success: false, error: DOAR_PROPRIETARUL };
  if (!cuiAcceptat(cui)) return { success: false, error: "Scrie CUI-ul firmei (ex. 12345678 sau RO12345678)." };
  // ANAF limitează la o cerere pe secundă pentru tot serverul: cel mult 20 de căutări pe oră per cont.
  if (!(await inLimita(`anaf:${profileId}`, 3600, 20))) return { success: false, error: MESAJ_LIMITA };
  const r = await cautaFirmaAnaf(cui);
  return r.ok ? { success: true, firma: r.firma } : { success: false, error: r.mesaj };
}

/**
 * Salvează firma ca date de facturare ale contului. Datele se iau din nou de la
 * ANAF, pe server (nu din formular). Facturile oprite pentru date lipsă se emit
 * imediat după răspuns și pleacă pe email.
 */
export async function salveazaDateFacturareAction(
  cui: string
): Promise<{ success: true; firma: FirmaAnaf; facturiDeEmis: number } | { success: false; error: string }> {
  const profileId = await proprietarCurent();
  if (!profileId) return { success: false, error: DOAR_PROPRIETARUL };
  if (!cuiAcceptat(cui)) return { success: false, error: "Scrie CUI-ul firmei (ex. 12345678 sau RO12345678)." };

  const r = await cautaFirmaAnaf(cui);
  if (!r.ok) return { success: false, error: r.mesaj };

  const db = createServiceClient();
  const acum = new Date().toISOString();
  const { error } = await db.from("date_facturare").upsert(
    {
      profile_id: profileId,
      cui: r.firma.cui,
      denumire: r.firma.denumire,
      nr_reg_com: r.firma.nrRegCom,
      adresa: r.firma.adresa,
      localitate: r.firma.localitate,
      judet: r.firma.judet,
      cod_postal: r.firma.codPostal,
      platitor_tva: r.firma.platitorTva,
      verificat_la: acum,
      updated_at: acum,
    },
    { onConflict: "profile_id" }
  );
  if (error) {
    console.error("[date-facturare] Salvare eșuată:", profileId, error.message);
    return { success: false, error: "Datele firmei nu au putut fi salvate. Încearcă din nou." };
  }

  const { count } = await db
    .from("facturi")
    .select("id", { count: "exact", head: true })
    .eq("profile_id", profileId)
    .eq("stare", "eroare")
    .like("eroare", `${PREFIX_DATE_FACTURARE}%`);
  const facturiDeEmis = count ?? 0;
  if (facturiDeEmis > 0) {
    after(async () => {
      try {
        const emise = await reemiteFacturiBlocate(createServiceClient(), profileId);
        console.log("[date-facturare] Facturi emise după datele firmei:", profileId, emise, "din", facturiDeEmis);
      } catch (err) {
        console.error("[date-facturare] Reemiterea facturilor a eșuat:", profileId, err);
      }
    });
  }

  revalidatePath("/setari/abonament");
  return { success: true, firma: r.firma, facturiDeEmis };
}
