"use client";

import { useId, useState } from "react";
import { X, MessageSquare, Zap, Check, Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

interface Props {
  open: boolean;
  onClose: () => void;
}

const PACHETE = [
  { id: "p100", cantitate: 100, pret: 5.0, popular: false },
  { id: "p500", cantitate: 500, pret: 25.0, popular: true },
  { id: "p1000", cantitate: 1000, pret: 50.0, popular: false },
];

const PRET_PER_SMS = 0.05;
const MIN_CUSTOM = 50;
/** Plafonul unei comenzi (o greșeală de tastare nu ajunge la mii de euro); același pe server. */
const MAX_CUSTOM = 100_000;
const PAS = 50;

/**
 * Fereastra „Cumpără SMS-uri”, pe Dialog-ul comun (rol de dialog, Escape, focusul ținut
 * în fereastră). Fără butoane sau câmpuri imbricate într-un <button> (UX-33).
 */
export function CumparaSmsModal({ open, onClose }: Props) {
  const idCantitate = useId();
  const [selected, setSelected] = useState<string>("p500");
  // Textul din câmp, nu numărul: tastarea „1”, „15”, „150” nu mai e „corectată” la 50
  // după prima cifră. Valoarea se aduce în interval la ieșirea din câmp.
  const [customText, setCustomText] = useState("200");
  const [loading, setLoading] = useState(false);

  const isCustom = selected === "custom";
  const customQty = Number.parseInt(customText, 10);
  const customValid = Number.isInteger(customQty) && customQty >= MIN_CUSTOM && customQty <= MAX_CUSTOM;
  const pachet = PACHETE.find((p) => p.id === selected);
  const cantitate: number | null = isCustom ? (customValid ? customQty : null) : pachet?.cantitate ?? 500;
  const pretTotal: number | null =
    cantitate === null ? null : isCustom ? Math.round(cantitate * PRET_PER_SMS * 100) / 100 : pachet?.pret ?? 0;

  function seteazaCustom(n: number) {
    setCustomText(String(Math.min(MAX_CUSTOM, Math.max(MIN_CUSTOM, Math.round(n)))));
  }

  async function handleCumpara() {
    if (cantitate === null) return;
    setLoading(true);
    try {
      const res = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cantitate }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.assign(data.url);
        return;
      }
      // Fără URL (ex. 401 / 403): altfel butonul rămânea blocat pe „Se redirecționează...".
      toast.error(data.error ?? "Nu am putut porni plata. Încearcă din nou.");
    } catch {
      toast.error("Nu am putut porni plata. Verifică conexiunea și încearcă din nou.");
    }
    setLoading(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(deschis) => {
        if (!deschis) onClose();
      }}
    >
      <DialogContent showCloseButton={false} className="gap-0 rounded-2xl p-6 sm:max-w-md">
        {/* Header */}
        <div className="mb-5 flex items-start justify-between">
          <div>
            <div className="mb-0.5 flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-[#1877F2]" aria-hidden />
              <DialogTitle className="text-lg font-semibold text-[#111318]">Cumpără SMS-uri</DialogTitle>
            </div>
            <DialogDescription className="text-sm text-[#6B7280]">0,05€/SMS · Nu expiră niciodată</DialogDescription>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Închide"
            className="flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-[#F3F4F6]"
          >
            <X className="h-4 w-4 text-[#6B7280]" aria-hidden />
          </button>
        </div>

        <div role="radiogroup" aria-label="Cantitatea de SMS-uri">
          {/* Pachete */}
          <div className="mb-4 grid grid-cols-3 gap-2">
            {PACHETE.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={selected === p.id}
                onClick={() => setSelected(p.id)}
                className={`relative flex flex-col items-center rounded-xl border-2 p-3 transition-all ${
                  selected === p.id ? "border-[#1877F2] bg-[#EFF6FF]" : "border-[#E5E7EB] bg-white hover:border-[#D1D5DB]"
                }`}
              >
                {p.popular && (
                  <span className="absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#1877F2] px-2 py-0.5 text-[10px] font-medium text-white">
                    Popular
                  </span>
                )}
                <span className="text-lg font-bold text-[#111318]">
                  {p.cantitate >= 1000 ? `${p.cantitate / 1000}K` : p.cantitate}
                </span>
                <span className="mb-1 text-xs text-[#6B7280]">SMS</span>
                <span className="text-sm font-semibold text-[#1877F2]">{p.pret.toFixed(2)}€</span>
                {selected === p.id && <Check className="absolute right-2 top-2 h-3.5 w-3.5 text-[#1877F2]" aria-hidden />}
              </button>
            ))}
          </div>

          {/* Cantitate personalizată: alegerea și câmpul sunt elemente separate */}
          <div
            className={`mb-5 rounded-xl border-2 p-3 transition-all ${
              isCustom ? "border-[#1877F2] bg-[#EFF6FF]" : "border-[#E5E7EB] bg-white hover:border-[#D1D5DB]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                role="radio"
                aria-checked={isCustom}
                onClick={() => setSelected("custom")}
                className="flex min-h-9 flex-1 items-center gap-2 text-left"
              >
                <Zap className="h-4 w-4 text-[#F59E0B]" aria-hidden />
                <span className="text-sm font-medium text-[#111318]">Cantitate personalizată</span>
                {!isCustom && <span className="ml-auto text-xs text-[#6B7280]">min. {MIN_CUSTOM} SMS</span>}
              </button>
              {isCustom && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={`Cu ${PAS} mai puține`}
                    onClick={() => seteazaCustom((customValid ? customQty : MIN_CUSTOM) - PAS)}
                    className="flex h-9 w-9 items-center justify-center rounded-md border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB]"
                  >
                    <Minus className="h-3.5 w-3.5" aria-hidden />
                  </button>
                  <label htmlFor={idCantitate} className="sr-only">
                    Număr de SMS-uri
                  </label>
                  <input
                    id={idCantitate}
                    type="number"
                    inputMode="numeric"
                    min={MIN_CUSTOM}
                    max={MAX_CUSTOM}
                    step={PAS}
                    value={customText}
                    onChange={(e) => setCustomText(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
                    onBlur={() => seteazaCustom(Number.isFinite(customQty) ? customQty : MIN_CUSTOM)}
                    aria-invalid={!customValid}
                    aria-describedby={customValid ? undefined : `${idCantitate}-eroare`}
                    className="h-9 w-20 rounded-lg border border-[#E5E7EB] px-2 text-center text-base font-semibold outline-none focus:border-[#1877F2] sm:text-sm"
                  />
                  <button
                    type="button"
                    aria-label={`Cu ${PAS} mai multe`}
                    onClick={() => seteazaCustom((customValid ? customQty : MIN_CUSTOM) + PAS)}
                    className="flex h-9 w-9 items-center justify-center rounded-md border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </div>
              )}
            </div>
            {isCustom && !customValid && (
              <p id={`${idCantitate}-eroare`} role="alert" className="mt-2 text-xs text-red-600">
                Alege între {MIN_CUSTOM} și {MAX_CUSTOM.toLocaleString("ro-RO")} de SMS-uri.
              </p>
            )}
          </div>
        </div>

        {/* Sumar */}
        <div className="mb-4 flex items-center justify-between rounded-xl bg-[#F7F8FA] p-3">
          <div>
            <p className="text-sm text-[#6B7280]">Total de plată</p>
            <p className="text-xl font-bold text-[#111318]">{pretTotal === null ? "—" : `${pretTotal.toFixed(2)}€`}</p>
          </div>
          <div className="text-right">
            <p className="text-sm text-[#6B7280]">Primești</p>
            <p className="text-xl font-bold text-[#1877F2]">
              {cantitate === null ? "—" : `${cantitate.toLocaleString("ro-RO")} SMS`}
            </p>
          </div>
        </div>

        {/* CTA */}
        <button
          type="button"
          onClick={handleCumpara}
          disabled={loading || cantitate === null}
          className="h-11 w-full rounded-xl bg-[#1877F2] text-sm font-semibold text-white transition-colors hover:bg-[#1565D8] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? "Se redirecționează..." : "Plătește cu cardul →"}
        </button>

        <p className="mt-3 text-center text-[11px] text-[#6B7280]">Plată securizată prin Stripe · SMS-urile nu expiră</p>
      </DialogContent>
    </Dialog>
  );
}
