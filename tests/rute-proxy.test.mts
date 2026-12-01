// Fiecare rută din (dashboard) și (admin) trebuie tratată de proxy ca rută a aplicației
// (altfel ar sări verificările de acces); paginile publice nu.
import fs from "node:fs";
import { esteRutaAplicatie, esteRutaAutentificare, esteRutaProtejata } from "@/lib/rute-proxy";

const RAD = new URL("../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

let ok = 0;
let fail = 0;
const t = (n: string, r: boolean, a: boolean) => {
  if (r === a) ok++;
  else {
    fail++;
    console.log("FAIL", n, r, "≠", a);
  }
};

for (const grup of ["(dashboard)", "(admin)"]) {
  for (const d of fs.readdirSync(RAD + "src/app/" + grup, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    t(`/${d.name} (${grup})`, esteRutaAplicatie(`/${d.name}`), true);
    t(`/${d.name}/x (${grup})`, esteRutaAplicatie(`/${d.name}/x`), true);
  }
}
for (const c of ["/login", "/register", "/forgot-password", "/mfa", "/mfa/inrolare", "/onboarding", "/onboarding/success", "/abonament-expirat", "/suspendat"]) {
  t(c, esteRutaAplicatie(c), true);
}
for (const c of ["/", "/termeni", "/confidentialitate", "/cookies", "/gdpr", "/statie-itp-blk-ixg3", "/reset-password"]) {
  t(c, esteRutaAplicatie(c), false);
}
// Slug-uri publice care încep ca o rută a aplicației: pagini publice, nu rute protejate.
for (const c of ["/programari-itp-ab12", "/vehicule-grele-x1y2", "/calendar-auto", "/admin-itp", "/loginx", "/registerpro"]) {
  t(`${c} publica`, esteRutaAplicatie(c), false);
  t(`${c} neprotejata`, esteRutaProtejata(c), false);
  t(`${c} nu e autentificare`, esteRutaAutentificare(c), false);
}
t("/clienti/123 protejata", esteRutaProtejata("/clienti/123"), true);
t("/login autentificare", esteRutaAutentificare("/login"), true);
console.log(`rute proxy: ${ok} ok, ${fail} fail`);

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (fail > 0) process.exitCode = 1;
