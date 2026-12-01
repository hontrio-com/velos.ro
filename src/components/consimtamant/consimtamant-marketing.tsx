"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  COOKIE_CONSIMTAMANT,
  DURATA_CONSIMTAMANT_SECUNDE,
  EVENIMENT_PREFERINTE,
  META_PIXEL_ID,
  alegereDinCookie,
  type AlegereConsimtamant,
} from "@/lib/consimtamant";

declare global {
  interface Window {
    fbq?: ((...args: unknown[]) => void) & { callMethod?: unknown; queue?: unknown[] };
    _fbq?: unknown;
  }
}

function citesteAlegerea(): AlegereConsimtamant | null {
  const linie = document.cookie.split("; ").find((c) => c.startsWith(`${COOKIE_CONSIMTAMANT}=`));
  return alegereDinCookie(linie?.split("=")[1]);
}

function salveazaAlegerea(alegere: AlegereConsimtamant) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE_CONSIMTAMANT}=${alegere}; Path=/; Max-Age=${DURATA_CONSIMTAMANT_SECUNDE}; SameSite=Lax${secure}`;
}

/** Meta Pixel, încărcat DOAR după acord (scriptul nu există deloc pe pagină înainte). */
function incarcaPixel() {
  if (window.fbq) return;
  const f = window as Window;
  const n = function (...args: unknown[]) {
    if (n.callMethod) (n.callMethod as (...a: unknown[]) => void)(...args);
    else n.queue!.push(args);
  } as NonNullable<Window["fbq"]>;
  n.queue = [];
  f.fbq = n;
  f._fbq = n;
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(s);
  n("init", META_PIXEL_ID);
  n("track", "PageView");
}

/**
 * Bannerul de consimțământ + Meta Pixel. Doar pe paginile de prezentare și înregistrare
 * (nu în CRM, admin sau pe paginile stațiilor). „Accept” și „Refuz” la fel de vizibile;
 * alegerea se poate schimba oricând din „Preferințe cookie-uri”.
 */
export function ConsimtamantMarketing() {
  const [arata, setArata] = useState(false);

  useEffect(() => {
    const alegere = citesteAlegerea();
    if (alegere === "acceptat") incarcaPixel();
    // Alegerea există deja doar după încărcare (cookie-ul e citit în browser).
    const t = setTimeout(() => setArata(alegere === null), 0);
    const redeschide = () => setArata(true);
    window.addEventListener(EVENIMENT_PREFERINTE, redeschide);
    return () => {
      clearTimeout(t);
      window.removeEventListener(EVENIMENT_PREFERINTE, redeschide);
    };
  }, []);

  function alege(alegere: AlegereConsimtamant) {
    const anterioara = citesteAlegerea();
    salveazaAlegerea(alegere);
    setArata(false);
    if (alegere === "acceptat") incarcaPixel();
    // Retragerea acordului: pixelul deja încărcat se oprește doar la reîncărcare.
    else if (anterioara === "acceptat") window.location.reload();
  }

  if (!arata) return null;

  return (
    <div
      role="dialog"
      aria-label="Cookie-uri de marketing"
      className="fixed inset-x-0 bottom-0 z-[60] p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div className="mx-auto max-w-2xl rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5 shadow-lg">
        <p className="text-sm text-[#374151]">
          Folosim un cookie de marketing (Meta Pixel) ca să măsurăm reclamele Velos. Îl activăm doar dacă ești de
          acord; site-ul funcționează la fel și fără el.{" "}
          <Link href="/cookies" className="text-[#1877F2] underline">
            Detalii
          </Link>
        </p>
        <div className="mt-3 flex gap-2 sm:justify-end">
          <button
            type="button"
            onClick={() => alege("refuzat")}
            className="flex-1 sm:flex-none rounded-xl border border-[#D1D5DB] bg-white px-5 py-2.5 text-sm font-semibold text-[#111318] hover:bg-[#F9FAFB]"
          >
            Refuz
          </button>
          <button
            type="button"
            onClick={() => alege("acceptat")}
            className="flex-1 sm:flex-none rounded-xl border border-[#D1D5DB] bg-white px-5 py-2.5 text-sm font-semibold text-[#111318] hover:bg-[#F9FAFB]"
          >
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}

/** Link care redeschide bannerul (subsolul site-ului, pagina de cookie-uri). */
export function ButonPreferinteCookies({ className }: { className?: string }) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => window.dispatchEvent(new Event(EVENIMENT_PREFERINTE))}
    >
      Preferințe cookie-uri
    </button>
  );
}
