// Starea reală a abonamentului unui cont de proprietar — sursa unică de adevăr
// pentru blocarea accesului (layout-ul dashboard-ului), pagina Abonament și
// cronul de remindere. Fără importuri de server: se poate folosi oriunde.

import type { SubscriptionStatus } from "@/lib/stripe-config";

export interface ProfilAbonament {
  plan?: string | null;
  subscription_status?: string | null;
  trial_expires_at?: string | null;
}

/**
 * - plan plătit cu status încă „trial" (webhook Stripe întârziat sau plan dat de
 *   admin) → activ;
 * - plan „trial" cu status „trial" / „active" (ex. „active" rămas după o
 *   retrogradare făcută de admin) → perioadă de probă, care expiră la
 *   trial_expires_at; plan „trial" cu „past_due" → abonament încheiat;
 * - altfel statusul din baza de date (active / past_due / canceled / trial_expired).
 */
export function stareEfectiva(
  p: ProfilAbonament | null | undefined,
  acum: number = Date.now()
): SubscriptionStatus {
  const status = (p?.subscription_status ?? "trial") as SubscriptionStatus;
  const plan = p?.plan ?? "trial";

  if (plan !== "trial") {
    return status === "trial" ? "active" : status;
  }

  if (status === "trial" || status === "active") {
    const expira = p?.trial_expires_at ? new Date(p.trial_expires_at).getTime() : NaN;
    return Number.isFinite(expira) && expira < acum ? "trial_expired" : "trial";
  }
  // Planul „trial" nu are o plată care să poată fi restantă: „past_due" aici e un
  // eveniment Stripe de plată eșuată procesat după anularea abonamentului (Stripe
  // nu garantează ordinea) — abonamentul s-a încheiat.
  if (status === "past_due") return "canceled";
  return status;
}

/**
 * Contul poate folosi platforma și primește remindere automate. „past_due" (plata
 * a eșuat, Stripe reîncearcă) păstrează accesul pe durata reîncercărilor; după
 * ultima reîncercare Stripe anulează abonamentul → „canceled" → fără acces.
 */
export function areAcces(stare: SubscriptionStatus): boolean {
  return stare === "active" || stare === "trial" || stare === "past_due";
}
