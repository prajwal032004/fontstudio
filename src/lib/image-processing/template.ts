/**
 * Printable handwriting template (A4 portrait, 300 DPI).
 *
 * Every guide (boxes, baselines, labels, instructions) is drawn in a light
 * "drop-out" blue. Thresholding treats that blue as paper, so only the
 * writer's dark ink is detected. Cells follow the studio's default character
 * sequence in reading order, so "Apply sequence" labels every letter.
 */

export const TEMPLATE_ROWS: string[][] = [
  ["ABCDEFGHIJ", "KLMNOPQRST", "UVWXYZ"],
  ["abcdefghij", "klmnopqrst", "uvwxyz"],
  ["0123456789", "!?.,&@"],
];
export const TEMPLATE_SECTIONS = ["Capitals", "Small letters", "Numbers & symbols"];
export const TEMPLATE_SEQUENCE = TEMPLATE_ROWS.flat().join("");

const W = 2480;
const H = 3508;
const MARGIN = 150;
const COLS = 10;
const GAP = 22;
const CELL_W = (W - MARGIN * 2 - GAP * (COLS - 1)) / COLS;
const CELL_H = 292;
/** Light blue that prints clearly but sits far above the ink threshold. */
const GUIDE = "#a9cbf2";
const GUIDE_SOFT = "#d3e5fa";

export interface TemplateInk {
  /** CSS font family used to "write" each cell (for examples and tests). */
  family: string;
  color?: string;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draw the template. Pass `ink` to fill every cell with a sample written in that font. */
export function drawHandwritingTemplate(ink?: TemplateInk): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  // ---- header (all in drop-out blue) ----
  ctx.fillStyle = GUIDE;
  ctx.textBaseline = "alphabetic";
  ctx.font = "600 64px Inter, system-ui, sans-serif";
  ctx.fillText("Font Studio · Handwriting template", MARGIN, 230);
  ctx.font = "400 38px Inter, system-ui, sans-serif";
  const tips = [
    "1  Print at 100% on white A4 paper.  2  Write one character per box with a dark felt-tip or gel pen.",
    "3  Sit letters on the baseline; small letters reach the dashed line.  4  Stay inside the box, don't touch the edges.",
    "5  Photograph straight from above in even light (or scan), then upload it to Font Studio.",
  ];
  tips.forEach((t, i) => ctx.fillText(t, MARGIN, 310 + i * 56));
  ctx.strokeStyle = GUIDE_SOFT;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(MARGIN, 470);
  ctx.lineTo(W - MARGIN, 470);
  ctx.stroke();

  // ---- cells ----
  let y = 540;
  TEMPLATE_ROWS.forEach((rows, si) => {
    ctx.fillStyle = GUIDE;
    ctx.font = "600 36px Inter, system-ui, sans-serif";
    ctx.fillText(TEMPLATE_SECTIONS[si].toUpperCase(), MARGIN, y + 8);
    y += 36;
    rows.forEach((row) => {
      Array.from(row).forEach((ch, ci) => {
        const x = MARGIN + ci * (CELL_W + GAP);
        // box
        ctx.strokeStyle = GUIDE;
        ctx.lineWidth = 3;
        roundRect(ctx, x, y, CELL_W, CELL_H, 18);
        ctx.stroke();
        // writing guides: baseline (solid) and x-height (dashed)
        const base = y + CELL_H * 0.76;
        const xh = y + CELL_H * 0.46;
        ctx.strokeStyle = GUIDE_SOFT;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x + 14, base);
        ctx.lineTo(x + CELL_W - 14, base);
        ctx.stroke();
        ctx.setLineDash([12, 12]);
        ctx.beginPath();
        ctx.moveTo(x + 14, xh);
        ctx.lineTo(x + CELL_W - 14, xh);
        ctx.stroke();
        ctx.setLineDash([]);
        // label
        ctx.fillStyle = GUIDE;
        ctx.font = "500 30px 'JetBrains Mono', ui-monospace, monospace";
        ctx.fillText(ch, x + 16, y + 42);

        if (ink) {
          ctx.fillStyle = ink.color ?? "#15161a";
          const size = CELL_H * 0.62;
          ctx.font = `${size}px ${ink.family}`;
          const m = ctx.measureText(ch);
          ctx.fillText(ch, x + (CELL_W - m.width) / 2, base);
        }
      });
      y += CELL_H + GAP;
    });
    y += 40;
  });

  // footer
  ctx.fillStyle = GUIDE;
  ctx.font = "400 32px Inter, system-ui, sans-serif";
  ctx.fillText("Blue guides disappear automatically when you upload. Only your ink becomes the font.", MARGIN, H - 120);
  return c;
}
