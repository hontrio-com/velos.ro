import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { getStatieForUser } from "@/lib/get-user-statie";
import { redirect } from "next/navigation";
import { ClientiTable } from "@/components/clienti/clienti-table";
import type { ClientRow } from "@/components/clienti/clienti-columns";
import { FadeUp } from "@/components/layout/fade-up";
import { fetchAll } from "@/lib/fetch-all";

export const metadata: Metadata = { title: "Clienți" };

export default async function ClientiPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const statie = await getStatieForUser();

  if (!statie) redirect("/dashboard");

  // Rândurile vin deja agregate din bază (vehicule, programări, ultima programare,
  // total încasat): fără vehiculele și programările îmbricate ale fiecărui client.
  const [randuri, { data: statRaw }] = await Promise.all([
    fetchAll<ClientRow>((from, to) =>
      supabase.rpc("lista_clienti", { p_statie_id: statie.id }).range(from, to)
    ),
    supabase.rpc("statistici_clienti", { p_statie_id: statie.id }),
  ]);

  const clienti: ClientRow[] = randuri.map((c) => ({
    ...c,
    sms_optin: c.sms_optin ?? true,
    total_cheltuit: Number(c.total_cheltuit ?? 0),
  }));

  // KPI stats (din bază, o singură interogare)
  const stat = (statRaw ?? {}) as { total?: number; cu_sms?: number; activi_luna?: number };
  const totalClienti = stat.total ?? clienti.length;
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
        <ClientiTable data={clienti} statieId={statie.id} />
      </FadeUp>
    </div>
  );
}
