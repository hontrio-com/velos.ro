"use client";

import { useRef, useState, useId } from "react";
import { useDialogManual } from "@/hooks/use-dialog-manual";
import { zilePanaLa } from "@/lib/zile";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { format, parseISO, addMonths } from "date-fns";
import { propunereExpirareItp } from "@/lib/itp-periodicitate";
import { ro } from "date-fns/locale";
import {
  X,
  Phone,
  Car,
  Clock,
  User,
  DollarSign,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileText,
  ClipboardList,
  UserCog,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { statusConfig } from "./programari-client";
import { RezultatItpForm } from "./rezultat-itp-form";
import { PozeItpAvertizareStergere, PozeItpButonRapid, PozeItpNotaIncarcare, PozeItpSection } from "./poze-itp-section";
import { renuntaLaIncarcarileProgramarii } from "@/lib/poze-itp/client";
import { trimiteRecenzieAction } from "@/lib/actions/recenzii";
import { deleteProgramareAction, updateProgramareStatusAction, saveRezultatItpAction, reprogrameazaProgramareAction } from "@/lib/actions/programari";
import { WeekSlotGrid } from "./week-slot-grid";
import { textAvertismente } from "@/lib/avertismente-programare";

type Status = "programat" | "in_lucru" | "finalizat" | "anulat" | "neprezent";

type RezultatRow = {
  id: string;
  rezultat: "admis" | "respins" | "readmis";
  data_inspectie: string;
  expirare_noua: string | null;
  inspector: string | null;
  observatii_tehnice: string | null;
} | null;

const rezultatConfig = {
  admis: { label: "Admis", className: "bg-emerald-100 text-emerald-700" },
  respins: { label: "Respins", className: "bg-red-100 text-red-700" },
  readmis: { label: "Readmis", className: "bg-blue-100 text-blue-700" },
};

interface ProgramareDrawerProps {
  programareId: string | null;
  onClose: () => void;
  onUpdate: () => void;
}

export function ProgramareDrawer({
  programareId,
  onClose,
  onUpdate,
}: ProgramareDrawerProps) {
  // Semantica și tastatura de dialog (UX-21): focus în panou, Tab ținut înăuntru, Escape.
  const refPanou = useRef<HTMLDivElement>(null);
  const idTitlu = useId();
  useDialogManual(!!programareId, onClose, refPanou);
  const supabase = createClient();
  const queryClient = useQueryClient();
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [showRezultatForm, setShowRezultatForm] = useState(false);
  // „Admis” rapid fără anul fabricației: formularul se deschide cu rezultatul ales.
  const [rezultatPreselectat, setRezultatPreselectat] = useState<"admis" | null>(null);
  const [updatingAngajat, setUpdatingAngajat] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Reprogramare (data + ora nouă) și anulare (cu confirmare).
  const [reprogramare, setReprogramare] = useState(false);
  const [dataNoua, setDataNoua] = useState("");
  const [oraNoua, setOraNoua] = useState<string | null>(null);
  const [confirmAnulare, setConfirmAnulare] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Secțiunea „Poze inspecție” — butonul din footer derulează la ea după ce se aleg pozele.
  const pozeRef = useRef<HTMLElement>(null);

  const { data: p, isLoading } = useQuery({
    queryKey: ["programare-detail", programareId],
    queryFn: async () => {
      const { data } = await supabase
        .from("programari")
        .select(
          `
          id, data_programare, ora_start, ora_sfarsit, status,
          tip_serviciu, pret, observatii, angajat_id, statie_id,
          sms_confirmare_trimis, created_at,
          client:clienti(id, nume, prenume, telefon, email),
          vehicul:vehicule(id, nr_inmatriculare, marca, model, an_fabricatie, expirare_itp),
          angajat:angajati(id, nume, functie),
          rezultate_itp(id, rezultat, data_inspectie, expirare_noua, inspector, observatii_tehnice)
        `
        )
        .eq("id", programareId!)
        .single();
      return data;
    },
    enabled: !!programareId,
  });

  // rezultate_itp e 1:1 (programare_id UNIQUE): PostgREST întoarce obiect, nu array.
  // Acceptăm ambele forme, ca în programare-card.tsx.
  const rezultatRaw = p?.rezultate_itp as unknown;
  const rezultat: RezultatRow = Array.isArray(rezultatRaw)
    ? ((rezultatRaw[0] as RezultatRow) ?? null)
    : ((rezultatRaw as RezultatRow) ?? null);

  const angajatAsigned = p?.angajat
    ? (Array.isArray(p.angajat) ? p.angajat[0] : p.angajat) as { id: string; nume: string; functie: string | null } | null
    : null;

  const { data: angajatiList = [] } = useQuery<{ id: string; nume: string; functie: string | null }[]>({
    queryKey: ["angajati-activi", p?.statie_id],
    queryFn: async () => {
      if (!p?.statie_id) return [];
      const { data } = await supabase
        .from("angajati")
        .select("id, nume, functie")
        .eq("statie_id", p.statie_id)
        .eq("activ", true)
        .order("nume");
      return data ?? [];
    },
    enabled: !!p?.statie_id,
  });

  async function handleAngajatChange(angajatId: string | null) {
    if (!programareId) return;
    setUpdatingAngajat(true);
    const { error } = await supabase
      .from("programari")
      .update({ angajat_id: angajatId })
      .eq("id", programareId);
    setUpdatingAngajat(false);
    if (error) {
      toast.error("Eroare la actualizarea angajatului");
    } else {
      invalidate();
    }
  }

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ["programare-detail", programareId] });
    queryClient.invalidateQueries({ queryKey: ["programari"] });
    queryClient.invalidateQueries({ queryKey: ["programari-stats"] });
    queryClient.invalidateQueries({ queryKey: ["vehicule-list"] });
    queryClient.invalidateQueries({ queryKey: ["vehicule-stats"] });
    queryClient.invalidateQueries({ queryKey: ["vehicul-detail"] });
    queryClient.invalidateQueries({ queryKey: ["vehicul-programari"] });
    onUpdate();
  }

  // Admis / Respins: salvează rezultatul ITP (o singură apăsare) și finalizează.
  async function handleRezultat(rez: "admis" | "respins") {
    if (!programareId || !p) return;
    // Expirarea după vechime (regula RAR). Fără anul fabricației, data nu se ghicește:
    // se deschide formularul, cu propunerea prudentă (1 an), ca operatorul s-o confirme.
    const propunere = propunereExpirareItp(p.vehicul?.an_fabricatie ?? null, new Date());
    if (rez === "admis" && !propunere.sigur) {
      setRezultatPreselectat("admis");
      setShowRezultatForm(true);
      return;
    }
    setUpdatingStatus(true);
    const today = format(new Date(), "yyyy-MM-dd");
    const expirareNoua = rez === "admis" ? format(addMonths(new Date(), propunere.luni), "yyyy-MM-dd") : null;

    const res = await saveRezultatItpAction({
      programareId,
      vehiculId: p.vehicul?.id ?? "",
      rezultat: rez,
      dataInspectie: today,
      expirareNoua,
      inspector: angajatAsigned?.nume ?? null,
      observatiiTehnice: null,
    });

    if ("error" in res) {
      toast.error("Eroare la salvarea rezultatului");
      setUpdatingStatus(false);
      return;
    }

    const st = await updateProgramareStatusAction(programareId, "finalizat");
    if ("error" in st) {
      toast.error(`Rezultatul e salvat, dar programarea nu a fost marcată finalizată: ${st.error}`);
      invalidate();
      setUpdatingStatus(false);
      return;
    }
    // Cererea de recenzie: doar după „Admis” (serverul verifică din nou).
    if (rez === "admis") trimiteRecenzieAction(programareId).catch(() => null);
    setShowRezultatForm(false);
    toast.success(rez === "admis" ? "Marcat: Admis" : "Marcat: Respins");
    invalidate();
    setUpdatingStatus(false);
  }

  // Neprezentat: doar status, fără rezultat ITP (nu intră în venit).
  async function handleNeprezent() {
    if (!programareId) return;
    setUpdatingStatus(true);
    const result = await updateProgramareStatusAction(programareId, "neprezent");
    if ("error" in result) {
      toast.error("Eroare la actualizarea statusului");
    } else {
      toast.success("Marcat: Neprezentat");
      invalidate();
    }
    setUpdatingStatus(false);
  }

  async function handleReprogramare(forteaza = false) {
    if (!programareId || !dataNoua || !oraNoua) return;
    setUpdatingStatus(true);
    const r = await reprogrameazaProgramareAction({ programareId, date: dataNoua, slot: oraNoua, forteaza });
    setUpdatingStatus(false);
    if ("avertismente" in r) {
      toast.warning(textAvertismente(r.avertismente), {
        description: "Programarea nu a fost mutată încă.",
        action: { label: "Mută oricum", onClick: () => void handleReprogramare(true) },
        duration: 15000,
      });
      return;
    }
    if ("error" in r) {
      toast.error(r.error);
      return;
    }
    toast.success(`Programare mutată: ${format(parseISO(dataNoua), "d MMMM", { locale: ro })}, ora ${oraNoua}`);
    setReprogramare(false);
    setDataNoua("");
    setOraNoua(null);
    queryClient.invalidateQueries({ queryKey: ["week-slots"] });
    queryClient.invalidateQueries({ queryKey: ["programari-calendar"] });
    invalidate();
  }

  // Anulare: clientul primește emailul de anulare (dacă are email); reminderul nu mai pleacă.
  async function handleAnulare() {
    if (!programareId) return;
    setUpdatingStatus(true);
    const r = await updateProgramareStatusAction(programareId, "anulat");
    setUpdatingStatus(false);
    setConfirmAnulare(false);
    if ("error" in r) {
      toast.error(r.error);
      return;
    }
    toast.success("Programare anulată");
    invalidate();
  }

  // Redeschide o programare încheiată din greșeală (ex. „Neprezentat” apăsat greșit).
  async function handleRedeschide() {
    if (!programareId) return;
    setUpdatingStatus(true);
    const r = await updateProgramareStatusAction(programareId, "programat");
    setUpdatingStatus(false);
    if ("error" in r) {
      toast.error(r.error);
      return;
    }
    toast.success("Programare redeschisă");
    invalidate();
  }

  if (!programareId) return null;

  const numeClient = p?.client
    ? `${p.client.nume}${p.client.prenume ? " " + p.client.prenume : ""}`
    : "Client necunoscut";

  const itpExpira =
    p?.vehicul?.expirare_itp
      ? zilePanaLa(p.vehicul.expirare_itp)
      : null;

  const isFinished =
    p?.status === "finalizat" ||
    p?.status === "anulat" ||
    p?.status === "neprezent";

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[1px]"
        onClick={onClose}
      />

      <div ref={refPanou} role="dialog" aria-modal="true" aria-labelledby={idTitlu} tabIndex={-1} className="focus:outline-none fixed right-0 top-0 z-50 h-full w-full max-w-[440px] border-l border-border bg-card shadow-2xl flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between px-5 py-4 border-b border-border shrink-0">
          <div className="min-w-0">
            <p id={idTitlu} className="font-semibold text-base truncate">
              {isLoading ? "..." : numeClient}
            </p>
            {p && (
              <p className="text-sm text-muted-foreground mt-0.5">
                {format(
                  parseISO(p.data_programare + "T12:00:00"),
                  "d MMM yyyy",
                  { locale: ro }
                )}{" "}
                la {p.ora_start.slice(0, 5)}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0 ml-3">
            {p && (
              rezultat ? (
                <Badge className={cn("text-xs border-0", rezultatConfig[rezultat.rezultat].className)}>
                  {rezultatConfig[rezultat.rezultat].label}
                </Badge>
              ) : (
                <Badge
                  className={cn(
                    "text-xs border",
                    statusConfig[p.status as Status].className
                  )}
                >
                  {statusConfig[p.status as Status].label}
                </Badge>
              )
            )}
            <button aria-label="Închide"
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 hover:bg-muted transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {isLoading ? (
            <div className="space-y-3">
              {[...Array(4)].map((_, i) => (
                <div
                  key={i}
                  className="h-14 bg-muted rounded-xl animate-pulse"
                />
              ))}
            </div>
          ) : p ? (
            <>
              {/* Vehicle */}
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Vehicul
                </p>
                <div className="rounded-xl border border-border bg-background px-4 py-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Car className="h-4 w-4 text-muted-foreground" />
                      <span className="font-semibold text-sm">
                        {p.vehicul?.nr_inmatriculare ?? "N/A"}
                      </span>
                    </div>
                    {itpExpira !== null && (
                      <Badge
                        className={cn(
                          "text-xs border-0",
                          itpExpira < 0
                            ? "bg-red-100 text-red-700"
                            : itpExpira < 30
                              ? "bg-amber-100 text-amber-700"
                              : "bg-muted text-muted-foreground"
                        )}
                      >
                        {itpExpira < 0
                          ? `Expirat ${Math.abs(itpExpira)}z`
                          : `Expiră în ${itpExpira}z`}
                      </Badge>
                    )}
                  </div>
                  {p.vehicul && (
                    <p className="text-xs text-muted-foreground">
                      {[
                        p.vehicul.marca,
                        p.vehicul.model,
                        p.vehicul.an_fabricatie,
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    </p>
                  )}
                </div>
              </div>

              {/* Owner */}
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Proprietar
                </p>
                <div className="rounded-xl border border-border bg-background px-4 py-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <User className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-sm font-medium">{numeClient}</span>
                  </div>
                  {p.client?.telefon && (
                    <a
                      href={`tel:${p.client.telefon}`}
                      className="flex items-center gap-2 text-sm text-primary hover:underline underline-offset-2"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      {p.client.telefon}
                    </a>
                  )}
                  {p.client?.email && (
                    <p className="text-xs text-muted-foreground">
                      {p.client.email}
                    </p>
                  )}
                </div>
              </div>

              {/* Appointment details */}
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Detalii programare
                </p>
                <div className="rounded-xl border border-border bg-background px-4 py-3 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-muted-foreground">
                      <Clock className="h-3.5 w-3.5" />
                      Interval
                    </span>
                    <span className="font-medium">
                      {p.ora_start.slice(0, 5)} - {p.ora_sfarsit.slice(0, 5)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-muted-foreground">
                      <FileText className="h-3.5 w-3.5" />
                      Serviciu
                    </span>
                    <span className="font-medium">{p.tip_serviciu}</span>
                  </div>
                  {p.pret && (
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-muted-foreground">
                        <DollarSign className="h-3.5 w-3.5" />
                        Preț
                      </span>
                      <span className="font-medium">
                        {Number(p.pret).toLocaleString("ro-RO")} RON
                      </span>
                    </div>
                  )}
                  {/* Angajat selector */}
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-muted-foreground">
                      <UserCog className="h-3.5 w-3.5" />
                      Inspector
                    </span>
                    {angajatiList.length > 0 ? (
                      <select
                        value={angajatAsigned?.id ?? ""}
                        onChange={(e) => handleAngajatChange(e.target.value || null)}
                        disabled={updatingAngajat}
                        className="text-sm font-medium text-right bg-transparent border-none outline-none cursor-pointer text-foreground disabled:opacity-50 max-w-[160px] truncate"
                      >
                        <option value="">— Neatribuit —</option>
                        {angajatiList.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.nume}{a.functie ? ` · ${a.functie}` : ""}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="font-medium text-muted-foreground text-sm">
                        {angajatAsigned?.nume ?? "—"}
                      </span>
                    )}
                  </div>

                  {p.observatii && (
                    <div className="pt-2 border-t border-border">
                      <p className="text-xs text-muted-foreground italic">
                        {p.observatii}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Poze inspecție — în orice status; key = programarea (sertarul nu se demontează).
                  Fără div în jur: secțiunea neafișată nu lasă niciun nod în corpul space-y-5. */}
              <PozeItpSection
                key={p.id}
                ref={pozeRef}
                programareId={p.id}
                nrInmatriculare={p.vehicul?.nr_inmatriculare ?? null}
              />

              {/* ITP Result */}
              {(p.status === "finalizat" || rezultat) && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Rezultat ITP
                    </p>
                    {rezultat && (
                      <button
                        type="button"
                        onClick={() => setShowRezultatForm(!showRezultatForm)}
                        className="text-xs text-primary underline-offset-2 hover:underline"
                      >
                        {showRezultatForm ? "Ascunde" : "Editează"}
                      </button>
                    )}
                  </div>

                  {rezultat && !showRezultatForm ? (
                    <div className="rounded-xl border border-border bg-background px-4 py-3 space-y-2.5 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Rezultat</span>
                        <Badge
                          className={cn(
                            "border-0",
                            rezultatConfig[rezultat.rezultat].className
                          )}
                        >
                          {rezultatConfig[rezultat.rezultat].label}
                        </Badge>
                      </div>
                      {rezultat.expirare_noua && (
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">
                            Expiră la
                          </span>
                          <span className="font-medium">
                            {format(
                              parseISO(rezultat.expirare_noua),
                              "d MMM yyyy",
                              { locale: ro }
                            )}
                          </span>
                        </div>
                      )}
                      {rezultat.inspector && (
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">
                            Inspector
                          </span>
                          <span className="font-medium">
                            {rezultat.inspector}
                          </span>
                        </div>
                      )}
                    </div>
                  ) : showRezultatForm ? (
                    <RezultatItpForm
                      programareId={p.id}
                      vehiculId={p.vehicul?.id ?? ""}
                      initialRezultat={rezultat}
                      anFabricatie={p.vehicul?.an_fabricatie ?? null}
                      rezultatInitial={rezultatPreselectat}
                      onSave={() => {
                        setShowRezultatForm(false);
                        setRezultatPreselectat(null);
                        invalidate();
                      }}
                    />
                  ) : (
                    <div className="rounded-xl border border-dashed border-border px-4 py-4 text-center space-y-2">
                      <ClipboardList className="h-5 w-5 text-muted-foreground mx-auto" />
                      <p className="text-sm text-muted-foreground">
                        Completează rezultatul ITP
                      </p>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setShowRezultatForm(true)}
                      >
                        Adaugă rezultat
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Actions footer */}
        {p && !isFinished && (
          <div className="border-t border-border p-4 shrink-0 space-y-2">
            {/* Camera rapidă pe rândul etichetei (stânga-sus în footer): nu aglomerează grila
                Admis/Respins/Neprezentat și stă departe de butonul flotant din dashboard.
                Fără butonul rapid, rândul are înălțimea de dinainte de poze; cât se încarcă lista,
                butonul își ține singur locul (PozeItpButonRapid). */}
            <div className="flex items-center justify-between gap-3 mb-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Rezultat inspecție
              </p>
              <PozeItpButonRapid
                key={p.id}
                programareId={p.id}
                nrInmatriculare={p.vehicul?.nr_inmatriculare ?? null}
                onIncarcare={() =>
                  pozeRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
                }
              />
            </div>
            <PozeItpNotaIncarcare programareId={p.id} />
            <div className="grid grid-cols-3 gap-2">
              <Button
                size="sm"
                disabled={updatingStatus}
                onClick={() => handleRezultat("admis")}
                className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Admis
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={updatingStatus}
                onClick={() => handleRezultat("respins")}
                className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/5"
              >
                <XCircle className="h-3.5 w-3.5" />
                Respins
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={updatingStatus}
                onClick={handleNeprezent}
                className="gap-1.5"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                Neprezentat
              </Button>
            </div>

            <div className="flex items-center gap-4 pt-1">
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => { setReprogramare((v) => !v); setConfirmAnulare(false); }}
                className="text-xs font-medium text-[#1877F2] hover:underline disabled:opacity-50"
              >
                {reprogramare ? "Renunță la mutare" : "Reprogramează"}
              </button>
              {!confirmAnulare ? (
                <button
                  type="button"
                  disabled={updatingStatus}
                  onClick={() => { setConfirmAnulare(true); setReprogramare(false); }}
                  className="text-xs font-medium text-muted-foreground hover:text-destructive disabled:opacity-50"
                >
                  Anulează programarea
                </button>
              ) : (
                <span className="flex items-center gap-2 text-xs">
                  <span className="text-destructive font-medium">
                    Anulezi?{p.client?.email ? " Clientul primește email." : ""}
                  </span>
                  <button type="button" onClick={handleAnulare} disabled={updatingStatus} className="font-semibold text-destructive hover:underline">
                    Da
                  </button>
                  <button type="button" onClick={() => setConfirmAnulare(false)} className="text-muted-foreground hover:underline">
                    Nu
                  </button>
                </span>
              )}
            </div>

            {reprogramare && (
              <div className="space-y-3 rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">Alege noua zi și oră:</p>
                <WeekSlotGrid
                  statieId={p.statie_id}
                  selectedDate={dataNoua}
                  selectedSlot={oraNoua}
                  onSelect={(d, o) => { setDataNoua(d); setOraNoua(o); }}
                  excludeProgramareId={p.id}
                />
                <Button
                  size="sm"
                  className="w-full"
                  disabled={!dataNoua || !oraNoua || updatingStatus}
                  onClick={() => handleReprogramare()}
                >
                  {dataNoua && oraNoua
                    ? `Mută pe ${format(parseISO(dataNoua), "d MMMM", { locale: ro })}, ora ${oraNoua}`
                    : "Alege o zi și o oră"}
                </Button>
              </div>
            )}
          </div>
        )}

        {p && isFinished && (
          <div className="border-t border-border px-4 py-3 shrink-0 flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              Programarea e încheiată ({statusConfig[p.status as keyof typeof statusConfig]?.label ?? p.status}).
            </p>
            <Button size="sm" variant="outline" disabled={updatingStatus} onClick={handleRedeschide} className="h-7 text-xs">
              Redeschide
            </Button>
          </div>
        )}

        {/* Delete footer — inspecțiile încheiate (finalizate sau cu rezultat) sunt istoric și nu se șterg */}
        {p && p.status !== "finalizat" && !rezultat && (
          <div className="border-t border-border px-4 py-3 shrink-0">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="flex items-center gap-1.5 text-xs text-[#6B7280] hover:text-destructive transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Șterge programarea
              </button>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-destructive font-medium">
                  Ești sigur? Acțiunea e ireversibilă.
                  {/* Pozele inspecției se șterg odată cu programarea (doar dacă există). */}
                  <PozeItpAvertizareStergere programareId={p.id} />
                </p>
                <div className="flex gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setConfirmDelete(false)}
                    disabled={deleting}
                    className="h-7 text-xs px-3"
                  >
                    Anulează
                  </Button>
                  <Button
                    size="sm"
                    disabled={deleting}
                    onClick={async () => {
                      if (!programareId) return;
                      setDeleting(true);
                      const r = await deleteProgramareAction(programareId);
                      if ("error" in r) {
                        toast.error(r.error);
                        setDeleting(false);
                        setConfirmDelete(false);
                      } else {
                        // Pozele încă în curs de încărcare s-au șters odată cu programarea (avertizarea de mai
                        // sus): încărcările ei se opresc fără cereri la server și fără toast-uri.
                        renuntaLaIncarcarileProgramarii(programareId);
                        toast.success("Programare ștearsă");
                        onUpdate();
                        onClose();
                      }
                    }}
                    className="h-7 text-xs px-3 bg-destructive hover:bg-destructive/90 text-white"
                  >
                    {deleting ? "Se șterge..." : "Confirmă"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
