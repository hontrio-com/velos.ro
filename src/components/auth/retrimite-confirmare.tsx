"use client";

import { useState, useTransition } from "react";
import { Loader2, MailCheck } from "lucide-react";
import { retrimiteConfirmareAction } from "@/lib/actions/auth";

/** Buton „Retrimite emailul de confirmare” (cont creat, adresă neconfirmată). */
export function RetrimiteConfirmare({ email }: { email: string }) {
  const [pending, startTransition] = useTransition();
  const [mesaj, setMesaj] = useState<{ ok: boolean; text: string } | null>(null);

  function retrimite() {
    setMesaj(null);
    startTransition(async () => {
      const r = await retrimiteConfirmareAction(email);
      setMesaj(
        r.ok
          ? { ok: true, text: "Dacă adresa are un cont neconfirmat, ți-am trimis un link nou. Verifică și folderul Spam." }
          : { ok: false, text: r.error }
      );
    });
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={retrimite}
        disabled={pending || !email}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1877F2] hover:underline disabled:opacity-60 disabled:no-underline"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <MailCheck className="h-4 w-4" aria-hidden />}
        Retrimite emailul de confirmare
      </button>
      {mesaj && (
        <p role="status" className={mesaj.ok ? "text-sm text-[#047857]" : "text-sm text-[#DC2626]"}>
          {mesaj.text}
        </p>
      )}
    </div>
  );
}
