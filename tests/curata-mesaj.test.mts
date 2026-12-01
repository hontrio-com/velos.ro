import { curataMesaj } from "@/lib/curata-mesaj";
let ok = 0, fail = 0;
const eq = (n: string, a: unknown, b: unknown) => { const p = JSON.stringify(a) === JSON.stringify(b); if (p) ok++; else fail++; if (!p) console.log("FAIL", n, JSON.stringify(a), "expected", JSON.stringify(b)); };

eq("telefon", curataMesaj("Key (telefon)=(0722 123 456) already exists"), "Key (telefon)=([număr]) already exists");
eq("telefon international", curataMesaj("nr +40722123456 invalid"), "nr [număr] invalid");
eq("email", curataMesaj("duplicate ion.popescu@exemplu.ro"), "duplicate [email]");
eq("CNP", curataMesaj("cnp 1850101123456"), "cnp [număr]");
eq("mesaj tehnic pastrat", curataMesaj("relation \"x\" does not exist"), "relation \"x\" does not exist");
eq("trunchiat", curataMesaj("a".repeat(500)).length, 300);

console.log(`${ok} ok, ${fail} fail`);
if (fail > 0) process.exitCode = 1;
