import type { Contour, Point } from "@/types/font";
import { fitPolyline } from "@/lib/font-engine/fit-curve";
import { contoursBBox, correctDirections, isEmptyBBox, uid } from "@/lib/font-engine/geometry";
import { contoursToPathD } from "@/lib/svg-engine/path-data";
import { smoothPixelPolygon, traceBinaryMaskPolygons } from "./vision";

/** A freehand brush stroke in font units (y-up). */
export interface BrushStroke {
  mode: "pen" | "erase";
  size: number; // brush diameter in font units
  points: Point[];
}

export interface RetraceOptions {
  /** Font units per raster pixel. Smaller = more detail, slower. */
  unitsPerPx?: number;
  /** 0 = off. Higher values blur the raster before thresholding, rounding off wobbles. */
  smooth?: number;
  /** Curve-fit tolerance in font units. */
  error?: number;
  cornerAngle?: number;
  /** Stroke weight change in font units: > 0 makes the letter bolder, < 0 thinner. */
  weight?: number;
}

/**
 * Rasterizes outlines plus brush strokes (pen adds ink, eraser removes it),
 * optionally smooths the bitmap, and traces it back into clean Bézier contours.
 * Everything stays in font units so the letter does not move.
 */
export function retraceContours(contours: Contour[], strokes: BrushStroke[], opts: RetraceOptions = {}): Contour[] {
  const k = opts.unitsPerPx ?? 2;
  const smooth = Math.max(0, opts.smooth ?? 0);
  const weight = opts.weight ?? 0;

  // bounds of outline + strokes
  const box = contoursBBox(contours);
  let xMin = isEmptyBBox(box) ? Infinity : box.xMin;
  let yMin = isEmptyBBox(box) ? Infinity : box.yMin;
  let xMax = isEmptyBBox(box) ? -Infinity : box.xMax;
  let yMax = isEmptyBBox(box) ? -Infinity : box.yMax;
  for (const s of strokes) {
    if (s.mode !== "pen") continue;
    for (const p of s.points) {
      xMin = Math.min(xMin, p.x - s.size);
      yMin = Math.min(yMin, p.y - s.size);
      xMax = Math.max(xMax, p.x + s.size);
      yMax = Math.max(yMax, p.y + s.size);
    }
  }
  if (!isFinite(xMin)) return [];
  const pad = 6 * k + smooth * 4 * k + Math.max(0, weight);
  xMin -= pad;
  yMin -= pad;
  xMax += pad;
  yMax += pad;

  const w = Math.max(4, Math.ceil((xMax - xMin) / k));
  const h = Math.max(4, Math.ceil((yMax - yMin) / k));
  if (w * h > 9_000_000) throw new Error("Letter is too large to edit with the brush.");

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  // font units (y-up) → pixels (y-down)
  ctx.setTransform(1 / k, 0, 0, -1 / k, -xMin / k, yMax / k);
  ctx.fillStyle = "#000";
  ctx.strokeStyle = "#000";
  if (contours.length) {
    const outline = new Path2D(contoursToPathD(contours));
    ctx.fill(outline, "nonzero");
    if (weight !== 0) {
      // grow (bold) or shrink (thin) the ink evenly along the whole outline
      ctx.globalCompositeOperation = weight > 0 ? "source-over" : "destination-out";
      ctx.lineWidth = Math.abs(weight) * 2;
      ctx.lineJoin = "round";
      ctx.stroke(outline);
      ctx.globalCompositeOperation = "source-over";
    }
  }

  for (const s of strokes) {
    if (!s.points.length) continue;
    ctx.globalCompositeOperation = s.mode === "pen" ? "source-over" : "destination-out";
    ctx.lineWidth = s.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(s.points[0].x, s.points[0].y);
    if (s.points.length === 1) ctx.lineTo(s.points[0].x + 0.01, s.points[0].y);
    for (let i = 1; i < s.points.length; i++) ctx.lineTo(s.points[i].x, s.points[i].y);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = "source-over";

  let source: HTMLCanvasElement = canvas;
  if (smooth > 0) {
    const blurred = document.createElement("canvas");
    blurred.width = w;
    blurred.height = h;
    const bctx = blurred.getContext("2d", { willReadFrequently: true })!;
    bctx.filter = `blur(${(smooth * 1.6).toFixed(2)}px)`;
    bctx.drawImage(canvas, 0, 0);
    source = blurred;
  }

  const data = source.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  const binary = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) binary[i] = data[i * 4 + 3] >= 128 ? 1 : 0;

  const minArea = Math.max(4, (14 / k) ** 2);
  const polys = traceBinaryMaskPolygons(binary, w, h, minArea);

  const error = opts.error ?? Math.max(2.5, k * 1.2) + smooth * 0.8;
  const cornerAngle = opts.cornerAngle ?? 42;
  const out: Contour[] = polys.map((poly) => {
    const sm = smoothPixelPolygon(poly);
    const pts = sm.map((p) => ({ x: xMin + p.x * k, y: yMax - p.y * k }));
    return { id: uid(), closed: true, nodes: fitPolyline(pts, true, { error, cornerAngle }) };
  });
  return correctDirections(out, true);
}
