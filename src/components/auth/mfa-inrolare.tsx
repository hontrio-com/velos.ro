"use client";

import { useEffect, useState, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Loader2, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface FactorNou {
  id: string;
  qr: string;
  secret: string;
}

/** Prima configurare a verificării în doi pași (TOTP) pentru un cont de admin. */
export function MfaInrolare() {
  const router = useRouter();
  const [factor, setFactor] = useState<FactorNou | null>(null);
  const [eroareStart, setEroareStart] = useState<string | null>(null);
  const [cod, setCod] = useState("");
  const [eroare, setEroare] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let anulat = false;
    (async () => {
      const supabase = createClient();
      // listFactors citește contul de pe server: dacă factorul a fost deja activat (ex. de
      // pe alt dispozitiv), aici nu mai e nimic de configurat — doar de introdus codul.
      const { data: lista } = await supabase.auth.mfa.listFactors();
      if ((lista?.all ?? []).some((f) => f.factor_type === "totp" && f.status === "verified")) {
        if (!anulat) router.replace("/mfa");
        return;
      }
      // Un factor rămas neverificat de la o încercare anterioară blochează o înrolare nouă.
      for (const f of lista?.all ?? []) {
        if (f.factor_type === "totp" && f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `Velos admin ${new Date().toISOString().slice(0, 10)}`,
      });
      if (anulat) return;
      if (error || !data) {
        setEroareStart("Nu am putut porni configurarea. Reîncarcă pagina.");
        return;
      }
      setFactor({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    })();
    return () => {
      anulat = true;
    };
  }, [router]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!factor) return;
    setEroare(null);
    startTransition(async () => {
      const { error } = await createClient().auth.mfa.challengeAndVerify({ factorId: factor.id, code: cod.trim() });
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
          <h1 className="text-2xl font-bold text-[#111318]">Activează verificarea în doi pași</h1>
        </div>
        <p className="text-sm text-[#4B5563]">
          Contul de admin vede datele tuturor stațiilor, așa că cere, pe lângă parolă, un cod din aplicația de
          autentificare de pe telefon.
        </p>
      </div>

      <ol className="space-y-1 text-sm text-[#374151] list-decimal pl-5">
        <li>Deschide aplicația de autentificare (Google Authenticator, Microsoft Authenticator, 1Password).</li>
        <li>Scanează codul QR de mai jos sau introdu manual cheia.</li>
        <li>Scrie codul de 6 cifre afișat de aplicație.</li>
      </ol>

      {eroareStart && (
        <p role="alert" className="text-sm text-[#DC2626]">
          {eroareStart}
        </p>
      )}

      {!factor && !eroareStart && (
        <div className="flex items-center justify-center py-10 text-[#4B5563]" role="status">
          <Loader2 className="h-5 w-5 animate-spin mr-2" aria-hidden /> Se pregătește codul…
        </div>
      )}

      {factor && (
        <div className="flex flex-col items-center gap-3">
          <Image
            src={factor.qr}
            alt="Cod QR pentru aplicația de autentificare"
            width={192}
            height={192}
            unoptimized
            className="rounded-lg border border-[#E5E7EB] bg-white p-2"
          />
          <p className="text-xs text-[#4B5563] text-center">
            Cheie pentru introducere manuală:
            <br />
            <code className="font-mono text-sm text-[#111318] break-all select-all">{factor.secret}</code>
          </p>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="cod-inrolare">Cod din aplicație</Label>
        <Input
          id="cod-inrolare"
          name="cod"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          value={cod}
          onChange={(e) => setCod(e.target.value.replace(/\D/g, ""))}
          disabled={!factor}
          className="text-base tracking-[0.4em]"
          aria-invalid={!!eroare}
          aria-describedby={eroare ? "cod-inrolare-eroare" : undefined}
        />
      </div>
      {eroare && (
        <p id="cod-inrolare-eroare" role="alert" className="text-sm text-[#DC2626]">
          {eroare}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={!factor || pending || cod.length !== 6}>
        {pending && <Loader2 className="animate-spin" />}
        Activează și continuă
      </Button>
    </form>
  );
}
