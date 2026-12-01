import { propunereExpirareItp } from "@/lib/itp-periodicitate";
let ok = 0, fail = 0;
const t = (n: string, r: unknown, a: unknown) => { if (JSON.stringify(r) === JSON.stringify(a)) ok++; else { fail++; console.log("FAIL", n, JSON.stringify(r)); } };
const d = new Date("2026-12-01");
t("fara an", [propunereExpirareItp(null, d).luni, propunereExpirareItp(null, d).sigur], [12, false]);
t("2020 (6 ani)", propunereExpirareItp(2020, d).luni, 24);
t("2014 (12 ani)", propunereExpirareItp(2014, d).luni, 24);
t("2013 (13 ani)", propunereExpirareItp(2013, d).luni, 12);
t("an absurd", propunereExpirareItp(3000, d).sigur, false);
t("an 1899", propunereExpirareItp(1899, d).sigur, false);
console.log(`itp: ${ok} ok, ${fail} fail`);

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (fail > 0) process.exitCode = 1;
