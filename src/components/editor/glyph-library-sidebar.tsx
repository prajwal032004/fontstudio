"use client";

import { useMemo, useState } from "react";
import { CheckSquare, Plus, Search, Square, Trash2, Wand2 } from "lucide-react";
import type { FontProject, Glyph } from "@/types/font";
import { useEditor, type StatusFilter } from "@/stores/editor-store";
import { useProject } from "@/stores/project-store";
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  charCategory,
  charDef,
  displayChar,
  glyphNameFor,
  parseCharInput,
  type CharCategory,
} from "@/lib/font-engine/charsets";
import { transformContour } from "@/lib/font-engine/geometry";
import { composeAccented, fitSideBearings } from "@/lib/font-engine/glyph-ops";
import { createGlyph, glyphStatus } from "@/lib/font-engine/project";
import { contoursToPathD } from "@/lib/svg-engine/path-data";
import { cn } from "@/lib/utils";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge, Input, Select } from "@/components/ui/fields";
import { toast } from "@/components/ui/toast";

function GlyphThumb({ glyph, project }: { glyph: Glyph; project: FontProject }) {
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
      <span className="select-none text-lg leading-none text-faint">
        {displayChar(glyph.unicode)}
      </span>
    );
  }
  return (
    <svg viewBox={`0 0 ${Math.round(w)} ${Math.round(h)}`} className="size-7 text-fg" aria-hidden>
      <path d={d} fill="currentColor" />
    </svg>
  );
}

export function GlyphLibrarySidebar({ onSelectGlyph }: { onSelectGlyph?: () => void }) {
  const project = useProject((s) => s.project);
  const mutate = useProject((s) => s.mutate);
  const activeGlyphId = useEditor((s) => s.activeGlyphId);
  const setActiveGlyph = useEditor((s) => s.setActiveGlyph);
  const advanced = useEditor((s) => s.advanced);
  const storedCategory = useEditor((s) => s.categoryFilter);
  const storedStatus = useEditor((s) => s.statusFilter);
  // simple mode hides the filters, so it never applies them either
  const categoryFilter = advanced ? storedCategory : "all";
  const statusFilter = advanced ? storedStatus : "all";
  const search = useEditor((s) => s.search);
  const multiSelected = useEditor((s) => s.multiSelected);
  const setEditor = useEditor((s) => s.set);

  const [bulkMode, setBulkMode] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addInput, setAddInput] = useState("");

  const items = useMemo(() => {
    if (!project) return [];
    const q = search.trim().toLowerCase();
    return project.glyphOrder
      .map((id) => project.glyphs[id])
      .filter((g): g is Glyph => {
        if (!g) return false;
        if (categoryFilter !== "all" && charCategory(g.unicode) !== categoryFilter) return false;
        const st = glyphStatus(g);
        if (statusFilter === "edited" && !g.edited) return false;
        else if (statusFilter !== "all" && statusFilter !== "edited" && st !== statusFilter) return false;
        if (!q) return true;
        const ch = g.unicode != null ? String.fromCodePoint(g.unicode).toLowerCase() : "";
        const hex = g.unicode != null ? g.unicode.toString(16).toLowerCase() : "";
        return (
          g.name.toLowerCase().includes(q) ||
          g.id.toLowerCase().includes(q) ||
          ch.includes(q) ||
          hex.includes(q)
        );
      });
  }, [project, categoryFilter, statusFilter, search]);

  if (!project) return null;

  const toggleMulti = (id: string) => {
    const next = multiSelected.includes(id)
      ? multiSelected.filter((x) => x !== id)
      : [...multiSelected, id];
    setEditor({ multiSelected: next });
  };

  const handleBulkClear = () => {
    if (!multiSelected.length) return;
    mutate(
      (p) => {
        const glyphs = { ...p.glyphs };
        for (const id of multiSelected) {
          if (glyphs[id]) glyphs[id] = { ...glyphs[id], contours: [], edited: true, updatedAt: Date.now() };
        }
        return { ...p, glyphs };
      },
      "Clear selected glyphs",
    );
    toast.success(`Cleared ${multiSelected.length} glyph(s)`);
  };

  const handleBulkFit = () => {
    if (!multiSelected.length) return;
    mutate(
      (p) => {
        const glyphs = { ...p.glyphs };
        const sb = p.metrics.defaultSideBearing;
        for (const id of multiSelected) {
          if (glyphs[id] && glyphs[id].contours.length) glyphs[id] = fitSideBearings(glyphs[id], sb, sb);
        }
        return { ...p, glyphs };
      },
      "Auto-fit side bearings",
    );
    toast.success(`Fitted side bearings on ${multiSelected.length} glyph(s)`);
  };

  const handleBulkCompose = () => {
    if (!multiSelected.length) return;
    let count = 0;
    mutate(
      (p) => {
        const glyphs = { ...p.glyphs };
        for (const id of multiSelected) {
          const g = glyphs[id];
          if (!g || g.unicode == null || !charDef(g.unicode)?.decomp) continue;
          const res = composeAccented(p, g.unicode);
          if ("contours" in res) {
            glyphs[id] = { ...g, contours: res.contours, advanceWidth: res.advanceWidth, edited: true, source: "composed", updatedAt: Date.now() };
            count++;
          }
        }
        return count ? { ...p, glyphs } : p;
      },
      "Compose accented glyphs",
    );
    if (count) toast.success(`Composed ${count} accented glyph(s)`);
    else toast.warning("No composable accented glyphs in selection", "Draw base letters and marks first.");
  };

  const handleAddChars = () => {
    const raw = addInput.trim();
    if (!raw) return;
    const cps: number[] = [];
    const single = parseCharInput(raw);
    if (single != null) cps.push(single);
    else {
      for (const ch of Array.from(raw)) {
        const cp = ch.codePointAt(0)!;
        if (cp >= 0x20) cps.push(cp);
      }
    }
    if (!cps.length) {
      toast.error("Invalid character input", "Enter characters, U+0041, or an AGL name.");
      return;
    }
    let added = 0;
    let firstId = "";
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
        if (!firstId) firstId = name;
      }
      return { ...p, glyphs, glyphOrder: order };
    }, "Add glyphs");
    setAddInput("");
    setAddOpen(false);
    if (firstId) setActiveGlyph(firstId);
    toast.success(added ? `Added ${added} glyph(s)` : "Glyph already exists");
  };

  return (
    <aside className="flex h-full w-full flex-col border-r border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="text-2xs font-semibold uppercase tracking-[0.08em] text-subtle">Glyphs</span>
          <Badge>{items.length}</Badge>
        </div>
        <div className="flex items-center gap-0.5">
          <IconButton
            label={bulkMode ? "Exit multi-select" : "Multi-select glyphs"}
            size="sm"
            active={bulkMode}
            onClick={() => {
              setBulkMode((v) => !v);
              setEditor({ multiSelected: [] });
            }}
          >
            {bulkMode ? <CheckSquare /> : <Square />}
          </IconButton>
          <IconButton label="Add Unicode character" size="sm" onClick={() => setAddOpen(true)}>
            <Plus />
          </IconButton>
        </div>
      </div>

      <div className="flex flex-col gap-1.5 border-b border-line p-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-subtle" />
          <Input
            value={search}
            onChange={(e) => setEditor({ search: e.target.value })}
            placeholder={advanced ? "Search A, uni0041, 0041…" : "Find a letter…"}
            aria-label="Search glyphs"
            className="h-7 pl-7 text-xs"
          />
        </div>
        {advanced && (
        <div className="grid grid-cols-2 gap-1.5">
          <Select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setEditor({ categoryFilter: e.target.value as CharCategory | "all" })}
          >
            <option value="all">All categories</option>
            {CATEGORY_ORDER.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setEditor({ statusFilter: e.target.value as StatusFilter })}
          >
            <option value="all">All status</option>
            <option value="complete">Complete</option>
            <option value="incomplete">Incomplete</option>
            <option value="missing">Missing</option>
            <option value="edited">Edited</option>
          </Select>
        </div>
        )}
      </div>

      {bulkMode && (
        <div className="flex flex-wrap items-center gap-1 border-b border-line bg-raised px-2 py-1.5">
          <span className="mr-auto text-2xs text-muted">{multiSelected.length} selected</span>
          <Button size="xs" variant="ghost" onClick={() => setEditor({ multiSelected: items.map((g) => g.id) })}>
            All
          </Button>
          <Button size="xs" variant="ghost" onClick={handleBulkFit} disabled={!multiSelected.length}>
            Fit SB
          </Button>
          <Button size="xs" variant="ghost" icon={<Wand2 className="size-3" />} onClick={handleBulkCompose} disabled={!multiSelected.length}>
            Compose
          </Button>
          <Button size="xs" variant="danger" icon={<Trash2 className="size-3" />} onClick={handleBulkClear} disabled={!multiSelected.length}>
            Clear
          </Button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        <div className="grid grid-cols-4 gap-1.5">
          {items.map((g) => {
            const st = glyphStatus(g);
            const active = g.id === activeGlyphId;
            const checked = multiSelected.includes(g.id);
            return (
              <button
                key={g.id}
                type="button"
                title={`${g.name}${g.unicode != null ? ` (U+${g.unicode.toString(16).toUpperCase().padStart(4, "0")})` : ""} · ${st}`}
                onClick={(e) => {
                  if (bulkMode || e.shiftKey) {
                    toggleMulti(g.id);
                    if (!bulkMode) setBulkMode(true);
                  } else {
                    setActiveGlyph(g.id);
                    onSelectGlyph?.();
                  }
                }}
                className={cn(
                  "group relative flex aspect-square flex-col items-center justify-center rounded-sm border transition-colors",
                  active
                    ? "border-accent bg-accent-soft"
                    : checked
                      ? "border-accent-line bg-raised"
                      : "border-line bg-raised/60 hover:border-line-strong hover:bg-hover",
                )}
              >
                <GlyphThumb glyph={g} project={project} />
                <span className="mt-0.5 max-w-full truncate px-1 font-mono text-[9px] text-subtle">
                  {g.unicode != null ? displayChar(g.unicode) : g.name}
                </span>
                <span
                  aria-hidden
                  className={cn(
                    "absolute right-1 top-1 size-1.5 rounded-full",
                    st === "complete" && (g.edited ? "bg-success" : "bg-accent"),
                    st === "incomplete" && "bg-warning",
                    st === "missing" && "bg-faint/60",
                  )}
                />
              </button>
            );
          })}
        </div>
      </div>

      <Dialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add glyph"
        description="Enter a character, Unicode code point (U+20AC), AGL name (euro), or paste multiple characters."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleAddChars}>
              Add
            </Button>
          </>
        }
      >
        <form
          className="px-5 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            handleAddChars();
          }}
        >
          <Input
            data-autofocus
            value={addInput}
            onChange={(e) => setAddInput(e.target.value)}
            placeholder="e.g. €, U+20AC, or áéíóú"
          />
        </form>
      </Dialog>
    </aside>
  );
}
