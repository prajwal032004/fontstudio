/**
 * CFF (PostScript outline) table generation via opentype.js.
 *
 * opentype.js writes a complete OpenType font; we only keep its 'CFF ' table
 * and generate all other tables ourselves so that metrics, naming and
 * kerning are consistent with the TrueType flavour.
 */
import type { FontProject } from "@/types/font";
import type { CompiledGlyph } from "./compile";
import { readTableDirectory } from "./sfnt-reader";

export async function loadOpentype() {
  const mod = await import("opentype.js");
  return (mod as unknown as { default?: typeof mod }).default ?? mod;
}

export async function buildCFF(glyphs: CompiledGlyph[], p: FontProject, names: Record<number, string>): Promise<Uint8Array> {
  const opentype = await loadOpentype();
  const otGlyphs = glyphs.map((g) => {
    const path = new opentype.Path();
    for (const c of g.contours) {
      const n = c.nodes;
      if (n.length < 2) continue;
      path.moveTo(n[0].x, n[0].y);
      for (let i = 0; i < n.length; i++) {
        const a = n[i];
        const b = n[(i + 1) % n.length];
        if (!a.out && !b.in) {
          if (i < n.length - 1) path.lineTo(b.x, b.y);
          else if (b.x !== a.x || b.y !== a.y) path.lineTo(b.x, b.y);
        } else {
          const c1 = a.out ?? a;
          const c2 = b.in ?? b;
          path.curveTo(c1.x, c1.y, c2.x, c2.y, b.x, b.y);
        }
      }
      path.close();
    }
    return new opentype.Glyph({
      name: g.name,
      unicode: g.unicode ?? undefined,
      advanceWidth: g.advance,
      path,
    });
  });
  const font = new opentype.Font({
    familyName: names[16] ?? names[1],
    styleName: names[17] ?? names[2],
    unitsPerEm: p.metrics.unitsPerEm,
    ascender: p.metrics.ascender,
    descender: p.metrics.descender,
    glyphs: otGlyphs,
    copyright: p.info.copyright,
    designer: p.info.designer || undefined,
    manufacturer: p.info.manufacturer || undefined,
  });
  const buffer = new Uint8Array(font.toArrayBuffer());
  const dir = readTableDirectory(buffer);
  const t = dir.tables.find((x) => x.tag === "CFF ");
  if (!t) throw new Error("opentype.js did not produce a CFF table");
  return buffer.slice(t.offset, t.offset + t.length);
}
