import { caleInternaSigura } from "@/lib/cale-sigura";
let ok = 0, fail = 0;
const eq = (n: string, a: unknown, b: unknown) => { const p = JSON.stringify(a) === JSON.stringify(b); p ? ok++ : fail++; if (!p) console.log("FAIL", n, JSON.stringify(a), "expected", JSON.stringify(b)); };

// căi interne: păstrate întocmai
eq("pagina simpla", caleInternaSigura("/programari"), "/programari");
eq("cu parametri", caleInternaSigura("/programari?id=abc&x=1"), "/programari?id=abc&x=1");
eq("cu ancora", caleInternaSigura("/vehicule/123#documente"), "/vehicule/123#documente");
eq("admin", caleInternaSigura("/admin/utilizatori"), "/admin/utilizatori");

// alt domeniu: refuzat
eq("protocol-relative", caleInternaSigura("//evil.com"), null);
eq("backslash", caleInternaSigura("/\\evil.com"), null);
eq("backslash in mijloc", caleInternaSigura("/programari\\..\\x"), null);
eq("absolut", caleInternaSigura("https://evil.com/x"), null);
eq("javascript", caleInternaSigura("javascript:alert(1)"), null);
eq("tab eliminat de parser", caleInternaSigura("/\t/evil.com"), null);
eq("newline", caleInternaSigura("/\n/evil.com"), null);
eq("arond", caleInternaSigura("@evil.com"), null);
eq("punct-slash", caleInternaSigura("/.//evil.com"), null);
eq("punct-punct-slash", caleInternaSigura("/..//evil.com"), null);
eq("punct codat", caleInternaSigura("/%2e//evil.com"), null);

// pagini de autentificare / API: refuzate (bucle)
eq("login", caleInternaSigura("/login?next=/x"), null);
eq("auth callback", caleInternaSigura("/auth/callback"), null);
eq("api", caleInternaSigura("/api/sms"), null);
eq("mfa", caleInternaSigura("/mfa"), null);
eq("loginx nu e login", caleInternaSigura("/loginx"), "/loginx");

// gol / prea lung
eq("null", caleInternaSigura(null), null);
eq("gol", caleInternaSigura(""), null);
eq("prea lung", caleInternaSigura("/" + "a".repeat(600)), null);

console.log(`${ok} ok, ${fail} fail`);

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (fail > 0) process.exitCode = 1;
