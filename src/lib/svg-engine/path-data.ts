import type { Contour, PathNode, Point } from "@/types/font";
import { uid } from "@/lib/font-engine/geometry";

const fmt = (v: number) => {
  const r = Math.round(v * 100) / 100;
  return Object.is(r, -0) ? "0" : String(r);
};

/** Serialize contours to SVG path data in the contours' own coordinate space. */
export function contoursToPathD(contours: Contour[]): string {
  const parts: string[] = [];
  for (const c of contours) {
    const n = c.nodes;
    if (n.length === 0) continue;
    parts.push(`M${fmt(n[0].x)} ${fmt(n[0].y)}`);
    const segs = c.closed ? n.length : n.length - 1;
    for (let i = 0; i < segs; i++) {
      const a = n[i];
      const b = n[(i + 1) % n.length];
      if (!a.out && !b.in) {
        if (c.closed && i === n.length - 1) continue; // implicit close
        parts.push(`L${fmt(b.x)} ${fmt(b.y)}`);
      } else {
        const c1 = a.out ?? a;
        const c2 = b.in ?? b;
        parts.push(`C${fmt(c1.x)} ${fmt(c1.y)} ${fmt(c2.x)} ${fmt(c2.y)} ${fmt(b.x)} ${fmt(b.y)}`);
      }
    }
    if (c.closed) parts.push("Z");
  }
  return parts.join("");
}

/* ------------------------------------------------------------------ */
/* SVG path data parser                                                */
/* ------------------------------------------------------------------ */

const CMD_RE = /([MmLlHhVvCcSsQqTtAaZz])|([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;

type Token = string | number;

function tokenize(d: string): Token[] {
  const tokens: Token[] = [];
  let m: RegExpExecArray | null;
  CMD_RE.lastIndex = 0;
  while ((m = CMD_RE.exec(d))) {
    if (m[1]) tokens.push(m[1]);
    else tokens.push(parseFloat(m[2]));
  }
  return tokens;
}

/** Parse arc flags which may be written without separators, e.g. "a1 1 0 01 10 10". */
function tokenizeWithFlags(d: string): Token[] {
  // expand compact flag syntax inside arc commands before tokenizing
  return tokenize(
    d.replace(/([Aa])([^MmLlHhVvCcSsQqTtAaZz]*)/g, (_, cmd: string, body: string) => {
      const nums: string[] = [];
      const re = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
      let idx = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(body))) {
        const pos = idx % 7;
        if ((pos === 3 || pos === 4) && m[0].length > 1 && /^[01]/.test(m[0])) {
          // flag glued to next number
          nums.push(m[0][0]);
          re.lastIndex = m.index + 1;
        } else nums.push(m[0]);
        idx++;
      }
      return `${cmd} ${nums.join(" ")} `;
    }),
  );
}

class Builder {
  contours: Contour[] = [];
  cur: Contour | null = null;
  start(p: Point) {
    this.finish();
    this.cur = { id: uid(), closed: false, nodes: [{ x: p.x, y: p.y, type: "corner", in: null, out: null }] };
  }
  last(): PathNode {
    return this.cur!.nodes[this.cur!.nodes.length - 1];
  }
  lineTo(p: Point) {
    if (!this.cur) this.start({ x: 0, y: 0 });
    this.cur!.nodes.push({ x: p.x, y: p.y, type: "corner", in: null, out: null });
  }
  cubicTo(c1: Point, c2: Point, p: Point) {
    if (!this.cur) this.start({ x: 0, y: 0 });
    this.last().out = { ...c1 };
    this.cur!.nodes.push({ x: p.x, y: p.y, type: "corner", in: { ...c2 }, out: null });
  }
  close() {
    if (!this.cur) return;
    const nodes = this.cur.nodes;
    if (nodes.length > 1) {
      const f = nodes[0];
      const l = nodes[nodes.length - 1];
      if (Math.abs(f.x - l.x) < 1e-6 && Math.abs(f.y - l.y) < 1e-6) {
        f.in = l.in;
        nodes.pop();
      }
    }
    this.cur.closed = true;
    const startPt = { x: nodes[0].x, y: nodes[0].y };
    this.finish();
    return startPt;
  }
  finish() {
    if (this.cur && this.cur.nodes.length > 0) {
      markSmoothNodes(this.cur);
      this.contours.push(this.cur);
    }
    this.cur = null;
  }
}

/** Flag nodes whose handles are collinear as smooth. */
export function markSmoothNodes(c: Contour) {
  const n = c.nodes.length;
  for (let i = 0; i < n; i++) {
    const node = c.nodes[i];
    if (!c.closed && (i === 0 || i === n - 1)) continue;
    const prev = c.nodes[(i - 1 + n) % n];
    const next = c.nodes[(i + 1) % n];
    const a = node.in ?? prev;
    const b = node.out ?? next;
    if (!node.in && !node.out) continue;
    const v1x = node.x - a.x;
    const v1y = node.y - a.y;
    const v2x = b.x - node.x;
    const v2y = b.y - node.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-6 || l2 < 1e-6) continue;
    const crossN = (v1x * v2y - v1y * v2x) / (l1 * l2);
    const dotN = (v1x * v2x + v1y * v2y) / (l1 * l2);
    if (Math.abs(crossN) < 0.02 && dotN > 0) node.type = "smooth";
  }
}

export function arcToCubics(
  x1: number, y1: number, rx: number, ry: number, phiDeg: number,
  largeArc: boolean, sweep: boolean, x2: number, y2: number,
): [Point, Point, Point][] {
  if (rx === 0 || ry === 0) return [[{ x: x1, y: y1 }, { x: x2, y: y2 }, { x: x2, y: y2 }]];
  const phi = (phiDeg * Math.PI) / 180;
  const cosP = Math.cos(phi);
  const sinP = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cosP * dx + sinP * dy;
  const y1p = -sinP * dx + cosP * dy;
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let coef = Math.sqrt(Math.max(0, num / den));
  if (largeArc === sweep) coef = -coef;
  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;
  const cx = cosP * cxp - sinP * cyp + (x1 + x2) / 2;
  const cy = sinP * cxp + cosP * cyp + (y1 + y2) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dTheta = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dTheta > 0) dTheta -= 2 * Math.PI;
  else if (sweep && dTheta < 0) dTheta += 2 * Math.PI;
  const segs = Math.max(1, Math.ceil(Math.abs(dTheta) / (Math.PI / 2) - 1e-7));
  const delta = dTheta / segs;
  const t = (4 / 3) * Math.tan(delta / 4);
  const out: [Point, Point, Point][] = [];
  let th = theta1;
  const map = (x: number, y: number): Point => ({
    x: cosP * rx * x - sinP * ry * y + cx,
    y: sinP * rx * x + cosP * ry * y + cy,
  });
  for (let i = 0; i < segs; i++) {
    const c1 = Math.cos(th);
    const s1 = Math.sin(th);
    const th2 = th + delta;
    const c2 = Math.cos(th2);
    const s2 = Math.sin(th2);
    out.push([map(c1 - t * s1, s1 + t * c1), map(c2 + t * s2, s2 - t * c2), map(c2, s2)]);
    th = th2;
  }
  // snap the end point exactly
  out[out.length - 1][2] = { x: x2, y: y2 };
  return out;
}

/**
 * Parse SVG path data into contours. Supports the full SVG 1.1 path grammar
 * (absolute/relative M L H V C S Q T A Z). Quadratic segments are elevated to
 * cubics exactly.
 */
export function parsePathData(d: string): Contour[] {
  const tokens = tokenizeWithFlags(d);
  const b = new Builder();
  let i = 0;
  let cmd = "";
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lastC2: Point | null = null; // for S
  let lastQ: Point | null = null; // for T
  const num = () => {
    const t = tokens[i++];
    if (typeof t !== "number") throw new Error("Malformed path data");
    return t;
  };
  while (i < tokens.length) {
    const t = tokens[i];
    if (typeof t === "string") {
      cmd = t;
      i++;
    } else if (!cmd) throw new Error("Path data must start with a command");
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    switch (C) {
      case "M": {
        const x = num() + (rel ? cx : 0);
        const y = num() + (rel ? cy : 0);
        b.start({ x, y });
        cx = sx = x;
        cy = sy = y;
        cmd = rel ? "l" : "L";
        lastC2 = lastQ = null;
        break;
      }
      case "L": {
        const x = num() + (rel ? cx : 0);
        const y = num() + (rel ? cy : 0);
        b.lineTo({ x, y });
        cx = x;
        cy = y;
        lastC2 = lastQ = null;
        break;
      }
      case "H": {
        const x = num() + (rel ? cx : 0);
        b.lineTo({ x, y: cy });
        cx = x;
        lastC2 = lastQ = null;
        break;
      }
      case "V": {
        const y = num() + (rel ? cy : 0);
        b.lineTo({ x: cx, y });
        cy = y;
        lastC2 = lastQ = null;
        break;
      }
      case "C": {
        const ox = rel ? cx : 0;
        const oy = rel ? cy : 0;
        const c1 = { x: num() + ox, y: num() + oy };
        const c2 = { x: num() + ox, y: num() + oy };
        const p = { x: num() + ox, y: num() + oy };
        b.cubicTo(c1, c2, p);
        cx = p.x;
        cy = p.y;
        lastC2 = c2;
        lastQ = null;
        break;
      }
      case "S": {
        const ox = rel ? cx : 0;
        const oy = rel ? cy : 0;
        const c1 = lastC2 ? { x: 2 * cx - lastC2.x, y: 2 * cy - lastC2.y } : { x: cx, y: cy };
        const c2 = { x: num() + ox, y: num() + oy };
        const p = { x: num() + ox, y: num() + oy };
        b.cubicTo(c1, c2, p);
        cx = p.x;
        cy = p.y;
        lastC2 = c2;
        lastQ = null;
        break;
      }
      case "Q":
      case "T": {
        const ox = rel ? cx : 0;
        const oy = rel ? cy : 0;
        const q: Point =
          C === "Q"
            ? { x: num() + ox, y: num() + oy }
            : lastQ
              ? { x: 2 * cx - lastQ.x, y: 2 * cy - lastQ.y }
              : { x: cx, y: cy };
        const p = { x: num() + ox, y: num() + oy };
        const c1 = { x: cx + (2 / 3) * (q.x - cx), y: cy + (2 / 3) * (q.y - cy) };
        const c2 = { x: p.x + (2 / 3) * (q.x - p.x), y: p.y + (2 / 3) * (q.y - p.y) };
        b.cubicTo(c1, c2, p);
        cx = p.x;
        cy = p.y;
        lastQ = q;
        lastC2 = null;
        break;
      }
      case "A": {
        const rx = num();
        const ry = num();
        const rot = num();
        const large = num() !== 0;
        const sweep = num() !== 0;
        const x = num() + (rel ? cx : 0);
        const y = num() + (rel ? cy : 0);
        for (const [c1, c2, p] of arcToCubics(cx, cy, rx, ry, rot, large, sweep, x, y)) b.cubicTo(c1, c2, p);
        cx = x;
        cy = y;
        lastC2 = lastQ = null;
        break;
      }
      case "Z": {
        const s = b.close();
        cx = s?.x ?? sx;
        cy = s?.y ?? sy;
        lastC2 = lastQ = null;
        // a command following Z without M starts a new subpath at the same point
        if (i < tokens.length && typeof tokens[i] === "string" && !/[Mm]/.test(tokens[i] as string)) {
          b.start({ x: cx, y: cy });
        }
        cmd = "";
        break;
      }
      default:
        throw new Error(`Unsupported path command ${cmd}`);
    }
  }
  b.finish();
  // drop single-point contours
  return b.contours.filter((c) => c.nodes.length > 1);
}
