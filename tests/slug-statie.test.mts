import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { SLUGURI_REZERVATE, esteSlugRezervat, slugStatieSchema } from "@/lib/slug-statie";
let ok = 0, fail = 0;
const eq = (n: string, a: unknown, b: unknown) => { const p = JSON.stringify(a) === JSON.stringify(b); p ? ok++ : fail++; if (!p) console.log("FAIL", n, JSON.stringify(a), "expected", JSON.stringify(b)); };

// Fiecare segment de prim nivel din src/app (și din grupurile „(…)”) e rezervat: altfel
// o stație cu acel slug ar avea pagina publică ascunsă de ruta aplicației.
const APP = "src/app";
const segmente: string[] = [];
for (const nume of readdirSync(APP)) {
  const cale = join(APP, nume);
  if (!statSync(cale).isDirectory() || nume.startsWith("[")) continue;
  if (nume.startsWith("(") && nume.endsWith(")")) {
    for (const copil of readdirSync(cale)) {
      if (statSync(join(cale, copil)).isDirectory() && !copil.startsWith("[")) segmente.push(copil);
    }
  } else {
    segmente.push(nume);
  }
}
const lipsa = segmente.filter((s) => !SLUGURI_REZERVATE.has(s));
eq("toate rutele aplicatiei sunt rezervate", lipsa, []);
eq("au fost gasite rute", segmente.length > 20, true);

eq("login rezervat", esteSlugRezervat("login"), true);
eq("majuscule", esteSlugRezervat("Admin"), true);
eq("statie obisnuita libera", esteSlugRezervat("itp-frumusani"), false);

const valid = (s: string) => slugStatieSchema.safeParse(s).success;
eq("slug valid", valid("itp-auto-vest"), true);
eq("rezervat refuzat", valid("programari"), false);
eq("majuscule refuzate", valid("ITP-Vest"), false);
eq("spatii refuzate", valid("itp vest"), false);
eq("prea scurt", valid("ab"), false);
eq("slug existent cu cratima la inceput ramane valid", valid("-5ynu"), true);

console.log(`${ok} ok, ${fail} fail`);

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (fail > 0) process.exitCode = 1;
