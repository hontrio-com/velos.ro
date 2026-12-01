import "server-only";

import { createHash } from "node:crypto";
import { resend, FROM_EMAIL } from "@/lib/resend";
import { createServiceClient } from "@/lib/supabase/service";
import { anuntaAdministratorii } from "@/lib/notificari-admin";
import { curataMesaj } from "@/lib/curata-mesaj";

/** Ca inLimita, dar o eroare a bazei BLOCHEAZĂ (pentru alerte: fără avalanșă de emailuri). */
async function inLimitaStrict(cheie: string, fereastraSecunde: number, maxim: number): Promise<boolean> {
  const { data, error } = await createServiceClient().rpc("consuma_limita", {
    p_cheie: cheie.slice(0, 300),
    p_fereastra_secunde: fereastraSecunde,
    p_maxim: maxim,
  });
  return !error && data === true;
}

export interface ContextEroare {
  cale: string;
  metoda: string;
  tip: string;
  ruta: string;
}

/**
 * Alertă pe email (și în clopoțel) pentru administratori la o eroare de server în producție
 * (monitorizare fără un serviciu extern). Aceeași eroare: cel mult o dată la 6 ore; în
 * total cel mult 10 emailuri pe oră. Nu aruncă niciodată.
 */
export async function raporteazaEroare(eroare: unknown, ctx: ContextEroare): Promise<void> {
  try {
    const mesaj = eroare instanceof Error ? eroare.message : String(eroare);
    const digest =
      typeof eroare === "object" && eroare !== null && "digest" in eroare ? String(eroare.digest) : "";
    const cale = ctx.cale.split("?")[0]; // fără parametri (pot conține căutări, telefoane)
    const amprenta = createHash("sha256").update(`${ctx.ruta}|${digest || mesaj}`).digest("hex").slice(0, 16);

    // Întâi plafonul total (cel mult 10 pe oră), apoi aceeași eroare cel mult o dată la 6
    // ore: o eroare nouă venită când plafonul e atins nu rămâne „raportată” fără email.
    if (!(await inLimitaStrict("alerta-eroare:total", 3600, 10))) return;
    if (!(await inLimitaStrict(`alerta-eroare:${amprenta}`, 6 * 3600, 1))) return;

    const db = createServiceClient();
    const { data: admini } = await db.from("profiles").select("email").eq("is_admin", true);
    const destinatari = (admini ?? []).map((a) => a.email).filter((e): e is string => !!e);

    const rezumat = [
      `Pagina / acțiunea: ${ctx.metoda} ${cale}`,
      `Ruta: ${ctx.ruta} (${ctx.tip})`,
      digest ? `Cod de referință: ${digest}` : null,
      `Mesaj: ${curataMesaj(mesaj) || "—"}`,
      `Momentul: ${new Date().toLocaleString("ro-RO", { timeZone: "Europe/Bucharest" })}`,
      "",
      "Detaliile complete sunt în jurnalele Vercel (Logs), după codul de referință.",
    ]
      .filter((l) => l !== null)
      .join("\n");

    await anuntaAdministratorii(db, `Eroare de server pe ${cale}`, rezumat);
    if (destinatari.length > 0) {
      const { error } = await resend.emails.send({
        from: FROM_EMAIL,
        to: destinatari,
        subject: `[Velos] Eroare de server pe ${cale}`,
        text: rezumat,
      });
      if (error) console.error("[alerta-erori] emailul nu a plecat:", error.message);
    }
  } catch (err) {
    console.error("[alerta-erori] raportarea a eșuat:", err);
  }
}
