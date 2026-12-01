/**
 * O relație „unu la unu” din PostgREST vine ca obiect, iar una „unu la mulți” ca
 * listă — în funcție de constrângerile din bază, nu de cod. Primul element, oricum ar veni.
 */
export function unu<T>(r: T | T[] | null | undefined): T | null {
  return Array.isArray(r) ? (r[0] ?? null) : (r ?? null);
}
