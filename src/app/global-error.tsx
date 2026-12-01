"use client";

import { useEffect } from "react";

/**
 * Eroare în layout-ul rădăcină: înlocuiește tot documentul, deci are propriile
 * <html> / <body> și stiluri inline (stilurile globale nu se încarcă aici).
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;

  useEffect(() => {
    console.error("[eroare globala]", error);
  }, [error]);

  return (
    <html lang="ro">
      <body style={{ margin: 0, fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif", background: "#F7F8FA", color: "#111318" }}>
        <title>Eroare — Velos.ro</title>
        <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div
            role="alert"
            style={{ maxWidth: 420, width: "100%", background: "#fff", border: "1px solid #E5E7EB", borderRadius: 16, padding: 24, textAlign: "center" }}
          >
            <h1 style={{ fontSize: 20, margin: "0 0 8px" }}>Velos.ro nu s-a putut încărca</h1>
            <p style={{ fontSize: 14, color: "#4B5563", margin: "0 0 16px" }}>
              A apărut o problemă temporară. Încearcă din nou peste câteva momente.
            </p>
            {digest && <p style={{ fontSize: 12, color: "#6B7280", margin: "0 0 16px" }}>Cod de referință: {digest}</p>}
            <button
              type="button"
              onClick={() => retry()}
              style={{ background: "#1877F2", color: "#fff", border: 0, borderRadius: 12, padding: "10px 16px", fontSize: 14, fontWeight: 600, cursor: "pointer" }}
            >
              Încearcă din nou
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
