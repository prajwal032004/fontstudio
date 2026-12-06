"use client";

import { useRef, useState } from "react";
import {
  AlignCenterHorizontal,
  ArrowLeftRight,
  Check,
  ClipboardCopy,
  ClipboardPaste,
  Combine,
  Copy,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  ImagePlus,
  Minimize2,
  Maximize2,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { useEditor } from "@/stores/editor-store";
import { useProject } from "@/stores/project-store";
import { charDef, charDescription } from "@/lib/font-engine/charsets";
import { removeOverlaps } from "@/lib/font-engine/boolean";
import {
  cloneContour,
  correctDirections,
  isClockwise,
  isEmptyBBox,
  parseNodeKey,
  reverseContour,
  roundContour,
} from "@/lib/font-engine/geometry";
import {
  centerGlyph,
  composeAccented,
  setLeftSideBearing,
  setRightSideBearing,
  sideBearings,
  touch,
  transformContoursAround,
  translateContours,
} from "@/lib/font-engine/glyph-ops";
import { glyphStatus } from "@/lib/font-engine/project";
import { isScratchProject } from "@/lib/svg-engine/scratch";
import { Badge, NumberField, Select, Slider, Switch } from "@/components/ui/fields";
import { Button, IconButton } from "@/components/ui/button";
import { SectionTitle } from "@/components/ui/misc";
import { Dialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";

export function GlyphPropertiesSidebar() {
  const project = useProject((s) => s.project);
  const updateGlyph = useProject((s) => s.updateGlyph);
  const mutate = useProject((s) => s.mutate);
  const activeGlyphId = useEditor((s) => s.activeGlyphId);
  const selection = useEditor((s) => s.selection);
  const clipboard = useEditor((s) => s.clipboard);
  const setEditor = useEditor((s) => s.set);
  const advanced = useEditor((s) => s.advanced);

  const [scalePct, setScalePct] = useState(100);
  const [rotDeg, setRotDeg] = useState(0);
  const [dupOpen, setDupOpen] = useState(false);
  const [dupTarget, setDupTarget] = useState("");
  const bgInputRef = useRef<HTMLInputElement>(null);

  if (!project || !activeGlyphId || !project.glyphs[activeGlyphId]) {
    return (
      <aside className="flex h-full w-full items-center justify-center border-l border-line bg-panel p-4 text-xs text-subtle">
        Select a glyph to inspect properties
      </aside>
    );
  }

  const glyph = project.glyphs[activeGlyphId];
  const { lsb, rsb, bbox } = sideBearings(glyph);
  const hasBox = bbox != null && !isEmptyBBox(bbox);
  const width = hasBox ? Math.round(bbox!.xMax - bbox!.xMin) : 0;
  const height = hasBox ? Math.round(bbox!.yMax - bbox!.yMin) : 0;
  const nodeCount = glyph.contours.reduce((acc, c) => acc + c.nodes.length, 0);
  const st = glyphStatus(glyph);
  const def = glyph.unicode != null ? charDef(glyph.unicode) : undefined;
  const scratch = isScratchProject(project);

  const selectedContourIds = new Set(selection.map((k) => parseNodeKey(k)[0]));

  const applyContours = (fn: (c: typeof glyph.contours) => typeof glyph.contours, label: string) => {
    updateGlyph(glyph.id, (g) => touch(g, { contours: fn(g.contours).map((c) => roundContour(c, 0.5)) }), label);
  };

  const handleCompose = () => {
    if (glyph.unicode == null) return;
    const res = composeAccented(project, glyph.unicode);
    if ("error" in res) {
      toast.warning("Cannot compose accent", res.error);
      return;
    }
    updateGlyph(
      glyph.id,
      (g) => touch(g, { contours: res.contours, advanceWidth: res.advanceWidth, source: "composed" }),
      "Compose accented glyph",
    );
    toast.success("Accented glyph composed");
  };

  const handleBgUpload = async (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const img = new Image();
      img.onload = () => {
        const targetH = project.metrics.capHeight;
        const aspect = img.width / Math.max(1, img.height);
        const w = targetH * aspect;
        updateGlyph(
          glyph.id,
          (g) => ({
            ...g,
            background: {
              dataUrl,
              x: Math.round((g.advanceWidth - w) / 2),
              y: 0,
              width: Math.round(w),
              height: targetH,
              opacity: 0.35,
              visible: true,
            },
          }),
          "Set reference image",
          { history: false },
        );
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  return (
    <aside className="flex h-full w-full flex-col overflow-y-auto border-l border-line bg-panel">
      {/* Header identity */}
      {scratch ? (
        <div className="border-b border-line p-3">
          <p className="text-sm font-semibold text-fg">Your drawing</p>
          <p className="mt-0.5 text-2xs text-subtle">
            {glyph.contours.length ? `${glyph.contours.length} shape${glyph.contours.length > 1 ? "s" : ""} · ${nodeCount} points` : "Draw with Brush or Pen, or open an SVG"}
          </p>
        </div>
      ) : (
      <div className="border-b border-line p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-semibold text-fg">{glyph.name}</span>
              <Badge tone={st === "complete" ? "success" : st === "incomplete" ? "warning" : "neutral"}>{st}</Badge>
            </div>
            <p className="mt-0.5 truncate text-2xs text-subtle">
              {glyph.unicode != null ? `U+${glyph.unicode.toString(16).toUpperCase().padStart(4, "0")} · ` : ""}
              {charDescription(glyph.unicode)}
            </p>
          </div>
          {glyph.edited && (
            <Badge tone="accent">
              <Check className="size-2.5" /> Edited
            </Badge>
          )}
        </div>
      </div>
      )}

      {!advanced && (
        <div className="flex flex-col gap-5 p-3">
          {/* Spacing */}
          {!scratch && (
          <section className="flex flex-col gap-2">
            <SectionTitle>Space around the letter</SectionTitle>
            <div className="grid grid-cols-2 gap-1.5">
              <NumberField
                label="Left"
                title="Space before the letter"
                value={hasBox ? Math.round(lsb) : 0}
                disabled={!hasBox}
                onChange={(v) =>
                  updateGlyph(glyph.id, (g) => setLeftSideBearing(g, v, true), "Left space", { coalesceKey: `lsb:${glyph.id}` })
                }
              />
              <NumberField
                label="Right"
                title="Space after the letter"
                value={hasBox ? Math.round(rsb) : glyph.advanceWidth}
                disabled={!hasBox}
                onChange={(v) =>
                  updateGlyph(glyph.id, (g) => setRightSideBearing(g, v), "Right space", { coalesceKey: `rsb:${glyph.id}` })
                }
              />
            </div>
            <Button
              size="sm"
              variant="secondary"
              icon={<AlignCenterHorizontal className="size-3.5" />}
              disabled={!hasBox}
              onClick={() => updateGlyph(glyph.id, centerGlyph, "Center glyph")}
            >
              Even out spacing
            </Button>
          </section>
          )}

          {/* One-click adjustments */}
          <section className="flex flex-col gap-2">
            <SectionTitle>Adjust</SectionTitle>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { label: "Smaller", icon: Minimize2, run: () => applyContours((cs) => transformContoursAround(cs, "scale", 0.95), "Make smaller") },
                  { label: "Bigger", icon: Maximize2, run: () => applyContours((cs) => transformContoursAround(cs, "scale", 1.05), "Make bigger") },
                  { label: "Tilt left", icon: RotateCcw, run: () => applyContours((cs) => transformContoursAround(cs, "rotate", 5), "Tilt left") },
                  { label: "Tilt right", icon: RotateCw, run: () => applyContours((cs) => transformContoursAround(cs, "rotate", -5), "Tilt right") },
                  { label: "Flip ↔", icon: FlipHorizontal2, run: () => applyContours((cs) => transformContoursAround(cs, "flipH"), "Flip horizontal") },
                  { label: "Flip ↕", icon: FlipVertical2, run: () => applyContours((cs) => transformContoursAround(cs, "flipV"), "Flip vertical") },
                ] as const
              ).map((a) => (
                <Button key={a.label} size="sm" variant="secondary" disabled={!hasBox} icon={<a.icon className="size-3.5" />} onClick={a.run}>
                  {a.label}
                </Button>
              ))}
            </div>
          </section>

          {/* Fix */}
          <section className="flex flex-col gap-2">
            <SectionTitle>Fix</SectionTitle>
            <Button
              size="sm"
              variant="primary"
              icon={<Sparkles className="size-3.5" />}
              disabled={!glyph.contours.length}
              onClick={() => {
                applyContours((cs) => correctDirections(cs.length > 1 ? removeOverlaps(cs) : cs, true), "Clean up outline");
                toast.success("Outline cleaned up");
              }}
            >
              Clean up outline
            </Button>
            <p className="text-2xs leading-relaxed text-subtle">Merges overlapping strokes and fixes holes (like the inside of o, a, e).</p>
          </section>

          <section className="flex flex-col gap-1.5 border-t border-line pt-3">
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                size="sm"
                variant="danger"
                icon={<Eraser className="size-3.5" />}
                disabled={!glyph.contours.length}
                onClick={() => {
                  updateGlyph(glyph.id, (g) => touch(g, { contours: [] }), "Clear glyph");
                  setEditor({ selection: [] });
                }}
              >
                {scratch ? "Clear" : "Clear letter"}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditor({ advanced: true })}>
                More options…
              </Button>
            </div>
            <p className="text-2xs text-subtle">Tip: drag points with Edit, draw with Brush. Ctrl+Z undoes anything.</p>
          </section>
        </div>
      )}

      {advanced && (
      <div className="flex flex-col gap-4 p-3">
        {/* Metrics & positioning */}
        <section className="flex flex-col gap-2">
          <SectionTitle>Metrics</SectionTitle>
          <div className="grid grid-cols-2 gap-1.5">
            <NumberField
              label="AW"
              title="Advance width"
              value={glyph.advanceWidth}
              min={0}
              max={project.metrics.unitsPerEm * 4}
              onChange={(v) =>
                updateGlyph(glyph.id, (g) => touch(g, { advanceWidth: Math.max(0, Math.round(v)) }), "Advance width", {
                  coalesceKey: `aw:${glyph.id}`,
                })
              }
            />
            <NumberField
              label="LSB"
              title="Left side bearing"
              value={hasBox ? Math.round(lsb) : 0}
              disabled={!hasBox}
              onChange={(v) =>
                updateGlyph(glyph.id, (g) => setLeftSideBearing(g, v, true), "Left side bearing", {
                  coalesceKey: `lsb:${glyph.id}`,
                })
              }
            />
            <NumberField
              label="RSB"
              title="Right side bearing"
              value={hasBox ? Math.round(rsb) : glyph.advanceWidth}
              disabled={!hasBox}
              onChange={(v) =>
                updateGlyph(glyph.id, (g) => setRightSideBearing(g, v), "Right side bearing", {
                  coalesceKey: `rsb:${glyph.id}`,
                })
              }
            />
            <div className="flex h-7 items-center justify-between rounded-sm border border-line bg-raised px-2 text-2xs text-subtle">
              <span>W×H</span>
              <span className="font-mono text-muted">
                {width}×{height}
              </span>
            </div>
          </div>
          {hasBox && (
            <div className="grid grid-cols-2 gap-1.5">
              <NumberField
                label="X"
                title="Bounding box left X"
                value={Math.round(bbox!.xMin)}
                onChange={(v) =>
                  applyContours((cs) => translateContours(cs, v - bbox!.xMin, 0), "Move X")
                }
              />
              <NumberField
                label="Y"
                title="Bounding box bottom Y"
                value={Math.round(bbox!.yMin)}
                onChange={(v) =>
                  applyContours((cs) => translateContours(cs, 0, v - bbox!.yMin), "Move Y")
                }
              />
            </div>
          )}
        </section>

        {/* Transform */}
        <section className="flex flex-col gap-2">
          <SectionTitle>Transform</SectionTitle>
          <div className="grid grid-cols-2 gap-1.5">
            <div className="flex gap-1">
              <NumberField
                label="%"
                title="Scale percentage"
                value={scalePct}
                min={10}
                max={400}
                onChange={setScalePct}
              />
              <Button
                size="xs"
                variant="secondary"
                disabled={!hasBox || scalePct === 100}
                onClick={() => {
                  const f = scalePct / 100;
                  applyContours((cs) => transformContoursAround(cs, "scale", f), "Scale glyph");
                  setScalePct(100);
                }}
              >
                Apply
              </Button>
            </div>
            <div className="flex gap-1">
              <NumberField
                label="°"
                title="Rotate degrees"
                value={rotDeg}
                min={-180}
                max={180}
                onChange={setRotDeg}
              />
              <IconButton
                label="Apply rotation"
                size="sm"
                disabled={!hasBox || rotDeg === 0}
                onClick={() => {
                  applyContours((cs) => transformContoursAround(cs, "rotate", rotDeg), "Rotate glyph");
                  setRotDeg(0);
                }}
              >
                <RotateCw />
              </IconButton>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <Button
              size="xs"
              variant="secondary"
              icon={<FlipHorizontal2 className="size-3.5" />}
              disabled={!hasBox}
              onClick={() => applyContours((cs) => transformContoursAround(cs, "flipH"), "Flip horizontal")}
            >
              Flip H
            </Button>
            <Button
              size="xs"
              variant="secondary"
              icon={<FlipVertical2 className="size-3.5" />}
              disabled={!hasBox}
              onClick={() => applyContours((cs) => transformContoursAround(cs, "flipV"), "Flip vertical")}
            >
              Flip V
            </Button>
            <Button
              size="xs"
              variant="secondary"
              icon={<AlignCenterHorizontal className="size-3.5" />}
              disabled={!hasBox}
              onClick={() => updateGlyph(glyph.id, centerGlyph, "Center glyph")}
            >
              Center
            </Button>
          </div>
        </section>

        {/* Outlines & Winding */}
        <section className="flex flex-col gap-2">
          <SectionTitle>Outline ({glyph.contours.length} contours · {nodeCount} pts)</SectionTitle>
          {glyph.contours.length > 0 && (
            <div className="flex max-h-28 flex-col gap-1 overflow-y-auto rounded-sm border border-line bg-raised p-1.5">
              {glyph.contours.map((c, idx) => {
                const cw = isClockwise(c);
                const sel = selectedContourIds.has(c.id);
                return (
                  <div
                    key={c.id}
                    className={`flex items-center justify-between rounded-xs px-1.5 py-1 text-2xs ${sel ? "bg-accent-soft text-accent-strong" : "text-muted"}`}
                  >
                    <span className="font-mono">
                      #{idx + 1} · {c.nodes.length}pts · {cw ? "CW (outer)" : "CCW (hole)"}
                    </span>
                    <button
                      type="button"
                      title="Reverse contour winding (flip outer/counter)"
                      onClick={() =>
                        applyContours(
                          (cs) => cs.map((item) => (item.id === c.id ? reverseContour(item) : item)),
                          "Reverse contour direction",
                        )
                      }
                      className="rounded-xs p-0.5 text-subtle hover:bg-hover hover:text-fg"
                    >
                      <ArrowLeftRight className="size-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <Button
              size="xs"
              variant="secondary"
              icon={<Combine className="size-3.5" />}
              disabled={glyph.contours.length < 2}
              onClick={() => applyContours((cs) => removeOverlaps(cs), "Remove overlaps")}
            >
              Unite overlaps
            </Button>
            <Button
              size="xs"
              variant="secondary"
              disabled={!glyph.contours.length}
              onClick={() => applyContours((cs) => correctDirections(cs, true), "Fix contour directions")}
            >
              Auto winding
            </Button>
          </div>

          {def?.decomp && (
            <Button size="xs" variant="secondary" icon={<Wand2 className="size-3.5 text-accent" />} onClick={handleCompose}>
              Compose from base + mark
            </Button>
          )}
        </section>

        {/* Reference Tracing Image */}
        <section className="flex flex-col gap-2">
          <SectionTitle
            action={
              glyph.background && (
                <button
                  type="button"
                  onClick={() =>
                    updateGlyph(glyph.id, (g) => ({ ...g, background: null }), "Remove reference image", {
                      history: false,
                    })
                  }
                  className="text-2xs text-subtle hover:text-danger"
                >
                  Remove
                </button>
              )
            }
          >
            Reference image
          </SectionTitle>
          <input
            ref={bgInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => void handleBgUpload(e.target.files?.[0])}
          />
          {!glyph.background ? (
            <Button size="xs" variant="outline" icon={<ImagePlus className="size-3.5" />} onClick={() => bgInputRef.current?.click()}>
              Load tracing image
            </Button>
          ) : (
            <div className="flex flex-col gap-2 rounded-sm border border-line bg-raised p-2">
              <Switch
                checked={glyph.background.visible}
                onChange={(v) =>
                  updateGlyph(
                    glyph.id,
                    (g) => (g.background ? { ...g, background: { ...g.background, visible: v } } : g),
                    "Toggle reference",
                    { history: false },
                  )
                }
                label="Show reference"
              />
              <Slider
                label="Opacity"
                min={0.05}
                max={0.9}
                step={0.05}
                value={glyph.background.opacity}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) =>
                  updateGlyph(
                    glyph.id,
                    (g) => (g.background ? { ...g, background: { ...g.background, opacity: v } } : g),
                    "Reference opacity",
                    { history: false },
                  )
                }
              />
            </div>
          )}
        </section>

        {/* Quick Actions */}
        <section className="flex flex-col gap-1.5 border-t border-line pt-3">
          <SectionTitle>Actions</SectionTitle>
          <div className="grid grid-cols-2 gap-1.5">
            <Button
              size="xs"
              variant="secondary"
              icon={<ClipboardCopy className="size-3.5" />}
              disabled={!glyph.contours.length}
              onClick={() => {
                setEditor({ clipboard: glyph.contours.map((c) => cloneContour(c, true)) });
                toast.success("Copied glyph outline");
              }}
            >
              Copy outline
            </Button>
            <Button
              size="xs"
              variant="secondary"
              icon={<ClipboardPaste className="size-3.5" />}
              disabled={!clipboard.length}
              onClick={() => {
                applyContours((cs) => [...cs, ...clipboard.map((c) => cloneContour(c, true))], "Paste outline");
                toast.success("Pasted outline");
              }}
            >
              Paste
            </Button>
            <Button
              size="xs"
              variant="secondary"
              icon={<Copy className="size-3.5" />}
              disabled={!glyph.contours.length}
              onClick={() => {
                setDupTarget(project.glyphOrder.find((id) => id !== glyph.id) ?? "");
                setDupOpen(true);
              }}
            >
              Duplicate to…
            </Button>
            <Button
              size="xs"
              variant="danger"
              icon={<Eraser className="size-3.5" />}
              disabled={!glyph.contours.length}
              onClick={() => {
                updateGlyph(glyph.id, (g) => touch(g, { contours: [] }), "Clear glyph");
                setEditor({ selection: [] });
              }}
            >
              Clear glyph
            </Button>
          </div>
          <Button
            size="xs"
            variant="ghost"
            icon={<Trash2 className="size-3.5" />}
            onClick={() =>
              updateGlyph(
                glyph.id,
                (g) => ({
                  ...g,
                  contours: [],
                  advanceWidth: project.metrics.defaultAdvanceWidth,
                  edited: false,
                  updatedAt: Date.now(),
                }),
                "Reset glyph",
              )
            }
          >
            Reset outline &amp; width
          </Button>
        </section>
      </div>
      )}

      <Dialog
        open={dupOpen}
        onClose={() => setDupOpen(false)}
        title={`Duplicate “${glyph.name}” to…`}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDupOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!dupTarget}
              onClick={() => {
                if (!dupTarget) return;
                mutate(
                  (p) => {
                    const target = p.glyphs[dupTarget];
                    if (!target) return p;
                    return {
                      ...p,
                      glyphs: {
                        ...p.glyphs,
                        [dupTarget]: touch(target, {
                          contours: glyph.contours.map((c) => cloneContour(c, true)),
                          advanceWidth: glyph.advanceWidth,
                        }),
                      },
                    };
                  },
                  "Duplicate glyph outline",
                );
                setDupOpen(false);
                setEditor({ activeGlyphId: dupTarget, selection: [] });
                toast.success(`Copied outline to ${dupTarget}`);
              }}
            >
              Duplicate
            </Button>
          </>
        }
      >
        <div className="px-5 py-4">
          <Select value={dupTarget} onChange={(e) => setDupTarget(e.target.value)} aria-label="Target glyph">
            {project.glyphOrder
              .filter((id) => id !== glyph.id)
              .map((id) => (
                <option key={id} value={id}>
                  {id} {project.glyphs[id]?.unicode != null ? `(${String.fromCodePoint(project.glyphs[id].unicode!)})` : ""}
                </option>
              ))}
          </Select>
        </div>
      </Dialog>
    </aside>
  );
}
