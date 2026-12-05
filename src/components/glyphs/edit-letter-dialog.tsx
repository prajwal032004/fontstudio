"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import {
  ArrowDownToLine,
  Bold,
  Brush,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  Italic,
  Move,
  PenTool,
  Redo2,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
  Undo2,
} from "lucide-react";
import type { Contour, FontMetrics, Point } from "@/types/font";
import {
  aroundM,
  contoursBBox,
  isEmptyBBox,
  multiply,
  reverseContour,
  rotateM,
  roundContour,
  scaleM,
  transformContour,
  translateM,
  type Matrix,
} from "@/lib/font-engine/geometry";
import { contoursToPathD } from "@/lib/svg-engine/path-data";
import { retraceContours, type BrushStroke } from "@/lib/image-processing/retrace";
import { cn, modKey } from "@/lib/utils";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input, Slider } from "@/components/ui/fields";
import { toast } from "@/components/ui/toast";

export interface EditableLetterData {
  char: string;
  contours: Contour[];
  advanceWidth: number;
}

interface Params {
  dx: number; // left correction (moves the letter horizontally)
  dy: number; // baseline offset
  rightCorr: number;
  scale: number; // %
  rotation: number; // degrees, counter-clockwise
  slant: number; // italic angle, degrees (positive leans right)
  weight: number; // units added to (or removed from) the stroke edge
  flipH: boolean;
  flipV: boolean;
}

interface EditState {
  base: Contour[];
  baseAdvance: number;
  p: Params;
}

const DEFAULT_PARAMS: Params = { dx: 0, dy: 0, rightCorr: 0, scale: 100, rotation: 0, slant: 0, weight: 0, flipH: false, flipV: false };
const BOLD_STEP = 22;
const ITALIC_STEP = 12;

type Tool = "move" | "pen" | "erase";
type Drag =
  | { kind: "move"; start: Point; p0: Params }
  | { kind: "scale"; center: Point; d0: number; p0: Params }
  | { kind: "rotate"; center: Point; a0: number; p0: Params }
  | { kind: "brush"; stroke: BrushStroke };

/** Applies flip/rotation, italic slant, scale and position to the (weight-adjusted) outline. */
function placeContours(contours: Contour[], baseAdvance: number, p: Params) {
  const box = contoursBBox(contours);
  const has = !isEmptyBBox(box);
  const cx = has ? (box.xMin + box.xMax) / 2 : baseAdvance / 2;
  const cy = has ? (box.yMin + box.yMax) / 2 : 0;
  let m: Matrix = [1, 0, 0, 1, 0, 0];
  if (p.flipH || p.flipV) m = multiply(aroundM(scaleM(p.flipH ? -1 : 1, p.flipV ? -1 : 1), cx, cy), m);
  if (p.rotation) m = multiply(aroundM(rotateM((p.rotation * Math.PI) / 180), cx, cy), m);
  if (p.slant) m = multiply([1, 0, Math.tan((p.slant * Math.PI) / 180), 1, 0, 0], m);
  if (p.scale !== 100) m = multiply(aroundM(scaleM(p.scale / 100), cx, 0), m);
  if (p.dx || p.dy) m = multiply(translateM(p.dx, p.dy), m);
  const mirrored = p.flipH !== p.flipV; // a single flip reverses winding; restore it
  return contours.map((c) => {
    const t = roundContour(transformContour(c, m), 0.5);
    return mirrored ? reverseContour(t) : t;
  });
}

export function EditLetterDialog({
  open,
  letter,
  metrics,
  onClose,
  onSave,
  onDelete,
  onEditDrawing,
}: {
  open: boolean;
  letter: EditableLetterData | null;
  metrics: FontMetrics;
  onClose: () => void;
  onSave: (updated: EditableLetterData, aliases: string) => void;
  onDelete?: () => void;
  onEditDrawing?: (updated: EditableLetterData) => void;
}) {
  const [prevKey, setPrevKey] = useState("");
  const [charVal, setCharVal] = useState("");
  const [aliases, setAliases] = useState("");
  const [state, setState] = useState<EditState>({ base: [], baseAdvance: 0, p: DEFAULT_PARAMS });
  const [past, setPast] = useState<EditState[]>([]);
  const [future, setFuture] = useState<EditState[]>([]);
  const [tool, setTool] = useState<Tool>("move");
  const [brushSize, setBrushSize] = useState(40);
  const [smoothAmt, setSmoothAmt] = useState(2);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  const [busy, setBusy] = useState(false);
  const mergeRef = useRef<{ key: string; t: number }>({ key: "", t: 0 });
  const svgRef = useRef<SVGSVGElement>(null);
  const [svgSize, setSvgSize] = useState({ w: 0, h: 0 });

  const key = letter ? `${letter.char}:${letter.advanceWidth}:${letter.contours.length}` : "";
  if (open && letter && key !== prevKey) {
    setPrevKey(key);
    setCharVal(letter.char);
    setAliases("");
    setState({ base: letter.contours, baseAdvance: letter.advanceWidth, p: DEFAULT_PARAMS });
    setPast([]);
    setFuture([]);
    setTool("move");
    setDrag(null);
  }
  if (!open && prevKey !== "") setPrevKey("");

  /** Records a change. Rapid changes with the same mergeKey (slider drags) become one undo step. */
  const commit = useCallback((next: EditState | ((s: EditState) => EditState), mergeKey?: string) => {
    setState((cur) => {
      const value = typeof next === "function" ? next(cur) : next;
      const now = Date.now();
      const merge = mergeKey && mergeRef.current.key === mergeKey && now - mergeRef.current.t < 900;
      mergeRef.current = { key: mergeKey ?? "", t: now };
      if (!merge) setPast((p) => [...p.slice(-59), cur]);
      setFuture([]);
      return value;
    });
  }, []);
  const setP = useCallback((patch: Partial<Params>, mergeKey?: string) => commit((s) => ({ ...s, p: { ...s.p, ...patch } }), mergeKey), [commit]);

  const undo = useCallback(() => {
    setPast((p) => {
      if (!p.length) return p;
      const prev = p[p.length - 1];
      setState((cur) => {
        setFuture((f) => [cur, ...f]);
        return prev;
      });
      mergeRef.current = { key: "", t: 0 };
      return p.slice(0, -1);
    });
  }, []);
  const redo = useCallback(() => {
    setFuture((f) => {
      if (!f.length) return f;
      const nxt = f[0];
      setState((cur) => {
        setPast((p) => [...p, cur]);
        return nxt;
      });
      mergeRef.current = { key: "", t: 0 };
      return f.slice(1);
    });
  }, []);

  // weight (bold/thin) is a raster operation; defer it so the slider stays responsive
  const deferredWeight = useDeferredValue(state.p.weight);
  const weighted = useMemo(() => {
    if (!deferredWeight || !state.base.length) return state.base;
    try {
      const b = contoursBBox(state.base);
      const k = Math.max(1.5, Math.max(b.xMax - b.xMin, b.yMax - b.yMin) / 420);
      return retraceContours(state.base, [], { unitsPerPx: k, weight: deferredWeight });
    } catch {
      return state.base;
    }
  }, [state.base, deferredWeight]);

  const result = useMemo(() => {
    const placed = placeContours(weighted, state.baseAdvance, state.p);
    const origBox = contoursBBox(state.base);
    const box = contoursBBox(placed);
    const has = !isEmptyBBox(box);
    const origRsb = !isEmptyBBox(origBox) ? state.baseAdvance - origBox.xMax : metrics.defaultSideBearing;
    const advanceWidth = has
      ? Math.max(40, Math.round(box.xMax + Math.max(0, origRsb + state.p.rightCorr)))
      : Math.max(40, Math.round(state.baseAdvance + state.p.dx + state.p.rightCorr));
    return {
      contours: placed,
      advanceWidth,
      box,
      has,
      width: has ? Math.round(box.xMax - box.xMin) : 0,
      height: has ? Math.round(box.yMax - box.yMin) : 0,
    };
  }, [weighted, state, metrics.defaultSideBearing]);

  // fixed viewport per letter so dragging never makes the view jump
  const view = useMemo(() => {
    const adv = letter?.advanceWidth ?? metrics.defaultAdvanceWidth;
    const asc = Math.max(metrics.ascender, metrics.capHeight) + Math.round(metrics.unitsPerEm * 0.18);
    const desc = metrics.descender - Math.round(metrics.unitsPerEm * 0.18);
    const vbW = Math.max(adv * 1.5, metrics.unitsPerEm * 1.35);
    return { asc, desc, vbW, vbH: Math.max(200, asc - desc), ox: Math.round((vbW - adv) / 2) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, metrics]);

  /** Bakes the current placement into new base outlines, optionally applying brush strokes or smoothing. */
  const bake = useCallback(
    (strokes: BrushStroke[], smooth = 0) => {
      setBusy(true);
      try {
        const b = contoursBBox(result.contours);
        const k = isEmptyBBox(b) ? 2 : Math.max(1.25, Math.max(b.xMax - b.xMin, b.yMax - b.yMin) / 520);
        const traced = retraceContours(result.contours, strokes, { unitsPerPx: k, smooth });
        commit({ base: traced, baseAdvance: result.advanceWidth, p: DEFAULT_PARAMS });
      } catch (e) {
        toast.error("Could not update the letter", (e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [result, commit],
  );

  // track rendered canvas size so handles and brush cursor keep a constant on-screen size
  useEffect(() => {
    const el = svgRef.current;
    if (!open || !el) return;
    const ro = new ResizeObserver(([entry]) => setSvgSize({ w: entry.contentRect.width, h: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, letter]);

  // keyboard shortcuts while the dialog is open
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select")) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (!mod && e.key === "v") setTool("move");
      else if (!mod && (e.key === "b" || e.key === "p")) setTool("pen");
      else if (!mod && e.key === "e") setTool("erase");
      else if (!mod && e.key === "[") setBrushSize((s) => Math.max(6, s - 6));
      else if (!mod && e.key === "]") setBrushSize((s) => Math.min(200, s + 6));
      else if (!mod && e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = e.shiftKey ? 50 : 5;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowDown" ? -step : e.key === "ArrowUp" ? step : 0;
        commit((s) => ({ ...s, p: { ...s.p, dx: s.p.dx + dx, dy: s.p.dy + dy } }), "nudge");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, undo, redo, commit]);

  if (!letter) return null;

  const { asc, vbW, vbH, ox } = view;
  const toY = (fontY: number) => asc - fontY;
  const toView = (c: Contour[]) => contoursToPathD(c.map((x) => transformContour(x, [1, 0, 0, -1, ox, asc])));
  const pathD = toView(result.contours);

  // pointer → font units
  const fontPoint = (e: ReactPointerEvent): Point | null => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: pt.x - ox, y: asc - pt.y };
  };
  const unitsPerScreenPx = () => (svgSize.w && svgSize.h ? Math.max(vbW / svgSize.w, vbH / svgSize.h) : 2);

  const box = result.box;
  const center: Point = result.has ? { x: (box.xMin + box.xMax) / 2, y: (box.yMin + box.yMax) / 2 } : { x: 0, y: 0 };
  const hs = unitsPerScreenPx() * 9; // handle size in units

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    const p = fontPoint(e);
    if (!p || e.button !== 0) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    if (tool === "pen" || tool === "erase") {
      setDrag({ kind: "brush", stroke: { mode: tool, size: brushSize, points: [p] } });
      return;
    }
    const handle = (e.target as Element).getAttribute("data-handle");
    if (handle === "rotate") {
      setDrag({ kind: "rotate", center, a0: Math.atan2(p.y - center.y, p.x - center.x), p0: state.p });
    } else if (handle === "scale") {
      setDrag({ kind: "scale", center, d0: Math.max(1, Math.hypot(p.x - center.x, p.y - center.y)), p0: state.p });
    } else {
      setDrag({ kind: "move", start: p, p0: state.p });
    }
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const p = fontPoint(e);
    if (!p) return;
    setHover(p);
    if (!drag) return;
    if (drag.kind === "brush") {
      setDrag({ ...drag, stroke: { ...drag.stroke, points: [...drag.stroke.points, p] } });
    } else if (drag.kind === "move") {
      const dx = Math.round(drag.p0.dx + p.x - drag.start.x);
      const dy = Math.round(drag.p0.dy + p.y - drag.start.y);
      setP({ dx, dy }, "drag-move");
    } else if (drag.kind === "scale") {
      const d = Math.hypot(p.x - drag.center.x, p.y - drag.center.y);
      const scale = Math.round(Math.min(300, Math.max(20, (drag.p0.scale * d) / drag.d0)));
      setP({ scale }, "drag-scale");
    } else if (drag.kind === "rotate") {
      const a = Math.atan2(p.y - drag.center.y, p.x - drag.center.x);
      let rot = drag.p0.rotation + ((a - drag.a0) * 180) / Math.PI;
      rot = ((((rot + 180) % 360) + 360) % 360) - 180;
      if (e.shiftKey) rot = Math.round(rot / 15) * 15;
      setP({ rotation: Math.round(rot * 2) / 2 }, "drag-rotate");
    }
  };

  const onPointerUp = () => {
    if (drag?.kind === "brush" && drag.stroke.points.length) bake([drag.stroke]);
    mergeRef.current = { key: "", t: 0 };
    setDrag(null);
  };

  const commitData = (): EditableLetterData => ({
    char: charVal.trim() || letter.char,
    contours: result.contours,
    advanceWidth: result.advanceWidth,
  });

  const p = state.p;
  const isBold = p.weight > 0;
  const isItalic = p.slant !== 0;
  const strokeD = drag?.kind === "brush" ? drag.stroke.points.map((q, i) => `${i ? "L" : "M"}${q.x + ox} ${asc - q.y}`).join(" ") : "";
  const brushing = tool !== "move";

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Edit letter: ${charVal || letter.char}`}
      size="xl"
      footer={
        <div className="flex w-full items-center gap-3">
          {onDelete && (
            <Button
              variant="danger"
              size="sm"
              icon={<Trash2 className="size-3.5" />}
              onClick={() => {
                onDelete();
                onClose();
              }}
            >
              Delete
            </Button>
          )}
          <div className="hidden h-9 w-28 items-center justify-center rounded-sm border border-line bg-canvas px-2 sm:flex">
            <svg viewBox={`0 0 ${vbW} ${vbH}`} className="h-7 w-full">
              <line x1={0} y1={toY(0)} x2={vbW} y2={toY(0)} stroke="var(--danger)" strokeOpacity={0.7} strokeWidth={10} />
              <path d={pathD} fill="var(--glyph-fill)" />
            </svg>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => {
                onSave(commitData(), aliases);
                onClose();
              }}
            >
              Save letter
            </Button>
          </div>
        </div>
      }
    >
      <div className="grid gap-5 p-5 lg:grid-cols-[1.25fr_1fr]">
        {/* ---------------- canvas ---------------- */}
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-md border border-line bg-raised p-1">
            <ToolButton active={tool === "move"} label="Move, resize & rotate" shortcut="V" onClick={() => setTool("move")}>
              <Move />
            </ToolButton>
            <ToolButton active={tool === "pen"} label="Pen — add ink" shortcut="B" onClick={() => setTool("pen")}>
              <Brush />
            </ToolButton>
            <ToolButton active={tool === "erase"} label="Eraser — remove ink" shortcut="E" onClick={() => setTool("erase")}>
              <Eraser />
            </ToolButton>
            <span className="mx-1 h-5 w-px bg-line" />
            <IconButton label="Undo" shortcut={`${modKey()}Z`} size="sm" disabled={!past.length} onClick={undo}>
              <Undo2 />
            </IconButton>
            <IconButton label="Redo" shortcut={`${modKey()}⇧Z`} size="sm" disabled={!future.length} onClick={redo}>
              <Redo2 />
            </IconButton>
            <span className="mx-1 h-5 w-px bg-line" />
            <IconButton label="Rotate left 90°" size="sm" onClick={() => setP({ rotation: normDeg(p.rotation + 90) })}>
              <RotateCcw />
            </IconButton>
            <IconButton label="Rotate right 90°" size="sm" onClick={() => setP({ rotation: normDeg(p.rotation - 90) })}>
              <RotateCw />
            </IconButton>
            <IconButton label="Flip horizontal" size="sm" active={p.flipH} onClick={() => setP({ flipH: !p.flipH })}>
              <FlipHorizontal2 />
            </IconButton>
            <IconButton label="Flip vertical" size="sm" active={p.flipV} onClick={() => setP({ flipV: !p.flipV })}>
              <FlipVertical2 />
            </IconButton>
            <span className="mx-1 h-5 w-px bg-line" />
            <IconButton label="Bold" size="sm" active={isBold} onClick={() => setP({ weight: isBold ? 0 : BOLD_STEP })}>
              <Bold />
            </IconButton>
            <IconButton label="Italic" size="sm" active={isItalic} onClick={() => setP({ slant: isItalic ? 0 : ITALIC_STEP })}>
              <Italic />
            </IconButton>
            {brushing && (
              <div className="ml-auto flex w-40 items-center gap-2 pl-2">
                <Slider aria-label="Brush size" min={6} max={200} step={2} value={brushSize} onChange={setBrushSize} className="flex-1" />
                <span className="w-9 text-right font-mono text-2xs text-subtle">{brushSize}u</span>
              </div>
            )}
          </div>

          <div className="relative overflow-hidden rounded-md border border-line bg-canvas">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${vbW} ${vbH}`}
              className={cn("h-[340px] w-full touch-none select-none sm:h-[420px]", brushing ? "cursor-none" : drag?.kind === "move" ? "cursor-grabbing" : "cursor-grab")}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onPointerLeave={() => setHover(null)}
              aria-label="Letter canvas. Drag to move; use the corner handles to resize and the top handle to rotate."
            >
              {[
                { label: "Ascender", y: metrics.ascender, color: "var(--faint)", w: 2 },
                { label: "Cap height", y: metrics.capHeight, color: "var(--success)", w: 2 },
                { label: "x-height", y: metrics.xHeight, color: "var(--warning)", w: 2 },
                { label: "Baseline", y: 0, color: "var(--danger)", w: 4 },
                { label: "Descender", y: metrics.descender, color: "var(--faint)", w: 2 },
              ].map((g) => {
                const sy = toY(g.y);
                return (
                  <g key={g.label} pointerEvents="none">
                    <line x1={0} y1={sy} x2={vbW} y2={sy} stroke={g.color} strokeWidth={g.w} strokeOpacity={g.label === "Baseline" ? 0.95 : 0.65} />
                    <text x={vbW - 14} y={sy - 10} textAnchor="end" fill={g.color} fontSize={24} fontFamily="var(--font-inter), sans-serif">
                      {g.label}
                    </text>
                  </g>
                );
              })}
              {/* advance width */}
              <line x1={ox} y1={0} x2={ox} y2={vbH} stroke="var(--guide-advance)" strokeWidth={2} strokeDasharray="8 10" pointerEvents="none" />
              <line x1={ox + result.advanceWidth} y1={0} x2={ox + result.advanceWidth} y2={vbH} stroke="var(--guide-advance)" strokeWidth={2} strokeDasharray="8 10" pointerEvents="none" />

              <path d={pathD} fill="var(--glyph-fill)" fillRule="nonzero" opacity={busy ? 0.5 : 1} />

              {/* live brush stroke */}
              {strokeD && (
                <path
                  d={strokeD}
                  fill="none"
                  stroke={drag?.kind === "brush" && drag.stroke.mode === "erase" ? "var(--canvas-bg)" : "var(--glyph-fill)"}
                  strokeOpacity={drag?.kind === "brush" && drag.stroke.mode === "erase" ? 0.92 : 0.85}
                  strokeWidth={brushSize}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  pointerEvents="none"
                />
              )}

              {/* transform box + handles */}
              {tool === "move" && result.has && (
                <g>
                  <rect
                    x={box.xMin + ox}
                    y={toY(box.yMax)}
                    width={box.xMax - box.xMin}
                    height={box.yMax - box.yMin}
                    fill="transparent"
                    stroke="var(--accent)"
                    strokeWidth={hs * 0.18}
                    strokeDasharray={`${hs * 0.6} ${hs * 0.5}`}
                  />
                  <line x1={center.x + ox} y1={toY(box.yMax)} x2={center.x + ox} y2={toY(box.yMax) - hs * 3} stroke="var(--accent)" strokeWidth={hs * 0.18} pointerEvents="none" />
                  <circle data-handle="rotate" cx={center.x + ox} cy={toY(box.yMax) - hs * 3} r={hs * 0.75} fill="var(--panel)" stroke="var(--accent)" strokeWidth={hs * 0.22} className="cursor-alias" />
                  {[
                    [box.xMin, box.yMin],
                    [box.xMax, box.yMin],
                    [box.xMin, box.yMax],
                    [box.xMax, box.yMax],
                  ].map(([x, y], i) => (
                    <rect
                      key={i}
                      data-handle="scale"
                      x={x + ox - hs * 0.6}
                      y={toY(y) - hs * 0.6}
                      width={hs * 1.2}
                      height={hs * 1.2}
                      rx={hs * 0.2}
                      fill="var(--panel)"
                      stroke="var(--accent)"
                      strokeWidth={hs * 0.22}
                      className={i === 0 || i === 3 ? "cursor-nesw-resize" : "cursor-nwse-resize"}
                    />
                  ))}
                </g>
              )}

              {/* brush cursor */}
              {brushing && hover && (
                <circle
                  cx={hover.x + ox}
                  cy={asc - hover.y}
                  r={brushSize / 2}
                  fill={tool === "pen" ? "color-mix(in oklab, var(--glyph-fill) 12%, transparent)" : "transparent"}
                  stroke={tool === "pen" ? "var(--accent)" : "var(--danger)"}
                  strokeWidth={unitsPerScreenPx() * 1.5}
                  strokeDasharray={tool === "erase" ? `${unitsPerScreenPx() * 4} ${unitsPerScreenPx() * 3}` : undefined}
                  pointerEvents="none"
                />
              )}
            </svg>
            <div className="pointer-events-none absolute bottom-2 left-2 rounded-sm border border-line bg-panel/90 px-2 py-1 text-2xs text-muted shadow-card">
              {tool === "move"
                ? "Drag to move · corners resize · top handle rotates (Shift snaps)"
                : tool === "pen"
                  ? "Paint to add ink — [ and ] change brush size"
                  : "Paint to erase stray marks — [ and ] change brush size"}
            </div>
          </div>
          <div className="flex items-center justify-between px-1 font-mono text-2xs text-subtle">
            <span>Width {result.width}u</span>
            <span>Height {result.height}u</span>
            <span>Advance {result.advanceWidth}u</span>
          </div>
        </div>

        {/* ---------------- controls ---------------- */}
        <div className="flex max-h-[560px] min-w-0 flex-col gap-3.5 overflow-y-auto pr-1">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-2xs font-medium text-muted">Character</label>
              <Input value={charVal} onChange={(e) => setCharVal(e.target.value)} className="font-mono text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-2xs font-medium text-muted">Linked aliases</label>
              <Input value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="ÀÁÂÃÄÅ…" className="font-mono text-sm" />
            </div>
          </div>

          <Group title="Position">
            <Row label="Baseline offset" value={p.dy} min={-400} max={400} step={5} unit="u" onChange={(v) => setP({ dy: v }, "dy")} onReset={() => setP({ dy: 0 })} />
            <Row label="Left correction" value={p.dx} min={-250} max={300} step={5} unit="u" onChange={(v) => setP({ dx: v }, "dx")} onReset={() => setP({ dx: 0 })} />
            <Row label="Right correction" value={p.rightCorr} min={-250} max={300} step={5} unit="u" onChange={(v) => setP({ rightCorr: v }, "rc")} onReset={() => setP({ rightCorr: 0 })} />
            <Button
              size="xs"
              variant="secondary"
              icon={<ArrowDownToLine className="size-3.5" />}
              disabled={!result.has}
              onClick={() => setP({ dy: Math.round(p.dy - result.box.yMin) })}
              className="self-start"
            >
              Sit on baseline
            </Button>
          </Group>

          <Group title="Transform">
            <Row label="Scale" value={p.scale} min={20} max={300} step={1} unit="%" signed={false} onChange={(v) => setP({ scale: v }, "scale")} onReset={() => setP({ scale: 100 })} />
            <Row label="Rotation" value={p.rotation} min={-180} max={180} step={0.5} unit="°" onChange={(v) => setP({ rotation: v }, "rot")} onReset={() => setP({ rotation: 0 })} />
          </Group>

          <Group
            title="Style"
            extra={
              <div className="flex gap-1">
                <StyleChip active={isBold} onClick={() => setP({ weight: isBold ? 0 : BOLD_STEP })}>
                  <b>B</b> Bold
                </StyleChip>
                <StyleChip active={isItalic} onClick={() => setP({ slant: isItalic ? 0 : ITALIC_STEP })}>
                  <i className="font-serif">I</i> Italic
                </StyleChip>
              </div>
            }
          >
            <Row
              label="Weight"
              value={p.weight}
              min={-30}
              max={70}
              step={1}
              unit="u"
              format={(v) => (v === 0 ? "Regular" : v > 0 ? `Bolder +${v}u` : `Thinner ${v}u`)}
              onChange={(v) => setP({ weight: v }, "weight")}
              onReset={() => setP({ weight: 0 })}
            />
            <Row
              label="Italic slant"
              value={p.slant}
              min={-20}
              max={25}
              step={0.5}
              unit="°"
              format={(v) => (v === 0 ? "Upright" : `${v}°`)}
              onChange={(v) => setP({ slant: v }, "slant")}
              onReset={() => setP({ slant: 0 })}
            />
          </Group>

          <Group title="Clean up">
            <div className="flex items-center gap-2">
              <Slider label="Smoothing strength" min={1} max={6} step={1} value={smoothAmt} format={(v) => `${v}`} onChange={setSmoothAmt} className="flex-1" />
            </div>
            <Button size="sm" variant="secondary" icon={<Sparkles className="size-3.5" />} loading={busy} disabled={!result.has} onClick={() => bake([], smoothAmt)}>
              Smooth wobbly edges
            </Button>
            <p className="text-2xs leading-relaxed text-subtle">
              Use the pen and eraser on the canvas to fix gaps or remove specks. Every change can be undone.
            </p>
          </Group>

          {onEditDrawing && (
            <Button variant="outline" size="md" icon={<PenTool className="size-3.5" />} onClick={() => onEditDrawing(commitData())} className="w-full">
              Open in full vector editor
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function normDeg(d: number) {
  return ((((d + 180) % 360) + 360) % 360) - 180;
}

function ToolButton({ active, label, shortcut, onClick, children }: { active: boolean; label: string; shortcut: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      data-tip={`${label}  ${shortcut}`}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 items-center justify-center gap-1.5 rounded-sm px-2 text-xs transition-colors [&_svg]:size-4",
        active ? "bg-primary text-on-primary shadow-card" : "text-muted hover:bg-hover hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}

function StyleChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-full border px-2.5 text-2xs transition-colors",
        active ? "border-accent-line bg-accent-soft text-accent" : "border-line text-muted hover:bg-hover hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}

function Group({ title, extra, children }: { title: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-md border border-line bg-raised p-3">
      <div className="flex items-center justify-between">
        <h4 className="text-2xs font-semibold uppercase tracking-wider text-subtle">{title}</h4>
        {extra}
      </div>
      {children}
    </section>
  );
}

function Row({
  label,
  value,
  min,
  max,
  step,
  unit,
  signed = true,
  format,
  onChange,
  onReset,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  signed?: boolean;
  format?: (v: number) => string;
  onChange: (v: number) => void;
  onReset: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1">
        <Slider
          label={label}
          min={min}
          max={max}
          step={step}
          value={Math.min(max, Math.max(min, value))}
          format={format ?? ((v) => `${signed && v > 0 ? "+" : ""}${v}${unit}`)}
          onChange={onChange}
        />
      </div>
      <IconButton label={`Reset ${label.toLowerCase()}`} size="sm" onClick={onReset}>
        <RotateCcw />
      </IconButton>
    </div>
  );
}
