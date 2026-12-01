// Avertismentele întoarse de programeaza_crm / reprogrameaza_crm (migrația 029):
// programarea nu se salvează până când personalul nu confirmă „Salvează oricum”.

const MESAJE: Record<string, string> = {
  in_afara_programului: "Ora e în afara programului stației.",
  zi_inchisa: "Stația e închisă în această zi sau la această oră.",
  slot_plin: "Toate liniile sunt ocupate la această oră.",
  vehicul_deja_programat: "Vehiculul are deja o programare activă în această zi.",
};

export function textAvertismente(coduri: string[]): string {
  return coduri.map((c) => MESAJE[c] ?? c).join(" ");
}
