import { decizieAcces, areAccesLaDate, type StareAcces } from "@/lib/acces-rute";
let ok = 0, fail = 0;
const t = (nume: string, real: unknown, asteptat: unknown) => {
  if (JSON.stringify(real) === JSON.stringify(asteptat)) ok++; else { fail++; console.log("FAIL", nume, JSON.stringify(real), "asteptat", JSON.stringify(asteptat)); }
};
const ACUM = Date.parse("2026-12-01T12:00:00Z");
const viitor = "2026-12-20T00:00:00Z", trecut = "2026-11-01T00:00:00Z";
const C = { tip: "continua" };
const R = (catre: string) => ({ tip: "redirect", catre });
const owner = (x: Partial<StareAcces> = {}): StareAcces => ({ exista: true, rol: "owner", is_admin: false, suspendat: false, onboarding: true, plan: "basic", status: "active", trial_expira: null, ...x });
const ang = (x: Partial<StareAcces> = {}): StareAcces => ({ exista: true, rol: "angajat", suspendat: false, onboarding: true, angajat_activ: true, permisiuni: { programari: true, clienti: true, vehicule: false, rapoarte: false, remindere: false }, owner_plan: "pro", owner_status: "active", owner_suspendat: false, ...x });
const d = (cale: string, s: StareAcces | null) => decizieAcces(cale, s, ACUM);

// proprietar
t("activ /programari", d("/programari", owner()), C);
t("activ /setari/statii/x", d("/setari/statii/x", owner()), C);
t("trial valabil", d("/clienti", owner({ plan: "trial", status: "trial", trial_expira: viitor })), C);
t("trial expirat -> abonament", d("/clienti", owner({ plan: "trial", status: "trial", trial_expira: trecut })), R("/setari/abonament"));
t("trial/active expirat -> abonament", d("/vehicule", owner({ plan: "trial", status: "active", trial_expira: trecut })), R("/setari/abonament"));
t("expirat pe abonament: ramane", d("/setari/abonament", owner({ plan: "trial", status: "canceled" })), C);
t("expirat pe profil: ramane", d("/setari/profil", owner({ plan: "trial", status: "canceled" })), C);
t("expirat pe /setari: abonament", d("/setari", owner({ plan: "trial", status: "canceled" })), R("/setari/abonament"));
t("expirat pe /setari/abonamentX nu e scutit", d("/setari/abonamentX", owner({ plan: "trial", status: "canceled" })), R("/setari/abonament"));
t("anulat -> abonament", d("/dashboard", owner({ status: "canceled" })), R("/setari/abonament"));
t("past_due pastreaza accesul", d("/dashboard", owner({ status: "past_due" })), C);
t("plan platit cu status trial (dat de admin) = activ", d("/dashboard", owner({ plan: "pro", status: "trial", trial_expira: trecut })), C);
t("suspendat -> /suspendat", d("/programari", owner({ suspendat: true })), R("/suspendat"));
t("fara onboarding -> /onboarding", d("/dashboard", owner({ onboarding: false })), R("/onboarding"));
// admin
t("admin: neadmin -> dashboard", d("/admin/utilizatori", owner()), R("/dashboard"));
t("admin: admin -> continua", d("/admin", owner({ is_admin: true })), C);
t("admin: stare necitita -> dashboard", d("/admin/facturi", null), R("/dashboard"));
t("admin: /administrator nu e admin", d("/administrator", owner()), C);
// angajat
t("angajat /dashboard", d("/dashboard", ang()), C);
t("angajat /calendar cu programari", d("/calendar", ang()), C);
t("angajat /calendar fara programari", d("/calendar", ang({ permisiuni: { programari: false } })), R("/dashboard"));
t("angajat /vehicule fara drept", d("/vehicule/123", ang()), R("/dashboard"));
t("angajat /setari", d("/setari", ang()), R("/dashboard"));
t("angajat /angajati", d("/angajati", ang()), R("/dashboard"));
t("angajat /smart-page", d("/smart-page", ang()), R("/dashboard"));
t("angajat /remindere fara drept", d("/remindere", ang()), R("/dashboard"));
t("angajat /remindere cu drept", d("/remindere", ang({ permisiuni: { remindere: true } })), C);
t("angajat /mesaje", d("/mesaje", ang()), C);
t("angajat dezactivat -> deconectare", d("/dashboard", ang({ angajat_activ: false })), { tip: "deconectare" });
t("angajat, proprietar expirat", d("/dashboard", ang({ owner_plan: "trial", owner_status: "trial", owner_trial_expira: trecut })), R("/abonament-expirat"));
t("angajat, proprietar suspendat", d("/dashboard", ang({ owner_suspendat: true })), R("/abonament-expirat"));
t("angajat suspendat", d("/dashboard", ang({ suspendat: true })), R("/suspendat"));
// public / fara date
t("public /termeni", d("/termeni", owner({ status: "canceled" })), C);
t("public /slug", d("/itp-frumusani", null), C);
t("dashboard cu stare necitita", d("/programari", null), C);
t("fara profil", d("/dashboard", { exista: false }), C);
// acces la date (actiuni)
t("date: activ", areAccesLaDate(owner(), ACUM), true);
t("date: expirat", areAccesLaDate(owner({ plan: "trial", status: "trial", trial_expira: trecut }), ACUM), false);
t("date: suspendat", areAccesLaDate(owner({ suspendat: true }), ACUM), false);
t("date: angajat ok", areAccesLaDate(ang(), ACUM), true);
t("date: angajat inactiv", areAccesLaDate(ang({ angajat_activ: false }), ACUM), false);
t("date: null", areAccesLaDate(null, ACUM), false);
console.log(`acces: ${ok} ok, ${fail} fail`);

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (fail > 0) process.exitCode = 1;
