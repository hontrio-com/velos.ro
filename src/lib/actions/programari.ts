"use server";

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { format, parseISO } from "date-fns";
import { ro } from "date-fns/locale";
import {
  sendConfirmareProgramareEmail,
  sendProgramareAnulataEmail,
  sendRezultatItpEmail,
  sendAngajatActivitateEmail,
} from "@/lib/email";
import { getOwnerContext } from "@/lib/angajat-context";
import { areAccesActiune, MESAJ_FARA_ACCES } from "@/lib/acces-actiune";
import { citesteCheiPozeActive, purjeazaChei } from "@/lib/poze-itp/server";
import { mesajEroare } from "@/lib/mesaj-eroare";

// ── Helper: log activitate angajat + email proprietar ────────────────────────

async function logAngajatActivitate(params: {
  angajatId: string;
  angajatNume: string;
  angajatFunctie: string | null;
  statieId: string;
  ownerId: string;
  actiune: string;
  actiuneLabel: string;
  detalii: { label: string; value: string }[];
  numeStatie: string;
  ownerEmail: string;
}) {
  const serviceClient = createServiceClient();

  // Rulează în after(): jurnalul și emailul către proprietar, ambele așteptate. Înainte,
  // inserarea era „void builder” — un builder PostgREST neașteptat nu trimite nicio
  // cerere, deci jurnalul nu se scria niciodată (0 rânduri în producție).
  const [jurnal, email] = await Promise.allSettled([
    serviceClient
      .from("angajat_activitati")
      .insert({
        angajat_id: params.angajatId,
        statie_id: params.statieId,
        owner_profile_id: params.ownerId,
        actiune: params.actiune,
        detalii: Object.fromEntries(params.detalii.map((d) => [d.label, d.value])),
      })
      .then(({ error }) => {
        if (error) throw new Error(error.message);
      }),
    sendAngajatActivitateEmail(params.ownerEmail, {
      numeAngajat: params.angajatNume,
      functieAngajat: params.angajatFunctie ?? undefined,
      actiune: params.actiuneLabel,
      detalii: params.detalii,
      numeStatie: params.numeStatie,
    }),
  ]);
  if (jurnal.status === "rejected") console.error("[angajat_activitati]", jurnal.reason);
  if (email.status === "rejected") console.error("[email activitate angajat]", email.reason);
}

// ── deleteProgramareAction ─────────────────────────────────────────────────────

export async function deleteProgramareAction(
  id: string
): Promise<{ success: true } | { error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Neautentificat" };

  const ctx = await getOwnerContext(supabase, user.id);
  if (!ctx) return { error: "Neautentificat" };

  // Fetch programare + statie for ownership check and email
  const { data: p } = await supabase
    .from("programari")
    .select(`
      statie_id, data_programare, ora_start, tip_serviciu, status,
      rezultat:rezultate_itp(id),
      client:clienti(email, nume, prenume),
      vehicul:vehicule(nr_inmatriculare, marca, model),
      statie:statii(id, nume, owner_id)
    `)
    .eq("id", id)
    .single();

  if (!p) return { error: "Programarea nu a fost găsită" };

  // Inspecția făcută (finalizată sau cu rezultat ITP) e istoric: nu se șterge (ar lua
  // cu ea rezultatul, pozele și venitul). RLS-ul o refuză și el (migrația 031).
  const areRezultat = Array.isArray(p.rezultat) ? p.rezultat.length > 0 : !!p.rezultat;
  if (p.status === "finalizat" || areRezultat) {
    return {
      error: "Programarea are inspecția înregistrată și nu poate fi ștearsă. Poți edita rezultatul sau o poți redeschide.",
    };
  }

  const statie = Array.isArray(p.statie) ? p.statie[0] : p.statie as { id: string; nume: string; owner_id: string } | null;
  if (!statie || statie.owner_id !== ctx.ownerId) return { error: "Acces interzis" };

  // Pozele ITP: cheile R2 se citesc ÎNAINTE (cascada șterge rândurile). Trigger-ul
  // din migrația 013 le pune oricum în coada r2_chei_de_sters; aici doar grăbim
  // ștergerea din R2, DUPĂ ce programarea chiar a fost ștearsă. Dacă RLS a șters
  // 0 rânduri, purjeazaChei vede pozele încă active și nu șterge nimic.
  const cheiPoze = await citesteCheiPozeActive(id);

  const { data: sterse, error } = await supabase.from("programari").delete().eq("id", id).select("id");
  if (error) return { error: mesajEroare(error, "programari") };
  if (!sterse?.length) return { error: "Programarea nu a putut fi ștearsă (are istoric sau nu ai permisiunea)." };

  if (cheiPoze.length) after(() => purjeazaChei(cheiPoze));

  revalidatePath("/programari");
  revalidatePath("/dashboard");

  // If angajat: log activity + notify owner
  if (ctx.role === "angajat" && ctx.angajatId) {
    const client = Array.isArray(p.client) ? p.client[0] : p.client as { email: string | null; nume: string; prenume: string | null } | null;
    const vehicul = Array.isArray(p.vehicul) ? p.vehicul[0] : p.vehicul as { nr_inmatriculare: string; marca: string | null; model: string | null } | null;

    const serviceClient = createServiceClient();
    const { data: ownerProfile } = await serviceClient
      .from("profiles")
      .select("email")
      .eq("id", ctx.ownerId)
      .single();

    if (ownerProfile?.email) {
      const numeClient = `${client?.nume ?? ""} ${client?.prenume ?? ""}`.trim();
      const marcaModel = [vehicul?.marca, vehicul?.model].filter(Boolean).join(" ") || vehicul?.nr_inmatriculare || "";
      const dataFormatata = format(parseISO(p.data_programare + "T12:00:00"), "d MMMM yyyy", { locale: ro });

      const activitate = {
        angajatId: ctx.angajatId,
        angajatNume: ctx.angajatNume!,
        angajatFunctie: ctx.angajatFunctie,
        statieId: statie.id,
        ownerId: ctx.ownerId,
        actiune: "sters_programare",
        actiuneLabel: "A șters o programare",
        detalii: [
          { label: "Client", value: numeClient || "—" },
          { label: "Vehicul", value: vehicul?.nr_inmatriculare ?? "—" },
          { label: "Model", value: marcaModel || "—" },
          { label: "Data", value: `${dataFormatata}, ora ${p.ora_start.slice(0, 5)}` },
          { label: "Serviciu", value: p.tip_serviciu ?? "ITP" },
        ],
        numeStatie: statie.nume,
        ownerEmail: ownerProfile.email,
      };
      after(() => logAngajatActivitate(activitate));
    }
  }

  return { success: true };
}

// ── createProgramareStaffAction ──────────────────────────────────────────────

export async function createProgramareStaffAction(input: {
  statieId: string;
  clientId: string;
  vehiculId: string;
  date: string;
  slot: string;
  tipServiciu: string;
  pret: number | null;
  observatii: string | null;
  angajatId: string | null;
  /** Salvează și cu avertismente (ora în afara programului, linii ocupate etc.), confirmat de personal. */
  forteaza?: boolean;
}): Promise<{ success: true; programareId: string } | { error: string } | { avertismente: string[] }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.slot)) {
    return { error: "Data sau ora nu sunt valide." };
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Neautentificat" };

  const ctx = await getOwnerContext(supabase, user.id);
  if (!ctx) return { error: "Neautentificat" };

  const [{ data: statie }, { data: ownerProfile }] = await Promise.all([
    supabase
      .from("statii")
      .select("id, nume, adresa, telefon, durata_slot_minute")
      .eq("id", input.statieId)
      .eq("owner_id", ctx.ownerId)
      .single(),
    supabase
      .from("profiles")
      .select("email")
      .eq("id", ctx.ownerId)
      .single(),
  ]);

  if (!statie) return { error: "Stație negăsită sau acces interzis" };

  const ownerEmail = ownerProfile?.email ?? user.email;

  const durata = statie.durata_slot_minute ?? 30;
  const [h, m] = input.slot.split(":").map(Number);
  const endMin = h * 60 + m + durata;
  const oraEnd = `${String(Math.floor(endMin / 60)).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}`;

  // Verificat și scris sub lacătul zilei (comun cu programarea online): program, zile
  // închise, linii ocupate, același vehicul în aceeași zi (migrația 029).
  const { data: rezultat, error } = await supabase.rpc("programeaza_crm", {
    p_statie_id: input.statieId,
    p_client_id: input.clientId,
    p_vehicul_id: input.vehiculId,
    p_data: input.date,
    p_ora: input.slot + ":00",
    p_ora_sfarsit: oraEnd + ":00",
    p_tip_serviciu: input.tipServiciu,
    p_pret: input.pret,
    p_observatii: input.observatii,
    p_angajat_id: input.angajatId,
    p_forteaza: input.forteaza === true,
  });
  if (error) {
    console.error("[programari] creare:", error.message);
    return { error: "Programarea nu a putut fi salvată. Încearcă din nou." };
  }
  const r = (rezultat ?? {}) as { programare_id?: string; avertismente?: string[]; eroare?: string };
  if (r.avertismente?.length) return { avertismente: r.avertismente };
  if (!r.programare_id) return { error: "Programarea nu a putut fi salvată. Verifică data și ora." };
  const programare = { id: r.programare_id };

  revalidatePath("/programari");
  revalidatePath("/dashboard");

  // Fetch client + vehicul for emails
  const [{ data: client }, { data: vehicul }] = await Promise.all([
    supabase.from("clienti").select("email, nume, prenume").eq("id", input.clientId).single(),
    supabase.from("vehicule").select("nr_inmatriculare, marca, model").eq("id", input.vehiculId).single(),
  ]);

  const numeClient = `${client?.nume ?? ""}${client?.prenume ? " " + client.prenume : ""}`.trim() || "Client";
  const marcaModel = [vehicul?.marca, vehicul?.model].filter(Boolean).join(" ") || vehicul?.nr_inmatriculare || "";
  const dataFormatata = format(parseISO(input.date), "d MMMM yyyy", { locale: ro });

  const emailParams = {
    numeClient,
    nrInmatriculare: vehicul?.nr_inmatriculare ?? "",
    marcaModel,
    dataFormatata,
    ora: input.slot,
    tipServiciu: input.tipServiciu,
    numeStatie: statie.nume,
    adresaStatie: statie.adresa ?? undefined,
    telefonStatie: statie.telefon ?? undefined,
    pret: input.pret ? String(input.pret) : undefined,
    observatii: input.observatii ?? undefined,
  };

  // Always send confirmation to owner + client
  const recipients = [ownerEmail, client?.email].filter((e): e is string => !!e && e.length > 0);
  const uniqueRecipients = [...new Set(recipients)];

  after(async () => {
    await Promise.all(uniqueRecipients.map((email) => sendConfirmareProgramareEmail(email, emailParams).catch(console.error)));
  });

  // If angajat: also log the activity
  if (ctx.role === "angajat" && ctx.angajatId && ownerEmail) {
    const angajatId = ctx.angajatId;
    after(() => logAngajatActivitate({
      angajatId,
      angajatNume: ctx.angajatNume!,
      angajatFunctie: ctx.angajatFunctie,
      statieId: input.statieId,
      ownerId: ctx.ownerId,
      actiune: "creat_programare",
      actiuneLabel: "A creat o programare nouă",
      detalii: [
        { label: "Client", value: numeClient },
        { label: "Vehicul", value: vehicul?.nr_inmatriculare ?? "—" },
        { label: "Model", value: marcaModel || "—" },
        { label: "Data", value: `${dataFormatata}, ora ${input.slot}` },
        { label: "Serviciu", value: input.tipServiciu },
        ...(input.pret ? [{ label: "Preț", value: `${input.pret} RON` }] : []),
      ],
      numeStatie: statie.nume,
      ownerEmail,
    }).catch(console.error));
  }

  return { success: true, programareId: programare.id };
}

// ── reprogrameazaProgramareAction ────────────────────────────────────────────

/**
 * Mută o programare (programată / în lucru) la altă dată și oră, cu aceleași
 * verificări ca la creare; reminderul „ziua programării” se reface pentru noua dată.
 */
export async function reprogrameazaProgramareAction(input: {
  programareId: string;
  date: string;
  slot: string;
  forteaza?: boolean;
}): Promise<{ success: true } | { error: string } | { avertismente: string[] }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.slot)) {
    return { error: "Data sau ora nu sunt valide." };
  }
  if (!(await areAccesActiune("programari"))) return { error: MESAJ_FARA_ACCES };
  const supabase = await createClient();

  const { data: p } = await supabase
    .from("programari")
    .select("id, statie:statii(durata_slot_minute)")
    .eq("id", input.programareId)
    .maybeSingle();
  if (!p) return { error: "Programarea nu a fost găsită" };
  const statie = (Array.isArray(p.statie) ? p.statie[0] : p.statie) as { durata_slot_minute: number | null } | null;
  const durata = statie?.durata_slot_minute ?? 30;
  const [h, m] = input.slot.split(":").map(Number);
  const sfarsit = h * 60 + m + durata;
  const oraEnd = `${String(Math.floor(sfarsit / 60)).padStart(2, "0")}:${String(sfarsit % 60).padStart(2, "0")}`;

  const { data: rezultat, error } = await supabase.rpc("reprogrameaza_crm", {
    p_programare_id: input.programareId,
    p_data: input.date,
    p_ora: input.slot + ":00",
    p_ora_sfarsit: oraEnd + ":00",
    p_forteaza: input.forteaza === true,
  });
  if (error) {
    console.error("[programari] reprogramare:", error.message);
    return { error: "Programarea nu a putut fi mutată. Încearcă din nou." };
  }
  const r = (rezultat ?? {}) as { programare_id?: string; avertismente?: string[]; eroare?: string };
  if (r.avertismente?.length) return { avertismente: r.avertismente };
  if (r.eroare === "status_final") return { error: "Doar programările active se pot muta. Redeschide-o întâi." };
  if (!r.programare_id) return { error: "Programarea nu a putut fi mutată." };

  revalidatePath("/programari");
  revalidatePath("/dashboard");
  return { success: true };
}

// ── updateProgramareStatusAction ─────────────────────────────────────────────

type ProgramareStatus = "programat" | "in_lucru" | "finalizat" | "anulat" | "neprezent";

const STATUS_LABELS: Record<ProgramareStatus, string> = {
  programat: "Programat",
  in_lucru: "În lucru",
  finalizat: "Finalizat",
  anulat: "Anulat",
  neprezent: "Neprezent",
};

export async function updateProgramareStatusAction(
  programareId: string,
  newStatus: ProgramareStatus
): Promise<{ success: true } | { error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Neautentificat" };

  const ctx = await getOwnerContext(supabase, user.id);
  if (!ctx) return { error: "Neautentificat" };

  const { data: p } = await supabase
    .from("programari")
    .select(`
      statie_id, data_programare, ora_start, tip_serviciu,
      client:clienti(email, nume, prenume),
      vehicul:vehicule(nr_inmatriculare, marca, model),
      statie:statii(id, nume, telefon, owner_id)
    `)
    .eq("id", programareId)
    .single();

  if (!p) return { error: "Programarea nu a fost găsită" };

  const statie = Array.isArray(p.statie) ? p.statie[0] : p.statie as { id: string; nume: string; telefon: string | null; owner_id: string } | null;
  if (!statie || statie.owner_id !== ctx.ownerId) return { error: "Acces interzis" };

  const { error } = await supabase
    .from("programari")
    .update({ status: newStatus })
    .eq("id", programareId);

  if (error) return { error: mesajEroare(error, "programari") };

  // Anulată / neprezentată: reminderul „ziua programării” netrimis nu mai pleacă.
  if (newStatus === "anulat" || newStatus === "neprezent") {
    const { error: eroareRemindere } = await supabase.rpc("reseteaza_remindere_programare", {
      p_programare_id: programareId,
      p_detaseaza_trimise: false,
    });
    if (eroareRemindere) console.error("[programari] remindere:", eroareRemindere.message);
  }

  revalidatePath("/programari");
  revalidatePath("/dashboard");

  const client = Array.isArray(p.client) ? p.client[0] : p.client as { email: string | null; nume: string; prenume: string | null } | null;
  const vehicul = Array.isArray(p.vehicul) ? p.vehicul[0] : p.vehicul as { nr_inmatriculare: string; marca: string | null; model: string | null } | null;
  const dataFormatata = format(parseISO(p.data_programare + "T12:00:00"), "d MMMM yyyy", { locale: ro });

  // Send anulare email to client
  if (newStatus === "anulat" && client?.email) {
    const numeClient = `${client.nume}${client.prenume ? " " + client.prenume : ""}`;
    const emailClient = client.email;
    after(() => sendProgramareAnulataEmail(emailClient, {
      numeClient,
      nrInmatriculare: vehicul?.nr_inmatriculare ?? "",
      dataFormatata,
      ora: p.ora_start.slice(0, 5),
      tipServiciu: p.tip_serviciu ?? "ITP",
      numeStatie: statie.nume,
      telefonStatie: statie.telefon ?? undefined,
    }).catch(console.error));
  }

  // If angajat: log activity + notify owner
  if (ctx.role === "angajat" && ctx.angajatId) {
    const serviceClient = createServiceClient();
    const { data: ownerProfile } = await serviceClient
      .from("profiles")
      .select("email")
      .eq("id", ctx.ownerId)
      .single();

    if (ownerProfile?.email) {
      const numeClient = `${client?.nume ?? ""} ${client?.prenume ?? ""}`.trim();
      const activitate = {
        angajatId: ctx.angajatId,
        angajatNume: ctx.angajatNume!,
        angajatFunctie: ctx.angajatFunctie,
        statieId: statie.id,
        ownerId: ctx.ownerId,
        actiune: "actualizat_status",
        actiuneLabel: `A actualizat statusul → ${STATUS_LABELS[newStatus]}`,
        detalii: [
          { label: "Client", value: numeClient || "—" },
          { label: "Vehicul", value: vehicul?.nr_inmatriculare ?? "—" },
          { label: "Data", value: `${dataFormatata}, ora ${p.ora_start.slice(0, 5)}` },
          { label: "Status nou", value: STATUS_LABELS[newStatus] },
        ],
        numeStatie: statie.nume,
        ownerEmail: ownerProfile.email,
      };
      after(() => logAngajatActivitate(activitate));
    }
  }

  return { success: true };
}

// ── saveRezultatItpAction ─────────────────────────────────────────────────────

export async function saveRezultatItpAction(input: {
  programareId: string;
  vehiculId: string;
  rezultat: "admis" | "respins" | "readmis";
  dataInspectie: string;
  expirareNoua: string | null;
  inspector: string | null;
  observatiiTehnice: string | null;
}): Promise<{ success: true } | { error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Neautentificat" };

  const ctx = await getOwnerContext(supabase, user.id);
  if (!ctx) return { error: "Neautentificat" };

  const { data: p } = await supabase
    .from("programari")
    .select(`
      statie_id, data_programare, tip_serviciu,
      client:clienti(email, nume, prenume),
      vehicul:vehicule(nr_inmatriculare, marca, model),
      statie:statii(id, nume, telefon, owner_id)
    `)
    .eq("id", input.programareId)
    .single();

  if (!p) return { error: "Programarea nu a fost găsită" };

  const statie = Array.isArray(p.statie) ? p.statie[0] : p.statie as { id: string; nume: string; telefon: string | null; owner_id: string } | null;
  if (!statie || statie.owner_id !== ctx.ownerId) return { error: "Acces interzis" };

  const { error } = await supabase
    .from("rezultate_itp")
    .upsert(
      {
        programare_id: input.programareId,
        rezultat: input.rezultat,
        data_inspectie: input.dataInspectie,
        expirare_noua: input.expirareNoua || null,
        inspector: input.inspector || null,
        observatii_tehnice: input.observatiiTehnice || null,
      },
      { onConflict: "programare_id" }
    );

  if (error) return { error: mesajEroare(error, "programari") };

  if ((input.rezultat === "admis" || input.rezultat === "readmis") && input.expirareNoua) {
    await supabase
      .from("vehicule")
      .update({ expirare_itp: input.expirareNoua })
      .eq("id", input.vehiculId);
  }

  revalidatePath("/programari");
  revalidatePath("/vehicule");

  const client = Array.isArray(p.client) ? p.client[0] : p.client as { email: string | null; nume: string; prenume: string | null } | null;
  const vehicul = Array.isArray(p.vehicul) ? p.vehicul[0] : p.vehicul as { nr_inmatriculare: string; marca: string | null; model: string | null } | null;

  // Send result email to client
  if (client?.email) {
    const numeClient = `${client.nume}${client.prenume ? " " + client.prenume : ""}`;
    const marcaModel = [vehicul?.marca, vehicul?.model].filter(Boolean).join(" ") || vehicul?.nr_inmatriculare || "";
    sendRezultatItpEmail(client.email, {
      numeClient,
      nrInmatriculare: vehicul?.nr_inmatriculare ?? "",
      marcaModel,
      rezultat: input.rezultat,
      dataInspectie: format(parseISO(input.dataInspectie + "T12:00:00"), "d MMMM yyyy", { locale: ro }),
      expirareNoua: input.expirareNoua
        ? format(parseISO(input.expirareNoua + "T12:00:00"), "d MMMM yyyy", { locale: ro })
        : undefined,
      inspector: input.inspector || undefined,
      numeStatie: statie.nume,
      telefonStatie: statie.telefon ?? undefined,
      observatiiTehnice: input.observatiiTehnice || undefined,
    }).catch(console.error);
  }

  // If angajat: log activity + notify owner
  if (ctx.role === "angajat" && ctx.angajatId) {
    const serviceClient = createServiceClient();
    const { data: ownerProfile } = await serviceClient
      .from("profiles")
      .select("email")
      .eq("id", ctx.ownerId)
      .single();

    if (ownerProfile?.email) {
      const REZULTAT_LABELS = { admis: "Admis ✓", respins: "Respins ✗", readmis: "Readmis" };
      const numeClient = `${client?.nume ?? ""} ${client?.prenume ?? ""}`.trim();
      const activitate = {
        angajatId: ctx.angajatId,
        angajatNume: ctx.angajatNume!,
        angajatFunctie: ctx.angajatFunctie,
        statieId: statie.id,
        ownerId: ctx.ownerId,
        actiune: "salvat_rezultat_itp",
        actiuneLabel: `A salvat rezultatul ITP — ${REZULTAT_LABELS[input.rezultat]}`,
        detalii: [
          { label: "Client", value: numeClient || "—" },
          { label: "Vehicul", value: vehicul?.nr_inmatriculare ?? "—" },
          { label: "Rezultat", value: REZULTAT_LABELS[input.rezultat] },
          { label: "Data inspecție", value: format(parseISO(input.dataInspectie + "T12:00:00"), "d MMMM yyyy", { locale: ro }) },
          ...(input.expirareNoua ? [{ label: "Expiră la", value: format(parseISO(input.expirareNoua + "T12:00:00"), "d MMMM yyyy", { locale: ro }) }] : []),
          ...(input.inspector ? [{ label: "Inspector", value: input.inspector }] : []),
        ],
        numeStatie: statie.nume,
        ownerEmail: ownerProfile.email,
      };
      after(() => logAngajatActivitate(activitate));
    }
  }

  return { success: true };
}
