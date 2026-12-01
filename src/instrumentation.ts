import type { Instrumentation } from "next";

/**
 * Erorile de server din producție (pagini, acțiuni, rute API, proxy): alertă pe email și în
 * clopoțelul administratorilor, cu limite anti-avalanșă (src/lib/alerta-erori.ts). Fără un
 * serviciu extern de monitorizare; detaliile rămân în jurnalele Vercel.
 */
export const onRequestError: Instrumentation.onRequestError = async (eroare, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.VERCEL_ENV !== "production") return;
  const { raporteazaEroare } = await import("@/lib/alerta-erori");
  await raporteazaEroare(eroare, {
    cale: request.path,
    metoda: request.method,
    tip: context.routeType,
    ruta: context.routePath,
  });
};
