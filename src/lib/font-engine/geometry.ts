import type { Contour, Glyph, PathNode, Point } from "@/types/font";

/* ------------------------------------------------------------------ */
/* Basic vector math                                                   */
/* ------------------------------------------------------------------ */

export const pt = (x: number, y: number): Point => ({ x, y });
export const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Point, s: number): Point => ({ x: a.x * s, y: a.y * s });
export const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
export const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;
export const len = (a: Point) => Math.hypot(a.x, a.y);
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
export const normalize = (a: Point): Point => {
  const l = len(a);
  return l < 1e-12 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
};
export const perp = (a: Point): Point => ({ x: -a.y, y: a.x });

export interface BBox {
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
}

export const emptyBBox = (): BBox => ({
  xMin: Infinity,
  yMin: Infinity,
  xMax: -Infinity,
  yMax: -Infinity,
});

export const isEmptyBBox = (b: BBox) => !isFinite(b.xMin);

export function bboxAddPoint(b: BBox, p: Point) {
  if (p.x < b.xMin) b.xMin = p.x;
  if (p.y < b.yMin) b.yMin = p.y;
  if (p.x > b.xMax) b.xMax = p.x;
  if (p.y > b.yMax) b.yMax = p.y;
}

/* ------------------------------------------------------------------ */
/* Affine matrices: [a, b, c, d, e, f] => x' = a x + c y + e           */
/* ------------------------------------------------------------------ */

export type Matrix = [number, number, number, number, number, number];
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export function multiply(m1: Matrix, m2: Matrix): Matrix {
  // returns m1 * m2 (apply m2 first, then m1)
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

export const applyMatrix = (m: Matrix, p: Point): Point => ({
  x: m[0] * p.x + m[2] * p.y + m[4],
  y: m[1] * p.x + m[3] * p.y + m[5],
});

export const translateM = (tx: number, ty: number): Matrix => [1, 0, 0, 1, tx, ty];
export const scaleM = (sx: number, sy: number = sx): Matrix => [sx, 0, 0, sy, 0, 0];
export const rotateM = (rad: number): Matrix => {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [c, s, -s, c, 0, 0];
};
export const aroundM = (m: Matrix, cx: number, cy: number): Matrix =>
  multiply(translateM(cx, cy), multiply(m, translateM(-cx, -cy)));

export function invert(m: Matrix): Matrix {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  if (Math.abs(det) < 1e-12) return IDENTITY;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

/** true if the matrix mirrors (negative determinant) */
export const isMirroring = (m: Matrix) => m[0] * m[3] - m[1] * m[2] < 0;

/* ------------------------------------------------------------------ */
/* Bézier helpers                                                      */
/* ------------------------------------------------------------------ */

export function cubicAt(p0: Point, c1: Point, c2: Point, p3: Point, t: number): Point {
  const mt = 1 - t;
  const a = mt * mt * mt;
  const b = 3 * mt * mt * t;
  const c = 3 * mt * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * c1.x + c * c2.x + d * p3.x,
    y: a * p0.y + b * c1.y + c * c2.y + d * p3.y,
  };
}

export function splitCubic(p0: Point, c1: Point, c2: Point, p3: Point, t: number) {
  const p01 = lerp(p0, c1, t);
  const p12 = lerp(c1, c2, t);
  const p23 = lerp(c2, p3, t);
  const p012 = lerp(p01, p12, t);
  const p123 = lerp(p12, p23, t);
  const mid = lerp(p012, p123, t);
  return {
    left: [p0, p01, p012, mid] as [Point, Point, Point, Point],
    right: [mid, p123, p23, p3] as [Point, Point, Point, Point],
  };
}

/** Extremes of a cubic for tight bounding boxes. */
function cubicExtremaT(a: number, b: number, c: number, d: number): number[] {
  // derivative coefficients of the 1D cubic
  const A = -a + 3 * b - 3 * c + d;
  const B = 2 * (a - 2 * b + c);
  const C = b - a;
  const ts: number[] = [];
  if (Math.abs(A) < 1e-12) {
    if (Math.abs(B) > 1e-12) ts.push(-C / B);
  } else {
    const disc = B * B - 4 * A * C;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      ts.push((-B + sq) / (2 * A), (-B - sq) / (2 * A));
    }
  }
  return ts.filter((t) => t > 0 && t < 1);
}

/* ------------------------------------------------------------------ */
/* Contour segments                                                    */
/* ------------------------------------------------------------------ */

export interface Segment {
  index: number; // index of the starting node
  p0: Point;
  c1: Point;
  c2: Point;
  p3: Point;
  line: boolean;
}

export function segmentCount(c: Contour) {
  if (c.nodes.length < 2) return 0;
  return c.closed ? c.nodes.length : c.nodes.length - 1;
}

export function getSegment(c: Contour, i: number): Segment {
  const a = c.nodes[i];
  const b = c.nodes[(i + 1) % c.nodes.length];
  const line = !a.out && !b.in;
  return {
    index: i,
    p0: { x: a.x, y: a.y },
    c1: a.out ? a.out : { x: a.x, y: a.y },
    c2: b.in ? b.in : { x: b.x, y: b.y },
    p3: { x: b.x, y: b.y },
    line,
  };
}

export function segments(c: Contour): Segment[] {
  const n = segmentCount(c);
  const out: Segment[] = [];
  for (let i = 0; i < n; i++) out.push(getSegment(c, i));
  return out;
}

export function contourBBox(c: Contour, b: BBox = emptyBBox()): BBox {
  if (c.nodes.length === 1) bboxAddPoint(b, c.nodes[0]);
  for (const s of segments(c)) {
    bboxAddPoint(b, s.p0);
    bboxAddPoint(b, s.p3);
    if (!s.line) {
      const tx = cubicExtremaT(s.p0.x, s.c1.x, s.c2.x, s.p3.x);
      const ty = cubicExtremaT(s.p0.y, s.c1.y, s.c2.y, s.p3.y);
      for (const t of [...tx, ...ty]) bboxAddPoint(b, cubicAt(s.p0, s.c1, s.c2, s.p3, t));
    }
  }
  return b;
}

export function contoursBBox(contours: Contour[]): BBox {
  const b = emptyBBox();
  for (const c of contours) contourBBox(c, b);
  return b;
}

export function glyphBBox(g: Glyph): BBox {
  return contoursBBox(g.contours);
}

/** Flatten a contour into a polyline. `tolerance` is in font units. */
export function flattenContour(c: Contour, tolerance = 1): Point[] {
  const pts: Point[] = [];
  if (c.nodes.length === 0) return pts;
  pts.push({ x: c.nodes[0].x, y: c.nodes[0].y });
  for (const s of segments(c)) {
    if (s.line) {
      pts.push(s.p3);
      continue;
    }
    const approxLen = dist(s.p0, s.c1) + dist(s.c1, s.c2) + dist(s.c2, s.p3);
    const steps = Math.max(2, Math.min(64, Math.ceil(Math.sqrt(approxLen / Math.max(tolerance, 0.05)) * 1.5)));
    for (let k = 1; k <= steps; k++) pts.push(cubicAt(s.p0, s.c1, s.c2, s.p3, k / steps));
  }
  if (c.closed && pts.length > 1 && dist(pts[0], pts[pts.length - 1]) < 1e-9) pts.pop();
  return pts;
}

/** Signed area of a polygon (positive = counter‑clockwise in y‑up space). */
export function polygonArea(pts: Point[]): number {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

export function contourArea(c: Contour): number {
  return polygonArea(flattenContour(c, 2));
}

export function pointInPolygon(p: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

/** Winding number of polygon around point (nonzero rule). */
export function windingNumber(p: Point, poly: Point[]): number {
  let wn = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (a.y <= p.y) {
      if (b.y > p.y && cross(sub(b, a), sub(p, a)) > 0) wn++;
    } else if (b.y <= p.y && cross(sub(b, a), sub(p, a)) < 0) wn--;
  }
  return wn;
}

/* ------------------------------------------------------------------ */
/* Contour manipulation                                                */
/* ------------------------------------------------------------------ */

let idCounter = 0;
export function uid(prefix = "c"): string {
  idCounter = (idCounter + 1) % 1e6;
  return `${prefix}${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export const cloneNode = (n: PathNode): PathNode => ({
  x: n.x,
  y: n.y,
  type: n.type,
  in: n.in ? { ...n.in } : null,
  out: n.out ? { ...n.out } : null,
});

export const cloneContour = (c: Contour, newId = false): Contour => ({
  id: newId ? uid() : c.id,
  closed: c.closed,
  nodes: c.nodes.map(cloneNode),
});

export function transformNode(n: PathNode, m: Matrix): PathNode {
  const p = applyMatrix(m, n);
  return {
    x: p.x,
    y: p.y,
    type: n.type,
    in: n.in ? applyMatrix(m, n.in) : null,
    out: n.out ? applyMatrix(m, n.out) : null,
  };
}

export function transformContour(c: Contour, m: Matrix): Contour {
  const nodes = c.nodes.map((n) => transformNode(n, m));
  const out = { ...c, nodes };
  return isMirroring(m) ? reverseContour(out) : out;
}

export function reverseContour(c: Contour): Contour {
  const nodes = [...c.nodes].reverse().map((n) => ({
    x: n.x,
    y: n.y,
    type: n.type,
    in: n.out ? { ...n.out } : null,
    out: n.in ? { ...n.in } : null,
  }));
  if (c.closed && nodes.length > 1) {
    // keep the same start node
    nodes.unshift(nodes.pop()!);
  }
  return { ...c, nodes };
}

export function roundContour(c: Contour, precision = 1): Contour {
  const r = (v: number) => Math.round(v / precision) * precision;
  const rp = (p: Point | null | undefined) => (p ? { x: r(p.x), y: r(p.y) } : null);
  return {
    ...c,
    nodes: c.nodes.map((n) => ({ x: r(n.x), y: r(n.y), type: n.type, in: rp(n.in), out: rp(n.out) })),
  };
}

/** Insert a node into segment `segIndex` at parameter t. Returns new contour. */
export function insertNode(c: Contour, segIndex: number, t: number): Contour {
  const s = getSegment(c, segIndex);
  const nodes = c.nodes.map(cloneNode);
  const nextIdx = (segIndex + 1) % nodes.length;
  if (s.line) {
    const p = lerp(s.p0, s.p3, t);
    nodes.splice(segIndex + 1, 0, { x: p.x, y: p.y, type: "corner", in: null, out: null });
  } else {
    const { left, right } = splitCubic(s.p0, s.c1, s.c2, s.p3, t);
    nodes[segIndex].out = left[1];
    nodes[nextIdx].in = right[2];
    nodes.splice(segIndex + 1, 0, {
      x: left[3].x,
      y: left[3].y,
      type: "smooth",
      in: left[2],
      out: right[1],
    });
  }
  return { ...c, nodes };
}

/** Find nearest point on a contour; returns segment index, t, distance. */
export function nearestOnContour(c: Contour, p: Point) {
  let best = { seg: -1, t: 0, d: Infinity, point: { x: 0, y: 0 } };
  for (const s of segments(c)) {
    const steps = s.line ? 1 : 40;
    if (s.line) {
      const ab = sub(s.p3, s.p0);
      const l2 = dot(ab, ab);
      const t = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, dot(sub(p, s.p0), ab) / l2));
      const q = lerp(s.p0, s.p3, t);
      const d = dist(p, q);
      if (d < best.d) best = { seg: s.index, t, d, point: q };
      continue;
    }
    let bt = 0;
    let bd = Infinity;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const d = dist(p, cubicAt(s.p0, s.c1, s.c2, s.p3, t));
      if (d < bd) {
        bd = d;
        bt = t;
      }
    }
    // refine
    let lo = Math.max(0, bt - 1 / steps);
    let hi = Math.min(1, bt + 1 / steps);
    for (let it = 0; it < 20; it++) {
      const m1 = lo + (hi - lo) / 3;
      const m2 = hi - (hi - lo) / 3;
      if (dist(p, cubicAt(s.p0, s.c1, s.c2, s.p3, m1)) < dist(p, cubicAt(s.p0, s.c1, s.c2, s.p3, m2))) hi = m2;
      else lo = m1;
    }
    const t = (lo + hi) / 2;
    const q = cubicAt(s.p0, s.c1, s.c2, s.p3, t);
    const d = dist(p, q);
    if (d < best.d) best = { seg: s.index, t, d, point: q };
  }
  return best;
}

/** Make a node smooth: align handles, creating them if necessary. */
export function makeNodeSmooth(c: Contour, i: number): Contour {
  const nodes = c.nodes.map(cloneNode);
  const n = nodes[i];
  const count = nodes.length;
  const prev = c.closed || i > 0 ? nodes[(i - 1 + count) % count] : null;
  const next = c.closed || i < count - 1 ? nodes[(i + 1) % count] : null;
  let dir: Point;
  if (prev && next) dir = normalize(sub(next, prev));
  else if (next) dir = normalize(sub(next, n));
  else if (prev) dir = normalize(sub(n, prev));
  else return c;
  if (n.in && n.out) {
    // align existing handles to their average direction
    const avg = normalize(sub(n.out, n.in));
    if (len(avg) > 0) dir = avg;
  }
  const lin = n.in ? dist(n, n.in) : prev ? dist(n, prev) / 3 : 0;
  const lout = n.out ? dist(n, n.out) : next ? dist(n, next) / 3 : 0;
  n.type = "smooth";
  n.in = prev ? sub(n, mul(dir, lin || 1)) : null;
  n.out = next ? add(n, mul(dir, lout || 1)) : null;
  return { ...c, nodes };
}

export function makeNodeCorner(c: Contour, i: number, retract = false): Contour {
  const nodes = c.nodes.map(cloneNode);
  nodes[i].type = "corner";
  if (retract) {
    nodes[i].in = null;
    nodes[i].out = null;
  }
  return { ...c, nodes };
}

export function deleteNode(c: Contour, i: number): Contour | null {
  const nodes = c.nodes.map(cloneNode);
  nodes.splice(i, 1);
  if (nodes.length === 0) return null;
  if (nodes.length < 2) return { ...c, nodes, closed: false };
  return { ...c, nodes };
}

/** Moves a node by delta, carrying its handles with it. */
export function moveNode(n: PathNode, dx: number, dy: number): PathNode {
  return {
    ...n,
    x: n.x + dx,
    y: n.y + dy,
    in: n.in ? { x: n.in.x + dx, y: n.in.y + dy } : null,
    out: n.out ? { x: n.out.x + dx, y: n.out.y + dy } : null,
  };
}

/* ------------------------------------------------------------------ */
/* Orientation                                                         */
/* ------------------------------------------------------------------ */

/**
 * Orient contours by nesting depth: outer contours clockwise (TrueType
 * convention, y‑up) and counters counter‑clockwise. Correct for outlines
 * whose contours do not overlap (traced or imported artwork).
 */
export function correctDirections(contours: Contour[], outerClockwise = true): Contour[] {
  const polys = contours.map((c) => flattenContour(c, 4));
  const areas = polys.map((p) => Math.abs(polygonArea(p)));
  return contours.map((c, i) => {
    if (!c.closed || polys[i].length < 3) return c;
    let depth = 0;
    // Any vertex works as a probe: non-overlapping contours never share boundaries.
    const probe = polys[i][0];
    for (let j = 0; j < contours.length; j++) {
      if (i === j || !contours[j].closed || polys[j].length < 3) continue;
      if (areas[j] <= areas[i]) continue;
      if (pointInPolygon(probe, polys[j])) depth++;
    }
    const area = polygonArea(polys[i]);
    const isCW = area < 0;
    const wantCW = depth % 2 === 0 ? outerClockwise : !outerClockwise;
    return isCW === wantCW ? c : reverseContour(c);
  });
}

export function isClockwise(c: Contour): boolean {
  return contourArea(c) < 0;
}

export function nodeKey(contourId: string, index: number) {
  return `${contourId}:${index}`;
}

export function parseNodeKey(key: string): [string, number] {
  const i = key.lastIndexOf(":");
  return [key.slice(0, i), parseInt(key.slice(i + 1), 10)];
}
