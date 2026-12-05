"use client";

import { useMemo, useState } from "react";
import type { FontCategory, FontStyleKind } from "@/types/font";
import { useProject } from "@/stores/project-store";
import { transformContour } from "@/lib/font-engine/geometry";
import { scaleProject, shiftAllGlyphs } from "@/lib/font-engine/glyph-ops";
import { defaultMetrics, FONT_CATEGORIES, glyphByUnicode, STYLE_WEIGHTS } from "@/lib/font-engine/project";
import { contoursToPathD } from "@/lib/svg-engine/path-data";
import { ProjectRoute } from "@/components/layout/project-shell";
import { Button } from "@/components/ui/button";
import { Field, Input, NumberField, Select, Switch, Textarea } from "@/components/ui/fields";
import { BrowserOnly, Panel, SectionTitle } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";

const STYLES: FontStyleKind[] = ["Regular", "Italic", "Bold", "Bold Italic", "Light", "Medium", "Custom"];

function MetricsInner() {
  const project = useProject((s) => s.project)!;
  const mutate = useProject((s) => s.mutate);

  const [targetUpm, setTargetUpm] = useState(project.metrics.unitsPerEm);
  const [shiftDy, setShiftDy] = useState(0);

  const m = project.metrics;
  const info = project.info;

  const setInfo = (patch: Partial<typeof info>, label = "Update font info") => {
    mutate((p) => ({ ...p, info: { ...p.info, ...patch } }), label, { coalesceKey: `info:${label}` });
  };

  const setMetric = (patch: Partial<typeof m>, label = "Update metrics") => {
    mutate((p) => ({ ...p, metrics: { ...p.metrics, ...patch } }), label, { coalesceKey: `metrics:${label}` });
  };

  // Live visual metrics diagram using actual H, x, p glyphs from the font
  const diagram = useMemo(() => {
    const cps = [0x48, 0x78, 0x70]; // H, x, p
    let x = 80;
    const paths: string[] = [];
    const top = Math.max(m.ascender, m.capHeight) + Math.round(m.unitsPerEm * 0.12);
    const bot = m.descender - Math.round(m.unitsPerEm * 0.12);
    for (const cp of cps) {
      const g = glyphByUnicode(project, cp);
      if (g && g.contours.length) {
        paths.push(contoursToPathD(g.contours.map((c) => transformContour(c, [1, 0, 0, -1, x, top]))));
        x += g.advanceWidth + 40;
      } else {
        x += m.defaultAdvanceWidth;
      }
    }
    const width = Math.max(x + 120, m.unitsPerEm * 1.8);
    const height = Math.max(400, top - bot);
    const toY = (fontY: number) => top - fontY;
    return { paths, width, height, toY };
  }, [project, m]);

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-2">
        {/* Vertical Metrics & Visual Guide */}
        <Panel className="flex flex-col gap-4 p-4 lg:col-span-2">
          <SectionTitle
            action={
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  mutate((p) => ({ ...p, metrics: defaultMetrics(p.metrics.unitsPerEm, p.info.category) }), "Reset metrics");
                  toast.success("Metrics reset to category defaults");
                }}
              >
                Reset to defaults
              </Button>
            }
          >
            Typography Vertical Metrics
          </SectionTitle>

          <div className="grid gap-5 md:grid-cols-[1.2fr_1fr]">
            <div className="overflow-hidden rounded-sm border border-line bg-[var(--canvas-bg)] p-2">
              <svg viewBox={`0 0 ${diagram.width} ${diagram.height}`} className="h-56 w-full">
                {[
                  { label: `Ascender (${m.ascender})`, y: m.ascender, color: "var(--subtle)", dash: "6 4" },
                  { label: `Cap Height (${m.capHeight})`, y: m.capHeight, color: "var(--success)" },
                  { label: `x-Height (${m.xHeight})`, y: m.xHeight, color: "var(--warning)" },
                  { label: "Baseline (0)", y: 0, color: "var(--accent)" },
                  { label: `Descender (${m.descender})`, y: m.descender, color: "var(--subtle)", dash: "6 4" },
                ].map((line) => {
                  const sy = diagram.toY(line.y);
                  return (
                    <g key={line.label}>
                      <line x1={0} y1={sy} x2={diagram.width} y2={sy} stroke={line.color} strokeWidth={2} strokeDasharray={line.dash} />
                      <text x={14} y={sy - 10} fill={line.color} fontSize={28} fontFamily="var(--font-jetbrains), monospace">
                        {line.label}
                      </text>
                    </g>
                  );
                })}
                {diagram.paths.map((d, i) => (
                  <path key={i} d={d} fill="var(--glyph-fill)" fillOpacity={0.85} />
                ))}
              </svg>
            </div>

            <div className="grid grid-cols-2 gap-3 content-start">
              <Field label="Ascender">
                <NumberField value={m.ascender} onChange={(v) => setMetric({ ascender: Math.round(v) }, "Ascender")} />
              </Field>
              <Field label="Descender">
                <NumberField value={m.descender} max={0} onChange={(v) => setMetric({ descender: Math.min(0, Math.round(v)) }, "Descender")} />
              </Field>
              <Field label="Cap Height">
                <NumberField value={m.capHeight} min={1} onChange={(v) => setMetric({ capHeight: Math.round(v) }, "Cap height")} />
              </Field>
              <Field label="x-Height">
                <NumberField value={m.xHeight} min={1} onChange={(v) => setMetric({ xHeight: Math.round(v) }, "x-height")} />
              </Field>
              <Field label="Line Gap">
                <NumberField value={m.lineGap} min={0} onChange={(v) => setMetric({ lineGap: Math.round(v) }, "Line gap")} />
              </Field>
              <Field label="Default Advance">
                <NumberField value={m.defaultAdvanceWidth} min={0} onChange={(v) => setMetric({ defaultAdvanceWidth: Math.round(v) }, "Default advance")} />
              </Field>
              <Field label="Default Side Bearing">
                <NumberField value={m.defaultSideBearing} onChange={(v) => setMetric({ defaultSideBearing: Math.round(v) }, "Default side bearing")} />
              </Field>
              <div className="flex flex-col justify-end">
                <div className="rounded-sm border border-line bg-raised px-2.5 py-1.5 text-2xs text-subtle">
                  Line height: <span className="font-mono text-fg">{m.ascender - m.descender + m.lineGap}</span> units
                </div>
              </div>
            </div>
          </div>
        </Panel>

        {/* Font Identity */}
        <Panel className="flex flex-col gap-3 p-4">
          <SectionTitle>Naming &amp; Classification</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Family Name" className="sm:col-span-2">
              <Input value={info.familyName} onChange={(e) => setInfo({ familyName: e.target.value }, "Family name")} />
            </Field>
            <Field label="Style">
              <Select
                value={info.style}
                onChange={(e) => {
                  const s = e.target.value as FontStyleKind;
                  const sw = STYLE_WEIGHTS[s];
                  setInfo(
                    {
                      style: s,
                      styleName: s === "Custom" ? info.styleName : s,
                      weight: sw.weight,
                      italic: sw.italic,
                      italicAngle: sw.italic ? -10 : 0,
                    },
                    "Style",
                  );
                }}
              >
                {STYLES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </Field>
            <Field label="Style Name">
              <Input value={info.styleName} onChange={(e) => setInfo({ styleName: e.target.value }, "Style name")} />
            </Field>
            <Field label="Weight Class">
              <NumberField value={info.weight} min={1} max={1000} step={10} onChange={(v) => setInfo({ weight: v }, "Weight")} />
            </Field>
            <Field label="Category">
              <Select value={info.category} onChange={(e) => setInfo({ category: e.target.value as FontCategory }, "Category")}>
                {FONT_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
            <div className="flex items-center justify-between sm:col-span-2">
              <Switch checked={info.italic} onChange={(italic) => setInfo({ italic }, "Italic flag")} label="Italic style bit" />
              <div className="w-28">
                <NumberField label="Angle" suffix="°" value={info.italicAngle} min={-45} max={45} onChange={(v) => setInfo({ italicAngle: v }, "Italic angle")} />
              </div>
            </div>
            <Field label="Version">
              <Input value={info.version} onChange={(e) => setInfo({ version: e.target.value }, "Version")} />
            </Field>
            <Field label="Vendor ID (4 chars)">
              <Input value={info.vendorID} maxLength={4} onChange={(e) => setInfo({ vendorID: e.target.value }, "Vendor ID")} />
            </Field>
          </div>
        </Panel>

        {/* Credits, License & Global Scale/Shift */}
        <div className="flex flex-col gap-6">
          <Panel className="flex flex-col gap-3 p-4">
            <SectionTitle>Copyright &amp; License Metadata</SectionTitle>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Designer">
                <Input value={info.designer} onChange={(e) => setInfo({ designer: e.target.value }, "Designer")} />
              </Field>
              <Field label="Manufacturer">
                <Input value={info.manufacturer} onChange={(e) => setInfo({ manufacturer: e.target.value }, "Manufacturer")} />
              </Field>
              <Field label="Copyright" className="sm:col-span-2">
                <Input value={info.copyright} onChange={(e) => setInfo({ copyright: e.target.value }, "Copyright")} />
              </Field>
              <Field label="License" className="sm:col-span-2">
                <Input value={info.license} onChange={(e) => setInfo({ license: e.target.value }, "License")} />
              </Field>
              <Field label="Description" className="sm:col-span-2">
                <Textarea rows={2} value={info.description} onChange={(e) => setInfo({ description: e.target.value }, "Description")} />
              </Field>
            </div>
          </Panel>

          <Panel className="flex flex-col gap-3 p-4">
            <SectionTitle>Units per Em &amp; Global Baseline Shift</SectionTitle>
            <div className="flex flex-wrap items-end gap-2">
              <Field label={`Scale UPM (currently ${m.unitsPerEm})`} className="flex-1">
                <NumberField value={targetUpm} min={16} max={16384} onChange={setTargetUpm} />
              </Field>
              <Button
                variant="secondary"
                disabled={targetUpm === m.unitsPerEm}
                onClick={() => {
                  mutate((p) => scaleProject(p, targetUpm), `Scale UPM to ${targetUpm}`);
                  toast.success(`Rescaled all glyphs and metrics to ${targetUpm} UPM`);
                }}
              >
                Rescale project
              </Button>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Shift all glyphs vertically" className="flex-1">
                <NumberField value={shiftDy} onChange={setShiftDy} suffix="u" />
              </Field>
              <Button
                variant="secondary"
                disabled={shiftDy === 0}
                onClick={() => {
                  mutate((p) => shiftAllGlyphs(p, shiftDy), `Shift baseline ${shiftDy}`);
                  toast.success(`Shifted all glyphs by ${shiftDy} units`);
                  setShiftDy(0);
                }}
              >
                Shift outlines
              </Button>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

export default function MetricsPage() {
  return (
    <BrowserOnly reason="Font metrics are stored locally in IndexedDB.">
      <ProjectRoute section="metrics">
        <MetricsInner />
      </ProjectRoute>
    </BrowserOnly>
  );
}
