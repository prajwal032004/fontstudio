"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlignCenterHorizontal, CheckSquare, Eraser, PenTool, Plus, Search, Square, Trash2, Wand2 } from "lucide-react";
import type { FontProject, Glyph } from "@/types/font";
import { useEditor, type StatusFilter } from "@/stores/editor-store";
import { useProject } from "@/stores/project-store";
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  charCategory,
  charDef,
  CHARSET_PRESETS,
  charsetCodePoints,
  displayChar,
  glyphNameFor,
  parseCharInput,
  type CharCategory,
  type CharsetPreset,
} from "@/lib/font-engine/charsets";
import { transformContour } from "@/lib/font-engine/geometry";
import { centerGlyph, composeAccented, fitSideBearings, slantContours, touch } from "@/lib/font-engine/glyph-ops";
import { createGlyph, glyphStatus, projectStats } from "@/lib/font-engine/project";
import { contoursToPathD } from "@/lib/svg-engine/path-data";
import { cn } from "@/lib/utils";
import { EditLetterDialog } from "./edit-letter-dialog";
import { SplitView } from "@/components/layout/split-view";
import { LivePreviewSidebar } from "./live-preview-sidebar";
import { letterEditorHref } from "@/components/layout/nav";
import { ProjectRoute } from "@/components/layout/project-shell";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge, Input, NumberField, Select } from "@/components/ui/fields";
import { BrowserOnly } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";

function GlyphCellPreview({ glyph, project }: { glyph: Glyph; project: FontProject }) {
  const asc = Math.max(project.metrics.ascender, project.metrics.capHeight);
  const desc = project.metrics.descender;
  const w = Math.max(glyph.advanceWidth, project.metrics.unitsPerEm * 0.55);
  const h = Math.max(100, asc - desc);
  const d = useMemo(() => {
    if (!glyph.contours.length) return "";
    return contoursToPathD(glyph.contours.map((c) => transformContour(c, [1, 0, 0, -1, 0, asc])));
  }, [glyph.contours, asc]);

  if (!d) {
    return (
      <svg viewBox={`0 0 ${Math.round(w)} ${Math.round(h)}`} className="size-12 text-faint" aria-hidden>
        <line x1={0} y1={asc} x2={w} y2={asc} stroke="var(--danger)" strokeOpacity={0.55} strokeWidth={8} />
        <text x={w / 2} y={asc} textAnchor="middle" fill="currentColor" fontSize={Math.round(project.metrics.capHeight * 0.8)}>
          {displayChar(glyph.unicode)}
        </text>
      </svg>
    );
  }
  return (
    <svg viewBox={`0 0 ${Math.round(w)} ${Math.round(h)}`} className="size-12 text-fg" aria-hidden>
      <line x1={0} y1={asc} x2={w} y2={asc} stroke="var(--danger)" strokeOpacity={0.8} strokeWidth={8} />
      <path d={d} fill="currentColor" fillRule="nonzero" />
    </svg>
  );
}

function GlyphManagerInner() {
  const router = useRouter();
  const project = useProject((s) => s.project)!;
  const mutate = useProject((s) => s.mutate);
  const setActiveGlyph = useEditor((s) => s.setActiveGlyph);

  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<CharCategory | "all">("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [addInput, setAddInput] = useState("");
  const [slantDeg, setSlantDeg] = useState(10);
  const [quickEditGlyphId, setQuickEditGlyphId] = useState<string | null>(null);

  const stats = useMemo(() => projectStats(project), [project]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return project.glyphOrder
      .map((id) => project.glyphs[id])
      .filter((g): g is Glyph => {
        if (!g) return false;
        if (cat !== "all" && charCategory(g.unicode) !== cat) return false;
        const st = glyphStatus(g);
        if (status === "edited" && !g.edited) return false;
        else if (status !== "all" && status !== "edited" && st !== status) return false;
        if (!q) return true;
        const ch = g.unicode != null ? String.fromCodePoint(g.unicode).toLowerCase() : "";
        const hex = g.unicode != null ? g.unicode.toString(16).toLowerCase() : "";
        return g.name.toLowerCase().includes(q) || ch.includes(q) || hex.includes(q);
      });
  }, [project, cat, status, query]);

  const selSet = useMemo(() => new Set(selected), [selected]);

  const toggle = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const openInEditor = (id: string) => {
    setActiveGlyph(id);
    router.push(letterEditorHref(project.id, id));
  };

  const targetIds = selected.length ? selected : items.map((g) => g.id);

  const handleComposeAccents = () => {
    let composed = 0;
    mutate((p) => {
      const glyphs = { ...p.glyphs };
      for (const id of targetIds) {
        const g = glyphs[id];
        if (!g || g.unicode == null || !charDef(g.unicode)?.decomp) continue;
        const res = composeAccented(p, g.unicode);
        if ("contours" in res) {
          glyphs[id] = touch(g, { contours: res.contours, advanceWidth: res.advanceWidth, source: "composed" });
          composed++;
        }
      }
      return composed ? { ...p, glyphs } : p;
    }, "Compose accented glyphs");
    if (composed) toast.success(`Composed ${composed} accented glyph(s)`);
    else toast.warning("Nothing composed", "Ensure base letters and accent marks are drawn first.");
  };

  const handleFitBearings = () => {
    let count = 0;
    mutate((p) => {
      const glyphs = { ...p.glyphs };
      const sb = p.metrics.defaultSideBearing;
      for (const id of targetIds) {
        const g = glyphs[id];
        if (g && g.contours.length) {
          glyphs[id] = fitSideBearings(g, sb, sb);
          count++;
        }
      }
      return count ? { ...p, glyphs } : p;
    }, "Fit side bearings");
    toast.success(`Fitted side bearings on ${count} glyph(s)`);
  };

  const handleCenter = () => {
    let count = 0;
    mutate((p) => {
      const glyphs = { ...p.glyphs };
      for (const id of targetIds) {
        const g = glyphs[id];
        if (g && g.contours.length) {
          glyphs[id] = centerGlyph(g);
          count++;
        }
      }
      return count ? { ...p, glyphs } : p;
    }, "Center glyphs");
    toast.success(`Centered ${count} glyph(s)`);
  };

  const handleSlant = () => {
    let count = 0;
    mutate((p) => {
      const glyphs = { ...p.glyphs };
      for (const id of targetIds) {
        const g = glyphs[id];
        if (g && g.contours.length) {
          glyphs[id] = touch(g, { contours: slantContours(g.contours, slantDeg) });
          count++;
        }
      }
      return count ? { ...p, glyphs } : p;
    }, `Slant ${slantDeg}°`);
    toast.success(`Slanted ${count} glyph(s) by ${slantDeg}°`);
  };

  const handleClear = () => {
    if (!selected.length) return;
    mutate((p) => {
      const glyphs = { ...p.glyphs };
      for (const id of selected) {
        if (glyphs[id]) glyphs[id] = touch(glyphs[id], { contours: [] });
      }
      return { ...p, glyphs };
    }, "Clear selected glyphs");
    toast.success(`Cleared ${selected.length} glyph(s)`);
  };

  const handleRemove = () => {
    const removable = selected.filter((id) => id !== ".notdef" && project.glyphs[id]?.unicode !== 0x20);
    if (!removable.length) return;
    const rmSet = new Set(removable);
    mutate((p) => {
      const glyphs = { ...p.glyphs };
      for (const id of removable) delete glyphs[id];
      return {
        ...p,
        glyphs,
        glyphOrder: p.glyphOrder.filter((id) => !rmSet.has(id)),
        kerning: p.kerning.filter((k) => !rmSet.has(k.left) && !rmSet.has(k.right)),
      };
    }, "Remove glyphs");
    setSelected([]);
    toast.success(`Removed ${removable.length} glyph(s)`);
  };

  const addRange = (preset: CharsetPreset) => {
    let added = 0;
    mutate((p) => {
      const glyphs = { ...p.glyphs };
      const order = [...p.glyphOrder];
      for (const cp of charsetCodePoints(preset)) {
        const name = glyphNameFor(cp);
        if (!glyphs[name]) {
          glyphs[name] = createGlyph(cp, p.metrics, name);
          order.push(name);
          added++;
        }
      }
      return added ? { ...p, glyphs, glyphOrder: order } : p;
    }, `Add ${preset} charset`);
    toast.success(added ? `Added ${added} new glyph slot(s)` : "All glyphs in this preset are already present");
    setAddOpen(false);
  };

  const addCustom = () => {
    const raw = addInput.trim();
    if (!raw) return;
    const cps: number[] = [];
    const single = parseCharInput(raw);
    if (single != null) cps.push(single);
    else for (const ch of Array.from(raw)) if (ch.codePointAt(0)! >= 0x20) cps.push(ch.codePointAt(0)!);
    let added = 0;
    mutate((p) => {
      const glyphs = { ...p.glyphs };
      const order = [...p.glyphOrder];
      for (const cp of cps) {
        const name = glyphNameFor(cp);
        if (!glyphs[name]) {
          glyphs[name] = createGlyph(cp, p.metrics, name);
          order.push(name);
          added++;
        }
      }
      return added ? { ...p, glyphs, glyphOrder: order } : p;
    }, "Add custom characters");
    setAddInput("");
    setAddOpen(false);
    toast.success(added ? `Added ${added} glyph(s)` : "Already in font");
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-4 py-2.5">
        <div className="flex items-center gap-2 max-sm:hidden">
          <Badge tone="success">{stats.complete} complete</Badge>
          <Badge tone="warning">{stats.incomplete} incomplete</Badge>
          <Badge>{stats.missing} missing</Badge>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-48 sm:flex-none">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-subtle" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter glyphs…" className="h-7 pl-8 text-xs" />
          </div>
          <Select value={cat} onChange={(e) => setCat(e.target.value as CharCategory | "all")} className="w-40 max-sm:hidden">
            <option value="all">All categories</option>
            {CATEGORY_ORDER.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </Select>
          <Select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} className="w-32 max-sm:hidden">
            <option value="all">All status</option>
            <option value="complete">Complete</option>
            <option value="incomplete">Incomplete</option>
            <option value="missing">Missing</option>
            <option value="edited">Edited</option>
          </Select>
          <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setAddOpen(true)}>
            Add glyphs
          </Button>
        </div>
      </div>

      {/* Bulk bar */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-line bg-raised px-4 py-2 [scrollbar-width:none] lg:flex-wrap [&>*]:shrink-0">
        <Button
          size="xs"
          variant="ghost"
          icon={selected.length === items.length && items.length > 0 ? <CheckSquare className="size-3.5" /> : <Square className="size-3.5" />}
          onClick={() => setSelected(selected.length === items.length ? [] : items.map((g) => g.id))}
        >
          {selected.length ? `${selected.length} selected` : "Select all"}
        </Button>
        {selected.length > 0 && (
          <Button size="xs" variant="ghost" onClick={() => setSelected([])}>
            Deselect
          </Button>
        )}
        <div className="mx-1 h-4 w-px bg-line" />
        <Button size="xs" variant="secondary" icon={<Wand2 className="size-3.5" />} onClick={handleComposeAccents}>
          Compose accents
        </Button>
        <Button size="xs" variant="secondary" onClick={handleFitBearings}>
          Auto-fit bearings
        </Button>
        <Button size="xs" variant="secondary" icon={<AlignCenterHorizontal className="size-3.5" />} onClick={handleCenter}>
          Center
        </Button>
        <div className="flex items-center gap-1">
          <NumberField label="Slant" suffix="°" value={slantDeg} min={-30} max={30} onChange={setSlantDeg} className="w-24" />
          <Button size="xs" variant="secondary" onClick={handleSlant}>
            Slant
          </Button>
        </div>
        {selected.length > 0 && (
          <>
            <Button size="xs" variant="danger" icon={<Eraser className="size-3.5" />} onClick={handleClear}>
              Clear outlines
            </Button>
            <Button size="xs" variant="danger" icon={<Trash2 className="size-3.5" />} onClick={handleRemove}>
              Delete slots
            </Button>
          </>
        )}
      </div>

      {/* Grid + Live Preview Sidebar */}
      <SplitView
        mainLabel="Letters"
        sideLabel="Live preview"
        main={
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8">
            {items.map((g) => {
              const st = glyphStatus(g);
              const isSel = selSet.has(g.id);
              return (
                <div
                  key={g.id}
                  onClick={() => toggle(g.id)}
                  onDoubleClick={() => setQuickEditGlyphId(g.id)}
                  className={cn(
                    "group relative flex cursor-pointer flex-col items-center rounded-md border p-2 transition-colors",
                    isSel ? "border-accent bg-accent-soft" : "border-line bg-panel hover:border-line-strong hover:bg-raised",
                  )}
                >
                  <div className="flex h-14 w-full items-center justify-center">
                    <GlyphCellPreview glyph={g} project={project} />
                  </div>
                  <div className="mt-1 flex w-full items-center justify-between gap-1 text-2xs">
                    <span className="truncate font-mono text-muted">{g.name}</span>
                    <span className="font-mono text-subtle">{g.advanceWidth}</span>
                  </div>
                  <span
                    className={cn(
                      "absolute left-1.5 top-1.5 size-1.5 rounded-full",
                      st === "complete" ? "bg-success" : st === "incomplete" ? "bg-warning" : "bg-faint",
                    )}
                  />
                  <button
                    type="button"
                    title="Edit this letter"
                    aria-label={`Edit ${g.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setQuickEditGlyphId(g.id);
                    }}
                    className="absolute right-1 top-1 hidden rounded-sm bg-raised p-1 text-muted hover:text-fg group-hover:inline-flex [@media(pointer:coarse)]:inline-flex [@media(pointer:coarse)]:p-2"
                  >
                    <PenTool className="size-3" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
        }
        side={
        <LivePreviewSidebar
          project={project}
          onAdjustGlobalSpacing={(delta) => {
            mutate((p) => {
              const glyphs = { ...p.glyphs };
              for (const id of p.glyphOrder) {
                const g = glyphs[id];
                if (g && id !== ".notdef" && g.contours.length) {
                  glyphs[id] = touch(g, { advanceWidth: Math.max(40, g.advanceWidth + delta) });
                }
              }
              return { ...p, glyphs };
            }, "Adjust global character spacing");
            toast.success(`Adjusted spacing by ${delta > 0 ? `+${delta}` : delta}u`);
          }}
        />
        }
      />

      {(() => {
        const g = quickEditGlyphId ? project.glyphs[quickEditGlyphId] ?? null : null;
        const ch = g?.unicode != null ? String.fromCodePoint(g.unicode) : g?.name ?? "";
        return (
          <EditLetterDialog
            open={!!g}
            letter={g ? { char: ch, contours: g.contours, advanceWidth: g.advanceWidth } : null}
            metrics={project.metrics}
            onClose={() => setQuickEditGlyphId(null)}
            onEditDrawing={(updated) => {
              if (!g) return;
              mutate((p) => {
                const cur = p.glyphs[g.id];
                if (!cur) return p;
                return {
                  ...p,
                  glyphs: {
                    ...p.glyphs,
                    [g.id]: touch(cur, { contours: updated.contours, advanceWidth: updated.advanceWidth }),
                  },
                };
              }, "Update glyph metrics");
              openInEditor(g.id);
            }}
            onDelete={
              g
                ? () => {
                    mutate(
                      (p) => ({
                        ...p,
                        glyphs: { ...p.glyphs, [g.id]: touch(p.glyphs[g.id], { contours: [] }) },
                      }),
                      "Clear glyph outline",
                    );
                  }
                : undefined
            }
            onSave={(updated, aliases) => {
              if (!g) return;
              mutate((p) => {
                const glyphs = { ...p.glyphs };
                const order = [...p.glyphOrder];
                glyphs[g.id] = touch(glyphs[g.id], {
                  contours: updated.contours,
                  advanceWidth: updated.advanceWidth,
                });
                for (const aliasChar of Array.from(aliases.trim())) {
                  const cp = aliasChar.codePointAt(0)!;
                  if (cp < 0x20) continue;
                  const id = glyphNameFor(cp);
                  if (!glyphs[id]) {
                    glyphs[id] = createGlyph(cp, p.metrics, id);
                    order.push(id);
                  }
                  glyphs[id] = touch(glyphs[id], {
                    contours: updated.contours,
                    advanceWidth: updated.advanceWidth,
                  });
                }
                return { ...p, glyphs, glyphOrder: order };
              }, "Edit letter baseline & spacing");
              toast.success(`Updated ${updated.char}`);
            }}
          />
        );
      })()}

      <Dialog open={addOpen} onClose={() => setAddOpen(false)} title="Add glyphs to font" size="md">
        <div className="flex flex-col gap-5 px-5 py-4">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addCustom();
            }}
          >
            <Input
              data-autofocus
              value={addInput}
              onChange={(e) => setAddInput(e.target.value)}
              placeholder="Paste characters or enter U+20AC / euro"
            />
            <Button type="submit" variant="primary">
              Add
            </Button>
          </form>

          <div>
            <p className="mb-2 text-2xs font-semibold uppercase tracking-[0.06em] text-subtle">Or merge a preset character set</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {CHARSET_PRESETS.filter((c) => c.id !== "custom").map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => addRange(c.id)}
                  className="rounded-md border border-line bg-raised px-3 py-2.5 text-left hover:border-line-strong hover:bg-hover"
                >
                  <span className="block text-xs font-medium text-fg">{c.label}</span>
                  <span className="mt-0.5 block text-2xs text-subtle">{c.hint}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

export default function GlyphManagerPage() {
  return (
    <BrowserOnly reason="Glyph manager reads local font data from IndexedDB.">
      <ProjectRoute section="glyphs">
        <GlyphManagerInner />
      </ProjectRoute>
    </BrowserOnly>
  );
}
