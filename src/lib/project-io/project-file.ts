/**
 * Portable project files (.fontstudio.json) and conversion of existing font
 * binaries (TTF/OTF/WOFF/WOFF2) into editable projects.
 */
import type { Contour, FontProject, Glyph, PathNode } from "@/types/font";
import { glyphNameFor } from "@/lib/font-engine/charsets";
import { uid } from "@/lib/font-engine/geometry";
import { createProject, defaultMetrics } from "@/lib/font-engine/project";
import { markSmoothNodes } from "@/lib/svg-engine/path-data";
import { normalizeProject, ProjectFormatError } from "./normalize";

export const PROJECT_FILE_FORMAT = "font-studio-project";
export const PROJECT_FILE_EXTENSION = ".fontstudio.json";

export function serializeProject(p: FontProject): string {
  return JSON.stringify({ format: PROJECT_FILE_FORMAT, formatVersion: 1, exportedAt: new Date().toISOString(), project: p });
}

export function parseProjectFile(text: string): FontProject {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ProjectFormatError("The file is not valid JSON.");
  }
  const wrapper = json as { format?: string; project?: unknown };
  const raw = wrapper && wrapper.format === PROJECT_FILE_FORMAT ? wrapper.project : json;
  const p = normalizeProject(raw);
  // Imported projects always get a fresh identity so they never overwrite local work.
  const now = Date.now();
  return { ...p, id: uid("p"), createdAt: p.createdAt || now, updatedAt: now };
}

export function projectFileName(p: FontProject) {
  return `${(p.info.familyName + "-" + p.info.styleName).replace(/[^\w.-]+/g, "_")}${PROJECT_FILE_EXTENSION}`;
}

/* ------------------------------------------------------------------ */
/* Font binary → project                                               */
/* ------------------------------------------------------------------ */

interface OTCommand {
  type: string;
  x?: number;
  y?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
}

function commandsToContours(cmds: OTCommand[]): Contour[] {
  const contours: Contour[] = [];
  let cur: PathNode[] | null = null;
  let cx = 0, cy = 0;
  const finish = () => {
    if (cur && cur.length > 1) {
      const f = cur[0];
      const l = cur[cur.length - 1];
      if (Math.abs(f.x - l.x) < 1e-6 && Math.abs(f.y - l.y) < 1e-6) {
        f.in = l.in;
        cur.pop();
      }
      const c: Contour = { id: uid(), closed: true, nodes: cur };
      markSmoothNodes(c);
      contours.push(c);
    }
    cur = null;
  };
  for (const c of cmds) {
    switch (c.type) {
      case "M":
        finish();
        cur = [{ x: c.x!, y: c.y!, type: "corner", in: null, out: null }];
        cx = c.x!;
        cy = c.y!;
        break;
      case "L":
        cur?.push({ x: c.x!, y: c.y!, type: "corner", in: null, out: null });
        cx = c.x!;
        cy = c.y!;
        break;
      case "C":
        if (cur) {
          cur[cur.length - 1].out = { x: c.x1!, y: c.y1! };
          cur.push({ x: c.x!, y: c.y!, type: "corner", in: { x: c.x2!, y: c.y2! }, out: null });
        }
        cx = c.x!;
        cy = c.y!;
        break;
      case "Q":
        if (cur) {
          // exact degree elevation of a quadratic segment
          const c1 = { x: cx + (2 / 3) * (c.x1! - cx), y: cy + (2 / 3) * (c.y1! - cy) };
          const c2 = { x: c.x! + (2 / 3) * (c.x1! - c.x!), y: c.y! + (2 / 3) * (c.y1! - c.y!) };
          cur[cur.length - 1].out = c1;
          cur.push({ x: c.x!, y: c.y!, type: "corner", in: c2, out: null });
        }
        cx = c.x!;
        cy = c.y!;
        break;
      case "Z":
        finish();
        break;
    }
  }
  finish();
  return contours;
}

export async function projectFromFontBinary(bytes: Uint8Array, fileName: string): Promise<FontProject> {
  const { sniffFontFormat } = await import("@/lib/font-export/sfnt-reader");
  const format = sniffFontFormat(bytes);
  if (format === "unknown") throw new ProjectFormatError("Unrecognised font file. Supported: TTF, OTF, WOFF, WOFF2.");
  let data = bytes;
  if (format === "woff2") {
    const { woff2ToSfnt } = await import("@/lib/font-export/woff");
    data = await woff2ToSfnt(bytes);
  }
  const { loadOpentype } = await import("@/lib/font-export/cff");
  const opentype = await loadOpentype();
  let font;
  try {
    font = opentype.parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer);
  } catch (e) {
    throw new ProjectFormatError(`Could not parse font: ${(e as Error).message}`);
  }
  const en = (key: string) => {
    const rec = (font.names as unknown as Record<string, Record<string, string> | undefined>)[key];
    if (rec?.en) return rec.en;
    const win = font.names.windows?.[key];
    return win?.en ?? (rec ? Object.values(rec)[0] : "") ?? "";
  };
  const family = en("preferredFamily") || en("fontFamily") || fileName.replace(/\.[^.]+$/, "");
  const styleName = en("preferredSubfamily") || en("fontSubfamily") || "Regular";
  const upm = font.unitsPerEm || 1000;
  const p = createProject({
    familyName: family,
    style: (["Regular", "Italic", "Bold", "Bold Italic", "Light", "Medium"].includes(styleName) ? styleName : "Custom") as FontProject["info"]["style"],
    styleName,
    weight: font.tables.os2?.usWeightClass ?? 400,
    italic: /italic|oblique/i.test(styleName),
    category: "Sans Serif",
    unitsPerEm: upm,
    charset: "custom",
    customChars: "",
  });
  const os2 = font.tables.os2;
  p.metrics = {
    ...defaultMetrics(upm, "Sans Serif"),
    unitsPerEm: upm,
    ascender: font.ascender,
    descender: font.descender,
    capHeight: os2?.sCapHeight || Math.round(upm * 0.7),
    xHeight: os2?.sxHeight || Math.round(upm * 0.5),
    lineGap: os2?.sTypoLineGap ?? font.tables.hhea?.lineGap ?? 0,
  };
  p.info.copyright = en("copyright");
  p.info.designer = en("designer");
  p.info.manufacturer = en("manufacturer");
  p.info.version = (en("version").match(/\d+(\.\d+)?/)?.[0] ?? "1.000");
  p.info.license = en("license");
  p.info.licenseURL = en("licenseURL");
  p.info.description = en("description");
  p.info.italicAngle = font.tables.post?.italicAngle ?? 0;

  const glyphs: Record<string, Glyph> = {};
  const order: string[] = [];
  const indexToId = new Map<number, string>();
  for (let i = 0; i < font.glyphs.length; i++) {
    const og = font.glyphs.get(i);
    const cp = og.unicode ?? null;
    let id = i === 0 ? ".notdef" : cp != null ? glyphNameFor(cp) : og.name || `glyph${i}`;
    if (glyphs[id]) id = `${id}.${i}`;
    glyphs[id] = {
      id,
      name: id,
      unicode: i === 0 ? null : cp,
      advanceWidth: Math.round(og.advanceWidth ?? upm / 2),
      contours: commandsToContours(og.path.commands as OTCommand[]),
      edited: true,
      source: "font",
      updatedAt: Date.now(),
    };
    order.push(id);
    indexToId.set(i, id);
  }
  p.glyphs = glyphs;
  p.glyphOrder = order;
  // Kerning from GPOS/kern via opentype.js' lookup
  const kerning: FontProject["kerning"] = [];
  const kp = font.kerningPairs ?? {};
  for (const [key, value] of Object.entries(kp)) {
    const [l, r] = key.split(",").map(Number);
    const left = indexToId.get(l);
    const right = indexToId.get(r);
    if (left && right && value) kerning.push({ id: uid("k"), left, right, value });
  }
  if (kerning.length === 0 && font.tables.gpos) {
    // probe GPOS pair kerning between drawn glyphs that have Unicode values (bounded)
    const encoded = order.filter((id) => glyphs[id].unicode != null && glyphs[id].contours.length).slice(0, 200);
    const idToIndex = new Map([...indexToId].map(([i, id]) => [id, i]));
    for (const a of encoded) for (const b of encoded) {
      const v = font.getKerningValue(idToIndex.get(a)!, idToIndex.get(b)!);
      if (v) kerning.push({ id: uid("k"), left: a, right: b, value: v });
    }
  }
  p.kerning = kerning;
  p.imports = [{ id: uid("i"), kind: "font", fileName, date: Date.now(), glyphIds: order }];
  return p;
}
