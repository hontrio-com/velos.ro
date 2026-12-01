import { detecteazaColoane, normalizeazaRand, parseazaData, parseazaDa } from "@/lib/import-clienti";
let ok = 0, fail = 0;
const eq = (n: string, a: unknown, b: unknown) => { const p = JSON.stringify(a) === JSON.stringify(b); p ? ok++ : fail++; if (!p) console.log("FAIL", n, JSON.stringify(a), "expected", JSON.stringify(b)); };

// coloane (diacritice, punctuație, majuscule)
eq("detectare", detecteazaColoane(["Nume", "Prenume", "Telefon mobil", "Nr. Înmatriculare", "Marcă", "Data ITP", "E-mail"]), {
  nume: "Nume", prenume: "Prenume", telefon: "Telefon mobil", email: "E-mail",
  nr_inmatriculare: "Nr. Înmatriculare", marca: "Marcă", expirare_itp: "Data ITP",
});
eq("nume complet", detecteazaColoane(["Nume complet", "Tel"]), { nume: "Nume complet", telefon: "Tel" });
eq("Nr. (numarul randului) nu e numarul auto", detecteazaColoane(["Nr.", "Nume", "Telefon"]).nr_inmatriculare, undefined);
eq("nr auto recunoscut", detecteazaColoane(["Nr auto"]).nr_inmatriculare, "Nr auto");

// date
eq("data RO", parseazaData("31.12.2026"), "2026-12-31");
eq("data cu slash", parseazaData("5/3/2027"), "2027-03-05");
eq("data ISO", parseazaData("2026-07-01"), "2026-07-01");
eq("data ISO cu ora", parseazaData("2026-07-01 00:00:00"), "2026-07-01");
eq("an scurt", parseazaData("01-02-27"), "2027-02-01");
eq("31 februarie", parseazaData("31.02.2027"), null);
eq("text", parseazaData("anul viitor"), null);
eq("gol", parseazaData(""), null);

// da / nu
eq("da", parseazaDa("DA"), true);
eq("x", parseazaDa("x"), true);
eq("nu", parseazaDa("Nu"), false);
eq("necunoscut", parseazaDa("poate"), null);

// rânduri
const r = normalizeazaRand(2, { nume: "  Popescu  ", prenume: "Ion", telefon: "0722 123 456", email: "ION@Exemplu.RO", nr_inmatriculare: "b 123-abc", marca: "Dacia", expirare_itp: "31.12.2026", sms_optin: "da" });
eq("rand valid", r.ok && r.rand, { rand: 2, nume: "Popescu", prenume: "Ion", telefon: "0722123456", email: "ion@exemplu.ro", nr_inmatriculare: "B123ABC", marca: "Dacia", model: null, expirare_itp: "2026-12-31", sms_optin: true });
eq("fara nume", normalizeazaRand(3, { telefon: "0722123456" }), { ok: false, rand: 3, eroare: "Lipsește numele" });
eq("fara telefon", normalizeazaRand(4, { nume: "Ionescu" }).ok, false);
eq("telefon invalid", normalizeazaRand(5, { nume: "Ionescu", telefon: "123" }).ok, false);
const avert = normalizeazaRand(6, { nume: "Ionescu", telefon: "0722123456", email: "nu-e-email", expirare_itp: "2026-13-45" });
eq("email invalid ignorat", avert.ok && avert.rand.email, null);
eq("avertismente", avert.ok && avert.avertismente.length, 1); // data fără vehicul nu contează
eq("telefon international", normalizeazaRand(7, { nume: "Rossi", telefon: "+39 333 1234567" }).ok, true);

console.log(`${ok} ok, ${fail} fail`);

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (fail > 0) process.exitCode = 1;
