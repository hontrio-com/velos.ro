"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import {
  loginSchema,
  registerSchema,
  forgotPasswordSchema,
} from "@/lib/validations/auth";
import { sendBunVenitEmail, sendResetParolaEmail } from "@/lib/email";
import { createServiceClient } from "@/lib/supabase/service";
import { headers, cookies } from "next/headers";
import { sendMetaEvent } from "@/lib/meta-conversions";
import { clearImpersonareCookies } from "@/lib/impersonation";
import { destinatieDupaAutentificare } from "@/lib/destinatie-acces";
import { inLimita, ipClient, MESAJ_LIMITA } from "@/lib/limita-rata";

export async function loginAction(
  _prev: { error: string } | null,
  formData: FormData
): Promise<{ error: string } | null> {
  const supabase = await createClient();

  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  // Încercări de parole: cel mult 20 la 10 minute de pe un IP și 10 pe un email.
  const ip = await ipClient();
  const email = parsed.data.email.trim().toLowerCase();
  if (!(await inLimita(`login:ip:${ip}`, 600, 20)) || !(await inLimita(`login:email:${email}`, 600, 10))) {
    return { error: MESAJ_LIMITA };
  }

  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    return { error: "Email sau parolă incorectă" };
  }

  redirect(await destinatieDupaAutentificare(supabase));
}

export async function registerAction(
  _prev: { error: string } | null,
  formData: FormData
): Promise<{ error: string } | null> {
  const supabase = await createClient();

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

  // Conturi noi: cel mult 5 pe oră de pe același IP.
  if (!(await inLimita(`register:ip:${await ipClient()}`, 3600, 5))) {
    return { error: MESAJ_LIMITA };
  }

  const { error, data } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.full_name },
    },
  });

  if (error) {
    if (error.message.includes("already registered")) {
      return { error: "Există deja un cont cu acest email" };
    }
    console.error("[register]", error.message);
    return { error: "Contul nu a putut fi creat. Încearcă din nou peste câteva minute." };
  }

  await sendBunVenitEmail(parsed.data.email, parsed.data.full_name).catch(console.error);

  if (data.user) {
    const headersList = await headers();
    const cookieStore = await cookies();
    const userAgent = headersList.get("user-agent") ?? undefined;
    const fbc = cookieStore.get("_fbc")?.value;
    const fbp = cookieStore.get("_fbp")?.value;
    const nameParts = parsed.data.full_name.trim().split(/\s+/);
    const firstName = nameParts[0];
    const lastName = nameParts.slice(1).join(" ") || undefined;
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://velos.ro";
    const metaUser = { email: parsed.data.email, firstName, lastName, externalId: data.user.id, userAgent, fbc, fbp };

    await Promise.all([
      sendMetaEvent({ eventName: "CompleteRegistration", eventId: `reg_${data.user.id}`, sourceUrl: `${appUrl}/register`, user: metaUser }),
      sendMetaEvent({ eventName: "StartTrial", eventId: `trial_${data.user.id}`, sourceUrl: `${appUrl}/register`, user: metaUser }),
    ]).catch(console.error);
  }

  redirect("/onboarding");
}

export async function signInWithGoogleAction() {
  const supabase = await createClient();
  const { headers } = await import("next/headers");
  const headersList = await headers();
  const host = headersList.get("host") ?? "localhost:3000";
  const proto = host.includes("localhost") ? "http" : "https";
  const baseUrl = `${proto}://${host}`;

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${baseUrl}/auth/callback`,
      queryParams: { access_type: "offline", prompt: "consent" },
    },
  });

  if (error) return { error: error.message };
  if (data.url) redirect(data.url);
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
  const supabase = await createClient();

  const parsed = forgotPasswordSchema.safeParse({
    email: formData.get("email"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  // Același răspuns indiferent dacă emailul are cont (nu se pot afla conturile
  // existente), iar emailurile de resetare sunt limitate: 3 pe oră per adresă și
  // 10 pe oră per IP. Erorile rămân în jurnalul serverului.
  const email = parsed.data.email.trim().toLowerCase();
  if (!(await inLimita(`reset:ip:${await ipClient()}`, 3600, 10))) {
    return { error: MESAJ_LIMITA };
  }
  if (!(await inLimita(`reset:email:${email}`, 3600, 3))) {
    return { error: "", success: true };
  }

  const serviceSupabase = createServiceClient();

  const { data: profile } = await serviceSupabase
    .from("profiles")
    .select("full_name")
    .eq("email", email)
    .maybeSingle();
  if (!profile) return { error: "", success: true };

  // Linkul de resetare prin Admin API, ca emailul să plece prin Resend.
  const { data: linkData, error: linkError } = await serviceSupabase.auth.admin.generateLink({
    type: "recovery",
    email,
    options: {
      redirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/reset-password`,
    },
  });
  const resetUrl = (linkData as { properties?: { action_link?: string } } | null)?.properties?.action_link;
  if (linkError || !resetUrl) {
    console.error("[reset-parola] linkul nu a putut fi generat:", linkError?.message);
    return { error: "", success: true };
  }

  await sendResetParolaEmail(email, profile.full_name ?? email, resetUrl).catch((err) =>
    console.error("[reset-parola] emailul nu a plecat:", err)
  );

  return { error: "", success: true };
}
