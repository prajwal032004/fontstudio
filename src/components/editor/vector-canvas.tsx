"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Contour, Glyph, PathNode, Point } from "@/types/font";
import { useEditor } from "@/stores/editor-store";
import { useProject } from "@/stores/project-store";
import { useSettings } from "@/stores/settings-store";
import { expandStroke, multiPolygonToContours, unionPolygons, type StrokePoint } from "@/lib/font-engine/boolean";
import {
  aroundM,
  cloneContour,
  contoursBBox,
  dist,
  isClockwise,
  isEmptyBBox,
  makeNodeCorner,
  makeNodeSmooth,
  moveNode,
  nearestOnContour,
  nodeKey,
  parseNodeKey,
  rotateM,
  roundContour,
  scaleM,
  transformContour,
  uid,
  type BBox,
} from "@/lib/font-engine/geometry";
import { touch } from "@/lib/font-engine/glyph-ops";
import { contoursToPathD, markSmoothNodes } from "@/lib/svg-engine/path-data";
import { clamp } from "@/lib/utils";

const KAPPA = 0.5522847498;

type DragMode =
  | { kind: "pan"; startX: number; startY: number; viewX: number; viewY: number }
  | { kind: "advance"; startFontX: number; origAdvance: number }
  | { kind: "nodes"; startFont: Point; origContours: Contour[]; keys: Set<string> }
  | { kind: "handle"; contourId: string; nodeIdx: number; which: "in" | "out"; origContours: Contour[] }
  | { kind: "marquee"; startFont: Point; curFont: Point; additive: boolean }
  | { kind: "pen-drag"; contourId: string; nodeIdx: number }
  | { kind: "brush"; pts: StrokePoint[] }
  | { kind: "shape"; tool: "line" | "rect" | "ellipse"; start: Point; cur: Point; constrain: boolean }
  | {
      kind: "transform";
      handle: "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "rot";
      bbox: BBox;
      center: Point;
      startAngle: number;
      origContours: Contour[];
      targetIds: Set<string>;
      constrain: boolean;
    };

export function VectorCanvas() {
  const project = useProject((s) => s.project);
  const updateGlyph = useProject((s) => s.updateGlyph);
  const beginTransaction = useProject((s) => s.beginTransaction);
  const commitTransaction = useProject((s) => s.commitTransaction);
  const cancelTransaction = useProject((s) => s.cancelTransaction);

  const activeGlyphId = useEditor((s) => s.activeGlyphId);
  const tool = useEditor((s) => s.tool);
  const selection = useEditor((s) => s.selection);
  const view = useEditor((s) => s.view);
  const fitRequest = useEditor((s) => s.fitRequest);
  const showGrid = useEditor((s) => s.showGrid);
  const snapToGrid = useEditor((s) => s.snapToGrid);
  const snapToMetrics = useEditor((s) => s.snapToMetrics);
  const snapToNodes = useEditor((s) => s.snapToNodes);
  const showFill = useEditor((s) => s.showFill);
  const showNodes = useEditor((s) => s.showNodes);
  const showMetrics = useEditor((s) => s.showMetrics);
  const showBackground = useEditor((s) => s.showBackground);
  const showDirection = useEditor((s) => s.showDirection);
  const brushSize = useEditor((s) => s.brushSize);
  const brushPressure = useEditor((s) => s.brushPressure);
  const setEditor = useEditor((s) => s.set);
  const setSelection = useEditor((s) => s.setSelection);

  const settings = useSettings();

  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [spaceDown, setSpaceDown] = useState(false);
  const [cursorFont, setCursorFont] = useState<Point | null>(null);
  const [hoverSnap, setHoverSnap] = useState<Point | null>(null);
  const [penDraft, setPenDraft] = useState<Contour | null>(null);
  const [drag, setDrag] = useState<DragMode | null>(null);

  const glyph: Glyph | null = project && activeGlyphId ? project.glyphs[activeGlyphId] ?? null : null;

  // Track canvas size
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r && r.width > 0 && r.height > 0) setSize({ w: r.width, h: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Fit glyph to viewport on glyph change or explicit fit request
  const fitToView = useCallback(() => {
    if (!project || !svgRef.current) return;
    const r = svgRef.current.getBoundingClientRect();
    const w = r.width || size.w;
    const h = r.height || size.h;
    const m = project.metrics;
    const totalH = Math.max(200, m.ascender - m.descender);
    const aw = glyph?.advanceWidth ?? m.defaultAdvanceWidth;
    const zoom = clamp(Math.min((w * 0.65) / Math.max(aw, m.unitsPerEm * 0.5), (h * 0.68) / totalH), 0.08, 2.5);
    const midY = (m.ascender + m.descender) / 2;
    setEditor({
      view: {
        zoom,
        x: w / 2 - (aw * zoom) / 2,
        y: h / 2 + midY * zoom,
      },
    });
  }, [project, glyph?.advanceWidth, size.w, size.h, setEditor]);

  useEffect(() => {
    fitToView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGlyphId, fitRequest]);

  // Spacebar pan & Esc pen finish
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        setSpaceDown(true);
      }
      if (e.key === "Escape") {
        if (penDraft) setPenDraft(null);
        else if (drag) {
          cancelTransaction();
          setDrag(null);
        } else setSelection([]);
      }
      if (e.key === "Enter" && penDraft && glyph) {
        if (penDraft.nodes.length >= 2) {
          const finalC = { ...penDraft };
          markSmoothNodes(finalC);
          updateGlyph(glyph.id, (g) => touch(g, { contours: [...g.contours, finalC], source: "drawn" }), "Draw path");
        }
        setPenDraft(null);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpaceDown(false);
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, [penDraft, drag, glyph, updateGlyph, cancelTransaction, setSelection]);

  const toFont = useCallback(
    (clientX: number, clientY: number): Point => {
      const rect = svgRef.current?.getBoundingClientRect();
      const sx = clientX - (rect?.left ?? 0);
      const sy = clientY - (rect?.top ?? 0);
      return {
        x: (sx - view.x) / view.zoom,
        y: (view.y - sy) / view.zoom,
      };
    },
    [view],
  );

  const toScreen = useCallback(
    (p: Point): Point => ({
      x: p.x * view.zoom + view.x,
      y: view.y - p.y * view.zoom,
    }),
    [view],
  );

  const snapPoint = useCallback(
    (raw: Point, excludeKeys?: Set<string>): Point => {
      if (!project || !glyph) return raw;
      const tol = settings.snapThreshold / view.zoom;
      let bestX = raw.x;
      let bestY = raw.y;
      let dxBest = tol;
      let dyBest = tol;

      if (snapToNodes) {
        for (const c of glyph.contours) {
          c.nodes.forEach((n, idx) => {
            if (excludeKeys?.has(nodeKey(c.id, idx))) return;
            const d = Math.hypot(n.x - raw.x, n.y - raw.y);
            if (d < tol) {
              bestX = n.x;
              bestY = n.y;
              dxBest = 0;
              dyBest = 0;
            }
          });
        }
      }

      if (snapToMetrics) {
        const m = project.metrics;
        const xs = [0, glyph.advanceWidth];
        const ys = [0, m.xHeight, m.capHeight, m.ascender, m.descender];
        for (const mx of xs) {
          const d = Math.abs(raw.x - mx);
          if (d < dxBest) {
            dxBest = d;
            bestX = mx;
          }
        }
        for (const my of ys) {
          const d = Math.abs(raw.y - my);
          if (d < dyBest) {
            dyBest = d;
            bestY = my;
          }
        }
      }

      if (snapToGrid && settings.gridSize > 0) {
        const g = settings.gridSize;
        if (dxBest === tol) bestX = Math.round(raw.x / g) * g;
        if (dyBest === tol) bestY = Math.round(raw.y / g) * g;
      }

      return { x: Math.round(bestX * 10) / 10, y: Math.round(bestY * 10) / 10 };
    },
    [project, glyph, view.zoom, settings.snapThreshold, settings.gridSize, snapToNodes, snapToMetrics, snapToGrid],
  );

  const selSet = useMemo(() => new Set(selection), [selection]);
  const selectedContourIds = useMemo(() => new Set(selection.map((k) => parseNodeKey(k)[0])), [selection]);

  // Transform tool bounding box
  const transformInfo = useMemo(() => {
    if (!glyph || tool !== "transform" || glyph.contours.length === 0) return null;
    const targetIds =
      selectedContourIds.size > 0
        ? selectedContourIds
        : new Set(glyph.contours.map((c) => c.id));
    const targetContours = glyph.contours.filter((c) => targetIds.has(c.id));
    const bbox = contoursBBox(targetContours);
    if (isEmptyBBox(bbox)) return null;
    return { bbox, targetIds };
  }, [glyph, tool, selectedContourIds]);

  const glyphPathD = useMemo(() => (glyph ? contoursToPathD(glyph.contours) : ""), [glyph]);

  const shapePreviewContour = useMemo((): Contour | null => {
    if (drag?.kind !== "shape") return null;
    const { tool: st, start, cur, constrain } = drag;
    let dx = cur.x - start.x;
    let dy = cur.y - start.y;
    if (constrain) {
      if (st === "line") {
        const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
        const l = Math.hypot(dx, dy);
        dx = Math.cos(angle) * l;
        dy = Math.sin(angle) * l;
      } else {
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        dx = Math.sign(dx || 1) * side;
        dy = Math.sign(dy || 1) * side;
      }
    }
    const x0 = Math.min(start.x, start.x + dx);
    const x1 = Math.max(start.x, start.x + dx);
    const y0 = Math.min(start.y, start.y + dy);
    const y1 = Math.max(start.y, start.y + dy);

    if (st === "line") {
      return {
        id: "preview",
        closed: false,
        nodes: [
          { x: Math.round(start.x), y: Math.round(start.y), type: "corner", in: null, out: null },
          { x: Math.round(start.x + dx), y: Math.round(start.y + dy), type: "corner", in: null, out: null },
        ],
      };
    }
    if (st === "rect") {
      return {
        id: "preview",
        closed: true,
        nodes: [
          { x: Math.round(x0), y: Math.round(y0), type: "corner", in: null, out: null },
          { x: Math.round(x0), y: Math.round(y1), type: "corner", in: null, out: null },
          { x: Math.round(x1), y: Math.round(y1), type: "corner", in: null, out: null },
          { x: Math.round(x1), y: Math.round(y0), type: "corner", in: null, out: null },
        ],
      };
    }
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const rx = (x1 - x0) / 2;
    const ry = (y1 - y0) / 2;
    const kx = rx * KAPPA;
    const ky = ry * KAPPA;
    return {
      id: "preview",
      closed: true,
      nodes: [
        { x: cx, y: cy + ry, type: "smooth", in: { x: cx - kx, y: cy + ry }, out: { x: cx + kx, y: cy + ry } },
        { x: cx + rx, y: cy, type: "smooth", in: { x: cx + rx, y: cy + ky }, out: { x: cx + rx, y: cy - ky } },
        { x: cx, y: cy - ry, type: "smooth", in: { x: cx + kx, y: cy - ry }, out: { x: cx - kx, y: cy - ry } },
        { x: cx - rx, y: cy, type: "smooth", in: { x: cx - rx, y: cy - ky }, out: { x: cx - rx, y: cy + ky } },
      ],
    };
  }, [drag]);

  // Grid calculation (above early return to satisfy React Hooks rules)
  const gridStep = Math.max(10, settings.gridSize);
  const showMinorGrid = showGrid && gridStep * view.zoom >= 8;
  const majorStep = gridStep * 5;
  const fLeft = Math.floor((-view.x / view.zoom) / majorStep) * majorStep - majorStep;
  const fRight = Math.ceil(((size.w - view.x) / view.zoom) / majorStep) * majorStep + majorStep;
  const fBottom = Math.floor(((view.y - size.h) / view.zoom) / majorStep) * majorStep - majorStep;
  const fTop = Math.ceil((view.y / view.zoom) / majorStep) * majorStep + majorStep;

  const gridLines = useMemo(() => {
    if (!showGrid) return { minor: [] as string[], major: [] as string[] };
    const minor: string[] = [];
    const major: string[] = [];
    const step = showMinorGrid ? gridStep : majorStep;
    if ((fRight - fLeft) / step > 200 || (fTop - fBottom) / step > 200) return { minor, major };
    for (let x = fLeft; x <= fRight; x += step) {
      if (x % majorStep === 0) major.push(`M${x} ${fBottom}V${fTop}`);
      else minor.push(`M${x} ${fBottom}V${fTop}`);
    }
    for (let y = fBottom; y <= fTop; y += step) {
      if (y % majorStep === 0) major.push(`M${fLeft} ${y}H${fRight}`);
      else minor.push(`M${fLeft} ${y}H${fRight}`);
    }
    return { minor, major };
  }, [showGrid, showMinorGrid, gridStep, majorStep, fLeft, fRight, fBottom, fTop]);

  const startTransform = useCallback(
    (
      e: React.PointerEvent,
      handle: "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "rot",
      bbox: BBox,
      centerFont: Point,
      targetIds: Set<string>,
    ) => {
      if (!glyph) return;
      e.stopPropagation();
      const svgEl = e.currentTarget.closest("svg");
      svgEl?.setPointerCapture(e.pointerId);
      const rect = svgEl?.getBoundingClientRect();
      const raw = {
        x: (e.clientX - (rect?.left ?? 0) - view.x) / view.zoom,
        y: (view.y - (e.clientY - (rect?.top ?? 0))) / view.zoom,
      };
      beginTransaction("Transform outline");
      setDrag({
        kind: "transform",
        handle,
        bbox,
        center: centerFont,
        startAngle: Math.atan2(raw.y - centerFont.y, raw.x - centerFont.x),
        origContours: glyph.contours.map((c) => cloneContour(c)),
        targetIds,
        constrain: e.shiftKey,
      });
    },
    [glyph, view, beginTransaction],
  );

  if (!project || !glyph) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[var(--canvas-bg)] text-xs text-subtle">
        Select a glyph from the library to start drawing
      </div>
    );
  }

  const m = project.metrics;
  const hitTol = 9 / view.zoom;

  const handleCanvasPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button === 1 || spaceDown || tool === "hand") {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ kind: "pan", startX: e.clientX, startY: e.clientY, viewX: view.x, viewY: view.y });
      return;
    }
    if (e.button !== 0) return;

    const raw = toFont(e.clientX, e.clientY);
    const pt = snapPoint(raw);

    if (tool === "brush") {
      e.currentTarget.setPointerCapture(e.pointerId);
      const pWeight = brushPressure && e.pressure > 0 ? 0.35 + e.pressure * 0.9 : 1;
      const r = Math.max(4, (brushSize / 2) * pWeight);
      setDrag({ kind: "brush", pts: [{ x: raw.x, y: raw.y, r }] });
      return;
    }

    if (tool === "line" || tool === "rect" || tool === "ellipse") {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ kind: "shape", tool, start: pt, cur: pt, constrain: e.shiftKey });
      return;
    }

    if (tool === "pen") {
      e.currentTarget.setPointerCapture(e.pointerId);
      if (penDraft && penDraft.nodes.length >= 2 && dist(raw, penDraft.nodes[0]) < hitTol * 1.4) {
        // Close path
        const closedContour: Contour = { ...penDraft, closed: true };
        markSmoothNodes(closedContour);
        updateGlyph(
          glyph.id,
          (g) => touch(g, { contours: [...g.contours, roundContour(closedContour, 0.5)], source: "drawn" }),
          "Draw closed contour",
        );
        setPenDraft(null);
        return;
      }
      const nextNode: PathNode = { x: Math.round(pt.x), y: Math.round(pt.y), type: "corner", in: null, out: null };
      const draft: Contour = penDraft
        ? { ...penDraft, nodes: [...penDraft.nodes, nextNode] }
        : { id: uid(), closed: false, nodes: [nextNode] };
      setPenDraft(draft);
      setDrag({ kind: "pen-drag", contourId: draft.id, nodeIdx: draft.nodes.length - 1 });
      return;
    }

    if (tool === "select") {
      // Check advance width line hit
      if (Math.abs(raw.x - glyph.advanceWidth) < hitTol) {
        e.currentTarget.setPointerCapture(e.pointerId);
        beginTransaction("Adjust advance width");
        setDrag({ kind: "advance", startFontX: raw.x, origAdvance: glyph.advanceWidth });
        return;
      }
      // Check contour edge hit
      for (const c of glyph.contours) {
        const hit = nearestOnContour(c, raw);
        if (hit.seg >= 0 && hit.d < hitTol) {
          const contourKeys = c.nodes.map((_, idx) => nodeKey(c.id, idx));
          const merged = e.shiftKey ? [...new Set([...selection, ...contourKeys])] : contourKeys;
          setSelection(merged);
          e.currentTarget.setPointerCapture(e.pointerId);
          beginTransaction("Move contour");
          setDrag({
            kind: "nodes",
            startFont: raw,
            origContours: glyph.contours.map((item) => cloneContour(item)),
            keys: new Set(merged),
          });
          return;
        }
      }
      // Otherwise start marquee selection
      e.currentTarget.setPointerCapture(e.pointerId);
      if (!e.shiftKey) setSelection([]);
      setDrag({ kind: "marquee", startFont: raw, curFont: raw, additive: e.shiftKey });
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const raw = toFont(e.clientX, e.clientY);
    const snapped = snapPoint(raw);
    setCursorFont(snapped);
    setHoverSnap(dist(raw, snapped) > 0.1 && (snapToGrid || snapToMetrics || snapToNodes) ? snapped : null);

    if (!drag) return;

    if (drag.kind === "pan") {
      setEditor({
        view: {
          ...view,
          x: drag.viewX + (e.clientX - drag.startX),
          y: drag.viewY + (e.clientY - drag.startY),
        },
      });
      return;
    }

    if (drag.kind === "advance") {
      const nextAw = Math.max(0, Math.round(drag.origAdvance + (raw.x - drag.startFontX)));
      updateGlyph(glyph.id, (g) => touch(g, { advanceWidth: nextAw }), "Adjust advance width");
      return;
    }

    if (drag.kind === "nodes") {
      let dx = raw.x - drag.startFont.x;
      let dy = raw.y - drag.startFont.y;
      if (e.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      // Snap first selected node
      const firstKey = [...drag.keys][0];
      if (firstKey) {
        const [cid, idx] = parseNodeKey(firstKey);
        const origC = drag.origContours.find((c) => c.id === cid);
        const origN = origC?.nodes[idx];
        if (origN) {
          const target = snapPoint({ x: origN.x + dx, y: origN.y + dy }, drag.keys);
          dx = target.x - origN.x;
          dy = target.y - origN.y;
        }
      }
      const moved = drag.origContours.map((c) => ({
        ...c,
        nodes: c.nodes.map((n, idx) => (drag.keys.has(nodeKey(c.id, idx)) ? moveNode(n, dx, dy) : n)),
      }));
      updateGlyph(glyph.id, (g) => touch(g, { contours: moved }), "Move points");
      return;
    }

    if (drag.kind === "handle") {
      const next = drag.origContours.map((c) => {
        if (c.id !== drag.contourId) return c;
        const nodes = c.nodes.map((n, idx) => {
          if (idx !== drag.nodeIdx) return n;
          const copy = { ...n, in: n.in ? { ...n.in } : null, out: n.out ? { ...n.out } : null };
          const pos = { x: Math.round(snapped.x * 10) / 10, y: Math.round(snapped.y * 10) / 10 };
          copy[drag.which] = pos;
          const other = drag.which === "in" ? "out" : "in";
          if (e.altKey) {
            copy.type = "corner";
          } else if (copy.type === "smooth" && copy[other]) {
            const vx = copy.x - pos.x;
            const vy = copy.y - pos.y;
            const vLen = Math.hypot(vx, vy);
            if (vLen > 0.5) {
              const oLen = Math.hypot(copy[other]!.x - copy.x, copy[other]!.y - copy.y);
              copy[other] = {
                x: copy.x + (vx / vLen) * oLen,
                y: copy.y + (vy / vLen) * oLen,
              };
            }
          }
          return copy;
        });
        return { ...c, nodes };
      });
      updateGlyph(glyph.id, (g) => touch(g, { contours: next }), "Adjust curve handle");
      return;
    }

    if (drag.kind === "marquee") {
      setDrag({ ...drag, curFont: raw });
      return;
    }

    if (drag.kind === "pen-drag") {
      setPenDraft((prev) => {
        if (!prev) return prev;
        const nodes = [...prev.nodes];
        const n = { ...nodes[drag.nodeIdx] };
        const dx = snapped.x - n.x;
        const dy = snapped.y - n.y;
        if (Math.hypot(dx, dy) > 4 / view.zoom) {
          n.type = "smooth";
          n.out = { x: n.x + dx, y: n.y + dy };
          n.in = { x: n.x - dx, y: n.y - dy };
          nodes[drag.nodeIdx] = n;
        }
        return { ...prev, nodes };
      });
      return;
    }

    if (drag.kind === "brush") {
      const pWeight = brushPressure && e.pressure > 0 ? 0.35 + e.pressure * 0.9 : 1;
      const r = Math.max(4, (brushSize / 2) * pWeight);
      setDrag({ ...drag, pts: [...drag.pts, { x: raw.x, y: raw.y, r }] });
      return;
    }

    if (drag.kind === "shape") {
      setDrag({ ...drag, cur: snapped, constrain: e.shiftKey });
      return;
    }

    if (drag.kind === "transform") {
      const { handle, bbox, center, startAngle, origContours, targetIds } = drag;
      const w = Math.max(1, bbox.xMax - bbox.xMin);
      const h = Math.max(1, bbox.yMax - bbox.yMin);
      let mat;
      if (handle === "rot") {
        let ang = Math.atan2(raw.y - center.y, raw.x - center.x) - startAngle;
        if (e.shiftKey) ang = Math.round(ang / (Math.PI / 12)) * (Math.PI / 12);
        mat = aroundM(rotateM(ang), center.x, center.y);
      } else {
        let anchorX = center.x;
        let anchorY = center.y;
        let sx = 1;
        let sy = 1;
        if (handle.includes("e")) {
          anchorX = bbox.xMin;
          sx = (raw.x - bbox.xMin) / w;
        } else if (handle.includes("w")) {
          anchorX = bbox.xMax;
          sx = (bbox.xMax - raw.x) / w;
        }
        if (handle.includes("n")) {
          anchorY = bbox.yMin;
          sy = (raw.y - bbox.yMin) / h;
        } else if (handle.includes("s")) {
          anchorY = bbox.yMax;
          sy = (bbox.yMax - raw.y) / h;
        }
        if (e.shiftKey) {
          if (handle === "n" || handle === "s") sx = sy;
          else if (handle === "e" || handle === "w") sy = sx;
          else {
            const u = Math.abs(sx) > Math.abs(sy) ? sx : sy;
            sx = Math.sign(sx || 1) * Math.abs(u);
            sy = Math.sign(sy || 1) * Math.abs(u);
          }
        }
        if (Math.abs(sx) < 0.05) sx = 0.05 * Math.sign(sx || 1);
        if (Math.abs(sy) < 0.05) sy = 0.05 * Math.sign(sy || 1);
        mat = aroundM(scaleM(sx, sy), anchorX, anchorY);
      }
      const next = origContours.map((c) => (targetIds.has(c.id) ? transformContour(c, mat) : c));
      updateGlyph(glyph.id, (g) => touch(g, { contours: next }), "Transform outline");
    }
  };

  const handleCanvasPointerUp = () => {
    if (!drag) return;

    if (drag.kind === "advance" || drag.kind === "nodes" || drag.kind === "handle" || drag.kind === "transform") {
      if (drag.kind === "nodes" || drag.kind === "handle" || drag.kind === "transform") {
        updateGlyph(
          glyph.id,
          (g) => touch(g, { contours: g.contours.map((c) => roundContour(c, 0.5)) }),
          "Round coordinates",
        );
      }
      commitTransaction();
    } else if (drag.kind === "marquee") {
      const x0 = Math.min(drag.startFont.x, drag.curFont.x);
      const x1 = Math.max(drag.startFont.x, drag.curFont.x);
      const y0 = Math.min(drag.startFont.y, drag.curFont.y);
      const y1 = Math.max(drag.startFont.y, drag.curFont.y);
      if (x1 - x0 > 2 / view.zoom || y1 - y0 > 2 / view.zoom) {
        const picked: string[] = [];
        for (const c of glyph.contours) {
          c.nodes.forEach((n, idx) => {
            if (n.x >= x0 && n.x <= x1 && n.y >= y0 && n.y <= y1) picked.push(nodeKey(c.id, idx));
          });
        }
        setSelection(drag.additive ? [...new Set([...selection, ...picked])] : picked);
      }
    } else if (drag.kind === "brush") {
      if (drag.pts.length >= 1) {
        const expanded = expandStroke(drag.pts, "round", "round");
        const newContours = multiPolygonToContours(unionPolygons(expanded), { error: 1.5, cornerAngle: 38 });
        if (newContours.length) {
          updateGlyph(
            glyph.id,
            (g) => touch(g, { contours: [...g.contours, ...newContours.map((c) => roundContour(c, 0.5))], source: "drawn" }),
            "Brush stroke",
          );
        }
      }
    } else if (drag.kind === "shape" && shapePreviewContour) {
      const b = contoursBBox([shapePreviewContour]);
      if (!isEmptyBBox(b) && (b.xMax - b.xMin > 2 || b.yMax - b.yMin > 2)) {
        const finalContour: Contour = {
          ...shapePreviewContour,
          id: uid(),
        };
        updateGlyph(
          glyph.id,
          (g) => touch(g, { contours: [...g.contours, roundContour(finalContour, 0.5)], source: "drawn" }),
          `Draw ${drag.tool}`,
        );
      }
    }
    setDrag(null);
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey || !e.shiftKey) {
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const nextZoom = clamp(view.zoom * factor, 0.05, 8);
      const scale = nextZoom / view.zoom;
      setEditor({
        view: {
          zoom: nextZoom,
          x: sx - (sx - view.x) * scale,
          y: sy - (sy - view.y) * scale,
        },
      });
    } else {
      setEditor({
        view: {
          ...view,
          x: view.x - e.deltaX,
          y: view.y - e.deltaY,
        },
      });
    }
  };

  const handleNodePointerDown = (e: React.PointerEvent, contourId: string, nodeIdx: number) => {
    if (tool !== "select" || spaceDown) return;
    e.stopPropagation();
    const key = nodeKey(contourId, nodeIdx);
    let nextSel = selection;
    if (e.shiftKey) {
      nextSel = selSet.has(key) ? selection.filter((k) => k !== key) : [...selection, key];
    } else if (!selSet.has(key)) {
      nextSel = [key];
    }
    setSelection(nextSel);
    svgRef.current?.setPointerCapture(e.pointerId);
    beginTransaction("Move anchor points");
    setDrag({
      kind: "nodes",
      startFont: toFont(e.clientX, e.clientY),
      origContours: glyph.contours.map((c) => cloneContour(c)),
      keys: new Set(nextSel),
    });
  };

  const handleNodeDoubleClick = (e: React.MouseEvent, contourId: string, nodeIdx: number) => {
    if (tool !== "select") return;
    e.stopPropagation();
    updateGlyph(
      glyph.id,
      (g) =>
        touch(g, {
          contours: g.contours.map((c) => {
            if (c.id !== contourId) return c;
            return c.nodes[nodeIdx].type === "smooth" ? makeNodeCorner(c, nodeIdx, false) : makeNodeSmooth(c, nodeIdx);
          }),
        }),
      "Toggle node type",
    );
  };

  const handleSegmentDoubleClick = (e: React.MouseEvent) => {
    if (tool !== "select") return;
    const raw = toFont(e.clientX, e.clientY);
    for (const c of glyph.contours) {
      const hit = nearestOnContour(c, raw);
      if (hit.seg >= 0 && hit.d < hitTol) {
        e.stopPropagation();
        const updated = roundContour(awaitInsertNode(c, hit.seg, hit.t), 0.5);
        updateGlyph(
          glyph.id,
          (g) => touch(g, { contours: g.contours.map((item) => (item.id === c.id ? updated : item)) }),
          "Insert anchor point",
        );
        setSelection([nodeKey(c.id, hit.seg + 1)]);
        return;
      }
    }
  };

  const handleHandlePointerDown = (e: React.PointerEvent, contourId: string, nodeIdx: number, which: "in" | "out") => {
    if (tool !== "select" || spaceDown) return;
    e.stopPropagation();
    svgRef.current?.setPointerCapture(e.pointerId);
    beginTransaction("Adjust Bézier handle");
    setDrag({
      kind: "handle",
      contourId,
      nodeIdx,
      which,
      origContours: glyph.contours.map((c) => cloneContour(c)),
    });
  };

  // Metric guide Y positions in screen space
  const baselineY = toScreen({ x: 0, y: 0 }).y;
  const xHeightY = toScreen({ x: 0, y: m.xHeight }).y;
  const capHeightY = toScreen({ x: 0, y: m.capHeight }).y;
  const ascY = toScreen({ x: 0, y: m.ascender }).y;
  const descY = toScreen({ x: 0, y: m.descender }).y;
  const lsbX = toScreen({ x: 0, y: 0 }).x;
  const rsbX = toScreen({ x: glyph.advanceWidth, y: 0 }).x;

  const cursorClass =
    spaceDown || tool === "hand" || drag?.kind === "pan"
      ? "cursor-grab active:cursor-grabbing"
      : tool === "select"
        ? "cursor-default"
        : "cursor-crosshair";

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--canvas-bg)] select-none">
      <svg
        ref={svgRef}
        className={`h-full w-full touch-none ${cursorClass}`}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        onDoubleClick={handleSegmentDoubleClick}
        onWheel={handleWheel}
      >
        {/* Font-unit y-up world transform */}
        <g transform={`translate(${view.x}, ${view.y}) scale(${view.zoom}, ${-view.zoom})`}>
          {/* Em box background */}
          <rect
            x={0}
            y={m.descender}
            width={glyph.advanceWidth}
            height={m.ascender - m.descender}
            fill="var(--canvas-em)"
          />

          {/* Grid */}
          {showGrid && (
            <g>
              {gridLines.minor.length > 0 && (
                <path
                  d={gridLines.minor.join("")}
                  stroke="var(--canvas-grid)"
                  strokeWidth={1 / view.zoom}
                  fill="none"
                />
              )}
              {gridLines.major.length > 0 && (
                <path
                  d={gridLines.major.join("")}
                  stroke="var(--canvas-grid-major)"
                  strokeWidth={1 / view.zoom}
                  fill="none"
                />
              )}
            </g>
          )}

          {/* Reference tracing image */}
          {showBackground && glyph.background?.visible && (
            <image
              href={glyph.background.dataUrl}
              x={glyph.background.x}
              y={-(glyph.background.y + glyph.background.height)}
              width={glyph.background.width}
              height={glyph.background.height}
              opacity={glyph.background.opacity}
              transform="scale(1, -1)"
              preserveAspectRatio="none"
            />
          )}

          {/* Glyph outline fill & stroke */}
          {glyphPathD && (
            <path
              d={glyphPathD}
              fill={showFill ? "var(--glyph-fill)" : "none"}
              fillOpacity={showFill ? 0.16 : 0}
              fillRule="nonzero"
              stroke="var(--glyph-stroke)"
              strokeWidth={1.5 / view.zoom}
              strokeLinejoin="round"
            />
          )}

          {/* Shape preview */}
          {shapePreviewContour && (
            <path
              d={contoursToPathD([shapePreviewContour])}
              fill="color-mix(in oklab, var(--accent) 14%, transparent)"
              stroke="var(--accent)"
              strokeWidth={1.5 / view.zoom}
              strokeDasharray={`${4 / view.zoom} ${3 / view.zoom}`}
            />
          )}

          {/* Pen draft preview */}
          {penDraft && (
            <path
              d={contoursToPathD([penDraft])}
              fill="none"
              stroke="var(--accent-strong)"
              strokeWidth={1.6 / view.zoom}
            />
          )}

          {/* Brush live stroke preview */}
          {drag?.kind === "brush" && drag.pts.length > 0 && (
            <g opacity={0.45}>
              {drag.pts.map((p, idx) => (
                <circle key={idx} cx={p.x} cy={p.y} r={p.r} fill="var(--accent)" />
              ))}
            </g>
          )}
        </g>

        {/* Metric guide lines in crisp screen space */}
        {showMetrics && (
          <g className="pointer-events-none">
            <line x1={0} y1={ascY} x2={size.w} y2={ascY} stroke="var(--guide-metric)" strokeWidth={1} strokeDasharray="4 4" />
            <line x1={0} y1={capHeightY} x2={size.w} y2={capHeightY} stroke="var(--guide-cap)" strokeWidth={1} />
            <line x1={0} y1={xHeightY} x2={size.w} y2={xHeightY} stroke="var(--guide-xheight)" strokeWidth={1} />
            <line x1={0} y1={baselineY} x2={size.w} y2={baselineY} stroke="var(--guide-baseline)" strokeWidth={1.25} />
            <line x1={0} y1={descY} x2={size.w} y2={descY} stroke="var(--guide-metric)" strokeWidth={1} strokeDasharray="4 4" />
            <line x1={lsbX} y1={0} x2={lsbX} y2={size.h} stroke="var(--guide-metric)" strokeWidth={1} />
            <line x1={rsbX} y1={0} x2={rsbX} y2={size.h} stroke="var(--guide-advance)" strokeWidth={1.2} />

            {/* Metric labels */}
            <text x={8} y={ascY - 4} fill="var(--subtle)" fontSize={10} fontFamily="var(--font-jetbrains), monospace">ASC {m.ascender}</text>
            <text x={8} y={capHeightY - 4} fill="var(--success)" fontSize={10} fontFamily="var(--font-jetbrains), monospace">CAP {m.capHeight}</text>
            <text x={8} y={xHeightY - 4} fill="var(--warning)" fontSize={10} fontFamily="var(--font-jetbrains), monospace">x-H {m.xHeight}</text>
            <text x={8} y={baselineY - 4} fill="var(--accent)" fontSize={10} fontFamily="var(--font-jetbrains), monospace">BASE 0</text>
            <text x={8} y={descY - 4} fill="var(--subtle)" fontSize={10} fontFamily="var(--font-jetbrains), monospace">DESC {m.descender}</text>
            <text x={rsbX + 5} y={16} fill="var(--danger)" fontSize={10} fontFamily="var(--font-jetbrains), monospace">AW {glyph.advanceWidth}</text>
          </g>
        )}

        {/* Nodes, handles & contour direction indicators */}
        {(showNodes || tool === "select" || tool === "pen") && (
          <g>
            {[...glyph.contours, ...(penDraft ? [penDraft] : [])].map((c) => {
              const cw = isClockwise(c);
              return (
                <g key={c.id}>
                  {/* Contour winding arrow at node 0 -> 1 */}
                  {showDirection && c.nodes.length >= 2 && (() => {
                    const p0 = toScreen(c.nodes[0]);
                    const p1 = toScreen(c.nodes[1]);
                    const ang = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;
                    return (
                      <g transform={`translate(${p0.x}, ${p0.y}) rotate(${ang})`}>
                        <path d="M8 -4 L16 0 L8 4 Z" fill={cw ? "var(--success)" : "var(--warning)"} />
                      </g>
                    );
                  })()}

                  {c.nodes.map((n, idx) => {
                    const p = toScreen(n);
                    const key = nodeKey(c.id, idx);
                    const isSel = selSet.has(key);
                    const showHandles = isSel || c.id === penDraft?.id || tool === "select";
                    const pIn = n.in ? toScreen(n.in) : null;
                    const pOut = n.out ? toScreen(n.out) : null;
                    const isFirst = idx === 0;
                    return (
                      <g key={key}>
                        {showHandles && pIn && (
                          <>
                            <line x1={p.x} y1={p.y} x2={pIn.x} y2={pIn.y} stroke="var(--handle)" strokeWidth={1} opacity={0.75} />
                            <circle
                              cx={pIn.x}
                              cy={pIn.y}
                              r={4}
                              fill="var(--canvas-em)"
                              stroke="var(--handle)"
                              strokeWidth={1.5}
                              className="cursor-pointer"
                              onPointerDown={(e) => handleHandlePointerDown(e, c.id, idx, "in")}
                            />
                          </>
                        )}
                        {showHandles && pOut && (
                          <>
                            <line x1={p.x} y1={p.y} x2={pOut.x} y2={pOut.y} stroke="var(--handle)" strokeWidth={1} opacity={0.75} />
                            <circle
                              cx={pOut.x}
                              cy={pOut.y}
                              r={4}
                              fill="var(--canvas-em)"
                              stroke="var(--handle)"
                              strokeWidth={1.5}
                              className="cursor-pointer"
                              onPointerDown={(e) => handleHandlePointerDown(e, c.id, idx, "out")}
                            />
                          </>
                        )}

                        {n.type === "smooth" ? (
                          <circle
                            cx={p.x}
                            cy={p.y}
                            r={isSel ? 5 : 4}
                            fill={isSel ? "var(--node-selected)" : "var(--node-smooth)"}
                            stroke="var(--canvas-em)"
                            strokeWidth={1.5}
                            className="cursor-pointer"
                            onPointerDown={(e) => handleNodePointerDown(e, c.id, idx)}
                            onDoubleClick={(e) => handleNodeDoubleClick(e, c.id, idx)}
                          />
                        ) : (
                          <rect
                            x={p.x - (isSel ? 4.5 : 3.5)}
                            y={p.y - (isSel ? 4.5 : 3.5)}
                            width={isSel ? 9 : 7}
                            height={isSel ? 9 : 7}
                            fill={isSel ? "var(--node-selected)" : isFirst && showDirection ? "var(--success)" : "var(--node-corner)"}
                            stroke="var(--canvas-em)"
                            strokeWidth={1.5}
                            className="cursor-pointer"
                            onPointerDown={(e) => handleNodePointerDown(e, c.id, idx)}
                            onDoubleClick={(e) => handleNodeDoubleClick(e, c.id, idx)}
                          />
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </g>
        )}

        {/* Transform bounding box */}
        {transformInfo && (() => {
          const { bbox, targetIds } = transformInfo;
          const tl = toScreen({ x: bbox.xMin, y: bbox.yMax });
          const br = toScreen({ x: bbox.xMax, y: bbox.yMin });
          const cx = (tl.x + br.x) / 2;
          const cy = (tl.y + br.y) / 2;
          const centerFont = { x: (bbox.xMin + bbox.xMax) / 2, y: (bbox.yMin + bbox.yMax) / 2 };
          const handles: { id: "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w"; x: number; y: number; cur: string }[] = [
            { id: "nw", x: tl.x, y: tl.y, cur: "nwse-resize" },
            { id: "n", x: cx, y: tl.y, cur: "ns-resize" },
            { id: "ne", x: br.x, y: tl.y, cur: "nesw-resize" },
            { id: "e", x: br.x, y: cy, cur: "ew-resize" },
            { id: "se", x: br.x, y: br.y, cur: "nwse-resize" },
            { id: "s", x: cx, y: br.y, cur: "ns-resize" },
            { id: "sw", x: tl.x, y: br.y, cur: "nesw-resize" },
            { id: "w", x: tl.x, y: cy, cur: "ew-resize" },
          ];
          return (
            <g>
              <rect
                x={tl.x}
                y={tl.y}
                width={Math.max(1, br.x - tl.x)}
                height={Math.max(1, br.y - tl.y)}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={1}
                strokeDasharray="4 3"
              />
              <line x1={cx} y1={tl.y} x2={cx} y2={tl.y - 24} stroke="var(--accent)" strokeWidth={1} />
              <circle
                cx={cx}
                cy={tl.y - 24}
                r={5}
                fill="var(--canvas-em)"
                stroke="var(--accent)"
                strokeWidth={1.6}
                style={{ cursor: "grab" }}
                onPointerDown={(e) => startTransform(e, "rot", bbox, centerFont, targetIds)}
              />
              {handles.map((h) => (
                <rect
                  key={h.id}
                  x={h.x - 4}
                  y={h.y - 4}
                  width={8}
                  height={8}
                  fill="var(--panel)"
                  stroke="var(--accent)"
                  strokeWidth={1.5}
                  style={{ cursor: h.cur }}
                  onPointerDown={(e) => startTransform(e, h.id, bbox, centerFont, targetIds)}
                />
              ))}
            </g>
          );
        })()}

        {/* Marquee selection box */}
        {drag?.kind === "marquee" && (() => {
          const a = toScreen(drag.startFont);
          const b = toScreen(drag.curFont);
          return (
            <rect
              x={Math.min(a.x, b.x)}
              y={Math.min(a.y, b.y)}
              width={Math.abs(a.x - b.x)}
              height={Math.abs(a.y - b.y)}
              fill="color-mix(in oklab, var(--accent) 12%, transparent)"
              stroke="var(--accent)"
              strokeWidth={1}
            />
          );
        })()}

        {/* Snap indicator */}
        {hoverSnap && (
          <circle
            cx={toScreen(hoverSnap).x}
            cy={toScreen(hoverSnap).y}
            r={5}
            fill="none"
            stroke="var(--warning)"
            strokeWidth={1.5}
            className="pointer-events-none"
          />
        )}
      </svg>

      {/* Coordinate & zoom HUD */}
      <div className="pointer-events-none absolute bottom-2.5 left-2.5 flex items-center gap-2 rounded-sm border border-line bg-panel/90 px-2.5 py-1 font-mono text-2xs text-muted backdrop-blur-xs">
        {settings.showCoordinates && cursorFont && (
          <span>
            {Math.round(cursorFont.x)}, {Math.round(cursorFont.y)}
          </span>
        )}
        <span className="text-faint">·</span>
        <span>{Math.round(view.zoom * 100)}%</span>
        {tool === "pen" && penDraft && (
          <>
            <span className="text-faint">·</span>
            <span className="text-accent-strong">Click start point to close · Enter to finish open · Esc cancel</span>
          </>
        )}
      </div>
    </div>
  );
}

// Local helper wrapping geometry.insertNode without circular confusion
import { insertNode as geomInsertNode } from "@/lib/font-engine/geometry";
function awaitInsertNode(c: Contour, seg: number, t: number): Contour {
  return geomInsertNode(c, seg, t);
}
