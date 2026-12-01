import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { trimiteBunVenitDacaAbiaConfirmat } from "@/lib/cont-email";
import { caleInternaSigura, COOKIE_NEXT } from "@/lib/cale-sigura";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const tip = searchParams.get("type");
  // Doar o cale din aplicație: „@evil.com" (=> https://www.velos.ro@evil.com),
  // „//evil.com" sau „/\evil.com" ar trimite utilizatorul pe alt domeniu.
  // Autentificarea cu Google aduce pagina cerută în cookie (adresa de revenire OAuth
  // e fixă); linkurile din email, ca parametru.
  const cookieNext = request.cookies.get(COOKIE_NEXT)?.value;
  const next =
    caleInternaSigura(searchParams.get("next")) ??
    // Next decodează deja valorile cookie-urilor (o a doua decodare putea arunca, 500).
    (code && cookieNext ? caleInternaSigura(cookieNext) : null) ??
    "/dashboard";

  if (code) {
    const response = NextResponse.redirect(`${origin}${next}`);
    if (cookieNext) response.cookies.set(COOKIE_NEXT, "", { maxAge: 0, path: "/" });

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options)
            );
          },
        },
      }
    );

    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // Cont nou (prima autentificare cu Google): emailul de bun venit, o singură dată.
      if (data?.user) await trimiteBunVenitDacaAbiaConfirmat(data.user);
      return response;
    }
    return NextResponse.redirect(`${origin}/login`);
  }

  // Link-uri de email verificate pe server (confirmare cont, invitatie, magic link):
  // vin cu token_hash + type, nu cu ?code. Inainte cadeau tacut pe /login.
  if (tokenHash && tip) {
    if (tip === "recovery") {
      return NextResponse.redirect(`${origin}/reset-password?token_hash=${tokenHash}`);
    }

    const response = NextResponse.redirect(`${origin}${next}`);
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options)
            );
          },
        },
      }
    );

    const { data: verificat, error } = await supabase.auth.verifyOtp({
      type: tip as "magiclink" | "signup" | "invite" | "email_change",
      token_hash: tokenHash,
    });

    if (!error) {
      // Adresa abia confirmată (cont nou): emailul de bun venit, o singură dată.
      if (verificat?.user) await trimiteBunVenitDacaAbiaConfirmat(verificat.user);
      return response;
    }
    return NextResponse.redirect(`${origin}/login?error=link_invalid`);
  }

  return NextResponse.redirect(`${origin}/login?error=no_code`);
}
