"use client";

import { useMemo, useRef, useState } from "react";
import { Plus, Search, Sparkles, Trash2 } from "lucide-react";
import type { KerningPair } from "@/types/font";
import { usePreviewFont } from "@/stores/preview-font-store";
import { useProject } from "@/stores/project-store";
import { displayChar } from "@/lib/font-engine/charsets";
import { transformContour, uid } from "@/lib/font-engine/geometry";
import { glyphByUnicode } from "@/lib/font-engine/project";
import { contoursToPathD } from "@/lib/svg-engine/path-data";
import { cn } from "@/lib/utils";
import { ProjectRoute } from "@/components/layout/project-shell";
import { Button, IconButton } from "@/components/ui/button";
import { Badge, Input, NumberField, Select } from "@/components/ui/fields";
import { BrowserOnly, EmptyState } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";

const CLASSIC_PAIRS = [
  ["A", "V"],
  ["A", "W"],
  ["T", "o"],
  ["T", "a"],
  ["Y", "o"],
  ["W", "a"],
  ["L", "T"],
  ["V", "A"],
  ["F", "A"],
  ["P", "A"],
  ["T", "r"],
  ["V", "o"],
];

function KerningInner() {
  const project = useProject((s) => s.project)!;
  const mutate = useProject((s) => s.mutate);
  const beginTransaction = useProject((s) => s.beginTransaction);
  const commitTransaction = useProject((s) => s.commitTransaction);
  const previewFamily = usePreviewFont((s) => s.family);

  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(project.kerning[0]?.id ?? null);
  const [newLeft, setNewLeft] = useState(() => project.glyphs.A ? "A" : project.glyphOrder[1] ?? project.glyphOrder[0] ?? "");
  const [newRight, setNewRight] = useState(() => project.glyphs.V ? "V" : project.glyphOrder[2] ?? project.glyphOrder[0] ?? "");
  const [newValue, setNewValue] = useState(-50);
  const dragRef = useRef<{ startX: number; origVal: number; scale: number } | null>(null);

  const glyphLabel = (id: string) => {
    const g = project.glyphs[id];
    if (!g) return id;
    return g.unicode != null ? displayChar(g.unicode) : g.name;
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return project.kerning.filter((k) => {
      if (!q) return true;
      const l = glyphLabel(k.left).toLowerCase();
      const r = glyphLabel(k.right).toLowerCase();
      return (l + r).includes(q) || k.left.toLowerCase().includes(q) || k.right.toLowerCase().includes(q);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.kerning, project.glyphs, search]);

  const activePair: KerningPair | null =
    project.kerning.find((k) => k.id === selectedId) ?? filtered[0] ?? null;

  const setPairValue = (id: string, value: number, coalesce = true) => {
    mutate(
      (p) => ({
        ...p,
        kerning: p.kerning.map((k) => (k.id === id ? { ...k, value: Math.round(value) } : k)),
      }),
      "Adjust kerning",
      coalesce ? { coalesceKey: `kern:${id}` } : undefined,
    );
  };

  const addPair = (left: string, right: string, value: number) => {
    if (!left || !right) return;
    const existing = project.kerning.find((k) => k.left === left && k.right === right);
    if (existing) {
      setSelectedId(existing.id);
      toast.warning("Pair already exists", "Selected existing pair.");
      return;
    }
    const id = uid("k");
    mutate(
      (p) => ({ ...p, kerning: [...p.kerning, { id, left, right, value: Math.round(value) }] }),
      "Add kerning pair",
    );
    setSelectedId(id);
  };

  const seedClassicPairs = () => {
    let added = 0;
    mutate((p) => {
      const existing = new Set(p.kerning.map((k) => `${k.left}:${k.right}`));
      const next = [...p.kerning];
      for (const [lCh, rCh] of CLASSIC_PAIRS) {
        const lg = glyphByUnicode(p, lCh.codePointAt(0)!);
        const rg = glyphByUnicode(p, rCh.codePointAt(0)!);
        if (!lg || !rg || existing.has(`${lg.id}:${rg.id}`)) continue;
        next.push({ id: uid("k"), left: lg.id, right: rg.id, value: -50 });
        existing.add(`${lg.id}:${rg.id}`);
        added++;
      }
      return added ? { ...p, kerning: next } : p;
    }, "Add starter kerning pairs");
    toast.success(added ? `Added ${added} classic kerning pair(s)` : "Starter pairs already present");
  };

  const deletePair = (id: string) => {
    mutate(
      (p) => ({ ...p, kerning: p.kerning.filter((k) => k.id !== id) }),
      "Delete kerning pair",
    );
    if (selectedId === id) setSelectedId(null);
  };

  // Build SVG contextual preview: H + Left + Right + o
  const stage = useMemo(() => {
    if (!activePair) return null;
    const lg = project.glyphs[activePair.left];
    const rg = project.glyphs[activePair.right];
    if (!lg || !rg) return null;
    const hGlyph = glyphByUnicode(project, 0x48);
    const oGlyph = glyphByUnicode(project, 0x6f);
    const asc = Math.max(project.metrics.ascender, project.metrics.capHeight) + 120;
    const desc = project.metrics.descender - 100;
    let x = 80;
    const parts: { d: string; color: string; role: string }[] = [];

    if (hGlyph?.contours.length) {
      parts.push({
        d: contoursToPathD(hGlyph.contours.map((c) => transformContour(c, [1, 0, 0, -1, x, asc]))),
        color: "var(--faint)",
        role: "context",
      });
      x += hGlyph.advanceWidth;
    }

    const leftX = x;
    parts.push({
      d: contoursToPathD(lg.contours.map((c) => transformContour(c, [1, 0, 0, -1, leftX, asc]))),
      color: "var(--glyph-fill)",
      role: "left",
    });
    x += lg.advanceWidth + activePair.value;

    const rightX = x;
    parts.push({
      d: contoursToPathD(rg.contours.map((c) => transformContour(c, [1, 0, 0, -1, rightX, asc]))),
      color: "var(--accent)",
      role: "right",
    });
    x += rg.advanceWidth;

    if (oGlyph?.contours.length) {
      parts.push({
        d: contoursToPathD(oGlyph.contours.map((c) => transformContour(c, [1, 0, 0, -1, x, asc]))),
        color: "var(--faint)",
        role: "context",
      });
      x += oGlyph.advanceWidth;
    }

    return {
      parts,
      width: Math.max(x + 80, project.metrics.unitsPerEm * 2),
      height: asc - desc,
      baselineY: asc,
      rightX,
      lg,
      rg,
    };
  }, [activePair, project]);

  const selectableGlyphs = useMemo(
    () => project.glyphOrder.filter((id) => id !== ".notdef"),
    [project.glyphOrder],
  );

  return (
    <div className="flex h-full flex-col overflow-hidden md:flex-row">
      {/* Left: Pair List */}
      <aside className="flex h-64 w-full shrink-0 flex-col border-b border-line bg-panel md:h-full md:w-72 md:border-b-0 md:border-r">
        <div className="flex items-center justify-between border-b border-line px-3 py-2">
          <div className="flex items-center gap-2">
            <span className="text-2xs font-semibold uppercase tracking-[0.08em] text-subtle">Kerning pairs</span>
            <Badge>{project.kerning.length}</Badge>
          </div>
          <Button size="xs" variant="ghost" icon={<Sparkles className="size-3" />} onClick={seedClassicPairs}>
            Starter pairs
          </Button>
        </div>

        {/* Add pair form */}
        <div className="flex items-center gap-1 border-b border-line p-2">
          <Select value={newLeft} onChange={(e) => setNewLeft(e.target.value)} className="w-20" aria-label="Left glyph">
            {selectableGlyphs.map((id) => (
              <option key={id} value={id}>
                {glyphLabel(id)} ({id})
              </option>
            ))}
          </Select>
          <Select value={newRight} onChange={(e) => setNewRight(e.target.value)} className="w-20" aria-label="Right glyph">
            {selectableGlyphs.map((id) => (
              <option key={id} value={id}>
                {glyphLabel(id)} ({id})
              </option>
            ))}
          </Select>
          <NumberField value={newValue} onChange={setNewValue} className="w-16" title="Initial kerning value" />
          <IconButton label="Add kerning pair" size="sm" onClick={() => addPair(newLeft, newRight, newValue)}>
            <Plus />
          </IconButton>
        </div>

        <div className="border-b border-line p-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-subtle" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search pairs (AV, To)…" className="h-7 pl-7 text-xs" />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <p className="p-4 text-center text-xs text-subtle">No kerning pairs yet. Add one above or click Starter pairs.</p>
          ) : (
            filtered.map((k) => {
              const active = activePair?.id === k.id;
              return (
                <div
                  key={k.id}
                  onClick={() => setSelectedId(k.id)}
                  className={cn(
                    "flex cursor-pointer items-center justify-between rounded-sm px-2.5 py-1.5 text-xs transition-colors",
                    active ? "bg-accent-soft text-accent-strong" : "text-fg hover:bg-hover",
                  )}
                >
                  <span className="font-mono text-sm">
                    {glyphLabel(k.left)}
                    {glyphLabel(k.right)}
                    <span className="ml-2 text-2xs text-subtle">
                      {k.left}/{k.right}
                    </span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className={cn("font-mono text-xs", k.value < 0 ? "text-warning" : k.value > 0 ? "text-success" : "text-subtle")}>
                      {k.value > 0 ? `+${k.value}` : k.value}
                    </span>
                    <button
                      type="button"
                      aria-label="Delete kerning pair"
                      onClick={(e) => {
                        e.stopPropagation();
                        deletePair(k.id);
                      }}
                      className="rounded-xs p-0.5 text-subtle hover:text-danger"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Stage */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--canvas-bg)]">
        {!activePair || !stage ? (
          <EmptyState
            className="h-full"
            title="Select or create a kerning pair"
            description="Adjust pair spacing visually by dragging the second glyph, or enter an exact font-unit offset."
            action={
              <Button variant="primary" icon={<Sparkles className="size-3.5" />} onClick={seedClassicPairs}>
                Add classic kerning pairs (AV, To, Wa…)
              </Button>
            }
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-panel px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span className="font-mono text-base font-semibold text-fg">
                  {glyphLabel(activePair.left)}
                  {glyphLabel(activePair.right)}
                </span>
                <span className="text-xs text-subtle">
                  {activePair.left} → {activePair.right}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-2xs text-subtle">Kern offset:</span>
                <NumberField
                  value={activePair.value}
                  step={5}
                  suffix="u"
                  onChange={(v) => setPairValue(activePair.id, v)}
                  className="w-24"
                />
                {[-20, -5, 5, 20].map((delta) => (
                  <Button key={delta} size="xs" variant="secondary" onClick={() => setPairValue(activePair.id, activePair.value + delta)}>
                    {delta > 0 ? `+${delta}` : delta}
                  </Button>
                ))}
              </div>
            </div>

            <div className="flex min-h-0 flex-1 items-center justify-center p-4">
              <svg
                viewBox={`0 0 ${stage.width} ${stage.height}`}
                className="h-full max-h-[460px] w-full cursor-ew-resize select-none"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const rect = e.currentTarget.getBoundingClientRect();
                  beginTransaction("Drag kerning pair");
                  dragRef.current = {
                    startX: e.clientX,
                    origVal: activePair.value,
                    scale: stage.width / Math.max(1, rect.width),
                  };
                }}
                onPointerMove={(e) => {
                  if (!dragRef.current) return;
                  const dx = (e.clientX - dragRef.current.startX) * dragRef.current.scale;
                  setPairValue(activePair.id, dragRef.current.origVal + dx, false);
                }}
                onPointerUp={() => {
                  if (dragRef.current) {
                    dragRef.current = null;
                    commitTransaction();
                  }
                }}
              >
                <line x1={0} y1={stage.baselineY} x2={stage.width} y2={stage.baselineY} stroke="var(--accent)" strokeOpacity={0.35} strokeWidth={2} />
                <line x1={stage.rightX} y1={0} x2={stage.rightX} y2={stage.height} stroke="var(--accent)" strokeOpacity={0.25} strokeDasharray="6 6" strokeWidth={2} />
                {stage.parts.map((part, i) => (
                  <path key={i} d={part.d} fill={part.color} />
                ))}
              </svg>
            </div>

            {/* Real compiled font context strip */}
            <div className="border-t border-line bg-panel px-5 py-4">
              <p className="mb-1 text-2xs font-semibold uppercase tracking-[0.06em] text-subtle">
                Compiled OpenType GPOS/kern rendering
              </p>
              <p
                className="truncate text-3xl text-fg"
                style={{ fontFamily: previewFamily ? `"${previewFamily}", sans-serif` : "inherit", fontKerning: "normal" }}
              >
                H{glyphLabel(activePair.left)}
                {glyphLabel(activePair.right)}o {glyphLabel(activePair.left)}
                {glyphLabel(activePair.right)}AVATAR WAVE To Ta Yo
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function KerningPage() {
  return (
    <BrowserOnly reason="Kerning editor runs locally in the browser.">
      <ProjectRoute section="kerning">
        <KerningInner />
      </ProjectRoute>
    </BrowserOnly>
  );
}
