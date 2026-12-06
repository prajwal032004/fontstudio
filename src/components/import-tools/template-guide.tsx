"use client";

import { useEffect, useState } from "react";
import { Check, Download, Printer, X } from "lucide-react";
import { drawHandwritingTemplate } from "@/lib/image-processing/template";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { cn, downloadBlob } from "@/lib/utils";

const FILE_NAME = "font-studio-handwriting-template-A4.png";

/** Download the blank A4 / 300 DPI template as a PNG. */
export function downloadTemplate() {
  drawHandwritingTemplate().toBlob((blob) => {
    if (blob) downloadBlob(blob, FILE_NAME, "image/png");
  }, "image/png");
}

/** Open the browser print dialog with the template sized exactly to A4. */
export function printTemplate() {
  const url = drawHandwritingTemplate().toDataURL("image/png");
  const w = window.open("", "_blank", "noopener=no");
  if (!w) {
    downloadTemplate();
    return;
  }
  w.document.write(
    `<!doctype html><title>Font Studio template</title><style>@page{size:A4;margin:0}html,body{margin:0}img{width:210mm;height:297mm;display:block}</style><img src="${url}" onload="setTimeout(()=>{window.print()},150)">`,
  );
  w.document.close();
}

/** Renders the template filled in with the site's handwriting, as an on-page example only. */
export function useFilledExample(): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const probe = document.createElement("span");
    probe.className = "display-hand";
    document.body.appendChild(probe);
    const hand = getComputedStyle(probe).fontFamily.split(",")[0];
    probe.remove();
    void document.fonts.ready.then(() => {
      if (!alive) return;
      const canvas = drawHandwritingTemplate({ family: `${hand}, "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive`, color: "#17181c" });
      // a small JPEG is plenty for a preview, and keeps the full-size example off the page
      const small = document.createElement("canvas");
      small.width = 900;
      small.height = Math.round((900 * canvas.height) / canvas.width);
      small.getContext("2d")!.drawImage(canvas, 0, 0, small.width, small.height);
      setSrc(small.toDataURL("image/jpeg", 0.86));
    });
    return () => {
      alive = false;
    };
  }, []);
  return src;
}

const DOS = [
  "White paper, dark felt-tip or gel pen",
  "Rows in order: A–M, N–Z, a–m, n–z, 0–9, symbols",
  "Shoot straight from above in daylight, or scan",
];
const DONTS = ["Pencil, light blue or red ink", "Letters touching each other", "Shadows, folds or a tilted photo"];

/** Card explaining the template, with an example and download / print actions. */
export function TemplateGuide({ className, compact = false }: { className?: string; compact?: boolean }) {
  const example = useFilledExample();
  const [zoom, setZoom] = useState(false);

  return (
    <div className={cn("overflow-hidden rounded-3xl border border-line bg-panel shadow-card", className)}>
      <div className={cn("grid gap-0", compact ? "md:grid-cols-[220px_1fr]" : "md:grid-cols-[280px_1fr]")}>
        <button
          type="button"
          onClick={() => setZoom(true)}
          className="group relative flex items-center justify-center border-b border-line bg-raised p-5 md:border-b-0 md:border-r"
          aria-label="See a filled-in example"
        >
          <div className="relative w-full max-w-[220px] -rotate-2 rounded-md bg-white shadow-float ring-1 ring-black/5 transition-transform duration-300 group-hover:rotate-0 group-hover:scale-[1.03]">
            {example ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={example} alt="Template filled in with handwriting" className="block w-full rounded-md" />
            ) : (
              <div className="aspect-[210/297] w-full animate-pulse rounded-md bg-white" />
            )}
          </div>
          <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-panel/90 px-2.5 py-1 text-2xs font-medium text-muted shadow-card backdrop-blur">
            Example · tap to zoom
          </span>
        </button>

        <div className="flex flex-col gap-4 p-5 sm:p-6">
          <div>
            <p className="text-2xs font-semibold uppercase tracking-[0.14em] text-accent">Best results</p>
            <h3 className="mt-1 text-lg font-semibold tracking-tight text-fg">Use the printable template</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              A4, black & white. Just write each row on its line. The faint grey lines and hints vanish when you upload, so only your ink becomes the font, and every letter is labelled automatically.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <ul className="flex flex-col gap-1.5">
              {DOS.map((t) => (
                <li key={t} className="flex items-start gap-2 text-[13px] text-fg">
                  <Check className="mt-0.5 size-3.5 shrink-0 text-success" /> {t}
                </li>
              ))}
            </ul>
            <ul className="flex flex-col gap-1.5">
              {DONTS.map((t) => (
                <li key={t} className="flex items-start gap-2 text-[13px] text-muted">
                  <X className="mt-0.5 size-3.5 shrink-0 text-danger" /> {t}
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-auto flex flex-wrap gap-2">
            <Button variant="primary" size="lg" icon={<Download className="size-4" />} onClick={downloadTemplate}>
              Download template
            </Button>
            <Button variant="secondary" size="lg" icon={<Printer className="size-4" />} onClick={printTemplate}>
              Print
            </Button>
          </div>
        </div>
      </div>

      <Dialog open={zoom} onClose={() => setZoom(false)} title="A filled-in sheet" description="Write like this: rows of letters on plain paper, dark pen, spaced apart." size="lg">
        <div className="max-h-[70vh] overflow-auto bg-raised p-4">
          {example && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={example} alt="Template filled in with handwriting" className="mx-auto block w-full max-w-[640px] rounded-md bg-white shadow-card" />
          )}
        </div>
      </Dialog>
    </div>
  );
}
