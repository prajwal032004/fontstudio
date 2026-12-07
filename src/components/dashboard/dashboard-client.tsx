"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Copy,
  Download,
  FileUp,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import type { ProjectMeta } from "@/types/font";
import { useProjectList } from "@/hooks/use-projects";
import { createProject } from "@/lib/font-engine/project";
import { buildSampleProject, SAMPLE_SPECS, type SampleSpec } from "@/lib/font-engine/sample-font";
import { setPendingHandwritingFile } from "@/lib/image-processing/pending-sheet";
import { duplicateProject, exportProjectFile, importProjectFromFile, removeProject, renameProject } from "@/lib/storage/actions";
import { listUnfinishedSheets, saveProject } from "@/lib/storage/db";
import { formatBytes, timeAgo } from "@/lib/utils";
import { AnnouncementBar, SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { Hero } from "@/components/landing/hero";
import { Features, HowItWorks, OpenSourceBand } from "@/components/landing/sections";
import { Eyebrow } from "@/components/landing/primitives";
import { FontTester } from "@/components/landing/font-tester";
import { MoreTools } from "@/components/landing/more-tools";
import { NewProjectDialog } from "@/components/dialogs/new-project-dialog";
import { ShortcutsDialog } from "@/components/dialogs/shortcuts-dialog";
import { Button, IconButton } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Badge, Input, Progress, Select } from "@/components/ui/fields";
import { Menu } from "@/components/ui/menu";
import { EmptyState } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";

type SortBy = "updated" | "name" | "progress";

function listOf(file: File): FileList {
  const dt = new DataTransfer();
  dt.items.add(file);
  return dt.files;
}

function DashboardInner() {
  const router = useRouter();
  const { projects, error, refresh } = useProjectList();
  const [newOpen, setNewOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("updated");
  const [dragging, setDragging] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<ProjectMeta | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [unfinished, setUnfinished] = useState<ProjectMeta[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<ProjectMeta | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sheetInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    if (!projects) return [];
    const q = query.trim().toLowerCase();
    const list = q
      ? projects.filter(
          (p) =>
            p.familyName.toLowerCase().includes(q) ||
            p.styleName.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q),
        )
      : [...projects];
    list.sort((a, b) => {
      if (sortBy === "name") return a.familyName.localeCompare(b.familyName);
      if (sortBy === "progress") {
        const ra = a.glyphCount ? a.completedCount / a.glyphCount : 0;
        const rb = b.glyphCount ? b.completedCount / b.glyphCount : 0;
        return rb - ra;
      }
      return b.updatedAt - a.updatedAt;
    });
    return list;
  }, [projects, query, sortBy]);

  const openEditor = (id: string) => {
    router.push(`/glyphs?project=${encodeURIComponent(id)}`);
  };
  /** Projects without any letters yet open on the handwriting step, where everything starts. */
  const openProject = (p: ProjectMeta) => {
    if (!p.thumbnail) router.push(`/import/handwriting?project=${encodeURIComponent(p.id)}`);
    else openEditor(p.id);
  };

  const handleImportFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const first = files[0];
    if (/\.(png|jpe?g|webp)$/i.test(first.name) || /^image\/(png|jpeg|webp)/i.test(first.type)) {
      await handleStartFromHandwriting(first);
      return;
    }
    setBusyKey("import");
    try {
      let lastId = "";
      for (const file of Array.from(files)) {
        const p = await importProjectFromFile(file);
        lastId = p.id;
      }
      await refresh();
      toast.success(
        files.length === 1 ? `Imported ${files[0].name}` : `Imported ${files.length} projects`,
        "Saved in this browser.",
      );
      if (files.length === 1 && lastId) openEditor(lastId);
    } catch (e) {
      toast.error("Import failed", (e as Error).message);
    } finally {
      setBusyKey(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleStartFromHandwriting = async (file?: File) => {
    setBusyKey("handwriting");
    try {
      const p = createProject({
        familyName: file ? file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 32) || "My Handwriting" : "My Handwriting",
        style: "Regular",
        weight: 400,
        category: "Handwriting",
        unitsPerEm: 1000,
        charset: "basic",
        description: "Created from handwritten sheet",
      });
      await saveProject(p);
      if (file) setPendingHandwritingFile(file);
      router.push(`/import/handwriting?project=${encodeURIComponent(p.id)}`);
    } catch (e) {
      toast.error("Could not start handwriting project", (e as Error).message);
      setBusyKey(null);
    }
  };

  const handleOpenSample = async (spec: SampleSpec) => {
    setBusyKey(spec.key);
    try {
      // Allow async paint before synchronous curve expansion
      await new Promise((r) => setTimeout(r, 20));
      const p = buildSampleProject(spec);
      await saveProject(p, { isSample: true });
      await refresh();
      toast.success(`Created ${spec.familyName} ${spec.style}`);
      openEditor(p.id);
    } catch (e) {
      toast.error("Could not generate sample font", (e as Error).message);
    } finally {
      setBusyKey(null);
    }
  };

  // sheets uploaded in this tab whose letters haven't been added to a font yet
  useEffect(() => {
    if (!projects) return;
    let alive = true;
    void listUnfinishedSheets().then((list) => alive && setUnfinished(list));
    return () => {
      alive = false;
    };
  }, [projects]);

  // honour links like /#tester once the page has rendered
  useEffect(() => {
    if (!projects) return;
    const id = window.location.hash.slice(1);
    if (id) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }));
  }, [projects]);


  return (
    <div
      id="top"
      className="landing grain min-h-dvh bg-bg text-fg"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void handleImportFiles(e.dataTransfer.files);
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.fontstudio.json,.ttf,.otf,.woff,.woff2"
        multiple
        hidden
        onChange={(e) => void handleImportFiles(e.target.files)}
      />

      <input
        ref={sheetInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleStartFromHandwriting(f);
        }}
      />

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-bg/85 backdrop-blur-[2px]">
          <div className="rounded-2xl border border-dashed border-accent bg-panel px-8 py-6 shadow-float text-center">
            <FileUp className="mx-auto mb-2 size-6 text-accent" />
            <p className="text-sm font-medium">Drop a handwriting sheet, font, or project file</p>
            <p className="mt-1 text-xs text-subtle">Supports PNG, JPG, JPEG, WebP, .fontstudio.json, .ttf, .otf, .woff, .woff2</p>
          </div>
        </div>
      )}

      <SiteHeader
        onNew={() => setNewOpen(true)}
        onImport={() => fileInputRef.current?.click()}
        onShortcuts={() => setHelpOpen(true)}
        importing={busyKey === "import"}
      />
      <AnnouncementBar />

      <Hero
        busy={busyKey === "handwriting"}
        onUpload={() => sheetInputRef.current?.click()}
        onDropFile={(f) => void handleImportFiles(listOf(f))}
        onStudio={() => void handleStartFromHandwriting()}
        onNew={() => setNewOpen(true)}
      />

      <main id="projects" className="mx-auto flex max-w-6xl scroll-mt-20 flex-col gap-10 px-4 py-14 sm:px-6 lg:py-20">
        {error && (
          <div className="rounded-md border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger">
            Could not open saved projects: {error}
          </div>
        )}

        {/* Recent & Local Projects */}
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Eyebrow>Your workspace</Eyebrow>
              <div className="mt-2 flex items-center gap-2.5">
                <h2 className="font-editorial text-[38px] text-fg sm:text-[44px]">Your <em>projects</em></h2>
                <Badge>{projects ? projects.length : "…"}</Badge>
              </div>
              <p className="mt-1 text-sm text-subtle">Saved privately in this browser — nothing is uploaded.</p>
            </div>
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-subtle" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search projects…"
                  aria-label="Search projects"
                  className="h-8 pl-8 text-[13px]"
                />
              </div>
              <Select
                aria-label="Sort projects"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortBy)}
                className="w-36 shrink-0"
              >
                <option value="updated">Last edited</option>
                <option value="name">Family name</option>
                <option value="progress">Completion</option>
              </Select>
            </div>
          </div>

          {unfinished.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-honey bg-butter px-4 py-3">
              <div className="min-w-0 flex-1 basis-52">
                <p className="truncate text-sm font-semibold text-fg">Unfinished sheet: {p.familyName}</p>
                <p className="text-xs text-muted">Add its letters to keep it. Closing this tab discards it.</p>
              </div>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(p)}>
                  Discard
                </Button>
                <Button variant="primary" size="sm" onClick={() => openProject(p)}>
                  Continue
                </Button>
              </div>
            </div>
          ))}

          {!projects ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading your projects">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-[228px] animate-pulse rounded-2xl border border-line bg-raised" />
              ))}
            </div>
          ) : projects.length === 0 ? (
            <EmptyState
              className="rounded-2xl border border-dashed border-line-strong bg-raised py-14"
              icon={<Plus />}
              title="No local font projects yet"
              description="Create a blank typeface, import an existing TTF/OTF/WOFF/JSON file, or open one of the sample projects below."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="primary" size="sm" icon={<Plus className="size-3.5" />} onClick={() => setNewOpen(true)}>
                    Create new font
                  </Button>
                  <Button variant="secondary" size="sm" icon={<FileUp className="size-3.5" />} onClick={() => fileInputRef.current?.click()}>
                    Import font or project
                  </Button>
                </div>
              }
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              className="rounded-2xl border border-line bg-panel py-10"
              title="No matching projects"
              description={`No projects matched “${query}”.`}
              action={
                <Button size="sm" onClick={() => setQuery("")}>
                  Clear search
                </Button>
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((p) => {
                const ratio = p.glyphCount > 0 ? p.completedCount / p.glyphCount : 0;
                return (
                  <article
                    key={p.id}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-float"
                  >
                    <button
                      type="button"
                      onClick={() => openProject(p)}
                      className="flex h-32 w-full items-center justify-center overflow-hidden border-b border-line bg-canvas px-4 text-left transition-colors group-hover:bg-butter"
                    >
                      {p.thumbnail ? (
                        <svg viewBox={p.thumbnailViewBox} className="h-20 w-full max-w-[200px] text-fg" aria-hidden>
                          <path d={p.thumbnail} fill="currentColor" />
                        </svg>
                      ) : (
                        <span className="font-mono text-xs text-subtle">Empty outlines</span>
                      )}
                    </button>

                    <div className="flex flex-1 flex-col gap-2.5 p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <button type="button" onClick={() => openProject(p)} className="min-w-0 flex-1 text-left">
                          <div className="flex items-baseline gap-1.5">
                            <h3 className="truncate text-[13px] font-semibold text-fg group-hover:text-accent">
                              {p.familyName}
                            </h3>
                            <span className="shrink-0 text-2xs text-subtle">{p.styleName}</span>
                          </div>
                          <div className="mt-1 flex items-center gap-1.5">
                            <Badge>{p.category}</Badge>
                            {p.isSample && <Badge tone="accent">Sample</Badge>}
                          </div>
                        </button>

                        <Menu
                          trigger={(props) => (
                            <IconButton label={`Actions for ${p.familyName}`} size="sm" {...props}>
                              <MoreVertical />
                            </IconButton>
                          )}
                          items={[
                            { label: "Open", icon: <ArrowUpRight />, onSelect: () => openProject(p) },
                            {
                              label: "Duplicate",
                              icon: <Copy />,
                              onSelect: async () => {
                                const copy = await duplicateProject(p.id);
                                await refresh();
                                toast.success("Project duplicated", copy.info.familyName);
                              },
                            },
                            {
                              label: "Rename",
                              icon: <Pencil />,
                              onSelect: () => {
                                setRenameTarget(p);
                                setRenameValue(p.familyName);
                              },
                            },
                            {
                              label: "Export .fontstudio.json",
                              icon: <Download />,
                              onSelect: () => void exportProjectFile(p.id),
                            },
                            { separator: true, label: "" },
                            {
                              label: "Delete",
                              icon: <Trash2 />,
                              danger: true,
                              onSelect: () => setDeleteTarget(p),
                            },
                          ]}
                        />
                      </div>

                      <div className="mt-auto flex flex-col gap-1.5 pt-1">
                        <div className="flex items-center justify-between text-2xs text-subtle">
                          <span>
                            {p.completedCount} / {p.glyphCount} glyphs
                          </span>
                          <span className="font-mono">{Math.round(ratio * 100)}%</span>
                        </div>
                        <Progress value={ratio} tone={ratio >= 0.9 ? "success" : "accent"} />
                        <div className="flex items-center justify-between pt-0.5 text-2xs text-subtle">
                          <span>Edited {timeAgo(p.updatedAt)}</span>
                          <span className="font-mono">{formatBytes(p.sizeBytes)}</span>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Sample Font Projects */}
        <section className="flex flex-col gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-fg">Sample typefaces</h2>
            <p className="mt-1 text-sm text-subtle">Generate a complete starter font to explore the editor.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {SAMPLE_SPECS.map((spec) => (
              <div key={spec.key} className="flex flex-col justify-between gap-4 rounded-2xl border border-line bg-panel p-5 shadow-card">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[13px] font-semibold text-fg">
                      {spec.familyName} <span className="font-normal text-subtle">{spec.style}</span>
                    </h3>
                    <Badge>90+ glyphs</Badge>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-subtle">{spec.description}</p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={busyKey === spec.key}
                  onClick={() => void handleOpenSample(spec)}
                >
                  Generate &amp; open
                </Button>
              </div>
            ))}
          </div>
        </section>

      </main>

      <FontTester />
      <Features />
      <HowItWorks />
      <OpenSourceBand />
      <MoreTools />
      <SiteFooter />

      <NewProjectDialog
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onCreated={(id) => {
          setNewOpen(false);
          openEditor(id);
        }}
      />

      <ShortcutsDialog open={helpOpen} onClose={() => setHelpOpen(false)} />

      <Dialog
        open={!!renameTarget}
        onClose={() => setRenameTarget(null)}
        title="Rename project"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenameTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!renameValue.trim()}
              onClick={async () => {
                if (!renameTarget) return;
                await renameProject(renameTarget.id, renameValue.trim());
                setRenameTarget(null);
                await refresh();
                toast.success("Project renamed");
              }}
            >
              Save
            </Button>
          </>
        }
      >
        <form
          className="px-5 py-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!renameTarget || !renameValue.trim()) return;
            await renameProject(renameTarget.id, renameValue.trim());
            setRenameTarget(null);
            await refresh();
            toast.success("Project renamed");
          }}
        >
          <Input
            data-autofocus
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            aria-label="New family name"
          />
        </form>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete project"
        message={
          <>
            Delete <strong className="text-fg">{deleteTarget?.familyName}</strong>? This permanently removes the project and its local recovery snapshots from this browser.
          </>
        }
        confirmLabel="Delete project"
        danger
        onConfirm={() => {
          if (!deleteTarget) return;
          void removeProject(deleteTarget.id).then(async () => {
            await refresh();
            toast.success("Project deleted");
          });
        }}
      />
    </div>
  );
}

/** The landing page is prerendered as static HTML (good for SEO); saved projects load in the browser. */
export function DashboardClient() {
  return <DashboardInner />;
}
