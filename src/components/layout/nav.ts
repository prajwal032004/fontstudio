import {
  Download,
  FileUp,
  Grid3x3,
  Ruler,
  Settings,
  Signature,
  SpellCheck2,
  Type,
  type LucideIcon,
} from "lucide-react";

export type Section = "editor" | "glyphs" | "handwriting" | "import" | "kerning" | "metrics" | "preview" | "export";

export interface NavItem {
  id: Section;
  label: string;
  href: string;
  icon: LucideIcon;
  description: string;
  /** Short label shown under the icon in the navigation rail. */
  short: string;
  /** Workflow stage: everything after "create" works on the letters made there. */
  group: "create" | "refine" | "finish" | "more";
}

export const PROJECT_NAV: NavItem[] = [
  { id: "handwriting", label: "Handwriting", short: "Write", group: "create", href: "/import/handwriting", icon: Signature, description: "Turn your handwriting sheet into letters" },
  { id: "glyphs", label: "Letters", short: "Letters", group: "refine", href: "/glyphs", icon: Grid3x3, description: "Check and adjust every letter" },
  { id: "kerning", label: "Kerning", short: "Kerning", group: "refine", href: "/kerning", icon: SpellCheck2, description: "Spacing between letter pairs" },
  { id: "metrics", label: "Font Info & Metrics", short: "Info", group: "refine", href: "/metrics", icon: Ruler, description: "Name and vertical metrics" },
  { id: "preview", label: "Preview", short: "Preview", group: "finish", href: "/preview", icon: Type, description: "Test your font" },
  { id: "export", label: "Export", short: "Export", group: "finish", href: "/export", icon: Download, description: "Validate and download" },
  { id: "import", label: "SVG & Image Import", short: "SVG", group: "more", href: "/import/files", icon: FileUp, description: "Batch-import artwork" },
];

export const SETTINGS_NAV = { label: "Settings", href: "/settings", icon: Settings };

export function projectHref(section: Section, projectId: string) {
  // the vector editor lives on its own page now (/svg-editor)
  const href = section === "editor" ? "/svg-editor" : PROJECT_NAV.find((n) => n.id === section)!.href;
  return `${href}?project=${encodeURIComponent(projectId)}`;
}

/** Open one letter of a font in the SVG editor. */
export function letterEditorHref(projectId: string, glyphId: string) {
  return `/svg-editor?project=${encodeURIComponent(projectId)}&glyph=${encodeURIComponent(glyphId)}`;
}
