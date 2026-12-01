"use client";

import { useState, useTransition } from "react";
import { format, addMonths } from "date-fns";
import { propunereExpirareItp } from "@/lib/itp-periodicitate";
import { CheckCircle2, XCircle, RefreshCw, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DatePicker } from "@/components/ui/date-picker";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { saveRezultatItpAction } from "@/lib/actions/programari";
import { cn } from "@/lib/utils";

type Rezultat = "admis" | "respins" | "readmis";

interface RezultatExistent {
  id: string;
  rezultat: Rezultat;
  data_inspectie: string;
  expirare_noua: string | null;
  inspector: string | null;
  observatii_tehnice: string | null;
}

interface RezultatItpFormProps {
  programareId: string;
  vehiculId: string;
  initialRezultat?: RezultatExistent | null;
  /** Anul fabricației vehiculului: din el se propune expirarea (1 sau 2 ani). */
  anFabricatie?: number | null;
  /** Rezultatul preselectat (butonul rapid „Admis” fără anul fabricației). */
  rezultatInitial?: Rezultat | null;
  onSave: () => void;
}

const REZULTATE = [
  {
    value: "admis" as const,
    label: "Admis",
    icon: CheckCircle2,
    color: "text-emerald-600",
    bg: "bg-emerald-50 border-emerald-200",
  },
  {
    value: "respins" as const,
    label: "Respins",
    icon: XCircle,
    color: "text-red-600",
    bg: "bg-red-50 border-red-200",
  },
  {
    value: "readmis" as const,
    label: "Readmis",
    icon: RefreshCw,
    color: "text-blue-600",
    bg: "bg-blue-50 border-blue-200",
  },
];

export function RezultatItpForm({
  programareId,
  vehiculId,
  initialRezultat,
  anFabricatie,
  rezultatInitial,
  onSave,
}: RezultatItpFormProps) {
  const [isPending, startTransition] = useTransition();

  const [rezultat, setRezultat] = useState<Rezultat | null>(
    initialRezultat?.rezultat ?? rezultatInitial ?? null
  );
  const [dataInspectie, setDataInspectie] = useState(
    initialRezultat?.data_inspectie ?? format(new Date(), "yyyy-MM-dd")
  );
  const [expirareNoua, setExpirareNoua] = useState(
    initialRezultat?.expirare_noua ??
      (rezultatInitial === "admis"
        ? format(addMonths(new Date(), propunereExpirareItp(anFabricatie, new Date()).luni), "yyyy-MM-dd")
        : "")
  );
  const [inspector, setInspector] = useState(
    initialRezultat?.inspector ?? ""
  );
  const [observatii, setObservatii] = useState(
    initialRezultat?.observatii_tehnice ?? ""
  );

  // Expirarea propusă după vechimea vehiculului (regula RAR), mereu editabilă.
  const propunere = propunereExpirareItp(anFabricatie, dataInspectie ? new Date(dataInspectie) : new Date());

  function selectRezultat(rez: Rezultat) {
    setRezultat(rez);
    if (rez === "admis" || rez === "readmis") {
      const base = dataInspectie ? new Date(dataInspectie) : new Date();
      setExpirareNoua(format(addMonths(base, propunereExpirareItp(anFabricatie, base).luni), "yyyy-MM-dd"));
    } else {
      setExpirareNoua("");
    }
  }

  function salveaza() {
    if (!rezultat) {
      toast.error("Selectează rezultatul ITP");
      return;
    }

    startTransition(async () => {
      const result = await saveRezultatItpAction({
        programareId,
        vehiculId,
        rezultat,
        dataInspectie,
        expirareNoua: expirareNoua || null,
        inspector: inspector || null,
        observatiiTehnice: observatii || null,
      });

      if ("error" in result) {
        toast.error(`Eroare la salvarea rezultatului: ${result.error}`);
        return;
      }

      toast.success("Rezultat ITP salvat!");
      onSave();
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {REZULTATE.map(({ value, label, icon: Icon, color, bg }) => (
          <button
            key={value}
            type="button"
            onClick={() => selectRezultat(value)}
            className={cn(
              "flex flex-col items-center gap-1.5 rounded-xl border p-3 transition-all",
              rezultat === value
                ? bg + " " + color
                : "border-border hover:bg-muted"
            )}
          >
            <Icon
              className={cn(
                "h-5 w-5",
                rezultat === value ? color : "text-muted-foreground"
              )}
            />
            <span
              className={cn(
                "text-xs font-semibold",
                rezultat === value ? color : "text-foreground"
              )}
            >
              {label}
            </span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Data inspecție</Label>
          <DatePicker
            value={dataInspectie}
            onChange={setDataInspectie}
          />
        </div>
        {rezultat && rezultat !== "respins" && (
          <div className="space-y-1.5">
            <Label>Expiră la</Label>
            <DatePicker
              value={expirareNoua}
              onChange={setExpirareNoua}
            />
            <p className={cn("text-[11px]", propunere.sigur ? "text-[#4B5563]" : "text-[#B45309]")}>
              {propunere.motiv}
            </p>
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="rezultat-itp-form-inspector-optional">Inspector (opțional)</Label>
        <Input id="rezultat-itp-form-inspector-optional"
          value={inspector}
          onChange={(e) => setInspector(e.target.value)}
          placeholder="Nume inspector"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="rezultat-itp-form-observatii-tehnice-optional">Observații tehnice (opțional)</Label>
        <Textarea id="rezultat-itp-form-observatii-tehnice-optional"
          value={observatii}
          onChange={(e) => setObservatii(e.target.value)}
          rows={2}
          placeholder="Ex: Uzură plăcuțe frână spate..."
        />
      </div>

      <Button onClick={salveaza} disabled={isPending} className="w-full">
        {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {initialRezultat ? "Actualizează rezultatul" : "Salvează rezultatul ITP"}
      </Button>
    </div>
  );
}
