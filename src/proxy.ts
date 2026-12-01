import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { caleInternaSigura } from "@/lib/cale-sigura";
import { IMPERSONARE_COOKIE, idSesiune, parseImpersonareCookie } from "@/lib/impersonation-shared";
import { jurnalizeazaActiuneImpersonare } from "@/lib/jurnal-impersonare";
import { decizieAcces, esteRutaAdmin, esteRutaDashboard, type StareAcces } from "@/lib/acces-rute";

const protectedRoutes = [
  "/dashboard",
  "/programari",
  "/clienti",
  "/vehicule",
  "/remindere",
  "/mesaje",
  "/rapoarte",
  "/setari",
  "/calendar",
  "/smart-page",
  "/admin",
  "/onboarding",
];

const authRoutes = ["/login", "/register", "/forgot-password"];

/** Rutele care au nevoie de sesiune: aplicația, autentificarea și paginile de stare a contului. */
function esteRutaAplicatie(cale: string): boolean {
  return (
    esteRutaDashboard(cale) ||
    esteRutaAdmin(cale) ||
    protectedRoutes.some((r) => cale.startsWith(r)) ||
    authRoutes.some((r) => cale.startsWith(r)) ||
    cale.startsWith("/mfa") ||
    cale.startsWith("/abonament-expirat") ||
    cale.startsWith("/suspendat")
  );
}

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  // Paginile publice (prima pagină, paginile legale, paginile stațiilor): nicio
  // cerere la Supabase — înainte, fiecare vizită pe ele aștepta Auth.
  if (!esteRutaAplicatie(request.nextUrl.pathname)) return NextResponse.next();

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Tokenul verificat local (chei ES256, JWKS ținut în memorie): fără drum la Auth la
  // fiecare cerere. getClaims reîmprospătează sesiunea expirată, ca getUser.
  const { data: dateClaims } = await supabase.auth.getClaims();
  const userId = (dateClaims?.claims?.sub as string | undefined) ?? null;

  const { pathname } = request.nextUrl;

  // Impersonare expirată → ieșire forțată, restaurând sesiunea de admin.
  const impersonare = parseImpersonareCookie(request.cookies.get(IMPERSONARE_COOKIE)?.value);
  if (impersonare && Date.now() > impersonare.expires_at) {
    return NextResponse.redirect(new URL("/api/admin/impersonare/stop", request.url));
  }

  // În impersonare, fiecare acțiune server a adminului în contul clientului intră în
  // jurnalul de audit (pagina + acțiunea) — doar din sesiunea deschisă la pornire.
  // În fundal: răspunsul nu așteaptă scrierea.
  const actiuneServer = request.method === "POST" ? request.headers.get("next-action") : null;
  if (impersonare && userId && actiuneServer) {
    const { data: { session } } = await supabase.auth.getSession();
    if (idSesiune(session?.access_token) === impersonare.session_id) {
      event.waitUntil(jurnalizeazaActiuneImpersonare(impersonare, userId, pathname, actiuneServer));
    }
  }

  // Redirect care păstrează cookie-urile de sesiune reîmprospătate mai sus.
  const redirectCatre = (cale: string) => {
    const r = NextResponse.redirect(new URL(cale, request.url));
    response.cookies.getAll().forEach((c) => r.cookies.set(c));
    return r;
  };

  if (!userId && (protectedRoutes.some((r) => pathname.startsWith(r)) || esteRutaDashboard(pathname))) {
    // Sesiune expirată: după autentificare, înapoi la pagina cerută (nu la Dashboard).
    const cerut = pathname === "/dashboard" ? null : caleInternaSigura(pathname + request.nextUrl.search);
    return redirectCatre(cerut ? `/login?next=${encodeURIComponent(cerut)}` : "/login");
  }

  if (userId && authRoutes.some((r) => pathname.startsWith(r))) {
    return redirectCatre("/dashboard");
  }

  // Accesul pe rute (admin, plan valabil, suspendare, permisiuni de angajat) se
  // decide la FIECARE cerere — pagini, navigări RSC, acțiuni server. Layout-urile
  // nu se re-execută la navigarea în aplicație, deci nu pot fi bariera.
  if (userId && (esteRutaAdmin(pathname) || esteRutaDashboard(pathname))) {
    const { data: stare, error } = await supabase.rpc("stare_acces");
    if (error) console.error("[proxy] stare_acces:", error.message);
    const decizie = decizieAcces(pathname, error ? null : ((stare ?? null) as StareAcces | null));
    if (decizie.tip === "deconectare") {
      await supabase.auth.signOut();
      return redirectCatre("/login");
    }
    if (decizie.tip === "redirect" && decizie.catre !== pathname) {
      return redirectCatre(decizie.catre);
    }
  }

  // Pathname-ul trebuie sa ajunga in headerele CERERII, ca sa fie citibil cu
  // headers() in layout-uri; setat pe raspuns (cum era) nu ajunge niciodata la
  // componente, iar verificarea permisiunilor de angajat ramanea fara efect.
  const antete = new Headers(request.headers);
  antete.set("x-pathname", pathname);

  const raspunsFinal = NextResponse.next({ request: { headers: antete } });
  response.cookies.getAll().forEach((c) => raspunsFinal.cookies.set(c));
  raspunsFinal.headers.set("x-pathname", pathname);
  return raspunsFinal;
}

export const config = {
  matcher: [
    // Fără fișiere statice (orice cale cu extensie) și rutele care nu au nevoie de sesiune.
    "/((?!_next/static|_next/image|favicon.ico|api/|booking/|auth/|.*\\..*).*)",
  ],
};
