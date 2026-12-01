"use client";

import { useState, useTransition } from "react";
import { useConfirmare } from "@/components/shared/confirmare-dialog";
import { format, parseISO } from "date-fns";
import { ro } from "date-fns/locale";
import { RefreshCw, Search, CheckCircle2, AlertTriangle, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  verificaPlatiStripeAction,
  emiteFacturaPlataAction,
  reconciliazaAcumAction,
  type PlataAdmin,
} from "@/lib/actions/admin-facturi";

/**
 * Plățile Stripe ale clienților Velos și factura fiecăreia. Pentru plățile fără
 * factură (ex. cele de dinainte de repararea webhook-ului): „Emite factura".
 * Reconcilierea automată zilnică acoperă doar ultimele 7 zile.
 */
export function ReconcilierePlati() {
  const [zile, setZile] = useState(120);
  const [plati, setPlati] = useState<PlataAdmin[] | null>(null);
  const [mesaj, setMesaj] = useState<{ ok: boolean; text: string } | null>(null);
  const [rezultate, setRezultate] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [lucru, setLucru] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [confirma, dialogConfirmare] = useConfirmare();

  function verifica() {
    setMesaj(null);
    setLucru("verifica");
    startTransition(async () => {
      const r = await verificaPlatiStripeAction(zile);
      setLucru(null);
      if (r.error) setMesaj({ ok: false, text: r.error });
      else setPlati(r.plati ?? []);
    });
  }

  async function emite(referinta: string, neconfirmata: boolean) {
    if (
      neconfirmata &&
      !(await confirma({
        titlu: "Emiți factura neconfirmată?",
        descriere:
          "SmartBill nu a confirmat emiterea acestei facturi (sau emiterea a fost întreruptă). Verifică în SmartBill că factura NU există, altfel vei emite o factură dublă.",
        actiune: "Am verificat, emite",
        periculos: true,
      }))
    ) {
      return;
    }
    setLucru(referinta);
    startTransition(async () => {
      const r = await emiteFacturaPlataAction(referinta, neconfirmata);
      setLucru(null);
      setRezultate((prev) => ({
        ...prev,
        [referinta]: r.success
          ? { ok: true, text: r.numar ? `Emisă: ${r.serie}-${r.numar}` : "Emisă" }
          : { ok: false, text: r.error ?? "Eroare" },
      }));
    });
  }

  function emiteToate() {
    setMesaj(null);
    setLucru("toate");
    startTransition(async () => {
      const r = await reconciliazaAcumAction(zile);
      setLucru(null);
      if (r.error || !r.raport) {
        setMesaj({ ok: false, text: r.error ?? "Eroare" });
        return;
      }
      const rp = r.raport;
      setMesaj({
        ok: rp.erori.length === 0 && rp.deVerificat.length === 0,
        text:
          `${rp.plati} plăți verificate · ${rp.facturiEmise} facturi emise · ${rp.emailuriTrimise} emailuri trimise · ` +
          `${rp.crediteSms} creditări SMS · ${rp.abonamenteSincronizate.length} abonamente sincronizate` +
          (rp.deVerificat.length ? ` · DE VERIFICAT ÎN SMARTBILL: ${rp.deVerificat.join("; ")}` : "") +
          (rp.erori.length ? ` · ERORI: ${rp.erori.join("; ")}` : ""),
      });
      const v = await verificaPlatiStripeAction(zile);
      if (v.plati) setPlati(v.plati);
    });
  }

  const deVerificat = (p: PlataAdmin) => (p.factura?.eroare ?? "").startsWith("NECONFIRMAT");
  // „Emite toate" ia doar plățile fără factură sau cu o eroare sigură (nu pe cele de verificat / în curs).
  const faraFactura = (plati ?? []).filter(
    (p) =>
      p.factura?.stare !== "emisa" &&
      p.factura?.stare !== "in_emitere" &&
      !deVerificat(p) &&
      !rezultate[p.referinta]?.ok
  );

  return (
    <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
      <div className="p-4 border-b border-[#E5E7EB] flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="flex-1">
          <p className="text-sm font-semibold text-[#111318]">Reconciliere cu Stripe</p>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Plățile încasate prin Stripe și factura fiecăreia. Automat, zilnic, pentru ultimele 7 zile;
            aici, pentru orice perioadă.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-[#6B7280]" htmlFor="zile-reconciliere">Ultimele</label>
          <input
            id="zile-reconciliere"
            type="number"
            min={1}
            max={400}
            value={zile}
            onChange={(e) => setZile(Number(e.target.value) || 1)}
            className="w-20 h-8 px-2 text-sm border border-[#E5E7EB] rounded-lg"
          />
          <span className="text-xs text-[#6B7280]">zile</span>
          <Button size="sm" variant="outline" className="h-8 gap-1.5" disabled={isPending} onClick={verifica}>
            {lucru === "verifica" ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
            Verifică plățile
          </Button>
          {plati && faraFactura.length > 0 && (
            <Button size="sm" className="h-8 gap-1.5" disabled={isPending} onClick={emiteToate}>
              {lucru === "toate" ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
              Emite toate facturile lipsă ({faraFactura.length})
            </Button>
          )}
        </div>
      </div>

      {mesaj && (
        <div
          className={
            mesaj.ok
              ? "px-4 py-2 text-xs bg-[#ECFDF5] text-[#065F46] border-b border-[#A7F3D0]"
              : "px-4 py-2 text-xs bg-[#FEF2F2] text-[#991B1B] border-b border-[#FECACA]"
          }
        >
          {mesaj.text}
        </div>
      )}

      {plati && (
        plati.length === 0 ? (
          <p className="px-4 py-6 text-sm text-[#6B7280]">Nicio plată Velos în perioada aleasă.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB]">
                  {["Plătită", "Client", "Serviciu", "Suma", "Factură", ""].map((h) => (
                    <th key={h} className="px-4 py-2.5 text-left text-xs font-medium text-[#6B7280] whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {plati.map((p) => {
                  const rez = rezultate[p.referinta];
                  const emisa = p.factura?.stare === "emisa" || rez?.ok;
                  const inCurs = !emisa && p.factura?.stare === "in_emitere";
                  const neconfirmata = !emisa && deVerificat(p);
                  return (
                    <tr key={p.referinta} className="border-b border-[#F3F4F6]">
                      <td className="px-4 py-2.5 whitespace-nowrap text-[#374151]">
                        {p.platitaLa ? format(parseISO(p.platitaLa), "dd MMM yyyy", { locale: ro }) : "—"}
                      </td>
                      <td className="px-4 py-2.5 text-[#374151] max-w-[200px] truncate">{p.email ?? "—"}</td>
                      <td className="px-4 py-2.5 text-[#374151] min-w-[220px]">
                        {p.descriere}
                        <p className="text-[10px] text-[#6B7280] font-mono">{p.referinta}</p>
                        {p.tip === "sms_purchase" && (
                          <p className={p.creditat ? "text-[10px] text-[#059669]" : "text-[10px] text-[#B45309]"}>
                            {p.creditat ? "credit SMS dat" : "credit SMS nedat — verifică înainte de a-l da manual"}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap font-medium text-[#111318]">
                        {p.suma.toFixed(2)} {p.moneda}
                      </td>
                      <td className="px-4 py-2.5 min-w-[160px]">
                        {rez ? (
                          <span className={rez.ok ? "text-xs font-medium text-[#059669]" : "text-xs font-medium text-[#DC2626]"}>
                            {rez.text}
                          </span>
                        ) : emisa ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#059669]">
                            <CheckCircle2 className="h-3.5 w-3.5" /> {p.factura?.numar ?? "Emisă"}
                            {!p.factura?.trimisaLa && <span className="text-[#B45309]"> · netrimisă</span>}
                          </span>
                        ) : inCurs ? (
                          <span className="text-xs font-medium text-[#B45309]">Se emite…</span>
                        ) : neconfirmata ? (
                          <span className="inline-flex items-start gap-1 text-xs text-[#B45309]">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" /> De verificat în SmartBill
                          </span>
                        ) : p.factura?.eroare ? (
                          <span className="inline-flex items-start gap-1 text-xs text-[#DC2626]">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" /> {p.factura.eroare}
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-[#B45309]">Lipsește</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        {!emisa && !inCurs && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            disabled={isPending}
                            onClick={() => emite(p.referinta, neconfirmata)}
                          >
                            {lucru === p.referinta ? (
                              <RefreshCw className="h-3 w-3 animate-spin" />
                            ) : neconfirmata ? (
                              "Am verificat — reemite"
                            ) : (
                              "Emite factura"
                            )}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}
      {dialogConfirmare}
    </div>
  );
}
