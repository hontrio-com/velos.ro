import type { Metadata } from "next";
import Link from "next/link";
import { RegisterForm } from "@/components/auth/register-form";
import { GoogleButton } from "@/components/auth/google-button";
import { AuthDivider } from "@/components/auth/auth-divider";
import { AuthCard } from "@/components/auth/auth-card";
import { ConsimtamantMarketing } from "@/components/consimtamant/consimtamant-marketing";
import { onboardingCuPlan, planPreselectat } from "@/lib/plan-ales";

export const metadata: Metadata = { title: "Cont nou" };

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  // Planul ales pe landing („Alege Basic / Pro”): preselectat în onboarding.
  const plan = planPreselectat((await searchParams).plan);

  return (
    <AuthCard>
      {/* Trial badge */}
      <div className="mb-5 rounded-xl px-4 py-3 flex items-center gap-3 border border-[#E5E7EB] bg-[#F9FAFB]">
        <div className="h-8 w-8 rounded-lg bg-[#1877F2]/10 flex items-center justify-center shrink-0">
          <span className="text-[#1877F2] text-xs font-bold">30</span>
        </div>
        <div>
          <p className="text-sm font-semibold text-[#111318]">Trial gratuit 30 de zile</p>
          <p className="text-xs text-[#6B7280]">Fără card bancar. SMS-urile se cumpără separat, doar când ai nevoie.</p>
        </div>
      </div>

      {/* Google */}
      <GoogleButton next={plan ? onboardingCuPlan(plan) : null} />

      <div className="my-5">
        <AuthDivider />
      </div>

      {/* Form */}
      <RegisterForm plan={plan} />

      <ConsimtamantMarketing />
      <p className="mt-6 text-center text-sm text-[#6B7280]">
        Ai deja cont?{" "}
        <Link href="/login" className="text-[#1877F2] font-medium hover:underline transition-colors">
          Autentifică-te
        </Link>
      </p>
    </AuthCard>
  );
}
