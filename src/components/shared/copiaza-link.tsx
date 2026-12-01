"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/** Buton care copiază un link (ex. pagina publică a stației) în clipboard. */
export function CopiazaLink({
  url,
  eticheta = "Copiază linkul",
  className,
}: {
  url: string;
  eticheta?: string;
  className?: string;
}) {
  const [copiat, setCopiat] = useState(false);

  async function copiaza() {
    try {
      await navigator.clipboard.writeText(url);
      setCopiat(true);
      toast.success("Linkul a fost copiat");
      setTimeout(() => setCopiat(false), 2000);
    } catch {
      // Clipboard indisponibil (browser vechi, pagină fără HTTPS): linkul rămâne vizibil.
      toast.error(`Linkul nu a putut fi copiat automat: ${url}`);
    }
  }

  return (
    <button
      type="button"
      onClick={copiaza}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-[#374151] shadow-sm transition-colors hover:bg-[#F9FAFB]",
        className
      )}
    >
      {copiat ? <Check className="h-3.5 w-3.5 text-[#16A34A]" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
      <span aria-live="polite">{copiat ? "Copiat" : eticheta}</span>
    </button>
  );
}
