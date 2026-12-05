/**
 * Font compiler: converts a FontProject into a binary OpenType font.
 *
 *  - "ttf": TrueType outlines (glyf/loca) — cubic curves are converted to
 *           quadratic splines within a configurable tolerance.
 *  - "otf": PostScript/CFF outlines; the CFF table is produced by opentype.js,
 *           every other table by this module.
 *
 * Both flavours include kerning as a GPOS pair‑adjustment lookup ('kern'
 * feature) plus a legacy 'kern' table for older applications.
 */
import type { Contour, FontProject, Glyph } from "@/types/font";
import { removeOverlaps } from "@/lib/font-engine/boolean";
import { contoursBBox, isEmptyBBox, reverseContour, roundContour } from "@/lib/font-engine/geometry";
import { WHITESPACE } from "@/lib/font-engine/project";
import { contourToTrueType } from "./quadratic";
import {
  assembleSfnt,
  buildCmap,
  buildGasp,
  buildGlyfLoca,
  buildGPOS,
  buildHead,
  buildHhea,
  buildHmtx,
  buildKern,
  buildMaxpCFF,
  buildMaxpTrueType,
  buildName,
  buildOS2,
  buildPost,
  encodeSimpleGlyph,
} from "./tables";

export type OutlineFormat = "ttf" | "otf";

export interface CompileOptions {
  format: OutlineFormat;
  /** include glyphs that have no outline (they map to blank glyphs) */
  includeEmpty?: boolean;
  removeOverlaps?: boolean;
  /** max deviation when converting cubic curves to quadratic (font units) */
  quadTolerance?: number;
  kerning?: boolean;
  /** override family name (used for in-browser preview registration) */
  familyNameOverride?: string;
  /** preview only: draw empty glyphs with the .notdef outline so gaps are visible */
  missingAsNotdef?: boolean;
}

export interface CompiledGlyph {
  id: string;
  name: string;
  unicode: number | null;
  advance: number;
  contours: Contour[];
}

export interface CompileResult {
  bytes: Uint8Array;
  glyphCount: number;
  mappedCount: number;
  kerningPairs: number;
  skippedGlyphs: string[];
  warnings: string[];
  names: Record<number, string>;
}

const RIBBI = new Set(["Regular", "Italic", "Bold", "Bold Italic"]);

/** Sanitise a string into a valid PostScript name fragment. */
export function postscriptName(s: string): string {
  return s.replace(/[^\x21-\x7e]|[\[\](){}<>/%\s]/g, "").slice(0, 63) || "Untitled";
}

export function fontNames(p: FontProject, familyOverride?: string): Record<number, string> {
  const info = p.info;
  const family = (familyOverride ?? info.familyName).trim() || "Untitled";
  const style = info.styleName.trim() || "Regular";
  const isRibbi = RIBBI.has(style);
  const italic = info.italic || /italic|oblique/i.test(style);
  const bold = style === "Bold" || style === "Bold Italic";
  let legacyFamily = family;
  let legacySub = style;
  if (!isRibbi) {
    const stem = style.replace(/\s*(Italic|Oblique)\s*/i, " ").trim();
    legacyFamily = stem ? `${family} ${stem}` : family;
    legacySub = italic ? "Italic" : "Regular";
  } else if (bold) legacySub = italic ? "Bold Italic" : "Bold";
  const fullName = style === "Regular" ? family : `${family} ${style}`;
  const psName = `${postscriptName(family)}-${postscriptName(style)}`.slice(0, 63);
  const version = `Version ${normaliseVersion(info.version).toFixed(3)}`;
  const names: Record<number, string> = {
    0: info.copyright,
    1: legacyFamily,
    2: legacySub,
    3: `${normaliseVersion(info.version).toFixed(3)};${info.vendorID || "NONE"};${psName}`,
    4: fullName,
    5: version,
    6: psName,
    7: info.trademark,
    8: info.manufacturer,
    9: info.designer,
    10: info.description,
    11: info.vendorURL,
    12: info.designerURL,
    13: info.license,
    14: info.licenseURL,
  };
  if (!isRibbi) {
    names[16] = family;
    names[17] = style;
  }
  return names;
}

export function normaliseVersion(v: string): number {
  const n = parseFloat(String(v).replace(/[^0-9.]/g, ""));
  return isFinite(n) && n > 0 ? Math.min(n, 32767) : 1;
}

/** Collect export-ready glyphs in final order (.notdef first). */
export function prepareGlyphs(p: FontProject, opts: CompileOptions): { glyphs: CompiledGlyph[]; skipped: string[] } {
  const glyphs: CompiledGlyph[] = [];
  const skipped: string[] = [];
  const order = [".notdef", ...p.glyphOrder.filter((id) => id !== ".notdef")];
  const seenUnicode = new Set<number>();
  for (const id of order) {
    const g: Glyph | undefined = p.glyphs[id];
    if (!g) continue;
    const whitespace = g.unicode != null && WHITESPACE.has(g.unicode);
    let contours = g.contours
      .filter((c) => c.nodes.length >= 2)
      .map((c) => ({ ...c, closed: true }));
    let advance = g.advanceWidth;
    if (contours.length === 0 && !whitespace && id !== ".notdef" && opts.missingAsNotdef && p.glyphs[".notdef"]) {
      contours = p.glyphs[".notdef"].contours.map((c) => ({ ...c, closed: true }));
      advance = p.glyphs[".notdef"].advanceWidth;
    } else if (contours.length === 0 && !whitespace && id !== ".notdef" && !opts.includeEmpty) {
      skipped.push(id);
      continue;
    }
    if (opts.removeOverlaps && contours.length > 1) contours = removeOverlaps(contours);
    contours = contours.map((c) => roundContour(c));
    if (g.unicode != null) {
      if (seenUnicode.has(g.unicode)) {
        skipped.push(id);
        continue;
      }
      seenUnicode.add(g.unicode);
    }
    glyphs.push({
      id,
      name: g.name,
      unicode: id === ".notdef" ? null : g.unicode,
      advance: Math.max(0, Math.round(advance)),
      contours,
    });
  }
  if (glyphs[0]?.id !== ".notdef") {
    glyphs.unshift({ id: ".notdef", name: ".notdef", unicode: null, advance: Math.round(p.metrics.unitsPerEm / 2), contours: [] });
  }
  return { glyphs, skipped };
}

function unicodeRanges(codes: number[]): [number, number, number, number] {
  const r: [number, number, number, number] = [0, 0, 0, 0];
  const set = (bit: number) => (r[bit >> 5] = (r[bit >> 5] | (1 << (bit & 31))) >>> 0);
  for (const c of codes) {
    if (c <= 0x7f) set(0);
    else if (c <= 0xff) set(1);
    else if (c <= 0x17f) set(2);
    else if (c <= 0x24f) set(3);
    else if (c >= 0x2b0 && c <= 0x2ff) set(5);
    else if (c >= 0x370 && c <= 0x3ff) set(7);
    else if (c >= 0x2000 && c <= 0x206f) set(31);
    else if (c >= 0x20a0 && c <= 0x20cf) set(33);
    else if (c >= 0x2100 && c <= 0x214f) set(37);
    else if (c >= 0x2200 && c <= 0x22ff) set(38);
    else if (c > 0xffff) set(57);
  }
  return r;
}

function panoseFor(p: FontProject): number[] {
  const weight = Math.max(1, Math.min(9, Math.round(p.info.weight / 100)));
  // bFamilyType: 2 Latin Text, 3 Latin Hand Written, 4 Latin Decorative
  const family = p.info.category === "Script" || p.info.category === "Handwriting" ? 3 : p.info.category === "Display" ? 4 : 2;
  const proportion = p.info.category === "Monospace" ? 9 : 0;
  if (family !== 2) return [family, 0, weight + 1, 0, 0, 0, 0, 0, 0, 0];
  const serif = p.info.category === "Serif" ? 0 : 11; // 11 = normal sans
  return [2, serif, weight + 1, proportion, 0, 0, 0, 0, 0, 0];
}

export async function compileFont(p: FontProject, opts: CompileOptions): Promise<CompileResult> {
  const warnings: string[] = [];
  const { glyphs, skipped } = prepareGlyphs(p, opts);
  const m = p.metrics;
  const info = p.info;
  const names = fontNames(p, opts.familyNameOverride);

  const gidById = new Map<string, number>();
  glyphs.forEach((g, i) => gidById.set(g.id, i));
  const cmap = new Map<number, number>();
  glyphs.forEach((g, i) => {
    if (g.unicode != null) cmap.set(g.unicode, i);
  });
  // map NBSP to space when it is not drawn separately
  if (!cmap.has(0xa0) && cmap.has(0x20)) cmap.set(0xa0, cmap.get(0x20)!);

  // ---- outlines ----
  const tables = new Map<string, Uint8Array>();
  let xMin = Infinity, yMin = Infinity, xMax = -Infinity, yMax = -Infinity;
  const hmetrics: { advance: number; lsb: number }[] = [];
  let minRsb = Infinity, minLsb = Infinity, maxExtent = -Infinity;
  let maxPoints = 0, maxContours = 0;
  const addBox = (b: [number, number, number, number] | null, advance: number) => {
    if (!b) {
      hmetrics.push({ advance, lsb: 0 });
      return;
    }
    xMin = Math.min(xMin, b[0]);
    yMin = Math.min(yMin, b[1]);
    xMax = Math.max(xMax, b[2]);
    yMax = Math.max(yMax, b[3]);
    minLsb = Math.min(minLsb, b[0]);
    minRsb = Math.min(minRsb, advance - b[2]);
    maxExtent = Math.max(maxExtent, b[2]);
    hmetrics.push({ advance, lsb: b[0] });
  };

  if (opts.format === "ttf") {
    const encoded: Uint8Array[] = [];
    for (const g of glyphs) {
      const ttContours = g.contours.map((c) => contourToTrueType(c, opts.quadTolerance ?? 1)).filter((c) => c.length >= 3);
      const enc = encodeSimpleGlyph({ contours: ttContours });
      if (g.contours.length && !ttContours.length) warnings.push(`Glyph “${g.name}” has only degenerate contours and was exported empty.`);
      maxPoints = Math.max(maxPoints, enc.points);
      maxContours = Math.max(maxContours, ttContours.length);
      encoded.push(enc.bytes);
      addBox(enc.bbox, g.advance);
    }
    const { glyf, loca } = buildGlyfLoca(encoded);
    tables.set("glyf", glyf);
    tables.set("loca", loca);
    tables.set("maxp", buildMaxpTrueType(glyphs.length, maxPoints, maxContours));
    tables.set("gasp", buildGasp());
  } else {
    // CFF: outer contours counter-clockwise by PostScript convention
    const cffGlyphs = glyphs.map((g) => ({ ...g, contours: g.contours.map(reverseContour) }));
    for (const g of cffGlyphs) {
      const b = contoursBBox(g.contours);
      addBox(isEmptyBBox(b) ? null : [Math.floor(b.xMin), Math.floor(b.yMin), Math.ceil(b.xMax), Math.ceil(b.yMax)], g.advance);
    }
    const { buildCFF } = await import("./cff");
    tables.set("CFF ", await buildCFF(cffGlyphs, p, names));
    tables.set("maxp", buildMaxpCFF(glyphs.length));
  }
  if (!isFinite(xMin)) {
    xMin = yMin = xMax = yMax = 0;
    minLsb = minRsb = maxExtent = 0;
  }

  // ---- metrics ----
  const advances = glyphs.map((g) => g.advance);
  const nonZero = advances.filter((a) => a > 0);
  const avg = nonZero.length ? Math.round(nonZero.reduce((s, a) => s + a, 0) / nonZero.length) : 0;
  const drawn = glyphs.filter((g) => g.contours.length > 0 && g.id !== ".notdef").map((g) => g.advance);
  const isFixedPitch = drawn.length > 1 && drawn.every((a) => a === drawn[0]);
  const style = info.styleName.trim() || "Regular";
  const bold = style === "Bold" || style === "Bold Italic";
  const italic = info.italic || /italic|oblique/i.test(style);
  let fsSelection = 0;
  if (italic) fsSelection |= 1;
  if (bold) fsSelection |= 1 << 5;
  if (!italic && !bold) fsSelection |= 1 << 6;
  fsSelection |= 1 << 7; // USE_TYPO_METRICS
  const macStyle = (bold ? 1 : 0) | (italic ? 2 : 0);

  const codes = [...cmap.keys()].sort((a, b) => a - b);
  const hasExtA = codes.some((c) => c >= 0x100 && c <= 0x17f);

  // ---- kerning ----
  const kernPairs: { left: number; right: number; value: number }[] = [];
  if (opts.kerning !== false) {
    const seen = new Set<string>();
    for (const k of p.kerning) {
      const l = gidById.get(k.left);
      const r = gidById.get(k.right);
      const v = Math.round(k.value);
      if (l == null || r == null || v === 0) continue;
      const key = `${l}:${r}`;
      if (seen.has(key)) continue;
      seen.add(key);
      kernPairs.push({ left: l, right: r, value: v });
    }
  }
  if (kernPairs.length) {
    tables.set("GPOS", buildGPOS(kernPairs));
    tables.set("kern", buildKern(kernPairs));
    if (kernPairs.length > 10920) warnings.push("Legacy 'kern' table truncated to 10 920 pairs; GPOS contains all pairs.");
  }

  const winAscent = Math.max(yMax, m.ascender, 0);
  const winDescent = Math.max(-yMin, -m.descender, 0);
  const rise = m.unitsPerEm;
  const run = italic && info.italicAngle ? Math.round(Math.tan((-info.italicAngle * Math.PI) / 180) * rise) : 0;

  tables.set(
    "head",
    buildHead({
      fontRevision: normaliseVersion(info.version),
      unitsPerEm: m.unitsPerEm,
      xMin, yMin, xMax, yMax,
      macStyle,
      indexToLocFormat: 1,
      created: new Date(p.createdAt),
    }),
  );
  tables.set(
    "hhea",
    buildHhea({
      ascender: m.ascender,
      descender: m.descender,
      lineGap: m.lineGap,
      advanceWidthMax: Math.max(0, ...advances),
      minLeftSideBearing: minLsb,
      minRightSideBearing: minRsb,
      xMaxExtent: maxExtent,
      caretSlopeRise: run ? rise : 1,
      caretSlopeRun: run,
      numberOfHMetrics: glyphs.length,
    }),
  );
  tables.set("hmtx", buildHmtx(hmetrics));
  tables.set("cmap", buildCmap(cmap));
  tables.set("name", buildName(names));
  tables.set(
    "post",
    buildPost(
      {
        italicAngle: italic ? info.italicAngle : 0,
        underlinePosition: Math.round(-m.unitsPerEm * 0.1),
        underlineThickness: Math.round(m.unitsPerEm * 0.05),
        isFixedPitch,
      },
      opts.format === "ttf" ? glyphs.map((g) => g.name) : null,
    ),
  );
  tables.set(
    "OS/2",
    buildOS2({
      xAvgCharWidth: avg,
      weightClass: Math.max(1, Math.min(1000, Math.round(info.weight))),
      unitsPerEm: m.unitsPerEm,
      familyClass: 0,
      panose: panoseFor(p),
      unicodeRanges: unicodeRanges(codes),
      vendorID: (info.vendorID || "NONE").replace(/[^\x20-\x7e]/g, "").padEnd(4, " ").slice(0, 4),
      fsSelection,
      firstChar: Math.min(codes[0] ?? 0x20, 0xffff),
      lastChar: Math.min(codes[codes.length - 1] ?? 0x20, 0xffff),
      typoAscender: m.ascender,
      typoDescender: m.descender,
      typoLineGap: m.lineGap,
      winAscent,
      winDescent,
      codePageRanges: [(1 | (hasExtA ? 2 : 0)) >>> 0, 0],
      xHeight: m.xHeight,
      capHeight: m.capHeight,
      maxContext: kernPairs.length ? 2 : 0,
    }),
  );

  const bytes = assembleSfnt(tables, opts.format === "ttf" ? "truetype" : "cff");
  return {
    bytes,
    glyphCount: glyphs.length,
    mappedCount: cmap.size,
    kerningPairs: kernPairs.length,
    skippedGlyphs: skipped,
    warnings,
    names,
  };
}
