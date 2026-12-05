"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, Minus, Plus } from "lucide-react";
import type { FontProject } from "@/types/font";
import { compileFont } from "@/lib/font-export/compile";
import { sfntToWoff, sfntToWoff2 } from "@/lib/font-export/woff";
import { cn, downloadBlob, formatBytes } from "@/lib/utils";
import { Button, IconButton } from "@/components/ui/button";
import { Badge, Slider, Textarea } from "@/components/ui/fields";
import { toast } from "@/components/ui/toast";

type SidebarTab = "preview" | "export";
type ExportFmt = "ttf" | "otf" | "woff" | "woff2";

export function LivePreviewSidebar({
  project,
  onAdjustGlobalSpacing,
}: {
  project: FontProject;
  onAdjustGlobalSpacing?: (deltaSideBearing: number) => void;
}) {
  const [tab, setTab] = useState<SidebarTab>("preview");
  const [previewText, setPreviewText] = useState("The quick brown fox jumps over the lazy dog");
  const [fontSize, setFontSize] = useState(28);
  const [tracking, setTracking] = useState(0);
  const [spacingUnits, setSpacingUnits] = useState(0);
  const [boldSim, setBoldSim] = useState(false);
  const [italicSim, setItalicSim] = useState(false);

  const [familyName, setFamilyName] = useState<string | null>(null);
  const [compiling, setCompiling] = useState(false);
  const [compiledBytes, setCompiledBytes] = useState(0);
  const [exportFmt, setExportFmt] = useState<ExportFmt>("ttf");
  const [exporting, setExporting] = useState(false);

  const glyphDigest = useMemo(
    () =>
      project.glyphOrder
        .map((id) => `${id}:${project.glyphs[id]?.updatedAt ?? 0}:${project.glyphs[id]?.advanceWidth ?? 0}`)
        .join("|"),
    [project],
  );

  useEffect(() => {
    let cancelled = false;
    let activeFace: FontFace | null = null;
    const t = setTimeout(async () => {
      if (typeof document === "undefined" || typeof FontFace === "undefined") return;
      setCompiling(true);
      try {
        const fam = `FSSidebar_${project.id}_${Date.now()}`;
        const res = await compileFont(project, {
          format: "ttf",
          kerning: true,
          familyNameOverride: fam,
          missingAsNotdef: true,
        });
        if (cancelled) return;
        const face = new FontFace(fam, res.bytes.slice().buffer as ArrayBuffer);
        await face.load();
        if (cancelled) return;
        document.fonts.add(face);
        activeFace = face;
        setFamilyName(fam);
        setCompiledBytes(res.bytes.length);
      } catch {
        // Keep previous preview face if empty
      } finally {
        if (!cancelled) setCompiling(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(t);
      if (activeFace && typeof document !== "undefined") {
        setTimeout(() => document.fonts.delete(activeFace!), 400);
      }
    };
  }, [project, glyphDigest]);

  const handleQuickExport = async (fmt: ExportFmt) => {
    setExporting(true);
    try {
      const outlineFmt = fmt === "otf" ? "otf" : "ttf";
      const res = await compileFont(project, { format: outlineFmt, kerning: true });
      let finalBytes = res.bytes;
      if (fmt === "woff") finalBytes = await sfntToWoff(res.bytes);
      else if (fmt === "woff2") finalBytes = await sfntToWoff2(res.bytes);
      const base = `${project.info.familyName}-${project.info.styleName}`.replace(/[^\w.-]+/g, "_");
      downloadBlob(finalBytes as BlobPart, `${base}.${fmt}`, `font/${fmt}`);
      toast.success(`Exported ${base}.${fmt}`, `${formatBytes(finalBytes.length)} · ${res.glyphCount} glyphs`);
    } catch (e) {
      toast.error("Export failed", (e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <aside className="flex h-full w-full flex-col border-t border-line bg-panel lg:w-80 lg:border-l lg:border-t-0">
      {/* Tabs */}
      <div className="grid grid-cols-2 border-b border-line">
        <button
          type="button"
          onClick={() => setTab("preview")}
          className={cn(
            "py-2.5 text-xs font-medium transition-colors",
            tab === "preview" ? "border-b-2 border-accent text-fg" : "text-subtle hover:text-fg",
          )}
        >
          Preview
        </button>
        <button
          type="button"
          onClick={() => setTab("export")}
          className={cn(
            "py-2.5 text-xs font-medium transition-colors",
            tab === "export" ? "border-b-2 border-accent text-fg" : "text-subtle hover:text-fg",
          )}
        >
          Export
        </button>
      </div>

      {tab === "preview" ? (
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
          <div className="flex items-center justify-between">
            <span className="text-2xs font-semibold uppercase tracking-[0.08em] text-subtle">Live Preview</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setBoldSim((v) => !v)}
                className={cn("size-6 rounded-xs font-serif text-xs font-bold", boldSim ? "bg-accent-soft text-accent-strong" : "text-subtle hover:bg-hover")}
                title="Preview weight emphasis"
              >
                B
              </button>
              <button
                type="button"
                onClick={() => setItalicSim((v) => !v)}
                className={cn("size-6 rounded-xs font-serif text-xs italic", italicSim ? "bg-accent-soft text-accent-strong" : "text-subtle hover:bg-hover")}
                title="Preview italic slant"
              >
                I
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <IconButton label="Smaller preview" size="sm" onClick={() => setFontSize((s) => Math.max(12, s - 2))}>
              <Minus />
            </IconButton>
            <div className="flex-1">
              <Slider min={12} max={72} value={fontSize} onChange={setFontSize} aria-label="Preview size" />
            </div>
            <IconButton label="Larger preview" size="sm" onClick={() => setFontSize((s) => Math.min(72, s + 2))}>
              <Plus />
            </IconButton>
            <span className="w-9 text-right font-mono text-2xs text-muted">{fontSize}px</span>
          </div>

          <Textarea
            value={previewText}
            onChange={(e) => setPreviewText(e.target.value)}
            rows={4}
            aria-label="Live font specimen"
            className="min-h-32 resize-y bg-canvas p-3"
            style={{
              fontFamily: familyName ? `"${familyName}", sans-serif` : "inherit",
              fontSize: `${fontSize}px`,
              letterSpacing: `${tracking}em`,
              lineHeight: 1.3,
              fontWeight: boldSim ? 700 : 400,
              fontStyle: italicSim ? "italic" : "normal",
              fontKerning: "normal",
            }}
          />

          <div className="flex flex-col gap-3 border-t border-line pt-3">
            <div className="flex items-center justify-between">
              <span className="text-2xs font-semibold uppercase tracking-[0.08em] text-subtle">Character Spacing</span>
              <Badge tone={compiling ? "warning" : "success"}>{compiling ? "Compiling…" : formatBytes(compiledBytes)}</Badge>
            </div>

            <Slider
              label="Preview tracking"
              min={-0.08}
              max={0.35}
              step={0.01}
              value={tracking}
              format={(v) => (v < 0 ? "Tight" : v > 0.1 ? "Airy" : `${v.toFixed(2)}em`)}
              onChange={setTracking}
            />

            {onAdjustGlobalSpacing && (
              <div className="flex flex-col gap-2 rounded-sm border border-line bg-raised p-2.5">
                <Slider
                  label="Adjust all bearings"
                  min={-60}
                  max={80}
                  step={5}
                  value={spacingUnits}
                  format={(v) => `${v > 0 ? `+${v}` : v}u`}
                  onChange={setSpacingUnits}
                />
                <Button
                  size="xs"
                  variant="secondary"
                  disabled={spacingUnits === 0}
                  onClick={() => {
                    onAdjustGlobalSpacing(spacingUnits);
                    setSpacingUnits(0);
                  }}
                >
                  Apply {spacingUnits > 0 ? `+${spacingUnits}` : spacingUnits}u to all glyphs
                </Button>
              </div>
            )}
          </div>

          <div className="border-t border-line pt-3">
            <p className="mb-1.5 text-2xs font-semibold uppercase tracking-[0.08em] text-subtle">Quick Alphabet Check</p>
            <p
              className="break-words rounded-sm border border-line bg-canvas p-2.5 leading-snug text-fg"
              style={{ fontFamily: familyName ? `"${familyName}", sans-serif` : "inherit", fontSize: "20px" }}
            >
              ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 !?.,&amp;@
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
          <span className="text-2xs font-semibold uppercase tracking-[0.08em] text-subtle">Quick Export Font</span>
          <div className="grid grid-cols-2 gap-2">
            {(["ttf", "otf", "woff", "woff2"] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setExportFmt(fmt)}
                className={cn(
                  "rounded-sm border py-2 font-mono text-xs uppercase transition-colors",
                  exportFmt === fmt ? "border-accent-line bg-accent-soft text-accent-strong" : "border-line bg-raised text-muted hover:border-line-strong",
                )}
              >
                .{fmt}
              </button>
            ))}
          </div>
          <Button
            variant="primary"
            size="md"
            loading={exporting}
            icon={<Download className="size-4" />}
            onClick={() => void handleQuickExport(exportFmt)}
          >
            Download .{exportFmt.toUpperCase()}
          </Button>
          <p className="text-2xs leading-relaxed text-subtle">
            Generates an installable font binary locally in your browser with all outlines, baseline corrections, metrics, and kerning pairs.
          </p>
        </div>
      )}
    </aside>
  );
}
