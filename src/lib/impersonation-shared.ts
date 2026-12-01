/**
 * Constante și tipuri pentru impersonare, fără dependențe de next/headers —
 * pot fi importate și din middleware (Edge runtime).
 */

export const ADMIN_SESSION_COOKIE = "itp_admin_session";
export const IMPERSONARE_COOKIE = "itp_impersonare";
export const DURATA_MINUTE = 60;

export interface ImpersonareMeta {
  target_id: string;
  target_email: string;
  target_name: string | null;
  admin_id: string;
  admin_email: string;
  started_at: number;
  expires_at: number;
  /**
   * Sesiunea Supabase deschisă pentru țintă (claim-ul `session_id` din JWT).
   * Sesiunea de admin se restaurează DOAR din această sesiune: un login nou al
   * clientului în același browser are altă sesiune și nu mai poate deveni admin.
   */
  session_id?: string;
}

/** Claim-ul `session_id` dintr-un access token Supabase (fără verificarea semnăturii). */
export function idSesiune(accessToken: string | null | undefined): string | null {
  const parte = accessToken?.split(".")[1];
  if (!parte) return null;
  try {
    const b64 = parte.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4))) as { session_id?: unknown };
    return typeof payload.session_id === "string" ? payload.session_id : null;
  } catch {
    return null;
  }
}

export function parseImpersonareCookie(raw: string | undefined): ImpersonareMeta | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ImpersonareMeta;
  } catch {
    return null;
  }
}
