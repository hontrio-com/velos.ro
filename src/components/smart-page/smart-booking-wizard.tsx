"use client";

import { useRef, useState, useTransition } from "react";
import { z } from "zod";
import { esteTelefonValid, taraTelefon, TARI_SMS } from "@/lib/phone";
import { format, addDays, parseISO, isBefore, startOfDay, getDay } from "date-fns";
import { ro } from "date-fns/locale";
import {
  CalendarDays, Clock, User, Car, CheckCircle2,
  ChevronLeft, ChevronRight, Loader2, AlertCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getBookingAvailabilityAction, createBookingAction } from "@/lib/actions/booking";
import type { SlotInfo } from "@/lib/actions/booking";

type ProgramLucru = Record<string, { start: string; end: string } | null>;

const ZILE_MAP: Record<number, string> = {
  1: "luni", 2: "marti", 3: "miercuri", 4: "joi",
  5: "vineri", 6: "sambata", 0: "duminica",
};

const LUNI_RO = [
  "Ianuarie", "Februarie", "Martie", "Aprilie", "Mai", "Iunie",
  "Iulie", "August", "Septembrie", "Octombrie", "Noiembrie", "Decembrie",
];

/** Aceleași reguli ca pe server (src/lib/actions/booking.ts). */
const NUME = /^\p{L}[\p{L} .'’-]*$/u;
const TEXT_SIMPLU = /^[\p{L}\p{N} .,'’()+-]*$/u;
const ARE_DOMENIU = /[\p{L}\p{N}-]{2,}\.[\p{L}]{2,}/u;
const EMAIL = z.string().max(254).email();

interface Props {
  statieId: string;
  numeStatie: string;
  programLucru: ProgramLucru | null;
  /** Zile închise toată ziua (sărbători, concedii), „YYYY-MM-DD”. */
  zileInchise: string[];
  accent: string;
}

interface FormData {
  date: string; slot: string; nume: string; prenume: string;
  telefon: string; email: string; nrInmatriculare: string;
  marcaModel: string; observatii: string; smsOptin: boolean;
}

type CampText = "prenume" | "nume" | "telefon" | "email" | "nrInmatriculare" | "marcaModel" | "observatii";
type Erori = Partial<Record<CampText, string>>;
type Step = 1 | 2 | 3 | 4;

const ORDINE_CAMPURI: CampText[] = ["prenume", "nume", "telefon", "email", "nrInmatriculare", "marcaModel", "observatii"];

function eroareCamp(camp: CampText, f: FormData): string | undefined {
  const v = f[camp].trim();
  switch (camp) {
    case "prenume":
    case "nume":
      if (v.length < 2) return camp === "prenume" ? "Scrie prenumele (minim 2 litere)." : "Scrie numele (minim 2 litere).";
      if (v.length > 50 || !NUME.test(v) || ARE_DOMENIU.test(v)) return "Folosește doar litere.";
      return;
    case "telefon":
      if (!v) return "Scrie numărul de telefon.";
      if (!esteTelefonValid(v)) return "Numărul nu pare complet. Exemplu: 0722 123 456.";
      if (!TARI_SMS.has(taraTelefon(v) ?? "RO")) return "Folosește un număr de telefon din România sau din Europa.";
      return;
    case "email":
      if (v && !EMAIL.safeParse(v).success) return "Adresa de email nu e validă (fără diacritice).";
      return;
    case "nrInmatriculare": {
      const nr = v.toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (!nr) return "Scrie numărul de înmatriculare.";
      if (!/^[A-Z0-9]{2,12}$/.test(nr)) return "Numărul de înmatriculare nu e valid. Exemplu: B 123 ABC.";
      return;
    }
    case "marcaModel":
      if (v.length > 60 || !TEXT_SIMPLU.test(v) || ARE_DOMENIU.test(v)) return "Folosește doar litere și cifre.";
      return;
    case "observatii":
      if (v.length > 500) return "Cel mult 500 de caractere.";
      return;
  }
}

function isOpen(date: Date, programLucru: ProgramLucru | null) {
  if (!programLucru) return false;
  return !!programLucru[ZILE_MAP[getDay(date)]];
}

export function SmartBookingWizard({ statieId, numeStatie, programLucru, zileInchise, accent }: Props) {
  const [step, setStep] = useState<Step>(1);
  const [calYear, setCalYear] = useState(() => new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(() => new Date().getMonth());
  const [slots, setSlots] = useState<SlotInfo[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [mesajSlot, setMesajSlot] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [erori, setErori] = useState<Erori>({});
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState<FormData>({
    date: "", slot: "", nume: "", prenume: "",
    telefon: "", email: "", nrInmatriculare: "", marcaModel: "", observatii: "",
    smsOptin: false,
  });
  // Ultima zi cerută: un răspuns venit mai târziu pentru altă zi e ignorat.
  const ultimaZiCeruta = useRef("");
  const inchise = new Set(zileInchise);

  function setField<K extends keyof FormData>(key: K, val: FormData[K]) {
    setForm((p) => ({ ...p, [key]: val }));
    if (key in erori) setErori((e) => ({ ...e, [key]: undefined }));
  }

  const today = startOfDay(new Date());
  const maxDate = addDays(today, 60);
  const lunaCurenta = today.getFullYear() * 12 + today.getMonth();
  const lunaMaxima = maxDate.getFullYear() * 12 + maxDate.getMonth();
  const lunaAfisata = calYear * 12 + calMonth;

  function calDays(): (Date | null)[] {
    const first = new Date(calYear, calMonth, 1);
    const last = new Date(calYear, calMonth + 1, 0);
    const startDow = (getDay(first) + 6) % 7;
    const days: (Date | null)[] = [];
    for (let i = 0; i < startDow; i++) days.push(null);
    for (let d = 1; d <= last.getDate(); d++) days.push(new Date(calYear, calMonth, d));
    return days;
  }

  function prevMonth() {
    if (lunaAfisata <= lunaCurenta) return;
    if (calMonth === 0) { setCalYear(y => y - 1); setCalMonth(11); }
    else setCalMonth(m => m - 1);
  }
  function nextMonth() {
    if (lunaAfisata >= lunaMaxima) return;
    if (calMonth === 11) { setCalYear(y => y + 1); setCalMonth(0); }
    else setCalMonth(m => m + 1);
  }

  async function incarcaSloturi(dateStr: string) {
    ultimaZiCeruta.current = dateStr;
    setSlotsLoading(true);
    setSlotsError(null);
    setSlots([]);
    const result = await getBookingAvailabilityAction(statieId, dateStr);
    if (ultimaZiCeruta.current !== dateStr) return;
    setSlotsLoading(false);
    if (result.error) setSlotsError(result.error);
    else if (result.inchis) setSlotsError("Nu mai sunt ore disponibile în această zi. Alege altă zi.");
    else setSlots(result.slots);
  }

  function selectDate(date: Date) {
    const dateStr = format(date, "yyyy-MM-dd");
    setForm((p) => ({ ...p, date: dateStr, slot: "" }));
    setMesajSlot(null);
    void incarcaSloturi(dateStr);
  }

  function step1Valid() { return !!form.date && !!form.slot; }

  function valideazaCamp(camp: CampText) {
    setErori((e) => ({ ...e, [camp]: eroareCamp(camp, form) }));
  }

  function continuaLaConfirmare() {
    const toate: Erori = {};
    for (const c of ORDINE_CAMPURI) toate[c] = eroareCamp(c, form);
    setErori(toate);
    const primul = ORDINE_CAMPURI.find((c) => toate[c]);
    if (primul) {
      document.getElementById(`rezervare-${primul}`)?.focus();
      return;
    }
    setStep(3);
  }

  function handleSubmit() {
    setSubmitError(null);
    startTransition(async () => {
      const result = await createBookingAction({
        statieId, date: form.date, slot: form.slot,
        nume: form.nume.trim(), prenume: form.prenume.trim(),
        telefon: form.telefon.trim(),
        email: form.email.trim(),
        nrInmatriculare: form.nrInmatriculare.trim(),
        marcaModel: form.marcaModel.trim() || undefined,
        observatii: form.observatii.trim() || undefined,
        smsOptin: form.smsOptin,
      });
      if (result.success) {
        setStep(4);
        return;
      }
      if (result.cod === "slot_ocupat") {
        // Ora a fost luată între timp: orele zilei se reîncarcă, iar clientul alege alta.
        setForm((p) => ({ ...p, slot: "" }));
        setMesajSlot(result.error ?? "Ora aleasă nu mai este disponibilă. Alege altă oră.");
        setStep(1);
        void incarcaSloturi(form.date);
        return;
      }
      setSubmitError(result.error ?? "Programarea nu a putut fi trimisă. Încearcă din nou.");
    });
  }

  const selectedDateFormatted = form.date
    ? format(parseISO(form.date), "EEEE, d MMMM yyyy", { locale: ro })
    : "";

  const accentBg = { backgroundColor: accent };
  const accentBorder = { borderColor: accent };
  const accentText = { color: accent };

  const steps = [
    { n: 1, label: "Dată & Oră", icon: CalendarDays },
    { n: 2, label: "Date personale", icon: User },
    { n: 3, label: "Confirmare", icon: Car },
  ];

  const campProps = (camp: CampText) => ({
    id: `rezervare-${camp}`,
    value: form[camp],
    eroare: erori[camp],
    onBlur: () => valideazaCamp(camp),
    accent,
  });

  return (
    <div className="space-y-6">
      {/* Step indicator */}
      {step < 4 && (
        <ol className="flex items-center w-full gap-0" aria-label="Pașii programării">
          {steps.map((s, i) => {
            const Icon = s.icon;
            const done = step > s.n;
            const active = step === s.n;
            return (
              <li key={s.n} className="flex items-center flex-1" aria-current={active ? "step" : undefined}>
                {i > 0 && (
                  <div className="flex-1 h-px" style={done || active ? accentBg : { backgroundColor: "#E5E7EB" }} />
                )}
                <div className="flex flex-col items-center gap-1">
                  <div
                    className={cn(
                      "flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold shrink-0 transition-colors",
                      done ? "text-white" : active ? "bg-white border-2" : "bg-[#F3F4F6] text-[#6B7280]"
                    )}
                    style={done ? accentBg : active ? { ...accentBorder, ...accentText } : undefined}
                  >
                    {done ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : <Icon className="h-3.5 w-3.5" aria-hidden />}
                  </div>
                  <span
                    className={cn("text-[10px] font-medium text-center leading-tight",
                      active ? "" : done ? "text-[#374151]" : "text-[#6B7280]"
                    )}
                    style={active ? accentText : undefined}
                  >
                    {s.label}
                  </span>
                </div>
                {i < steps.length - 1 && (
                  <div className="flex-1 h-px" style={done ? accentBg : { backgroundColor: "#E5E7EB" }} />
                )}
              </li>
            );
          })}
        </ol>
      )}

      {/* STEP 1 */}
      {step === 1 && (
        <div className="space-y-5">
          {mesajSlot && (
            <div role="alert" className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-sm text-amber-800">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />{mesajSlot}
            </div>
          )}
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4">
            <div className="flex items-center justify-between mb-4">
              <button type="button" onClick={prevMonth} disabled={lunaAfisata <= lunaCurenta}
                aria-label="Luna anterioară"
                className="h-8 w-8 flex items-center justify-center rounded-xl border border-[#E5E7EB] hover:bg-[#F7F8FA] transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
                <ChevronLeft className="h-4 w-4 text-[#374151]" aria-hidden />
              </button>
              <span className="text-sm font-semibold text-[#111318]" aria-live="polite">
                {LUNI_RO[calMonth]} {calYear}
              </span>
              <button type="button" onClick={nextMonth} disabled={lunaAfisata >= lunaMaxima}
                aria-label="Luna următoare"
                className="h-8 w-8 flex items-center justify-center rounded-xl border border-[#E5E7EB] hover:bg-[#F7F8FA] transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
                <ChevronRight className="h-4 w-4 text-[#374151]" aria-hidden />
              </button>
            </div>
            <div className="grid grid-cols-7 mb-2" aria-hidden>
              {["Lu", "Ma", "Mi", "Jo", "Vi", "Sâ", "Du"].map((z) => (
                <div key={z} className="text-center text-[11px] font-medium text-[#6B7280] py-1">{z}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-0.5">
              {calDays().map((date, i) => {
                if (!date) return <div key={`e-${i}`} />;
                const dateStr = format(date, "yyyy-MM-dd");
                const inchisaDeStatie = inchise.has(dateStr);
                const isDisabled =
                  isBefore(date, today) || isBefore(maxDate, date) || !isOpen(date, programLucru) || inchisaDeStatie;
                const isSelected = form.date === dateStr;
                const isToday = format(today, "yyyy-MM-dd") === dateStr;
                const eticheta = format(date, "EEEE, d MMMM", { locale: ro });
                return (
                  <button key={dateStr} type="button" disabled={isDisabled}
                    onClick={() => selectDate(date)}
                    aria-pressed={isSelected}
                    aria-label={inchisaDeStatie ? `${eticheta}, închis` : eticheta}
                    title={inchisaDeStatie ? "Închis" : undefined}
                    className={cn(
                      "h-9 w-full rounded-xl text-xs font-medium transition-all",
                      isDisabled ? "text-[#D1D5DB] cursor-not-allowed" : "cursor-pointer",
                      inchisaDeStatie && !isBefore(date, today) && "line-through"
                    )}
                    style={
                      isSelected ? { ...accentBg, color: "white", fontWeight: "bold" } :
                      isToday && !isDisabled ? { border: `2px solid ${accent}`, ...accentText } :
                      undefined
                    }
                    onMouseEnter={(e) => {
                      if (!isDisabled && !isSelected) {
                        (e.currentTarget as HTMLButtonElement).style.backgroundColor = `${accent}15`;
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!isDisabled && !isSelected) {
                        (e.currentTarget as HTMLButtonElement).style.backgroundColor = "";
                      }
                    }}
                  >
                    {date.getDate()}
                  </button>
                );
              })}
            </div>
          </div>

          {form.date && (
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4">
              <div className="flex items-center gap-2 mb-3">
                <Clock className="h-4 w-4" style={accentText} aria-hidden />
                <span className="text-sm font-semibold text-[#111318]">
                  Ore disponibile — {selectedDateFormatted}
                </span>
              </div>
              {slotsLoading && (
                <div className="flex items-center gap-2 text-sm text-[#6B7280] py-4" role="status">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />Se încarcă...
                </div>
              )}
              {slotsError && (
                <div className="flex items-center gap-2 text-sm text-red-600 py-2" role="alert">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />{slotsError}
                </div>
              )}
              {!slotsLoading && !slotsError && slots.length === 0 && (
                <p className="text-sm text-[#6B7280] py-4 text-center">Niciun slot disponibil.</p>
              )}
              {!slotsLoading && slots.length > 0 && (
                <div className="grid grid-cols-4 gap-2">
                  {slots.map(({ slot, libere, total }) => {
                    const available = libere > 0;
                    const isSelected = form.slot === slot;
                    return (
                      <button key={slot} type="button" disabled={!available}
                        onClick={() => { if (available) { setField("slot", slot); setMesajSlot(null); } }}
                        aria-pressed={isSelected}
                        aria-label={available ? `Ora ${slot}` : `Ora ${slot}, ocupată`}
                        className={cn(
                          "flex flex-col items-center justify-center rounded-xl border py-2.5 text-xs font-medium transition-all",
                          !available && "border-[#E5E7EB] bg-[#F9FAFB] text-[#D1D5DB] cursor-not-allowed"
                        )}
                        style={
                          isSelected ? { ...accentBg, color: "white", borderColor: accent } :
                          available ? { borderColor: "#E5E7EB", cursor: "pointer" } : undefined
                        }
                      >
                        <span>{slot}</span>
                        {total > 1 && (
                          <span className="text-[9px] mt-0.5 opacity-70">
                            {available ? `${libere}/${total}` : "Ocupat"}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            className="w-full h-12 rounded-2xl text-white font-semibold text-sm transition-opacity disabled:opacity-40 flex items-center justify-center gap-2"
            style={accentBg}
            disabled={!step1Valid()}
            onClick={() => setStep(2)}
          >
            Continuă <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
          {!step1Valid() && (
            <p className="text-xs text-[#6B7280] text-center -mt-3">Alege o zi și o oră ca să continui.</p>
          )}
        </div>
      )}

      {/* STEP 2 */}
      {step === 2 && (
        <form
          className="space-y-5"
          noValidate
          onSubmit={(e) => { e.preventDefault(); continuaLaConfirmare(); }}
        >
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 space-y-4">
            <h3 className="text-sm font-semibold text-[#111318]">Date personale</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field {...campProps("prenume")} label="Prenume" obligatoriu name="given-name" autoComplete="given-name"
                onChange={(v) => setField("prenume", v)} placeholder="Ion" />
              <Field {...campProps("nume")} label="Nume" obligatoriu name="family-name" autoComplete="family-name"
                onChange={(v) => setField("nume", v)} placeholder="Popescu" />
            </div>
            <Field {...campProps("telefon")} label="Telefon" obligatoriu name="tel" autoComplete="tel" type="tel" inputMode="tel"
              onChange={(v) => setField("telefon", v)} placeholder="0722 123 456"
              hint="Număr din România sau, cu prefix, din Europa (ex. +39 333 1234567)." />
            <Field {...campProps("email")} label="Email (opțional)" name="email" autoComplete="email" type="email" inputMode="email"
              onChange={(v) => setField("email", v)} placeholder="exemplu@email.ro"
              hint="Primești confirmarea programării pe email." />
          </div>
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 space-y-4">
            <h3 className="text-sm font-semibold text-[#111318]">Date vehicul</h3>
            <Field {...campProps("nrInmatriculare")} label="Nr. înmatriculare" obligatoriu name="nr-inmatriculare" autoComplete="off"
              onChange={(v) => setField("nrInmatriculare", v.toUpperCase())} placeholder="B 123 ABC" />
            <Field {...campProps("marcaModel")} label="Marcă și model (opțional)" name="marca-model" autoComplete="off"
              onChange={(v) => setField("marcaModel", v)} placeholder="ex: Dacia Logan" />
            <div>
              <label htmlFor="rezervare-observatii" className="block text-xs font-medium text-[#374151] mb-1.5">Observații (opțional)</label>
              <textarea id="rezervare-observatii" name="observatii" value={form.observatii}
                onChange={(e) => setField("observatii", e.target.value)}
                maxLength={500}
                aria-invalid={!!erori.observatii}
                aria-describedby={erori.observatii ? "rezervare-observatii-eroare" : undefined}
                placeholder="Orice informații pentru stație..." rows={3}
                className="w-full text-base sm:text-sm rounded-xl border border-[#E5E7EB] px-3 py-2.5 outline-none resize-none text-[#111318] placeholder:text-[#9CA3AF]"
                onFocus={(e) => { e.currentTarget.style.borderColor = accent; e.currentTarget.style.boxShadow = `0 0 0 3px ${accent}20`; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = ""; e.currentTarget.style.boxShadow = ""; valideazaCamp("observatii"); }}
              />
              {erori.observatii && (
                <p id="rezervare-observatii-eroare" className="text-xs text-red-600 mt-1">{erori.observatii}</p>
              )}
            </div>
          </div>

          <label className="flex items-start gap-3 bg-white border border-[#E5E7EB] rounded-2xl p-4 cursor-pointer">
            <input
              type="checkbox"
              name="sms-optin"
              checked={form.smsOptin}
              onChange={(e) => setField("smsOptin", e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 rounded border-[#D1D5DB]"
              style={{ accentColor: accent }}
            />
            <span className="text-sm text-[#374151]">
              Vreau să primesc de la {numeStatie} SMS-uri de reamintire înainte de expirarea ITP și a programărilor.
              <span className="block text-xs text-[#6B7280] mt-1">
                Opțional. Te poți dezabona oricând.{" "}
                <a href="/confidentialitate" target="_blank" rel="noopener" className="underline" style={accentText}>
                  Cum folosim datele
                </a>
              </span>
            </span>
          </label>

          <div className="flex gap-3">
            <button type="button" className="flex-1 h-12 rounded-2xl border border-[#E5E7EB] text-[#374151] text-sm font-medium flex items-center justify-center gap-2 hover:bg-[#F9FAFB] transition-colors"
              onClick={() => setStep(1)}>
              <ChevronLeft className="h-4 w-4" aria-hidden />Înapoi
            </button>
            <button type="submit" className="flex-1 h-12 rounded-2xl text-white font-semibold text-sm transition-opacity flex items-center justify-center gap-2"
              style={accentBg}>
              Continuă <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </form>
      )}

      {/* STEP 3 */}
      {step === 3 && (
        <div className="space-y-4">
          <div className="rounded-2xl p-4 space-y-3 border" style={{ backgroundColor: `${accent}10`, borderColor: `${accent}30` }}>
            <h3 className="text-sm font-semibold" style={accentText}>Confirmare programare</h3>
            <ConfirmRow icon={CalendarDays} label="Data" value={selectedDateFormatted} accent={accent} />
            <ConfirmRow icon={Clock} label="Ora" value={form.slot} accent={accent} />
            <ConfirmRow icon={User} label="Persoană" value={`${form.prenume} ${form.nume} · ${form.telefon}`} accent={accent} />
            <ConfirmRow icon={Car} label="Vehicul" value={`${form.nrInmatriculare}${form.marcaModel ? ` · ${form.marcaModel}` : ""}`} accent={accent} />
          </div>
          {submitError && (
            <div role="alert" className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />{submitError}
            </div>
          )}
          <p className="text-xs text-[#6B7280]">
            Prin confirmare, datele de mai sus ajung la {numeStatie} pentru programarea ta.{" "}
            <a href="/confidentialitate" target="_blank" rel="noopener" className="underline" style={accentText}>
              Politica de confidențialitate
            </a>
          </p>
          <div className="flex gap-3">
            <button type="button" className="flex-1 h-12 rounded-2xl border border-[#E5E7EB] text-[#374151] text-sm font-medium flex items-center justify-center gap-2 hover:bg-[#F9FAFB] transition-colors"
              onClick={() => setStep(2)} disabled={isPending}>
              <ChevronLeft className="h-4 w-4" aria-hidden />Înapoi
            </button>
            <button type="button" className="flex-1 h-12 rounded-2xl text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
              style={accentBg} onClick={handleSubmit} disabled={isPending}>
              {isPending ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Se trimite...</> : "Confirmă programarea"}
            </button>
          </div>
        </div>
      )}

      {/* STEP 4 */}
      {step === 4 && (
        <div className="rounded-2xl border border-[#E5E7EB] p-8 flex flex-col items-center text-center gap-4 bg-white" role="status">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#DCFCE7]">
            <CheckCircle2 className="h-8 w-8 text-[#16A34A]" aria-hidden />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#111318]">Programare confirmată!</h2>
            <p className="text-sm text-[#6B7280] mt-1">Programarea ta a fost înregistrată cu succes.</p>
          </div>
          <div className="bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl px-4 py-3 w-full text-left space-y-1.5">
            <p className="text-xs text-[#6B7280]"><span className="font-medium text-[#374151]">Data:</span> {selectedDateFormatted}</p>
            <p className="text-xs text-[#6B7280]"><span className="font-medium text-[#374151]">Ora:</span> {form.slot}</p>
            <p className="text-xs text-[#6B7280]"><span className="font-medium text-[#374151]">Vehicul:</span> {form.nrInmatriculare}</p>
          </div>
          <p className="text-xs text-[#6B7280]">Vei fi contactat dacă intervin modificări. Te așteptăm!</p>
        </div>
      )}
    </div>
  );
}

function Field({
  id, label, value, onChange, onBlur, placeholder, type = "text", hint, accent, eroare,
  obligatoriu = false, name, autoComplete, inputMode,
}: {
  id: string; label: string; value: string; onChange: (v: string) => void; onBlur: () => void;
  placeholder?: string; type?: string; hint?: string; accent: string; eroare?: string;
  obligatoriu?: boolean; name: string; autoComplete: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
}) {
  const idEroare = `${id}-eroare`;
  const idHint = `${id}-hint`;
  const descrieri = eroare ? idEroare : hint ? idHint : undefined;
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-[#374151] mb-1.5">
        {label}{obligatoriu && <span aria-hidden> *</span>}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        value={value}
        required={obligatoriu}
        aria-required={obligatoriu || undefined}
        aria-invalid={!!eroare}
        aria-describedby={descrieri}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={cn(
          "w-full text-base sm:text-sm rounded-xl border px-3 py-2.5 outline-none text-[#111318] placeholder:text-[#9CA3AF] transition-all",
          eroare ? "border-red-400" : "border-[#E5E7EB]"
        )}
        onFocus={(e) => { e.currentTarget.style.borderColor = accent; e.currentTarget.style.boxShadow = `0 0 0 3px ${accent}20`; }}
        onBlur={(e) => { e.currentTarget.style.borderColor = ""; e.currentTarget.style.boxShadow = ""; onBlur(); }}
      />
      {eroare ? (
        <p id={idEroare} className="text-xs text-red-600 mt-1">{eroare}</p>
      ) : hint ? (
        <p id={idHint} className="text-[11px] text-[#6B7280] mt-1">{hint}</p>
      ) : null}
    </div>
  );
}

function ConfirmRow({ icon: Icon, label, value, accent }: {
  icon: React.ElementType; label: string; value: string; accent: string;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon className="h-4 w-4 mt-0.5 shrink-0" style={{ color: accent }} aria-hidden />
      <div className="min-w-0">
        <span className="text-xs font-medium text-[#374151]">{label}: </span>
        <span className="text-xs text-[#111318]">{value}</span>
      </div>
    </div>
  );
}
