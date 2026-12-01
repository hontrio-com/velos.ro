"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Building2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { COOKIE_ASCUNDE_BANNER_FACTURARE } from "@/lib/validare-facturare";

const ZILE_ASCUNS = 7;

/** „Adaugă CUI-ul firmei": facturile se emit automat pe firmă, cu datele de la ANAF. */
export function BannerDateFacturare({ facturiBlocate }: { facturiBlocate: number }) {
  const pathname = usePathname();
  const [ascuns, setAscuns] = useState(false);

  // Pe pagina Abonament e chiar formularul.
  if (ascuns || pathname.startsWith("/setari/abonament")) return null;

  const urgent = facturiBlocate > 0;

  function ascunde() {
    document.cookie = `${COOKIE_ASCUNDE_BANNER_FACTURARE}=1; Max-Age=${ZILE_ASCUNS * 86400}; Path=/; SameSite=Lax`;
    setAscuns(true);
  }

  return (
    <div
      className={cn(
        "mb-4 rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3",
        urgent ? "bg-[#FFFBEB] border-[#FDE68A]" : "bg-[#EFF6FF] border-[#BFDBFE]"
      )}
    >
      <div className="flex items-start gap-3 flex-1">
        <Building2 className={cn("h-4 w-4 shrink-0 mt-0.5", urgent ? "text-[#B45309]" : "text-[#1877F2]")} />
        <p className={cn("text-sm", urgent ? "text-[#92400E]" : "text-[#1E3A8A]")}>
          {urgent
            ? `${
                facturiBlocate === 1
                  ? "Factura pentru plata ta nu poate fi emisă"
                  : `${facturiBlocate} facturi pentru plățile tale nu pot fi emise`
              }: lipsesc datele firmei. Introdu CUI-ul și preluăm restul de la ANAF.`
            : "Introdu CUI-ul firmei ca să-ți emitem facturile automat, pe firmă. Restul datelor le preluăm de la ANAF."}
        </p>
      </div>
      <div className="flex items-center gap-2 pl-7 sm:pl-0 sm:shrink-0">
        <Link
          href="/setari/abonament#date-facturare"
          className={cn(
            "inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-colors",
            urgent ? "bg-[#D97706] hover:bg-[#B45309]" : "bg-[#1877F2] hover:bg-[#1565D8]"
          )}
        >
          Adaugă CUI-ul
        </Link>
        {!urgent && (
          <button
            type="button"
            onClick={ascunde}
            aria-label={`Ascunde ${ZILE_ASCUNS} zile`}
            title={`Ascunde ${ZILE_ASCUNS} zile`}
            className="p-1 rounded-md text-[#6B7280] hover:bg-white/70 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
