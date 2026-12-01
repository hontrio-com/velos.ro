"use client";

import { useMemo, useState } from "react";
import { renderSVG } from "uqr";
import { Download, QrCode } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function descarca(blob: Blob, nume: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nume;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Afișul pentru recepție (A5, 150 dpi): numele stației, îndemnul, codul QR și adresa. */
async function deseneazaAfis(svg: string, numeStatie: string, adresaScurta: string): Promise<Blob> {
  const latime = 874;
  const inaltime = 1240;
  const canvas = document.createElement("canvas");
  canvas.width = latime;
  canvas.height = inaltime;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas indisponibil");

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, latime, inaltime);
  ctx.textAlign = "center";
  ctx.fillStyle = "#111318";
  ctx.font = "bold 52px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  ctx.fillText(numeStatie, latime / 2, 150, latime - 80);
  ctx.fillStyle = "#374151";
  ctx.font = "36px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  ctx.fillText("Programează-te online la ITP", latime / 2, 230, latime - 80);
  ctx.font = "28px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  ctx.fillStyle = "#6B7280";
  ctx.fillText("Scanează codul cu camera telefonului", latime / 2, 280);

  const imagine = new Image();
  // Lățime și înălțime explicite: fără ele, unele browsere (Firefox) nu desenează SVG-ul.
  const svgCuDimensiuni = svg.replace("<svg ", '<svg width="620" height="620" ');
  const urlSvg = URL.createObjectURL(new Blob([svgCuDimensiuni], { type: "image/svg+xml" }));
  try {
    await new Promise<void>((resolve, reject) => {
      imagine.onload = () => resolve();
      imagine.onerror = () => reject(new Error("QR"));
      imagine.src = urlSvg;
    });
    const latura = 620;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(imagine, (latime - latura) / 2, 340, latura, latura);
  } finally {
    URL.revokeObjectURL(urlSvg);
  }

  ctx.fillStyle = "#1565D8";
  ctx.font = "bold 40px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  ctx.fillText(adresaScurta, latime / 2, 1060, latime - 80);
  ctx.fillStyle = "#6B7280";
  ctx.font = "24px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  ctx.fillText("Programare în câteva secunde, fără apel", latime / 2, 1110);

  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG"))), "image/png")
  );
}

/**
 * Codul QR al paginii publice a stației, cu afiș de tipărit pentru recepție (PNG) și
 * codul simplu (SVG). Generat în browser, fără servicii externe.
 */
export function CodQrPagina({ url, numeStatie, className }: { url: string; numeStatie: string; className?: string }) {
  const [deschis, setDeschis] = useState(false);
  const [lucreaza, setLucreaza] = useState(false);
  const svg = useMemo(() => (deschis ? renderSVG(url, { ecc: "M", border: 2 }) : ""), [deschis, url]);
  const adresaScurta = url.replace(/^https?:\/\/(www\.)?/, "");
  const numeFisier = adresaScurta.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();

  async function descarcaAfis() {
    setLucreaza(true);
    try {
      descarca(await deseneazaAfis(svg, numeStatie, adresaScurta), `afis-programari-${numeFisier}.png`);
    } catch {
      toast.error("Afișul nu a putut fi generat. Descarcă doar codul (SVG).");
    } finally {
      setLucreaza(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setDeschis(true)}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-[#374151] shadow-sm transition-colors hover:bg-[#F9FAFB]",
          className
        )}
      >
        <QrCode className="h-3.5 w-3.5" aria-hidden />
        Cod QR
      </button>
      <Dialog open={deschis} onOpenChange={setDeschis}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Codul QR al paginii de programări</DialogTitle>
            <DialogDescription>
              Pune-l la recepție sau pe geam: clienții îl scanează cu telefonul și ajung direct la {adresaScurta}.
            </DialogDescription>
          </DialogHeader>
          {svg && (
            <div
              className="mx-auto w-56 [&>svg]:h-auto [&>svg]:w-full"
              role="img"
              aria-label={`Cod QR pentru ${adresaScurta}`}
              // SVG generat local de uqr din adresa paginii (doar dreptunghiuri, fără text).
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button className="flex-1 gap-1.5" onClick={descarcaAfis} disabled={lucreaza || !svg}>
              <Download className="h-3.5 w-3.5" aria-hidden />
              Afiș de tipărit (PNG)
            </Button>
            <Button
              variant="outline"
              className="flex-1 gap-1.5"
              disabled={!svg}
              onClick={() => descarca(new Blob([svg], { type: "image/svg+xml" }), `cod-qr-${numeFisier}.svg`)}
            >
              <Download className="h-3.5 w-3.5" aria-hidden />
              Doar codul (SVG)
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
