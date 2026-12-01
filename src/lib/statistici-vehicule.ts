"use client";

import { useQuery } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";

export interface StatisticiVehicule {
  total: number;
  expirati: number;
  expira_curand: number;
  valabile: number;
  fara_itp: number;
}

/**
 * Contoarele vehiculelor stației (total + categoriile ITP), dintr-o singură interogare
 * în bază (statistici_vehicule, migrația 030) — nu din descărcarea tuturor vehiculelor.
 * Aceeași cheie pentru statisticile de sus și filtrele listei.
 */
export function useStatisticiVehicule(statieId: string) {
  return useQuery({
    queryKey: ["vehicule-stats", statieId],
    queryFn: async (): Promise<StatisticiVehicule> => {
      const { data, error } = await createClient().rpc("statistici_vehicule", { p_statie_id: statieId });
      if (error) throw error;
      const d = (data ?? {}) as unknown as Partial<StatisticiVehicule>;
      return {
        total: d.total ?? 0,
        expirati: d.expirati ?? 0,
        expira_curand: d.expira_curand ?? 0,
        valabile: d.valabile ?? 0,
        fara_itp: d.fara_itp ?? 0,
      };
    },
  });
}
