"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Codul TOTP pentru zona de admin (după login sau după 12 ore de la ultima verificare). */
export function MfaVerificare() {
  const router = useRouter();
  const [cod, setCod] = useState("");
  const [eroare, setEroare] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setEroare(null);
    startTransition(async () => {
      const supabase = createClient();
      const { data: factori, error: eroareFactori } = await supabase.auth.mfa.listFactors();
      const factor = factori?.totp?.find((f) => f.status === "verified");
      if (eroareFactori || !factor) {
        setEroare("Nu am găsit aplicația de autentificare a contului. Reîncarcă pagina.");
        return;
      }
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: cod.trim() });
      if (error) {
        setEroare("Cod greșit sau expirat. Introdu codul nou din aplicație.");
        setCod("");
        return;
      }
      router.replace("/admin");
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#1877F2]" aria-hidden />
          <h1 className="text-2xl font-bold text-[#111318]">Verificare în doi pași</h1>
        </div>
        <p className="text-sm text-[#4B5563]">
          Introdu codul de 6 cifre din aplicația de autentificare (Google Authenticator, Microsoft Authenticator,
          1Password etc.).
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="cod-mfa">Cod din aplicație</Label>
        <Input
          id="cod-mfa"
          name="cod"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          value={cod}
          onChange={(e) => setCod(e.target.value.replace(/\D/g, ""))}
          autoFocus
          className="text-base tracking-[0.4em]"
          aria-invalid={!!eroare}
          aria-describedby={eroare ? "cod-mfa-eroare" : undefined}
        />
      </div>
      {eroare && (
        <p id="cod-mfa-eroare" role="alert" className="text-sm text-[#DC2626]">
          {eroare}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={pending || cod.length !== 6}>
        {pending && <Loader2 className="animate-spin" />}
        Verifică
      </Button>
    </form>
  );
}
