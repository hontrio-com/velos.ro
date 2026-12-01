"use server";

import { after } from "next/server";
import { z } from "zod";
import { format, parseISO } from "date-fns";
import { ro } from "date-fns/locale";
import { sendBookingOnlineEmail, sendProgramareOnlineNouaEmail } from "@/lib/email";
import { createServiceClient } from "@/lib/supabase/service";
import { normalizeazaTelefon, taraTelefon, TARI_SMS } from "@/lib/phone";
import { capitalizeName } from "@/lib/format-name";
import { inLimita, ipClient } from "@/lib/limita-rata";
import { esteBotBlocat, MESAJ_BOT } from "@/lib/anti-bot";
import { esteDataIso, minuteDin, oraDin, type SlotCalculat } from "@/lib/sloturi";
import { statiePentruRezervare, sloturiPentruRezervare } from "@/lib/programare-online";

export type SlotInfo = SlotCalculat;

export interface BookingAvailabilityResult {
  slots: SlotInfo[];
  inchis: boolean;
  error?: string;
}

const MESAJ_OPRIT =
  "Programările online sunt oprite momentan la această stație. Te rugăm să suni la stație pentru programare.";
const MESAJ_PREA_MULTE = "Prea multe încercări într-un timp scurt. Încearcă din nou peste câteva minute.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getBookingAvailabilityAction(statieId: string, date: string): Promise<BookingAvailabilityResult> {
  try {
    if (typeof statieId !== "string" || !UUID.test(statieId) || typeof date !== "string" || !esteDataIso(date)) {
      return { slots: [], inchis: true, error: "Cerere invalidă" };
    }
    if (!(await inLimita(`disponibilitate:ip:${await ipClient()}`, 600, 300))) {
      return { slots: [], inchis: false, error: MESAJ_PREA_MULTE };
    }

    const db = createServiceClient();
    const statie = await statiePentruRezervare(db, statieId);
    if (!statie) return { slots: [], inchis: true, error: MESAJ_OPRIT };

    const { inchis, sloturi } = await sloturiPentruRezervare(db, statie, date);
    return { slots: sloturi, inchis };
  } catch (err) {
    console.error("[booking] disponibilitate:", err);
    return { slots: [], inchis: false, error: "Orele disponibile nu au putut fi încărcate. Încearcă din nou." };
  }
}

// Nume: litere (cu diacritice), spații, cratimă, apostrof, punct. Fără cifre sau
// linkuri: numele apare în emailul trimis la adresa introdusă în formular.
const NUME = /^\p{L}[\p{L} .'’-]*$/u;
// Marcă / model: litere, cifre și puțină punctuație (fără „:” sau „/”, deci fără linkuri).
const TEXT_SIMPLU = /^[\p{L}\p{N} .,'’()+-]*$/u;
// Un domeniu („castigabani.ro”, „www.x.ro”) ar deveni link în emailul de confirmare.
const ARE_DOMENIU = /[\p{L}\p{N}-]{2,}\.[\p{L}]{2,}/u;
// Linkurile și domeniile din observații nu ajung în emailul către stație.
const LINKURI = /(https?:\/\/\S+|www\.\S+|[\p{L}\p{N}-]{2,}\.(?:ro|com|net|org|eu|info|biz|io|co|me|xyz|top|online|site|shop|link|click)\b\S*)/giu;

const rezervareSchema = z.object({
  statieId: z.string().regex(UUID),
  date: z.string().refine(esteDataIso),
  slot: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  nume: z.string().trim().min(2).max(50).regex(NUME).refine((v) => !ARE_DOMENIU.test(v)),
  prenume: z.string().trim().min(2).max(50).regex(NUME).refine((v) => !ARE_DOMENIU.test(v)),
  telefon: z.string().trim().min(6).max(30),
  email: z.union([z.literal(""), z.string().trim().max(254).email()]).optional(),
  nrInmatriculare: z.string().trim().min(2).max(20),
  marcaModel: z.string().trim().max(60).regex(TEXT_SIMPLU).refine((v) => !ARE_DOMENIU.test(v)).optional(),
  observatii: z.string().trim().max(500).optional(),
  /** Bifa (nebifată implicit) pentru SMS-urile de reamintire ITP. */
  smsOptin: z.boolean().optional(),
});

export type CreateBookingInput = z.input<typeof rezervareSchema>;

export interface CreateBookingResult {
  success: boolean;
  error?: string;
  /** slot_ocupat: ora a fost luată între timp — formularul reîncarcă orele. */
  cod?: "slot_ocupat" | "oprit" | "limita" | "invalid";
  programareId?: string;
}

export async function createBookingAction(input: CreateBookingInput): Promise<CreateBookingResult> {
  try {
    const parsed = rezervareSchema.safeParse(input);
    if (!parsed.success) {
      const camp = String(parsed.error.issues[0]?.path?.[0] ?? "");
      const mesaje: Record<string, string> = {
        nume: "Numele poate conține doar litere (minim 2).",
        prenume: "Prenumele poate conține doar litere (minim 2).",
        email: "Adresa de email nu este validă.",
        marcaModel: "Marca și modelul pot conține doar litere și cifre.",
        observatii: "Observațiile pot avea cel mult 500 de caractere.",
      };
      return { success: false, cod: "invalid", error: mesaje[camp] ?? "Datele programării nu sunt valide." };
    }
    const d = parsed.data;

    const telefon = normalizeazaTelefon(d.telefon);
    const tara = taraTelefon(d.telefon);
    if (!telefon || !tara) return { success: false, cod: "invalid", error: "Numărul de telefon nu este valid." };
    if (!TARI_SMS.has(tara)) {
      return { success: false, cod: "invalid", error: "Folosește un număr de telefon din România sau din Europa." };
    }
    const nrInmatriculare = d.nrInmatriculare.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!/^[A-Z0-9]{2,12}$/.test(nrInmatriculare)) {
      return { success: false, cod: "invalid", error: "Numărul de înmatriculare nu este valid." };
    }

    const db = createServiceClient();
    const statie = await statiePentruRezervare(db, d.statieId);
    if (!statie) return { success: false, cod: "oprit", error: MESAJ_OPRIT };

    // Ora trebuie să fie un slot real al zilei (program, durată, zile închise, nu în trecut).
    const { sloturi } = await sloturiPentruRezervare(db, statie, d.date);
    const slot = sloturi.find((s) => s.slot === d.slot);
    if (!slot || slot.libere <= 0) {
      return { success: false, cod: "slot_ocupat", error: "Ora aleasă nu mai este disponibilă. Alege altă oră." };
    }

    // Limitele se consumă abia acum, pentru o cerere validă: cererile greșite nu mai
    // pot „umple” limitele altora. Plafonul pe stație (40 / oră) îl aplică funcția
    // din bază, din rezervările reale (migrația 031).
    if (await esteBotBlocat("programare-online")) {
      return { success: false, cod: "limita", error: MESAJ_BOT };
    }
    const ip = await ipClient();
    if (!(await inLimita(`rezervare:ip:${ip}`, 3600, 5)) || !(await inLimita(`rezervare:tel:${telefon}`, 86_400, 5))) {
      return { success: false, cod: "limita", error: MESAJ_PREA_MULTE };
    }

    const durata = statie.durata_slot_minute ?? 30;
    const email = d.email ? d.email.toLowerCase() : null;
    const nume = capitalizeName(d.nume);
    const prenume = capitalizeName(d.prenume);
    const marcaModel = d.marcaModel || null;
    const observatii = d.observatii || null;
    const smsOptin = d.smsOptin === true;

    // Totul într-o singură tranzacție, cu stația blocată: locul se verifică din nou acolo.
    const { data: rezultat, error } = await db.rpc("creeaza_programare_online", {
      p_statie_id: statie.id,
      p_data: d.date,
      p_ora: `${d.slot}:00`,
      p_ora_sfarsit: `${oraDin(minuteDin(d.slot) + durata)}:00`,
      p_nume: nume,
      p_prenume: prenume,
      p_telefon: telefon,
      p_email: email,
      p_nr_inmatriculare: nrInmatriculare,
      p_marca: marcaModel,
      p_observatii: observatii,
      p_sms_optin: smsOptin,
    });
    if (error) {
      console.error("[booking] rezervare:", error.message);
      return { success: false, error: "Programarea nu a putut fi salvată. Încearcă din nou." };
    }
    const r = (rezultat ?? {}) as {
      eroare?: string;
      programare_id?: string;
      client_nou?: boolean;
      vehicul_existent?: boolean;
    };
    if (r.eroare === "slot_ocupat" || r.eroare === "data_invalida") {
      return { success: false, cod: "slot_ocupat", error: "Ora aleasă nu mai este disponibilă. Alege altă oră." };
    }
    if (r.eroare === "limita") {
      return {
        success: false,
        cod: "limita",
        error: "Stația a primit foarte multe programări online în ultima oră. Încearcă puțin mai târziu sau sună la stație.",
      };
    }
    if (r.eroare || !r.programare_id) return { success: false, cod: "oprit", error: MESAJ_OPRIT };

    // Emailurile pleacă după răspuns (clientul nu așteaptă după Resend).
    const dataFormatata = format(parseISO(d.date), "d MMMM yyyy", { locale: ro });
    const numeClient = `${prenume} ${nume}`.trim();
    after(async () => {
      try {
        const { data: proprietar } = await db.from("profiles").select("email").eq("id", statie.owner_id).maybeSingle();
        const trimiteri: Promise<unknown>[] = [];
        if (proprietar?.email) {
          trimiteri.push(
            sendProgramareOnlineNouaEmail(proprietar.email, {
              numeStatie: statie.nume,
              numeClient,
              telefonClient: telefon,
              emailClient: email ?? undefined,
              nrInmatriculare,
              marcaModel: marcaModel ?? undefined,
              dataFormatata,
              ora: d.slot,
              // Fără linkuri: textul liber al vizitatorului nu devine un link în emailul platformei.
              observatii: observatii ? observatii.replace(LINKURI, "[link eliminat]") : undefined,
              clientNou: !!r.client_nou,
              vehiculExistent: !!r.vehicul_existent,
            })
          );
        }
        // Confirmarea pentru client: cel mult 3 pe zi la aceeași adresă.
        if (email && email !== proprietar?.email && (await inLimita(`rezervare:email:${email}`, 86_400, 3))) {
          trimiteri.push(
            sendBookingOnlineEmail(email, {
              numeClient,
              nrInmatriculare,
              marcaModel: marcaModel ?? undefined,
              dataFormatata,
              ora: d.slot,
              tipServiciu: "ITP",
              numeStatie: statie.nume,
              adresaStatie: statie.adresa ?? undefined,
              telefonStatie: statie.telefon ?? undefined,
            })
          );
        }
        await Promise.all(trimiteri);
      } catch (err) {
        console.error("[booking] emailuri:", err);
      }
    });

    return { success: true, programareId: r.programare_id };
  } catch (err) {
    console.error("[booking] rezervare:", err);
    return { success: false, error: "Eroare neașteptată. Încearcă din nou." };
  }
}
