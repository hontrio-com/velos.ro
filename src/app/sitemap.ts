import type { MetadataRoute } from "next";
import { createServiceClient } from "@/lib/supabase/service";

const BAZA = "https://www.velos.ro";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const prezentare: MetadataRoute.Sitemap = [
    { url: `${BAZA}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${BAZA}/register`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${BAZA}/termeni`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${BAZA}/confidentialitate`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${BAZA}/cookies`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${BAZA}/gdpr`, changeFrequency: "yearly", priority: 0.2 },
  ];

  const supabase = createServiceClient();
  // Paginile publice ale stațiilor: orice stație activă, mai puțin cele cu Smart Page
  // dezactivată din editor (acelea sunt neindexate).
  const [{ data: statii }, { data: inactive }, { data: actualizari }] = await Promise.all([
    supabase.from("statii").select("id, slug, updated_at").eq("activa", true),
    supabase.from("smart_page").select("statie_id").eq("activa", false),
    supabase.from("smart_page").select("statie_id, updated_at").eq("activa", true),
  ]);
  const ascunse = new Set((inactive ?? []).map((p) => p.statie_id));
  const modificari = new Map((actualizari ?? []).map((p) => [p.statie_id, p.updated_at]));

  const statiiPublice: MetadataRoute.Sitemap = (statii ?? [])
    .filter((s) => s.slug && !ascunse.has(s.id))
    .map((s) => ({
      url: `${BAZA}/${s.slug}`,
      lastModified: new Date(modificari.get(s.id) ?? s.updated_at ?? Date.now()),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    }));

  return [...prezentare, ...statiiPublice];
}
