import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { getStatieForUser } from "@/lib/get-user-statie";
import { utilizatorCurent } from "@/lib/utilizator-curent";
import { redirect } from "next/navigation";
import { ClientiTable } from "@/components/clienti/clienti-table";
import type { ClientRow } from "@/components/clienti/clienti-columns";
import { FadeUp } from "@/components/layout/fade-up";
import { EroareIncarcarePagina } from "@/components/shared/eroare-incarcare";

export const metadata: Metadata = { title: "Clienți" };

/** Coloanele după care se poate sorta (aceleași în lista_clienti_pagina, migrația 036). */
const SORTARI = new Set(["nume", "telefon", "nr_vehicule", "nr_programari", "total_cheltuit", "sms_optin", "created_at"]);
const MARIMI = new Set([25, 50, 100]);

type Parametri = { [cheie: string]: string | string[] | undefined };
const unu = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function ClientiPage({ searchParams }: { searchParams: Promise<Parametri> }) {
  const [user, statie, parametri] = await Promise.all([utilizatorCurent(), getStatieForUser(), searchParams]);
  if (!user) redirect("/login");
  if (!statie) redirect("/dashboard");

  // Căutarea, sortarea și pagina vin din URL: se pot păstra, trimite și reîncărca (PERF-05).
  const cautare = unu(parametri.q).trim().slice(0, 100);
  const sortare = SORTARI.has(unu(parametri.sort)) ? unu(parametri.sort) : "created_at";
  const crescator = unu(parametri.dir) === "asc";
  const marimePagina = MARIMI.has(Number(unu(parametri.n))) ? Number(unu(parametri.n)) : 25;
  const pagina = Math.max(1, Math.min(10_000, Number.parseInt(unu(parametri.p), 10) || 1));

  const supabase = await createClient();
  // Doar pagina cerută, agregată și căutată în bază (înainte: toți clienții stației, ~1,1 MB).
  const [{ data: randuri, error }, { data: statRaw }] = await Promise.all([
    supabase.rpc("lista_clienti_pagina", {
      p_statie_id: statie.id,
      p_cautare: cautare || null,
      p_sortare: sortare,
      p_crescator: crescator,
      p_limita: marimePagina,
      p_deplasare: (pagina - 1) * marimePagina,
    }),
    supabase.rpc("statistici_clienti", { p_statie_id: statie.id }),
  ]);

  const clienti: ClientRow[] = (randuri ?? []).map((c) => ({
    id: c.id,
    statie_id: c.statie_id,
    nume: c.nume,
    prenume: c.prenume,
    telefon: c.telefon,
    email: c.email,
    sms_optin: c.sms_optin ?? true,
    created_at: c.created_at,
    nr_vehicule: c.nr_vehicule,
    nr_programari: c.nr_programari,
    ultima_programare: c.ultima_programare,
    total_cheltuit: Number(c.total_cheltuit ?? 0),
  }));
  const totalGasiti = Number(randuri?.[0]?.total ?? 0);

  // Pagina cerută e după capăt (ex. după ștergerea ultimilor clienți): prima pagină, cu
  // aceeași căutare și sortare (altfel s-ar afișa „niciun client găsit”).
  if (!error && clienti.length === 0 && pagina > 1) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(parametri)) {
      const valoare = unu(v);
      if (k !== "p" && valoare) params.set(k, valoare);
    }
    const qs = params.toString();
    redirect(qs ? `/clienti?${qs}` : "/clienti");
  }

  // KPI stats (din bază, o singură interogare)
  const stat = (statRaw ?? {}) as { total?: number; cu_sms?: number; activi_luna?: number };
  const totalClienti = stat.total ?? totalGasiti;
  const activiLuna = stat.activi_luna ?? 0;
  const pctSms = totalClienti > 0 ? Math.round(((stat.cu_sms ?? 0) / totalClienti) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <FadeUp delay={0}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-semibold text-[#111318] tracking-tight">Clienți</h1>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-[#F7F8FA] text-[#6B7280]">
              {totalClienti} clienți
            </span>
          </div>
        </div>
      </FadeUp>

      {/* KPI cards */}
      <FadeUp delay={0.06}>
        <div className="grid grid-cols-3 gap-4">
          {[
            { value: totalClienti, label: "Total clienți" },
            { value: activiLuna, label: "Activi luna curentă" },
            { value: `${pctSms}%`, label: "Cu SMS activ" },
          ].map(({ value, label }) => (
            <div key={label} className="bg-white border border-[#E5E7EB] rounded-xl p-4">
              <p className="text-2xl font-semibold text-[#111318] leading-none">{value}</p>
              <p className="text-xs text-[#6B7280] mt-1">{label}</p>
            </div>
          ))}
        </div>
      </FadeUp>

      {/* Table */}
      <FadeUp delay={0.12}>
        {error ? (
          <EroareIncarcarePagina ce="clienții" />
        ) : (
          <ClientiTable
            data={clienti}
            statieId={statie.id}
            total={totalGasiti}
            totalStatie={totalClienti}
            pagina={pagina}
            marimePagina={marimePagina}
            cautare={cautare}
            sortare={{ id: sortare, desc: !crescator }}
          />
        )}
      </FadeUp>
    </div>
  );
}
