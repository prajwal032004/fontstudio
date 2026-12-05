/**
 * Core data model for a font project.
 *
 * All geometry is stored in font units with a y-up coordinate system whose
 * origin is the glyph origin on the baseline (the same system used by
 * TrueType/OpenType). Screen transforms are applied only at render time.
 */

export interface Point {
  x: number;
  y: number;
}

export type NodeType = "corner" | "smooth";

/**
 * An on-curve anchor point. Bézier handles are stored as absolute
 * coordinates. A segment between node i and node i+1 is a cubic curve when
 * either `nodes[i].out` or `nodes[i+1].in` exists, otherwise a straight line.
 */
export interface PathNode {
  x: number;
  y: number;
  type: NodeType;
  in?: Point | null;
  out?: Point | null;
}

export interface Contour {
  id: string;
  closed: boolean;
  nodes: PathNode[];
}

export type GlyphSource =
  | "drawn"
  | "handwriting"
  | "svg"
  | "image"
  | "sample"
  | "font"
  | "composed";

export interface GlyphBackground {
  /** PNG data URL of a reference image */
  dataUrl: string;
  /** placement in font units (y-up, x/y = bottom-left corner) */
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  visible: boolean;
}

export interface Glyph {
  /** Stable identifier, e.g. "uni0041" or ".notdef" */
  id: string;
  /** PostScript glyph name, e.g. "A", "zero", "uni20B9" */
  name: string;
  unicode: number | null;
  advanceWidth: number;
  contours: Contour[];
  /** true once the outline has been changed by the user or an import */
  edited: boolean;
  source?: GlyphSource;
  background?: GlyphBackground | null;
  updatedAt: number;
}

export type FontStyleKind =
  | "Regular"
  | "Italic"
  | "Bold"
  | "Bold Italic"
  | "Light"
  | "Medium"
  | "Custom";

export type FontCategory =
  | "Sans Serif"
  | "Serif"
  | "Display"
  | "Script"
  | "Handwriting"
  | "Monospace";

export interface FontInfo {
  familyName: string;
  /** Style shown to users, e.g. "Light Italic". */
  styleName: string;
  style: FontStyleKind;
  weight: number;
  italic: boolean;
  italicAngle: number;
  category: FontCategory;
  version: string;
  copyright: string;
  designer: string;
  designerURL: string;
  manufacturer: string;
  vendorURL: string;
  license: string;
  licenseURL: string;
  trademark: string;
  description: string;
  vendorID: string;
}

export interface FontMetrics {
  unitsPerEm: number;
  ascender: number;
  /** negative value, below the baseline */
  descender: number;
  capHeight: number;
  xHeight: number;
  lineGap: number;
  /** default advance width used for new glyphs */
  defaultAdvanceWidth: number;
  /** default side bearing used by fitting operations */
  defaultSideBearing: number;
}

export interface KerningPair {
  id: string;
  /** glyph id of the left glyph */
  left: string;
  /** glyph id of the right glyph */
  right: string;
  /** adjustment in font units (negative = tighter) */
  value: number;
}

export type ImportKind = "handwriting" | "svg" | "image" | "font" | "project";

export interface ImportRecord {
  id: string;
  kind: ImportKind;
  fileName: string;
  date: number;
  glyphIds: string[];
  params?: Record<string, number | string | boolean>;
}

export const PROJECT_SCHEMA_VERSION = 1;

export interface FontProject {
  schemaVersion: number;
  id: string;
  createdAt: number;
  updatedAt: number;
  info: FontInfo;
  metrics: FontMetrics;
  glyphs: Record<string, Glyph>;
  glyphOrder: string[];
  kerning: KerningPair[];
  imports: ImportRecord[];
}

/** Lightweight listing record stored separately for the project library. */
export interface ProjectMeta {
  id: string;
  familyName: string;
  styleName: string;
  category: FontCategory;
  description: string;
  createdAt: number;
  updatedAt: number;
  glyphCount: number;
  completedCount: number;
  /** SVG path data of a short preview string ("Aa"), y-down, for `thumbnailViewBox` */
  thumbnail: string;
  thumbnailViewBox: string;
  sizeBytes: number;
  isSample?: boolean;
}

export type GlyphStatus = "missing" | "incomplete" | "complete";
