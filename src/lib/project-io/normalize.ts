/**
 * Defensive normalisation of project data coming from IndexedDB or imported
 * files. Anything malformed is repaired where possible or rejected with a
 * descriptive error; nothing from a file is trusted blindly.
 */
import {
  PROJECT_SCHEMA_VERSION,
  type Contour,
  type FontCategory,
  type FontProject,
  type FontStyleKind,
  type Glyph,
  type KerningPair,
  type PathNode,
  type Point,
} from "@/types/font";
import { defaultInfo, defaultMetrics, FONT_CATEGORIES } from "@/lib/font-engine/project";
import { uid } from "@/lib/font-engine/geometry";

export class ProjectFormatError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback: number) => (typeof v === "number" && isFinite(v) ? v : fallback);
const str = (v: unknown, fallback = "", max = 2000) => (typeof v === "string" ? v.slice(0, max) : fallback);

function point(v: unknown): Point | null {
  if (!isObj(v)) return null;
  const x = Number(v.x);
  const y = Number(v.y);
  return isFinite(x) && isFinite(y) ? { x, y } : null;
}

function node(v: unknown): PathNode | null {
  const p = point(v);
  if (!p || !isObj(v)) return null;
  return {
    x: p.x,
    y: p.y,
    type: v.type === "smooth" ? "smooth" : "corner",
    in: point(v.in),
    out: point(v.out),
  };
}

function contour(v: unknown): Contour | null {
  if (!isObj(v) || !Array.isArray(v.nodes)) return null;
  const nodes = v.nodes.map(node).filter((n): n is PathNode => !!n);
  if (nodes.length === 0) return null;
  return { id: typeof v.id === "string" && v.id ? v.id : uid(), closed: v.closed !== false, nodes };
}

const STYLES: FontStyleKind[] = ["Regular", "Italic", "Bold", "Bold Italic", "Light", "Medium", "Custom"];

export function normalizeProject(raw: unknown): FontProject {
  if (!isObj(raw)) throw new ProjectFormatError("Project data is not an object.");
  if (!isObj(raw.glyphs)) throw new ProjectFormatError("Project has no glyph table.");
  const schema = num(raw.schemaVersion, 1);
  if (schema > PROJECT_SCHEMA_VERSION) {
    throw new ProjectFormatError(`This project was saved by a newer version (schema ${schema}).`);
  }
  const rawInfo = isObj(raw.info) ? raw.info : {};
  const category: FontCategory = FONT_CATEGORIES.includes(rawInfo.category as FontCategory)
    ? (rawInfo.category as FontCategory)
    : "Sans Serif";
  const rawMetrics = isObj(raw.metrics) ? raw.metrics : {};
  const upm = Math.round(num(rawMetrics.unitsPerEm, 1000));
  if (upm < 16 || upm > 16384) throw new ProjectFormatError("Units per em must be between 16 and 16384.");
  const dm = defaultMetrics(upm, category);
  const metrics = {
    unitsPerEm: upm,
    ascender: num(rawMetrics.ascender, dm.ascender),
    descender: num(rawMetrics.descender, dm.descender),
    capHeight: num(rawMetrics.capHeight, dm.capHeight),
    xHeight: num(rawMetrics.xHeight, dm.xHeight),
    lineGap: num(rawMetrics.lineGap, dm.lineGap),
    defaultAdvanceWidth: num(rawMetrics.defaultAdvanceWidth, dm.defaultAdvanceWidth),
    defaultSideBearing: num(rawMetrics.defaultSideBearing, dm.defaultSideBearing),
  };
  const di = defaultInfo({ familyName: str(rawInfo.familyName, "Untitled", 200) });
  const info = {
    ...di,
    familyName: str(rawInfo.familyName, di.familyName, 200),
    styleName: str(rawInfo.styleName, "Regular", 100),
    style: STYLES.includes(rawInfo.style as FontStyleKind) ? (rawInfo.style as FontStyleKind) : "Regular",
    weight: Math.round(num(rawInfo.weight, 400)),
    italic: rawInfo.italic === true,
    italicAngle: num(rawInfo.italicAngle, 0),
    category,
    version: str(rawInfo.version, "1.000", 20),
    copyright: str(rawInfo.copyright, di.copyright),
    designer: str(rawInfo.designer),
    designerURL: str(rawInfo.designerURL),
    manufacturer: str(rawInfo.manufacturer),
    vendorURL: str(rawInfo.vendorURL),
    license: str(rawInfo.license, di.license, 8000),
    licenseURL: str(rawInfo.licenseURL, di.licenseURL),
    trademark: str(rawInfo.trademark),
    description: str(rawInfo.description, "", 4000),
    vendorID: str(rawInfo.vendorID, "NONE", 4),
  };

  const glyphs: Record<string, Glyph> = {};
  for (const [id, gv] of Object.entries(raw.glyphs)) {
    if (!isObj(gv) || typeof id !== "string" || !id) continue;
    const cp = gv.unicode == null ? null : Number(gv.unicode);
    const contours = Array.isArray(gv.contours) ? gv.contours.map(contour).filter((c): c is Contour => !!c) : [];
    let background: Glyph["background"] = null;
    if (isObj(gv.background) && typeof gv.background.dataUrl === "string" && gv.background.dataUrl.startsWith("data:image/")) {
      const b = gv.background;
      background = {
        dataUrl: b.dataUrl as string,
        x: num(b.x, 0),
        y: num(b.y, 0),
        width: num(b.width, 0),
        height: num(b.height, 0),
        opacity: Math.min(1, Math.max(0, num(b.opacity, 0.35))),
        visible: b.visible !== false,
      };
    }
    glyphs[id] = {
      id,
      name: str(gv.name, id, 63) || id,
      unicode: cp != null && isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? cp : null,
      advanceWidth: Math.max(0, num(gv.advanceWidth, metrics.defaultAdvanceWidth)),
      contours,
      edited: gv.edited === true,
      source: typeof gv.source === "string" ? (gv.source as Glyph["source"]) : undefined,
      background,
      updatedAt: num(gv.updatedAt, Date.now()),
    };
  }
  const order = Array.isArray(raw.glyphOrder) ? raw.glyphOrder.filter((id): id is string => typeof id === "string" && !!glyphs[id]) : [];
  const orderSet = new Set(order);
  for (const id of Object.keys(glyphs)) if (!orderSet.has(id)) order.push(id);
  const uniqueOrder = [...new Set(order)];

  const kerning: KerningPair[] = Array.isArray(raw.kerning)
    ? raw.kerning
        .filter(isObj)
        .map((k) => ({
          id: typeof k.id === "string" ? k.id : uid("k"),
          left: str(k.left),
          right: str(k.right),
          value: Math.round(num(k.value, 0)),
        }))
        .filter((k) => k.left && k.right)
    : [];

  const imports = Array.isArray(raw.imports)
    ? raw.imports.filter(isObj).map((r) => ({
        id: typeof r.id === "string" ? r.id : uid("i"),
        kind: (["handwriting", "svg", "image", "font", "project"].includes(r.kind as string) ? r.kind : "project") as FontProject["imports"][number]["kind"],
        fileName: str(r.fileName, "", 260),
        date: num(r.date, Date.now()),
        glyphIds: Array.isArray(r.glyphIds) ? r.glyphIds.filter((g): g is string => typeof g === "string") : [],
      }))
    : [];

  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: typeof raw.id === "string" && raw.id ? raw.id : uid("p"),
    createdAt: num(raw.createdAt, Date.now()),
    updatedAt: num(raw.updatedAt, Date.now()),
    info,
    metrics,
    glyphs,
    glyphOrder: uniqueOrder,
    kerning,
    imports,
  };
}
