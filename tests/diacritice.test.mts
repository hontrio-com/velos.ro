// Textele din interfață se scriu cu diacritice (ă â î ș ț). Testul citește, cu parserul
// TypeScript, doar textele (JSX și șiruri) din fișierele .tsx din src/components și
// src/app și caută câteva cuvinte scrise fără diacritice care nu pot fi altceva
// („Programari” în loc de „Programări”). Identificatorii, cheile, rutele și coloanele
// nu sunt citite, iar cuvintele ambigue (ca/că, sa/să, data/dată, pana/până ...) lipsesc
// din listă intenționat.
// SMS-urile rămân fără diacritice (GSM-7: un singur caracter Unicode triplează costul,
// vezi src/lib/sms-utils.ts) — textele lor sunt scutite explicit, mai jos.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const RAD = fileURLToPath(new URL("../", import.meta.url));

/** Forme fără diacritice care nu sunt cuvinte corecte (comparate exact, ca întreg). */
const FARA_DIACRITICE = new Set([
  "Programari", "Setari", "Salveaza", "Sterge", "Adauga", "Editeaza", "Incearca", "Intrebari",
  "Statia", "Statie", "Statii", "Clientii", "Inchide", "Anuleaza", "Renunta", "Informatii",
  "Functii", "Preturi", "Esti", "Poti", "Actiune", "Actiuni", "Observatii", "Locatie",
  "Atentie", "Notificari", "Selecteaza", "Completeaza", "Actualizeaza", "Dezactiveaza",
  "Gestioneaza", "Multumim", "Incercati",
  "oricand", "statia", "clientii", "clientilor", "programarile", "setarile", "niciodata",
  "inapoi", "inainte", "incearca", "intrebari", "dupa", "cand", "esti", "poti", "iti",
]);

/** Texte de SMS (fără diacritice intenționat): fișier → cuvintele scutite în el. */
const SCUTIRI_SMS: Record<string, string[]> = {
  // DEFAULT_SMS: SMS-ul de prospectare trimis stațiilor din registrul RAR.
  "src/components/admin/prospectare-client.tsx": ["Incercati"],
  // Previzualizarea SMS-ului de recenzie (textul trimis e în src/lib/actions/recenzii.ts).
  "src/components/setari/statii/statie-form.tsx": ["Multumim"],
};

let ok = 0;
let fail = 0;
const eq = (n: string, a: unknown, b: unknown) => {
  if (JSON.stringify(a) === JSON.stringify(b)) {
    ok++;
  } else {
    fail++;
    console.log("FAIL", n, "\n  primit:", JSON.stringify(a, null, 1), "\n  asteptat:", JSON.stringify(b));
  }
};

/** Cuvintele fără diacritice din textele unui fișier .tsx, cu linia lor. */
function cuvinteGresite(nume: string, sursa: string, scutite: string[] = []): string[] {
  const sf = ts.createSourceFile(nume, sursa, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const gasite: string[] = [];
  const viziteaza = (nod: ts.Node): void => {
    // Căile din import / export nu sunt texte afișate.
    if (ts.isImportDeclaration(nod) || ts.isExportDeclaration(nod)) return;
    if (
      ts.isJsxText(nod) ||
      ts.isStringLiteral(nod) ||
      ts.isNoSubstitutionTemplateLiteral(nod) ||
      ts.isTemplateHead(nod) ||
      ts.isTemplateMiddle(nod) ||
      ts.isTemplateTail(nod)
    ) {
      for (const [cuvant] of nod.text.matchAll(/\p{L}+/gu)) {
        if (FARA_DIACRITICE.has(cuvant) && !scutite.includes(cuvant)) {
          const linie = sf.getLineAndCharacterOfPosition(nod.getStart(sf)).line + 1;
          gasite.push(`${nume}:${linie} „${cuvant}”`);
        }
      }
    }
    ts.forEachChild(nod, viziteaza);
  };
  viziteaza(sf);
  return gasite;
}

function fisiereTsx(dir: string, rezultat: string[] = []): string[] {
  for (const intrare of fs.readdirSync(dir, { withFileTypes: true })) {
    const cale = path.join(dir, intrare.name);
    if (intrare.isDirectory()) fisiereTsx(cale, rezultat);
    else if (intrare.name.endsWith(".tsx")) rezultat.push(cale);
  }
  return rezultat;
}

// Mecanismul: identificatorii și importurile nu contează, textele da.
eq(
  "doar textele sunt verificate",
  cuvinteGresite(
    "exemplu.tsx",
    'import { Statie } from "./statie";\nconst sterge = (s: Statie) => s;\nexport const A = () => <p title="Sterge">Programari {sterge}</p>;\n'
  ),
  ["exemplu.tsx:3 „Sterge”", "exemplu.tsx:3 „Programari”"]
);
eq("scutirile se aplică", cuvinteGresite("sms.tsx", 'const sms = "Multumim, Statia X";', ["Multumim"]), ["sms.tsx:1 „Statia”"]);

const fisiere = [...fisiereTsx(path.join(RAD, "src/components")), ...fisiereTsx(path.join(RAD, "src/app"))];
eq("fișierele .tsx sunt găsite", fisiere.length > 100, true);

const gresite: string[] = [];
for (const fisier of fisiere) {
  const relativ = path.relative(RAD, fisier).split(path.sep).join("/");
  gresite.push(...cuvinteGresite(relativ, fs.readFileSync(fisier, "utf8"), SCUTIRI_SMS[relativ]));
}
eq("texte fără diacritice în interfață", gresite, []);

console.log(`diacritice: ${ok} ok, ${fail} fail`);

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (fail > 0) process.exitCode = 1;
