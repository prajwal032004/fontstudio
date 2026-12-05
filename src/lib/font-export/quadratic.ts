import type { Contour, Point } from "@/types/font";
import { segments, splitCubic } from "@/lib/font-engine/geometry";

export interface TTPoint {
  x: number;
  y: number;
  on: boolean;
}

/**
 * Approximate a cubic Bézier with quadratic segments within `tolerance`.
 * The single‑quad error is bounded by √3/36·|p3 − 3c2 + 3c1 − p0| and falls
 * with the cube of the number of equal subdivisions, which lets us pick the
 * subdivision count directly.
 */
export function cubicToQuadratics(p0: Point, c1: Point, c2: Point, p3: Point, tolerance: number): [Point, Point][] {
  const dx = p3.x - 3 * c2.x + 3 * c1.x - p0.x;
  const dy = p3.y - 3 * c2.y + 3 * c1.y - p0.y;
  const err = (Math.sqrt(3) / 36) * Math.hypot(dx, dy);
  const n = Math.max(1, Math.min(64, Math.ceil(Math.cbrt(err / Math.max(tolerance, 1e-3)))));
  const out: [Point, Point][] = [];
  let rest: [Point, Point, Point, Point] = [p0, c1, c2, p3];
  for (let i = 0; i < n; i++) {
    let piece: [Point, Point, Point, Point];
    if (i === n - 1) piece = rest;
    else {
      const { left, right } = splitCubic(rest[0], rest[1], rest[2], rest[3], 1 / (n - i));
      piece = left;
      rest = right;
    }
    const [a, b, c, d] = piece;
    const q = {
      x: (3 * (b.x + c.x) - a.x - d.x) / 4,
      y: (3 * (b.y + c.y) - a.y - d.y) / 4,
    };
    out.push([q, d]);
  }
  return out;
}

/**
 * Convert a cubic contour into TrueType on/off‑curve points with integer
 * coordinates. Redundant on‑curve points that lie exactly midway between two
 * off‑curve points are removed (they are implied by the format).
 */
export function contourToTrueType(c: Contour, tolerance = 1): TTPoint[] {
  if (c.nodes.length === 0) return [];
  const pts: TTPoint[] = [];
  const r = (v: number) => Math.round(v);
  const closed: Contour = { ...c, closed: true };
  pts.push({ x: r(c.nodes[0].x), y: r(c.nodes[0].y), on: true });
  const segs = segments(closed);
  segs.forEach((s, idx) => {
    const isLast = idx === segs.length - 1;
    if (s.line) {
      if (!isLast) pts.push({ x: r(s.p3.x), y: r(s.p3.y), on: true });
      return;
    }
    const quads = cubicToQuadratics(s.p0, s.c1, s.c2, s.p3, tolerance);
    quads.forEach(([q, e], qi) => {
      pts.push({ x: r(q.x), y: r(q.y), on: false });
      if (!(isLast && qi === quads.length - 1)) pts.push({ x: r(e.x), y: r(e.y), on: true });
    });
  });
  // remove consecutive duplicate on-curve points
  const dedup: TTPoint[] = [];
  for (const p of pts) {
    const prev = dedup[dedup.length - 1];
    if (prev && prev.on && p.on && prev.x === p.x && prev.y === p.y) continue;
    dedup.push(p);
  }
  while (dedup.length > 1) {
    const f = dedup[0];
    const l = dedup[dedup.length - 1];
    if (f.on && l.on && f.x === l.x && f.y === l.y) dedup.pop();
    else break;
  }
  // drop implied on-curve points
  const n = dedup.length;
  if (n < 4) return dedup;
  const keep = dedup.map(() => true);
  for (let i = 0; i < n; i++) {
    const p = dedup[i];
    if (!p.on) continue;
    const a = dedup[(i - 1 + n) % n];
    const b = dedup[(i + 1) % n];
    if (!a.on && !b.on && a.x + b.x === 2 * p.x && a.y + b.y === 2 * p.y) keep[i] = false;
  }
  const result = dedup.filter((_, i) => keep[i]);
  // TrueType contours should start with an on-curve point when possible
  const firstOn = result.findIndex((p) => p.on);
  if (firstOn > 0) return [...result.slice(firstOn), ...result.slice(0, firstOn)];
  return result;
}
