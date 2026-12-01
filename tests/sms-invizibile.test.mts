import { normalizeazaSms } from "@/lib/sms-utils";

// Spațiul neseparabil, caracterele de lățime zero și selectorii de variantă (copiați din
// telefoane / WhatsApp) nu trebuie să ajungă în SMS: ar trece mesajul pe UCS-2 (70 de
// caractere pe segment în loc de 160).
const nbsp = String.fromCodePoint(0xa0);
const zw = String.fromCodePoint(0x200b);
const vs = String.fromCodePoint(0xfe0f);
const r = normalizeazaSms(`ITP${nbsp}B-1${zw}2 ok${vs}`);
const bun = r === "ITP B-12 ok";
console.log(JSON.stringify(r), bun ? "OK" : "FAIL");

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (!bun) process.exitCode = 1;
