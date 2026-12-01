import { cheieIp } from "@/lib/cheie-ip";
let ok = 0, fail = 0;
const t = (n: string, r: unknown, a: unknown) => { if (r === a) ok++; else { fail++; console.log("FAIL", n, r, "≠", a); } };
t("ipv4", cheieIp("81.196.10.5"), "81.196.10.5");
t("ipv6 complet", cheieIp("2a02:2f0e:5a1b:1200:1d2c:3e4f:5a6b:7c8d"), "2a02:2f0e:5a1b:1200::/64");
t("ipv6 comprimat la final", cheieIp("2a02:2f0e:5a1b::1"), "2a02:2f0e:5a1b:0::/64");
t("ipv6 comprimat la mijloc", cheieIp("2a02:2f0e::7c8d"), "2a02:2f0e:0:0::/64");
t("ipv6 majuscule", cheieIp("2A02:2F0E:5A1B:1200::1"), "2a02:2f0e:5a1b:1200::/64");
t("acelasi /64", cheieIp("2a02:2f0e:5a1b:1200::abcd") === cheieIp("2a02:2f0e:5a1b:1200:ffff::1"), true);
t("zona", cheieIp("fe80::1%eth0"), "fe80:0:0:0::/64");
console.log(`cheieIp: ${ok} ok, ${fail} fail`);

// Rulat de „npm test” (node --test): un eșec face fișierul să pice.
if (fail > 0) process.exitCode = 1;
