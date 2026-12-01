// Periodicitatea ITP pentru autoturisme (M1) și autoutilitare ușoare (N1), conform
// regulilor RAR: la 2 ani până la 12 ani vechime, apoi anual. Fără anul fabricației
// nu se poate ști — propunerea e cea prudentă (1 an) și TREBUIE confirmată de om:
// un reminder trimis cu un an prea târziu înseamnă un ITP expirat și amendă.

export interface PropunereExpirare {
  /** Luni până la următorul ITP. */
  luni: 12 | 24;
  /** false = anul fabricației lipsește; data trebuie confirmată de operator. */
  sigur: boolean;
  motiv: string;
}

export function propunereExpirareItp(anFabricatie: number | null | undefined, dataInspectie: Date): PropunereExpirare {
  const anInspectie = dataInspectie.getFullYear();
  if (!anFabricatie || anFabricatie < 1900 || anFabricatie > anInspectie + 1) {
    return {
      luni: 12,
      sigur: false,
      motiv: "Anul fabricației lipsește: verifică dacă ITP-ul e anual (peste 12 ani vechime) sau la 2 ani.",
    };
  }
  const vechime = anInspectie - anFabricatie;
  return vechime > 12
    ? { luni: 12, sigur: true, motiv: `Vehicul de ${vechime} ani: ITP anual.` }
    : { luni: 24, sigur: true, motiv: `Vehicul de ${vechime} ani: ITP la 2 ani.` };
}
