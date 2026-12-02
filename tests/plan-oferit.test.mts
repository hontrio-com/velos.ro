import { sfarsitulZileiRomania, valideazaTermenPlanOferit, ziRomania, dataScurtaRo } from "@/lib/plan-oferit";
import { areFaraSmsIncluse } from "@/lib/sms-disponibil-shared";
let ok = 0, fail = 0;
const eq = (n: string, a: unknown, b: unknown) => { const p = JSON.stringify(a) === JSON.stringify(b); if (p) ok++; else fail++; if (!p) console.log("FAIL", n, JSON.stringify(a), "expected", JSON.stringify(b)); };

// Sfârșitul zilei, ora României (iarna UTC+2, vara UTC+3)
eq("iarna", sfarsitulZileiRomania("2026-12-31"), "2026-12-31T21:59:59.000Z");
eq("vara", sfarsitulZileiRomania("2027-07-15"), "2027-07-15T20:59:59.000Z");
eq("ziua schimbarii orei (29.03.2026)", sfarsitulZileiRomania("2026-03-29"), "2026-03-29T20:59:59.000Z");
eq("31 februarie", sfarsitulZileiRomania("2027-02-31"), null);
eq("format gresit", sfarsitulZileiRomania("31.12.2026"), null);
eq("gol", sfarsitulZileiRomania(""), null);

// Termenul: azi sau în viitor, cel mult 366 de zile
const acum = Date.parse("2026-12-02T11:40:00Z");
eq("finalul lunii", valideazaTermenPlanOferit("2026-12-31", acum), { iso: "2026-12-31T21:59:59.000Z" });
eq("azi e permis", "iso" in valideazaTermenPlanOferit("2026-12-02", acum), true);
eq("ieri refuzat", "eroare" in valideazaTermenPlanOferit("2026-12-01", acum), true);
eq("peste un an si ceva refuzat", "eroare" in valideazaTermenPlanOferit("2028-01-15", acum), true);
eq("data invalida refuzata", "eroare" in valideazaTermenPlanOferit("2026-13-01", acum), true);

// Ziua din calendarul României (pentru câmpul de dată) și afișarea scurtă
eq("zi Romania din ISO", ziRomania("2026-12-31T21:59:59Z"), "2026-12-31");
eq("dupa miezul noptii in Romania", ziRomania("2026-12-31T22:30:00Z"), "2027-01-01");
eq("data scurta", dataScurtaRo("2026-12-31T21:59:59Z"), "31 dec. 2026");

// Fără SMS incluse: trialul nou sau planul oferit fără SMS, doar fără abonament Stripe
eq("trial nou", areFaraSmsIncluse({ plan: "trial", trial_fara_sms: true }), true);
eq("trial vechi", areFaraSmsIncluse({ plan: "trial", trial_fara_sms: false }), false);
eq("basic oferit fara SMS", areFaraSmsIncluse({ plan: "basic", plan_oferit_fara_sms: true, stripe_subscription_id: null }), true);
eq("basic platit prin Stripe", areFaraSmsIncluse({ plan: "basic", plan_oferit_fara_sms: true, stripe_subscription_id: "sub_123" }), false);
eq("basic oferit cu SMS", areFaraSmsIncluse({ plan: "basic", plan_oferit_fara_sms: false }), false);
eq("marcajul de trial nu conteaza pe un plan platit", areFaraSmsIncluse({ plan: "pro", trial_fara_sms: true }), false);
eq("fara profil", areFaraSmsIncluse(null), false);

console.log(`${ok} ok, ${fail} fail`);

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (fail > 0) process.exitCode = 1;
