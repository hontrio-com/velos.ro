import { sloturiZi, cheieZi, adaugaZile, acumInRomania, esteDataIso } from "@/lib/sloturi";
import { pasteOrtodox, sarbatoriLegale } from "@/lib/sarbatori";

let ok = 0;
let fail = 0;
const t = (n: string, r: unknown, a: unknown) => {
  if (JSON.stringify(r) === JSON.stringify(a)) ok++;
  else {
    fail++;
    console.log("FAIL", n, "\n  primit:", JSON.stringify(r), "\n  asteptat:", JSON.stringify(a));
  }
};

const program = { luni: { start: "08:00", end: "10:00" }, marti: { start: "08:00", end: "09:00" }, duminica: null };
const baza = { program, durata: 30, nrLinii: 2, programari: [] as { ora_start: string; ora_sfarsit: string }[], blocari: [], azi: "2026-12-07", minuteAcum: 0 };

// 2026-12-07 e luni
t("cheie luni", cheieZi("2026-12-07"), "luni");
t("cheie duminica", cheieZi("2026-12-06"), "duminica");
t("adauga zile peste luna", adaugaZile("2026-12-30", 3), "2027-01-02");
t("data iso valida", esteDataIso("2026-02-28"), true);
t("data iso invalida", esteDataIso("2026-02-30"), false);

t(
  "sloturi luni intregi",
  sloturiZi({ ...baza, data: "2026-12-14" }).sloturi.map((s) => s.slot),
  ["08:00", "08:30", "09:00", "09:30"]
);
t("duminica inchis", sloturiZi({ ...baza, data: "2026-12-13" }).inchis, true);
t("in trecut inchis", sloturiZi({ ...baza, data: "2026-12-06" }).inchis, true);
t("peste 60 de zile inchis", sloturiZi({ ...baza, data: "2027-02-06" }).inchis, true);
const zi = { start: "08:00", end: "09:00" };
const programTot = { luni: zi, marti: zi, miercuri: zi, joi: zi, vineri: zi, sambata: zi, duminica: zi };
t("exact 60 de zile permis", sloturiZi({ ...baza, program: programTot, data: adaugaZile("2026-12-07", 60) }).inchis, false);
t("61 de zile inchis", sloturiZi({ ...baza, program: programTot, data: adaugaZile("2026-12-07", 61) }).inchis, true);
t(
  "azi: doar dupa acum + 30 min",
  sloturiZi({ ...baza, data: "2026-12-07", minuteAcum: 8 * 60 + 10 }).sloturi.map((s) => s.slot),
  ["09:00", "09:30"]
);
t("azi: toate trecute = inchis", sloturiZi({ ...baza, data: "2026-12-07", minuteAcum: 9 * 60 + 40 }).inchis, true);
t(
  "ocupare si linii",
  sloturiZi({ ...baza, data: "2026-12-14", programari: [{ ora_start: "08:00:00", ora_sfarsit: "08:30:00" }, { ora_start: "08:00:00", ora_sfarsit: "08:30:00" }, { ora_start: "08:30:00", ora_sfarsit: "09:00:00" }] }).sloturi.slice(0, 2),
  [
    { slot: "08:00", libere: 0, total: 2 },
    { slot: "08:30", libere: 1, total: 2 },
  ]
);
t(
  "interval blocat 08:15-09:00",
  sloturiZi({ ...baza, data: "2026-12-14", blocari: [{ ora_start: "08:15:00", ora_sfarsit: "09:00:00" }] }).sloturi.map((s) => s.slot),
  ["09:00", "09:30"]
);
t(
  "zi inchisa",
  sloturiZi({ ...baza, data: "2026-12-14", blocari: [{ ora_start: "00:00:00", ora_sfarsit: "23:59:59" }] }).inchis,
  true
);
t(
  "suprapunere: programare 08:15-08:45 ocupa 08:00 si 08:30",
  sloturiZi({ ...baza, data: "2026-12-14", nrLinii: 1, programari: [{ ora_start: "08:15:00", ora_sfarsit: "08:45:00" }] }).sloturi.slice(0, 3).map((x) => x.libere),
  [0, 0, 1]
);
t("durata invalida -> 30", sloturiZi({ ...baza, data: "2026-12-15", durata: 0 }).sloturi.length, 2);

// Ora României: 1 decembrie 2026, 22:30 UTC = 2 decembrie, 00:30 în România (UTC+2)
t("ora Romaniei iarna", acumInRomania(new Date("2026-12-01T22:30:00Z")), { data: "2026-12-02", minute: 30 });
// Vara (UTC+3): 1 iulie 2026, 21:15 UTC = 2 iulie 00:15
t("ora Romaniei vara", acumInRomania(new Date("2026-07-01T21:15:00Z")), { data: "2026-07-02", minute: 15 });

// Paștele ortodox
t("Paste 2026", pasteOrtodox(2026), "2026-04-12");
t("Paste 2027", pasteOrtodox(2027), "2027-05-02");
t("Paste 2025", pasteOrtodox(2025), "2025-04-20");
t("Paste 2028", pasteOrtodox(2028), "2028-04-16");
const s2026 = sarbatoriLegale(2026);
t("2026: Vinerea Mare", s2026.find((s) => s.nume === "Vinerea Mare")?.data, "2026-04-10");
t("2026: Rusalii", s2026.filter((s) => s.nume.startsWith("Rusaliile")).map((s) => s.data), ["2026-05-31"]);
t("2026: 1 iunie combinat", s2026.find((s) => s.data === "2026-06-01")?.nume, "Ziua Copilului / Rusaliile (a doua zi)");
t("2026: fara duplicate", new Set(s2026.map((s) => s.data)).size, s2026.length);
t("2026: numar zile", s2026.length, 16);
t("2026: sortate", s2026.map((s) => s.data).join() === [...s2026.map((s) => s.data)].sort().join(), true);

console.log(`sloturi + sarbatori: ${ok} ok, ${fail} fail`);

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (fail > 0) process.exitCode = 1;
