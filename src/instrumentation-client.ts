import { initBotId } from "botid/client/core";

// Vercel BotID: verificare invizibilă (fără CAPTCHA) atașată cererilor POST — acțiunile
// server rulează pe calea paginii (/register, /login, /forgot-password, /<slug> pentru
// programarea online a stației). Serverul o citește doar acolo unde contează, cu
// esteBotBlocat() din src/lib/anti-bot.ts.
initBotId({
  protect: [{ path: "/*", method: "POST" }],
});
