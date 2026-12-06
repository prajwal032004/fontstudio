/**
 * The standalone SVG editor works on an in-memory "scratch" project holding a
 * single drawing glyph. It is never written to the projects database; the
 * drawing itself is kept in localStorage so it survives a refresh.
 */
import type { Contour, FontProject, Point } from "@/types/font";
import { createGlyph, createProject } from "@/lib/font-engine/project";

export const SCRATCH_PROJECT_ID = "scratch-svg";
export const SCRATCH_GLYPH_ID = "drawing";
const STORAGE_KEY = "font-studio:svg-drawing";

export const isScratchProject = (p: FontProject | null | undefined) => p?.id === SCRATCH_PROJECT_ID;

export function loadScratchContours(): Contour[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return Array.isArray(parsed) ? (parsed as Contour[]) : [];
  } catch {
    return [];
  }
}

export function saveScratchContours(contours: Contour[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(contours));
  } catch {
    /* storage full or blocked: the drawing just won't survive a refresh */
  }
}

export function buildScratchProject(contours: Contour[] = loadScratchContours()): FontProject {
  const base = createProject({
    familyName: "SVG Drawing",
    style: "Regular",
    weight: 400,
    category: "Display",
    unitsPerEm: 1000,
    charset: "digits",
  });
  const glyph = { ...createGlyph(null, base.metrics, SCRATCH_GLYPH_ID), id: SCRATCH_GLYPH_ID, advanceWidth: 1000, contours, edited: contours.length > 0 };
  return { ...base, id: SCRATCH_PROJECT_ID, info: { ...base.info, familyName: "SVG Drawing" }, glyphs: { [SCRATCH_GLYPH_ID]: glyph }, glyphOrder: [SCRATCH_GLYPH_ID] };
}

/** Scale every point (and handle) of the contours by `f` about the origin. */
export function scaleContours(contours: Contour[], f: number): Contour[] {
  if (f === 1) return contours;
  const s = (p?: Point | null) => (p ? { x: p.x * f, y: p.y * f } : p);
  return contours.map((c) => ({ ...c, nodes: c.nodes.map((n) => ({ ...n, x: n.x * f, y: n.y * f, in: s(n.in), out: s(n.out) })) }));
}
