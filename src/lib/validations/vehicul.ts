import { z } from "zod";
import { normalizeazaNr } from "@/lib/nr-inmatriculare";

export const vehiculSchema = z.object({
  client_id: z.string().uuid("ID client invalid"),
  // Forma din bază (trigger-ul din migrația 028): litere mari și cifre, fără spații.
  nr_inmatriculare: z
    .string()
    .transform((v) => normalizeazaNr(v))
    .refine((v) => v.length >= 2 && v.length <= 12, "Numărul de înmatriculare trebuie să aibă 2–12 litere și cifre"),
  serie_sasiu: z
    .string()
    .max(17)
    .optional()
    .or(z.literal("")),
  marca: z.string().min(2, "Minim 2 caractere").max(50),
  model: z.string().min(1, "Completează modelul").max(50),
  an_fabricatie: z
    .number({ error: "Scrie anul cu cifre (ex. 2015)" })
    .int("Scrie anul cu cifre (ex. 2015)")
    .min(1950, "An minim: 1950")
    .max(new Date().getFullYear() + 1, "Anul nu poate fi în viitor")
    .optional(),
  culoare: z.string().max(50).optional().or(z.literal("")),
  tip_vehicul: z
    .enum(["autoturism", "autoutilitara", "motocicleta", "remorca", "autobuz", "autocamion"])
    .optional(),
  combustibil: z.string().optional().or(z.literal("")),
  capacitate_cilindrica: z
    .number()
    .min(50)
    .max(10000)
    .optional(),
  expirare_itp: z.string().optional().or(z.literal("")),
  expirare_rca: z.string().optional().or(z.literal("")),
  expirare_rovinieta: z.string().optional().or(z.literal("")),
  observatii: z.string().max(500).optional().or(z.literal("")),
});

export type VehiculForm = z.infer<typeof vehiculSchema>;
