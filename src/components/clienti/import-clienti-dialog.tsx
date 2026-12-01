"use client";

import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Papa from "papaparse";
import { AlertTriangle, CheckCircle2, Download, FileUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  CAMPURI_IMPORT,
  MARIME_LOT_IMPORT,
  MAX_RANDURI_IMPORT,
  detecteazaColoane,
  normalizeazaRand,
  type CampImport,
  type MapareColoane,
} from "@/lib/import-clienti";
import { importaLotClientiAction, type RezultatLotImport } from "@/lib/actions/import-clienti";

type Pas = "fisier" | "mapare" | "import" | "gata";

interface Fisier {
  nume: string;
  antete: string[];
  randuri: Record<string, string>[];
}

type Raport = RezultatLotImport & { oprit?: string };

const RAPORT_GOL: Raport = {
  clientiNoi: 0,
  clientiExistenti: 0,
  vehiculeNoi: 0,
  vehiculeExistente: 0,
  erori: [],
  avertismente: [],
};

/** Citește fișierul ca UTF-8; dacă apar caractere stricate, ca Windows-1250 (Excel românesc). */
async function citesteText(fisier: File): Promise<string> {
  const citeste = (codificare: string) =>
    new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result ?? ""));
      r.onerror = () => reject(r.error);
      r.readAsText(fisier, codificare);
    });
  const utf8 = await citeste("utf-8");
  return utf8.includes("�") ? citeste("windows-1250") : utf8;
}

/** Valorile unui rând din fișier, după maparea coloanelor. */
function valoriRand(rand: Record<string, string>, mapare: MapareColoane): Partial<Record<CampImport, string>> {
  const v: Partial<Record<CampImport, string>> = {};
  for (const [camp, coloana] of Object.entries(mapare)) {
    if (coloana) v[camp as CampImport] = rand[coloana] ?? "";
  }
  return v;
}

function descarcaCsv(continut: string, nume: string) {
  const blob = new Blob(["﻿" + continut], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nume;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Importul de clienți (și vehiculele lor) dintr-un fișier CSV, în stația activă: alegerea
 * fișierului, potrivirea coloanelor cu previzualizare, importul pe loturi și raportul final.
 * Clienții existenți (același telefon) și vehiculele existente (același număr) nu se modifică.
 */
export function ImportClientiDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const id = useId();
  const [pas, setPas] = useState<Pas>("fisier");
  const [fisier, setFisier] = useState<Fisier | null>(null);
  const [mapare, setMapare] = useState<MapareColoane>({});
  const [acordSms, setAcordSms] = useState(false);
  const [progres, setProgres] = useState(0);
  const [raport, setRaport] = useState<Raport>(RAPORT_GOL);
  const [eroareFisier, setEroareFisier] = useState<string | null>(null);

  function reseteaza() {
    setPas("fisier");
    setFisier(null);
    setMapare({});
    setAcordSms(false);
    setProgres(0);
    setRaport(RAPORT_GOL);
    setEroareFisier(null);
  }

  function inchide() {
    if (pas === "import") return; // importul în curs nu se întrerupe din greșeală
    if (pas === "gata") router.refresh();
    reseteaza();
    onClose();
  }

  async function alegeFisier(f: File | undefined) {
    setEroareFisier(null);
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) {
      setEroareFisier("Fișierul e prea mare (maximum 5 MB).");
      return;
    }
    try {
      const text = await citesteText(f);
      const rezultat = Papa.parse<Record<string, string>>(text, {
        header: true,
        skipEmptyLines: "greedy",
        transformHeader: (h) => h.trim(),
      });
      const antete = (rezultat.meta.fields ?? []).filter(Boolean);
      if (antete.length < 2 || rezultat.data.length === 0) {
        setEroareFisier("Nu am găsit date. Fișierul trebuie să aibă un rând de antet (ex. Nume, Telefon) și cel puțin un client.");
        return;
      }
      if (rezultat.data.length > MAX_RANDURI_IMPORT) {
        setEroareFisier(`Fișierul are ${rezultat.data.length} de rânduri; maximum ${MAX_RANDURI_IMPORT} într-un import. Împarte-l în mai multe fișiere.`);
        return;
      }
      setFisier({ nume: f.name, antete, randuri: rezultat.data });
      setMapare(detecteazaColoane(antete));
      setPas("mapare");
    } catch {
      setEroareFisier("Fișierul nu a putut fi citit. Salvează-l din Excel ca „CSV UTF-8” și încearcă din nou.");
    }
  }

  // Previzualizarea: toate rândurile normalizate (aceeași regulă ca pe server).
  const analiza = useMemo(() => {
    if (!fisier) return null;
    const rezultate = fisier.randuri.map((r, i) => normalizeazaRand(i + 2, valoriRand(r, mapare)));
    return {
      valide: rezultate.filter((r) => r.ok).length,
      invalide: rezultate.filter((r) => !r.ok) as { ok: false; rand: number; eroare: string }[],
      exemple: rezultate.slice(0, 5),
    };
  }, [fisier, mapare]);

  const lipsescObligatorii = CAMPURI_IMPORT.some((c) => c.obligatoriu && !mapare[c.camp]);

  async function importa() {
    if (!fisier || lipsescObligatorii) return;
    setPas("import");
    setProgres(0);
    const total = { ...RAPORT_GOL, erori: [] as Raport["erori"], avertismente: [] as Raport["avertismente"] };
    const randuri = fisier.randuri.map((r, i) => ({ rand: i + 2, valori: valoriRand(r, mapare) as Record<string, string> }));
    for (let i = 0; i < randuri.length; i += MARIME_LOT_IMPORT) {
      const lot = randuri.slice(i, i + MARIME_LOT_IMPORT);
      try {
        const r = await importaLotClientiAction(lot, { smsOptinImplicit: acordSms });
        if ("error" in r) {
          setRaport({ ...total, oprit: r.error });
          setPas("gata");
          return;
        }
        total.clientiNoi += r.clientiNoi;
        total.clientiExistenti += r.clientiExistenti;
        total.vehiculeNoi += r.vehiculeNoi;
        total.vehiculeExistente += r.vehiculeExistente;
        total.erori.push(...r.erori);
        total.avertismente.push(...r.avertismente);
      } catch {
        setRaport({ ...total, oprit: "Conexiunea s-a întrerupt. Rândurile importate până acum au rămas salvate; reia importul cu restul fișierului." });
        setPas("gata");
        return;
      }
      setProgres(Math.min(randuri.length, i + lot.length) / randuri.length);
    }
    setRaport(total);
    setPas("gata");
    toast.success("Importul s-a încheiat");
  }

  function descarcaRaport() {
    const linii = [
      ["Rând", "Tip", "Motiv"],
      ...raport.erori.map((e) => [String(e.rand), "Eroare (nu s-a importat)", e.motiv]),
      ...raport.avertismente.map((a) => [String(a.rand), "Avertisment", a.motiv]),
    ];
    descarcaCsv(
      linii.map((l) => l.map((c) => `"${c.replace(/"/g, '""')}"`).join(";")).join("\r\n"),
      `import-clienti-raport.csv`
    );
  }

  return (
    <Dialog open={open} onOpenChange={(deschis) => { if (!deschis) inchide(); }}>
      <DialogContent className="sm:max-w-2xl max-h-[90dvh] overflow-y-auto" showCloseButton={pas !== "import"}>
        <DialogHeader>
          <DialogTitle>Importă clienți din CSV</DialogTitle>
          <DialogDescription>
            Clienții și vehiculele lor, dintr-un fișier CSV (din Excel: Fișier → Salvare ca → „CSV UTF-8”).
            Clienții cu același telefon și vehiculele cu același număr, deja existente, nu se modifică.
          </DialogDescription>
        </DialogHeader>

        {pas === "fisier" && (
          <div className="space-y-3">
            <label
              htmlFor={`${id}-fisier`}
              className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#D1D5DB] px-4 py-10 text-center hover:border-[#1877F2] hover:bg-[#F9FAFB]"
            >
              <FileUp className="h-6 w-6 text-[#1877F2]" aria-hidden />
              <span className="text-sm font-medium text-[#111318]">Alege fișierul CSV</span>
              <span className="text-xs text-[#6B7280]">
                Coloane recunoscute: Nume, Prenume, Telefon, Email, Nr. înmatriculare, Marcă, Model, Expirare ITP, Acord SMS
              </span>
            </label>
            <input
              id={`${id}-fisier`}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => {
                void alegeFisier(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {eroareFisier && (
              <p role="alert" className="flex items-start gap-2 text-sm text-red-600">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                {eroareFisier}
              </p>
            )}
          </div>
        )}

        {pas === "mapare" && fisier && analiza && (
          <div className="space-y-4">
            <p className="text-sm text-[#374151]">
              <span className="font-medium">{fisier.nume}</span> · {fisier.randuri.length} rânduri. Verifică ce coloană
              corespunde fiecărui câmp:
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {CAMPURI_IMPORT.map((c) => (
                <div key={c.camp} className="space-y-1">
                  <label htmlFor={`${id}-${c.camp}`} className="text-xs font-medium text-[#374151]">
                    {c.eticheta}
                    {c.obligatoriu ? <span className="text-red-600"> *</span> : null}
                  </label>
                  <select
                    id={`${id}-${c.camp}`}
                    value={mapare[c.camp] ?? ""}
                    onChange={(e) => setMapare((m) => ({ ...m, [c.camp]: e.target.value || undefined }))}
                    className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2 text-base outline-none focus:border-[#1877F2] sm:text-sm"
                  >
                    <option value="">— nu importa —</option>
                    {fisier.antete.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            {lipsescObligatorii ? (
              <p role="alert" className="text-sm text-red-600">Alege coloanele pentru Nume și Telefon.</p>
            ) : (
              <div className="rounded-xl border border-[#E5E7EB] p-3 text-sm">
                <p className="text-[#111318]">
                  <CheckCircle2 className="mr-1 inline h-4 w-4 text-[#16A34A]" aria-hidden />
                  {analiza.valide} rânduri se pot importa
                  {analiza.invalide.length > 0 && (
                    <span className="text-[#B45309]"> · {analiza.invalide.length} cu erori (se sar)</span>
                  )}
                </p>
                {analiza.invalide.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-xs text-[#6B7280]">
                    {analiza.invalide.slice(0, 5).map((e) => (
                      <li key={e.rand}>
                        Rândul {e.rand}: {e.eroare}
                      </li>
                    ))}
                    {analiza.invalide.length > 5 && <li>… și încă {analiza.invalide.length - 5}</li>}
                  </ul>
                )}
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[520px] text-left text-xs">
                    <caption className="sr-only">Primele rânduri, așa cum vor fi importate</caption>
                    <thead className="text-[#6B7280]">
                      <tr>
                        <th className="py-1 pr-2 font-medium">Rând</th>
                        <th className="py-1 pr-2 font-medium">Client</th>
                        <th className="py-1 pr-2 font-medium">Telefon</th>
                        <th className="py-1 pr-2 font-medium">Vehicul</th>
                        <th className="py-1 font-medium">Expirare ITP</th>
                      </tr>
                    </thead>
                    <tbody className="text-[#111318]">
                      {analiza.exemple.map((r) =>
                        r.ok ? (
                          <tr key={r.rand.rand} className="border-t border-[#F3F4F6]">
                            <td className="py-1 pr-2">{r.rand.rand}</td>
                            <td className="py-1 pr-2">{[r.rand.nume, r.rand.prenume].filter(Boolean).join(" ")}</td>
                            <td className="py-1 pr-2">{r.rand.telefon}</td>
                            <td className="py-1 pr-2">
                              {[r.rand.nr_inmatriculare, r.rand.marca, r.rand.model].filter(Boolean).join(" · ") || "—"}
                            </td>
                            <td className="py-1">{r.rand.expirare_itp ?? "—"}</td>
                          </tr>
                        ) : (
                          <tr key={r.rand} className="border-t border-[#F3F4F6] text-red-600">
                            <td className="py-1 pr-2">{r.rand}</td>
                            <td className="py-1" colSpan={4}>
                              {r.eroare}
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <label className="flex items-start gap-2.5 rounded-xl bg-[#F9FAFB] p-3 text-sm text-[#374151]">
              <input
                type="checkbox"
                checked={acordSms}
                onChange={(e) => setAcordSms(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#1877F2]"
              />
              <span>
                Clienții din fișier au fost de acord să primească SMS-uri de reamintire.
                <span className="block text-xs text-[#6B7280]">
                  Bifează doar dacă ai acordul lor (de exemplu, din fișa de la recepție). Coloana „Acord SMS”, dacă
                  există, are prioritate pentru fiecare client.
                </span>
              </span>
            </label>
          </div>
        )}

        {pas === "import" && (
          <div className="space-y-3 py-6 text-center" role="status" aria-live="polite">
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#1877F2]" aria-hidden />
            <p className="text-sm text-[#111318]">Se importă… {Math.round(progres * 100)}%</p>
            <div className="mx-auto h-2 w-full max-w-sm overflow-hidden rounded-full bg-[#F3F4F6]">
              <div className="h-full bg-[#1877F2] transition-all" style={{ width: `${Math.round(progres * 100)}%` }} />
            </div>
            <p className="text-xs text-[#6B7280]">Nu închide fereastra până la final.</p>
          </div>
        )}

        {pas === "gata" && (
          <div className="space-y-3">
            {raport.oprit && (
              <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                Importul s-a oprit: {raport.oprit}
              </p>
            )}
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#E5E7EB] text-sm sm:grid-cols-4">
              {[
                ["Clienți noi", raport.clientiNoi],
                ["Clienți existenți", raport.clientiExistenti],
                ["Vehicule noi", raport.vehiculeNoi],
                ["Vehicule existente", raport.vehiculeExistente],
              ].map(([eticheta, valoare]) => (
                <div key={eticheta as string} className="bg-white p-3">
                  <dt className="text-xs text-[#6B7280]">{eticheta}</dt>
                  <dd className="text-lg font-semibold text-[#111318]">{valoare}</dd>
                </div>
              ))}
            </dl>
            {(raport.erori.length > 0 || raport.avertismente.length > 0) && (
              <div className="rounded-xl border border-[#E5E7EB] p-3 text-sm">
                <p className="text-[#111318]">
                  {raport.erori.length} rânduri neimportate · {raport.avertismente.length} avertismente
                </p>
                <ul className="mt-2 space-y-0.5 text-xs text-[#6B7280]">
                  {[...raport.erori, ...raport.avertismente].slice(0, 8).map((e, i) => (
                    <li key={i}>
                      Rândul {e.rand}: {e.motiv}
                    </li>
                  ))}
                </ul>
                <Button variant="outline" size="sm" className="mt-3 gap-1.5" onClick={descarcaRaport}>
                  <Download className="h-3.5 w-3.5" aria-hidden />
                  Descarcă raportul (CSV)
                </Button>
              </div>
            )}
          </div>
        )}

        {(pas === "mapare" || pas === "gata") && (
          <DialogFooter>
            {pas === "mapare" ? (
              <>
                <Button variant="outline" onClick={reseteaza}>
                  Alt fișier
                </Button>
                <Button onClick={importa} disabled={lipsescObligatorii || !analiza || analiza.valide === 0}>
                  Importă {analiza?.valide ?? 0} rânduri
                </Button>
              </>
            ) : (
              <Button onClick={inchide}>Închide</Button>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
