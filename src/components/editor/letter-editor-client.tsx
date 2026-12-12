"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Download, FileUp, Redo2, Undo2 } from "lucide-react";
import { useEditor } from "@/stores/editor-store";
import { useProject } from "@/stores/project-store";
import { contoursToPathD } from "@/lib/svg-engine/path-data";
import { importSvgText } from "@/lib/svg-engine/svg-import";
import { contoursBBox } from "@/lib/font-engine/geometry";
import { centerGlyph, touch } from "@/lib/font-engine/glyph-ops";
import { projectHref } from "@/components/layout/nav";
import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Button, IconButton } from "@/components/ui/button";
import { LoadingScreen } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";
import { isTypingTarget, modKey } from "@/lib/utils";
import { EditorContent } from "./editor-workspace";

/** Full-screen editor for fine-tuning one letter of a font. */
export default function LetterEditorClient() {
  const params = useSearchParams();
  const projectId = params.get("project");
  const glyphParam = params.get("glyph");

  const project = useProject((s) => s.project);
  const status = useProject((s) => s.status);
  const load = useProject((s) => s.load);
  const setActiveGlyph = useEditor((s) => s.setActiveGlyph);

  useEffect(() => {
    if (projectId) void load(projectId);
  }, [projectId, load]);

  useEffect(() => {
    if (projectId && glyphParam && project?.id === projectId && project.glyphs[glyphParam]) setActiveGlyph(glyphParam);
  }, [projectId, glyphParam, project, setActiveGlyph]);

  // below lg the properties panel is a drawer over the canvas: start with it closed
  useEffect(() => {
    if (window.matchMedia("(max-width: 1023px)").matches) useEditor.getState().set({ rightOpen: false });
  }, []);

  // undo / redo + save when leaving
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "z" && !e.shiftKey) {
        e.preventDefault();
        useProject.getState().undo();
      } else if (mod && ((k === "z" && e.shiftKey) || k === "y")) {
        e.preventDefault();
        useProject.getState().redo();
      } else if (mod && k === "s") {
        e.preventDefault();
        void useProject.getState().save();
      }
    };
    const flush = () => {
      if (useProject.getState().saveState !== "saved") void useProject.getState().save();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flush);
      flush();
    };
  }, []);

  if (!projectId || status === "not-found") {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-canvas text-center">
        <p className="text-sm text-muted">That font isn&apos;t saved in this browser.</p>
        <Link href="/">
          <Button variant="primary">Go to your projects</Button>
        </Link>
      </div>
    );
  }
  if (project?.id !== projectId || status !== "ready") return <LoadingScreen label="Opening letter" />;

  return (
    <div className="flex h-dvh flex-col bg-canvas">
      <TopBar />
      <div className="min-h-0 flex-1">
        <EditorContent standalone />
      </div>
    </div>
  );
}

function TopBar() {
  const project = useProject((s) => s.project)!;
  const activeGlyphId = useEditor((s) => s.activeGlyphId);
  const canUndo = useProject((s) => s.past.length > 0);
  const canRedo = useProject((s) => s.future.length > 0);
  const undo = useProject((s) => s.undo);
  const redo = useProject((s) => s.redo);
  const updateGlyph = useProject((s) => s.updateGlyph);
  const glyph = activeGlyphId ? project.glyphs[activeGlyphId] : undefined;
  const fileRef = useRef<HTMLInputElement>(null);

  const openSvg = async (file: File | undefined) => {
    if (!file || !glyph) return;
    try {
      const res = importSvgText(await file.text(), project.metrics, { scaleToCapHeight: true });
      if (!res.contours.length) {
        toast.warning("Nothing to edit", "That SVG has no shapes we can read. Convert text and strokes to paths first.");
        return;
      }
      updateGlyph(glyph.id, (g) => centerGlyph(touch(g, { contours: res.contours, advanceWidth: Math.max(g.advanceWidth, res.advanceWidth) })), "Open SVG");
      useEditor.getState().requestFit();
      toast.success(`Opened ${file.name}`, res.warnings[0]);
    } catch (e) {
      toast.error("Could not read that SVG", (e as Error).message);
    }
  };

  const download = () => {
    if (!glyph?.contours.length) return;
    const b = contoursBBox(glyph.contours);
    const pad = 20;
    const w = Math.ceil(b.xMax - b.xMin + pad * 2);
    const h = Math.ceil(b.yMax - b.yMin + pad * 2);
    // font units are y-up; flip into SVG's y-down space
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><path fill="#000" fill-rule="nonzero" transform="translate(${pad - b.xMin} ${pad + b.yMax}) scale(1 -1)" d="${contoursToPathD(glyph.contours)}"/></svg>`;
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `${project.info.familyName}-${glyph.name}.svg` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const hasShape = !!glyph?.contours.length;

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-panel/80 px-3 backdrop-blur-xl sm:px-4">
      <Link href="/" aria-label="Font Studio home" className="shrink-0">
        <Logo compact className="lg:hidden" />
        <Logo className="max-lg:hidden" />
      </Link>
      <span className="mx-1 hidden h-5 w-px bg-line sm:block" />
      <div className="flex min-w-0 items-center gap-2">
        <Link
          href={projectHref("glyphs", project.id)}
          className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-sm text-muted hover:bg-hover hover:text-fg"
        >
          <ArrowLeft className="size-3.5" /> Letters
        </Link>
        <span className="truncate text-sm font-semibold text-fg">
          {glyph?.unicode != null ? `“${String.fromCodePoint(glyph.unicode)}”` : glyph?.name}
          <span className="ml-1.5 font-normal text-subtle">in {project.info.familyName}</span>
        </span>
      </div>

      <div className="flex items-center gap-0.5 sm:ml-2">
        <IconButton label="Undo" shortcut={`${modKey()}Z`} disabled={!canUndo} onClick={undo}>
          <Undo2 />
        </IconButton>
        <IconButton label="Redo" shortcut={`${modKey()}⇧Z`} disabled={!canRedo} onClick={redo}>
          <Redo2 />
        </IconButton>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <input ref={fileRef} type="file" accept=".svg,image/svg+xml" hidden onChange={(e) => { void openSvg(e.target.files?.[0]); e.target.value = ""; }} />
        <Button size="md" variant="ghost" aria-label="Open SVG" icon={<FileUp className="size-3.5" />} onClick={() => fileRef.current?.click()}>
          <span className="hidden md:inline">Open SVG</span>
        </Button>
        <Button size="md" variant="secondary" aria-label="Download .svg" icon={<Download className="size-3.5" />} disabled={!hasShape} onClick={download}>
          <span className="hidden sm:inline">.svg</span>
        </Button>
        <span className="max-sm:hidden">
          <ThemeToggle />
        </span>
      </div>
    </header>
  );
}
