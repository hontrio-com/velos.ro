import "server-only";

import { checkBotId } from "botid/server";

export const MESAJ_BOT = "Nu am putut verifica cererea. Reîncarcă pagina și încearcă din nou.";

/**
 * Vercel BotID pe formularele publice (cont nou, login, resetare, programare online), în
 * plus față de limitele pe IP / email. Fără CAPTCHA și fără chei externe.
 *
 * Pornește în modul de observare: un bot detectat se scrie doar în jurnal. Blocarea se
 * activează cu BOTID_BLOCHEAZA=1 (Vercel → Environment Variables), după câteva zile fără
 * oameni marcați greșit în jurnal. O eroare a verificării (de ex. tokenul OIDC lipsă) nu
 * blochează niciodată un om.
 *
 * @returns true = cererea trebuie refuzată
 */
export async function esteBotBlocat(context: string): Promise<boolean> {
  try {
    const verdict = await checkBotId();
    // Agenții verificați (ex. asistenți AI care programează în numele unui om) trec.
    if (!verdict.isBot || verdict.isVerifiedBot) return false;
    const blocheaza = process.env.BOTID_BLOCHEAZA === "1";
    console.warn(`[botid] ${context}: bot detectat (${blocheaza ? "blocat" : "doar jurnalizat"})`);
    return blocheaza;
  } catch (err) {
    console.error(`[botid] ${context}: verificarea nu a reușit, cererea trece`, err);
    return false;
  }
}
