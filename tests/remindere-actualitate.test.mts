import { motivReminderNeactual, inceputProgramare, aziInRomania } from "@/lib/remindere-actualitate";
let ok = 0, fail = 0;
const eq = (n: string, a: unknown, b: unknown) => { const p = JSON.stringify(a) === JSON.stringify(b); p ? ok++ : fail++; if (!p) console.log("FAIL", n, JSON.stringify(a), "expected", JSON.stringify(b)); };
const acum = Date.parse("2026-12-01T08:00:00Z"); // 10:00 in Romania (iarna, UTC+2)
eq("azi RO", aziInRomania(acum), "2026-12-01");
eq("azi RO noaptea", aziInRomania(Date.parse("2026-11-30T22:30:00Z")), "2026-12-01");
eq("inceput iarna", new Date(inceputProgramare("2026-12-01", "09:00:00")).toISOString(), "2026-12-01T07:00:00.000Z");
eq("inceput vara", new Date(inceputProgramare("2026-07-01", "10:00")).toISOString(), "2026-07-01T07:00:00.000Z");
const zp = (ora: string, status = "programat") => motivReminderNeactual({ tip: "ziua_programarii", programare: { data_programare: "2026-12-01", ora_start: ora, status } }, acum);
eq("prog 09:00 trecuta", zp("09:00:00") !== null, true);
eq("prog 10:20 prea aproape", zp("10:20:00") !== null, true);
eq("prog 14:00 ok", zp("14:00:00"), null);
eq("prog anulata", zp("14:00:00", "anulat") !== null, true);
eq("prog ieri", motivReminderNeactual({ tip: "ziua_programarii", programare: { data_programare: "2026-11-30", ora_start: "15:00", status: "programat" } }, acum) !== null, true);
const itp = (tip: string, exp: string | null) => motivReminderNeactual({ tip, vehicul: { expirare_itp: exp } }, acum);
eq("3z exp+3 ok", itp("3_zile", "2026-12-04"), null);
eq("3z exp+1 ok (o zi intarziere)", itp("3_zile", "2026-12-02"), null);
eq("3z exp azi -> anulat", itp("3_zile", "2026-12-01") !== null, true);
eq("3z reinnoit", itp("3_zile", "2027-12-04")?.includes("reînnoit"), true);
eq("1z azi ok", itp("1_zi", "2026-12-01"), null);
eq("1z ieri anulat", itp("1_zi", "2026-11-30") !== null, true);
eq("exp -3 ok", itp("expirat", "2026-11-28"), null);
eq("exp reinnoit", itp("expirat", "2026-12-05") !== null, true);
eq("30z ok", itp("30_zile", "2026-12-28"), null);
eq("30z fara data", itp("30_zile", null) !== null, true);
eq("tip necunoscut", motivReminderNeactual({ tip: "confirmare_programare" }, acum), null);
console.log(`${ok} ok, ${fail} fail`);

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (fail > 0) process.exitCode = 1;
