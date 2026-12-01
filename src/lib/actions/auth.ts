"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import {
  loginSchema,
  registerSchema,
  forgotPasswordSchema,
} from "@/lib/validations/auth";
import { sendConfirmareEmail, sendResetParolaEmail } from "@/lib/email";
import { createServiceClient } from "@/lib/supabase/service";
import { headers, cookies } from "next/headers";
import { after } from "next/server";
import { COOKIE_CONSIMTAMANT, alegereDinCookie } from "@/lib/consimtamant";
import { sendMetaEvent } from "@/lib/meta-conversions";
import { clearImpersonareCookies } from "@/lib/impersonation";
import { destinatieDupaAutentificare } from "@/lib/destinatie-acces";
import { caleInternaSigura } from "@/lib/cale-sigura";
import { esteBotBlocat, MESAJ_BOT } from "@/lib/anti-bot";
import { onboardingCuPlan, planPreselectat } from "@/lib/plan-ales";
import { inLimita, ipClient, MESAJ_LIMITA } from "@/lib/limita-rata";
import { contDupaEmail, emailValid, normalizeazaEmail, trimiteBunVenitDacaAbiaConfirmat } from "@/lib/cont-email";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://www.velos.ro";
const MESAJ_CONT_EXISTENT = "Există deja un cont cu acest email. Autentifică-te sau folosește „Am uitat parola”.";

/**
 * Pentru un cont existent, NECONFIRMAT: linkul trimis pe adresă confirmă emailul și
 * cere alegerea parolei. Parola o stabilește astfel doar cine deține căsuța de email,
 * nu cine a început contul (care putea fi altcineva, cu o parolă știută de el).
 */
async function trimiteConfirmareCuAlegereParola(email: string, nume: string): Promise<void> {
  const { data: link, error } = await createServiceClient().auth.admin.generateLink({ type: "recovery", email });
  const tokenHash = link?.properties?.hashed_token;
  if (error || !tokenHash) {
    console.error("[confirmare] linkul nu a putut fi generat:", error?.message);
    return;
  }
  const url = `${APP_URL}/reset-password?type=recovery&token_hash=${encodeURIComponent(tokenHash)}`;
  try {
    const r = await sendConfirmareEmail(email, nume, url, { alegeParola: true });
    if (!r.success) console.error("[confirmare] emailul nu a plecat:", r.error);
  } catch (err) {
    console.error("[confirmare] emailul nu a plecat:", err);
  }
}

export async function loginAction(
  _prev: { error: string } | null,
  formData: FormData
): Promise<{ error: string; neconfirmat?: boolean } | null> {
  const supabase = await createClient();

  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  if (await esteBotBlocat("login")) return { error: MESAJ_BOT };

  // Încercări de parole: cel mult 20 la 10 minute de pe un IP și 10 pe un email.
  const ip = await ipClient();
  const email = normalizeazaEmail(parsed.data.email);
  if (!(await inLimita(`login:ip:${ip}`, 600, 20)) || !(await inLimita(`login:email:${email}`, 600, 10))) {
    return { error: MESAJ_LIMITA };
  }

  const { error } = await supabase.auth.signInWithPassword({ email, password: parsed.data.password });

  if (error) {
    if (error.code === "email_not_confirmed" || /not confirmed/i.test(error.message)) {
      return {
        error: "Adresa de email nu e confirmată încă. Deschide linkul din emailul de confirmare sau cere altul mai jos.",
        neconfirmat: true,
      };
    }
    return { error: "Email sau parolă incorectă" };
  }

  // Pagina cerută înainte de autentificare (sesiune expirată), doar dacă accesul nu
  // trimite oricum în altă parte (Abonament, Onboarding, Suspendat); proxy-ul
  // verifică apoi permisiunile pe pagina respectivă.
  const destinatie = await destinatieDupaAutentificare(supabase);
  const next = caleInternaSigura(formData.get("next") as string | null);
  redirect(destinatie === "/dashboard" && next ? next : destinatie);
}

export async function registerAction(
  _prev: { error: string } | null,
  formData: FormData
): Promise<{ error: string; confirmare?: string } | null> {
  const parsed = registerSchema.safeParse({
    full_name: formData.get("full_name"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirm_password: formData.get("confirm_password"),
    terms: formData.get("terms") === "on",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const email = normalizeazaEmail(parsed.data.email);
  const nume = parsed.data.full_name.trim();

  if (await esteBotBlocat("register")) return { error: MESAJ_BOT };

  // Conturi noi: cel mult 5 pe oră de pe același IP. Spre aceeași adresă pleacă cel
  // mult 3 emailuri pe oră (peste, același răspuns, fără email: nu se poate bombarda
  // o căsuță și nu se poate afla dacă adresa are cont).
  if (!(await inLimita(`register:ip:${await ipClient()}`, 3600, 5))) {
    return { error: MESAJ_LIMITA };
  }
  if (!(await inLimita(`register:email:${email}`, 3600, 3))) {
    return { error: "", confirmare: email };
  }

  // Adresa are deja un cont. Confirmat: autentificare. Neconfirmat: NU i se schimbă
  // parola și nu se emite alt link de confirmare (contul putea fi început de altcineva,
  // cu o parolă știută de el); linkul trimis confirmă adresa și cere alegerea parolei.
  const existent = await contDupaEmail(email);
  if (existent?.confirmat) return { error: MESAJ_CONT_EXISTENT };
  if (existent) {
    await trimiteConfirmareCuAlegereParola(email, nume);
    return { error: "", confirmare: email };
  }

  // Contul se creează NECONFIRMAT, iar linkul de confirmare pleacă prin Resend:
  // Supabase nu are SMTP propriu (emailurile lui sunt limitate la 2 pe oră).
  const { data: link, error } = await createServiceClient().auth.admin.generateLink({
    type: "signup",
    email,
    password: parsed.data.password,
    options: { data: { full_name: nume } },
  });

  if (error) {
    if (/already|registered|exists/i.test(error.message)) return { error: MESAJ_CONT_EXISTENT };
    console.error("[register]", error.message);
    return { error: "Contul nu a putut fi creat. Încearcă din nou peste câteva minute." };
  }
  const tokenHash = link.properties?.hashed_token;
  const contNou = link.user;
  if (!tokenHash || !contNou?.id) {
    console.error("[register] linkul de confirmare lipsește");
    return { error: "Contul nu a putut fi creat. Încearcă din nou peste câteva minute." };
  }

  // Plasă de siguranță: contul exista deja (creat între verificarea de mai sus și acum).
  // generateLink nu i-a schimbat parola; tratat ca orice cont existent.
  if (Date.now() - Date.parse(contNou.created_at) > 60_000) {
    if (contNou.email_confirmed_at) return { error: MESAJ_CONT_EXISTENT };
    await trimiteConfirmareCuAlegereParola(email, nume);
    return { error: "", confirmare: email };
  }

  // Planul ales pe landing merge prin link (și dacă emailul e deschis pe alt dispozitiv).
  const next = onboardingCuPlan(planPreselectat(formData.get("plan")));
  const confirmareUrl = `${APP_URL}/auth/callback?token_hash=${encodeURIComponent(tokenHash)}&type=signup&next=${encodeURIComponent(next)}`;
  try {
    const r = await sendConfirmareEmail(email, nume, confirmareUrl);
    if (!r.success) console.error("[register] emailul de confirmare nu a plecat:", r.error);
  } catch (err) {
    console.error("[register] emailul de confirmare nu a plecat:", err);
  }

  // Evenimentele de marketing (Meta) doar cu acordul dat în banner; momentul acordului
  // se păstrează pe profil (sendMetaEvent trimite doar pentru conturile cu acord).
  const cookieStore = await cookies();
  if (alegereDinCookie(cookieStore.get(COOKIE_CONSIMTAMANT)?.value) === "acceptat") {
    await createServiceClient()
      .from("profiles")
      .update({ consimtamant_marketing_la: new Date().toISOString() })
      .eq("id", contNou.id);

    const headersList = await headers();
    const userAgent = headersList.get("user-agent") ?? undefined;
    const fbc = cookieStore.get("_fbc")?.value;
    const fbp = cookieStore.get("_fbp")?.value;
    const nameParts = nume.split(/\s+/);
    const firstName = nameParts[0];
    const lastName = nameParts.slice(1).join(" ") || undefined;
    const userId = contNou.id;
    const metaUser = { email, firstName, lastName, externalId: userId, userAgent, fbc, fbp };

    after(() =>
      Promise.all([
        sendMetaEvent({ eventName: "CompleteRegistration", eventId: `reg_${userId}`, sourceUrl: `${APP_URL}/register`, user: metaUser }),
        sendMetaEvent({ eventName: "StartTrial", eventId: `trial_${userId}`, sourceUrl: `${APP_URL}/register`, user: metaUser }),
      ]).catch(console.error)
    );
  }

  return { error: "", confirmare: email };
}

/**
 * Retrimite confirmarea adresei (cont creat, neconfirmat). Linkul confirmă adresa și
 * cere alegerea parolei: altfel, oricine putea cere un link care loghează în contul
 * început de altcineva. Același răspuns indiferent dacă adresa are cont; cel mult 3
 * pe oră per adresă.
 */
export async function retrimiteConfirmareAction(emailBrut: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = typeof emailBrut === "string" ? normalizeazaEmail(emailBrut) : "";
  if (!emailValid(email)) return { ok: false, error: "Adresa de email nu e validă." };
  if (await esteBotBlocat("retrimite-confirmare")) return { ok: false, error: MESAJ_BOT };
  if (!(await inLimita(`confirmare:ip:${await ipClient()}`, 3600, 10))) return { ok: false, error: MESAJ_LIMITA };
  if (!(await inLimita(`confirmare:email:${email}`, 3600, 3))) return { ok: true };

  const cont = await contDupaEmail(email);
  if (!cont || cont.confirmat) return { ok: true };
  await trimiteConfirmareCuAlegereParola(email, cont.numeComplet ?? email);
  return { ok: true };
}

/**
 * Apelată de pagina de alegere a parolei după ce linkul a fost verificat: dacă adresa
 * tocmai a fost confirmată acolo (cont nou), pleacă emailul de bun venit (o dată).
 */
export async function bunVenitDupaConfirmareAction(): Promise<void> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) await trimiteBunVenitDacaAbiaConfirmat(user);
}

export async function logoutAction() {
  const supabase = await createClient();
  // Doar sesiunea din acest browser: un logout (inclusiv al adminului în timpul
  // impersonării) nu deconectează contul de pe celelalte dispozitive.
  await supabase.auth.signOut({ scope: "local" });
  // Și sesiunea de admin pusă deoparte la impersonare: altfel ar rămâne în browser.
  await clearImpersonareCookies();
  redirect("/login");
}

export async function forgotPasswordAction(
  _prev: { error: string; success?: boolean } | null,
  formData: FormData
): Promise<{ error: string; success?: boolean }> {
  const parsed = forgotPasswordSchema.safeParse({
    email: formData.get("email"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  // Același răspuns indiferent dacă emailul are cont (nu se pot afla conturile
  // existente), iar emailurile de resetare sunt limitate: 3 pe oră per adresă și
  // 10 pe oră per IP. Erorile rămân în jurnalul serverului.
  const email = normalizeazaEmail(parsed.data.email);
  if (await esteBotBlocat("resetare-parola")) return { error: MESAJ_BOT };
  if (!(await inLimita(`reset:ip:${await ipClient()}`, 3600, 10))) {
    return { error: MESAJ_LIMITA };
  }
  if (!(await inLimita(`reset:email:${email}`, 3600, 3))) {
    return { error: "", success: true };
  }

  const cont = await contDupaEmail(email);
  if (!cont) return { error: "", success: true };

  // Linkul de resetare prin Admin API, ca emailul să plece prin Resend. Pentru un
  // cont neconfirmat (ex. angajat invitat), linkul confirmă și adresa.
  const { data: linkData, error: linkError } = await createServiceClient().auth.admin.generateLink({
    type: "recovery",
    email,
    options: {
      redirectTo: `${APP_URL}/reset-password`,
    },
  });
  const resetUrl = (linkData as { properties?: { action_link?: string } } | null)?.properties?.action_link;
  if (linkError || !resetUrl) {
    console.error("[reset-parola] linkul nu a putut fi generat:", linkError?.message);
    return { error: "", success: true };
  }

  try {
    const r = await sendResetParolaEmail(email, cont.numeComplet ?? email, resetUrl);
    if (!r.success) console.error("[reset-parola] emailul nu a plecat:", r.error);
  } catch (err) {
    console.error("[reset-parola] emailul nu a plecat:", err);
  }

  return { error: "", success: true };
}
