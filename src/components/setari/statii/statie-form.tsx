"use client";

import { useState, useEffect, useTransition, useRef, useCallback } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  FileText, MapPin, Clock, DollarSign, MessageSquare,
  Settings, Check, Loader2, AlertTriangle, Power, Star,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Link from "next/link";
import { Switch } from "@/components/ui/switch";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { slugify } from "@/lib/utils/slugify";
import {
  updateStatieAction,
  updateLogoAction,
  deleteLogoAction,
  updateTarifeAction,
  updateSetariSmsAction,
  updateRecenziiAction,
  toggleStatieActivaAction,
} from "@/lib/actions/statii";
import { statieBaseSchema, locatieSchema, programSchema } from "@/lib/validations/statie";
import { ProgramEditor, type ProgramLucru } from "./program-editor";
import { LocationPicker } from "./location-picker";
import { LogoUploader } from "./logo-uploader";
import { TarifeEditor, type TarifeMap } from "./tarife-editor";
import { DeleteStatieDialog } from "./delete-statie-dialog";
import { ProgramareOnlineSetari } from "./programare-online-setari";
import type { StatieExtinsa, SetariStatie } from "@/types/database.types";
import type { z } from "zod";

type BaseForm = z.infer<typeof statieBaseSchema>;
type LocatieFormType = z.infer<typeof locatieSchema>;
type ProgramFormType = z.infer<typeof programSchema>;

const TABS = [
  { id: "general", label: "Informații generale", icon: FileText },
  { id: "locatie", label: "Locație", icon: MapPin },
  { id: "program", label: "Program & Capacitate", icon: Clock },
  { id: "tarife", label: "Tarife", icon: DollarSign },
  { id: "sms", label: "Remindere SMS", icon: MessageSquare },
  { id: "recenzii", label: "Recenzii Google", icon: Star },
  { id: "avansat", label: "Avansat", icon: Settings },
] as const;

type TabId = (typeof TABS)[number]["id"];

function AutoSaveIndicator({ status }: { status: "idle" | "saving" | "saved" }) {
  if (status === "idle") return null;
  return (
    <span className="text-xs text-muted-foreground flex items-center gap-1">
      {status === "saving" ? (
        <>
          <Loader2 className="h-3 w-3 animate-spin" />
          Salvare...
        </>
      ) : (
        <>
          <Check className="h-3 w-3 text-green-500" />
          Salvat
        </>
      )}
    </span>
  );
}

interface StatieFormProps {
  statie: StatieExtinsa;
  setari: SetariStatie | null;
}

export function StatieForm({ statie: initialStatie, setari: initialSetari }: StatieFormProps) {
  const [activeTab, setActiveTab] = useState<TabId>("general");
  const [isPending, startTransition] = useTransition();
  const [autoSaveStatus, setAutoSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [statie, setStatie] = useState(initialStatie);
  const [setari, setSetari] = useState(initialSetari);

  // Program state
  const [programLucru, setProgramLucru] = useState<ProgramLucru>(
    (statie.program_lucru as ProgramLucru | null) ?? {
      luni: { start: "08:00", end: "17:00" }, marti: { start: "08:00", end: "17:00" },
      miercuri: { start: "08:00", end: "17:00" }, joi: { start: "08:00", end: "17:00" },
      vineri: { start: "08:00", end: "17:00" }, sambata: null, duminica: null,
    }
  );
  const [durataSlot, setDurataSlot] = useState(statie.durata_slot_minute);
  const [nrLinii, setNrLinii] = useState(statie.nr_linii);

  // Tarife state
  const [tarife, setTarife] = useState<TarifeMap>(
    (setari?.tarife as TarifeMap | null) ?? {}
  );

  // SMS state
  // Fără rând în setari_statie, SMS-urile sunt pornite (valoarea implicită din baza
  // de date): formularul nu trebuie să afișeze — și apoi să salveze — „oprit".
  const [smsActiv, setSmsActiv] = useState(setari?.sms_activ ?? true);
  const [smsToggles, setSmsToggles] = useState({
    reminder_30_zile: setari?.reminder_30_zile ?? false,
    reminder_15_zile: setari?.reminder_15_zile ?? false,
    reminder_7_zile: setari?.reminder_7_zile ?? false,
    reminder_3_zile: setari?.reminder_3_zile ?? true,
    reminder_1_zi: setari?.reminder_1_zi ?? false,
    reminder_expirat: setari?.reminder_expirat ?? false,
    reminder_confirmare: setari?.reminder_confirmare ?? true,
    reminder_ziua_programarii: setari?.reminder_ziua_programarii ?? true,
  });
  // Recenzii state
  const [recenziiActiv, setRecenziiActiv] = useState(setari?.recenzii_activ ?? false);
  const [googleReviewUrl, setGoogleReviewUrl] = useState(setari?.google_review_url ?? "");

  // General form
  const baseForm = useForm<BaseForm>({
    resolver: zodResolver(statieBaseSchema),
    defaultValues: {
      nume: statie.nume, slug: statie.slug, telefon: statie.telefon ?? "",
      email: statie.email ?? "", website: statie.website ?? "",
      cui: statie.cui ?? "", nr_autorizatie_rar: statie.nr_autorizatie_rar ?? "",
    },
  });

  // Locatie form
  const locatieForm = useForm<LocatieFormType>({
    resolver: zodResolver(locatieSchema),
    defaultValues: {
      judet: statie.judet ?? "", localitate: statie.localitate ?? "",
      adresa: statie.adresa ?? "", cod_postal: statie.cod_postal ?? "",
      lat: statie.lat ?? undefined, lng: statie.lng ?? undefined,
    },
  });

  // Auto-save helper
  const triggerAutoSave = useCallback(
    (fn: () => Promise<void>) => {
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
      autoSaveTimer.current = setTimeout(async () => {
        setAutoSaveStatus("saving");
        await fn();
        setAutoSaveStatus("saved");
        setTimeout(() => setAutoSaveStatus("idle"), 2000);
      }, 1500);
    },
    []
  );

  // ── Salvări ────────────────────────────────────────────────────

  async function saveGeneral(data: BaseForm) {
    startTransition(async () => {
      const r = await updateStatieAction(statie.id, "base", data);
      if ("error" in r) toast.error(r.error);
      else toast.success("Informații salvate!");
    });
  }

  async function saveLocatie(data: LocatieFormType) {
    startTransition(async () => {
      const r = await updateStatieAction(statie.id, "locatie", data);
      if ("error" in r) toast.error(r.error);
      else toast.success("Locație salvată!");
    });
  }

  async function saveProgram() {
    startTransition(async () => {
      const r = await updateStatieAction(statie.id, "program", {
        program_lucru: programLucru,
        durata_slot_minute: durataSlot,
        nr_linii: nrLinii,
      });
      if ("error" in r) toast.error(r.error);
      else toast.success("Program salvat!");
    });
  }

  async function saveTarife() {
    startTransition(async () => {
      const r = await updateTarifeAction(statie.id, tarife);
      if ("error" in r) toast.error(r.error);
      else toast.success("Tarife salvate!");
    });
  }

  async function saveSms() {
    startTransition(async () => {
      const r = await updateSetariSmsAction(statie.id, {
        sms_activ: smsActiv,
        ...smsToggles,
      });
      if ("error" in r) toast.error(r.error);
      else toast.success("Setări SMS salvate!");
    });
  }

  async function saveRecenzii() {
    startTransition(async () => {
      const r = await updateRecenziiAction(statie.id, {
        recenzii_activ: recenziiActiv,
        google_review_url: googleReviewUrl,
      });
      if ("error" in r) toast.error(r.error);
      else toast.success("Setări recenzii salvate!");
    });
  }

  async function handleLogoUpload(blob: Blob) {
    const fd = new FormData();
    fd.append("file", blob, "logo.png");
    const r = await updateLogoAction(statie.id, fd);
    if ("error" in r) throw new Error(r.error);
  }

  async function handleLogoDelete() {
    const r = await deleteLogoAction(statie.id);
    if ("error" in r) throw new Error(r.error);
  }



  const tabContent: Record<TabId, React.ReactNode> = {
    // ── Tab 1: General ─────────────────────────────────────────
    general: (
      <form onSubmit={baseForm.handleSubmit(saveGeneral)} className="space-y-8">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-base">Informații generale</h3>
            <p className="text-sm text-muted-foreground mt-0.5">Date principale ale stației</p>
          </div>
          <AutoSaveIndicator status={autoSaveStatus} />
        </div>

        {/* Stare */}
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">Stare</p>
          <div className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-4 py-3.5">
            <div className="flex items-center gap-3">
              <div className={cn(
                "flex h-8 w-8 items-center justify-center rounded-lg transition-colors",
                statie.activa ? "bg-green-50" : "bg-muted"
              )}>
                <Power className={cn("h-4 w-4", statie.activa ? "text-green-600" : "text-muted-foreground")} />
              </div>
              <div>
                <p className="text-sm font-medium leading-none">Stație activă</p>
                <p className="text-xs text-muted-foreground mt-0.5">Vizibilă în booking public</p>
              </div>
            </div>
            <Switch
              checked={statie.activa}
              onCheckedChange={async (v) => {
                const r = await toggleStatieActivaAction(statie.id, v);
                if ("error" in r) {
                  toast.error(r.error);
                  return;
                }
                setStatie((s) => ({ ...s, activa: v }));
                toast.success(v ? "Stație activată" : "Stație dezactivată");
              }}
            />
          </div>
        </div>

        {/* Identitate */}
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">Identitate</p>
          <div className="space-y-2">
            <Label>Logo stație</Label>
            <div className="flex justify-start">
              <LogoUploader
                currentUrl={statie.logo_url}
                onUpload={handleLogoUpload}
                onDelete={handleLogoDelete}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="statie-form-nume-statie">Nume stație <span className="text-destructive">*</span></Label>
            <Input id="statie-form-nume-statie" {...baseForm.register("nume")} />
            {baseForm.formState.errors.nume && (
              <p className="text-xs text-destructive flex items-center gap-1">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                {baseForm.formState.errors.nume.message}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="statie-form-slug-url">Slug URL <span className="text-destructive">*</span></Label>
            <Input id="statie-form-slug-url" {...baseForm.register("slug")} />
            <p className="text-xs text-muted-foreground">Folosit în link-ul de booking public</p>
            {baseForm.formState.errors.slug && (
              <p className="text-xs text-destructive flex items-center gap-1">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                {baseForm.formState.errors.slug.message}
              </p>
            )}
          </div>
        </div>

        <div className="border-t border-[#E5E7EB]" />

        {/* Contact */}
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">Contact</p>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="statie-form-telefon">Telefon <span className="text-destructive">*</span></Label>
              <Input id="statie-form-telefon" {...baseForm.register("telefon")} placeholder="0722 123 456 sau +39 333 1234567" />
              {baseForm.formState.errors.telefon && (
                <p className="text-xs text-destructive flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  {baseForm.formState.errors.telefon.message}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="statie-form-email">Email</Label>
              <Input id="statie-form-email" {...baseForm.register("email")} type="email" placeholder="contact@statie.ro" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="statie-form-website">Website</Label>
            <Input id="statie-form-website" {...baseForm.register("website")} placeholder="https://statie.ro" />
          </div>
        </div>

        <div className="border-t border-[#E5E7EB]" />

        {/* Date fiscale */}
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
            Date fiscale <span className="normal-case font-normal">(opțional)</span>
          </p>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="statie-form-cui">CUI</Label>
              <Input id="statie-form-cui" {...baseForm.register("cui")} placeholder="RO12345678" />
              {baseForm.formState.errors.cui && (
                <p className="text-xs text-destructive flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  {baseForm.formState.errors.cui.message}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="statie-form-nr-autorizatie-rar">Nr. autorizație RAR</Label>
              <Input id="statie-form-nr-autorizatie-rar" {...baseForm.register("nr_autorizatie_rar")} placeholder="ITP-0000/2024" />
            </div>
          </div>
        </div>

        <Button type="submit" disabled={isPending} className="w-full">
          {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Salvează modificările
        </Button>
      </form>
    ),

    // ── Tab 2: Locatie ──────────────────────────────────────────
    locatie: (
      <form onSubmit={locatieForm.handleSubmit(saveLocatie)} className="space-y-5">
        <h3 className="font-semibold mb-2">Locație</h3>
        <LocationPicker
          judet={locatieForm.watch("judet")}
          localitate={locatieForm.watch("localitate")}
          adresa={locatieForm.watch("adresa")}
          codPostal={locatieForm.watch("cod_postal") ?? ""}
          lat={statie.lat ?? undefined}
          lng={statie.lng ?? undefined}
          onJudetChange={(v) => locatieForm.setValue("judet", v, { shouldValidate: true })}
          onLocalitateChange={(v) => locatieForm.setValue("localitate", v)}
          onAdresaChange={(v) => locatieForm.setValue("adresa", v)}
          onCodPostalChange={(v) => locatieForm.setValue("cod_postal", v)}
          onCoordsChange={(lat, lng) => {
            locatieForm.setValue("lat", lat);
            locatieForm.setValue("lng", lng);
          }}
          errors={{
            judet: locatieForm.formState.errors.judet?.message,
            localitate: locatieForm.formState.errors.localitate?.message,
            adresa: locatieForm.formState.errors.adresa?.message,
          }}
        />
        <Button type="submit" disabled={isPending} className="w-full mt-4">
          {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Salvează locația
        </Button>
      </form>
    ),

    // ── Tab 3: Program ──────────────────────────────────────────
    program: (
      <div className="space-y-8">
        <div>
          <h3 className="font-semibold text-base">Program și capacitate</h3>
          <p className="text-sm text-muted-foreground mt-0.5">Orarul de lucru și numărul de linii de inspecție</p>
        </div>
        <ProgramEditor
          value={programLucru}
          onChange={setProgramLucru}
          durataSlot={durataSlot}
          nrLinii={nrLinii}
          onDurataChange={setDurataSlot}
          onNrLiniiChange={setNrLinii}
        />
        <Button onClick={saveProgram} disabled={isPending} className="w-full">
          {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Salvează programul
        </Button>

        <ProgramareOnlineSetari
          statieId={statie.id}
          bookingActiv={!!statie.booking_activ}
          onBookingActivChange={(activ) => setStatie((s) => ({ ...s, booking_activ: activ }))}
        />
      </div>
    ),

    // ── Tab 4: Tarife ───────────────────────────────────────────
    tarife: (
      <div className="space-y-8">
        <div>
          <h3 className="font-semibold text-base">Tarife per tip vehicul</h3>
          <p className="text-sm text-muted-foreground mt-0.5">Prețurile apar în pagina de booking public dacă opțiunea este activată</p>
        </div>
        <TarifeEditor value={tarife} onChange={setTarife} />
        <Button onClick={saveTarife} disabled={isPending} className="w-full">
          {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Salvează tarifele
        </Button>
      </div>
    ),

    // ── Tab 5: SMS ──────────────────────────────────────────────
    sms: (
      <div className="space-y-8">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-base">Remindere SMS</h3>
            <p className="text-sm text-muted-foreground mt-0.5">Notificări automate către clienți via SMSO.ro</p>
          </div>
          <Switch
            checked={smsActiv}
            onCheckedChange={setSmsActiv}
          />
        </div>

        {smsActiv && (
          <>
            {/* Info platformă */}
            <div className="p-3 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-sm text-[#1877F2]">
              SMS-urile sunt trimise prin platforma Velos. Se consumă întâi
              SMS-urile incluse în plan (dacă planul tău include), apoi creditul
              SMS cumpărat. Soldul se vede în bara din meniul lateral.
            </div>

            {/* Toggleuri remindere ITP */}
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">Reminder ITP expirat</p>
              {[
                { key: "reminder_30_zile", label: "Cu 30 de zile înainte" },
                { key: "reminder_15_zile", label: "Cu 15 zile înainte" },
                { key: "reminder_7_zile", label: "Cu 7 zile înainte" },
                { key: "reminder_3_zile", label: "Cu 3 zile înainte" },
                { key: "reminder_1_zi", label: "Cu 1 zi înainte" },
                { key: "reminder_expirat", label: "După expirare (primele 7 zile)" },
              ].map(({ key, label }) => (
                <div key={key} className="flex items-center justify-between">
                  <Label className="text-sm font-normal cursor-pointer">{label}</Label>
                  <Switch
                    checked={smsToggles[key as keyof typeof smsToggles]}
                    onCheckedChange={(v) =>
                      setSmsToggles((prev) => ({ ...prev, [key]: v }))
                    }
                  />
                </div>
              ))}
            </div>

            {/* Toggleuri programare */}
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">Reminder programare</p>
              {[
                { key: "reminder_ziua_programarii", label: "Cu o zi înainte de programare (trimis în jur de 10:00, pentru programările de a doua zi)" },
              ].map(({ key, label }) => (
                <div key={key} className="flex items-center justify-between">
                  <Label className="text-sm font-normal cursor-pointer">{label}</Label>
                  <Switch
                    checked={smsToggles[key as keyof typeof smsToggles]}
                    onCheckedChange={(v) =>
                      setSmsToggles((prev) => ({ ...prev, [key]: v }))
                    }
                  />
                </div>
              ))}
            </div>

            {/* Textele SMS se editează într-un singur loc: Remindere → Șabloane
                (tabelul sms_templates, citit de cron și de trimiterile manuale). */}
            <div className="p-3 rounded-lg bg-white border border-[#E5E7EB] text-sm text-[#374151]">
              <p className="font-medium text-[#111318]">Textele mesajelor</p>
              <p className="text-xs text-[#6B7280] mt-1">
                Textele SMS se modifică din{" "}
                <Link href="/remindere" className="text-[#1877F2] font-medium hover:underline">
                  Remindere → Șabloane
                </Link>
                . Acolo vezi și câte SMS-uri consumă fiecare mesaj. Diacriticele se înlocuiesc
                automat la trimitere, ca un mesaj să nu coste de 2-3 ori mai mult.
              </p>
            </div>
          </>
        )}

        <Button onClick={saveSms} disabled={isPending} className="w-full">
          {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Salvează setările SMS
        </Button>
      </div>
    ),

    // ── Tab 6: Recenzii ─────────────────────────────────────────
    recenzii: (
      <div className="space-y-8">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-base">Recenzii Google automate</h3>
            <p className="text-sm text-muted-foreground mt-0.5">
              Trimite un SMS cu link de recenzie la finalul fiecărui ITP
            </p>
          </div>
          <Switch checked={recenziiActiv} onCheckedChange={setRecenziiActiv} />
        </div>

        {recenziiActiv && (
          <>
            <div className="p-3 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-sm text-[#1877F2]">
              SMS-ul se trimite automat când o programare este marcată ca{" "}
              <strong>Finalizat</strong>. Clientul primește linkul direct pe telefon.
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="statie-form-link-recenzie-google-maps">Link recenzie Google Maps</Label>
              <Input id="statie-form-link-recenzie-google-maps"
                value={googleReviewUrl}
                onChange={(e) => setGoogleReviewUrl(e.target.value)}
                placeholder="https://g.page/r/..."
                type="url"
              />
              <p className="text-xs text-muted-foreground">
                Găsești linkul în Google Business Profile → Obțineți recenzii.
              </p>
            </div>

            {googleReviewUrl && (
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-4 space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#6B7280] mb-2">
                  Previzualizare SMS
                </p>
                <p className="text-sm text-[#374151] leading-relaxed">
                  Multumim ca ati ales <strong>{statie.nume}</strong> pentru ITP! Ne-ar ajuta mult o recenzie:{" "}
                  <span className="text-[#1877F2] break-all">{googleReviewUrl}</span>
                </p>
              </div>
            )}
          </>
        )}

        <Button onClick={saveRecenzii} disabled={isPending} className="w-full">
          {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Salvează setările recenzii
        </Button>
      </div>
    ),

    // ── Tab 7: Avansat ──────────────────────────────────────────
    avansat: (
      <div className="space-y-8">
        <div>
          <h3 className="font-semibold text-base">Setări avansate</h3>
          <p className="text-sm text-muted-foreground mt-0.5">Acțiuni care afectează starea stației</p>
        </div>

        <Card className="border-destructive/30">
          <CardContent className="p-5 space-y-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-destructive/70">Zona periculoasă</p>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Dezactivează stația</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Stația nu va mai fi vizibilă în booking public
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  const r = await toggleStatieActivaAction(statie.id, false);
                  if ("success" in r) {
                    setStatie((s) => ({ ...s, activa: false }));
                    toast.success("Stație dezactivată");
                  }
                }}
              >
                Dezactivează
              </Button>
            </div>

            <div className="border-t border-[#E5E7EB] pt-4 flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-destructive">Șterge stația</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Acțiune ireversibilă. Toate datele vor fi șterse.
                </p>
              </div>
              <DeleteStatieDialog statieId={statie.id} statieNume={statie.nume} />
            </div>
          </CardContent>
        </Card>
      </div>
    ),
  };

  return (
    <div className="flex gap-6 xl:gap-8">
      {/* Sidebar tabs */}
      <aside className="w-56 shrink-0 hidden md:block">
        <nav className="space-y-0.5 sticky top-20 rounded-xl border border-[#E5E7EB] bg-white p-2">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "w-full flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors text-left",
                  isActive
                    ? "bg-[#EFF6FF] text-[#1877F2]"
                    : "text-[#6B7280] hover:bg-[#F9FAFB] hover:text-[#111318]"
                )}
              >
                <div className={cn(
                  "flex h-7 w-7 items-center justify-center rounded-md shrink-0 transition-colors",
                  isActive ? "bg-[#1877F2]/10" : "bg-[#F3F4F6]"
                )}>
                  <Icon className="h-3.5 w-3.5" />
                </div>
                {tab.label}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Mobile tabs */}
      <div className="md:hidden w-full mb-4">
        <Accordion>
          {TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <AccordionItem key={tab.id} value={tab.id}>
                <AccordionTrigger
                  onClick={() => setActiveTab(tab.id)}
                  className="text-sm font-medium"
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-4 w-4" />
                    {tab.label}
                  </span>
                </AccordionTrigger>
                <AccordionContent>
                  <div className="pt-2">{tabContent[tab.id]}</div>
                </AccordionContent>
              </AccordionItem>
            );
          })}
        </Accordion>
      </div>

      {/* Tab content (desktop) */}
      <div className="flex-1 min-w-0 hidden md:block">
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-6">
          {tabContent[activeTab]}
        </div>
      </div>
    </div>
  );
}
