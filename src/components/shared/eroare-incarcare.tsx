"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface EroareIncarcareProps {
  /** Ce nu s-a încărcat, la plural articulat: „programările”, „clienții”. */
  ce: string;
  onRetry: () => unknown;
  /** Varianta compactă, pentru taburi și panouri mici. */
  compact?: boolean;
  className?: string;
}

/**
 * Starea de eroare a unei liste: o cerere eșuată NU se afișează ca listă goală
 * („Nu există programări”), ca utilizatorul să nu creadă că datele au dispărut.
 */
export function EroareIncarcare({ ce, onRetry, compact, className }: EroareIncarcareProps) {
  const [reincearca, setReincearca] = useState(false);

  async function handleRetry() {
    setReincearca(true);
    try {
      await onRetry();
    } finally {
      setReincearca(false);
    }
  }

  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center text-center",
        compact ? "py-8" : "py-16",
        className
      )}
    >
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50">
        <AlertTriangle className="h-5 w-5 text-amber-600" aria-hidden />
      </div>
      <h3 className="mb-1 text-sm font-semibold text-[#111318]">Nu am putut încărca {ce}</h3>
      <p className="max-w-xs text-sm text-[#6B7280]">
        Verifică conexiunea la internet și încearcă din nou. Datele tale nu s-au pierdut.
      </p>
      <Button onClick={handleRetry} disabled={reincearca} variant="outline" size="sm" className="mt-4 gap-1.5">
        {reincearca ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        ) : (
          <RotateCcw className="h-3.5 w-3.5" aria-hidden />
        )}
        Reîncearcă
      </Button>
    </div>
  );
}

/**
 * Varianta pentru paginile randate pe server: „Reîncearcă” reîncarcă datele paginii
 * (router.refresh), fără o funcție primită de la server.
 */
export function EroareIncarcarePagina({ ce }: { ce: string }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  return (
    <EroareIncarcare
      ce={ce}
      onRetry={() =>
        new Promise<void>((resolve) => {
          startTransition(() => {
            router.refresh();
            resolve();
          });
        })
      }
    />
  );
}
