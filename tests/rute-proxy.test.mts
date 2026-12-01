// Fiecare rută din (dashboard) și (admin) trebuie tratată de proxy ca rută a aplicației
// (altfel ar sări verificările de acces); paginile publice nu.
import fs from "node:fs";
import { esteRutaDashboard, esteRutaAdmin } from "@/lib/acces-rute";

const RAD = new URL("../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const sursa = fs.readFileSync(RAD + "src/proxy.ts", "utf8");
// aceeași funcție ca în proxy (proxy.ts importă next/server, deci se evaluează din text)
const protectedRoutes = JSON.parse("[" + sursa.match(/const protectedRoutes = \[([\s\S]*?)\];/)![1].replace(/,\s*$/, "") + "]");
const authRoutes = JSON.parse("[" + sursa.match(/const authRoutes = \[([\s\S]*?)\];/)![1] + "]");
const esteRutaAplicatie = (cale: string) =>
  esteRutaDashboard(cale) ||
  esteRutaAdmin(cale) ||
  protectedRoutes.some((r: string) => cale.startsWith(r)) ||
  authRoutes.some((r: string) => cale.startsWith(r)) ||
  cale.startsWith("/mfa") ||
  cale.startsWith("/abonament-expirat") ||
  cale.startsWith("/suspendat");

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
console.log(`rute proxy: ${ok} ok, ${fail} fail`);

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (fail > 0) process.exitCode = 1;
