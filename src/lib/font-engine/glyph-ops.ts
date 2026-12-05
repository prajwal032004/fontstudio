import type { Contour, FontProject, Glyph, KerningPair } from "@/types/font";
import { BELOW_MARKS, MARK_FALLBACKS, charDef } from "./charsets";
import {
  aroundM,
  cloneContour,
  contoursBBox,
  glyphBBox,
  isEmptyBBox,
  rotateM,
  scaleM,
  transformContour,
  translateM,
  type Matrix,
} from "./geometry";
import { glyphByUnicode, glyphStatus } from "./project";

export function touch(g: Glyph, patch: Partial<Glyph> = {}): Glyph {
  return { ...g, ...patch, edited: true, updatedAt: Date.now() };
}

export function sideBearings(g: Glyph) {
  const b = glyphBBox(g);
  if (isEmptyBBox(b)) return { lsb: 0, rsb: g.advanceWidth, bbox: null };
  return { lsb: b.xMin, rsb: g.advanceWidth - b.xMax, bbox: b };
}

export function translateContours(contours: Contour[], dx: number, dy: number): Contour[] {
  return contours.map((c) => transformContour(c, translateM(dx, dy)));
}

export function setLeftSideBearing(g: Glyph, lsb: number, keepRsb = true): Glyph {
  const { lsb: cur, bbox } = sideBearings(g);
  if (!bbox) return g;
  const dx = lsb - cur;
  return touch(g, {
    contours: translateContours(g.contours, dx, 0),
    advanceWidth: Math.max(0, Math.round(g.advanceWidth + (keepRsb ? dx : 0))),
  });
}

export function setRightSideBearing(g: Glyph, rsb: number): Glyph {
  const { bbox } = sideBearings(g);
  if (!bbox) return g;
  return touch(g, { advanceWidth: Math.max(0, Math.round(bbox.xMax + rsb)) });
}

export function fitSideBearings(g: Glyph, lsb: number, rsb: number): Glyph {
  const { bbox } = sideBearings(g);
  if (!bbox) return g;
  const dx = lsb - bbox.xMin;
  return touch(g, {
    contours: translateContours(g.contours, dx, 0),
    advanceWidth: Math.max(0, Math.round(bbox.xMax - bbox.xMin + lsb + rsb)),
  });
}

/** Center the outline inside the current advance width. */
export function centerGlyph(g: Glyph): Glyph {
  const { bbox } = sideBearings(g);
  if (!bbox) return g;
  const target = (g.advanceWidth - (bbox.xMax - bbox.xMin)) / 2;
  return touch(g, { contours: translateContours(g.contours, target - bbox.xMin, 0) });
}

export function transformContoursAround(
  contours: Contour[],
  kind: "flipH" | "flipV" | "rotate" | "scale",
  value = 0,
  valueY?: number,
): Contour[] {
  const b = contoursBBox(contours);
  if (isEmptyBBox(b)) return contours;
  const cx = (b.xMin + b.xMax) / 2;
  const cy = (b.yMin + b.yMax) / 2;
  let m: Matrix;
  switch (kind) {
    case "flipH":
      m = aroundM(scaleM(-1, 1), cx, cy);
      break;
    case "flipV":
      m = aroundM(scaleM(1, -1), cx, cy);
      break;
    case "rotate":
      m = aroundM(rotateM((value * Math.PI) / 180), cx, cy);
      break;
    case "scale":
      m = aroundM(scaleM(value, valueY ?? value), cx, cy);
      break;
  }
  return contours.map((c) => transformContour(c, m));
}

/** Apply a slant (skew) around the baseline, used for synthetic obliques. */
export function slantContours(contours: Contour[], angleDeg: number): Contour[] {
  const t = Math.tan((-angleDeg * Math.PI) / 180);
  const m: Matrix = [1, 0, t, 1, 0, 0];
  return contours.map((c) => transformContour(c, m));
}

/* ------------------------------------------------------------------ */
/* Accent composition                                                  */
/* ------------------------------------------------------------------ */

export interface ComposeResult {
  contours: Contour[];
  advanceWidth: number;
}

/**
 * Build an accented glyph from its base letter and spacing mark. The mark is
 * centred horizontally on the base outline. Marks are assumed to be drawn at
 * lowercase height; for capitals they are raised by (capHeight − xHeight).
 */
export function composeAccented(p: FontProject, cp: number): ComposeResult | { error: string } {
  const def = charDef(cp);
  if (!def?.decomp) return { error: "No decomposition is known for this character." };
  const [baseCp, markCp] = def.decomp;
  let base = glyphByUnicode(p, baseCp);
  if ((!base || base.contours.length === 0) && baseCp === 0x131) base = glyphByUnicode(p, 0x69);
  if (!base || glyphStatus(base) === "missing") {
    return { error: `Draw the base glyph “${String.fromCodePoint(baseCp)}” first.` };
  }
  let mark = glyphByUnicode(p, markCp);
  if ((!mark || mark.contours.length === 0) && MARK_FALLBACKS[markCp] != null) {
    mark = glyphByUnicode(p, MARK_FALLBACKS[markCp]);
  }
  if (!mark || mark.contours.length === 0) {
    return { error: `Draw the accent “${String.fromCodePoint(markCp)}” first.` };
  }
  const bb = contoursBBox(base.contours);
  const mb = contoursBBox(mark.contours);
  const isCap = baseCp >= 0x41 && baseCp <= 0x5a;
  const below = BELOW_MARKS.has(markCp);
  const dx = (bb.xMin + bb.xMax) / 2 - (mb.xMin + mb.xMax) / 2;
  let dy = 0;
  if (!below && isCap) dy = p.metrics.capHeight - p.metrics.xHeight;
  if (!below && !isCap && baseCp !== 0x131 && baseCp !== 0x69) {
    // ascender letters (d, t) need the accent above their top
    const overlap = bb.yMax + p.metrics.unitsPerEm * 0.04 - mb.yMin;
    if (overlap > 0 && bb.yMax > p.metrics.xHeight * 1.15) dy = overlap;
  }
  const contours = [
    ...base.contours.map((c) => cloneContour(c, true)),
    ...mark.contours.map((c) => transformContour(cloneContour(c, true), translateM(dx, dy))),
  ];
  return { contours, advanceWidth: base.advanceWidth };
}

/* ------------------------------------------------------------------ */
/* Project-wide operations                                             */
/* ------------------------------------------------------------------ */

/** Scale every outline, metric and kerning value by `factor` (UPM change). */
export function scaleProject(p: FontProject, newUpm: number): FontProject {
  const f = newUpm / p.metrics.unitsPerEm;
  const r = (v: number) => Math.round(v * f);
  const m = scaleM(f);
  const glyphs: Record<string, Glyph> = {};
  for (const [id, g] of Object.entries(p.glyphs)) {
    glyphs[id] = {
      ...g,
      advanceWidth: r(g.advanceWidth),
      contours: g.contours.map((c) => transformContour(c, m)),
      background: g.background
        ? { ...g.background, x: g.background.x * f, y: g.background.y * f, width: g.background.width * f, height: g.background.height * f }
        : g.background,
    };
  }
  return {
    ...p,
    metrics: {
      ...p.metrics,
      unitsPerEm: newUpm,
      ascender: r(p.metrics.ascender),
      descender: r(p.metrics.descender),
      capHeight: r(p.metrics.capHeight),
      xHeight: r(p.metrics.xHeight),
      lineGap: r(p.metrics.lineGap),
      defaultAdvanceWidth: r(p.metrics.defaultAdvanceWidth),
      defaultSideBearing: r(p.metrics.defaultSideBearing),
    },
    glyphs,
    kerning: p.kerning.map((k: KerningPair) => ({ ...k, value: r(k.value) })),
  };
}

/** Move every outline vertically so the drawing sits on a new baseline. */
export function shiftAllGlyphs(p: FontProject, dy: number): FontProject {
  const m = translateM(0, dy);
  const glyphs: Record<string, Glyph> = {};
  for (const [id, g] of Object.entries(p.glyphs)) {
    glyphs[id] =
      g.contours.length === 0
        ? g
        : {
            ...g,
            contours: g.contours.map((c) => transformContour(c, m)),
            background: g.background ? { ...g.background, y: g.background.y + dy } : g.background,
            updatedAt: Date.now(),
          };
  }
  return { ...p, glyphs };
}

