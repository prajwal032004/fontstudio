import type { FontProject, Glyph } from "@/types/font";
import { contoursBBox, isEmptyBBox, roundContour, transformContour } from "./geometry";
import { retraceContours } from "@/lib/image-processing/retrace";

export interface StyleRequest {
  bold: boolean;
  italic: boolean;
}

export const BOLD_WEIGHT_RATIO = 0.028; // stroke growth per side, as a fraction of UPM
export const ITALIC_ANGLE = 12; // degrees

export function styleLabel(s: StyleRequest) {
  return s.bold && s.italic ? "Bold Italic" : s.bold ? "Bold" : s.italic ? "Italic" : "Regular";
}

/**
 * Builds a real Bold / Italic / Bold Italic companion from a project.
 * Bold thickens every outline evenly (raster dilation + re-trace) and widens
 * advances to keep spacing; italic applies a 12° slant. The result is a
 * full project with correct style names, so it installs as part of the same family.
 */
export async function deriveStyle(project: FontProject, req: StyleRequest, onProgress?: (done: number, total: number) => void): Promise<FontProject> {
  if (!req.bold && !req.italic) return project;
  const grow = Math.round(project.metrics.unitsPerEm * BOLD_WEIGHT_RATIO);
  const shear = Math.tan((ITALIC_ANGLE * Math.PI) / 180);
  const ids = Object.keys(project.glyphs);
  const glyphs: Record<string, Glyph> = {};

  for (let i = 0; i < ids.length; i++) {
    const g = project.glyphs[ids[i]];
    let contours = g.contours;
    let advanceWidth = g.advanceWidth;
    if (contours.length && req.bold) {
      const b = contoursBBox(contours);
      const k = isEmptyBBox(b) ? 2 : Math.max(1.5, Math.max(b.xMax - b.xMin, b.yMax - b.yMin) / 450);
      contours = retraceContours(contours, [], { unitsPerPx: k, weight: grow, error: Math.max(2, k) });
      // keep the left side bearing and widen the advance by the added stroke
      contours = contours.map((c) => transformContour(c, [1, 0, 0, 1, grow, 0]));
      advanceWidth += grow * 2;
    } else if (req.bold) {
      advanceWidth += Math.round(grow * 0.5);
    }
    if (contours.length && req.italic) {
      contours = contours.map((c) => roundContour(transformContour(c, [1, 0, shear, 1, 0, 0]), 0.5));
    }
    glyphs[ids[i]] = { ...g, contours, advanceWidth };
    if (i % 8 === 0) {
      onProgress?.(i, ids.length);
      await new Promise((r) => setTimeout(r, 0)); // keep the page responsive
    }
  }
  onProgress?.(ids.length, ids.length);

  const styleName = styleLabel(req);
  return {
    ...project,
    glyphs,
    // spacing pairs stay valid; bold letters are wider, so tighten kerning a little less
    info: {
      ...project.info,
      styleName,
      style: styleName as FontProject["info"]["style"],
      weight: req.bold ? 700 : 400,
      italic: req.italic,
      italicAngle: req.italic ? -ITALIC_ANGLE : 0,
    },
  };
}
