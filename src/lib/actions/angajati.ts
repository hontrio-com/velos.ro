"use server";

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { revalidatePath } from "next/cache";
import { sendAngajatInvitatieEmail } from "@/lib/email";
import type { Angajat, Permisiuni, ActionResult } from "@/lib/actions/angajati-types";
import { areAccesActiune, MESAJ_FARA_ACCES } from "@/lib/acces-actiune";
import { contDupaEmail, emailValid, normalizeazaEmail } from "@/lib/cont-email";
import { inLimita, MESAJ_LIMITA } from "@/lib/limita-rata";
import { mesajEroare } from "@/lib/mesaj-eroare";

// ─────────────────────────────────────────────────────────────────────────────
// Helpers (private)
// ─────────────────────────────────────────────────────────────────────────────

/** Returns the authenticated user or null */
async function getUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return user;
}

/**
 * Verifies that `userId` is the owner of `statieId`.
 * Uses service client to bypass RLS — purely a logic check.
 */
async function assertOwnsStatie(
  userId: string,
  statieId: string
): Promise<boolean> {
  const db = createServiceClient();
  const { data, error } = await db
    .from("statii")
    .select("id")
    .eq("id", statieId)
    .eq("owner_id", userId)
    .maybeSingle();
  return !error && !!data;
}

// ─────────────────────────────────────────────────────────────────────────────
// READ
// ─────────────────────────────────────────────────────────────────────────────

export async function getAngajatiAction(statieId: string): Promise<Angajat[]> {
  try {
    const user = await getUser();
    if (!user) return [];
    if (!(await areAccesActiune())) return [];

    const owns = await assertOwnsStatie(user.id, statieId);
    if (!owns) return [];

    const db = createServiceClient();
    const { data, error } = await db
      .from("angajati")
      .select(
        "id, statie_id, profile_id, nume, functie, telefon, email, activ, permisiuni, created_at"
      )
      .eq("statie_id", statieId)
      .order("activ", { ascending: false })
      .order("nume");

    if (error) {
      // Aruncată, nu înghițită: o listă goală ar arăta „Niciun angajat adăugat” (UX-11).
      console.error("[getAngajatiAction]", error.message);
      throw new Error("Lista de angajați nu a putut fi încărcată.");
    }

    return (data ?? []) as unknown as Angajat[];
  } catch (err) {
    console.error("[getAngajatiAction] catch:", err);
    throw err instanceof Error ? err : new Error("Lista de angajați nu a putut fi încărcată.");
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CREATE
// ─────────────────────────────────────────────────────────────────────────────

export async function createAngajatAction(
  statieId: string,
  payload: {
    nume: string;
    functie: string | null;
    telefon: string | null;
    email: string | null;
    activ: boolean;
  }
): Promise<ActionResult<{ id: string }>> {
  try {
    const user = await getUser();
    if (!user) return { success: false, error: "Neautentificat" };
    if (!(await areAccesActiune())) return { success: false, error: MESAJ_FARA_ACCES };

    const owns = await assertOwnsStatie(user.id, statieId);
    if (!owns) return { success: false, error: "Acces interzis" };

    const db = createServiceClient();
    const { data, error } = await db
      .from("angajati")
      .insert({
        statie_id: statieId,
        nume: payload.nume,
        functie: payload.functie,
        telefon: payload.telefon,
        email: payload.email,
        activ: payload.activ,
      } as never)
      .select("id")
      .single();

    if (error) return { success: false, error: mesajEroare(error, "angajati") };

    revalidatePath("/angajati");
    return { success: true, data: { id: data.id } };
  } catch (err) {
    console.error("[createAngajatAction] catch:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Eroare neașteptată",
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// UPDATE
// ─────────────────────────────────────────────────────────────────────────────

export async function updateAngajatAction(
  angajatId: string,
  statieId: string,
  payload: {
    nume: string;
    functie: string | null;
    telefon: string | null;
    email: string | null;
    activ: boolean;
    permisiuni?: Permisiuni;
  }
): Promise<ActionResult> {
  try {
    const user = await getUser();
    if (!user) return { success: false, error: "Neautentificat" };
    if (!(await areAccesActiune())) return { success: false, error: MESAJ_FARA_ACCES };

    const owns = await assertOwnsStatie(user.id, statieId);
    if (!owns) return { success: false, error: "Acces interzis" };

    const db = createServiceClient();
    const updateData: Record<string, unknown> = {
      nume: payload.nume,
      functie: payload.functie,
      telefon: payload.telefon,
      email: payload.email,
      activ: payload.activ,
      updated_at: new Date().toISOString(),
    };
    if (payload.permisiuni !== undefined) {
      updateData.permisiuni = payload.permisiuni;
    }

    const { error } = await db
      .from("angajati")
      .update(updateData as never)
      .eq("id", angajatId)
      .eq("statie_id", statieId);

    if (error) return { success: false, error: mesajEroare(error, "angajati") };

    revalidatePath("/angajati");
    return { success: true };
  } catch (err) {
    console.error("[updateAngajatAction] catch:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Eroare neașteptată",
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// TOGGLE ACTIV
// ─────────────────────────────────────────────────────────────────────────────

export async function toggleAngajatActivAction(
  angajatId: string,
  statieId: string,
  activ: boolean
): Promise<ActionResult> {
  try {
    const user = await getUser();
    if (!user) return { success: false, error: "Neautentificat" };
    if (!(await areAccesActiune())) return { success: false, error: MESAJ_FARA_ACCES };

    const owns = await assertOwnsStatie(user.id, statieId);
    if (!owns) return { success: false, error: "Acces interzis" };

    const db = createServiceClient();
    const { error } = await db
      .from("angajati")
      .update({ activ, updated_at: new Date().toISOString() } as never)
      .eq("id", angajatId)
      .eq("statie_id", statieId);

    if (error) return { success: false, error: mesajEroare(error, "angajati") };

    revalidatePath("/angajati");
    return { success: true };
  } catch (err) {
    console.error("[toggleAngajatActivAction] catch:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Eroare neașteptată",
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// DELETE ANGAJAT ROW
// ─────────────────────────────────────────────────────────────────────────────

export async function deleteAngajatAction(
  angajatId: string,
  statieId: string
): Promise<ActionResult> {
  try {
    const user = await getUser();
    if (!user) return { success: false, error: "Neautentificat" };
    if (!(await areAccesActiune())) return { success: false, error: MESAJ_FARA_ACCES };

    const owns = await assertOwnsStatie(user.id, statieId);
    if (!owns) return { success: false, error: "Acces interzis" };

    const db = createServiceClient();
    const { error } = await db
      .from("angajati")
      .delete()
      .eq("id", angajatId)
      .eq("statie_id", statieId);

    if (error) return { success: false, error: mesajEroare(error, "angajati") };

    revalidatePath("/angajati");
    return { success: true };
  } catch (err) {
    console.error("[deleteAngajatAction] catch:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Eroare neașteptată",
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CREATE CONT (auth.admin — creează user în auth + linkuiește cu angajat)
// ─────────────────────────────────────────────────────────────────────────────

const PERMISIUNI_LABEL: Record<keyof Permisiuni, string> = {
  programari: "Programări",
  clienti: "Clienți",
  vehicule: "Vehicule",
  rapoarte: "Rapoarte",
  remindere: "Remindere",
};

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://www.velos.ro";
const MESAJ_INVITATIE_NETRIMISA =
  "Contul a fost creat, dar emailul de invitație nu a plecat. Folosește „Retrimite invitația” din fișa angajatului.";

/** Trimite emailul de invitație (așteptat: e singura cale de acces a angajatului). */
async function trimiteEmailInvitatie(
  emailNorm: string,
  tokenInvitatie: string,
  numeAngajat: string,
  statieNume: string,
  permisiuni: Permisiuni
): Promise<boolean> {
  const linkParola = `${APP_URL}/reset-password?type=invite&token_hash=${encodeURIComponent(tokenInvitatie)}`;
  try {
    const r = await sendAngajatInvitatieEmail(emailNorm, {
      numeAngajat,
      numeStatie: statieNume,
      email: emailNorm,
      linkParola,
      permisiuni: (Object.keys(permisiuni) as (keyof Permisiuni)[])
        .filter((k) => permisiuni[k])
        .map((k) => PERMISIUNI_LABEL[k]),
    });
    if (!r.success) console.error("[invitatie angajat] emailul nu a plecat:", r.error);
    return r.success;
  } catch (err) {
    console.error("[invitatie angajat] emailul nu a plecat:", err);
    return false;
  }
}

export async function createContAngajatAction(
  angajatId: string,
  statieId: string,
  statieNume: string,
  numeAngajat: string,
  email: string,
  permisiuni: Permisiuni
): Promise<ActionResult> {
  try {
    const user = await getUser();
    if (!user) return { success: false, error: "Neautentificat" };
    if (!(await areAccesActiune())) return { success: false, error: MESAJ_FARA_ACCES };

    const owns = await assertOwnsStatie(user.id, statieId);
    if (!owns) return { success: false, error: "Acces interzis" };

    const emailNorm = normalizeazaEmail(email);
    if (!emailValid(emailNorm)) return { success: false, error: "Adresa de email nu e validă." };

    // Adresa are deja un cont (confirmat sau doar început de cineva): invitația nu-l
    // preia. Altfel contul altcuiva ar deveni angajatul acestei stații (și ar putea fi
    // apoi șters de aici).
    if (await contDupaEmail(emailNorm)) {
      return { success: false, error: "Există deja un cont cu acest email. Folosește altă adresă pentru angajat." };
    }

    const adminDb = createServiceClient();

    // 1. Contul se creează prin INVITAȚIE: fără parolă aleasă de proprietar și
    //    trimisă în clar pe email; angajatul își alege singur parola din link.
    const { data: invitatie, error: authError } = await adminDb.auth.admin.generateLink({
      type: "invite",
      email: emailNorm,
    });
    const tokenInvitatie = invitatie?.properties?.hashed_token;
    if (authError || !invitatie?.user || !tokenInvitatie) {
      console.error("[createContAngajatAction] invitatie:", authError?.message);
      const existent = /already|exist|registered/i.test(authError?.message ?? "");
      return {
        success: false,
        error: existent ? "Există deja un cont cu acest email." : "Contul nu a putut fi creat. Încearcă din nou.",
      };
    }

    // Plasă de siguranță: un cont existent (creat între verificare și acum) e întors
    // de invitație ca atare. Nu se atinge: fără profil rescris, fără ștergere.
    if (Date.now() - Date.parse(invitatie.user.created_at) > 60_000) {
      return { success: false, error: "Există deja un cont cu acest email. Folosește altă adresă pentru angajat." };
    }

    const newUserId = invitatie.user.id;

    // 2. Profilul contului nou
    const { error: profileError } = await adminDb
      .from("profiles")
      .upsert(
        {
          id: newUserId,
          email: emailNorm,
          full_name: numeAngajat,
          role: "angajat",
          owner_profile_id: user.id,
          onboarding_completed: true,
          plan: "trial",
          subscription_status: "active",
          trial_expires_at: new Date(
            Date.now() + 10 * 365 * 24 * 60 * 60 * 1000
          ).toISOString(),
        } as never,
        { onConflict: "id" }
      );

    if (profileError) {
      // Rollback: contul tocmai creat de invitație
      await adminDb.auth.admin.deleteUser(newUserId).catch(console.error);
      return { success: false, error: profileError.message };
    }

    // 3. Linkuiește angajatul cu noul cont
    const { error: linkError } = await adminDb
      .from("angajati")
      .update({
        profile_id: newUserId,
        email: emailNorm,
        permisiuni,
        updated_at: new Date().toISOString(),
      } as never)
      .eq("id", angajatId)
      .eq("statie_id", statieId);

    if (linkError) {
      await adminDb.auth.admin.deleteUser(newUserId).catch(console.error);
      return { success: false, error: linkError.message };
    }

    // 4. Emailul de invitație: singura cale de acces a angajatului, deci așteptat.
    const trimis = await trimiteEmailInvitatie(emailNorm, tokenInvitatie, numeAngajat, statieNume, permisiuni);

    revalidatePath("/angajati");
    return trimis ? { success: true } : { success: true, avertisment: MESAJ_INVITATIE_NETRIMISA };
  } catch (err) {
    console.error("[createContAngajatAction] catch:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Eroare neașteptată",
    };
  }
}

/**
 * Retrimite invitația unui angajat care nu și-a activat încă contul (link expirat,
 * email pierdut). Linkul nou îl anulează pe cel vechi. Cel mult 5 pe oră per angajat.
 */
export async function retrimiteInvitatieAngajatAction(
  angajatId: string,
  statieId: string
): Promise<ActionResult> {
  try {
    const user = await getUser();
    if (!user) return { success: false, error: "Neautentificat" };
    if (!(await areAccesActiune())) return { success: false, error: MESAJ_FARA_ACCES };
    if (!(await assertOwnsStatie(user.id, statieId))) return { success: false, error: "Acces interzis" };

    const adminDb = createServiceClient();
    const { data: angajat } = await adminDb
      .from("angajati")
      .select("profile_id, nume, permisiuni")
      .eq("id", angajatId)
      .eq("statie_id", statieId)
      .maybeSingle();
    if (!angajat?.profile_id) return { success: false, error: "Angajatul nu are cont de acces." };

    const { data: cont } = await adminDb.auth.admin.getUserById(angajat.profile_id);
    const emailCont = cont?.user?.email;
    if (!cont?.user || !emailCont) return { success: false, error: "Contul angajatului nu a fost găsit." };
    if (cont.user.email_confirmed_at) {
      return {
        success: false,
        error: "Angajatul și-a activat deja contul. Dacă și-a uitat parola, o poate reseta din „Am uitat parola”.",
      };
    }
    if (!(await inLimita(`invitatie:${angajatId}`, 3600, 5))) return { success: false, error: MESAJ_LIMITA };

    const { data: invitatie, error } = await adminDb.auth.admin.generateLink({ type: "invite", email: emailCont });
    const tokenInvitatie = invitatie?.properties?.hashed_token;
    if (error || !tokenInvitatie || invitatie.user?.id !== angajat.profile_id) {
      console.error("[retrimiteInvitatie]", error?.message);
      return { success: false, error: "Invitația nu a putut fi generată. Încearcă din nou." };
    }

    const { data: statie } = await adminDb.from("statii").select("nume").eq("id", statieId).maybeSingle();
    const trimis = await trimiteEmailInvitatie(
      emailCont,
      tokenInvitatie,
      angajat.nume,
      statie?.nume ?? "",
      (angajat.permisiuni ?? {}) as Permisiuni
    );
    return trimis ? { success: true } : { success: false, error: "Emailul nu a putut fi trimis. Încearcă din nou." };
  } catch (err) {
    console.error("[retrimiteInvitatieAngajatAction]", err);
    return { success: false, error: "Eroare neașteptată" };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// DELETE CONT (auth.admin — șterge userul din auth)
// ─────────────────────────────────────────────────────────────────────────────

export async function deleteContAngajatAction(
  profileId: string,
  statieId: string
): Promise<ActionResult> {
  try {
    const user = await getUser();
    if (!user) return { success: false, error: "Neautentificat" };
    if (!(await areAccesActiune())) return { success: false, error: MESAJ_FARA_ACCES };

    const owns = await assertOwnsStatie(user.id, statieId);
    if (!owns) return { success: false, error: "Acces interzis" };

    const adminDb = createServiceClient();

    // Contul sters trebuie sa fie chiar al unui angajat al acestei statii.
    // Fara verificarea asta, orice proprietar putea trimite un profileId arbitrar
    // (de exemplu owner_id-ul altei statii) si stergea contul acelui utilizator,
    // cu tot ce atarna de el prin CASCADE: statii, clienti, vehicule, programari.
    const { data: angajat } = await adminDb
      .from("angajati")
      .select("id")
      .eq("profile_id", profileId)
      .eq("statie_id", statieId)
      .maybeSingle();

    if (!angajat) {
      return { success: false, error: "Contul nu aparține unui angajat al acestei stații" };
    }

    // Șterge din auth (profilul se șterge prin CASCADE din trigger)
    const { error: authErr } = await adminDb.auth.admin.deleteUser(profileId);
    if (authErr) return { success: false, error: authErr.message };

    // Delinkeaza angajatul
    const { error: unlinkErr } = await adminDb
      .from("angajati")
      .update({
        profile_id: null,
        permisiuni: null,
        updated_at: new Date().toISOString(),
      } as never)
      .eq("profile_id", profileId);

    if (unlinkErr) {
      console.error("[deleteContAngajatAction] unlink error:", unlinkErr.message);
      // Nu e fatal — userul e deja șters din auth
    }

    revalidatePath("/angajati");
    return { success: true };
  } catch (err) {
    console.error("[deleteContAngajatAction] catch:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Eroare neașteptată",
    };
  }
}
