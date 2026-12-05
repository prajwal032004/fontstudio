/**
 * Parse and validate SVG files into font-unit Contours.
 * Supports <path>, <rect>, <circle>, <ellipse>, <polygon>, <polyline>, <line>,
 * nested <g transform="..."> matrices, viewBox normalization, y-down -> y-up flip,
 * and counter/hole orientation preservation.
 */
import type { Contour, FontMetrics, Point } from "@/types/font";
import {
  applyMatrix,
  contoursBBox,
  correctDirections,
  isEmptyBBox,
  multiply,
  roundContour,
  transformContour,
  uid,
  type Matrix,
} from "@/lib/font-engine/geometry";
import { parsePathData } from "@/lib/svg-engine/path-data";

const KAPPA = 0.5522847498;

export interface SvgImportResult {
  contours: Contour[];
  advanceWidth: number;
  warnings: string[];
}

function parseTransformAttr(attr: string | null): Matrix {
  let m: Matrix = [1, 0, 0, 1, 0, 0];
  if (!attr) return m;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(attr))) {
    const fn = match[1];
    const nums = match[2]
      .trim()
      .split(/[\s,]+/)
      .map(Number)
      .filter((n) => isFinite(n));
    let next: Matrix = [1, 0, 0, 1, 0, 0];
    if (fn === "matrix" && nums.length >= 6) {
      next = [nums[0], nums[1], nums[2], nums[3], nums[4], nums[5]];
    } else if (fn === "translate") {
      next = [1, 0, 0, 1, nums[0] ?? 0, nums[1] ?? 0];
    } else if (fn === "scale") {
      const sx = nums[0] ?? 1;
      const sy = nums[1] ?? sx;
      next = [sx, 0, 0, sy, 0, 0];
    } else if (fn === "rotate") {
      const rad = ((nums[0] ?? 0) * Math.PI) / 180;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      if (nums.length >= 3) {
        const cx = nums[1];
        const cy = nums[2];
        next = multiply([1, 0, 0, 1, cx, cy], multiply([c, s, -s, c, 0, 0], [1, 0, 0, 1, -cx, -cy]));
      } else {
        next = [c, s, -s, c, 0, 0];
      }
    } else if (fn === "skewX") {
      next = [1, 0, Math.tan(((nums[0] ?? 0) * Math.PI) / 180), 1, 0, 0];
    } else if (fn === "skewY") {
      next = [1, Math.tan(((nums[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0];
    }
    m = multiply(m, next);
  }
  return m;
}

function parsePoints(attr: string | null): Point[] {
  if (!attr) return [];
  const nums = attr
    .trim()
    .split(/[\s,]+/)
    .map(Number)
    .filter((n) => isFinite(n));
  const pts: Point[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push({ x: nums[i], y: nums[i + 1] });
  return pts;
}

function shapeToContours(el: Element): Contour[] {
  const tag = el.tagName.toLowerCase();
  const num = (k: string, def = 0) => {
    const v = parseFloat(el.getAttribute(k) ?? "");
    return isFinite(v) ? v : def;
  };
  if (tag === "path") {
    const d = el.getAttribute("d") ?? "";
    return parsePathData(d);
  }
  if (tag === "rect") {
    const x = num("x");
    const y = num("y");
    const w = num("width");
    const h = num("height");
    if (w <= 0 || h <= 0) return [];
    return [
      {
        id: uid(),
        closed: true,
        nodes: [
          { x, y, type: "corner", in: null, out: null },
          { x: x + w, y, type: "corner", in: null, out: null },
          { x: x + w, y: y + h, type: "corner", in: null, out: null },
          { x, y: y + h, type: "corner", in: null, out: null },
        ],
      },
    ];
  }
  if (tag === "circle" || tag === "ellipse") {
    const cx = num("cx");
    const cy = num("cy");
    const rx = tag === "circle" ? num("r") : num("rx");
    const ry = tag === "circle" ? num("r") : num("ry");
    if (rx <= 0 || ry <= 0) return [];
    const kx = rx * KAPPA;
    const ky = ry * KAPPA;
    return [
      {
        id: uid(),
        closed: true,
        nodes: [
          { x: cx, y: cy - ry, type: "smooth", in: { x: cx - kx, y: cy - ry }, out: { x: cx + kx, y: cy - ry } },
          { x: cx + rx, y: cy, type: "smooth", in: { x: cx + rx, y: cy - ky }, out: { x: cx + rx, y: cy + ky } },
          { x: cx, y: cy + ry, type: "smooth", in: { x: cx + kx, y: cy + ry }, out: { x: cx - kx, y: cy + ry } },
          { x: cx - rx, y: cy, type: "smooth", in: { x: cx - rx, y: cy + ky }, out: { x: cx - rx, y: cy - ky } },
        ],
      },
    ];
  }
  if (tag === "polygon" || tag === "polyline") {
    const pts = parsePoints(el.getAttribute("points"));
    if (pts.length < 2) return [];
    return [
      {
        id: uid(),
        closed: tag === "polygon",
        nodes: pts.map((p) => ({ x: p.x, y: p.y, type: "corner", in: null, out: null })),
      },
    ];
  }
  if (tag === "line") {
    return [
      {
        id: uid(),
        closed: false,
        nodes: [
          { x: num("x1"), y: num("y1"), type: "corner", in: null, out: null },
          { x: num("x2"), y: num("y2"), type: "corner", in: null, out: null },
        ],
      },
    ];
  }
  return [];
}

export function importSvgText(
  svgText: string,
  metrics: FontMetrics,
  opts: { scaleToCapHeight?: boolean; targetScale?: number } = {},
): SvgImportResult {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, "image/svg+xml");
  const parseErr = doc.querySelector("parsererror");
  if (parseErr) {
    throw new Error("Malformed SVG XML: " + (parseErr.textContent?.slice(0, 120) ?? "syntax error"));
  }
  const svg = doc.documentElement;
  if (!svg || svg.tagName.toLowerCase() !== "svg") {
    throw new Error("File does not contain a root <svg> element.");
  }

  const warnings: string[] = [];
  if (doc.querySelector("text, image")) {
    warnings.push("Embedded <text> or raster <image> elements were skipped; convert text to paths first.");
  }

  // Parse viewBox
  let vbX = 0, vbY = 0, vbW = 0, vbH = 0;
  const vbAttr = svg.getAttribute("viewBox");
  if (vbAttr) {
    const nums = vbAttr.trim().split(/[\s,]+/).map(Number);
    if (nums.length === 4 && nums.every(isFinite) && nums[2] > 0 && nums[3] > 0) {
      [vbX, vbY, vbW, vbH] = nums;
    }
  }
  if (vbW <= 0 || vbH <= 0) {
    vbW = parseFloat(svg.getAttribute("width") ?? "") || 1000;
    vbH = parseFloat(svg.getAttribute("height") ?? "") || 1000;
  }

  const rawContours: Contour[] = [];
  const walk = (el: Element, accMatrix: Matrix) => {
    const local = parseTransformAttr(el.getAttribute("transform"));
    const curM = multiply(accMatrix, local);
    const tag = el.tagName.toLowerCase();
    if (tag === "defs" || tag === "clippath" || tag === "mask") return;

    const shapes = shapeToContours(el);
    for (const c of shapes) {
      rawContours.push(transformContour(c, curM));
    }
    for (const child of Array.from(el.children)) {
      walk(child, curM);
    }
  };
  walk(svg, [1, 0, 0, 1, 0, 0]);

  if (rawContours.length === 0) {
    throw new Error("No vector paths or shapes found in this SVG.");
  }

  // Normalize viewBox -> font units (flip y-down -> y-up)
  const scale = opts.scaleToCapHeight !== false ? (metrics.capHeight / vbH) * (opts.targetScale ?? 1) : (opts.targetScale ?? 1);
  const flipped = rawContours.map((c) => {
    const m: Matrix = [scale, 0, 0, -scale, -vbX * scale, (vbY + vbH) * scale];
    return transformContour(c, m);
  });

  // Shift so bottom sits on baseline (yMin -> 0) and left bearing matches defaultSideBearing
  const bbox = contoursBBox(flipped);
  const sb = metrics.defaultSideBearing;
  const dx = isEmptyBBox(bbox) ? 0 : sb - bbox.xMin;
  const dy = isEmptyBBox(bbox) ? 0 : -bbox.yMin;

  const shifted = flipped.map((c) =>
    roundContour(
      transformContour(c, [1, 0, 0, 1, dx, dy]),
      0.5,
    ),
  );
  const oriented = correctDirections(shifted, true);
  const finalBox = contoursBBox(oriented);
  const advanceWidth = isEmptyBBox(finalBox)
    ? metrics.defaultAdvanceWidth
    : Math.max(Math.round(finalBox.xMax + sb), Math.round(metrics.unitsPerEm * 0.25));

  // Verify points finite
  for (const c of oriented) {
    for (const n of c.nodes) {
      const p = applyMatrix([1, 0, 0, 1, 0, 0], n);
      if (!isFinite(p.x) || !isFinite(p.y)) {
        throw new Error("SVG contains non-finite coordinates.");
      }
    }
  }

  return { contours: oriented, advanceWidth, warnings };
}
