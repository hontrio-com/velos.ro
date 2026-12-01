import { accentAccesibil, normalizeazaHex, raportContrast } from "@/lib/contrast";
let ok = 0, fail = 0;
const eq = (n: string, a: unknown, b: unknown) => { const p = JSON.stringify(a) === JSON.stringify(b); p ? ok++ : fail++; if (!p) console.log("FAIL", n, JSON.stringify(a), "expected", JSON.stringify(b)); };
const aprox = (x: number) => Math.round(x * 100) / 100;

// rapoartele cunoscute (din audit)
eq("gri #9CA3AF pe alb", aprox(raportContrast("#9CA3AF", "#FFFFFF")), 2.54);
eq("gri #6B7280 pe alb", aprox(raportContrast("#6B7280", "#FFFFFF")), 4.83);
eq("albastru #1877F2 cu alb", aprox(raportContrast("#1877F2", "#FFFFFF")), 4.23);
eq("simetric", raportContrast("#FFFFFF", "#000000"), raportContrast("#000000", "#FFFFFF"));

// normalizare
eq("hex scurt", normalizeazaHex("#1af"), "#11AAFF");
eq("hex lung", normalizeazaHex(" #16a34a "), "#16A34A");
eq("invalid", normalizeazaHex("red"), null);
eq("gol", normalizeazaHex(null), null);

// accentul: AA cu albul, nuanța păstrată, culorile bune neatinse
for (const c of ["#1877F2", "#16A34A", "#F59E0B", "#FACC15", "#22D3EE", "#FFFFFF"]) {
  eq(`AA pentru ${c}`, raportContrast(accentAccesibil(c), "#FFFFFF") >= 4.5, true);
}
eq("deja bun ramane la fel", accentAccesibil("#1565D8"), "#1565D8");
eq("negru ramane negru", accentAccesibil("#000000"), "#000000");
eq("invalid -> implicitul ajustat", raportContrast(accentAccesibil("albastru"), "#FFFFFF") >= 4.5, true);
const verde = accentAccesibil("#16A34A");
eq("verdele ramane verde (G dominant)", (() => { const n = parseInt(verde.slice(1), 16); return ((n >> 8) & 255) > ((n >> 16) & 255) && ((n >> 8) & 255) > (n & 255); })(), true);
eq("format #RRGGBB", /^#[0-9A-F]{6}$/.test(verde), true);

console.log(`${ok} ok, ${fail} fail`);

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (fail > 0) process.exitCode = 1;
