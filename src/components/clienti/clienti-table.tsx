"use client";

import { useState, useMemo, useCallback, useEffect, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import {
  useReactTable,
  getCoreRowModel,
  type SortingState,
  type RowSelectionState,
  flexRender,
} from "@tanstack/react-table";
import { toast } from "sonner";
import {
  Search,
  Plus,
  Trash2,
  Download,
  X,
  ChevronLeft,
  ChevronRight,
  Users,
  Upload,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ClientDrawer, type ClientData } from "./client-drawer";

// Fereastra de import (cu papaparse) se încarcă doar la deschidere.
const ImportClientiDialog = dynamic(
  () => import("./import-clienti-dialog").then((m) => m.ImportClientiDialog),
  { ssr: false }
);
import { useConfirmare } from "@/components/shared/confirmare-dialog";
import { deleteClientAction, exportClientiAction } from "@/lib/actions/clienti";
import { getClientiColumns, type ClientRow } from "./clienti-columns";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";

interface ClientiTableProps {
  /** Doar pagina curentă: paginarea, căutarea și sortarea se fac pe server (PERF-05). */
  data: ClientRow[];
  statieId: string;
  /** Câți clienți se potrivesc căutării (pentru paginare). */
  total: number;
  /** Toți clienții stației (starea goală: „niciun client înregistrat”). */
  totalStatie: number;
  /** 1 = prima pagină. */
  pagina: number;
  marimePagina: number;
  cautare: string;
  sortare: { id: string; desc: boolean };
}

/** Paginile afișate: prima, ultima și cele din jurul paginii curente (null = „…”). */
function paginiVizibile(curenta: number, total: number): (number | null)[] {
  const set = new Set([1, total, curenta - 1, curenta, curenta + 1].filter((x) => x >= 1 && x <= total));
  const lista = [...set].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  for (const [i, x] of lista.entries()) {
    if (i > 0 && x - lista[i - 1] > 1) out.push(null);
    out.push(x);
  }
  return out;
}

function exportCsv(rows: ClientRow[]) {
  const headers = [
    "Nume", "Prenume", "Telefon", "Email", "Vehicule",
    "Programări", "Total RON", "SMS Optin", "Creat la",
  ];
  const lines = rows.map((r) =>
    [
      r.nume, r.prenume ?? "", r.telefon, r.email ?? "",
      r.nr_vehicule, r.nr_programari, r.total_cheltuit,
      r.sms_optin ? "Da" : "Nu",
      new Date(r.created_at).toLocaleDateString("ro-RO"),
    ]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
      .join(";")
  );
  // „;” ca separator (Excel cu setări românești pune altfel totul într-o singură
  // coloană), ca exporturile din Rapoarte.
  const csv = [headers.map((h) => `"${h}"`).join(";"), ...lines].join("\r\n");
  // BOM-ul UTF-8: fără el, Excel deschide fișierul în altă codificare și strică diacriticele.
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `clienti-${new Date().toISOString().split("T")[0]}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function ClientiTable({
  data,
  statieId,
  total,
  totalStatie,
  pagina,
  marimePagina,
  cautare,
  sortare,
}: ClientiTableProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [seIncarca, startTransition] = useTransition();
  const [textCautare, setTextCautare] = useState(cautare);
  // Ultima căutare trimisă din căsuță și ultima venită de la server: o navigare din afara
  // căsuței (meniul, înapoi) aduce altă căutare, iar căsuța o preia (altfel o readucea).
  const [cautareCeruta, setCautareCeruta] = useState(cautare);
  const [cautareVazuta, setCautareVazuta] = useState(cautare);
  if (cautare !== cautareVazuta) {
    setCautareVazuta(cautare);
    if (cautare !== cautareCeruta) {
      setCautareCeruta(cautare);
      setTextCautare(cautare);
    }
  }
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [seExporta, setSeExporta] = useState(false);

  // Starea listei (căutare, sortare, pagină) e în URL: serverul randează pagina cerută.
  const navigheaza = useCallback(
    (schimbari: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(schimbari)) {
        if (v === null || v === "") params.delete(k);
        else params.set(k, v);
      }
      setRowSelection({});
      if ("q" in schimbari) setCautareCeruta(schimbari.q ?? "");
      const qs = params.toString();
      startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
    },
    [pathname, router, searchParams]
  );

  // Căutarea pornește la 350 ms după ultima tastă.
  useEffect(() => {
    const text = textCautare.trim();
    if (text === cautare) return;
    const t = setTimeout(() => navigheaza({ q: text || null, p: null }), 350);
    return () => clearTimeout(t);
  }, [textCautare, cautare, navigheaza]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editClient, setEditClient] = useState<ClientData | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirma, dialogConfirmare] = useConfirmare();
  const [importDeschis, setImportDeschis] = useState(false);
  // Progresul ștergerii în masă („3 / 20”), null când nu rulează.
  const [progresStergere, setProgresStergere] = useState<{ gata: number; total: number } | null>(null);

  const callbacks = useMemo(
    () => ({
      onEdit: (c: ClientRow) => {
        setEditClient(c);
        setDrawerOpen(true);
      },
      onDelete: async (c: ClientRow) => {
        const ok = await confirma({
          titlu: `Ștergi clientul ${[c.nume, c.prenume].filter(Boolean).join(" ")}?`,
          descriere: "Se șterg și vehiculele lui fără istoric. Acțiunea nu poate fi anulată.",
          actiune: "Șterge clientul",
          periculos: true,
        });
        if (!ok) return;
        setDeletingId(c.id);
        const result = await deleteClientAction(c.id);
        setDeletingId(null);
        if ("error" in result) {
          toast.error(result.error);
        } else {
          toast.success("Client șters");
          router.refresh();
        }
      },
      onAddVehicul: (clientId: string) => {
        router.push(`/clienti/${clientId}?tab=vehicule`);
      },
      onProgramareNoua: (clientId: string) => {
        router.push(`/programari?client=${clientId}`);
      },
      onViewProfil: (clientId: string) => {
        router.push(`/clienti/${clientId}`);
      },
    }),
    [router, confirma]
  );

  const columns = useMemo(() => getClientiColumns(callbacks), [callbacks]);

  const sorting: SortingState = [sortare];
  const pageCount = Math.max(1, Math.ceil(total / marimePagina));
  const table = useReactTable({
    data,
    columns,
    getRowId: (r) => r.id,
    state: { sorting, rowSelection, pagination: { pageIndex: pagina - 1, pageSize: marimePagina } },
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
    pageCount,
    onSortingChange: (actualizare) => {
      const urm = typeof actualizare === "function" ? actualizare(sorting) : actualizare;
      const s = urm[0];
      const implicit = !s || (s.id === "created_at" && s.desc);
      navigheaza({ sort: implicit ? null : s.id, dir: implicit ? null : s.desc ? "desc" : "asc", p: null });
    },
    onRowSelectionChange: setRowSelection,
    getCoreRowModel: getCoreRowModel(),
  });

  function laPagina(numar: number) {
    navigheaza({ p: numar > 1 ? String(numar) : null });
  }

  async function exportaTot() {
    setSeExporta(true);
    try {
      const r = await exportClientiAction(cautare);
      if ("error" in r) toast.error(r.error);
      else {
        exportCsv(r.randuri);
        if (r.trunchiat) toast.info("Exportul conține primii 20.000 de clienți. Restrânge căutarea pentru restul.");
      }
    } catch {
      toast.error("Exportul nu a reușit. Verifică conexiunea și încearcă din nou.");
    } finally {
      setSeExporta(false);
    }
  }

  const selectedRows = table.getSelectedRowModel().rows.map((r) => r.original);
  const hasSelection = selectedRows.length > 0;

  const handleBulkDelete = async () => {
    if (progresStergere) return;
    const deSters = [...selectedRows];
    const n = deSters.length;
    const ok = await confirma({
      titlu: n === 1 ? "Ștergi 1 client?" : `Ștergi ${n} clienți?`,
      descriere:
        "Acțiunea este permanentă. Clienții cu programări în istoric nu se șterg: îi vei vedea în lista de la final.",
      actiune: n === 1 ? "Șterge clientul" : `Șterge ${n} clienți`,
      periculos: true,
    });
    if (!ok) return;

    let sterse = 0;
    // Clienții nefinalizați, cu motivul primit de la server (sau eroarea de rețea).
    const nesterse: { nume: string; motiv: string }[] = [];
    setProgresStergere({ gata: 0, total: n });
    for (const [i, c] of deSters.entries()) {
      const nume = [c.nume, c.prenume].filter(Boolean).join(" ");
      try {
        const r = await deleteClientAction(c.id);
        if ("error" in r) nesterse.push({ nume, motiv: r.error });
        else sterse++;
      } catch {
        nesterse.push({ nume, motiv: "eroare de conexiune" });
      }
      setProgresStergere({ gata: i + 1, total: n });
    }
    setProgresStergere(null);
    setRowSelection({});
    router.refresh();

    if (sterse > 0) toast.success(sterse === 1 ? "1 client șters" : `${sterse} clienți șterși`);
    if (nesterse.length > 0) {
      const primii = nesterse.slice(0, 3).map((x) => x.nume).join(", ");
      const restul = nesterse.length > 3 ? ` și încă ${nesterse.length - 3}` : "";
      const motive = [...new Set(nesterse.map((x) => x.motiv))];
      toast.warning(
        nesterse.length === 1 ? "1 client nu a fost șters" : `${nesterse.length} clienți nu au fost șterși`,
        {
          description: `${primii}${restul}. Motiv: ${motive.length === 1 ? motive[0] : "au istoric sau au apărut erori"}`,
          duration: 10_000,
        }
      );
    }
  };

  const { rows } = table.getRowModel();
  const from = total === 0 ? 0 : (pagina - 1) * marimePagina + 1;
  const to = Math.min((pagina - 1) * marimePagina + rows.length, total);

  return (
    <>
      {/* Toolbar */}
      <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 mb-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          {/* Search: pe mobil pe toată lățimea, deasupra butoanelor */}
          <div className="relative w-full sm:max-w-[320px] sm:flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#6B7280]" />
            <Input
              placeholder="Caută după nume, telefon, email, nr. auto..."
              aria-label="Caută clienți"
              value={textCautare}
              onChange={(e) => setTextCautare(e.target.value)}
              className="pl-9 border-[#E5E7EB] bg-[#F9FAFB] focus-visible:bg-white text-sm"
            />
            {textCautare && (
              <button
                type="button"
                aria-label="Șterge căutarea"
                onClick={() => {
                  setTextCautare("");
                  navigheaza({ q: null, p: null });
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#374151]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <Button
              variant="outline"
              size="sm"
              onClick={exportaTot}
              disabled={seExporta || total === 0}
              className="border-[#E5E7EB] text-[#374151] text-xs gap-1.5"
            >
              <Download className="h-3.5 w-3.5" />
              {seExporta ? "Se pregătește…" : "Export CSV"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setImportDeschis(true)}
              className="border-[#E5E7EB] text-[#374151] text-xs gap-1.5"
            >
              <Upload className="h-3.5 w-3.5" />
              Importă CSV
            </Button>
            <button
              onClick={() => { setEditClient(null); setDrawerOpen(true); }}
              className="flex items-center gap-1.5 h-8 px-3 bg-[#1877F2] text-white text-xs font-medium rounded-lg hover:bg-[#1565D8] transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              Adaugă client
            </button>
          </div>
        </div>

        {/* Bulk actions */}
        <AnimatePresence>
          {hasSelection && (
            <motion.div
              initial={{ opacity: 0, height: 0, marginTop: 0 }}
              animate={{ opacity: 1, height: "auto", marginTop: 12 }}
              exit={{ opacity: 0, height: 0, marginTop: 0 }}
              className="flex items-center gap-3 overflow-hidden"
            >
              <span className="text-sm font-medium text-[#1877F2]">
                {selectedRows.length} selectați
              </span>
              <button
                onClick={() => exportCsv(selectedRows)}
                className="flex items-center gap-1 text-xs text-[#6B7280] hover:text-[#374151] transition-colors"
              >
                <Download className="h-3 w-3" /> Exportă
              </button>
              <button
                onClick={handleBulkDelete}
                disabled={progresStergere !== null}
                className="flex items-center gap-1 text-xs text-red-600 hover:text-red-700 transition-colors disabled:opacity-60"
              >
                <Trash2 className="h-3 w-3" />
                {progresStergere ? `Se șterg… ${progresStergere.gata} / ${progresStergere.total}` : "Șterge"}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Table */}
      <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
        {totalStatie === 0 && !cautare ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#F7F8FA] mb-4">
              <Users className="h-6 w-6 text-[#6B7280]" />
            </div>
            <p className="text-sm font-medium text-[#111318]">Niciun client înregistrat</p>
            <p className="text-xs text-[#6B7280] mt-1 mb-4">
              Adaugă primul client pentru a începe
            </p>
            <button
              onClick={() => { setEditClient(null); setDrawerOpen(true); }}
              className="flex items-center gap-1.5 h-8 px-3 bg-[#1877F2] text-white text-xs font-medium rounded-lg hover:bg-[#1565D8]"
            >
              <Plus className="h-3.5 w-3.5" />
              Adaugă client
            </button>
            <button
              type="button"
              onClick={() => setImportDeschis(true)}
              className="mt-2 text-xs font-medium text-[#1877F2] hover:underline"
            >
              sau importă clienții dintr-un fișier CSV
            </button>
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <p className="text-sm font-medium text-[#374151]">
              {cautare ? (
                <>
                  Niciun client găsit pentru <strong>«{cautare}»</strong>
                </>
              ) : (
                "Pagina aceasta nu mai are clienți."
              )}
            </p>
            <button
              type="button"
              onClick={() => {
                setTextCautare("");
                navigheaza({ q: null, p: null });
              }}
              className="mt-2 text-xs text-[#1877F2] hover:underline"
            >
              {cautare ? "Șterge căutarea" : "Înapoi la prima pagină"}
            </button>
          </div>
        ) : (
          <div className={cn("overflow-x-auto transition-opacity", seIncarca && "opacity-60")} aria-busy={seIncarca}>
            <table className="w-full">
              <thead>
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id} className="border-b border-[#E5E7EB] bg-[#F9FAFB]">
                    {hg.headers.map((h) => (
                      <th
                        key={h.id}
                        className="px-4 py-3 text-left text-xs font-medium text-[#6B7280] first:pl-5 last:pr-5 whitespace-nowrap"
                        style={{ width: h.getSize() }}
                      >
                        {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr
                    key={row.id}
                    className={cn(
                      "group/row border-b border-[#F9FAFB] cursor-pointer transition-colors",
                      row.getIsSelected() ? "bg-[#EFF6FF]" : "hover:bg-[#F9FAFB]",
                      deletingId === row.original.id && "opacity-50 pointer-events-none"
                    )}
                    onClick={() => router.push(`/clienti/${row.original.id}`)}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="px-4 py-3 first:pl-5 last:pr-5">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Subsol: paginarea pe server, cu toate paginile accesibile */}
        {total > 0 && (
          <nav aria-label="Paginare clienți" className="flex flex-col gap-3 px-5 py-3 border-t border-[#E5E7EB] sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-[#6B7280]">
              Afișând {from}–{to} din {total} clienți
            </p>
            <div className="flex items-center gap-3">
              <Select
                value={String(marimePagina)}
                onValueChange={(v) => navigheaza({ n: v === "25" ? null : (v as string), p: null })}
              >
                <SelectTrigger className="h-8 w-[120px] text-xs border-[#E5E7EB]" aria-label="Clienți pe pagină">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[25, 50, 100].map((n) => (
                    <SelectItem key={n} value={String(n)} className="text-xs">
                      {n} pe pagină
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => laPagina(pagina - 1)}
                  disabled={pagina <= 1 || seIncarca}
                  aria-label="Pagina anterioară"
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E5E7EB] text-[#374151] hover:bg-[#F9FAFB] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
                </button>
                {paginiVizibile(pagina, pageCount).map((numar, i) =>
                  numar === null ? (
                    <span key={`gol-${i}`} className="px-1 text-xs text-[#6B7280]" aria-hidden>
                      …
                    </span>
                  ) : (
                    <button
                      key={numar}
                      type="button"
                      onClick={() => laPagina(numar)}
                      aria-label={`Pagina ${numar}`}
                      aria-current={numar === pagina ? "page" : undefined}
                      className={cn(
                        "flex h-8 min-w-8 px-1.5 items-center justify-center rounded-md text-xs font-medium transition-colors",
                        numar === pagina
                          ? "bg-[#1877F2] text-white"
                          : "border border-[#E5E7EB] text-[#374151] hover:bg-[#F9FAFB]"
                      )}
                    >
                      {numar}
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={() => laPagina(pagina + 1)}
                  disabled={pagina >= pageCount || seIncarca}
                  aria-label="Pagina următoare"
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E5E7EB] text-[#374151] hover:bg-[#F9FAFB] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                </button>
              </div>
            </div>
          </nav>
        )}
      </div>

      <ClientDrawer
        open={drawerOpen}
        onClose={() => { setDrawerOpen(false); setEditClient(null); }}
        onSuccess={() => { setDrawerOpen(false); setEditClient(null); router.refresh(); }}
        initial={editClient}
      />
      {dialogConfirmare}
      {importDeschis && <ImportClientiDialog open={importDeschis} onClose={() => setImportDeschis(false)} />}
    </>
  );
}
