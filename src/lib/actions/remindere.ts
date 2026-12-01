"use server";

import { createClient } from "@/lib/supabase/server";
import { getStatieForUser } from "@/lib/get-user-statie";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sendSms, buildTemplateVars, interpolateTemplate, normalizeazaSms, type SmsResult } from "@/lib/sms";
import { createServiceClient } from "@/lib/supabase/service";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { aziInRomania } from "@/lib/remindere-actualitate";
import { MESAJ_TRIMITERE_AMANATA } from "@/lib/sms-disponibil-shared";
import { analizeazaSablon, SMS_MAX_SEGMENTE_SABLON } from "@/lib/sms-utils";
import type { TipReminder } from "@/lib/remindere-generator";
import { DEFAULT_TEMPLATES } from "@/lib/remindere-generator";
import { destinatarSmsManual } from "@/lib/sms-destinatar";
import { cereAccesActiune } from "@/lib/acces-actiune";

async function getContext() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await cereAccesActiune("remindere");

  const statie = await getStatieForUser();
  // Always bill SMS against the station owner, not the employee
  const profileId = statie?.owner_profile_id ?? user.id;
  return { supabase, statie, profileId };
}

export async function genereazaRemindereAction() {
  const { statie } = await getContext();
  if (!statie) return { error: "Stație negăsită" };

  // Funcția SQL e executabilă doar de service_role (migrația 018): stația vine din
  // sesiune (getStatieForUser), deci se generează doar pentru stația proprie.
  const { data, error } = await createServiceClient().rpc("genereaza_remindere_zilnice", {
    p_statie_id: statie.id,
  });

  if (error) return { error: error.message };
  revalidatePath("/remindere");
  return { success: true, data };
}

type ContextReminder = Awaited<ReturnType<typeof getContext>>;

/** Marcajul pus de generator în coloana mesaj, înainte ca șablonul să fie randat. */
const MARCAJ_SABLON = "pending_template";

/**
 * Reminderul stației curente + textul randat din șablonul lui (același text pe
 * care l-ar trimite cronul). Folosit de previzualizare și de trimiterea manuală.
 */
async function pregatesteReminder(ctx: ContextReminder, reminderId: string) {
  const { supabase, statie } = ctx;
  if (!statie) return { error: "Stație negăsită" } as const;

  const { data: r, error: fetchErr } = await supabase
    .from("remindere")
    .select(`
      id, tip, status, mesaj, statie_id,
      client:clienti(id, nume, telefon, sms_optin),
      vehicul:vehicule(nr_inmatriculare, expirare_itp),
      programare:programari(data_programare, ora_start)
    `)
    .eq("id", reminderId)
    .eq("statie_id", statie.id)
    .single();

  if (fetchErr || !r) return { error: "Reminder negăsit" } as const;

  const client = Array.isArray(r.client) ? r.client[0] : r.client;
  const vehicul = Array.isArray(r.vehicul) ? r.vehicul[0] : r.vehicul;
  const programare = Array.isArray(r.programare) ? r.programare[0] : r.programare;

  if (!client?.sms_optin) return { error: "Clientul are SMS dezactivat" } as const;
  if (!client?.telefon) return { error: "Clientul nu are telefon" } as const;

  // Template
  const { data: tmpl } = await supabase
    .from("sms_templates")
    .select("mesaj")
    .or(`statie_id.eq.${statie.id},statie_id.is.null`)
    .eq("tip", r.tip as TipReminder)
    .order("statie_id", { nullsFirst: false })
    .limit(1)
    .maybeSingle();

  const mesajSalvat = r.mesaj && r.mesaj !== MARCAJ_SABLON ? r.mesaj : "";
  const templateText = tmpl?.mesaj ?? DEFAULT_TEMPLATES[r.tip as TipReminder] ?? mesajSalvat;

  const vars = buildTemplateVars({
    clientNume: client.nume,
    nrInmatriculare: vehicul?.nr_inmatriculare ?? "",
    expirareItp: vehicul?.expirare_itp,
    dataProgramare: programare?.data_programare,
    oraProgramare: programare?.ora_start,
    statieNume: statie.nume,
    statieTelefon: statie.telefon,
    statieSlug: statie.slug ?? null,
  });

  return { statie, client, mesajSablon: interpolateTemplate(templateText, vars) } as const;
}

/** Textul pe care îl va trimite reminderul (șablonul randat) — pentru dialogul „Trimite SMS". */
export async function previzualizeazaReminderAction(
  reminderId: string
): Promise<{ mesaj?: string; error?: string }> {
  const ctx = await getContext();
  const p = await pregatesteReminder(ctx, reminderId);
  if ("error" in p) return { error: p.error };
  return { mesaj: p.mesajSablon };
}

/**
 * @param mesajPersonalizat textul din dialogul „Trimite SMS" (editat sau nu); fără
 *        el se trimite șablonul reminderului, ca la cron.
 */
type Context = Awaited<ReturnType<typeof getContext>>;

export async function trimiteReminderAction(reminderId: string, mesajPersonalizat?: string) {
  const ctx = await getContext();
  const rezultat = await trimiteReminderIntern(ctx, reminderId, mesajPersonalizat);
  revalidatePath("/remindere");
  return rezultat;
}

async function trimiteReminderIntern(ctx: Context, reminderId: string, mesajPersonalizat?: string) {
  const { profileId } = ctx;
  const p = await pregatesteReminder(ctx, reminderId);
  if ("error" in p) return { success: false, error: p.error };
  const { statie, client } = p;

  const personalizat =
    typeof mesajPersonalizat === "string" ? mesajPersonalizat.trim().slice(0, 600) : "";
  // Marcajul generatorului nu e un mesaj: atunci se trimite șablonul.
  const mesajFinal = personalizat && personalizat !== MARCAJ_SABLON ? personalizat : p.mesajSablon;

  // Rezervare atomică: cronul sau o altă trimitere simultană nu pot trimite același
  // reminder. Cu service client: rândul e verificat mai sus ca fiind al stației
  // curente, iar RLS-ul nu trebuie să poată transforma rezervarea într-un refuz tăcut.
  const db = createServiceClient();
  const { data: rezervat } = await db
    .from("remindere")
    .update({ status: "in_trimitere", trimis_la: new Date().toISOString() })
    .eq("id", reminderId)
    .eq("statie_id", statie.id)
    // Doar un reminder netrimis (sau eșuat, pentru reîncercare): unul trimis deja de
    // cron (ex. „Trimite toate” pe o listă încărcată înainte de cron) nu pleacă a doua oară.
    .in("status", ["pending", "eroare", "anulat"])
    .select("id");
  if (!rezervat?.length) {
    return { success: false, error: "Reminderul a fost deja trimis, anulat sau se trimite chiar acum." };
  }

  const result = await sendSms({
    telefon: client.telefon!,
    mesaj: mesajFinal,
    profileId,
    statieId: statie.id,
    clientId: client.id,
  });

  if (result.success) {
    await db
      .from("remindere")
      .update({
        status: "trimis",
        trimis_la: new Date().toISOString(),
        mesaj: normalizeazaSms(mesajFinal),
        trimis: true,
        eroare: result.neconfirmat ? "SMSO nu a confirmat la timp — socotit trimis." : null,
      })
      .eq("id", reminderId);
  } else {
    await db
      .from("remindere")
      .update(
        result.smsoFaraCredit
          ? { status: "pending", eroare: MESAJ_TRIMITERE_AMANATA, trimis_la: null }
          : { status: "eroare", eroare: result.error ?? "Eroare necunoscută", trimis_la: null }
      )
      .eq("id", reminderId);
  }

  return result;
}

/**
 * Tipul reminderului ITP după zilele rămase până la expirare (calendaristice, ora
 * României) — aceleași praguri ca tabul „ITP expirare". null = în afara listei.
 */
function tipDupaZile(zile: number): TipReminder | null {
  if (zile < -30 || zile > 30) return null;
  if (zile < 0) return "expirat";
  if (zile <= 1) return "1_zi";
  if (zile <= 3) return "3_zile";
  if (zile <= 7) return "7_zile";
  if (zile <= 15) return "15_zile";
  return "30_zile";
}

/**
 * Câte zile după o trimitere nu se mai trimite același tip pentru vehicul —
 * aceleași ferestre ca generatorul (migrația 007).
 */
const FARA_RETRIMITERE_ZILE: Record<string, number> = {
  "30_zile": 25,
  "15_zile": 10,
  "7_zile": 5,
  "3_zile": 3,
  "1_zi": 2,
  expirat: 7,
};

/**
 * Vehiculul stației curente, tipul reminderului (calculat aici, pe server) și
 * mesajul ITP randat din șablonul stației — același text ca la cron.
 */
async function pregatesteVehicul(ctx: ContextReminder, vehiculId: string) {
  const { supabase, statie } = ctx;
  if (!statie) return { error: "Stație negăsită" } as const;

  const { data: v } = await supabase
    .from("vehicule")
    .select("id, nr_inmatriculare, expirare_itp, client:clienti(id, nume, telefon, sms_optin)")
    .eq("id", vehiculId)
    .eq("statie_id", statie.id)
    .maybeSingle();
  if (!v) return { error: "Vehicul negăsit" } as const;
  if (!v.expirare_itp) return { error: "Vehiculul nu are data de expirare ITP" } as const;

  const client = Array.isArray(v.client) ? v.client[0] : v.client;
  if (!client?.sms_optin) return { error: "Clientul are SMS dezactivat" } as const;
  if (!client?.telefon) return { error: "Clientul nu are telefon" } as const;

  const zile = differenceInCalendarDays(parseISO(v.expirare_itp), parseISO(aziInRomania()));
  const tip = tipDupaZile(zile);
  if (!tip) {
    return {
      error:
        zile > 30
          ? "ITP-ul nu expiră în următoarele 30 de zile."
          : "ITP-ul a expirat de peste 30 de zile — scrie-i clientului din profilul lui.",
    } as const;
  }

  const { data: tmpl } = await supabase
    .from("sms_templates")
    .select("mesaj")
    .or(`statie_id.eq.${statie.id},statie_id.is.null`)
    .eq("tip", tip)
    .order("statie_id", { nullsFirst: false })
    .limit(1)
    .maybeSingle();

  const vars = buildTemplateVars({
    clientNume: client.nume,
    nrInmatriculare: v.nr_inmatriculare ?? "",
    expirareItp: v.expirare_itp,
    statieNume: statie.nume,
    statieTelefon: statie.telefon,
    statieSlug: statie.slug ?? null,
  });

  return {
    statie,
    client,
    vehicul: v,
    tip,
    mesajSablon: interpolateTemplate(tmpl?.mesaj ?? DEFAULT_TEMPLATES[tip] ?? "", vars),
  } as const;
}

/** Mesajul ITP care s-ar trimite pentru un vehicul — previzualizare în dialogul de trimitere în masă. */
export async function previzualizeazaVehiculAction(
  vehiculId: string
): Promise<{ mesaj?: string; error?: string }> {
  const ctx = await getContext();
  const p = await pregatesteVehicul(ctx, vehiculId);
  if ("error" in p) return { error: p.error };
  return { mesaj: p.mesajSablon };
}

/**
 * Trimite reminderul ITP al unui vehicul (tabul „ITP expirare"), fără să-l dubleze:
 *  - dacă același tip a fost deja trimis vehiculului în fereastra lui → nu trimite;
 *  - dacă generatorul a creat deja reminderul (pending) → îl trimite pe ACELA,
 *    ca să nu mai plece o dată la cron;
 *  - altfel trimite și înregistrează un reminder „trimis" (cronul nu-l mai generează).
 */
export async function trimiteReminderVehiculAction(
  vehiculId: string
): Promise<SmsResult & { dejaTrimis?: boolean }> {
  const ctx = await getContext();
  const rezultat = await trimiteReminderVehiculIntern(ctx, vehiculId);
  revalidatePath("/remindere");
  return rezultat;
}

async function trimiteReminderVehiculIntern(
  ctx: Context,
  vehiculId: string
): Promise<SmsResult & { dejaTrimis?: boolean }> {
  const { profileId } = ctx;
  const p = await pregatesteVehicul(ctx, vehiculId);
  if ("error" in p) return { success: false, error: p.error };
  const { statie, client, vehicul, tip } = p;

  // Service client: vehiculul e verificat mai sus ca fiind al stației curente.
  const db = createServiceClient();
  const deLa = new Date(Date.now() - (FARA_RETRIMITERE_ZILE[tip] ?? 7) * 86_400_000).toISOString();
  const { data: existente, error: errExistente } = await db
    .from("remindere")
    .select("id, status, trimis_la")
    .eq("vehicul_id", vehicul.id)
    .eq("tip", tip)
    .in("status", ["trimis", "pending", "in_trimitere"])
    .gte("created_at", deLa)
    .order("created_at", { ascending: false });
  if (errExistente) {
    return { success: false, error: "Nu am putut verifica reminderele vehiculului. Încearcă din nou." };
  }

  const dejaTrimis = (existente ?? []).find((e) => e.status === "trimis" || e.status === "in_trimitere");
  if (dejaTrimis) {
    const cand = dejaTrimis.trimis_la
      ? new Date(dejaTrimis.trimis_la).toLocaleDateString("ro-RO", { timeZone: "Europe/Bucharest" })
      : null;
    return {
      success: false,
      dejaTrimis: true,
      error: `Reminderul a fost deja trimis${cand ? ` pe ${cand}` : ""}.`,
    };
  }

  // Reminderul generat de cron și încă netrimis: îl rezervăm și îl trimitem pe el.
  let reminderId: string | null = null;
  const inAsteptare = (existente ?? []).find((e) => e.status === "pending");
  if (inAsteptare) {
    const { data: rezervat } = await db
      .from("remindere")
      .update({ status: "in_trimitere", trimis_la: new Date().toISOString() })
      .eq("id", inAsteptare.id)
      .eq("status", "pending")
      .select("id");
    if (!rezervat?.length) return { success: false, dejaTrimis: true, error: "Reminderul se trimite deja." };
    reminderId = inAsteptare.id;
  }

  const result = await sendSms({
    telefon: client.telefon!,
    mesaj: p.mesajSablon,
    profileId,
    statieId: statie.id,
    clientId: client.id,
  });

  const acum = new Date().toISOString();
  if (result.success) {
    const trimis = {
      status: "trimis",
      trimis: true,
      trimis_la: acum,
      mesaj: normalizeazaSms(p.mesajSablon),
      eroare: result.neconfirmat ? "SMSO nu a confirmat la timp — socotit trimis." : null,
    };
    const { error } = reminderId
      ? await db.from("remindere").update(trimis).eq("id", reminderId)
      : await db.from("remindere").insert({
          ...trimis,
          statie_id: statie.id,
          vehicul_id: vehicul.id,
          client_id: client.id,
          tip,
          canal: "sms",
          data_trimitere: aziInRomania(),
          programat_la: acum,
        });
    if (error) {
      // SMS-ul a plecat; fără rând, generatorul l-ar putea recrea — de urmărit în loguri.
      console.error(
        `[remindere] SMS trimis, dar reminderul vehiculului ${vehicul.id} nu a fost salvat:`,
        error.message
      );
    }
  } else if (reminderId) {
    await db
      .from("remindere")
      .update(
        result.smsoFaraCredit
          ? { status: "pending", eroare: MESAJ_TRIMITERE_AMANATA, trimis_la: null }
          : { status: "eroare", eroare: result.error ?? "Eroare necunoscută", trimis_la: null }
      )
      .eq("id", reminderId);
  }

  return result;
}

export interface RezultatTrimitereLot {
  id: string;
  success: boolean;
  dejaTrimis?: boolean;
  quotaDepasita?: boolean;
  trialFaraSms?: boolean;
  smsoFaraCredit?: boolean;
}

const UUID_LOT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Trimiterea în masă, pe loturi de cel mult 25: contextul (cont, acces, stație) se
 * verifică o dată pe lot, pagina se reîmprospătează o dată. Trimiterile din lot rămân
 * pe rând (aceleași rezervări ca la trimiterea individuală). Lotul se oprește când
 * furnizorul nu mai are credit sau când SMS-urile contului s-au terminat (dacă
 * opresteLaCredit, ori în trialul fără SMS) — restul ar eșua la fel.
 */
export async function trimiteRemindereLotAction(
  ids: string[],
  sursa: "remindere" | "vehicule",
  opresteLaCredit: boolean
): Promise<RezultatTrimitereLot[]> {
  const lista = (Array.isArray(ids) ? ids : []).filter((id) => typeof id === "string" && UUID_LOT.test(id)).slice(0, 25);
  if (lista.length === 0) return [];
  const ctx = await getContext();

  const rezultate: RezultatTrimitereLot[] = [];
  for (const id of lista) {
    const r: SmsResult & { dejaTrimis?: boolean } =
      sursa === "vehicule" ? await trimiteReminderVehiculIntern(ctx, id) : await trimiteReminderIntern(ctx, id);
    rezultate.push({
      id,
      success: r.success,
      dejaTrimis: r.dejaTrimis,
      quotaDepasita: r.quotaDepasita,
      trialFaraSms: r.trialFaraSms,
      smsoFaraCredit: r.smsoFaraCredit,
    });
    if (r.smsoFaraCredit) break;
    if (r.quotaDepasita && (opresteLaCredit || r.trialFaraSms)) break;
  }

  revalidatePath("/remindere");
  return rezultate;
}

export async function trimiteSmsManualAction(params: {
  clientId: string;
  telefon: string;
  mesaj: string;
  vehiculId?: string;
  tipReminder?: TipReminder;
}) {
  const { supabase, statie, profileId } = await getContext();
  if (!statie) return { success: false, error: "Stație negăsită" };

  // Doar la telefonul salvat al unui client al stației care acceptă SMS-uri.
  const destinatar = await destinatarSmsManual(statie.id, params.clientId);
  if ("eroare" in destinatar) return { success: false, error: destinatar.eroare };

  const result = await sendSms({
    telefon: destinatar.telefon,
    mesaj: params.mesaj,
    profileId,
    statieId: statie.id,
    clientId: params.clientId,
  });

  if (result.success && params.vehiculId && params.tipReminder) {
    const today = aziInRomania();
    await supabase.from("remindere").insert({
      statie_id: statie.id,
      vehicul_id: params.vehiculId,
      client_id: params.clientId,
      tip: params.tipReminder,
      canal: "sms",
      data_trimitere: today,
      programat_la: new Date().toISOString(),
      trimis_la: result.success ? new Date().toISOString() : null,
      status: result.success ? "trimis" : "eroare",
      mesaj: normalizeazaSms(params.mesaj),
      trimis: result.success,
      eroare: result.error ?? null,
    });
  }

  revalidatePath("/remindere");
  return result;
}

export async function anuleazaReminderAction(reminderId: string) {
  const { supabase, statie } = await getContext();
  if (!statie) return { error: "Stație negăsită" };

  const { error } = await supabase
    .from("remindere")
    // Anulat de operator: generatorul nu îl mai recreează în fereastra lui.
    .update({ status: "anulat", anulat_manual: true })
    .eq("id", reminderId)
    .eq("statie_id", statie.id)
    .in("status", ["pending", "eroare"]);

  if (error) return { error: error.message };
  revalidatePath("/remindere");
  return { success: true };
}

export async function amanaReminderAction(reminderId: string, ore: number) {
  const { supabase, statie } = await getContext();
  if (!statie) return { error: "Stație negăsită" };

  const { data: r } = await supabase
    .from("remindere")
    .select("programat_la")
    .eq("id", reminderId)
    .single();

  if (!r) return { error: "Reminder negăsit" };

  const newTime = new Date(r.programat_la ?? Date.now());
  newTime.setHours(newTime.getHours() + ore);

  const { error } = await supabase
    .from("remindere")
    .update({ programat_la: newTime.toISOString() })
    .eq("id", reminderId)
    .eq("statie_id", statie.id);

  if (error) return { error: error.message };
  revalidatePath("/remindere");
  return { success: true };
}

export async function retrimiteReminderAction(reminderId: string) {
  const { supabase, statie } = await getContext();
  if (!statie) return { success: false, error: "Stație negăsită" };

  // Doar un reminder eșuat sau anulat: unul trimis între timp (alt tab, cron) nu
  // se resetează la pending ca să plece a doua oară.
  const { data: resetat, error } = await supabase
    .from("remindere")
    .update({ status: "pending", programat_la: new Date().toISOString(), eroare: null })
    .eq("id", reminderId)
    .eq("statie_id", statie.id)
    .in("status", ["eroare", "anulat"])
    .select("id");

  if (error) return { success: false, error: error.message };
  if (!resetat?.length) {
    return { success: false, error: "Reminderul a fost deja trimis sau se trimite chiar acum." };
  }
  return trimiteReminderAction(reminderId);
}

export async function saveTemplateAction(tip: TipReminder, mesaj: string) {
  const { supabase, statie } = await getContext();
  if (!statie) return { error: "Stație negăsită" };
  if (!(tip in DEFAULT_TEMPLATES)) return { error: "Tip de reminder invalid" };

  const text = typeof mesaj === "string" ? mesaj.trim() : "";
  if (!text) return { error: "Șablonul nu poate fi gol." };

  // Orice client trebuie să primească un singur SMS: lungimea se verifică în cel
  // mai rău caz (prenume și număr lungi, datele reale ale stației). Aceeași regulă
  // ca în editor — aici, ca să nu poată fi ocolită.
  const analiza = analizeazaSablon(text, { nume: statie.nume, telefon: statie.telefon, slug: statie.slug });
  if (analiza.segmente > SMS_MAX_SEGMENTE_SABLON) {
    return {
      error: `Șablonul are ${analiza.caractere} de caractere în cel mai rău caz — limita este 1 SMS (160 de caractere). Scurtează-l.`,
    };
  }

  const { error } = await supabase
    .from("sms_templates")
    .upsert({ statie_id: statie.id, tip, mesaj: text, updated_at: new Date().toISOString() }, {
      onConflict: "statie_id,tip",
    });

  if (error) return { error: error.message };
  revalidatePath("/remindere");
  return { success: true };
}

export async function resetTemplateAction(tip: TipReminder) {
  const { supabase, statie } = await getContext();
  if (!statie) return { error: "Stație negăsită" };

  const { error } = await supabase
    .from("sms_templates")
    .delete()
    .eq("statie_id", statie.id)
    .eq("tip", tip);

  if (error) return { error: error.message };
  revalidatePath("/remindere");
  return { success: true };
}
