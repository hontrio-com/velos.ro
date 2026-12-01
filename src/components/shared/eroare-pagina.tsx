"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCw } from "lucide-react";

/**
 * Ecranul afișat când o pagină a aplicației nu se poate încărca (în loc de o listă
 * goală sau de un ecran alb). Codul de referință (digest) leagă raportarea de jurnalul
 * serverului, fără să expună detalii tehnice.
 */
export function EroarePagina({
  error,
  retry,
  inapoi = { href: "/dashboard", eticheta: "Înapoi la panou" },
}: {
  error: unknown;
  retry: () => void;
  inapoi?: { href: string; eticheta: string };
}) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;

  useEffect(() => {
    console.error("[eroare pagina]", error);
  }, [error]);

  return (
    <div className="flex min-h-[50vh] items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-6 text-center space-y-4" role="alert">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50">
          <AlertTriangle className="h-6 w-6 text-amber-600" aria-hidden />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-[#111318]">Pagina nu s-a putut încărca</h2>
          <p className="text-sm text-[#4B5563]">
            A apărut o problemă temporară. Încearcă din nou; dacă se repetă, scrie-ne din pagina Ajutor.
          </p>
          {digest && <p className="text-xs text-[#6B7280]">Cod de referință: {digest}</p>}
        </div>
        <div className="flex flex-col sm:flex-row gap-2 justify-center">
          <button
            type="button"
            onClick={() => retry()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1877F2] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1260C7]"
          >
            <RotateCw className="h-4 w-4" aria-hidden />
            Încearcă din nou
          </button>
          <Link
            href={inapoi.href}
            className="inline-flex items-center justify-center rounded-xl border border-[#E5E7EB] px-4 py-2.5 text-sm font-semibold text-[#111318] hover:bg-[#F9FAFB]"
          >
            {inapoi.eticheta}
          </Link>
        </div>
      </div>
    </div>
  );
}
