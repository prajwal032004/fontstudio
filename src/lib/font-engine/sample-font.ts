/**
 * Procedural sample typeface ("Studio Geometric").
 *
 * Each glyph is described by centre‑line skeleton strokes (lines, polylines,
 * arcs, dots). Skeletons are expanded with the same stroke→outline pipeline
 * used by the freehand brush and fitted with Bézier curves, so the sample
 * projects contain real, editable outlines.
 */
import type { FontProject, Glyph, Point } from "@/types/font";
import { expandStroke, multiPolygonToContours, unionPolygons, type StrokePoint } from "./boolean";
import { glyphNameFor } from "./charsets";
import { uid } from "./geometry";
import { createProject } from "./project";

type Stroke = { pts: Point[]; dot?: number };

interface Ctx {
  r: number;
  b: number; // baseline centre-line
  c: number; // cap height centre-line
  x: number; // x-height centre-line
  a: number; // ascender centre-line
  d: number; // descender centre-line
}

interface GlyphSkeleton {
  w: number;
  strokes: Stroke[];
  round?: boolean;
}

const line = (x1: number, y1: number, x2: number, y2: number): Stroke => ({ pts: [{ x: x1, y: y1 }, { x: x2, y: y2 }] });
const poly = (...xy: number[]): Stroke => {
  const pts: Point[] = [];
  for (let i = 0; i < xy.length; i += 2) pts.push({ x: xy[i], y: xy[i + 1] });
  return { pts };
};
function arcPts(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number): Point[] {
  const steps = Math.max(4, Math.ceil(Math.abs(a1 - a0) / 4));
  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
    pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  return pts;
}
const arc = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number): Stroke => ({
  pts: arcPts(cx, cy, rx, ry, a0, a1),
});
const ellipse = (cx: number, cy: number, rx: number, ry: number): Stroke => ({
  pts: arcPts(cx, cy, rx, ry, 0, 360),
});
/** concatenate pieces into one continuous stroke */
const join = (...parts: Stroke[]): Stroke => ({ pts: parts.flatMap((p) => p.pts) });
const dot = (x: number, y: number, scale = 1.2): Stroke => ({ pts: [{ x, y }], dot: scale });

function skeletons(k: Ctx): Record<string, GlyphSkeleton> {
  const { r, b, c, x, a, d } = k;
  const H = c - b;
  const h = x - b;
  const mid = b + H * 0.5;
  const mx = b + h / 2;
  const S: Record<string, GlyphSkeleton> = {};

  // ---------------- Uppercase ----------------
  {
    const W = 540;
    const cy = b + H * 0.3;
    const cxl = (W / 2) * ((cy - b) / H);
    S.A = { w: W, strokes: [poly(0, b, W / 2, c, W, b), line(cxl, cy, W - cxl, cy)] };
  }
  {
    const W = 450;
    const m = b + H * 0.53;
    const R1 = (c - m) / 2;
    const R2 = (m - b) / 2;
    const Wt = W * 0.92;
    S.B = {
      w: W,
      strokes: [
        line(0, b, 0, c),
        join(line(0, c, Wt - R1, c), arc(Wt - R1, c - R1, R1, R1, 90, -90), line(Wt - R1, m, 0, m)),
        join(line(0, m, W - R2, m), arc(W - R2, m - R2, R2, R2, 90, -90), line(W - R2, b, 0, b)),
      ],
    };
  }
  S.C = { w: 540, round: true, strokes: [arc(270, mid, 270, H / 2, 45, 315)] };
  {
    const W = 530;
    const x0 = W * 0.38;
    S.D = {
      w: W,
      strokes: [line(0, b, 0, c), join(line(0, c, x0, c), arc(x0, mid, W - x0, H / 2, 90, -90), line(x0, b, 0, b))],
    };
  }
  S.E = { w: 420, strokes: [poly(420, c, 0, c, 0, b, 420, b), line(0, mid, 360, mid)] };
  S.F = { w: 400, strokes: [poly(400, c, 0, c, 0, b), line(0, mid, 340, mid)] };
  S.G = {
    w: 560,
    round: true,
    strokes: [join(arc(280, mid, 280, H / 2, 42, 360), line(560, mid, 330, mid))],
  };
  S.H = { w: 500, strokes: [line(0, b, 0, c), line(500, b, 500, c), line(0, mid, 500, mid)] };
  S.I = { w: 0, strokes: [line(0, b, 0, c)] };
  {
    const W = 380;
    const R = W / 2;
    S.J = { w: W, strokes: [join(line(W, c, W, b + R), arc(W / 2, b + R, R, R, 0, -180))] };
  }
  {
    const W = 470;
    const ay = b + H * 0.4;
    const t = 0.6;
    const jx = W - t * W;
    const jy = c - t * (c - ay);
    S.K = { w: W, strokes: [line(0, b, 0, c), line(W, c, 0, ay), line(jx, jy, W, b)] };
  }
  S.L = { w: 400, strokes: [poly(0, c, 0, b, 400, b)] };
  S.M = { w: 620, strokes: [poly(0, b, 0, c, 310, b + H * 0.25, 620, c, 620, b)] };
  S.N = { w: 500, strokes: [poly(0, b, 0, c, 500, b, 500, c)] };
  S.O = { w: 600, round: true, strokes: [ellipse(300, mid, 300, H / 2)] };
  {
    const W = 450;
    const m2 = b + H * 0.42;
    const R = (c - m2) / 2;
    const x0 = W - R;
    S.P = { w: W, strokes: [line(0, b, 0, c), join(line(0, c, x0, c), arc(x0, c - R, R, R, 90, -90), line(x0, m2, 0, m2))] };
    S.R = {
      w: W + 20,
      strokes: [
        line(0, b, 0, c),
        join(line(0, c, x0, c), arc(x0, c - R, R, R, 90, -90), line(x0, m2, 0, m2)),
        line(x0 * 0.85, m2, W + 20, b),
      ],
    };
  }
  S.Q = { w: 600, round: true, strokes: [ellipse(300, mid, 300, H / 2), line(370, b + H * 0.22, 610, b - H * 0.06)] };
  {
    const W = 460;
    const R = H / 4;
    S.S = { w: W, strokes: [join(arc(W / 2, c - R, W / 2, R, 25, 270), arc(W / 2, b + R, W / 2, R, 90, -155))] };
  }
  S.T = { w: 480, strokes: [line(0, c, 480, c), line(240, c, 240, b)] };
  {
    const W = 500;
    const R = W * 0.45;
    S.U = { w: W, strokes: [join(line(0, c, 0, b + R), arc(W / 2, b + R, W / 2, R, 180, 360), line(W, b + R, W, c))] };
  }
  S.V = { w: 540, strokes: [poly(0, c, 270, b, 540, c)] };
  S.W = { w: 780, strokes: [poly(0, c, 195, b, 390, c, 585, b, 780, c)] };
  S.X = { w: 500, strokes: [line(0, c, 500, b), line(0, b, 500, c)] };
  S.Y = { w: 520, strokes: [line(0, c, 260, mid), poly(520, c, 260, mid, 260, b)] };
  S.Z = { w: 460, strokes: [poly(0, c, 460, c, 0, b, 460, b)] };

  // ---------------- Lowercase ----------------
  const bowl = (cx: number, rx: number) => ellipse(cx, mx, rx, h / 2);
  S.a = { w: 440, strokes: [bowl(220, 220), line(440, x, 440, b)] };
  S.b = { w: 440, strokes: [line(0, a, 0, b), bowl(220, 220)] };
  S.c = { w: 420, round: true, strokes: [arc(210, mx, 210, h / 2, 45, 315)] };
  S.d = { w: 440, strokes: [line(440, a, 440, b), bowl(220, 220)] };
  S.e = { w: 440, round: true, strokes: [join(line(0, mx, 440, mx), arc(220, mx, 220, h / 2, 0, 320))] };
  {
    const sx = 110;
    const R = 120;
    S.f = { w: 300, strokes: [join(line(sx, b, sx, a - R), arc(sx + R, a - R, R, R, 180, 55)), line(0, x, 260, x)] };
  }
  {
    const R = 170;
    S.g = { w: 440, strokes: [bowl(220, 220), join(line(440, x, 440, d + R), arc(220, d + R, 220, R, 0, -160))] };
  }
  {
    const W = 420;
    const R = W / 2;
    S.h = { w: W, strokes: [line(0, a, 0, b), join(arc(R, x - R, R, R, 180, 0), line(W, x - R, W, b))] };
    S.n = { w: W, strokes: [line(0, x, 0, b), join(arc(R, x - R, R, R, 180, 0), line(W, x - R, W, b))] };
  }
  const dotY = x + Math.max((a - x) * 0.72, 2.6 * r);
  S.i = { w: 0, strokes: [line(0, x, 0, b), dot(0, dotY, 1.15)] };
  {
    const W = 200;
    const R = 140;
    S.j = { w: W, strokes: [join(line(W, x, W, d + R), arc(W - R, d + R, R, R, 0, -150)), dot(W, dotY, 1.15)] };
  }
  {
    const W = 400;
    const ay = b + h * 0.38;
    const t = 0.6;
    S.k = { w: W, strokes: [line(0, a, 0, b), line(W, x, 0, ay), line(W - t * W, x - t * (x - ay), W, b)] };
  }
  S.l = { w: 0, strokes: [line(0, a, 0, b)] };
  {
    const W = 660;
    const R = W / 4;
    S.m = {
      w: W,
      strokes: [
        line(0, x, 0, b),
        join(arc(R, x - R, R, R, 180, 0), line(W / 2, x - R, W / 2, b)),
        join(arc(3 * R, x - R, R, R, 180, 0), line(W, x - R, W, b)),
      ],
    };
  }
  S.o = { w: 460, round: true, strokes: [bowl(230, 230)] };
  S.p = { w: 440, strokes: [line(0, x, 0, d), bowl(220, 220)] };
  S.q = { w: 440, strokes: [line(440, x, 440, d), bowl(220, 220)] };
  S.r = { w: 270, strokes: [line(0, x, 0, b), arc(150, x - h * 0.45, 150, h * 0.45, 180, 70)] };
  {
    const W = 380;
    const R = h / 4;
    S.s = { w: W, round: true, strokes: [join(arc(W / 2, x - R, W / 2, R, 25, 270), arc(W / 2, b + R, W / 2, R, 90, -155))] };
  }
  {
    const sx = 100;
    const R = 110;
    S.t = { w: 300, strokes: [join(line(sx, b + (a - b) * 0.88, sx, b + R), arc(sx + R, b + R, R, R, 180, 300)), line(0, x, 270, x)] };
  }
  {
    const W = 420;
    const R = W / 2;
    S.u = { w: W, strokes: [line(W, x, W, b), join(line(0, x, 0, b + R), arc(R, b + R, R, R, 180, 360))] };
  }
  S.v = { w: 440, strokes: [poly(0, x, 220, b, 440, x)] };
  S.w = { w: 680, strokes: [poly(0, x, 170, b, 340, x, 510, b, 680, x)] };
  S.x = { w: 420, strokes: [line(0, x, 420, b), line(0, b, 420, x)] };
  {
    const W = 440;
    const yx = W / 2 - (W / 2) * ((b - d) / (x - b));
    S.y = { w: W, strokes: [line(0, x, W / 2, b), line(W, x, yx, d)] };
  }
  S.z = { w: 400, strokes: [poly(0, x, 400, x, 0, b, 400, b)] };

  // ---------------- Figures ----------------
  S.zero = { w: 480, round: true, strokes: [ellipse(240, mid, 240, H / 2)] };
  S.one = { w: 180, strokes: [poly(0, c - H * 0.22, 180, c, 180, b)] };
  {
    const W = 440;
    const R = H * 0.27;
    const end = arcPts(W / 2, c - R, W / 2, R, 160, -35);
    S.two = { w: W, strokes: [join({ pts: end }, poly(0, b, W, b))] };
  }
  {
    const W = 420;
    const R = H / 4;
    S.three = { w: W, strokes: [join(arc(W / 2, c - R, W / 2, R, 150, -90), arc(W / 2, b + R, W / 2, R, 90, -150))] };
  }
  S.four = { w: 460, strokes: [poly(345, b, 345, c, 0, b + H * 0.3, 460, b + H * 0.3)] };
  {
    const W = 440;
    const R = H * 0.3;
    const start = arcPts(W / 2, b + R, W / 2, R, 145, -145);
    S.five = { w: W, strokes: [join(poly(W * 0.92, c, W * 0.07, c), { pts: start })] };
  }
  {
    const W = 450;
    const R = H * 0.3;
    S.six = { w: W, round: true, strokes: [ellipse(W / 2, b + R, W / 2, R), arc(W * 0.66, b + R, W * 0.66, c - b - R, 180, 72)] };
    S.nine = { w: W, round: true, strokes: [ellipse(W / 2, c - R, W / 2, R), arc(W * 0.34, c - R, W * 0.66, c - b - R, 0, -108)] };
  }
  S.seven = { w: 440, strokes: [poly(0, c, 440, c, 130, b)] };
  {
    const W = 450;
    const R1 = H * 0.23;
    const R2 = H * 0.27;
    S.eight = { w: W, round: true, strokes: [ellipse(W / 2, c - R1, W * 0.43, R1), ellipse(W / 2, b + R2, W / 2, R2)] };
  }

  // ---------------- Punctuation & symbols ----------------
  const dotR = 1.2;
  const dotC = r * dotR;
  S.period = { w: 0, strokes: [dot(0, dotC - r + b, dotR)] };
  S.comma = { w: 0, strokes: [dot(0, dotC - r + b, dotR), line(0, b, -r * 0.7, b - r * 2.6)] };
  S.colon = { w: 0, strokes: [dot(0, dotC - r + b, dotR), dot(0, x - dotC + r, dotR)] };
  S.semicolon = { w: 0, strokes: [dot(0, dotC - r + b, dotR), line(0, b, -r * 0.7, b - r * 2.6), dot(0, x - dotC + r, dotR)] };
  S.exclam = { w: 0, strokes: [line(0, c, 0, b + H * 0.32), dot(0, dotC - r + b, dotR)] };
  {
    const W = 380;
    const R = H * 0.24;
    S.question = {
      w: W,
      strokes: [join(arc(W / 2, c - R, W / 2, R, 160, -90), line(W / 2, c - 2 * R, W / 2, b + H * 0.3)), dot(W / 2, dotC - r + b, dotR)],
    };
  }
  S.hyphen = { w: 260, strokes: [line(0, mx + r * 0.2, 260, mx + r * 0.2)] };
  S.endash = { w: 460, strokes: [line(0, mx + r * 0.2, 460, mx + r * 0.2)] };
  S.underscore = { w: 500, strokes: [line(0, d * 0.45, 500, d * 0.45)] };
  S.quotesingle = { w: 0, strokes: [line(0, c, 0, c - H * 0.28)] };
  S.quotedbl = { w: 170, strokes: [line(0, c, 0, c - H * 0.28), line(170, c, 170, c - H * 0.28)] };
  {
    const rx = 300;
    const cy = (a + d) / 2;
    const ry = (a - d) / 2 / Math.sin((70 * Math.PI) / 180);
    S.parenleft = { w: rx * 0.658, round: true, strokes: [arc(rx, cy, rx, ry, 110, 250)] };
    S.parenright = { w: rx * 0.658, round: true, strokes: [arc(rx * 0.658 - rx, cy, rx, ry, 70, -70)] };
  }
  S.bracketleft = { w: 160, strokes: [poly(160, a, 0, a, 0, d, 160, d)] };
  S.bracketright = { w: 160, strokes: [poly(0, a, 160, a, 160, d, 0, d)] };
  S.slash = { w: 320, strokes: [line(0, b - H * 0.08, 320, c + H * 0.04)] };
  S.backslash = { w: 320, strokes: [line(0, c + H * 0.04, 320, b - H * 0.08)] };
  S.bar = { w: 0, strokes: [line(0, a, 0, d)] };
  const my = mx + r * 0.2;
  S.plus = { w: 420, strokes: [line(210, my - 210, 210, my + 210), line(0, my, 420, my)] };
  S.minus = { w: 420, strokes: [line(0, my, 420, my)] };
  S.equal = { w: 420, strokes: [line(0, my + H * 0.13, 420, my + H * 0.13), line(0, my - H * 0.13, 420, my - H * 0.13)] };
  S.less = { w: 380, strokes: [poly(380, my + H * 0.26, 0, my, 380, my - H * 0.26)] };
  S.greater = { w: 380, strokes: [poly(0, my + H * 0.26, 380, my, 0, my - H * 0.26)] };
  S.multiply = { w: 340, strokes: [line(0, my - 170, 340, my + 170), line(0, my + 170, 340, my - 170)] };
  {
    const cx = H * 0.16;
    const cy = c - H * 0.17;
    const R = H * 0.16;
    const ray = (deg: number) => line(cx, cy, cx + Math.cos((deg * Math.PI) / 180) * R, cy + Math.sin((deg * Math.PI) / 180) * R);
    S.asterisk = { w: cx * 2, strokes: [ray(90), ray(162), ray(234), ray(306), ray(18)] };
  }
  {
    const W = 460;
    const R = H / 4;
    S.dollar = {
      w: W,
      strokes: [join(arc(W / 2, c - R, W / 2, R, 25, 270), arc(W / 2, b + R, W / 2, R, 90, -155)), line(W / 2, c + H * 0.1, W / 2, b - H * 0.1)],
    };
  }
  {
    const W = 560;
    const R = H * 0.17;
    S.percent = {
      w: W,
      round: true,
      strokes: [ellipse(R, c - R, R, R), ellipse(W - R, b + R, R, R), line(W * 0.88, c, W * 0.12, b)],
    };
  }
  S.numbersign = {
    w: 480,
    strokes: [line(150, b, 190, c), line(310, b, 350, c), line(0, b + H * 0.33, 480, b + H * 0.33), line(20, b + H * 0.67, 500, b + H * 0.67)],
  };
  return S;
}

export const SAMPLE_KERNING: [string, string, number][] = [
  ["A", "V", -70], ["A", "W", -45], ["A", "Y", -70], ["A", "T", -60], ["A", "v", -40],
  ["L", "T", -80], ["L", "V", -80], ["L", "Y", -80], ["L", "W", -50],
  ["T", "o", -80], ["T", "a", -80], ["T", "e", -80], ["T", "r", -50], ["T", "y", -50], ["T", "A", -60],
  ["T", "comma", -80], ["T", "period", -80],
  ["V", "a", -50], ["V", "o", -50], ["V", "e", -50], ["V", "A", -70],
  ["W", "a", -30], ["W", "o", -30], ["W", "A", -45],
  ["Y", "a", -70], ["Y", "o", -70], ["Y", "A", -70],
  ["F", "A", -50], ["F", "comma", -90], ["F", "period", -90],
  ["P", "A", -50], ["P", "comma", -100], ["P", "period", -100],
  ["r", "comma", -50], ["r", "period", -50], ["y", "period", -40], ["v", "period", -40],
];

export interface SampleSpec {
  key: string;
  familyName: string;
  style: "Regular" | "Bold";
  weight: number;
  strokeWidth: number;
  description: string;
}

export const SAMPLE_SPECS: SampleSpec[] = [
  {
    key: "geometric-regular",
    familyName: "Studio Geometric",
    style: "Regular",
    weight: 400,
    strokeWidth: 80,
    description: "Monoline geometric sans built from expanded skeleton strokes. Includes A–Z, a–z, figures, punctuation and kerning.",
  },
  {
    key: "geometric-bold",
    familyName: "Studio Geometric",
    style: "Bold",
    weight: 700,
    strokeWidth: 140,
    description: "Bold companion of Studio Geometric — same skeletons expanded with a heavier stroke.",
  },
];

/** Generate a complete sample project. Takes a moment: every glyph goes through boolean union and curve fitting. */
export function buildSampleProject(spec: SampleSpec): FontProject {
  const p = createProject({
    familyName: spec.familyName,
    style: spec.style,
    weight: spec.weight,
    category: "Sans Serif",
    unitsPerEm: 1000,
    charset: "basic",
    description: spec.description,
  });
  p.info.designer = "Font Studio sample generator";
  p.info.copyright = `Copyright (c) ${new Date().getFullYear()} Font Studio contributors`;
  const r = spec.strokeWidth / 2;
  const m = p.metrics;
  const k: Ctx = { r, b: r, c: m.capHeight - r, x: m.xHeight - r, a: m.ascender - r * 0.6, d: m.descender + r };
  const sk = skeletons(k);
  const sb = 55;
  const extra = [0x2212, 0xd7, 0x2013];
  for (const cp of extra) {
    const name = glyphNameFor(cp);
    if (!p.glyphs[name]) {
      p.glyphs[name] = { ...p.glyphs[".notdef"], id: name, name, unicode: cp, contours: [], edited: false };
      p.glyphOrder.push(name);
    }
  }
  for (const [name, def] of Object.entries(sk)) {
    const g: Glyph | undefined = p.glyphs[name];
    if (!g) continue;
    const pieces: StrokePoint[][] = def.strokes.map((s) =>
      s.pts.map((pt) => ({ x: pt.x, y: pt.y, r: s.dot ? r * s.dot : r })),
    );
    const contours = unionStrokes(pieces);
    const bearing = def.round ? sb * 0.7 : sb;
    // body spans [-r, w + r] (dots/tails can extend further; measured below)
    let minX = Infinity;
    let maxX = -Infinity;
    for (const c of contours) for (const n of c.nodes) {
      minX = Math.min(minX, n.x);
      maxX = Math.max(maxX, n.x);
    }
    const dx = bearing - minX;
    for (const c of contours) for (const n of c.nodes) {
      n.x += dx;
      if (n.in) n.in.x += dx;
      if (n.out) n.out.x += dx;
    }
    p.glyphs[name] = {
      ...g,
      contours,
      advanceWidth: Math.round(maxX - minX + bearing * 2),
      edited: true,
      source: "sample",
      updatedAt: Date.now(),
    };
  }
  const space = p.glyphs.space;
  if (space) space.advanceWidth = Math.round(260 + r);
  p.kerning = SAMPLE_KERNING.filter(([l, rr]) => p.glyphs[l] && p.glyphs[rr]).map(([l, rr, v]) => ({
    id: uid("k"),
    left: l,
    right: rr,
    value: Math.round(v * (1 + (spec.strokeWidth - 80) / 400)),
  }));
  return p;
}

/** Expand all strokes of a glyph and union them into one overlap-free outline. */
function unionStrokes(strokes: StrokePoint[][]) {
  const polys = strokes.filter((s) => s.length > 0).flatMap((s) => expandStroke(s));
  if (polys.length === 0) return [];
  return multiPolygonToContours(unionPolygons(polys), { error: 1.2, cornerAngle: 40 });
}
