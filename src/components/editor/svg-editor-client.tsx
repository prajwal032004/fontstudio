"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Download, FileUp, Redo2, Send, Trash2, Undo2 } from "lucide-react";
import type { Glyph, ProjectMeta } from "@/types/font";
import { useEditor } from "@/stores/editor-store";
import { useProject } from "@/stores/project-store";
import { listDrafts, listProjects, loadProject, saveProject } from "@/lib/storage/db";
import { contoursToPathD } from "@/lib/svg-engine/path-data";
import { importSvgText } from "@/lib/svg-engine/svg-import";
import { SCRATCH_GLYPH_ID, buildScratchProject, isScratchProject, scaleContours } from "@/lib/svg-engine/scratch";
import { contoursBBox, isEmptyBBox } from "@/lib/font-engine/geometry";
import { centerGlyph, touch } from "@/lib/font-engine/glyph-ops";
import { charDescription } from "@/lib/font-engine/charsets";
import { projectHref } from "@/components/layout/nav";
import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Button, IconButton } from "@/components/ui/button";
import { Select } from "@/components/ui/fields";
import { Dialog } from "@/components/ui/dialog";
import { LoadingScreen } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";
import { isTypingTarget, modKey } from "@/lib/utils";
import { EditorContent } from "./editor-workspace";

/** Standalone SVG editor: draw or open an SVG, or fine-tune one letter of a font. */
export default function SvgEditorClient() {
  const params = useSearchParams();
  const projectId = params.get("project");
  const glyphParam = params.get("glyph");

  const project = useProject((s) => s.project);
  const status = useProject((s) => s.status);
  const adopt = useProject((s) => s.adopt);
  const load = useProject((s) => s.load);
  const setActiveGlyph = useEditor((s) => s.setActiveGlyph);

  // open either the requested font letter or the scratch drawing
  useEffect(() => {
    if (projectId) {
      void load(projectId);
    } else if (!isScratchProject(useProject.getState().project)) {
      adopt(buildScratchProject());
      setActiveGlyph(SCRATCH_GLYPH_ID);
    }
  }, [projectId, load, adopt, setActiveGlyph]);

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

  if (projectId && status === "not-found") {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-canvas text-center">
        <p className="text-sm text-muted">That font isn&apos;t saved in this browser.</p>
        <Link href="/svg-editor">
          <Button variant="primary">Open a blank drawing</Button>
        </Link>
      </div>
    );
  }
  const ready = projectId ? project?.id === projectId && status === "ready" : isScratchProject(project);
  if (!ready) return <LoadingScreen label="Opening SVG editor" />;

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
  const scratch = isScratchProject(project);
  const glyph = activeGlyphId ? project.glyphs[activeGlyphId] : undefined;
  const fileRef = useRef<HTMLInputElement>(null);
  const [sendOpen, setSendOpen] = useState(false);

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
    const a = Object.assign(document.createElement("a"), { href: url, download: scratch ? "drawing.svg" : `${project.info.familyName}-${glyph.name}.svg` });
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
      {scratch ? (
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-semibold text-fg max-sm:hidden">SVG Editor</span>
          <span className="hidden rounded-full border border-line px-2 py-0.5 whitespace-nowrap text-2xs text-subtle xl:inline">Free · runs in your browser</span>
        </div>
      ) : (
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
      )}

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
        {scratch && hasShape && (
          <IconButton
            label="Clear drawing"
            onClick={() => {
              updateGlyph(SCRATCH_GLYPH_ID, (g) => touch(g, { contours: [] }), "Clear drawing");
              useEditor.getState().setSelection([]);
            }}
          >
            <Trash2 />
          </IconButton>
        )}
        <Button size="md" variant="secondary" aria-label="Download .svg" icon={<Download className="size-3.5" />} disabled={!hasShape} onClick={download}>
          <span className="hidden sm:inline">.svg</span>
        </Button>
        {scratch && (
          <Button size="md" variant="primary" aria-label="Use in a font" icon={<Send className="size-3.5" />} disabled={!hasShape} onClick={() => setSendOpen(true)}>
            <span className="hidden sm:inline">Use in a font</span>
          </Button>
        )}
        <span className="max-sm:hidden">
          <ThemeToggle />
        </span>
      </div>

      {scratch && glyph && <SendToFontDialog open={sendOpen} onClose={() => setSendOpen(false)} glyph={glyph} />}
    </header>
  );
}

/** Copies the scratch drawing into a letter of one of the user's fonts. */
function SendToFontDialog({ open, onClose, glyph }: { open: boolean; onClose: () => void; glyph: Glyph }) {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectMeta[] | null>(null);
  const [pid, setPid] = useState("");
  const [letters, setLetters] = useState<Glyph[]>([]);
  const [gid, setGid] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ projectId: string; glyphId: string; label: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    // fonts just created in this tab count too, even before their first letter
    void Promise.all([listDrafts(), listProjects()]).then(([drafts, saved]) => {
      const list = [...drafts, ...saved];
      if (!alive) return;
      setProjects(list);
      setPid((cur) => cur || list[0]?.id || "");
    });
    return () => {
      alive = false;
    };
  }, [open]);

  useEffect(() => {
    if (!pid) return;
    let alive = true;
    void loadProject(pid).then((res) => {
      if (!alive || !res) return;
      const list = res.project.glyphOrder.map((id) => res.project.glyphs[id]).filter((g): g is Glyph => !!g && g.unicode != null && g.unicode > 0x20);
      setLetters(list);
      // suggest the first letter that has no outline yet
      setGid(list.find((g) => !g.contours.length)?.id ?? list[0]?.id ?? "");
    });
    return () => {
      alive = false;
    };
  }, [pid]);

  const send = async () => {
    setBusy(true);
    try {
      const res = await loadProject(pid);
      const target = res?.project.glyphs[gid];
      if (!res || !target) throw new Error("That font or letter no longer exists.");
      const p = res.project;
      const contours = scaleContours(glyph.contours, p.metrics.unitsPerEm / 1000);
      const b = contoursBBox(contours);
      const side = Math.round(p.metrics.unitsPerEm * 0.06);
      const advanceWidth = isEmptyBBox(b) ? target.advanceWidth : Math.round(b.xMax - b.xMin + side * 2);
      const next = centerGlyph(touch(target, { contours, advanceWidth, source: "svg" }));
      await saveProject({ ...p, updatedAt: Date.now(), glyphs: { ...p.glyphs, [gid]: next } });
      setDone({ projectId: pid, glyphId: gid, label: String.fromCodePoint(target.unicode ?? 63) });
    } catch (e) {
      toast.error("Could not add to font", (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setDone(null);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={done ? "Added to your font" : "Use this drawing in a font"}
      description={done ? undefined : "It replaces the outline of the letter you pick. You can undo it from that letter later."}
      size="sm"
      footer={
        done ? (
          <>
            <Button variant="ghost" onClick={close}>
              Keep drawing
            </Button>
            <Button variant="primary" onClick={() => router.push(`/svg-editor?project=${encodeURIComponent(done.projectId)}&glyph=${encodeURIComponent(done.glyphId)}`)}>
              Open “{done.label}”
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button variant="primary" loading={busy} disabled={!pid || !gid} onClick={send}>
              Add to letter
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-3 px-5 py-4">
        {done ? (
          <p className="text-sm text-muted">
            Your drawing is now the letter <span className="font-semibold text-fg">“{done.label}”</span>. It&apos;s saved in this browser.
          </p>
        ) : projects && projects.length === 0 ? (
          <p className="text-sm text-muted">
            You don&apos;t have any fonts yet.{" "}
            <Link href="/" className="font-medium text-accent hover:underline">
              Create one from your handwriting
            </Link>{" "}
            first.
          </p>
        ) : (
          <>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
              Font
              <Select value={pid} onChange={(e) => setPid(e.target.value)} aria-label="Font">
                {(projects ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.familyName} {p.styleName}
                  </option>
                ))}
              </Select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
              Letter
              <Select value={gid} onChange={(e) => setGid(e.target.value)} aria-label="Letter">
                {letters.map((g) => (
                  <option key={g.id} value={g.id}>
                    {String.fromCodePoint(g.unicode!)} · {charDescription(g.unicode)}
                    {g.contours.length ? "" : " (empty)"}
                  </option>
                ))}
              </Select>
            </label>
          </>
        )}
      </div>
    </Dialog>
  );
}
