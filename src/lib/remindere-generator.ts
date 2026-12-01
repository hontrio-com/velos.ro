import type { Database } from "@/types/database.types";

export type TipReminder = Database["public"]["Enums"]["tip_reminder"];

export const TIP_CONFIG: Record<
  TipReminder,
  { label: string; labelShort: string; colorClass: string; bgClass: string; urgency: number }
> = {
  "30_zile":             { label: "ITP · 30 zile",          labelShort: "30z",  colorClass: "text-blue-600",   bgClass: "bg-blue-50",   urgency: 1 },
  "15_zile":             { label: "ITP · 15 zile",          labelShort: "15z",  colorClass: "text-blue-600",   bgClass: "bg-blue-50",   urgency: 2 },
  "7_zile":              { label: "ITP · 7 zile",           labelShort: "7z",   colorClass: "text-amber-600",  bgClass: "bg-amber-50",  urgency: 3 },
  "3_zile":              { label: "ITP · 3 zile",           labelShort: "3z",   colorClass: "text-amber-700",  bgClass: "bg-amber-100", urgency: 4 },
  "1_zi":                { label: "ITP · 1 zi",             labelShort: "1z",   colorClass: "text-red-600",    bgClass: "bg-red-50",    urgency: 5 },
  "expirat":             { label: "ITP · Expirat",          labelShort: "exp",  colorClass: "text-red-700",    bgClass: "bg-red-100",   urgency: 6 },
  "confirmare_programare": { label: "Confirmare",           labelShort: "conf", colorClass: "text-green-600",  bgClass: "bg-green-50",  urgency: 0 },
  "ziua_programarii":    { label: "Înainte de programare",  labelShort: "mâine",  colorClass: "text-[#1877F2]",  bgClass: "bg-[#EFF6FF]", urgency: 0 },
};

export const STATUS_CONFIG: Record<
  string,
  { label: string; colorClass: string; bgClass: string }
> = {
  pending: { label: "În așteptare", colorClass: "text-[#6B7280]",  bgClass: "bg-[#F7F8FA]" },
  in_trimitere: { label: "Se trimite…", colorClass: "text-[#1877F2]", bgClass: "bg-[#EFF6FF]" },
  trimis:  { label: "Trimis",       colorClass: "text-[#1877F2]",  bgClass: "bg-[#EFF6FF]" },
  livrat:  { label: "Livrat ✓",     colorClass: "text-[#15803D]",  bgClass: "bg-[#DCFCE7]" },
  eroare:  { label: "Eroare",       colorClass: "text-red-600",    bgClass: "bg-red-50"     },
  anulat:  { label: "Anulat",       colorClass: "text-[#6B7280]",  bgClass: "bg-[#F7F8FA]" },
};

// Șabloanele implicite (când stația nu are unul propriu și nici nu există unul
// global în sms_templates). Fără diacritice și scurte: cu cele mai lungi valori
// realiste (prenume de 12 litere, link și telefon reale) încap într-un singur SMS
// (160 de caractere) — vezi analizeazaSablon în src/lib/sms-utils.ts. Doar data
// expirării (nu „mâine" / „în N zile"): reminderul poate pleca și cu o zi mai târziu.
export const DEFAULT_TEMPLATES: Record<TipReminder, string> = {
  "30_zile":
    "Buna ziua, {{nume}}! ITP-ul vehiculului {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare online: {{link_programare}} sau tel. {{telefon_statie}}",
  "15_zile":
    "Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare: {{link_programare}} sau {{telefon_statie}}",
  "7_zile":
    "Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare: {{link_programare}} sau {{telefon_statie}}",
  "3_zile":
    "Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare: {{link_programare}} sau {{telefon_statie}}",
  "1_zi":
    "Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} expira pe {{data_expirare}}. Programare urgenta: {{link_programare}} sau {{telefon_statie}}",
  "expirat":
    "Buna ziua, {{nume}}! ITP-ul {{nr_inmatriculare}} a expirat pe {{data_expirare}}. Programare: {{link_programare}} sau {{telefon_statie}}",
  "confirmare_programare":
    "Programare confirmata la {{statie}}: {{nr_inmatriculare}}, {{data}}, ora {{ora}}. Pentru modificari: {{telefon_statie}}",
  "ziua_programarii":
    "Reminder: aveti programare ITP {{data}}, ora {{ora}}, la {{statie}} pentru {{nr_inmatriculare}}. Tel: {{telefon_statie}}",
};

export const PREVIEW_VARS: Record<string, string> = {
  nume: "Ion",
  nr_inmatriculare: "B-123-ABC",
  data_expirare: "12.06.2026",
  zile_ramase: "30",
  data: "luni 12 iun. 2026",
  ora: "10:00",
  statie: "Auto Test Cluj",
  telefon_statie: "0712 345 678",
  link_programare: "velos.ro/auto-test-cluj",
};

export const ALL_VARS = [
  "{{nume}}",
  "{{nr_inmatriculare}}",
  "{{data_expirare}}",
  "{{zile_ramase}}",
  "{{data}}",
  "{{ora}}",
  "{{statie}}",
  "{{telefon_statie}}",
  "{{link_programare}}",
];

export const ITP_TIPS: TipReminder[] = ["30_zile", "7_zile", "1_zi", "expirat"];
