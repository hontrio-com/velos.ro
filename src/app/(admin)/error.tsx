"use client";

import { EroarePagina } from "@/components/shared/eroare-pagina";

export default function EroareAdmin({ error, retry }: { error: unknown; retry: () => void }) {
  return <EroarePagina error={error} retry={retry} inapoi={{ href: "/admin", eticheta: "Înapoi la admin" }} />;
}
