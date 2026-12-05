/* Minimal type declarations for the parts of opentype.js 2.x used here. */
declare module "opentype.js" {
  export interface PathCommand {
    type: "M" | "L" | "C" | "Q" | "Z";
    x?: number;
    y?: number;
    x1?: number;
    y1?: number;
    x2?: number;
    y2?: number;
  }
  export class Path {
    commands: PathCommand[];
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    curveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number): void;
    quadTo(x1: number, y1: number, x: number, y: number): void;
    close(): void;
  }
  export class Glyph {
    constructor(options: {
      name?: string;
      unicode?: number;
      unicodes?: number[];
      advanceWidth?: number;
      path?: Path;
    });
    name: string;
    unicode?: number;
    unicodes: number[];
    advanceWidth?: number;
    path: Path;
    index: number;
  }
  export interface GlyphSet {
    length: number;
    get(index: number): Glyph;
  }
  export class Font {
    constructor(options: {
      familyName: string;
      styleName: string;
      unitsPerEm: number;
      ascender: number;
      descender: number;
      glyphs: Glyph[];
      designer?: string;
      manufacturer?: string;
      copyright?: string;
      version?: string;
    });
    names: Record<string, Record<string, string> | undefined> & {
      windows?: Record<string, Record<string, string>>;
      unicode?: Record<string, Record<string, string>>;
    };
    unitsPerEm: number;
    ascender: number;
    descender: number;
    glyphs: GlyphSet;
    numGlyphs: number;
    outlinesFormat: string;
    tables: Record<string, unknown> & {
      os2?: { sCapHeight?: number; sxHeight?: number; usWeightClass?: number; sTypoLineGap?: number; fsSelection?: number };
      hhea?: { lineGap?: number };
      post?: { italicAngle?: number };
      head?: { unitsPerEm?: number };
      gpos?: unknown;
    };
    kerningPairs: Record<string, number>;
    charToGlyph(chars: string): Glyph;
    getKerningValue(left: Glyph | number, right: Glyph | number): number;
    toArrayBuffer(): ArrayBuffer;
  }
  export function parse(buffer: ArrayBuffer, opt?: Record<string, unknown>): Font;
  const opentype: {
    Path: typeof Path;
    Glyph: typeof Glyph;
    Font: typeof Font;
    parse: typeof parse;
  };
  export default opentype;
}
