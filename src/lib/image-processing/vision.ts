/**
 * Image preprocessing, connected-component character segmentation and
 * hierarchical contour tracing (preserving counters/holes) for Handwriting
 * and Raster-to-Font conversion.
 */
import type { Contour, FontMetrics, Point } from "@/types/font";
import { fitPolyline } from "@/lib/font-engine/fit-curve";
import { correctDirections, polygonArea, uid } from "@/lib/font-engine/geometry";

export interface PreprocessOptions {
  threshold: number; // 0..255 (used when autoThreshold is false, or as offset when true)
  autoThreshold: boolean;
  contrast: number; // 0.5..3.0
  removeBackground: boolean;
  denoise: number; // 0..2
  invert: boolean;
  deskewAngle: number; // degrees (-25..25)
  crop?: { x: number; y: number; w: number; h: number } | null;
}

export interface DetectedRegion {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  area: number;
  row: number;
  assignedChar: string;
}

export interface TraceOptions {
  error: number; // curve fit tolerance in font units (1..12)
  cornerAngle: number; // degrees (20..80)
  minSpeckArea: number; // px^2
  targetHeightRatio: number; // fraction of capHeight (0.6..1.1)
  assignedChar?: string; // optional char hint for baseline/x-height/descender placement
}

export interface ProcessedImage {
  width: number;
  height: number;
  /** 1 = foreground ink, 0 = background */
  binary: Uint8Array;
  /** RGBA preview bytes */
  previewRgba: Uint8ClampedArray;
  estimatedSkewDeg: number;
}

/** Otsu optimal global threshold on an 8-bit grayscale buffer. */
export function otsuThreshold(gray: Uint8Array): number {
  const hist = new Int32Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let maxVar = 0;
  let thresh = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > maxVar) {
      maxVar = v;
      thresh = t;
    }
  }
  return thresh;
}

/** Fast box blur on grayscale image for uneven paper illumination estimation. */
function boxBlurGray(src: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  const tmp = new Float32Array(w * h);
  const out = new Uint8Array(w * h);
  // horizontal pass
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    let count = 0;
    for (let x = 0; x <= Math.min(radius, w - 1); x++) {
      sum += src[row + x];
      count++;
    }
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum / count;
      const addIdx = x + radius + 1;
      const subIdx = x - radius;
      if (addIdx < w) {
        sum += src[row + addIdx];
        count++;
      }
      if (subIdx >= 0) {
        sum -= src[row + subIdx];
        count--;
      }
    }
  }
  // vertical pass
  for (let x = 0; x < w; x++) {
    let sum = 0;
    let count = 0;
    for (let y = 0; y <= Math.min(radius, h - 1); y++) {
      sum += tmp[y * w + x];
      count++;
    }
    for (let y = 0; y < h; y++) {
      out[y * w + x] = Math.round(sum / count);
      const addIdx = y + radius + 1;
      const subIdx = y - radius;
      if (addIdx < h) {
        sum += tmp[addIdx * w + x];
        count++;
      }
      if (subIdx >= 0) {
        sum -= tmp[subIdx * w + x];
        count--;
      }
    }
  }
  return out;
}

/** 3x3 median filter for salt-and-pepper noise removal. */
function medianFilter3x3(src: Uint8Array, w: number, h: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(src.length);
  out.set(src);
  const win = new Uint8Array(9);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      let k = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          win[k++] = src[(y + dy) * w + (x + dx)];
        }
      }
      win.sort();
      out[y * w + x] = win[4];
    }
  }
  return out;
}

/** Rotate grayscale image around center by `angleDeg` using bilinear interpolation. */
function rotateGray(src: Uint8Array, w: number, h: number, angleDeg: number, bgVal = 255): Uint8Array<ArrayBuffer> {
  if (Math.abs(angleDeg) < 0.05) {
    const copy = new Uint8Array(src.length);
    copy.set(src);
    return copy;
  }
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = w / 2;
  const cy = h / 2;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const sx = cos * dx + sin * dy + cx;
      const sy = -sin * dx + cos * dy + cy;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) {
        out[y * w + x] = bgVal;
        continue;
      }
      const fx = sx - x0;
      const fy = sy - y0;
      const v00 = src[y0 * w + x0];
      const v10 = src[y0 * w + x0 + 1];
      const v01 = src[(y0 + 1) * w + x0];
      const v11 = src[(y0 + 1) * w + x0 + 1];
      const v = (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy;
      out[y * w + x] = Math.round(v);
    }
  }
  return out;
}

/** Estimate sheet skew angle (-12..+12 deg, 0.25 deg step) by maximizing horizontal projection variance. */
export function estimateSkewAngle(binary: Uint8Array, w: number, h: number): number {
  const stepX = Math.max(1, Math.floor(w / 280));
  const stepY = Math.max(1, Math.floor(h / 280));
  let bestAngle = 0;
  let bestScore = -1;
  const cx = w / 2;
  const cy = h / 2;

  for (let deg = -12; deg <= 12; deg += 0.25) {
    const rad = (deg * Math.PI) / 180;
    const sin = Math.sin(rad);
    const cos = Math.cos(rad);
    const bins = new Int32Array(h);
    for (let y = 0; y < h; y += stepY) {
      for (let x = 0; x < w; x += stepX) {
        if (!binary[y * w + x]) continue;
        const ry = Math.round(-sin * (x - cx) + cos * (y - cy) + cy);
        if (ry >= 0 && ry < h) bins[ry]++;
      }
    }
    let score = 0;
    for (let i = 0; i < h; i++) score += bins[i] * bins[i];
    if (score > bestScore) {
      bestScore = score;
      bestAngle = deg;
    }
  }
  return Math.round(bestAngle * 4) / 4;
}

/**
 * Full preprocessing pipeline: crop -> grayscale -> illumination removal ->
 * contrast -> denoise -> deskew -> threshold -> binary & preview RGBA.
 */
export function preprocessImageData(
  rgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  opts: PreprocessOptions,
): ProcessedImage {
  const crop = opts.crop ?? { x: 0, y: 0, w: srcW, h: srcH };
  const cx0 = Math.max(0, Math.min(srcW - 1, Math.round(crop.x)));
  const cy0 = Math.max(0, Math.min(srcH - 1, Math.round(crop.y)));
  const w = Math.max(1, Math.min(srcW - cx0, Math.round(crop.w)));
  const h = Math.max(1, Math.min(srcH - cy0, Math.round(crop.h)));

  let gray = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = ((cy0 + y) * srcW + (cx0 + x)) * 4;
      const a = rgba[idx + 3] / 255;
      // Blend transparent pixels onto white paper
      const r = rgba[idx] * a + 255 * (1 - a);
      const g = rgba[idx + 1] * a + 255 * (1 - a);
      const b = rgba[idx + 2] * a + 255 * (1 - a);
      gray[y * w + x] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    }
  }

  if (opts.invert) {
    for (let i = 0; i < gray.length; i++) gray[i] = 255 - gray[i];
  }

  if (opts.removeBackground) {
    const rad = Math.max(8, Math.min(48, Math.round(Math.min(w, h) * 0.04)));
    const bg = boxBlurGray(gray, w, h, rad);
    for (let i = 0; i < gray.length; i++) {
      const norm = (gray[i] / Math.max(24, bg[i])) * 245;
      gray[i] = Math.max(0, Math.min(255, Math.round(norm)));
    }
  }

  if (Math.abs(opts.contrast - 1) > 0.02) {
    for (let i = 0; i < gray.length; i++) {
      const v = (gray[i] - 128) * opts.contrast + 128;
      gray[i] = Math.max(0, Math.min(255, Math.round(v)));
    }
  }

  for (let pass = 0; pass < opts.denoise; pass++) {
    gray = medianFilter3x3(gray, w, h);
  }

  if (Math.abs(opts.deskewAngle) > 0.05) {
    gray = rotateGray(gray, w, h, opts.deskewAngle, 255);
  }

  const thresh = opts.autoThreshold ? Math.max(20, Math.min(240, otsuThreshold(gray) + (opts.threshold - 128))) : opts.threshold;
  const binary = new Uint8Array(w * h);
  const previewRgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < gray.length; i++) {
    const fg = gray[i] < thresh ? 1 : 0;
    binary[i] = fg;
    const p = i * 4;
    if (fg) {
      previewRgba[p] = 236;
      previewRgba[p + 1] = 236;
      previewRgba[p + 2] = 238;
      previewRgba[p + 3] = 255;
    } else {
      previewRgba[p] = 17;
      previewRgba[p + 1] = 18;
      previewRgba[p + 2] = 20;
      previewRgba[p + 3] = 255;
    }
  }

  const estimatedSkewDeg = Math.abs(opts.deskewAngle) < 0.05 ? estimateSkewAngle(binary, w, h) : opts.deskewAngle;
  return { width: w, height: h, binary, previewRgba, estimatedSkewDeg };
}

/**
 * Optionally accelerate grayscale + Otsu/adaptive thresholding via OpenCV.js
 * when loaded in browser; returns null if OpenCV is not ready yet.
 */
export function tryPreprocessWithOpenCV(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  cv: any,
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  opts: PreprocessOptions,
): ProcessedImage | null {
  if (!cv?.Mat) return null;
  let src = null;
  let gray = null;
  let blurred = null;
  let bin = null;
  try {
    src = cv.matFromArray(h, w, cv.CV_8UC4, rgba);
    gray = new cv.Mat();
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
    if (opts.denoise > 0) {
      blurred = new cv.Mat();
      cv.medianBlur(gray, blurred, opts.denoise >= 2 ? 5 : 3);
    } else {
      blurred = gray;
    }
    bin = new cv.Mat();
    if (opts.autoThreshold) {
      cv.threshold(blurred, bin, 0, 255, cv.THRESH_BINARY_INV | cv.THRESH_OTSU);
    } else {
      cv.threshold(blurred, bin, opts.threshold, 255, cv.THRESH_BINARY_INV);
    }
    const rawBin = bin.data as Uint8Array;
    const binary = new Uint8Array(w * h);
    const previewRgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < binary.length; i++) {
      const fg = rawBin[i] > 0 ? 1 : 0;
      binary[i] = opts.invert ? (fg ? 0 : 1) : fg;
      const p = i * 4;
      previewRgba[p] = binary[i] ? 236 : 17;
      previewRgba[p + 1] = binary[i] ? 236 : 18;
      previewRgba[p + 2] = binary[i] ? 238 : 20;
      previewRgba[p + 3] = 255;
    }
    return {
      width: w,
      height: h,
      binary,
      previewRgba,
      estimatedSkewDeg: estimateSkewAngle(binary, w, h),
    };
  } catch {
    return null;
  } finally {
    src?.delete();
    gray?.delete();
    if (blurred && blurred !== gray) blurred.delete();
    bin?.delete();
  }
}

/**
 * Connected-component character region detection with bounding-box merging
 * for close dots/accents (e.g. 'i', 'j') and reading-order sorting.
 */
export function detectCharacters(
  binary: Uint8Array,
  w: number,
  h: number,
  opts: { minSize?: number; mergeDotGap?: number } = {},
): DetectedRegion[] {
  const minSize = opts.minSize ?? 3;
  const mergeGap = opts.mergeDotGap ?? Math.max(4, Math.round(Math.min(w, h) * 0.015));
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  const boxes: { x0: number; y0: number; x1: number; y1: number; area: number }[] = [];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const start = y * w + x;
      if (!binary[start] || visited[start]) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;
      let x0 = x, x1 = x, y0 = y, y1 = y, area = 0;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % w;
        const cy = (cur - cx) / w;
        area++;
        if (cx < x0) x0 = cx;
        if (cx > x1) x1 = cx;
        if (cy < y0) y0 = cy;
        if (cy > y1) y1 = cy;

        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            if (nx < 0 || nx >= w) continue;
            const nIdx = ny * w + nx;
            if (binary[nIdx] && !visited[nIdx]) {
              visited[nIdx] = 1;
              queue[tail++] = nIdx;
            }
          }
        }
      }

      const bw = x1 - x0 + 1;
      const bh = y1 - y0 + 1;
      // Reject huge border artifacts (> 40% of image) and single-pixel dust (< 4px area)
      if ((bw >= minSize || bh >= minSize) && area >= 4 && bw < w * 0.45 && bh < h * 0.45) {
        boxes.push({ x0, y0, x1, y1, area });
      }
    }
  }

  // Estimate typical glyph height from main letter bodies (h >= 8) so dots don't skew medianH
  const bodyHeights = boxes
    .map((b) => b.y1 - b.y0 + 1)
    .filter((bh) => bh >= 8)
    .sort((a, b) => a - b);
  const medianH = bodyHeights.length ? bodyHeights[Math.floor(bodyHeights.length * 0.5)] : 32;
  const maxDotGap = Math.max(mergeGap * 2.2, Math.round(medianH * 0.65));

  // Merge small dots/accents (i, j, !, ?) into their nearest vertically aligned body
  const merged = new Array<boolean>(boxes.length).fill(false);
  for (let j = 0; j < boxes.length; j++) {
    if (merged[j]) continue;
    const dot = boxes[j];
    const dotW = dot.x1 - dot.x0 + 1;
    const dotH = dot.y1 - dot.y0 + 1;
    // Only tiny dot/accent-like pieces can be absorbed into a larger body
    if (dotH > medianH * 0.45 || dotW > medianH * 0.6) continue;

    let bestIdx = -1;
    let bestDist = Infinity;
    const dotCx = (dot.x0 + dot.x1) / 2;
    const dotCy = (dot.y0 + dot.y1) / 2;

    for (let i = 0; i < boxes.length; i++) {
      if (i === j || merged[i]) continue;
      const body = boxes[i];
      if (body.area < dot.area * 1.4) continue;
      const bodyW = body.x1 - body.x0 + 1;
      const horizOverlap = Math.min(body.x1, dot.x1) - Math.max(body.x0, dot.x0);
      const bodyCx = (body.x0 + body.x1) / 2;
      const horizCenterDist = Math.abs(bodyCx - dotCx);
      const alignedX = horizOverlap >= -Math.max(4, Math.min(bodyW, dotW) * 0.45) || horizCenterDist < Math.max(bodyW, dotW) * 0.5;
      const vertGap = Math.max(body.y0, dot.y0) - Math.min(body.y1, dot.y1);
      if (alignedX && vertGap >= -6 && vertGap <= maxDotGap) {
        const d = Math.hypot(bodyCx - dotCx, (body.y0 + body.y1) / 2 - dotCy);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
    }

    if (bestIdx >= 0) {
      const a = boxes[bestIdx];
      a.x0 = Math.min(a.x0, dot.x0);
      a.y0 = Math.min(a.y0, dot.y0);
      a.x1 = Math.max(a.x1, dot.x1);
      a.y1 = Math.max(a.y1, dot.y1);
      a.area += dot.area;
      merged[j] = true;
    }
  }

  const active = boxes.filter((_, i) => !merged[i]);
  if (active.length === 0) return [];

  // Estimate dominant line slope from nearest horizontal-neighbor pairs so tilted rows stay intact
  const slopes: number[] = [];
  for (let i = 0; i < active.length; i++) {
    const a = active[i];
    const ax = (a.x0 + a.x1) / 2;
    const ay = (a.y0 + a.y1) / 2;
    let bestDx = Infinity;
    let bestSlope = 0;
    for (let j = 0; j < active.length; j++) {
      if (i === j) continue;
      const b = active[j];
      const bx = (b.x0 + b.x1) / 2;
      const by = (b.y0 + b.y1) / 2;
      const dx = bx - ax;
      const dy = by - ay;
      if (dx > 4 && dx < medianH * 4.5 && Math.abs(dy) < medianH * 0.9 && dx < bestDx) {
        bestDx = dx;
        bestSlope = dy / dx;
      }
    }
    if (bestDx < Infinity) slopes.push(bestSlope);
  }
  slopes.sort((a, b) => a - b);
  const rawSlope = slopes.length ? slopes[Math.floor(slopes.length / 2)] : 0;
  const slope = Math.max(-0.35, Math.min(0.35, rawSlope));

  // Project onto slope-corrected reading coordinates (preserving y0/y1 spans for ascender/descender overlap)
  const withProj = active.map((b) => {
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    const shift = slope * cx;
    return {
      b,
      y0Proj: b.y0 - shift,
      y1Proj: b.y1 - shift,
      yProj: cy - shift,
      xProj: cx + slope * cy,
    };
  });

  withProj.sort((a, b) => a.yProj - b.yProj);
  const rowTol = Math.max(12, medianH * 0.65);
  const rows: { items: typeof withProj; minY: number; maxY: number; meanY: number }[] = [];

  for (const item of withProj) {
    let bestRow: (typeof rows)[number] | null = null;
    let bestScore = Infinity;
    const itemH = Math.max(1, item.y1Proj - item.y0Proj);

    for (const r of rows) {
      // Check vertical span overlap against the row's core band [minY..maxY]
      const overlap = Math.min(r.maxY, item.y1Proj) - Math.max(r.minY, item.y0Proj);
      const overlapRatio = overlap / Math.min(itemH, Math.max(1, r.maxY - r.minY));
      const centerDiff = Math.abs(r.meanY - item.yProj);
      if ((overlapRatio >= 0.3 || centerDiff < rowTol) && centerDiff < bestScore) {
        bestScore = centerDiff;
        bestRow = r;
      }
    }

    if (bestRow) {
      bestRow.items.push(item);
      // Use median/average core bounds so one tall ascender doesn't stretch the row into the next line
      const n = bestRow.items.length;
      bestRow.meanY = bestRow.items.reduce((s, it) => s + it.yProj, 0) / n;
      const ys0 = bestRow.items.map((it) => it.y0Proj).sort((a, b) => a - b);
      const ys1 = bestRow.items.map((it) => it.y1Proj).sort((a, b) => a - b);
      bestRow.minY = ys0[Math.floor(n * 0.35)];
      bestRow.maxY = ys1[Math.floor(n * 0.65)];
    } else {
      rows.push({ items: [item], minY: item.y0Proj, maxY: item.y1Proj, meanY: item.yProj });
    }
  }

  rows.sort((r1, r2) => r1.meanY - r2.meanY);
  return rows.flatMap((r, rowIdx) =>
    r.items
      .sort((a, b) => a.xProj - b.xProj)
      .map((it) => ({
        id: uid("reg"),
        x: it.b.x0,
        y: it.b.y0,
        w: it.b.x1 - it.b.x0 + 1,
        h: it.b.y1 - it.b.y0 + 1,
        area: it.b.area,
        row: rowIdx,
        assignedChar: "",
      })),
  );
}

/**
 * Extract all outer and inner (counter/hole) contours from a binary grid
 * using marching-squares contour extraction on a 1px-padded mask.
 * Marching squares on pixel corners guarantees closed, non-intersecting loops
 * with exact topological separation of outer boundaries and internal holes!
 */
export function traceBinaryMaskPolygons(binary: Uint8Array, w: number, h: number, minArea = 6): Point[][] {
  // Pad by 1 pixel of 0s around all sides so boundary loops always close cleanly
  const pw = w + 2;
  const ph = h + 2;
  const grid = new Uint8Array(pw * ph);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      grid[(y + 1) * pw + (x + 1)] = binary[y * w + x];
    }
  }

  // Directed boundary edges between pixel corners (0..pw, 0..ph)
  // For each foreground pixel (x,y), emit 4 CCW (in y-down) half-edges around the pixel,
  // cancelling shared internal edges so only true boundary cycles remain.
  type Edge = { x0: number; y0: number; x1: number; y1: number };
  const edgeMap = new Map<string, Edge[]>();
  const key = (x: number, y: number) => `${x},${y}`;

  const hEdges = new Int8Array(pw * (ph + 1)); // +1 if edge left->right, -1 if right->left
  const vEdges = new Int8Array((pw + 1) * ph); // +1 if edge top->bottom, -1 if bottom->top

  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < pw; x++) {
      if (!grid[y * pw + x]) continue;
      // top edge (x,y)->(x+1,y) if pixel above is 0
      if (y === 0 || !grid[(y - 1) * pw + x]) hEdges[y * pw + x] = 1;
      // bottom edge (x+1,y+1)->(x,y+1) if pixel below is 0
      if (y === ph - 1 || !grid[(y + 1) * pw + x]) hEdges[(y + 1) * pw + x] = -1;
      // left edge (x,y+1)->(x,y) if pixel left is 0
      if (x === 0 || !grid[y * pw + (x - 1)]) vEdges[y * (pw + 1) + x] = -1;
      // right edge (x+1,y)->(x+1,y+1) if pixel right is 0
      if (x === pw - 1 || !grid[y * pw + (x + 1)]) vEdges[y * (pw + 1) + (x + 1)] = 1;
    }
  }

  const pushEdge = (x0: number, y0: number, x1: number, y1: number) => {
    const k = key(x0, y0);
    const list = edgeMap.get(k);
    if (list) list.push({ x0, y0, x1, y1 });
    else edgeMap.set(k, [{ x0, y0, x1, y1 }]);
  };

  for (let y = 0; y <= ph; y++) {
    for (let x = 0; x < pw; x++) {
      const v = hEdges[y * pw + x];
      if (v === 1) pushEdge(x, y, x + 1, y);
      else if (v === -1) pushEdge(x + 1, y, x, y);
    }
  }
  for (let y = 0; y < ph; y++) {
    for (let x = 0; x <= pw; x++) {
      const v = vEdges[y * (pw + 1) + x];
      if (v === 1) pushEdge(x, y, x, y + 1);
      else if (v === -1) pushEdge(x, y + 1, x, y);
    }
  }

  const polygons: Point[][] = [];
  for (const [startKey, list] of edgeMap) {
    while (list.length > 0) {
      const first = list.pop()!;
      const pts: Point[] = [{ x: first.x0 - 1, y: first.y0 - 1 }];
      let curX = first.x1;
      let curY = first.y1;
      let prevDx = first.x1 - first.x0;
      let prevDy = first.y1 - first.y0;
      let guard = 0;

      while (`${curX},${curY}` !== startKey && guard++ < pw * ph * 4) {
        pts.push({ x: curX - 1, y: curY - 1 });
        const nextList = edgeMap.get(`${curX},${curY}`);
        if (!nextList?.length) break;
        // If two edges meet at a checkerboard corner, turn right/keep consistent winding
        let pickIdx = 0;
        if (nextList.length > 1) {
          let bestCross = -Infinity;
          for (let i = 0; i < nextList.length; i++) {
            const dx = nextList[i].x1 - nextList[i].x0;
            const dy = nextList[i].y1 - nextList[i].y0;
            const c = prevDx * dy - prevDy * dx;
            if (c > bestCross) {
              bestCross = c;
              pickIdx = i;
            }
          }
        }
        const [edge] = nextList.splice(pickIdx, 1);
        prevDx = edge.x1 - edge.x0;
        prevDy = edge.y1 - edge.y0;
        curX = edge.x1;
        curY = edge.y1;
      }

      // Remove collinear stair-step midpoints for cleaner curve fitting
      const simplified: Point[] = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[(i - 1 + pts.length) % pts.length];
        const b = pts[i];
        const c = pts[(i + 1) % pts.length];
        if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) !== 0) {
          simplified.push(b);
        }
      }
      if (simplified.length >= 3 && Math.abs(polygonArea(simplified)) >= minArea) {
        polygons.push(simplified);
      }
    }
  }
  return polygons;
}

/**
 * Removes the pixel staircase from a traced outline: resamples the closed
 * polygon at even spacing, then applies a circular Gaussian average. Sharp
 * pen corners soften slightly, and edges come out smooth like real ink.
 */
export function smoothPixelPolygon(poly: Point[], spacing = 0.75, sigma = 1.5): Point[] {
  const n = poly.length;
  if (n < 4) return poly;
  // perimeter + resample
  let perim = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    perim += Math.hypot(b.x - a.x, b.y - a.y);
  }
  const count = Math.max(8, Math.round(perim / spacing));
  const step = perim / count;
  const pts: Point[] = [];
  let seg = 0;
  let segPos = 0;
  let segLen = Math.hypot(poly[1].x - poly[0].x, poly[1].y - poly[0].y);
  for (let k = 0; k < count; k++) {
    const target = k * step;
    while (segPos + segLen < target && seg < n - 1) {
      segPos += segLen;
      seg++;
      const a = poly[seg];
      const b = poly[(seg + 1) % n];
      segLen = Math.hypot(b.x - a.x, b.y - a.y);
    }
    const a = poly[seg];
    const b = poly[(seg + 1) % n];
    const t = segLen > 0 ? Math.min(1, (target - segPos) / segLen) : 0;
    pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  // small shapes (dots, commas) get proportionally less smoothing
  const sig = Math.min(sigma / spacing, count / 10);
  const radius = Math.max(1, Math.ceil(sig * 2.5));
  const weights: number[] = [];
  let wsum = 0;
  for (let j = -radius; j <= radius; j++) {
    const w = Math.exp(-(j * j) / (2 * sig * sig));
    weights.push(w);
    wsum += w;
  }
  const out: Point[] = new Array(count);
  for (let i = 0; i < count; i++) {
    let x = 0;
    let y = 0;
    for (let j = -radius; j <= radius; j++) {
      const q = pts[(i + j + count) % count];
      const w = weights[j + radius];
      x += q.x * w;
      y += q.y * w;
    }
    out[i] = { x: x / wsum, y: y / wsum };
  }
  return out;
}

/**
 * Trace a cropped region of a binary image into font-unit Bézier Contours.
 * Preserves outer contours and internal holes (`correctDirections`).
 */
export function traceRegionToContours(
  binary: Uint8Array,
  imgW: number,
  imgH: number,
  box: { x: number; y: number; w: number; h: number },
  metrics: FontMetrics,
  opts: TraceOptions,
): { contours: Contour[]; advanceWidth: number } {
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const w = Math.max(1, Math.min(imgW - x0, Math.ceil(box.w)));
  const h = Math.max(1, Math.min(imgH - y0, Math.ceil(box.h)));

  const sub = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      sub[y * w + x] = binary[(y0 + y) * imgW + (x0 + x)];
    }
  }

  const polys = traceBinaryMaskPolygons(sub, w, h, opts.minSpeckArea);
  if (polys.length === 0) {
    return { contours: [], advanceWidth: metrics.defaultAdvanceWidth };
  }

  // Character-aware vertical placement (baseline, x-height, ascender, descender)
  const ch = opts.assignedChar?.trim() ?? "";
  let targetH = metrics.capHeight * opts.targetHeightRatio;
  let baselineOffset = 0;

  if (ch) {
    if ("acemnorsuvwxz".includes(ch)) {
      targetH = metrics.xHeight * opts.targetHeightRatio;
    } else if ("bdfhiklt".includes(ch)) {
      targetH = Math.max(metrics.capHeight, metrics.ascender * 0.96) * opts.targetHeightRatio;
    } else if ("gpqy".includes(ch)) {
      targetH = (metrics.xHeight - metrics.descender * 0.85) * opts.targetHeightRatio;
      baselineOffset = metrics.descender * 0.85;
    } else if (ch === "j") {
      targetH = (metrics.ascender * 0.94 - metrics.descender * 0.85) * opts.targetHeightRatio;
      baselineOffset = metrics.descender * 0.85;
    } else if (ch === ".") {
      targetH = metrics.xHeight * 0.24 * opts.targetHeightRatio;
    } else if (ch === ",") {
      targetH = metrics.xHeight * 0.36 * opts.targetHeightRatio;
      baselineOffset = -metrics.xHeight * 0.14;
    } else if (ch === "-") {
      targetH = metrics.xHeight * 0.16 * opts.targetHeightRatio;
      baselineOffset = metrics.xHeight * 0.42;
    } else if (ch === ":" || ch === ";") {
      targetH = metrics.xHeight * 0.85 * opts.targetHeightRatio;
      if (ch === ";") baselineOffset = -metrics.xHeight * 0.12;
    }
  }

  const scale = targetH / Math.max(1, h);
  const sb = metrics.defaultSideBearing;

  // Fit tolerance never smaller than ~1 source pixel, otherwise curves follow the pixel staircase.
  const fitError = Math.max(opts.error, scale * 0.9);
  const rawContours: Contour[] = polys.map((poly) => {
    const smoothed = smoothPixelPolygon(poly);
    const fontPts = smoothed.map((p) => ({
      x: p.x * scale + sb,
      y: (h - p.y) * scale + baselineOffset,
    }));
    const nodes = fitPolyline(fontPts, true, { error: fitError, cornerAngle: opts.cornerAngle });
    return { id: uid(), closed: true, nodes };
  });

  const oriented = correctDirections(rawContours, true);
  const advanceWidth = Math.max(Math.round(w * scale + sb * 2), Math.round(metrics.unitsPerEm * 0.25));
  return { contours: oriented, advanceWidth };
}

/** Generate a clean synthetic handwriting worksheet image so users can test immediately. */
export function generateSampleHandwritingSheet(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 700;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#f7f5ef";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle paper guide lines (removed during background removal / thresholding)
  ctx.strokeStyle = "#e2ddd0";
  ctx.lineWidth = 1;
  const rows = [
    "ABCDEFGHIJKLM",
    "NOPQRSTUVWXYZ",
    "abcdefghijklm",
    "nopqrstuvwxyz",
    "0123456789!?&",
  ];
  ctx.fillStyle = "#1a1918";
  ctx.textBaseline = "alphabetic";
  rows.forEach((row, rIdx) => {
    const baseY = 120 + rIdx * 120;
    ctx.beginPath();
    ctx.moveTo(40, baseY);
    ctx.lineTo(1160, baseY);
    ctx.stroke();

    Array.from(row).forEach((ch, cIdx) => {
      ctx.save();
      const x = 68 + cIdx * 84;
      const tilt = ((cIdx + rIdx) % 3 - 1) * 0.04;
      ctx.translate(x, baseY);
      ctx.rotate(tilt);
      ctx.font = `italic ${56 + ((cIdx * 7) % 6)}px Georgia, serif`;
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    });
  });
  return canvas;
}
