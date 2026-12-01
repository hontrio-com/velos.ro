"use client";

import { EroarePagina } from "@/components/shared/eroare-pagina";

export default function EroareDashboard({ error, retry }: { error: unknown; retry: () => void }) {
  return <EroarePagina error={error} retry={retry} />;
}
