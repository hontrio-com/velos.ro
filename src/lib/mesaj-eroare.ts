/**
 * O eroare de la Supabase (PostgREST / Postgres / Auth / Storage) sau de rețea → un mesaj în
 * română pentru utilizator (UX-12). Textul tehnic, în engleză, rămâne doar în jurnalul
 * serverului: nu se mai afișează „duplicate key value violates unique constraint …”.
 */
export function mesajEroare(err: unknown, context = "eroare"): string {
  const e = (err && typeof err === "object" ? err : { message: String(err ?? "") }) as {
    code?: unknown;
    message?: unknown;
    status?: unknown;
  };
  const cod = typeof e.code === "string" ? e.code : "";
  const text = typeof e.message === "string" ? e.message : "";
  const mic = text.toLowerCase();
  console.error(`[${context}]`, cod || "-", text);

  // Mesajele ridicate de funcțiile și trigger-ele noastre din bază sunt deja în română.
  if (cod === "P0001" && text) return text;
  // Supabase Auth (schimbarea / resetarea parolei).
  if (cod === "same_password") return "Parola nouă trebuie să fie diferită de cea veche.";
  if (cod === "weak_password") return "Parola e prea slabă. Folosește cel puțin 8 caractere, cu litere și cifre.";
  if (cod === "session_not_found" || cod === "session_expired" || cod === "refresh_token_not_found") {
    return "Sesiunea a expirat. Cere un link nou și încearcă din nou.";
  }
  if (cod === "over_request_rate_limit" || cod === "over_email_send_rate_limit") {
    return "Prea multe încercări. Așteaptă câteva minute și încearcă din nou.";
  }
  if (cod === "23505") return "Există deja o înregistrare cu aceleași date.";
  if (cod === "23503") return "Înregistrarea e legată de alte date (de exemplu, programări) și nu poate fi modificată așa.";
  if (["23502", "23514", "22P02", "22001", "22007", "22008"].includes(cod)) {
    return "Unele date nu sunt valide. Verifică formularul și încearcă din nou.";
  }
  if (cod === "42501" || mic.includes("row-level security") || mic.includes("permission denied")) {
    return "Nu ai drepturi pentru această acțiune.";
  }
  if (cod === "PGRST116") return "Înregistrarea nu a fost găsită. Reîncarcă pagina.";
  if (cod === "PGRST301" || e.status === 401 || mic.includes("jwt expired") || mic.includes("invalid jwt")) {
    return "Sesiunea a expirat. Autentifică-te din nou.";
  }
  if (cod === "57014" || mic.includes("timeout") || mic.includes("fetch failed") || mic.includes("network")) {
    return "Serverul nu a răspuns la timp. Verifică conexiunea și încearcă din nou.";
  }
  return "A apărut o eroare. Încearcă din nou; dacă se repetă, scrie-ne la contact@velos.ro.";
}
