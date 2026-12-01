"use server";

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { areAccesActiune, MESAJ_FARA_ACCES } from "@/lib/acces-actiune";
import { mesajEroare } from "@/lib/mesaj-eroare";

/** Fișierul unui document stă sub „<statie>/<vehicul>/...”: altă cale nu se acceptă. */
function caleDocumentValida(cale: string, statieId: string, vehiculId: string): boolean {
  return cale.startsWith(`${statieId}/${vehiculId}/`) && !cale.split("/").some((seg) => seg === ".." || seg === "");
}
import { redirect } from "next/navigation";
import { z } from "zod";
import { getStatieForUser } from "@/lib/get-user-statie";

export interface DocumentRow {
  id: string;
  vehicul_id: string;
  statie_id: string;
  categorie: string;
  tip_document: string;
  titlu: string;
  descriere: string | null;
  data_document: string | null;
  data_expirare: string | null;
  fisier_url: string | null;
  fisier_path: string | null;
  fisier_nume: string | null;
  fisier_marime: number | null;
  fisier_tip: string | null;
  created_at: string;
}

export interface SaveDocumentInput {
  vehiculId: string;
  statieId: string;
  categorie: string;
  tip_document: string;
  titlu: string;
  descriere?: string;
  data_document?: string;
  data_expirare?: string;
  fisier_url?: string;
  fisier_path?: string;
  fisier_nume?: string;
  fisier_marime?: number;
  fisier_tip?: string;
}

export interface DocActionResult {
  success: boolean;
  error?: string;
  id?: string;
  signedUrl?: string;
}

export async function saveDocumentAction(input: SaveDocumentInput): Promise<DocActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!(await areAccesActiune("vehicule"))) return { success: false, error: MESAJ_FARA_ACCES };

  if (input.fisier_path && !caleDocumentValida(input.fisier_path, input.statieId, input.vehiculId)) {
    return { success: false, error: "Fișierul nu aparține acestui vehicul." };
  }

  const { data, error } = await supabase
    .from("documente_vehicule")
    .insert({
      vehicul_id: input.vehiculId,
      statie_id: input.statieId,
      categorie: input.categorie,
      tip_document: input.tip_document,
      titlu: input.titlu,
      descriere: input.descriere || null,
      data_document: input.data_document || null,
      data_expirare: input.data_expirare || null,
      fisier_url: input.fisier_url || null,
      fisier_path: input.fisier_path || null,
      fisier_nume: input.fisier_nume || null,
      fisier_marime: input.fisier_marime || null,
      fisier_tip: input.fisier_tip || null,
      creat_de: user.id,
    })
    .select("id")
    .single();

  if (error) return { success: false, error: mesajEroare(error, "documente") };
  return { success: true, id: data.id };
}

export async function updateDocumentAction(
  id: string,
  input: Partial<SaveDocumentInput>
): Promise<DocActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!(await areAccesActiune("vehicule"))) return { success: false, error: MESAJ_FARA_ACCES };

  const { error } = await supabase
    .from("documente_vehicule")
    .update({
      ...(input.titlu !== undefined && { titlu: input.titlu }),
      ...(input.descriere !== undefined && { descriere: input.descriere || null }),
      ...(input.data_document !== undefined && { data_document: input.data_document || null }),
      ...(input.data_expirare !== undefined && { data_expirare: input.data_expirare || null }),
      ...(input.categorie !== undefined && { categorie: input.categorie }),
      ...(input.tip_document !== undefined && { tip_document: input.tip_document }),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) return { success: false, error: mesajEroare(error, "documente") };
  return { success: true };
}

export async function deleteDocumentAction(id: string): Promise<DocActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!(await areAccesActiune("vehicule"))) return { success: false, error: MESAJ_FARA_ACCES };

  // Get document first to delete from storage
  const { data: doc } = await supabase
    .from("documente_vehicule")
    .select("fisier_path, statie_id")
    .eq("id", id)
    .single();

  const { error } = await supabase
    .from("documente_vehicule")
    .delete()
    .eq("id", id);

  if (error) return { success: false, error: mesajEroare(error, "documente") };

  // Delete from storage if path exists
  // Cu cheia de service (politicile storage nu permit ștergerea directă), doar un
  // fișier din folderul stației căreia îi aparținea rândul șters.
  if (doc?.fisier_path && doc.statie_id && doc.fisier_path.startsWith(`${doc.statie_id}/`)) {
    const serviceSupabase = createServiceClient();
    await serviceSupabase.storage
      .from("documente-vehicule")
      .remove([doc.fisier_path]);
  }

  return { success: true };
}

export async function getSignedUrlAction(path: string): Promise<DocActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!(await areAccesActiune("vehicule"))) return { success: false, error: MESAJ_FARA_ACCES };

  const { data, error } = await supabase.storage
    .from("documente-vehicule")
    .createSignedUrl(path, 3600); // 1 hour

  if (error || !data) return { success: false, error: error ? mesajEroare(error, "documente") : "Operația nu a reușit. Încearcă din nou." };
  return { success: true, signedUrl: data.signedUrl };
}

// Doar câmpurile din fișa vehiculului: înainte, orice coloană trimisă din browser
// (statie_id, client_id, ...) ajungea direct în update.
const text = (max: number) =>
  z.string().trim().max(max, `are maximum ${max} de caractere`).nullable().optional();
const intreg = (min: number, max: number) =>
  z
    .number({ error: "trebuie să fie un număr" })
    .int("trebuie să fie un număr întreg")
    .min(min, `minimum ${min}`)
    .max(max, `maximum ${max}`)
    .nullable()
    .optional();
const dataZi = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "dată invalidă")
  .nullable()
  .optional();

const ETICHETE_VEHICUL: Record<string, string> = {
  nr_inmatriculare: "Nr. înmatriculare",
  marca: "Marca",
  model: "Model",
  an_fabricatie: "An fabricație",
  serie_sasiu: "Serie șasiu",
  vin: "VIN",
  culoare: "Culoare",
  tip_vehicul: "Tip vehicul",
  combustibil: "Combustibil",
  capacitate_cilindrica: "Capacitate cilindrică",
  masa_maxima: "Masa maximă",
  kilometraj: "Kilometraj",
  expirare_itp: "Expirare ITP",
  expirare_rca: "Expirare RCA",
  expirare_rovinieta: "Expirare rovinietă",
  expirare_revizie: "Expirare revizie",
  expirare_tahograf: "Expirare tahograf",
  expirare_iscir: "Expirare ISCIR",
  tip_proprietar: "Tip proprietar",
  denumire_firma: "Denumire firmă",
  cui_firma: "CUI",
  observatii: "Observații",
  note_interne: "Note interne",
};

const profilVehiculSchema = z
  .object({
    nr_inmatriculare: z.string().trim().min(2, "e obligatoriu").max(20, "are maximum 20 de caractere"),
    marca: text(60),
    model: text(60),
    an_fabricatie: intreg(1900, new Date().getFullYear() + 1),
    serie_sasiu: text(40),
    vin: text(40),
    culoare: text(40),
    tip_vehicul: text(40),
    combustibil: text(40),
    capacitate_cilindrica: intreg(0, 100_000),
    masa_maxima: intreg(0, 1_000_000),
    kilometraj: intreg(0, 10_000_000),
    expirare_itp: dataZi,
    expirare_rca: dataZi,
    expirare_rovinieta: dataZi,
    expirare_revizie: dataZi,
    expirare_tahograf: dataZi,
    expirare_iscir: dataZi,
    tip_proprietar: z.enum(["persoana_fizica", "persoana_juridica"], { error: "valoare invalidă" }).nullable().optional(),
    denumire_firma: text(200),
    cui_firma: text(20),
    observatii: text(5000),
    note_interne: text(5000),
  })
  .strict();

export async function updateVehiculProfileAction(
  vehiculId: string,
  data: Record<string, string | number | null>
): Promise<DocActionResult> {
  const parsed = profilVehiculSchema.safeParse(data);
  if (!parsed.success) {
    const problema = parsed.error.issues[0];
    const camp = problema ? ETICHETE_VEHICUL[String(problema.path[0])] : undefined;
    return { success: false, error: camp ? `${camp}: ${problema!.message}` : "Date invalide" };
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!(await areAccesActiune("vehicule"))) return { success: false, error: MESAJ_FARA_ACCES };

  const statie = await getStatieForUser();
  if (!statie) return { success: false, error: "Stație negăsită" };

  const { data: actualizat, error } = await supabase
    .from("vehicule")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("id", vehiculId)
    .eq("statie_id", statie.id)
    .select("id");

  if (error?.code === "23505") {
    return { success: false, error: "Există deja un vehicul cu acest număr de înmatriculare la stație." };
  }
  if (error) return { success: false, error: mesajEroare(error, "documente") };
  if (!actualizat?.length) {
    return {
      success: false,
      error: "Vehiculul nu mai e la stația activă (poate ai schimbat stația în alt tab). Reîncarcă pagina.",
    };
  }
  return { success: true };
}
