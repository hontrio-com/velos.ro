"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { format, parseISO } from "date-fns";
import { ro } from "date-fns/locale";
import { CalendarOff, Loader2, Plus, Trash2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DatePicker } from "@/components/ui/date-picker";
import {
  setProgramareOnlineAction,
  getZileInchiseAction,
  adaugaZileInchiseAction,
  stergeZiInchisaAction,
  type ZiInchisa,
} from "@/lib/actions/programare-online-setari";
import { sarbatoriLegale } from "@/lib/sarbatori";

interface Props {
  statieId: string;
  bookingActiv: boolean;
  onBookingActivChange: (activ: boolean) => void;
}

function azi(): string {
  return format(new Date(), "yyyy-MM-dd");
}

/** Programarea online din pagina publică: pornită / oprită și zilele în care stația e închisă. */
export function ProgramareOnlineSetari({ statieId, bookingActiv, onBookingActivChange }: Props) {
  const [comutare, startComutare] = useTransition();
  const [zile, setZile] = useState<ZiInchisa[] | null>(null);
  const [dataNoua, setDataNoua] = useState("");
  const [motivNou, setMotivNou] = useState("");
  const [lucru, startLucru] = useTransition();
  const [propuneri, setPropuneri] = useState<{ data: string; nume: string; ales: boolean }[] | null>(null);

  async function reincarca() {
    const r = await getZileInchiseAction(statieId);
    if ("error" in r) toast.error(r.error);
    else setZile(r.data);
  }

  useEffect(() => {
    let anulat = false;
    getZileInchiseAction(statieId).then((r) => {
      if (anulat) return;
      if ("error" in r) toast.error(r.error);
      else setZile(r.data);
    });
    return () => {
      anulat = true;
    };
  }, [statieId]);

  const zileExistente = useMemo(() => new Set((zile ?? []).map((z) => z.data)), [zile]);

  function comuta(activ: boolean) {
    startComutare(async () => {
      const r = await setProgramareOnlineAction(statieId, activ);
      if ("error" in r) {
        toast.error(r.error);
        return;
      }
      onBookingActivChange(activ);
      toast.success(activ ? "Programările online sunt pornite" : "Programările online sunt oprite");
    });
  }

  function adauga(lista: { data: string; motiv?: string | null }[], dupa?: () => void) {
    startLucru(async () => {
      const r = await adaugaZileInchiseAction(statieId, lista);
      if ("error" in r) {
        toast.error(r.error);
        return;
      }
      toast.success(r.data.adaugate === 1 ? "Zi închisă adăugată" : `${r.data.adaugate} zile închise adăugate`);
      dupa?.();
      await reincarca();
    });
  }

  function sterge(id: string) {
    startLucru(async () => {
      const r = await stergeZiInchisaAction(statieId, id);
      if ("error" in r) {
        toast.error(r.error);
        return;
      }
      setZile((z) => (z ?? []).filter((x) => x.id !== id));
    });
  }

  function propuneSarbatori() {
    const deLa = azi();
    const an = new Date().getFullYear();
    const lista = [...sarbatoriLegale(an), ...sarbatoriLegale(an + 1)]
      .filter((s) => s.data >= deLa && !zileExistente.has(s.data))
      .slice(0, 20);
    if (lista.length === 0) {
      toast.info("Sărbătorile legale din următoarele luni sunt deja adăugate.");
      return;
    }
    setPropuneri(lista.map((s) => ({ ...s, ales: true })));
  }

  return (
    <div className="space-y-6 rounded-xl border border-[#E5E7EB] p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold">Programări online</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Clienții se pot programa singuri din pagina publică a stației. Oprite, pagina rămâne vizibilă și afișează
            numărul de telefon.
          </p>
        </div>
        <Switch
          checked={bookingActiv}
          onCheckedChange={(v) => comuta(Boolean(v))}
          disabled={comutare}
          aria-label="Programări online"
        />
      </div>

      <div className="space-y-3 border-t border-[#E5E7EB] pt-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold flex items-center gap-2">
              <CalendarOff className="h-4 w-4 text-muted-foreground" aria-hidden />
              Zile închise
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Sărbători, concedii, inventar: în aceste zile nu se pot face programări online. Programările deja făcute
              rămân în calendar.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={propuneSarbatori} disabled={lucru || zile === null}>
            <Sparkles className="h-3.5 w-3.5 mr-1.5" aria-hidden />
            Sărbători legale
          </Button>
        </div>

        {propuneri && (
          <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-4 space-y-3">
            <p className="text-xs font-medium">Alege sărbătorile în care stația e închisă:</p>
            <ul className="space-y-1.5 max-h-64 overflow-y-auto">
              {propuneri.map((p, i) => (
                <li key={p.data}>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={p.ales}
                      onChange={(e) =>
                        setPropuneri((l) => (l ?? []).map((x, j) => (j === i ? { ...x, ales: e.target.checked } : x)))
                      }
                      className="h-4 w-4"
                    />
                    <span className="tabular-nums w-28 shrink-0">
                      {format(parseISO(p.data), "EEE, d MMM yyyy", { locale: ro })}
                    </span>
                    <span className="text-muted-foreground">{p.nume}</span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="flex gap-2 justify-end">
              <Button type="button" variant="ghost" size="sm" onClick={() => setPropuneri(null)} disabled={lucru}>
                Renunță
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={lucru || !propuneri.some((p) => p.ales)}
                onClick={() =>
                  adauga(
                    propuneri.filter((p) => p.ales).map((p) => ({ data: p.data, motiv: p.nume })),
                    () => setPropuneri(null)
                  )
                }
              >
                {lucru && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" aria-hidden />}
                Adaugă zilele alese
              </Button>
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
          <div className="space-y-1.5 sm:w-48">
            <Label htmlFor="zi-inchisa-data">Data</Label>
            <DatePicker id="zi-inchisa-data" value={dataNoua} onChange={setDataNoua} min={azi()} clearable={false} />
          </div>
          <div className="space-y-1.5 flex-1">
            <Label htmlFor="zi-inchisa-motiv">Motiv (opțional)</Label>
            <Input
              id="zi-inchisa-motiv"
              value={motivNou}
              maxLength={100}
              onChange={(e) => setMotivNou(e.target.value)}
              placeholder="ex: Concediu, inventar"
            />
          </div>
          <Button
            type="button"
            disabled={lucru || !dataNoua}
            onClick={() =>
              adauga([{ data: dataNoua, motiv: motivNou }], () => {
                setDataNoua("");
                setMotivNou("");
              })
            }
          >
            <Plus className="h-4 w-4 mr-1.5" aria-hidden />
            Adaugă
          </Button>
        </div>

        {zile === null ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-2" role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Se încarcă...
          </div>
        ) : zile.length === 0 ? (
          <p className="text-sm text-muted-foreground py-2">Nicio zi închisă adăugată.</p>
        ) : (
          <ul className="divide-y divide-[#E5E7EB] rounded-lg border border-[#E5E7EB]">
            {zile.map((z) => (
              <li key={z.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium tabular-nums">
                    {format(parseISO(z.data), "EEEE, d MMMM yyyy", { locale: ro })}
                  </p>
                  {z.motiv && <p className="text-xs text-muted-foreground truncate">{z.motiv}</p>}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => sterge(z.id)}
                  disabled={lucru}
                  aria-label={`Șterge ${z.data}`}
                >
                  <Trash2 className="h-4 w-4 text-muted-foreground" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
