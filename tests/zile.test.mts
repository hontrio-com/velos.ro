import { zilePanaLa } from "@/lib/zile";
let ok = 0, fail = 0;
const eq = (n: string, a: unknown, b: unknown) => { const p = JSON.stringify(a) === JSON.stringify(b); p ? ok++ : fail++; if (!p) console.log("FAIL", n, JSON.stringify(a), "expected", JSON.stringify(b)); };

// 1 decembrie, 16:00 în România (iarna, UTC+2)
const dupaAmiaza = Date.parse("2026-12-01T14:00:00Z");
eq("azi", zilePanaLa("2026-12-01", dupaAmiaza), 0);
eq("maine (nu 0)", zilePanaLa("2026-12-02", dupaAmiaza), 1);
eq("31 dec: 30 de zile si dimineata si dupa-amiaza", [zilePanaLa("2026-12-31", Date.parse("2026-12-01T06:00:00Z")), zilePanaLa("2026-12-31", dupaAmiaza)], [30, 30]);
eq("ieri a expirat", zilePanaLa("2026-11-30", dupaAmiaza), -1);
eq("data cu ora (timestamp)", zilePanaLa("2026-12-05T00:00:00+00:00", dupaAmiaza), 4);

// 23:30 UTC pe 1 decembrie = 01:30 pe 2 decembrie în România: „azi” e deja 2 decembrie
const noaptea = Date.parse("2026-12-01T23:30:00Z");
eq("dupa miezul noptii in Romania", zilePanaLa("2026-12-02", noaptea), 0);
eq("vara (UTC+3)", zilePanaLa("2026-07-02", Date.parse("2026-07-01T21:30:00Z")), 0);

console.log(`${ok} ok, ${fail} fail`);

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (fail > 0) process.exitCode = 1;
