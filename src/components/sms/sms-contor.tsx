"use client";

import { countSmsChars, SMS_MAX_SEGMENTE, SMS_TAXARE_PE_SEGMENT } from "@/lib/sms-utils";
import { cn } from "@/lib/utils";

/**
 * Lungimea textului CARE PLEACĂ (fără diacritice / emoji) și câte SMS-uri
 * (segmente) consumă. `nota` = text suplimentar (ex. „estimare cu date de exemplu").
 */
export function SmsContor({ text, nota }: { text: string; nota?: string }) {
  const { chars, smsCount, remaining, modificat, smsCountFaraNormalizare } = countSmsChars(text);
  const preaLung = smsCount > SMS_MAX_SEGMENTE;

  return (
    <div className="space-y-1">
      <div className="flex justify-between gap-2 text-[10px] text-[#9CA3AF]">
        <span>
          {chars} caractere{nota ? ` · ${nota}` : ""}
        </span>
        <span
          className={cn(
            "font-medium shrink-0",
            preaLung ? "text-red-600" : smsCount > 1 ? "text-amber-600" : "text-[#9CA3AF]"
          )}
        >
          {smsCount === 1 ? "1 SMS" : `${smsCount} SMS-uri`} · {remaining} rămase
        </span>
      </div>
      {preaLung && (
        <p className="text-[10px] text-red-600">
          Mesajul depășește {SMS_MAX_SEGMENTE} SMS-uri și nu poate fi trimis — scurtează textul.
        </p>
      )}
      {!preaLung && smsCount > 1 && (
        <p className="text-[10px] text-amber-600">
          Peste 160 de caractere mesajul se trimite în {smsCount} SMS-uri
          {SMS_TAXARE_PE_SEGMENT ? ` și consumă ${smsCount} SMS-uri din cele disponibile.` : "."}
        </p>
      )}
      {modificat && (
        <p className="text-[10px] text-[#6B7280]">
          Diacriticele și emoji se înlocuiesc automat la trimitere (ă→a, ș→s…)
          {smsCountFaraNormalizare > smsCount
            ? ` — cu ele, mesajul ar fi costat ${smsCountFaraNormalizare} SMS-uri în loc de ${smsCount}.`
            : "."}
        </p>
      )}
    </div>
  );
}
