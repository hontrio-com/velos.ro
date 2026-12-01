import { cuiRomanValid, problemaDateFacturare } from "@/lib/validare-facturare";

let ok = 0, fail = 0;
const t = (nume: string, real: unknown, asteptat: unknown) => {
  if (JSON.stringify(real) === JSON.stringify(asteptat)) ok++; else { fail++; console.log("FAIL", nume, "->", real, "asteptat", asteptat); }
};

// Coduri fiscale publice (eMAG, Dedeman) + unul sintetic cu cifra de control greșită.
t("eMAG", cuiRomanValid("14399840"), true);
t("eMAG RO", cuiRomanValid("RO14399840"), true);
t("Dedeman", cuiRomanValid("2816464"), true);
t("cifra de control gresita", cuiRomanValid("RO14399841"), false);
t("litere", cuiRomanValid("RO12AB"), false);
t("prea lung", cuiRomanValid("12345678901"), false);

const adr = { address: "Str. Gării 6", city: "București" };
t("valid complet", problemaDateFacturare({ name: "Firma SRL", vatCode: "RO14399840", ...adr }), null);
t("persoana cu adresa", problemaDateFacturare({ name: "Ion Pop", ...adr }), null);
t("strain fara control", problemaDateFacturare({ name: "GmbH", vatCode: "DE123456789", ...adr }), null);

const problema = problemaDateFacturare({ name: "Firma Test SRL", vatCode: "RO14399841" }) ?? "";
t("cod invalid: mesajul il numeste", problema.includes("RO14399841") && problema.includes("nu este valid"), true);
t("cod invalid: lipseste adresa", problema.includes("lipsește adresa"), true);
t("fara localitate", (problemaDateFacturare({ name: "X", address: "Str 1", city: " " }) ?? "").includes("lipsește adresa"), true);

console.log(`validare: ${ok} ok, ${fail} fail`);

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (fail > 0) process.exitCode = 1;
