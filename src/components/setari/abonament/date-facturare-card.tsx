"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FirmaAnaf } from "@/lib/anaf-firma";
import { cautaFirmaAction, salveazaDateFacturareAction } from "@/lib/actions/date-facturare";

/** Firma salvată a contului (tabelul date_facturare). */
export interface DateFacturareClient {
  cui: string;
  denumire: string;
  nrRegCom: string | null;
  adresa: string;
  localitate: string;
  judet: string | null;
  platitorTva: boolean;
}

function DetaliiFirma({ f }: { f: DateFacturareClient }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2 text-sm">
      <div className="sm:col-span-2">
        <dt className="text-xs text-[#6B7280]">Firmă</dt>
        <dd className="font-semibold text-[#111318]">{f.denumire}</dd>
      </div>
      <div>
        <dt className="text-xs text-[#6B7280]">CUI</dt>
        <dd className="text-[#111318]">{f.platitorTva ? `RO${f.cui}` : f.cui}</dd>
      </div>
      <div>
        <dt className="text-xs text-[#6B7280]">Nr. Reg. Com.</dt>
        <dd className="text-[#111318]">{f.nrRegCom ?? "—"}</dd>
      </div>
      <div className="sm:col-span-2">
        <dt className="text-xs text-[#6B7280]">Sediu</dt>
        <dd className="text-[#111318]">{[f.adresa, f.localitate, f.judet].filter(Boolean).join(", ")}</dd>
      </div>
      <div>
        <dt className="text-xs text-[#6B7280]">TVA</dt>
        <dd className="text-[#111318]">{f.platitorTva ? "Plătitor de TVA" : "Neplătitor de TVA"}</dd>
      </div>
    </dl>
  );
}

export function DateFacturareCard({
  date,
  facturiBlocate,
}: {
  date: DateFacturareClient | null;
  /** Facturi oprite până își trece clientul firma. */
  facturiBlocate: number;
}) {
  const router = useRouter();
  const [editare, setEditare] = useState(!date);
  const [cui, setCui] = useState("");
  const [gasita, setGasita] = useState<FirmaAnaf | null>(null);
  const [eroare, setEroare] = useState<string | null>(null);
  const [cauta, startCauta] = useTransition();
  const [salveaza, startSalveaza] = useTransition();

  function onCauta(e: React.FormEvent) {
    e.preventDefault();
    setEroare(null);
    setGasita(null);
    startCauta(async () => {
      const r = await cautaFirmaAction(cui);
      if (r.success) setGasita(r.firma);
      else setEroare(r.error);
    });
  }

  function onConfirma() {
    if (!gasita) return;
    setEroare(null);
    startSalveaza(async () => {
      const r = await salveazaDateFacturareAction(gasita.cui);
      if (!r.success) {
        setEroare(r.error);
        return;
      }
      toast.success(
        r.facturiDeEmis > 0
          ? "Datele firmei au fost salvate. Facturile în așteptare se emit acum și le primești pe email."
          : "Datele firmei au fost salvate. Facturile se vor emite pe firmă."
      );
      setGasita(null);
      setCui("");
      setEditare(false);
      router.refresh();
    });
  }

  function renunta() {
    setEditare(false);
    setGasita(null);
    setEroare(null);
    setCui("");
  }

  return (
    <div id="date-facturare" className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden scroll-mt-20">
      <div className="px-5 py-4 border-b border-[#F3F4F6] flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#111318]">Date de facturare</h3>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Facturile se emit pe firma de mai jos. Introduci doar CUI-ul, iar restul datelor le preluăm de la ANAF.
          </p>
        </div>
        {date && !editare && (
          <Button variant="outline" size="sm" onClick={() => setEditare(true)}>
            Schimbă firma
          </Button>
        )}
      </div>

      <div className="px-5 py-4">
        {!date && facturiBlocate > 0 && (
          <div className="mb-4 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2.5 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-[#D97706] shrink-0 mt-0.5" />
            <p className="text-xs text-[#92400E]">
              {facturiBlocate === 1
                ? "O factură pentru plata ta așteaptă datele firmei."
                : `${facturiBlocate} facturi pentru plățile tale așteaptă datele firmei.`}{" "}
              După ce confirmi firma, se emit automat și le primești pe email.
            </p>
          </div>
        )}

        {date && !editare ? (
          <DetaliiFirma f={date} />
        ) : (
          <>
            <form onSubmit={onCauta} className="flex flex-col sm:flex-row gap-2">
              <Input
                value={cui}
                onChange={(e) => setCui(e.target.value)}
                placeholder="CUI, ex. 12345678 sau RO12345678"
                aria-label="CUI-ul firmei"
                maxLength={20}
                autoComplete="off"
                className="sm:max-w-xs"
              />
              <Button type="submit" disabled={cauta || salveaza || !cui.trim()}>
                {cauta ? <Loader2 className="animate-spin" /> : <Search />}
                Caută la ANAF
              </Button>
              {date && (
                <Button type="button" variant="ghost" onClick={renunta}>
                  Renunță
                </Button>
              )}
            </form>

            {eroare && <p className="mt-2 text-xs text-[#DC2626]">{eroare}</p>}

            {gasita && (
              <div className="mt-4 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-4">
                <DetaliiFirma f={gasita} />
                {gasita.inactiv && (
                  <p className="mt-3 text-xs text-[#B45309]">ANAF marchează această firmă ca inactivă fiscal.</p>
                )}
                <div className="mt-4 flex flex-col sm:flex-row gap-2">
                  <Button onClick={onConfirma} disabled={salveaza}>
                    {salveaza ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
                    Confirmă, e firma mea
                  </Button>
                  <Button variant="outline" onClick={() => setGasita(null)} disabled={salveaza}>
                    Nu e firma mea
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
