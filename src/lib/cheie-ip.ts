// Fără importuri de server: se testează direct.

/**
 * Cheia de limitare pentru un IP: IPv4 ca atare; IPv6 redus la prefixul /64 (un
 * abonat primește de obicei un /64 întreg, iar fiecare adresă din el ar avea altfel
 * limita ei).
 */
export function cheieIp(ip: string): string {
  if (!ip.includes(":")) return ip;
  const grupuri = ip.split("%")[0].split(":");
  const idxGol = grupuri.indexOf("");
  if (idxGol >= 0) {
    // „::” comprimă unul sau mai multe grupuri de zero: se extind până la 8 grupuri.
    const prezente = grupuri.filter((g) => g !== "");
    const lipsa = 8 - prezente.length;
    const inainte = grupuri.slice(0, idxGol).filter((g) => g !== "");
    const dupa = grupuri.slice(idxGol).filter((g) => g !== "");
    grupuri.splice(0, grupuri.length, ...inainte, ...Array(Math.max(lipsa, 0)).fill("0"), ...dupa);
  }
  return grupuri.slice(0, 4).map((g) => (g || "0").toLowerCase()).join(":") + "::/64";
}
