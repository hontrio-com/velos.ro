// IMPORTANT: Fișier SERVER-SIDE only. Nu importa în componente client.
// Cheia SMSO este în .env și nu ajunge niciodată în browser.

import { createServiceClient } from "@/lib/supabase/service";
import { telefonE164, taraTelefon, TARI_SMS } from "@/lib/phone";
import { getSmsDisponibil, mesajFaraSms, esteRpcLipsa } from "@/lib/sms-disponibil";
import { analizeazaSms, unitatiFacturate, SMS_MAX_SEGMENTE } from "./sms-utils";

export {
  formatPhoneForSmso,
  interpolateTemplate,
  countSmsChars,
  analizeazaSms,
  normalizeazaSms,
  getPrenume,
  buildTemplateVars,
} from "./sms-utils";

const SMSO_API_URL = "https://app.smso.ro/api/v1/send";

/** Cât așteptăm răspunsul SMSO: cronul nu trebuie să rămână blocat într-o cerere. */
const SMSO_TIMEOUT_MS = 30_000;

type Db = ReturnType<typeof createServiceClient>;

export interface SmsResult {
  success: boolean;
  /** responseToken-ul SMSO (identificatorul mesajului la SMSO). */
  smso_id?: string;
  error?: string;
  quotaDepasita?: boolean;
  /** Contul care plătește nu are SMS-uri incluse (trialul nou): UI-ul oferă „Cumpără SMS-uri". */
  trialFaraSms?: boolean;
  /**
   * SMSO a refuzat mesajul pentru că CONTUL PLATFORMEI nu mai are credit la SMSO
   * (HTTP 402). Nu e vina clientului: cronul se oprește și reîncearcă la rularea următoare.
   */
  smsoFaraCredit?: boolean;
  /**
   * Eroare temporară (SMSO 409 / 429 / 5xx după reîncercare, rețea): SMS-ul nu a plecat,
   * dar poate pleca la o nouă încercare. Cronul lasă reminderul în coadă (BUGBILL-15).
   */
  tranzitoriu?: boolean;
  /** Câte segmente (SMS-uri facturate de operator) a avut mesajul. */
  segmente?: number;
  /**
   * Cererea a plecat la SMSO, dar răspunsul nu a venit la timp: mesajul e socotit
   * trimis (aproape sigur a fost acceptat), ca să nu fie trimis a doua oară.
   */
  neconfirmat?: boolean;
}

export interface SendSmsParams {
  telefon: string;
  mesaj: string;
  profileId: string;   // owner-ul stației — pentru quota
  statieId?: string;   // pentru logging în mesaje
  clientId?: string;   // pentru logging în mesaje
}

/** Erori SMSO (docs: https://api-docs.smso.ro). */
class EroareSmso extends Error {
  constructor(public status: number, text: string) {
    super(`SMSO ${status}: ${text}`);
  }
}

/** Cererea a plecat, dar SMSO nu a răspuns în SMSO_TIMEOUT_MS. */
class SmsoNeconfirmat extends Error {
  constructor() {
    super("SMSO nu a răspuns la timp");
  }
}

export async function sendSms(params: SendSmsParams): Promise<SmsResult> {
  const { telefon, profileId, statieId, clientId } = params;

  const apiKey = process.env.SMSO_API_KEY;
  if (!apiKey) {
    console.error("[SMS] SMSO_API_KEY lipsă din .env");
    return { success: false, error: "SMS neconfigurat pe platformă" };
  }

  // Textul care pleacă efectiv: fără diacritice / emoji (un singur „ă" trece tot
  // mesajul în Unicode și triplează costul). Segmentele se socotesc pe el.
  const analiza = analizeazaSms(params.mesaj);
  const mesaj = analiza.text;
  const segmente = analiza.segmente;
  if (!mesaj) {
    return { success: false, error: "Mesajul este gol după eliminarea caracterelor speciale." };
  }
  if (segmente > SMS_MAX_SEGMENTE) {
    return {
      success: false,
      segmente,
      error: `Mesajul este prea lung (${segmente} SMS-uri). Maxim ${SMS_MAX_SEGMENTE} SMS-uri / mesaj — scurtează textul.`,
    };
  }
  // Doar numere valide din țările acceptate (România, Moldova, UE / SEE, CH, UK),
  // verificat înainte de orice consum de credit.
  const tara = taraTelefon(telefon);
  if (!tara || !TARI_SMS.has(tara)) {
    return {
      success: false,
      segmente,
      error: "Numărul nu este valid sau nu este dintr-o țară acceptată pentru SMS (România, Moldova, UE, Elveția, Marea Britanie).",
    };
  }
  // Câte unități se consumă din SMS-urile incluse sau din credit.
  const unitati = unitatiFacturate(analiza);

  const supabase = createServiceClient();

  // Rândul din mesaje pentru o trimitere refuzată sau eșuată (doar cu statieId).
  const logEroare = async () => {
    if (statieId) {
      await logMesaj(supabase, {
        statie_id: statieId,
        client_id: clientId ?? null,
        telefon,
        mesaj,
        tip: "sms",
        directie: "trimis",
        status: "eroare",
      }, { segmente });
    }
  };

  // ── Verificare SMS disponibile: incluse în plan + credit cumpărat ──────
  // Conturile din trialul nou (migrația 012) nu au SMS-uri incluse cât sunt pe
  // planul "trial" — trimit doar din credit.
  const disp = await getSmsDisponibil(profileId, supabase);
  // Cât mai sunt SMS-uri incluse, mesajul se ia din ele (la capătul lunii un mesaj
  // de 2 segmente poate depăși limita cu 1). Altfel, doar din credit — integral.
  const dinCredit = disp.ramase <= 0;

  // Refuzul „fără SMS": aici, la citirea soldului, și la rezervarea de mai jos,
  // când o trimitere simultană a consumat deja creditul.
  const refuzFaraSms = async (credit: number): Promise<SmsResult> => {
    const msg =
      credit > 0 && credit < unitati
        ? `Credit SMS insuficient: mesajul are ${unitati} SMS-uri, iar contul mai are ${credit}.`
        : disp.trialFaraSms
          ? mesajFaraSms(disp.subscriptionStatus)
          : `Quota SMS epuizată (${disp.trimise}/${disp.limita} SMS/lună, ${credit} credite)`;
    await logEroare();
    return { success: false, quotaDepasita: true, trialFaraSms: disp.trialFaraSms, segmente, error: msg };
  };

  if (dinCredit && disp.credit < unitati) {
    return refuzFaraSms(disp.credit);
  }

  // ── Credit cumpărat: rezervat ÎNAINTE de trimitere ─────────────
  // Soldul de mai sus e doar citit: fără rezervare, trimiterile simultane ar
  // trece toate de verificare și ar pleca mai multe SMS-uri decât creditul.
  // Număr invalid: nu rezervăm nimic — eroarea de mai jos, ca până acum.
  let creditRezervat = false;
  if (dinCredit && telefonE164(telefon)) {
    const rezervare = await rezervaCreditSms(supabase, profileId, unitati);
    if (rezervare === "insuficient") {
      return refuzFaraSms(0);
    }
    if (rezervare === "eroare") {
      // Nu știm dacă mai e credit => nu trimitem.
      await logEroare();
      return { success: false, segmente, error: "Nu am putut verifica creditul SMS. Încearcă din nou." };
    }
    // "lipsa" (migrația 012 neaplicată): ordinea veche, creditul se scade după trimitere.
    creditRezervat = rezervare === "rezervat";
  }

  // ── Trimitere SMSO ─────────────────────────────────────────────
  let acceptat = false;
  try {
    const destinatar = telefonE164(telefon);
    if (!destinatar) {
      throw new Error(`Numar de telefon invalid: ${telefon}`);
    }

    const payload: Record<string, string | number> = {
      to: destinatar,
      body: mesaj,
      // A doua plasă de siguranță: SMSO înlocuiește orice caracter special rămas.
      remove_special_chars: 1,
    };
    const sender = process.env.SMSO_SENDER_NAME;
    if (sender) payload.sender = sender;

    let raspuns: { token: string | null; cost: number | null };
    let neconfirmat = false;
    try {
      raspuns = await trimiteLaSmso(apiKey, payload);
    } catch (err) {
      if (!(err instanceof SmsoNeconfirmat)) throw err;
      // Cererea a plecat, dar răspunsul nu a venit la timp: SMSO aproape sigur a
      // acceptat-o. O socotim trimisă (taxată, fără restituire) — tratată ca eșec,
      // reminderul ar fi regenerat și clientul ar primi mâine același SMS de două ori.
      console.warn(`[SMS] SMSO nu a răspuns în ${SMSO_TIMEOUT_MS / 1000}s — mesaj socotit trimis (neconfirmat), profile ${profileId}`);
      neconfirmat = true;
      raspuns = { token: null, cost: null };
    }
    // SMSO a acceptat mesajul: de aici SMS-ul se socotește trimis, iar creditul
    // rezervat nu se mai dă înapoi (nici dacă răspunsul nu se poate citi).
    acceptat = true;

    // ── Deduct quota sau credit ────────────────────────────────────
    if (dinCredit) {
      // Creditul rezervat e deja scăzut; fără rezervare (calea veche), acum.
      if (!creditRezervat) await scadeCreditSms(supabase, profileId, disp.credit, unitati);
    } else {
      await supabase.rpc("increment_sms_quota", { p_profile_id: profileId, p_count: unitati });
    }

    // ── Log în mesaje ──────────────────────────────────────────────
    if (statieId) {
      await logMesaj(supabase, {
        statie_id: statieId,
        client_id: clientId ?? null,
        telefon,
        mesaj,
        tip: "sms",
        directie: "trimis",
        status: "trimis",
      }, { segmente, cost_smso: raspuns.cost, smso_token: raspuns.token });
    }

    return {
      success: true,
      smso_id: raspuns.token ?? undefined,
      segmente,
      ...(neconfirmat ? { neconfirmat: true } : {}),
    };
  } catch (err) {
    // SMSO nu a acceptat mesajul (răspuns de eroare sau niciun răspuns): SMS-ul
    // nu a plecat, deci creditul rezervat se dă înapoi.
    if (creditRezervat && !acceptat) {
      await restituieCreditSms(supabase, profileId, unitati);
    }
    const smsoFaraCredit = err instanceof EroareSmso && err.status === 402;
    if (smsoFaraCredit) {
      console.error("[SMS] Contul SMSO al platformei nu mai are credit (402) — reîncarcă din app.smso.ro.");
    }
    const error = (err as Error).message;
    const tranzitoriu =
      err instanceof EroareSmso
        ? err.status === 409 || err.status === 429 || err.status >= 500
        : /fetch failed|network|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|socket/i.test(error);
    await logEroare();
    return {
      success: false,
      error,
      segmente,
      ...(smsoFaraCredit ? { smsoFaraCredit: true } : {}),
      ...(tranzitoriu && !smsoFaraCredit ? { tranzitoriu: true } : {}),
    };
  }
}

/**
 * Un POST la /send. La 409 (limita de mesaje pe minut a SMSO) reîncearcă o dată.
 * Întoarce responseToken-ul și transaction_cost (valoarea raportată de SMSO,
 * în unitatea SMSO — o păstrăm ca atare, pentru reconciliere).
 */
async function trimiteLaSmso(
  apiKey: string,
  payload: Record<string, string | number>
): Promise<{ token: string | null; cost: number | null }> {
  for (let incercare = 1; ; incercare++) {
    let response: Response;
    try {
      response = await fetch(SMSO_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Authorization": apiKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(SMSO_TIMEOUT_MS),
      });
    } catch (err) {
      const nume = (err as { name?: string })?.name;
      if (nume === "TimeoutError" || nume === "AbortError") throw new SmsoNeconfirmat();
      // Eroare de rețea înainte de răspuns (DNS, conexiune refuzată): nu a plecat.
      throw err;
    }

    if (response.ok) {
      const data = (await response.json().catch(() => null)) as
        | { responseToken?: unknown; transaction_cost?: unknown }
        | null;
      const token = typeof data?.responseToken === "string" ? data.responseToken : null;
      const cost = Number(data?.transaction_cost);
      return { token, cost: Number.isFinite(cost) ? cost : null };
    }

    const errText = await response.text().catch(() => "");
    if (response.status === 409 && incercare === 1) {
      await new Promise((r) => setTimeout(r, 1500));
      continue;
    }
    throw new EroareSmso(response.status, errText);
  }
}

type RandMesaj = {
  statie_id: string;
  client_id: string | null;
  telefon: string;
  mesaj: string;
  tip: "sms";
  directie: "trimis";
  status: "trimis" | "eroare";
};

/**
 * Inserează rândul din mesaje cu segmentele / costul / tokenul SMSO (migrația 015).
 * Dacă migrația nu e aplicată încă (coloanele lipsesc), inserează rândul ca înainte.
 */
async function logMesaj(
  supabase: Db,
  rand: RandMesaj,
  extra: { segmente?: number; cost_smso?: number | null; smso_token?: string | null }
) {
  const { error } = await supabase.from("mesaje").insert({ ...rand, ...extra });
  if (!error) return;
  if (error.code === "PGRST204" || error.code === "42703") {
    const { error: e2 } = await supabase.from("mesaje").insert(rand);
    if (e2) console.error("[SMS] Mesajul nu a putut fi salvat în istoric:", e2.message);
    return;
  }
  console.error("[SMS] Mesajul nu a putut fi salvat în istoric:", error.message);
}

type RezervareCredit = "rezervat" | "insuficient" | "lipsa" | "eroare";

/**
 * Rezervă creditul ATOMIC (consuma_credit_sms, migrația 012) ÎNAINTE de
 * trimitere, ca trimiterile simultane să nu poată trimite mai multe SMS-uri
 * decât creditul:
 *  - "rezervat": creditul e scăzut (se dă înapoi dacă SMS-ul nu pleacă);
 *  - "insuficient": o trimitere simultană a consumat creditul;
 *  - "lipsa": funcția nu există încă (migrație neaplicată / cache PostgREST vechi);
 *  - "eroare": nu știm dacă mai e credit, deci nu trimitem.
 */
async function rezervaCreditSms(supabase: Db, profileId: string, count: number): Promise<RezervareCredit> {
  try {
    const { data, error } = await supabase.rpc("consuma_credit_sms", {
      p_profile_id: profileId,
      p_count: count,
    });
    if (!error) return data === -1 ? "insuficient" : "rezervat";
    if (esteRpcLipsa(error)) return "lipsa";
    console.error(`[SMS] consuma_credit_sms a eșuat pentru profile ${profileId}:`, error.message);
  } catch (err) {
    console.error(`[SMS] consuma_credit_sms a eșuat pentru profile ${profileId}:`, err);
  }
  return "eroare";
}

/**
 * Dă înapoi creditul rezervat când SMS-ul NU a plecat (SMSO a răspuns cu eroare
 * sau nu a răspuns deloc). Nu aruncă: o restituire eșuată doar se loghează.
 */
async function restituieCreditSms(supabase: Db, profileId: string, count: number) {
  try {
    const { data, error } = await supabase.rpc("restituie_credit_sms", {
      p_profile_id: profileId,
      p_count: count,
    });
    if (error) {
      console.error(`[SMS] restituie_credit_sms a eșuat pentru profile ${profileId}:`, error.message);
    } else if (data === -1) {
      console.error(`[SMS] restituie_credit_sms: profilul ${profileId} nu există`);
    }
  } catch (err) {
    console.error(`[SMS] restituie_credit_sms a eșuat pentru profile ${profileId}:`, err);
  }
}

/**
 * Calea veche, fără rezervare: doar când consuma_credit_sms lipsea la rezervare
 * (migrația 012 neaplicată / cache PostgREST vechi). Creditul se scade DUPĂ ce
 * SMSO a acceptat mesajul, ca înainte: atomic dacă funcția a apărut între timp,
 * altfel citire-scriere.
 */
async function scadeCreditSms(supabase: Db, profileId: string, creditCitit: number, count: number) {
  const { data, error } = await supabase.rpc("consuma_credit_sms", {
    p_profile_id: profileId,
    p_count: count,
  });

  if (!error) {
    if (data === -1) {
      // Funcția a apărut abia după rezervare, iar o trimitere simultană a consumat
      // între timp creditul: SMS-ul acesta a plecat deja, fără scădere.
      console.warn(`[SMS] Credit insuficient la decontare pentru profile ${profileId} (trimiteri simultane)`);
    }
    return;
  }

  if (esteRpcLipsa(error)) {
    await supabase
      .from("profiles")
      .update({ sms_credit: Math.max(0, creditCitit - count) })
      .eq("id", profileId);
    return;
  }

  // Nu rescriem creditul „pe ghicite": am putea șterge o cumpărare abia creditată.
  console.error(`[SMS] consuma_credit_sms a eșuat pentru profile ${profileId}:`, error.message);
}

// Helper: obține profileId (owner_id) dintr-un statieId
export async function getProfileIdForStatie(statieId: string): Promise<string | null> {
  const supabase = createServiceClient();
  const { data } = await supabase
    .from("statii")
    .select("owner_id")
    .eq("id", statieId)
    .single();
  return data?.owner_id ?? null;
}

// Formatarea numerelor traieste in @/lib/phone (suporta orice tara, nu doar RO).

// Legacy — pentru backward compat
export async function sendSmsConfirmare(
  phone: string, date: string, time: string, station: string
): Promise<{ success: boolean; error?: string }> {
  return { success: false, error: "Folosește sendSms() cu profileId" };
}
export async function sendSmsAnulare(
  phone: string, date: string
): Promise<{ success: boolean; error?: string }> {
  return { success: false, error: "Folosește sendSms() cu profileId" };
}
