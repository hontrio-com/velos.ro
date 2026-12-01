// Sărbătorile legale din România (Codul muncii, art. 139), pentru propunerea zilelor
// închise ale unei stații. Stația le confirmă: unele stații lucrează și în sărbători.

export interface Sarbatoare {
  data: string; // YYYY-MM-DD
  nume: string;
}

function iso(an: number, luna: number, zi: number): string {
  return new Date(Date.UTC(an, luna - 1, zi)).toISOString().slice(0, 10);
}

/**
 * Paștele ortodox: data din calendarul iulian (algoritmul Meeus), mutată în
 * calendarul gregorian (+13 zile, valabil în 1900–2099).
 */
export function pasteOrtodox(an: number): string {
  const a = an % 4;
  const b = an % 7;
  const c = an % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const luna = Math.floor((d + e + 114) / 31);
  const zi = ((d + e + 114) % 31) + 1;
  return iso(an, luna, zi + 13);
}

function plusZile(data: string, zile: number): string {
  const [a, l, z] = data.split("-").map(Number);
  return iso(a, l, z + zile);
}

export function sarbatoriLegale(an: number): Sarbatoare[] {
  const paste = pasteOrtodox(an);
  const lista: Sarbatoare[] = [
    { data: iso(an, 1, 1), nume: "Anul Nou" },
    { data: iso(an, 1, 2), nume: "Anul Nou" },
    { data: iso(an, 1, 6), nume: "Boboteaza" },
    { data: iso(an, 1, 7), nume: "Sfântul Ioan Botezătorul" },
    { data: iso(an, 1, 24), nume: "Ziua Unirii Principatelor Române" },
    { data: plusZile(paste, -2), nume: "Vinerea Mare" },
    { data: paste, nume: "Paștele" },
    { data: plusZile(paste, 1), nume: "Paștele (a doua zi)" },
    { data: iso(an, 5, 1), nume: "Ziua Muncii" },
    { data: iso(an, 6, 1), nume: "Ziua Copilului" },
    { data: plusZile(paste, 49), nume: "Rusaliile" },
    { data: plusZile(paste, 50), nume: "Rusaliile (a doua zi)" },
    { data: iso(an, 8, 15), nume: "Adormirea Maicii Domnului" },
    { data: iso(an, 11, 30), nume: "Sfântul Andrei" },
    { data: iso(an, 12, 1), nume: "Ziua Națională a României" },
    { data: iso(an, 12, 25), nume: "Crăciunul" },
    { data: iso(an, 12, 26), nume: "Crăciunul (a doua zi)" },
  ];
  // Aceeași zi poate avea două sărbători (ex. Rusaliile pe 1 iunie): un singur rând.
  const peZi = new Map<string, string>();
  for (const s of lista) peZi.set(s.data, peZi.has(s.data) ? `${peZi.get(s.data)} / ${s.nume}` : s.nume);
  return [...peZi.entries()].map(([data, nume]) => ({ data, nume })).sort((x, y) => x.data.localeCompare(y.data));
}
