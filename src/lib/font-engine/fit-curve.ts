/**
 * Polyline → cubic Bézier conversion.
 *
 * Implements Philip J. Schneider's least‑squares curve fitting algorithm
 * ("An Algorithm for Automatically Fitting Digitized Curves", Graphics Gems,
 * 1990) together with corner detection, Laplacian smoothing and
 * Ramer–Douglas–Peucker simplification.
 */
import type { Contour, PathNode, Point } from "@/types/font";
import { add, dist, dot, mul, normalize, sub, uid } from "./geometry";

type Bez = [Point, Point, Point, Point];

export interface FitOptions {
  /** max allowed deviation, in input units */
  error: number;
  /** turning angle (degrees) above which a point becomes a corner */
  cornerAngle: number;
  /** Laplacian smoothing iterations applied before fitting */
  smoothing?: number;
  /** if true, only straight segments are produced (polygon mode) */
  polygon?: boolean;
  /** edges at least this long are kept as straight lines (default 8 × error) */
  lineLength?: number;
}

export function dedupe(points: Point[], closed: boolean, eps = 1e-6): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    if (out.length === 0 || dist(out[out.length - 1], p) > eps) out.push(p);
  }
  if (closed && out.length > 1 && dist(out[0], out[out.length - 1]) <= eps) out.pop();
  return out;
}

/** Ramer–Douglas–Peucker simplification for open polylines. */
export function rdp(points: Point[], epsilon: number): Point[] {
  if (points.length < 3) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    const a = points[s];
    const b = points[e];
    const ab = sub(b, a);
    const l = Math.hypot(ab.x, ab.y);
    let maxD = 0;
    let idx = -1;
    for (let i = s + 1; i < e; i++) {
      const p = points[i];
      const d = l < 1e-9 ? dist(p, a) : Math.abs(ab.x * (a.y - p.y) - ab.y * (a.x - p.x)) / l;
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > epsilon && idx > 0) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function smoothPoints(pts: Point[], closed: boolean, iterations: number, fixed: Set<number>): Point[] {
  let cur = pts;
  const n = pts.length;
  for (let it = 0; it < iterations; it++) {
    const next = cur.slice();
    for (let i = 0; i < n; i++) {
      if (fixed.has(i)) continue;
      if (!closed && (i === 0 || i === n - 1)) continue;
      const a = cur[(i - 1 + n) % n];
      const b = cur[(i + 1) % n];
      next[i] = { x: cur[i].x * 0.5 + (a.x + b.x) * 0.25, y: cur[i].y * 0.5 + (a.y + b.y) * 0.25 };
    }
    cur = next;
  }
  return cur;
}

/** Find indices of corner points by measuring the turning angle at a scale. */
export function detectCorners(pts: Point[], closed: boolean, cornerAngle: number, scale: number): number[] {
  const n = pts.length;
  if (n < 3) return [];
  const thr = (cornerAngle * Math.PI) / 180;
  const angles = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (!closed && (i === 0 || i === n - 1)) continue;
    // walk backwards / forwards until distance >= scale
    let j = i;
    let steps = 0;
    do {
      j = closed ? (j - 1 + n) % n : j - 1;
      steps++;
    } while (j > 0 && j !== i && dist(pts[j], pts[i]) < scale && steps < n / 2);
    let k = i;
    steps = 0;
    do {
      k = closed ? (k + 1) % n : k + 1;
      steps++;
    } while (k < n - 1 && k !== i && dist(pts[k], pts[i]) < scale && steps < n / 2);
    if (j < 0 || k >= n) continue;
    const v1 = normalize(sub(pts[i], pts[j]));
    const v2 = normalize(sub(pts[k], pts[i]));
    angles[i] = Math.acos(Math.max(-1, Math.min(1, dot(v1, v2))));
  }
  const corners: number[] = [];
  for (let i = 0; i < n; i++) {
    if (angles[i] < thr) continue;
    // non‑maximum suppression within neighbourhood
    let isMax = true;
    for (let d = 1; d <= 3; d++) {
      const a = closed ? (i - d + n) % n : i - d;
      const b = closed ? (i + d) % n : i + d;
      // ties are resolved in favour of the earlier point
      if ((a >= 0 && angles[a] >= angles[i]) || (b < n && angles[b] > angles[i])) {
        isMax = false;
        break;
      }
    }
    if (isMax) corners.push(i);
  }
  return corners;
}

/* ---------------- Schneider core ---------------- */

function bezierQ(b: Bez, t: number): Point {
  const mt = 1 - t;
  return {
    x: mt * mt * mt * b[0].x + 3 * mt * mt * t * b[1].x + 3 * mt * t * t * b[2].x + t * t * t * b[3].x,
    y: mt * mt * mt * b[0].y + 3 * mt * mt * t * b[1].y + 3 * mt * t * t * b[2].y + t * t * t * b[3].y,
  };
}
function bezierQPrime(b: Bez, t: number): Point {
  const mt = 1 - t;
  return {
    x: 3 * mt * mt * (b[1].x - b[0].x) + 6 * mt * t * (b[2].x - b[1].x) + 3 * t * t * (b[3].x - b[2].x),
    y: 3 * mt * mt * (b[1].y - b[0].y) + 6 * mt * t * (b[2].y - b[1].y) + 3 * t * t * (b[3].y - b[2].y),
  };
}
function bezierQPrimePrime(b: Bez, t: number): Point {
  return {
    x: 6 * (1 - t) * (b[2].x - 2 * b[1].x + b[0].x) + 6 * t * (b[3].x - 2 * b[2].x + b[1].x),
    y: 6 * (1 - t) * (b[2].y - 2 * b[1].y + b[0].y) + 6 * t * (b[3].y - 2 * b[2].y + b[1].y),
  };
}

function chordLengthParameterize(d: Point[]): number[] {
  const u = [0];
  for (let i = 1; i < d.length; i++) u.push(u[i - 1] + dist(d[i], d[i - 1]));
  const total = u[u.length - 1] || 1;
  return u.map((v) => v / total);
}

function generateBezier(d: Point[], u: number[], t1: Point, t2: Point): Bez {
  const first = d[0];
  const last = d[d.length - 1];
  let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
  for (let i = 0; i < d.length; i++) {
    const t = u[i];
    const mt = 1 - t;
    const b0 = mt * mt * mt, b1 = 3 * t * mt * mt, b2 = 3 * t * t * mt, b3 = t * t * t;
    const a1 = mul(t1, b1);
    const a2 = mul(t2, b2);
    c00 += dot(a1, a1);
    c01 += dot(a1, a2);
    c11 += dot(a2, a2);
    const tmp = sub(d[i], add(mul(first, b0 + b1), mul(last, b2 + b3)));
    x0 += dot(a1, tmp);
    x1 += dot(a2, tmp);
  }
  const det = c00 * c11 - c01 * c01;
  let alphaL = 0, alphaR = 0;
  if (Math.abs(det) > 1e-12) {
    alphaL = (x0 * c11 - x1 * c01) / det;
    alphaR = (c00 * x1 - c01 * x0) / det;
  }
  const segLen = dist(first, last);
  const eps = 1e-6 * segLen;
  // Degenerate systems produce tiny, negative or runaway handle lengths:
  // fall back to the Wu/Barsky heuristic in those cases.
  if (
    alphaL < eps || alphaR < eps || !isFinite(alphaL) || !isFinite(alphaR) ||
    alphaL > segLen * 1.5 || alphaR > segLen * 1.5
  ) {
    const a = segLen / 3;
    return [first, add(first, mul(t1, a)), add(last, mul(t2, a)), last];
  }
  return [first, add(first, mul(t1, alphaL)), add(last, mul(t2, alphaR)), last];
}

function reparameterize(b: Bez, d: Point[], u: number[]): number[] {
  return u.map((t, i) => {
    const q = bezierQ(b, t);
    const q1 = bezierQPrime(b, t);
    const q2 = bezierQPrimePrime(b, t);
    const diff = sub(q, d[i]);
    const num = dot(diff, q1);
    const den = dot(q1, q1) + dot(diff, q2);
    if (Math.abs(den) < 1e-12) return t;
    const nt = t - num / den;
    return Math.max(0, Math.min(1, nt));
  });
}

function maxError(b: Bez, d: Point[], u: number[]): [number, number] {
  let maxD = 0;
  let split = Math.floor(d.length / 2);
  for (let i = 1; i < d.length - 1; i++) {
    const dd = dist(bezierQ(b, u[i]), d[i]);
    if (dd > maxD) {
      maxD = dd;
      split = i;
    }
  }
  return [maxD, split];
}

function fitCubic(d: Point[], t1: Point, t2: Point, error: number, depth = 0): Bez[] {
  if (d.length === 2) {
    const a = dist(d[0], d[1]) / 3;
    return [[d[0], add(d[0], mul(t1, a)), add(d[1], mul(t2, a)), d[1]]];
  }
  let u = chordLengthParameterize(d);
  let bez = generateBezier(d, u, t1, t2);
  let [err, split] = maxError(bez, d, u);
  if (err < error) return [bez];
  if (err < error * 4) {
    for (let i = 0; i < 20; i++) {
      const up = reparameterize(bez, d, u);
      bez = generateBezier(d, up, t1, t2);
      [err, split] = maxError(bez, d, up);
      if (err < error) return [bez];
      u = up;
    }
  }
  if (depth > 32 || d.length < 3) return [bez];
  split = Math.max(1, Math.min(d.length - 2, split));
  let tc = normalize(sub(d[split - 1], d[split + 1]));
  if (tc.x === 0 && tc.y === 0) tc = normalize(sub(d[split - 1], d[split]));
  const left = fitCubic(d.slice(0, split + 1), t1, tc, error, depth + 1);
  const right = fitCubic(d.slice(split), mul(tc, -1), t2, error, depth + 1);
  return left.concat(right);
}

function tangentAt(pts: Point[], i: number, forward: boolean, closed: boolean, scale: number): Point {
  const n = pts.length;
  let j = i;
  let steps = 0;
  do {
    j = forward ? j + 1 : j - 1;
    if (closed) j = (j + n) % n;
    steps++;
  } while (j >= 0 && j < n && dist(pts[j], pts[i]) < scale && steps < Math.min(6, n - 1));
  j = Math.max(0, Math.min(n - 1, j));
  return normalize(sub(pts[j], pts[i]));
}

/**
 * Fit a polyline with Bézier curves. Returns contour nodes with absolute
 * handles. Points must be in the target coordinate space.
 */
export function fitPolyline(input: Point[], closed: boolean, opts: FitOptions): PathNode[] {
  let pts = dedupe(input, closed, opts.error * 0.05);
  if (pts.length < 2) return pts.map((p) => ({ x: p.x, y: p.y, type: "corner" }));
  const scale = Math.max(opts.error * 2, 1e-3);
  let corners = detectCorners(pts, closed, opts.cornerAngle, scale);
  if (opts.smoothing) {
    pts = smoothPoints(pts, closed, opts.smoothing, new Set(corners));
    corners = detectCorners(pts, closed, opts.cornerAngle, scale);
  }

  if (opts.polygon) {
    if (closed) {
      const s = rdp([...pts, pts[0]], opts.error);
      s.pop();
      return s.map((p) => ({ x: p.x, y: p.y, type: "corner" }));
    }
    return rdp(pts, opts.error).map((p) => ({ x: p.x, y: p.y, type: "corner" }));
  }

  const n0 = pts.length;
  const cornerSet = new Set(corners);
  const wrap = (i: number) => (closed ? (i + n0) % n0 : i);
  // Long polygon edges are kept as straight lines; their end points become breaks.
  const lineLen = opts.lineLength ?? opts.error * 8;
  const edgeCount = closed ? n0 : n0 - 1;
  const lineEdge = new Uint8Array(n0);
  const brk = new Set<number>(corners);
  for (let i = 0; i < edgeCount; i++) {
    if (dist(pts[i], pts[(i + 1) % n0]) >= lineLen) {
      lineEdge[i] = 1;
      brk.add(i);
      brk.add((i + 1) % n0);
    }
  }
  if (!closed) {
    brk.add(0);
    brk.add(n0 - 1);
  }
  let breaks = [...brk].sort((a, b) => a - b);
  if (closed && breaks.length === 0) breaks = [0, Math.floor(n0 / 2)];
  else if (closed && breaks.length === 1) breaks = [breaks[0], (breaks[0] + Math.floor(n0 / 2)) % n0].sort((a, b) => a - b);

  const isLineEdge = (i: number) => (closed || (i >= 0 && i < n0 - 1)) && lineEdge[wrap(i)] === 1;
  const isEndpoint = (i: number) => !closed && (i === 0 || i === n0 - 1);

  const nodes: PathNode[] = [];
  const runs = closed ? breaks.length : breaks.length - 1;
  for (let r = 0; r < runs; r++) {
    const s = breaks[r];
    const e = breaks[(r + 1) % breaks.length];
    const run: Point[] = [pts[s]];
    let k = s;
    while (k !== e) {
      k = closed ? (k + 1) % n0 : k + 1;
      run.push(pts[k]);
    }
    if (run.length < 2) continue;
    const sCorner = cornerSet.has(s) || isEndpoint(s);
    const eCorner = cornerSet.has(e) || isEndpoint(e);
    if (run.length === 2) {
      if (nodes.length === 0) nodes.push({ x: run[0].x, y: run[0].y, type: "corner", in: null, out: null });
      nodes.push({ x: run[1].x, y: run[1].y, type: eCorner ? "corner" : "smooth", in: null, out: null });
      continue;
    }
    // Tangents: one-sided at corners, inherited from an adjacent straight edge, otherwise centred.
    let t1: Point;
    if (sCorner) t1 = tangentAt(run, 0, true, false, scale);
    else if (isLineEdge(s - 1)) t1 = normalize(sub(pts[s], pts[wrap(s - 1)]));
    else t1 = normalize(sub(pts[wrap(s + 1)], pts[wrap(s - 1)]));
    let t2: Point;
    if (eCorner) t2 = tangentAt(run, run.length - 1, false, false, scale);
    else if (isLineEdge(e)) t2 = normalize(sub(pts[e], pts[wrap(e + 1)]));
    else t2 = normalize(sub(pts[wrap(e - 1)], pts[wrap(e + 1)]));
    if (!t1.x && !t1.y) t1 = normalize(sub(run[1], run[0]));
    if (!t2.x && !t2.y) t2 = normalize(sub(run[run.length - 2], run[run.length - 1]));
    const beziers = fitCubic(run, t1, t2, opts.error);
    for (const b of beziers) {
      if (nodes.length === 0) {
        nodes.push({ x: b[0].x, y: b[0].y, type: sCorner ? "corner" : "smooth", in: null, out: b[1] });
      } else {
        // the previous segment's end node sits at b[0]
        nodes[nodes.length - 1].out = b[1];
      }
      nodes.push({ x: b[3].x, y: b[3].y, type: "smooth", in: b[2], out: null });
    }
    nodes[nodes.length - 1].type = eCorner ? "corner" : "smooth";
  }
  if (closed && nodes.length > 1) {
    // the last node duplicates the first one
    const last = nodes.pop()!;
    nodes[0].in = last.in;
    nodes[0].type = cornerSet.has(breaks[0]) ? "corner" : "smooth";
  }
  // collapse nearly-straight curves to lines
  const n = nodes.length;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = nodes[i];
    const b = nodes[(i + 1) % n];
    if (!a.out || !b.in) continue;
    const ab = sub(b, a);
    const l = Math.hypot(ab.x, ab.y);
    if (l < 1e-9) continue;
    const d1 = Math.abs(ab.x * (a.y - a.out.y) - ab.y * (a.x - a.out.x)) / l;
    const d2 = Math.abs(ab.x * (a.y - b.in.y) - ab.y * (a.x - b.in.x)) / l;
    if (d1 < opts.error * 0.15 && d2 < opts.error * 0.15) {
      a.out = null;
      b.in = null;
    }
  }
  for (const node of nodes) {
    if (!node.in && !node.out) node.type = "corner";
  }
  return nodes;
}

export function fitContour(points: Point[], closed: boolean, opts: FitOptions): Contour {
  return { id: uid(), closed, nodes: fitPolyline(points, closed, opts) };
}
