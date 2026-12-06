"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, FileCode2, FileImage, FileUp, Trash2 } from "lucide-react";
import type { Contour } from "@/types/font";
import { useEditor } from "@/stores/editor-store";
import { useProject } from "@/stores/project-store";
import { charDefByName, glyphNameFor, parseCharInput } from "@/lib/font-engine/charsets";
import { transformContour } from "@/lib/font-engine/geometry";
import { createGlyph } from "@/lib/font-engine/project";
import { touch } from "@/lib/font-engine/glyph-ops";
import { preprocessImageData, traceRegionToContours } from "@/lib/image-processing/vision";
import { contoursToPathD } from "@/lib/svg-engine/path-data";
import { importSvgText } from "@/lib/svg-engine/svg-import";
import { projectHref } from "@/components/layout/nav";
import { ProjectRoute } from "@/components/layout/project-shell";
import { Button, IconButton } from "@/components/ui/button";
import { Badge, Input, Slider, Switch } from "@/components/ui/fields";
import { BrowserOnly, EmptyState, Panel } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";

interface ImportItem {
  id: string;
  fileName: string;
  kind: "svg" | "image";
  targetChar: string;
  contours: Contour[];
  advanceWidth: number;
  error?: string;
  warnings: string[];
  rawImage?: { rgba: Uint8ClampedArray; w: number; h: number };
}

function guessCharFromFilename(name: string): string {
  const base = name.replace(/\.[^.]+$/, "");
  if (Array.from(base).length === 1) return base;
  const parsed = parseCharInput(base);
  if (parsed != null) return String.fromCodePoint(parsed);
  const byName = charDefByName(base);
  if (byName) return String.fromCodePoint(byName.cp);
  const m = base.match(/^([A-Za-z0-9])[_-]/);
  return m ? m[1] : "";
}

function FilesImportInner() {
  const router = useRouter();
  const project = useProject((s) => s.project)!;
  const mutate = useProject((s) => s.mutate);
  const setActiveGlyph = useEditor((s) => s.setActiveGlyph);

  const [items, setItems] = useState<ImportItem[]>([]);
  const [scaleToCap, setScaleToCap] = useState(true);
  const [rasterThreshold, setRasterThreshold] = useState(128);
  const [rasterInvert, setRasterInvert] = useState(false);
  const [traceError, setTraceError] = useState(2.5);
  const fileRef = useRef<HTMLInputElement>(null);

  const traceRaster = (rgba: Uint8ClampedArray, w: number, h: number) => {
    const prep = preprocessImageData(rgba, w, h, {
      threshold: rasterThreshold,
      autoThreshold: false,
      contrast: 1.3,
      removeBackground: false,
      denoise: 1,
      invert: rasterInvert,
      deskewAngle: 0,
    });
    return traceRegionToContours(
      prep.binary,
      prep.width,
      prep.height,
      { x: 0, y: 0, w: prep.width, h: prep.height },
      project.metrics,
      { error: traceError, cornerAngle: 40, minSpeckArea: 8, targetHeightRatio: 0.95 },
    );
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const next: ImportItem[] = [];
    for (const f of Array.from(files)) {
      const lower = f.name.toLowerCase();
      const guessed = guessCharFromFilename(f.name);
      if (lower.endsWith(".svg")) {
        try {
          const text = await f.text();
          const res = importSvgText(text, project.metrics, { scaleToCapHeight: scaleToCap });
          next.push({
            id: `imp_${Date.now()}_${Math.random()}`,
            fileName: f.name,
            kind: "svg",
            targetChar: guessed,
            contours: res.contours,
            advanceWidth: res.advanceWidth,
            warnings: res.warnings,
          });
        } catch (e) {
          next.push({
            id: `imp_${Date.now()}_${Math.random()}`,
            fileName: f.name,
            kind: "svg",
            targetChar: guessed,
            contours: [],
            advanceWidth: project.metrics.defaultAdvanceWidth,
            warnings: [],
            error: (e as Error).message,
          });
        }
      } else if (/\.(png|jpe?g|webp)$/i.test(lower)) {
        try {
          const url = URL.createObjectURL(f);
          const img = await new Promise<HTMLImageElement>((res, rej) => {
            const im = new Image();
            im.onload = () => res(im);
            im.onerror = rej;
            im.src = url;
          });
          URL.revokeObjectURL(url);
          const c = document.createElement("canvas");
          const scale = Math.min(1, 700 / Math.max(img.width, img.height));
          c.width = Math.max(1, Math.round(img.width * scale));
          c.height = Math.max(1, Math.round(img.height * scale));
          const ctx = c.getContext("2d")!;
          ctx.drawImage(img, 0, 0, c.width, c.height);
          const data = ctx.getImageData(0, 0, c.width, c.height);
          const traced = traceRaster(data.data, c.width, c.height);
          next.push({
            id: `imp_${Date.now()}_${Math.random()}`,
            fileName: f.name,
            kind: "image",
            targetChar: guessed,
            contours: traced.contours,
            advanceWidth: traced.advanceWidth,
            warnings: [],
            rawImage: { rgba: data.data, w: c.width, h: c.height },
          });
        } catch {
          next.push({
            id: `imp_${Date.now()}_${Math.random()}`,
            fileName: f.name,
            kind: "image",
            targetChar: guessed,
            contours: [],
            advanceWidth: project.metrics.defaultAdvanceWidth,
            warnings: [],
            error: "Could not decode image file.",
          });
        }
      } else {
        toast.warning(`Skipped ${f.name}`, "Supported formats: SVG, PNG, JPG, WebP");
      }
    }
    setItems((prev) => [...prev, ...next]);
  };

  const retraceRasters = () => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.kind !== "image" || !it.rawImage) return it;
        const traced = traceRaster(it.rawImage.rgba, it.rawImage.w, it.rawImage.h);
        return { ...it, contours: traced.contours, advanceWidth: traced.advanceWidth };
      }),
    );
  };

  const handleImportAll = () => {
    const valid = items.filter((it) => !it.error && it.contours.length > 0 && it.targetChar.trim().length > 0);
    if (!valid.length) {
      toast.warning("Nothing ready to import", "Assign a target character to each valid item.");
      return;
    }
    let firstId = "";
    const importedIds: string[] = [];
    mutate((p) => {
      const glyphs = { ...p.glyphs };
      const order = [...p.glyphOrder];
      for (const it of valid) {
        const cp = parseCharInput(it.targetChar);
        if (cp == null) continue;
        const id = glyphNameFor(cp);
        if (!glyphs[id]) {
          glyphs[id] = createGlyph(cp, p.metrics, id);
          order.push(id);
        }
        glyphs[id] = touch(glyphs[id], {
          contours: it.contours,
          advanceWidth: it.advanceWidth,
          source: it.kind === "svg" ? "svg" : "image",
        });
        importedIds.push(id);
        if (!firstId) firstId = id;
      }
      return {
        ...p,
        glyphs,
        glyphOrder: order,
        imports: [
          ...p.imports,
          {
            id: `files_${Date.now()}`,
            kind: "svg",
            fileName: valid.map((v) => v.fileName).join(", ").slice(0, 120),
            date: Date.now(),
            glyphIds: importedIds,
          },
        ],
      };
    }, "Batch import SVG/Image glyphs");

    toast.success(`Imported ${importedIds.length} glyph(s)`);
    if (firstId) setActiveGlyph(firstId);
    router.push(projectHref("glyphs", project.id));
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <input
        ref={fileRef}
        type="file"
        accept=".svg,image/svg+xml,image/png,image/jpeg,image/webp"
        multiple
        hidden
        onChange={(e) => void handleFiles(e.target.files)}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-panel px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-4">
          <Button size="sm" variant="secondary" icon={<FileUp className="size-3.5" />} onClick={() => fileRef.current?.click()}>
            Add SVG / Image files
          </Button>
          <Switch checked={scaleToCap} onChange={setScaleToCap} label="Scale SVG to Cap Height" />
          <div className="w-36">
            <Slider label="Raster threshold" min={20} max={235} value={rasterThreshold} onChange={setRasterThreshold} />
          </div>
          <div className="w-32">
            <Slider label="Smooth" min={1} max={8} step={0.5} value={traceError} onChange={setTraceError} />
          </div>
          <Switch checked={rasterInvert} onChange={setRasterInvert} label="Invert raster" />
          {items.some((i) => i.kind === "image") && (
            <Button size="xs" variant="outline" onClick={retraceRasters}>
              Re-trace images
            </Button>
          )}
        </div>

        <Button
          size="sm"
          variant="primary"
          icon={<Check className="size-3.5" />}
          disabled={!items.some((i) => !i.error && i.contours.length && i.targetChar.trim())}
          onClick={handleImportAll}
        >
          Import {items.filter((i) => !i.error && i.contours.length && i.targetChar.trim()).length} glyph(s)
        </Button>
      </div>

      <div
        className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void handleFiles(e.dataTransfer.files);
        }}
      >
        {items.length === 0 ? (
          <EmptyState
            className="mx-auto max-w-xl rounded-lg border border-dashed border-line-strong bg-panel py-16"
            icon={<FileUp />}
            title="Drop SVG or raster images to import"
            description="Select single or multiple .svg, .png, .jpg, or .webp files. Filenames like A.svg or uni0041.svg are matched automatically."
            action={
              <Button variant="primary" icon={<FileUp className="size-3.5" />} onClick={() => fileRef.current?.click()}>
                Select files
              </Button>
            }
          />
        ) : (
          <div className="mx-auto grid max-w-5xl gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((it) => {
              const asc = project.metrics.ascender;
              const h = Math.max(100, asc - project.metrics.descender);
              const d = contoursToPathD(it.contours.map((c) => transformContour(c, [1, 0, 0, -1, 0, asc])));
              return (
                <Panel key={it.id} className="flex flex-col gap-3 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {it.kind === "svg" ? <FileCode2 className="size-4 shrink-0 text-accent" /> : <FileImage className="size-4 shrink-0 text-success" />}
                      <span className="truncate text-xs font-medium text-fg">{it.fileName}</span>
                    </div>
                    <IconButton label="Remove file" size="sm" onClick={() => setItems((p) => p.filter((x) => x.id !== it.id))}>
                      <Trash2 />
                    </IconButton>
                  </div>

                  {it.error ? (
                    <div className="flex items-start gap-2 rounded-sm border border-danger/30 bg-danger-soft p-2.5 text-xs text-danger">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                      <span>{it.error}</span>
                    </div>
                  ) : (
                    <div className="flex h-28 items-center justify-center rounded-sm border border-line bg-[var(--canvas-bg)] p-2">
                      <svg viewBox={`0 0 ${Math.max(it.advanceWidth, 400)} ${h}`} className="h-full w-full text-fg">
                        <line x1={0} y1={asc} x2={Math.max(it.advanceWidth, 400)} y2={asc} stroke="var(--accent)" strokeOpacity={0.4} strokeWidth={4} />
                        <path d={d} fill="currentColor" fillRule="nonzero" />
                      </svg>
                    </div>
                  )}

                  {it.warnings.length > 0 && (
                    <p className="text-2xs text-warning">{it.warnings[0]}</p>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <Badge>{it.contours.length} contours</Badge>
                    <div className="flex items-center gap-1.5">
                      <span className="text-2xs text-subtle">Assign:</span>
                      <Input
                        value={it.targetChar}
                        onChange={(e) =>
                          setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, targetChar: e.target.value } : x)))
                        }
                        placeholder="A or U+0041"
                        className="h-7 w-24 text-center font-mono text-xs"
                      />
                    </div>
                  </div>
                </Panel>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function FilesImportPage() {
  return (
    <BrowserOnly reason="SVG and image import runs locally in the browser.">
      <ProjectRoute section="import">
        <FilesImportInner />
      </ProjectRoute>
    </BrowserOnly>
  );
}
