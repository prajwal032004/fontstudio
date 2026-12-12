"use client";

import { useEffect } from "react";
import Link from "next/link";
import {
  Brush,
  Circle,
  Compass,
  Download,
  Eye,
  Grid,
  Hand,
  Magnet,
  Maximize2,
  Minus,
  MousePointer2,
  PanelLeft,
  PanelRight,
  PenTool,
  Plus,
  RectangleHorizontal,
  Scaling,
  Slash,
  SlidersHorizontal,
  Spline,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { Contour } from "@/types/font";
import { useEditor, type Tool } from "@/stores/editor-store";
import { useProject } from "@/stores/project-store";
import { useSettings } from "@/stores/settings-store";
import {
  cloneContour,
  deleteNode,
  makeNodeCorner,
  makeNodeSmooth,
  moveNode,
  nodeKey,
  parseNodeKey,
  roundContour,
} from "@/lib/font-engine/geometry";
import { touch, translateContours } from "@/lib/font-engine/glyph-ops";
import { projectHref } from "@/components/layout/nav";
import { ProjectRoute } from "@/components/layout/project-shell";
import { Button, IconButton } from "@/components/ui/button";
import { Segmented, Slider, Switch } from "@/components/ui/fields";
import { BrowserOnly } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";
import { clamp, isTypingTarget, modKey } from "@/lib/utils";
import { GlyphLibrarySidebar } from "./glyph-library-sidebar";
import { GlyphPropertiesSidebar } from "./glyph-properties-sidebar";
import { PreviewDrawer } from "./preview-drawer";
import { VectorCanvas } from "./vector-canvas";

const TOOLS: { id: Tool; label: string; short: string; key: string; icon: typeof MousePointer2; simple?: boolean }[] = [
  { id: "select", label: "Select & edit points", short: "Edit", key: "V", icon: MousePointer2, simple: true },
  { id: "transform", label: "Transform", short: "Transform", key: "T", icon: Scaling },
  { id: "pen", label: "Pen (Bézier)", short: "Pen", key: "P", icon: PenTool, simple: true },
  { id: "brush", label: "Freehand brush", short: "Brush", key: "B", icon: Brush, simple: true },
  { id: "line", label: "Line", short: "Line", key: "L", icon: Slash },
  { id: "rect", label: "Rectangle", short: "Rectangle", key: "R", icon: RectangleHorizontal },
  { id: "ellipse", label: "Ellipse", short: "Ellipse", key: "E", icon: Circle },
  { id: "hand", label: "Hand (pan)", short: "Move view", key: "H", icon: Hand, simple: true },
];

const isSimpleTool = (t: Tool) => TOOLS.some((x) => x.id === t && x.simple);

/** The vector editor body. `standalone` hides the letter library and font preview (single-letter page). */
export function EditorContent({ standalone = false }: { standalone?: boolean }) {
  const project = useProject((s) => s.project);
  const updateGlyph = useProject((s) => s.updateGlyph);
  const settings = useSettings();

  const activeGlyphId = useEditor((s) => s.activeGlyphId);
  const tool = useEditor((s) => s.tool);
  const selection = useEditor((s) => s.selection);
  const view = useEditor((s) => s.view);
  const clipboard = useEditor((s) => s.clipboard);
  const showGrid = useEditor((s) => s.showGrid);
  const snapToGrid = useEditor((s) => s.snapToGrid);
  const snapToMetrics = useEditor((s) => s.snapToMetrics);
  const showFill = useEditor((s) => s.showFill);
  const showMetrics = useEditor((s) => s.showMetrics);
  const showDirection = useEditor((s) => s.showDirection);
  const leftOpen = useEditor((s) => s.leftOpen);
  const rightOpen = useEditor((s) => s.rightOpen);
  const previewOpen = useEditor((s) => s.previewOpen);
  const brushSize = useEditor((s) => s.brushSize);
  const brushPressure = useEditor((s) => s.brushPressure);
  const advanced = useEditor((s) => s.advanced);
  const visibleTools = advanced ? TOOLS : TOOLS.filter((t) => t.simple);
  const setEditor = useEditor((s) => s.set);
  const setActiveGlyph = useEditor((s) => s.setActiveGlyph);
  const setTool = useEditor((s) => s.setTool);
  const setSelection = useEditor((s) => s.setSelection);
  const requestFit = useEditor((s) => s.requestFit);

  // Pick a sensible initial glyph ('A' or 'a' or first non-.notdef)
  useEffect(() => {
    if (!project) return;
    if (activeGlyphId && project.glyphs[activeGlyphId]) return;
    const preferred =
      project.glyphOrder.find((id) => id === "A") ??
      project.glyphOrder.find((id) => id === "a") ??
      project.glyphOrder.find((id) => id !== ".notdef") ??
      project.glyphOrder[0] ??
      null;
    if (preferred) setActiveGlyph(preferred);
  }, [project, activeGlyphId, setActiveGlyph]);

  const activeGlyph = project && activeGlyphId ? project.glyphs[activeGlyphId] ?? null : null;

  const deleteSelection = () => {
    if (!activeGlyph || !selection.length) return;
    const byContour = new Map<string, number[]>();
    for (const k of selection) {
      const [cid, idx] = parseNodeKey(k);
      const arr = byContour.get(cid) ?? [];
      arr.push(idx);
      byContour.set(cid, arr);
    }
    updateGlyph(
      activeGlyph.id,
      (g) => {
        const next: Contour[] = [];
        for (const c of g.contours) {
          const idxs = byContour.get(c.id);
          if (!idxs) {
            next.push(c);
            continue;
          }
          if (idxs.length >= c.nodes.length - 1) continue; // delete whole contour
          let cur: Contour | null = c;
          const desc = [...idxs].sort((a, b) => b - a);
          for (const idx of desc) {
            if (cur) cur = deleteNode(cur, idx);
          }
          if (cur) next.push(cur);
        }
        return touch(g, { contours: next });
      },
      "Delete selection",
    );
    setSelection([]);
  };

  const selectedContours = (): Contour[] => {
    if (!activeGlyph || !selection.length) return [];
    const ids = new Set(selection.map((k) => parseNodeKey(k)[0]));
    return activeGlyph.contours.filter((c) => ids.has(c.id)).map((c) => cloneContour(c, true));
  };

  // Editor keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();

      if (mod && k === "0") {
        e.preventDefault();
        requestFit();
        return;
      }
      if (mod && k === "a" && activeGlyph) {
        e.preventDefault();
        const all = activeGlyph.contours.flatMap((c) => c.nodes.map((_, i) => nodeKey(c.id, i)));
        setSelection(all);
        return;
      }
      if (mod && k === "c" && activeGlyph) {
        const picked = selectedContours();
        if (picked.length) {
          e.preventDefault();
          setEditor({ clipboard: picked });
          toast.success(`Copied ${picked.length} contour(s)`);
        }
        return;
      }
      if (mod && k === "x" && activeGlyph) {
        const picked = selectedContours();
        if (picked.length) {
          e.preventDefault();
          setEditor({ clipboard: picked });
          deleteSelection();
        }
        return;
      }
      if (mod && k === "v" && activeGlyph && clipboard.length) {
        e.preventDefault();
        const pasted = clipboard.map((c) => cloneContour(c, true));
        updateGlyph(activeGlyph.id, (g) => touch(g, { contours: [...g.contours, ...pasted] }), "Paste contours");
        setSelection(pasted.flatMap((c) => c.nodes.map((_, i) => nodeKey(c.id, i))));
        return;
      }
      if (mod && k === "d" && activeGlyph) {
        const picked = selectedContours();
        if (picked.length) {
          e.preventDefault();
          const duped = translateContours(picked, 20, 20).map((c) => roundContour(c, 0.5));
          updateGlyph(activeGlyph.id, (g) => touch(g, { contours: [...g.contours, ...duped] }), "Duplicate contours");
          setSelection(duped.flatMap((c) => c.nodes.map((_, i) => nodeKey(c.id, i))));
        }
        return;
      }

      if (mod) return;

      const toolByKey: Record<string, Tool> = {
        v: "select",
        t: "transform",
        p: "pen",
        b: "brush",
        l: "line",
        r: "rect",
        e: "ellipse",
        h: "hand",
      };
      if (toolByKey[k] && (advanced || isSimpleTool(toolByKey[k]))) {
        setTool(toolByKey[k]);
        return;
      }

      if (k === "g") {
        setEditor({ showGrid: !showGrid });
        return;
      }
      if (k === "f") {
        setEditor({ showFill: !showFill });
        return;
      }
      if (e.key === "+" || e.key === "=") {
        setEditor({ view: { ...view, zoom: clamp(view.zoom * 1.2, 0.05, 8) } });
        return;
      }
      if (e.key === "-") {
        setEditor({ view: { ...view, zoom: clamp(view.zoom / 1.2, 0.05, 8) } });
        return;
      }
      if ((e.key === "[" || e.key === "]") && project && activeGlyphId && !standalone) {
        const idx = project.glyphOrder.indexOf(activeGlyphId);
        if (idx >= 0) {
          const nextIdx = e.key === "]" ? (idx + 1) % project.glyphOrder.length : (idx - 1 + project.glyphOrder.length) % project.glyphOrder.length;
          setActiveGlyph(project.glyphOrder[nextIdx]);
        }
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (selection.length) {
          e.preventDefault();
          deleteSelection();
        }
        return;
      }
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key) && activeGlyph && selection.length) {
        e.preventDefault();
        const step = e.shiftKey ? settings.bigNudge : settings.nudge;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? step : e.key === "ArrowDown" ? -step : 0;
        const selSet = new Set(selection);
        updateGlyph(
          activeGlyph.id,
          (g) =>
            touch(g, {
              contours: g.contours.map((c) => ({
                ...c,
                nodes: c.nodes.map((n, i) => (selSet.has(nodeKey(c.id, i)) ? moveNode(n, dx, dy) : n)),
              })),
            }),
          "Nudge selection",
          { coalesceKey: `nudge:${activeGlyph.id}` },
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGlyph, activeGlyphId, project, selection, clipboard, showGrid, showFill, view, settings.nudge, settings.bigNudge, advanced, standalone]);

  const setMode = (adv: boolean) => {
    setEditor(adv ? { advanced: true } : { advanced: false, ...(isSimpleTool(tool) ? {} : { tool: "select" as Tool }) });
  };

  const convertSelectedNodes = (mode: "smooth" | "corner") => {
    if (!activeGlyph || !selection.length) return;
    const byContour = new Map<string, number[]>();
    for (const k of selection) {
      const [cid, idx] = parseNodeKey(k);
      const arr = byContour.get(cid) ?? [];
      arr.push(idx);
      byContour.set(cid, arr);
    }
    updateGlyph(
      activeGlyph.id,
      (g) =>
        touch(g, {
          contours: g.contours.map((c) => {
            const idxs = byContour.get(c.id);
            if (!idxs) return c;
            let cur = c;
            for (const i of idxs) {
              cur = mode === "smooth" ? makeNodeSmooth(cur, i) : makeNodeCorner(cur, i, false);
            }
            return cur;
          }),
        }),
      mode === "smooth" ? "Convert to smooth" : "Convert to corner",
    );
  };

  return (
    <div className="relative flex h-full w-full overflow-hidden">
      {/* Left Sidebar — Desktop */}
      {leftOpen && !standalone && (
        <div className="hidden h-full w-64 shrink-0 md:block">
          <GlyphLibrarySidebar />
        </div>
      )}

      {/* Left Sidebar — Mobile/Tablet Drawer */}
      {leftOpen && !standalone && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div className="absolute inset-0 bg-black/25 dark:bg-black/60" onClick={() => setEditor({ leftOpen: false })} />
          <div className="relative z-10 h-full w-72 max-w-[85vw]">
            <GlyphLibrarySidebar onSelectGlyph={() => setEditor({ leftOpen: false })} />
          </div>
        </div>
      )}

      {/* Center Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Contextual Canvas Toolbar */}
        <div className="flex h-10 shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-panel px-2">
          {!standalone && (
            <>
              <IconButton label="Toggle glyph library" size="sm" active={leftOpen} onClick={() => setEditor({ leftOpen: !leftOpen })}>
                <PanelLeft />
              </IconButton>
              <div className="mx-1 h-4 w-px bg-line" />
            </>
          )}

          {/* Drawing Tools */}
          {!advanced ? (
            <div className="hidden items-center gap-1 sm:flex">
              {visibleTools.map((t) => {
                const Icon = t.icon;
                const on = tool === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    title={`${t.label} (${t.key})`}
                    aria-pressed={on}
                    onClick={() => setTool(t.id)}
                    className={
                      "inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors [&_svg]:size-3.5 " +
                      (on ? "bg-primary text-on-primary" : "text-muted hover:bg-hover hover:text-fg")
                    }
                  >
                    <Icon />
                    {t.short}
                  </button>
                );
              })}
            </div>
          ) : (
          <div className="hidden items-center gap-0.5 sm:flex">
            {TOOLS.map((t) => {
              const Icon = t.icon;
              return (
                <IconButton
                  key={t.id}
                  label={t.label}
                  shortcut={t.key}
                  size="sm"
                  active={tool === t.id}
                  onClick={() => setTool(t.id)}
                >
                  <Icon />
                </IconButton>
              );
            })}
          </div>
          )}

          <div className="mx-1 hidden h-4 w-px bg-line sm:block" />

          {/* Tool-specific controls */}
          {tool === "brush" && (
            <div className="flex items-center gap-3 px-1">
              <div className="flex items-center gap-2">
                <span className="text-2xs text-subtle">Size</span>
                <div className="w-24">
                  <Slider min={12} max={180} value={brushSize} onChange={(v) => setEditor({ brushSize: v })} aria-label="Brush size" />
                </div>
                <span className="w-8 font-mono text-2xs text-muted">{brushSize}</span>
              </div>
              {advanced && <Switch checked={brushPressure} onChange={(v) => setEditor({ brushPressure: v })} label="Pressure" />}
            </div>
          )}

          {tool === "select" && selection.length > 0 && (
            <div className="flex items-center gap-1">
              <span className="px-1 font-mono text-2xs text-accent-strong">{selection.length} selected</span>
              <Button size="xs" variant="ghost" icon={<Spline className="size-3" />} onClick={() => convertSelectedNodes("smooth")}>
                Smooth
              </Button>
              {advanced && (
                <Button size="xs" variant="ghost" onClick={() => convertSelectedNodes("corner")}>
                  Corner
                </Button>
              )}
              <IconButton label="Delete selected" shortcut="Del" size="sm" onClick={deleteSelection}>
                <Trash2 className="text-danger" />
              </IconButton>
            </div>
          )}

          <div className="ml-auto flex items-center gap-0.5">
            {advanced && (
            <>
            <IconButton label="Grid" shortcut="G" size="sm" active={showGrid} onClick={() => setEditor({ showGrid: !showGrid })}>
              <Grid />
            </IconButton>
            <IconButton
              label="Snap to grid & metrics"
              size="sm"
              active={snapToGrid || snapToMetrics}
              onClick={() => setEditor({ snapToGrid: !snapToGrid, snapToMetrics: !snapToGrid })}
            >
              <Magnet />
            </IconButton>
            <IconButton label="Filled preview" shortcut="F" size="sm" active={showFill} onClick={() => setEditor({ showFill: !showFill })}>
              <Eye />
            </IconButton>
            <IconButton label="Metric guides" size="sm" active={showMetrics} onClick={() => setEditor({ showMetrics: !showMetrics })}>
              <SlidersHorizontal />
            </IconButton>
            <IconButton label="Show contour direction" size="sm" active={showDirection} onClick={() => setEditor({ showDirection: !showDirection })}>
              <Compass />
            </IconButton>

            <div className="mx-1 h-4 w-px bg-line" />
            </>
            )}

            <IconButton label="Zoom out" shortcut="-" size="sm" onClick={() => setEditor({ view: { ...view, zoom: clamp(view.zoom / 1.2, 0.05, 8) } })}>
              <ZoomOut />
            </IconButton>
            <button
              type="button"
              onClick={requestFit}
              title={`Fit glyph (${modKey()}+0)`}
              className="h-6 rounded-xs px-1.5 font-mono text-2xs text-muted hover:bg-hover hover:text-fg"
            >
              {Math.round(view.zoom * 100)}%
            </button>
            <IconButton label="Zoom in" shortcut="+" size="sm" onClick={() => setEditor({ view: { ...view, zoom: clamp(view.zoom * 1.2, 0.05, 8) } })}>
              <ZoomIn />
            </IconButton>
            <IconButton label="Fit glyph to window" shortcut={`${modKey()}0`} size="sm" onClick={requestFit}>
              <Maximize2 />
            </IconButton>

            <div className="mx-1 h-4 w-px bg-line" />

            <Segmented
              size="sm"
              value={advanced ? "advanced" : "simple"}
              onChange={(v) => setMode(v === "advanced")}
              options={[
                { value: "simple", label: "Simple", title: "Only the essentials" },
                { value: "advanced", label: "Advanced", title: "Every pro tool and setting" },
              ]}
            />

            <IconButton label="Toggle properties panel" size="sm" active={rightOpen} onClick={() => setEditor({ rightOpen: !rightOpen })}>
              <PanelRight />
            </IconButton>
          </div>
        </div>

        {/* SVG Drawing Canvas */}
        <div className="relative min-h-0 flex-1">
          <VectorCanvas />
        </div>

        {/* Mobile Bottom Tool Dock */}
        <div className="flex items-center justify-around border-t border-line bg-panel px-2 py-1.5 sm:hidden">
          {visibleTools.slice(0, 6).map((t) => {
            const Icon = t.icon;
            return (
              <IconButton key={t.id} label={t.label} size="md" active={tool === t.id} onClick={() => setTool(t.id)}>
                <Icon />
              </IconButton>
            );
          })}
          {!standalone && (
            <IconButton label="Preview" size="md" active={previewOpen} onClick={() => setEditor({ previewOpen: !previewOpen })}>
              {previewOpen ? <Minus /> : <Plus />}
            </IconButton>
          )}
        </div>

        {/* Bottom Collapsible Typography Preview */}
        {!standalone && <PreviewDrawer />}
      </div>

      {/* Right Sidebar — Desktop */}
      {rightOpen && (
        <div className="hidden h-full w-72 shrink-0 lg:block">
          <GlyphPropertiesSidebar />
        </div>
      )}

      {/* Right Sidebar — Tablet/Mobile Drawer */}
      {rightOpen && (
        <div className="fixed inset-0 z-40 flex justify-end lg:hidden">
          <div className="absolute inset-0 bg-black/25 dark:bg-black/60" onClick={() => setEditor({ rightOpen: false })} />
          <div className="relative z-10 h-full w-76 max-w-[85vw]">
            <GlyphPropertiesSidebar />
          </div>
        </div>
      )}
    </div>
  );
}

function EditorHeaderActions() {
  const projectId = useProject((s) => s.project?.id);
  const previewOpen = useEditor((s) => s.previewOpen);
  const setEditor = useEditor((s) => s.set);
  if (!projectId) return null;
  return (
    <div className="flex items-center gap-1.5">
      <Button size="xs" variant="ghost" onClick={() => setEditor({ previewOpen: !previewOpen })}>
        {previewOpen ? "Hide preview" : "Preview"}
      </Button>
      <Link href={projectHref("export", projectId)}>
        <Button size="xs" variant="primary" icon={<Download className="size-3.5" />}>
          Export
        </Button>
      </Link>
    </div>
  );
}

export default function EditorPage() {
  return (
    <BrowserOnly reason="The vector glyph editor runs interactively in the browser.">
      <ProjectRoute section="editor" actions={<EditorHeaderActions />}>
        <EditorContent />
      </ProjectRoute>
    </BrowserOnly>
  );
}
