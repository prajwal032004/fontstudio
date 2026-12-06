/**
 * Printable handwriting template (A4 portrait, 300 DPI), black & white.
 *
 * Same layout people naturally use: plain paper, characters written in rows
 * (A–M, N–Z, a–m, n–z, 0–9, symbols). The only printing is very light grey
 * (writing lines, small hints, instructions); thresholding treats it as paper,
 * so only the writer's dark ink is detected. Rows follow the studio's default
 * character sequence, so "Apply sequence" labels every letter in order.
 */

export const TEMPLATE_ROWS: string[] = ["ABCDEFGHIJKLM", "NOPQRSTUVWXYZ", "abcdefghijklm", "nopqrstuvwxyz", "0123456789", "!?.,&@"];
export const TEMPLATE_SEQUENCE = TEMPLATE_ROWS.join("");

const W = 2480;
const H = 3508;
const MARGIN = 170;
const SLOTS = 13;
const SLOT = (W - MARGIN * 2) / SLOTS;
const ROW_PITCH = 400;
const FIRST_BASELINE = 820;
/** Light grey: prints clearly, but sits far above the ink threshold. */
const GUIDE = "#c9c9c9";
const GUIDE_SOFT = "#e2e2e2";

export interface TemplateInk {
  /** CSS font family used to "write" each character (for examples and tests). */
  family: string;
  color?: string;
}

// deterministic jitter so the example looks hand-written, not typeset
const jitter = (i: number, k: number) => {
  const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x) - 0.5;
};

/** Draw the template. Pass `ink` to get a filled-in black & white example instead. */
export function drawHandwritingTemplate(ink?: TemplateInk): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";

  if (!ink) {
    // header + instructions (all light grey)
    ctx.fillStyle = GUIDE;
    ctx.font = "600 60px Inter, system-ui, sans-serif";
    ctx.fillText("Font Studio · Handwriting template", MARGIN, 230);
    ctx.font = "400 38px Inter, system-ui, sans-serif";
    [
      "Write each row on its line with a dark felt-tip or gel pen, in the same order as the small grey hints.",
      "Leave a little space between characters so they don't touch. Keep the paper clean: no doodles or notes.",
      "Photograph straight from above in daylight (or scan), then upload the photo to Font Studio.",
    ].forEach((t, i) => ctx.fillText(t, MARGIN, 320 + i * 58));
    ctx.fillStyle = GUIDE_SOFT;
    ctx.fillRect(MARGIN, 520, W - MARGIN * 2, 3);
  }

  TEMPLATE_ROWS.forEach((row, r) => {
    // a little extra space between letters / small letters / numbers
    const base = FIRST_BASELINE + r * ROW_PITCH + Math.floor(r / 2) * 60;
    const slots = row.length;
    const rowW = slots * SLOT;
    const x0 = MARGIN + (W - MARGIN * 2 - rowW) / 2;

    if (!ink) {
      // writing line + faint x-height line
      ctx.strokeStyle = GUIDE;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(MARGIN, base);
      ctx.lineTo(W - MARGIN, base);
      ctx.stroke();
      ctx.strokeStyle = GUIDE_SOFT;
      ctx.setLineDash([14, 14]);
      ctx.beginPath();
      ctx.moveTo(MARGIN, base - 120);
      ctx.lineTo(W - MARGIN, base - 120);
      ctx.stroke();
      ctx.setLineDash([]);
      // small hints below the line show what goes where
      ctx.fillStyle = GUIDE;
      ctx.font = "500 34px 'JetBrains Mono', ui-monospace, monospace";
      Array.from(row).forEach((ch, i) => {
        const m = ctx.measureText(ch);
        ctx.fillText(ch, x0 + i * SLOT + (SLOT - m.width) / 2, base + 56);
      });
      return;
    }

    // filled-in example: dark ink, slightly irregular like real handwriting
    ctx.fillStyle = ink.color ?? "#111111";
    Array.from(row).forEach((ch, i) => {
      const size = 170 * (1 + jitter(i, r) * 0.12);
      ctx.save();
      ctx.translate(x0 + i * SLOT + SLOT / 2 + jitter(i, r + 9) * 28, base + jitter(i, r + 3) * 14);
      ctx.rotate(jitter(i, r + 5) * 0.08);
      ctx.font = `${size}px ${ink.family}`;
      const m = ctx.measureText(ch);
      ctx.fillText(ch, -m.width / 2, 0);
      ctx.restore();
    });
  });

  if (!ink) {
    ctx.fillStyle = GUIDE;
    ctx.font = "400 32px Inter, system-ui, sans-serif";
    ctx.fillText("Grey lines and hints disappear automatically when you upload. Only your ink becomes the font.", MARGIN, H - 140);
  }
  return c;
}
