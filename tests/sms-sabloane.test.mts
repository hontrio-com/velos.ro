import { getBookingUrlSms, analizeazaSablon, textSablonCelMaiRauCaz, buildTemplateVars, SMS_MAX_SEGMENTE_SABLON } from "@/lib/sms-utils";
let ok = 0, fail = 0;
const eq = (n: string, a: unknown, b: unknown) => { const p = JSON.stringify(a) === JSON.stringify(b); p ? ok++ : fail++; if (!p) console.log("FAIL", n, JSON.stringify(a), "expected", JSON.stringify(b)); };
process.env.NEXT_PUBLIC_APP_URL = "https://www.velos.ro";
eq("link scurt www", getBookingUrlSms("itp-x"), "velos.ro/itp-x");
process.env.NEXT_PUBLIC_APP_URL = "https://velos.ro";
eq("link scurt apex", getBookingUrlSms("itp-x"), "velos.ro/itp-x");
process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3004";
eq("link local", getBookingUrlSms("itp-x"), "localhost:3004/itp-x");
process.env.NEXT_PUBLIC_APP_URL = "https://www.velos.ro";
eq("vars link", buildTemplateVars({ clientNume: "Ion Pop", nrInmatriculare: "B1", statieNume: "S", statieSlug: "abc" }).link_programare, "velos.ro/abc");
const st = { nume: "ITP EXEMPLU", telefon: "0722123456", slug: "itp-exemplu-ab12" };
eq("limita 1", SMS_MAX_SEGMENTE_SABLON, 1);
eq("sablon scurt 1 SMS", analizeazaSablon("Buna ziua, {{nume}}! ITP {{nr_inmatriculare}} expira pe {{data_expirare}}. {{link_programare}}", st).segmente, 1);
eq("sablon lung 2 SMS", analizeazaSablon("x".repeat(150) + " {{link_programare}}", st).segmente, 2);
eq("text cel mai rau caz contine link", textSablonCelMaiRauCaz("{{link_programare}}", st), "velos.ro/itp-exemplu-ab12");
eq("variabila necunoscuta ramane", textSablonCelMaiRauCaz("{{nume_client}}", st), "{{nume_client}}");
console.log(`${ok} ok, ${fail} fail`);

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (fail > 0) process.exitCode = 1;
