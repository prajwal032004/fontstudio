import type { FontProject, Glyph } from "@/types/font";
import { contourArea, glyphBBox, isEmptyBBox } from "@/lib/font-engine/geometry";
import { glyphStatus, WHITESPACE } from "@/lib/font-engine/project";

export type IssueLevel = "error" | "warning" | "info";

export interface Issue {
  level: IssueLevel;
  message: string;
  glyphId?: string;
  code: string;
}

export interface ValidationReport {
  errors: Issue[];
  warnings: Issue[];
  infos: Issue[];
  glyphIssues: Record<string, Issue[]>;
  completed: string[];
  missing: string[];
  incomplete: string[];
}

const I16 = 32767;

export function validateGlyph(g: Glyph, p: FontProject): Issue[] {
  const issues: Issue[] = [];
  const push = (level: IssueLevel, code: string, message: string) => issues.push({ level, code, message, glyphId: g.id });
  const upm = p.metrics.unitsPerEm;
  if (!isFinite(g.advanceWidth) || g.advanceWidth < 0) push("error", "advance", "Advance width must be a positive number.");
  else if (g.advanceWidth > upm * 4) push("warning", "advance-large", `Advance width ${g.advanceWidth} is unusually large.`);
  const whitespace = g.unicode != null && WHITESPACE.has(g.unicode);
  if (whitespace && g.contours.length) push("warning", "whitespace-outline", "Whitespace glyph contains outlines.");
  g.contours.forEach((c, i) => {
    const label = `Contour ${i + 1}`;
    for (const n of c.nodes) {
      const vals = [n.x, n.y, n.in?.x, n.in?.y, n.out?.x, n.out?.y].filter((v): v is number => v != null);
      if (vals.some((v) => !isFinite(v))) {
        push("error", "nan", `${label} contains invalid coordinates.`);
        return;
      }
      if (vals.some((v) => Math.abs(v) > I16)) {
        push("error", "range", `${label} has coordinates outside the ±32767 font-unit range.`);
        return;
      }
    }
    if (c.nodes.length < 2) push("error", "degenerate", `${label} has fewer than two points and will be dropped.`);
    else if (!c.closed) push("warning", "open", `${label} is open; it will be closed automatically on export.`);
    else if (c.nodes.length >= 2 && Math.abs(contourArea(c)) < 1) push("warning", "zero-area", `${label} encloses no area.`);
  });
  if (g.contours.length) {
    const b = glyphBBox(g);
    if (!isEmptyBBox(b)) {
      if (b.yMax > upm * 2 || b.yMin < -upm * 1.5) push("warning", "bounds", "Outline extends far beyond the em box and may be clipped.");
      if (b.xMax < 0 || b.xMin > g.advanceWidth) push("warning", "outside-advance", "Outline lies entirely outside the advance width.");
    }
  }
  return issues;
}

export function validateProject(p: FontProject): ValidationReport {
  const all: Issue[] = [];
  const glyphIssues: Record<string, Issue[]> = {};
  const completed: string[] = [];
  const missing: string[] = [];
  const incomplete: string[] = [];
  const m = p.metrics;
  const info = p.info;
  const add = (level: IssueLevel, code: string, message: string) => all.push({ level, code, message });

  if (!info.familyName.trim()) add("error", "family", "Font family name is required.");
  else if (info.familyName.length > 31) add("warning", "family-long", "Family names longer than 31 characters may be truncated by some Windows applications.");
  if (/[^\x20-\x7e]/.test(info.familyName)) add("warning", "family-ascii", "Non-ASCII characters in the family name are removed from the PostScript name.");
  if (!info.styleName.trim()) add("error", "style", "Style name is required.");
  if (!/^\d+(\.\d{1,3})?$/.test(info.version.trim())) add("warning", "version", "Version should look like 1.000.");
  if (info.vendorID && !/^[\x20-\x7e]{1,4}$/.test(info.vendorID)) add("warning", "vendor", "Vendor ID must be up to four printable ASCII characters.");
  if (info.weight < 1 || info.weight > 1000) add("error", "weight", "Weight class must be between 1 and 1000.");
  if (m.unitsPerEm < 16 || m.unitsPerEm > 16384) add("error", "upm", "Units per em must be between 16 and 16384.");
  if (m.ascender <= 0) add("error", "ascender", "Ascender must be above the baseline.");
  if (m.descender > 0) add("error", "descender", "Descender must be zero or negative.");
  if (m.capHeight > m.ascender) add("warning", "cap", "Cap height is above the ascender.");
  if (m.xHeight > m.capHeight) add("warning", "xheight", "x-height is above the cap height.");
  if (m.lineGap < 0) add("warning", "linegap", "Line gap should not be negative.");

  const seen = new Map<number, string>();
  for (const id of p.glyphOrder) {
    const g = p.glyphs[id];
    if (!g) {
      add("error", "missing-record", `Glyph “${id}” is listed but has no data.`);
      continue;
    }
    const issues = validateGlyph(g, p);
    if (g.unicode != null) {
      const prev = seen.get(g.unicode);
      if (prev) issues.push({ level: "error", code: "dup-unicode", glyphId: id, message: `Unicode is also assigned to “${prev}”; only the first glyph is exported.` });
      else seen.set(g.unicode, id);
    }
    if (issues.length) glyphIssues[id] = issues;
    all.push(...issues);
    if (id === ".notdef") continue;
    const s = glyphStatus(g);
    if (s === "complete") completed.push(id);
    else if (s === "missing") missing.push(id);
    else incomplete.push(id);
  }
  const drawable = completed.filter((id) => {
    const cp = p.glyphs[id].unicode;
    return !(cp != null && WHITESPACE.has(cp));
  });
  if (drawable.length === 0 && incomplete.length === 0) add("error", "empty", "No glyphs have been drawn yet.");
  if (!p.glyphs[".notdef"]) add("info", "notdef", "No .notdef glyph — an empty one will be generated.");
  if (!p.glyphOrder.some((id) => p.glyphs[id]?.unicode === 0x20)) add("warning", "space", "The font has no space character.");

  const ids = new Set(p.glyphOrder);
  const dangling = p.kerning.filter((k) => !ids.has(k.left) || !ids.has(k.right));
  if (dangling.length) add("warning", "kern-dangling", `${dangling.length} kerning pair(s) reference glyphs that no longer exist and will be skipped.`);
  const unexported = p.kerning.filter((k) => ids.has(k.left) && ids.has(k.right) && (missing.includes(k.left) || missing.includes(k.right)));
  if (unexported.length) add("info", "kern-empty", `${unexported.length} kerning pair(s) involve empty glyphs and are skipped unless empty glyphs are exported.`);

  return {
    errors: all.filter((i) => i.level === "error"),
    warnings: all.filter((i) => i.level === "warning"),
    infos: all.filter((i) => i.level === "info"),
    glyphIssues,
    completed,
    missing,
    incomplete,
  };
}
