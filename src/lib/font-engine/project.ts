import {
  PROJECT_SCHEMA_VERSION,
  type Contour,
  type FontCategory,
  type FontInfo,
  type FontMetrics,
  type FontProject,
  type FontStyleKind,
  type Glyph,
  type GlyphStatus,
} from "@/types/font";
import { charsetCodePoints, glyphNameFor, type CharsetPreset } from "./charsets";
import { uid } from "./geometry";

export const STYLE_WEIGHTS: Record<FontStyleKind, { weight: number; italic: boolean }> = {
  Regular: { weight: 400, italic: false },
  Italic: { weight: 400, italic: true },
  Bold: { weight: 700, italic: false },
  "Bold Italic": { weight: 700, italic: true },
  Light: { weight: 300, italic: false },
  Medium: { weight: 500, italic: false },
  Custom: { weight: 400, italic: false },
};

export const FONT_CATEGORIES: FontCategory[] = [
  "Sans Serif",
  "Serif",
  "Display",
  "Script",
  "Handwriting",
  "Monospace",
];

export const WHITESPACE = new Set([0x20, 0xa0]);

export function defaultMetrics(upm: number, category: FontCategory): FontMetrics {
  const r = (f: number) => Math.round(upm * f);
  return {
    unitsPerEm: upm,
    ascender: r(0.8),
    descender: -r(0.2),
    capHeight: r(category === "Script" || category === "Handwriting" ? 0.68 : 0.7),
    xHeight: r(category === "Script" || category === "Handwriting" ? 0.42 : 0.5),
    lineGap: r(0.09),
    defaultAdvanceWidth: r(0.6),
    defaultSideBearing: r(0.05),
  };
}

export function defaultInfo(partial: Partial<FontInfo> = {}): FontInfo {
  const year = new Date().getFullYear();
  const family = partial.familyName?.trim() || "Untitled Sans";
  return {
    familyName: family,
    styleName: "Regular",
    style: "Regular",
    weight: 400,
    italic: false,
    italicAngle: 0,
    category: "Sans Serif",
    version: "1.000",
    copyright: `Copyright (c) ${year} The ${family} Project Authors`,
    designer: "",
    designerURL: "",
    manufacturer: "",
    vendorURL: "",
    license: "This Font Software is licensed under the SIL Open Font License, Version 1.1.",
    licenseURL: "https://openfontlicense.org",
    trademark: "",
    description: "",
    vendorID: "NONE",
    ...partial,
  };
}

export function createGlyph(cp: number | null, metrics: FontMetrics, name?: string): Glyph {
  const glyphName = name ?? (cp != null ? glyphNameFor(cp) : `glyph${uid("")}`);
  let advance = metrics.defaultAdvanceWidth;
  if (cp === 0x20 || cp === 0xa0) advance = Math.round(metrics.unitsPerEm * 0.25);
  return {
    id: glyphName,
    name: glyphName,
    unicode: cp,
    advanceWidth: advance,
    contours: [],
    edited: false,
    updatedAt: Date.now(),
  };
}

export function rectContour(x0: number, y0: number, x1: number, y1: number, clockwise = true): Contour {
  const pts = clockwise
    ? [[x0, y0], [x0, y1], [x1, y1], [x1, y0]]
    : [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  return {
    id: uid(),
    closed: true,
    nodes: pts.map(([x, y]) => ({ x, y, type: "corner" as const, in: null, out: null })),
  };
}

export function notdefGlyph(metrics: FontMetrics): Glyph {
  const w = Math.round(metrics.unitsPerEm * 0.5);
  const sb = Math.round(metrics.unitsPerEm * 0.05);
  const t = Math.round(metrics.unitsPerEm * 0.05);
  const top = metrics.capHeight;
  return {
    id: ".notdef",
    name: ".notdef",
    unicode: null,
    advanceWidth: w + sb * 2,
    contours: [
      rectContour(sb, 0, sb + w, top, true),
      rectContour(sb + t, t, sb + w - t, top - t, false),
    ],
    edited: false,
    source: "drawn",
    updatedAt: Date.now(),
  };
}

export interface NewProjectOptions {
  familyName: string;
  style: FontStyleKind;
  styleName?: string;
  weight: number;
  italic?: boolean;
  category: FontCategory;
  unitsPerEm: number;
  charset: CharsetPreset;
  customChars?: string;
  description?: string;
}

export function createProject(opts: NewProjectOptions): FontProject {
  const metrics = defaultMetrics(opts.unitsPerEm, opts.category);
  const italic = opts.italic ?? STYLE_WEIGHTS[opts.style].italic;
  const info = defaultInfo({
    familyName: opts.familyName.trim() || "Untitled Sans",
    style: opts.style,
    styleName: (opts.style === "Custom" ? opts.styleName : opts.style)?.trim() || "Regular",
    weight: opts.weight,
    italic,
    italicAngle: italic ? -10 : 0,
    category: opts.category,
    description: opts.description ?? "",
  });
  const glyphs: Record<string, Glyph> = {};
  const order: string[] = [];
  const notdef = notdefGlyph(metrics);
  glyphs[notdef.id] = notdef;
  order.push(notdef.id);
  for (const cp of charsetCodePoints(opts.charset, opts.customChars)) {
    const g = createGlyph(cp, metrics);
    if (glyphs[g.id]) continue;
    glyphs[g.id] = g;
    order.push(g.id);
  }
  const now = Date.now();
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: uid("p"),
    createdAt: now,
    updatedAt: now,
    info,
    metrics,
    glyphs,
    glyphOrder: order,
    kerning: [],
    imports: [],
  };
}

export function glyphStatus(g: Glyph): GlyphStatus {
  if (g.unicode != null && WHITESPACE.has(g.unicode)) return "complete";
  if (g.contours.length === 0) return "missing";
  if (g.contours.some((c) => !c.closed || c.nodes.length < 3)) return "incomplete";
  return "complete";
}

export function projectStats(p: FontProject) {
  let complete = 0;
  let incomplete = 0;
  let missing = 0;
  for (const id of p.glyphOrder) {
    const g = p.glyphs[id];
    if (!g || id === ".notdef") continue;
    const s = glyphStatus(g);
    if (s === "complete") complete++;
    else if (s === "incomplete") incomplete++;
    else missing++;
  }
  return { total: complete + incomplete + missing, complete, incomplete, missing };
}

export function glyphByUnicode(p: FontProject, cp: number): Glyph | undefined {
  const name = glyphNameFor(cp);
  const g = p.glyphs[name];
  if (g && g.unicode === cp) return g;
  for (const id of p.glyphOrder) if (p.glyphs[id]?.unicode === cp) return p.glyphs[id];
  return undefined;
}

export function styleNameFor(style: FontStyleKind, custom?: string): string {
  return style === "Custom" ? custom?.trim() || "Regular" : style;
}
