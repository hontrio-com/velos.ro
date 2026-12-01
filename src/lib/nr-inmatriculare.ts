// Numărul de înmatriculare în forma de stocare: litere mari și cifre, fără spații sau
// cratime („B 123-ABC” → „B123ABC”). Aceeași regulă o aplică baza de date (trigger-ul
// vehicule_nr_normalizat, migrația 028), deci căutările trebuie să o folosească și ele.

export function normalizeazaNr(nr: string | null | undefined): string {
  return (nr ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Căutare după număr care ignoră spațiile, cratimele și literele mici. */
export function contineNr(nr: string | null | undefined, cautare: string): boolean {
  const k = normalizeazaNr(cautare);
  return k.length > 0 && normalizeazaNr(nr).includes(k);
}
