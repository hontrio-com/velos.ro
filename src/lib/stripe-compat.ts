/**
 * Compatibilitate intre versiunile de API Stripe.
 *
 * In API 2025-03-31.basil si ulterioare (SDK-ul e fixat pe 2026-04-22.dahlia)
 * Stripe a mutat/eliminat campuri pe care se baza webhook-ul:
 *   Subscription.current_period_start/end -> SubscriptionItem.current_period_start/end
 *   Invoice.subscription                  -> Invoice.parent.subscription_details.subscription
 *   InvoiceLineItem.price.id              -> InvoiceLineItem.pricing.price_details.price
 *
 * Functiile de mai jos citesc ambele forme, ca sa functioneze indiferent de
 * versiunea de API cu care este trimis evenimentul.
 */

/** Converteste un timestamp Stripe (secunde) in ISO; null daca lipseste sau e invalid. */
export function toIso(unixSeconds: unknown): string | null {
  if (typeof unixSeconds !== "number" || !Number.isFinite(unixSeconds)) return null;
  const d = new Date(unixSeconds * 1000);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Perioada: pe SubscriptionItem (API nou) sau direct pe Subscription (API vechi). */
type CuPerioada = { current_period_start?: unknown; current_period_end?: unknown };
type AbonamentStripe = (CuPerioada & { items?: { data?: CuPerioada[] | null } | null }) | null | undefined;

export function getPeriodStart(sub: unknown): string | null {
  const s = sub as AbonamentStripe;
  return toIso(s?.items?.data?.[0]?.current_period_start ?? s?.current_period_start);
}

export function getPeriodEnd(sub: unknown): string | null {
  const s = sub as AbonamentStripe;
  return toIso(s?.items?.data?.[0]?.current_period_end ?? s?.current_period_end);
}

/** Abonamentul de pe factură: id-ul sau obiectul extins. */
type RefAbonament = string | { id?: string | null } | null;
type DetaliiAbonament = { subscription?: RefAbonament } | null;

export function getInvoiceSubscriptionId(invoice: unknown): string | null {
  const inv = invoice as {
    parent?: { subscription_details?: DetaliiAbonament } | null;
    subscription_details?: DetaliiAbonament;
    subscription?: RefAbonament;
    lines?: { data?: { parent?: { subscription_item_details?: DetaliiAbonament } | null }[] | null } | null;
  } | null | undefined;
  const raw =
    inv?.parent?.subscription_details?.subscription ??
    inv?.subscription_details?.subscription ??
    inv?.subscription ??
    inv?.lines?.data?.[0]?.parent?.subscription_item_details?.subscription ??
    null;
  if (!raw) return null;
  return typeof raw === "string" ? raw : (raw.id ?? null);
}

/** Metadatele abonamentului (profile_id, plan, cycle) copiate pe factură. */
export function getInvoiceSubscriptionMetadata(invoice: unknown): Record<string, string> | null {
  type Detalii = { metadata?: Record<string, string> | null } | null;
  const inv = invoice as { parent?: { subscription_details?: Detalii } | null; subscription_details?: Detalii } | null;
  return inv?.parent?.subscription_details?.metadata ?? inv?.subscription_details?.metadata ?? null;
}

/** Linia de factură: prețul în pricing.price_details (API nou) sau în price (API vechi). */
type LinieFactura = { pricing?: { price_details?: { price?: unknown } | null } | null; price?: { id?: unknown } | null };

export function getInvoicePriceId(invoice: unknown): string | undefined {
  const inv = invoice as { lines?: { data?: LinieFactura[] | null } | null } | null | undefined;
  const line = inv?.lines?.data?.[0];
  const raw = line?.pricing?.price_details?.price ?? line?.price?.id;
  return typeof raw === "string" ? raw : undefined;
}
