import { mesajEroare } from "@/lib/mesaj-eroare";
let ok = 0, fail = 0;
const eq = (n: string, a: unknown, b: unknown) => { const p = JSON.stringify(a) === JSON.stringify(b); if (p) ok++; else fail++; if (!p) console.log("FAIL", n, JSON.stringify(a), "expected", JSON.stringify(b)); };

// detaliile tehnice merg în consolă; testul le ascunde
const consola = console.error;
console.error = () => {};

eq("cheie duplicata", mesajEroare({ code: "23505", message: "duplicate key value violates unique constraint \"x\"" }), "Există deja o înregistrare cu aceleași date.");
eq("cheie straina", mesajEroare({ code: "23503", message: "update or delete on table violates foreign key" }).startsWith("Înregistrarea e legată"), true);
eq("uuid invalid", mesajEroare({ code: "22P02", message: "invalid input syntax for type uuid" }).startsWith("Unele date"), true);
eq("RLS", mesajEroare({ code: "42501", message: "new row violates row-level security policy" }), "Nu ai drepturi pentru această acțiune.");
eq("RLS fara cod", mesajEroare({ message: "new row violates row-level security policy for table" }), "Nu ai drepturi pentru această acțiune.");
eq("mesaj propriu din baza", mesajEroare({ code: "P0001", message: "Clientul ales nu aparține stației vehiculului. Reîncarcă pagina." }), "Clientul ales nu aparține stației vehiculului. Reîncarcă pagina.");
eq("negasit", mesajEroare({ code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" }).startsWith("Înregistrarea nu a fost găsită"), true);
eq("jwt", mesajEroare({ message: "JWT expired" }), "Sesiunea a expirat. Autentifică-te din nou.");
eq("retea", mesajEroare(new TypeError("fetch failed")).startsWith("Serverul nu a răspuns"), true);
eq("necunoscut", mesajEroare({ message: "something odd" }).startsWith("A apărut o eroare"), true);
eq("null", mesajEroare(null).startsWith("A apărut o eroare"), true);
eq("niciun mesaj in engleza", /duplicate|violates|syntax|JSON/.test(mesajEroare({ code: "23505", message: "duplicate key" })), false);

console.error = consola;
console.log(`${ok} ok, ${fail} fail`);

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (fail > 0) process.exitCode = 1;
