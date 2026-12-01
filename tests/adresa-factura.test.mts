import { adresaPentruFactura, cuVirgule } from "@/lib/adresa-factura";
let ok = 0, fail = 0;
const eq = (n: string, a: unknown, b: unknown) => { const p = JSON.stringify(a) === JSON.stringify(b); if (p) ok++; else fail++; if (!p) console.log("FAIL", n, JSON.stringify(a), "expected", JSON.stringify(b)); };

// București: sectorul ca localitate (răspunsul real ANAF din audit)
eq("bucuresti sector 6", adresaPentruFactura("MUNICIPIUL BUCUREŞTI", "Sector 6 Mun. Bucureşti"), { judet: "București", localitate: "Sector 6" });
eq("bucuresti sectorul 2", adresaPentruFactura("Municipiul București", "Sectorul 2"), { judet: "București", localitate: "Sector 2" });
eq("bucuresti fara sector", adresaPentruFactura("MUNICIPIUL BUCUREŞTI", ""), { judet: "București", localitate: "București" });

// județele: forma oficială, cu diacritice cu virgulă
eq("ilfov majuscule", adresaPentruFactura("ILFOV", "Oraş Voluntari"), { judet: "Ilfov", localitate: "Oraș Voluntari" });
eq("judetul prefix", adresaPentruFactura("JUDEŢUL CARAŞ-SEVERIN", "Mun. Reşiţa"), { judet: "Caraș-Severin", localitate: "Mun. Reșița" });
eq("satu mare", adresaPentruFactura("SATU MARE", "Mun. Satu Mare"), { judet: "Satu Mare", localitate: "Mun. Satu Mare" });
eq("necunoscut neschimbat", adresaPentruFactura("Provincia X", "Loc Y"), { judet: "Provincia X", localitate: "Loc Y" });
eq("gol", adresaPentruFactura(null, null), { judet: null, localitate: null });

eq("sedile", cuVirgule("Şoseaua Ştefan cel Mare, Ţăndărei"), "Șoseaua Ștefan cel Mare, Țăndărei");

console.log(`${ok} ok, ${fail} fail`);
if (fail > 0) process.exitCode = 1;
