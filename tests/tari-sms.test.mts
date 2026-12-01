import { taraTelefon, TARI_SMS } from "@/lib/phone";
let ok = 0, fail = 0;
const t = (nume: string, real: unknown, asteptat: unknown) => { if (real === asteptat) ok++; else { fail++; console.log("FAIL", nume, real, "asteptat", asteptat); } };
const permis = (n: string) => { const c = taraTelefon(n); return !!c && TARI_SMS.has(c); };
t("RO local", permis("0722123456"), true);
t("RO +40", permis("+40722123456"), true);
t("MD", permis("+37369123456"), true);
t("IT", permis("+393331234567"), true);
t("UK", permis("+447487629057"), true);
t("US", permis("+12025550143"), false);
t("Cuba (premium)", permis("+5352123456"), false);
t("invalid", permis("123"), false);
console.log(`tari sms: ${ok} ok, ${fail} fail`);

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (fail > 0) process.exitCode = 1;
