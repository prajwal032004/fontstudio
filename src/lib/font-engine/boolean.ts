/**
 * Outline boolean operations (union / overlap removal) and stroke expansion,
 * built on the MIT‑licensed `polygon-clipping` library (Martinez–Rueda).
 */
import polygonClipping, { type MultiPolygon, type Polygon, type Ring } from "polygon-clipping";
import type { Contour, Point } from "@/types/font";
import { fitPolyline } from "./fit-curve";
import { flattenContour, pointInPolygon, polygonArea, uid } from "./geometry";

const toRing = (pts: Point[]): Ring => {
  const r: Ring = pts.map((p) => [p.x, p.y]);
  if (r.length) r.push([r[0][0], r[0][1]]);
  return r;
};

const fromRing = (r: Ring): Point[] => {
  const pts = r.map(([x, y]) => ({ x, y }));
  if (pts.length > 1) {
    const a = pts[0];
    const b = pts[pts.length - 1];
    if (a.x === b.x && a.y === b.y) pts.pop();
  }
  return pts;
};

export interface RingFitOptions {
  error: number;
  cornerAngle: number;
  polygon?: boolean;
}

/** Convert a polygon-clipping result into TrueType‑oriented contours. */
export function multiPolygonToContours(mp: MultiPolygon, fit: RingFitOptions): Contour[] {
  const out: Contour[] = [];
  for (const poly of mp) {
    poly.forEach((ring, ri) => {
      let pts = fromRing(ring);
      if (pts.length < 3) return;
      const area = polygonArea(pts);
      if (Math.abs(area) < fit.error * fit.error) return;
      const wantCW = ri === 0; // outer clockwise, holes counter-clockwise
      if (area < 0 !== wantCW) pts = pts.reverse();
      out.push({
        id: uid(),
        closed: true,
        nodes: fitPolyline(pts, true, { error: fit.error, cornerAngle: fit.cornerAngle, polygon: fit.polygon }),
      });
    });
  }
  return out;
}

function snapPolygons(polys: Polygon[], grid: number): Polygon[] {
  const s = (v: number) => Math.round(v / grid) * grid;
  const out: Polygon[] = [];
  for (const poly of polys) {
    const rings: Ring[] = [];
    for (const ring of poly) {
      const r: Ring = [];
      for (const [x, y] of ring) {
        const p: [number, number] = [s(x), s(y)];
        const last = r[r.length - 1];
        if (!last || last[0] !== p[0] || last[1] !== p[1]) r.push(p);
      }
      // a valid ring needs at least 3 distinct vertices plus the closing point
      if (r.length >= 4) rings.push(r);
    }
    if (rings.length) out.push(rings);
  }
  return out;
}

/**
 * Union with robustness fallbacks. polygon-clipping can fail on nearly
 * degenerate floating‑point input ("Unable to complete output ring"), so the
 * input is snapped to a fine grid, retried on coarser grids, and finally
 * merged incrementally, skipping any piece that still cannot be merged.
 */
export function unionPolygons(polys: Polygon[]): MultiPolygon {
  if (polys.length === 0) return [];
  for (const grid of [1 / 64, 1 / 8, 1 / 2]) {
    const snapped = snapPolygons(polys, grid);
    if (!snapped.length) return [];
    try {
      const [first, ...rest] = snapped;
      return polygonClipping.union(first, ...rest);
    } catch {
      // retry with a coarser grid
    }
  }
  let acc: MultiPolygon = [];
  for (const p of snapPolygons(polys, 1 / 2)) {
    try {
      acc = acc.length ? polygonClipping.union(acc, p) : [p];
    } catch {
      // skip a piece that cannot be merged robustly
    }
  }
  return acc;
}

/**
 * Remove overlaps from a glyph outline, approximating the nonzero fill rule:
 * a contour whose direction is opposite to its smallest enclosing contour is
 * treated as a counter of that contour; everything else is filled.
 */
export function removeOverlaps(contours: Contour[], tolerance = 0.5): Contour[] {
  const closed = contours.filter((c) => c.closed && c.nodes.length >= 2);
  const open = contours.filter((c) => !c.closed);
  const polys = closed.map((c) => flattenContour(c, tolerance / 2));
  const areas = polys.map((p) => polygonArea(p));
  const parent: number[] = polys.map((p, i) => {
    let best = -1;
    let bestArea = Infinity;
    for (let j = 0; j < polys.length; j++) {
      if (i === j) continue;
      const aj = Math.abs(areas[j]);
      if (aj <= Math.abs(areas[i]) || aj >= bestArea) continue;
      if (p.length && pointInPolygon(p[0], polys[j])) {
        best = j;
        bestArea = aj;
      }
    }
    return best;
  });
  const isHole = polys.map((_, i) => parent[i] >= 0 && Math.sign(areas[i]) !== Math.sign(areas[parent[i]]));
  const geoms: Polygon[] = [];
  polys.forEach((p, i) => {
    if (isHole[i] || p.length < 3) return;
    const rings: Ring[] = [toRing(p)];
    polys.forEach((h, k) => {
      if (isHole[k] && parent[k] === i && h.length >= 3) rings.push(toRing(h));
    });
    geoms.push(rings);
  });
  const merged = unionPolygons(geoms);
  return [...multiPolygonToContours(merged, { error: tolerance, cornerAngle: 35 }), ...open];
}

/* ------------------------------------------------------------------ */
/* Stroke expansion                                                    */
/* ------------------------------------------------------------------ */

export interface StrokePoint {
  x: number;
  y: number;
  /** radius (half the stroke width) at this point */
  r: number;
}

function circlePoly(c: StrokePoint, segments: number): Ring {
  const ring: Ring = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    ring.push([c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r]);
  }
  ring.push(ring[0]);
  return ring;
}

function segmentQuad(a: StrokePoint, b: StrokePoint): Ring | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = Math.hypot(dx, dy);
  if (l < 1e-6) return null;
  const nx = -dy / l;
  const ny = dx / l;
  return [
    [a.x + nx * a.r, a.y + ny * a.r],
    [b.x + nx * b.r, b.y + ny * b.r],
    [b.x - nx * b.r, b.y - ny * b.r],
    [a.x - nx * a.r, a.y - ny * a.r],
    [a.x + nx * a.r, a.y + ny * a.r],
  ];
}

export type CapStyle = "round" | "butt" | "square";

/**
 * Expand a centre‑line polyline with per‑point radii into filled polygons.
 * Each piece is convex (segment quads and round joins), so their union is an
 * exact, self‑intersection‑free outline.
 */
export function expandStroke(points: StrokePoint[], cap: CapStyle = "round", join: "round" | "miter" = "round"): MultiPolygon {
  const pts: StrokePoint[] = [];
  for (const p of points) {
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 0.25) pts.push(p);
  }
  if (pts.length === 0) return [];
  const segs = (r: number) => Math.max(12, Math.min(48, Math.round(r / 3)));
  if (pts.length === 1) return [[circlePoly(pts[0], segs(pts[0].r))]];
  const pieces: Polygon[] = [];
  if (cap === "square") {
    // extend the end points by their radius
    const ext = (p: StrokePoint, q: StrokePoint): StrokePoint => {
      const dx = p.x - q.x, dy = p.y - q.y, l = Math.hypot(dx, dy) || 1;
      return { x: p.x + (dx / l) * p.r, y: p.y + (dy / l) * p.r, r: p.r };
    };
    pts[0] = ext(pts[0], pts[1]);
    pts[pts.length - 1] = ext(pts[pts.length - 1], pts[pts.length - 2]);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const q = segmentQuad(pts[i], pts[i + 1]);
    if (q) pieces.push([q]);
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const v1x = b.x - a.x, v1y = b.y - a.y, v2x = c.x - b.x, v2y = c.y - b.y;
    const turn = Math.abs(Math.atan2(v1x * v2y - v1y * v2x, v1x * v2x + v1y * v2y));
    if (turn < 0.005) continue;
    if (turn < 0.5) {
      // gentle turn: a wedge triangle closes the gap with error r·(1−cos(θ/2)) < 0.031·r
      const l1 = Math.hypot(v1x, v1y) || 1, l2 = Math.hypot(v2x, v2y) || 1;
      const n1 = { x: -v1y / l1, y: v1x / l1 };
      const n2 = { x: -v2y / l2, y: v2x / l2 };
      for (const s of [1, -1]) {
        pieces.push([[
          [b.x, b.y],
          [b.x + n1.x * b.r * s, b.y + n1.y * b.r * s],
          [b.x + n2.x * b.r * s, b.y + n2.y * b.r * s],
          [b.x, b.y],
        ]]);
      }
      continue;
    }
    if (join === "round" || turn > 2.4) {
      pieces.push([circlePoly(b, segs(b.r))]);
    } else {
      // miter join: fill the wedge on the outer side
      const l1 = Math.hypot(v1x, v1y) || 1, l2 = Math.hypot(v2x, v2y) || 1;
      const side = v1x * v2y - v1y * v2x > 0 ? -1 : 1;
      const n1 = { x: (-v1y / l1) * side, y: (v1x / l1) * side };
      const n2 = { x: (-v2y / l2) * side, y: (v2x / l2) * side };
      const mx = n1.x + n2.x, my = n1.y + n2.y, ml = Math.hypot(mx, my) || 1;
      const miterLen = b.r / Math.cos(turn / 2);
      pieces.push([[
        [b.x, b.y],
        [b.x + n1.x * b.r, b.y + n1.y * b.r],
        [b.x + (mx / ml) * miterLen, b.y + (my / ml) * miterLen],
        [b.x + n2.x * b.r, b.y + n2.y * b.r],
        [b.x, b.y],
      ]]);
    }
  }
  if (cap === "round") {
    pieces.push([circlePoly(pts[0], segs(pts[0].r))]);
    pieces.push([circlePoly(pts[pts.length - 1], segs(pts[pts.length - 1].r))]);
  }
  return unionPolygons(pieces);
}

/** Expand a stroke and convert the result into editable Bézier contours. */
export function strokeToContours(
  points: StrokePoint[],
  opts: { cap?: CapStyle; join?: "round" | "miter"; error?: number; cornerAngle?: number; polygon?: boolean } = {},
): Contour[] {
  const mp = expandStroke(points, opts.cap ?? "round", opts.join ?? "round");
  return multiPolygonToContours(mp, {
    error: opts.error ?? 2,
    cornerAngle: opts.cornerAngle ?? 50,
    polygon: opts.polygon,
  });
}
