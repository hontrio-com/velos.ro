import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/auth/login-form";
import { GoogleButton } from "@/components/auth/google-button";
import { AuthDivider } from "@/components/auth/auth-divider";
import { AuthCard } from "@/components/auth/auth-card";
import { caleInternaSigura } from "@/lib/cale-sigura";

export const metadata: Metadata = {
  title: "Autentificare",
};

// Erori trimise de /auth/callback: linkul din email a fost deja folosit (ex. deschis
// întâi de un filtru antivirus al căsuței) sau a expirat.
const MESAJE_EROARE: Record<string, string> = {
  link_invalid:
    "Linkul din email a fost deja folosit sau a expirat. Dacă ți-ai confirmat deja adresa, autentifică-te mai jos; altfel, autentifică-te și cere un link nou.",
  no_code: "Autentificarea nu a putut fi finalizată. Încearcă din nou.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { error, next: nextCerut } = await searchParams;
  const mesajEroare = typeof error === "string" ? MESAJE_EROARE[error] : undefined;
  // Pagina cerută înainte de expirarea sesiunii (setată de proxy).
  const next = caleInternaSigura(typeof nextCerut === "string" ? nextCerut : null);

  return (
    <AuthCard>
      {mesajEroare && (
        <p
          role="alert"
          className="mb-5 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-3 text-sm text-[#92400E]"
        >
          {mesajEroare}
        </p>
      )}

      {/* Google */}
      <GoogleButton next={next} />

      {/* Divider */}
      <div className="my-5">
        <AuthDivider />
      </div>

      {/* Form */}
      <LoginForm next={next} />

      {/* Footer link */}
      <p className="mt-6 text-center text-sm text-[#6B7280]">
        Nu ai cont?{" "}
        <Link
          href="/register"
          className="text-[#1877F2] font-medium hover:underline transition-colors"
        >
          Creează unul
        </Link>
      </p>
    </AuthCard>
  );
}
