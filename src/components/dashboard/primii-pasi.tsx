"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { CheckCircle2, Circle, ChevronRight, X } from "lucide-react";

export interface PasConfigurare {
  cheie: string;
  titlu: string;
  descriere: string;
  href: string;
  gata: boolean;
}

const cheieAscuns = (statieId: string) => `velos_primii_pasi_ascuns_${statieId}`;
const EVENIMENT = "velos-primii-pasi";

function abonare(anunta: () => void) {
  window.addEventListener("storage", anunta);
  window.addEventListener(EVENIMENT, anunta);
  return () => {
    window.removeEventListener("storage", anunta);
    window.removeEventListener(EVENIMENT, anunta);
  };
}

/**
 * „Primii pași” pentru o stație nouă (UX-16): ce mai e de configurat, cu progres. Dispare
 * când toți pașii sunt gata; proprietarul o poate ascunde (memorat în acest browser).
 */
export function PrimiiPasi({ statieId, pasi }: { statieId: string; pasi: PasConfigurare[] }) {
  const ascuns = useSyncExternalStore(
    abonare,
    () => window.localStorage.getItem(cheieAscuns(statieId)) === "1",
    () => false
  );
  const gata = pasi.filter((p) => p.gata).length;
  if (ascuns || gata === pasi.length) return null;

  function ascunde() {
    window.localStorage.setItem(cheieAscuns(statieId), "1");
    window.dispatchEvent(new Event(EVENIMENT));
  }

  return (
    <section aria-labelledby="primii-pasi-titlu" className="rounded-xl border border-[#E5E7EB] bg-white p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 id="primii-pasi-titlu" className="text-base font-semibold text-[#111318]">
            Primii pași
          </h2>
          <p className="mt-0.5 text-xs text-[#6B7280]">
            {gata} din {pasi.length} gata · câteva minute până când stația e pregătită de programări
          </p>
        </div>
        <button
          type="button"
          onClick={ascunde}
          aria-label="Ascunde lista „Primii pași”"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4F6]"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <div
        className="mb-3 h-1.5 overflow-hidden rounded-full bg-[#F3F4F6]"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={pasi.length}
        aria-valuenow={gata}
        aria-label="Progresul configurării"
      >
        <div className="h-full rounded-full bg-[#16A34A]" style={{ width: `${(gata / pasi.length) * 100}%` }} />
      </div>
      <ol className="divide-y divide-[#F3F4F6]">
        {pasi.map((p) => (
          <li key={p.cheie}>
            <Link
              href={p.href}
              className="flex items-center gap-3 rounded-lg py-2.5 pr-1 transition-colors hover:bg-[#F9FAFB]"
            >
              {p.gata ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[#16A34A]" aria-label="Gata" />
              ) : (
                <Circle className="h-5 w-5 shrink-0 text-[#D1D5DB]" aria-label="De făcut" />
              )}
              <span className="min-w-0 flex-1">
                <span className={`block text-sm font-medium ${p.gata ? "text-[#6B7280] line-through" : "text-[#111318]"}`}>
                  {p.titlu}
                </span>
                {!p.gata && <span className="block text-xs text-[#6B7280]">{p.descriere}</span>}
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-[#6B7280]" aria-hidden />
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
