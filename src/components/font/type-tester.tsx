"use client";

import type { ReactNode } from "react";
import { AlignCenter, AlignLeft, AlignRight, ArrowLeftRight, Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Slider } from "@/components/ui/fields";

export interface TesterState {
  text: string;
  size: number;
  lineHeight: number;
  tracking: number; // em
  fg: string;
  bg: string;
  align: "left" | "center" | "right";
}

export const DEFAULT_TESTER: TesterState = {
  text: "The quick brown fox jumps over the lazy dog",
  size: 64,
  lineHeight: 1.25,
  tracking: 0,
  fg: "auto",
  bg: "auto",
  align: "left",
};

/** "auto" colours follow the site theme (light or dark). */
export const AUTO = "auto";
const cssFg = (v: string) => (v === AUTO ? "var(--fg)" : v);
const cssBg = (v: string) => (v === AUTO ? "var(--panel)" : v);

/** Resolves "auto" to the current theme colour (for canvas rendering and colour inputs). */
export function resolveColor(v: string, kind: "fg" | "bg"): string {
  if (v !== AUTO) return v;
  if (typeof window === "undefined") return kind === "fg" ? "#1a1a1d" : "#ffffff";
  const raw = getComputedStyle(document.documentElement).getPropertyValue(kind === "fg" ? "--fg" : "--panel").trim();
  return /^#[0-9a-f]{6}$/i.test(raw) ? raw : kind === "fg" ? "#1a1a1d" : "#ffffff";
}

export const SAMPLE_TEXTS: { label: string; text: string }[] = [
  { label: "Pangram", text: "The quick brown fox jumps over the lazy dog" },
  { label: "Hello", text: "Hello! My name is Alex, nice to meet you." },
  { label: "a–z", text: "abcdefghijklmnopqrstuvwxyz" },
  { label: "A–Z 0–9", text: "ABCDEFGHIJKLMNOPQRSTUVWXYZ\n0123456789" },
  { label: "Card", text: "Happy birthday!\nWishing you the best year yet." },
  { label: "Note", text: "Don't forget: coffee at 10, call mum, buy flowers." },
  { label: "Quote", text: "Sphinx of black quartz, judge my vow." },
];

export const COLOR_PRESETS: { name: string; fg: string; bg: string }[] = [
  { name: "Match site theme", fg: "auto", bg: "auto" },
  { name: "Ink on paper", fg: "#1a1a1d", bg: "#ffffff" },
  { name: "Paper on ink", fg: "#f5f4f3", bg: "#1a1a1d" },
  { name: "Amber", fg: "#945424", bg: "#fffbeb" },
  { name: "Blueprint", fg: "#1e40af", bg: "#eff6ff" },
  { name: "Lilac", fg: "#6d28d9", bg: "#faf5ff" },
  { name: "Mint", fg: "#166534", bg: "#effdf5" },
  { name: "Rose", fg: "#be123c", bg: "#fff1f2" },
  { name: "Chalkboard", fg: "#ecfdf5", bg: "#1f3b2d" },
];

/**
 * Live type tester: editable text rendered in a given font family, with
 * sample texts, size, spacing, alignment and text/background colours.
 */
export function TypeTester({
  family,
  value,
  onChange,
  loading,
  empty,
  toolbar,
  className,
}: {
  family: string | null;
  value: TesterState;
  onChange: (next: TesterState) => void;
  loading?: boolean;
  empty?: ReactNode;
  toolbar?: ReactNode;
  className?: string;
}) {
  const set = (patch: Partial<TesterState>) => onChange({ ...value, ...patch });

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {/* samples */}
      <div className="flex flex-wrap items-center gap-1.5">
        {SAMPLE_TEXTS.map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={() => set({ text: s.text })}
            className={cn(
              "h-7 rounded-full border px-3 text-xs transition-colors",
              value.text === s.text ? "border-transparent bg-primary text-on-primary" : "border-line bg-panel text-muted hover:bg-hover hover:text-fg",
            )}
          >
            {s.label}
          </button>
        ))}
        {toolbar && <div className="ml-auto flex items-center gap-1.5">{toolbar}</div>}
      </div>

      {/* canvas */}
      <div
        className={cn(
          "relative min-h-[260px] overflow-hidden rounded-2xl transition-colors",
          family ? "border border-line shadow-card" : "border-2 border-dashed border-line-strong bg-raised",
        )}
        style={family ? { background: cssBg(value.bg) } : undefined}
      >
        {family ? (
          <textarea
            value={value.text}
            onChange={(e) => set({ text: e.target.value })}
            spellCheck={false}
            aria-label="Type to test the font"
            placeholder="Type something…"
            className="block min-h-[260px] w-full resize-y bg-transparent p-6 outline-none placeholder:opacity-40"
            style={{
              fontFamily: `"${family}", var(--font-inter), sans-serif`,
              fontSize: value.size,
              lineHeight: value.lineHeight,
              letterSpacing: `${value.tracking}em`,
              color: cssFg(value.fg),
              textAlign: value.align,
              opacity: loading ? 0.45 : 1,
            }}
          />
        ) : (
          <div className="flex min-h-[260px] items-center justify-center p-6 text-center text-sm text-muted">
            {empty}
          </div>
        )}
        {loading && (
          <span className="absolute right-3 top-3 rounded-full border border-line bg-panel px-2.5 py-1 text-2xs text-muted shadow-card">Building preview…</span>
        )}
      </div>

      {/* controls */}
      <div className="grid gap-3 rounded-2xl border border-line bg-raised p-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_auto]">
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Smaller" onClick={() => set({ size: Math.max(12, value.size - 8) })} className="flex size-7 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-hover hover:text-fg">
            <Minus className="size-3.5" />
          </button>
          <Slider aria-label="Font size" min={12} max={200} value={value.size} onChange={(size) => set({ size })} className="flex-1" />
          <button type="button" aria-label="Bigger" onClick={() => set({ size: Math.min(200, value.size + 8) })} className="flex size-7 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-hover hover:text-fg">
            <Plus className="size-3.5" />
          </button>
          <span className="w-11 text-right font-mono text-2xs text-subtle">{value.size}px</span>
        </div>
        <Slider label="Line height" min={0.8} max={2.4} step={0.05} value={value.lineHeight} format={(v) => v.toFixed(2)} onChange={(lineHeight) => set({ lineHeight })} />
        <Slider
          label={<span className="inline-flex items-center gap-1"><ArrowLeftRight className="size-3" /> Letter spacing</span>}
          min={-0.1}
          max={0.4}
          step={0.01}
          value={value.tracking}
          format={(v) => `${v.toFixed(2)}em`}
          onChange={(tracking) => set({ tracking })}
        />
        <div className="flex items-center gap-0.5 self-center rounded-md border border-line bg-panel p-0.5">
          {(
            [
              ["left", AlignLeft],
              ["center", AlignCenter],
              ["right", AlignRight],
            ] as const
          ).map(([a, Icon]) => (
            <button
              key={a}
              type="button"
              aria-label={`Align ${a}`}
              aria-pressed={value.align === a}
              onClick={() => set({ align: a })}
              className={cn("flex size-7 items-center justify-center rounded-[5px]", value.align === a ? "bg-primary text-on-primary" : "text-muted hover:bg-hover")}
            >
              <Icon className="size-3.5" />
            </button>
          ))}
        </div>
      </div>

      {/* colours */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-xs font-medium text-muted">Colours</span>
        {COLOR_PRESETS.map((c) => {
          const active = c.fg.toLowerCase() === value.fg.toLowerCase() && c.bg.toLowerCase() === value.bg.toLowerCase();
          return (
            <button
              key={c.name}
              type="button"
              title={c.name}
              aria-label={`Colour preset: ${c.name}`}
              aria-pressed={active}
              onClick={() => set({ fg: c.fg, bg: c.bg })}
              className={cn(
                "flex size-8 items-center justify-center rounded-full border text-[13px] font-bold transition-transform hover:scale-110",
                active ? "ring-2 ring-fg ring-offset-2 ring-offset-bg" : "border-line",
              )}
              style={{ background: cssBg(c.bg), color: cssFg(c.fg) }}
            >
              {c.fg === AUTO ? <span className="text-[10px] font-semibold">Auto</span> : "Aa"}
            </button>
          );
        })}
        <span className="mx-1 h-6 w-px bg-line" />
        <ColorInput label="Text" value={value.fg} kind="fg" onChange={(fg) => set({ fg })} />
        <ColorInput label="Background" value={value.bg} kind="bg" onChange={(bg) => set({ bg })} />
        <button
          type="button"
          onClick={() => set({ fg: resolveColor(value.bg, "bg"), bg: resolveColor(value.fg, "fg") })}
          className="h-8 rounded-sm px-2 text-xs text-muted hover:bg-hover hover:text-fg"
        >
          Swap
        </button>
      </div>
    </div>
  );
}

function ColorInput({ label, value, kind, onChange }: { label: string; value: string; kind: "fg" | "bg"; onChange: (v: string) => void }) {
  const auto = value === AUTO;
  return (
    <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-sm border border-line bg-panel pl-1 pr-2.5 text-xs text-muted hover:bg-hover">
      <span className="relative size-6 overflow-hidden rounded-[4px] border border-line" style={{ background: kind === "fg" ? cssFg(value) : cssBg(value) }}>
        <input type="color" value={auto ? (kind === "fg" ? "#1a1a1d" : "#ffffff") : value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" aria-label={`${label} colour`} />
      </span>
      {label}
      <span className="font-mono text-2xs uppercase text-subtle">{auto ? "Auto" : value}</span>
    </label>
  );
}

/** Renders the tester text to a PNG specimen in the chosen colours. */
export async function renderSpecimenPng(family: string, state: TesterState, caption: string): Promise<Blob> {
  const scale = 2;
  const width = 1600;
  const pad = 96;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const font = `${state.size * 1.4 * scale}px "${family}"`;
  ctx.font = font;
  const maxW = (width - pad * 2) * scale;
  // word-wrap each paragraph
  const lines: string[] = [];
  for (const para of state.text.split("\n")) {
    let line = "";
    for (const word of para.split(/(\s+)/)) {
      const test = line + word;
      if (ctx.measureText(test).width > maxW && line.trim()) {
        lines.push(line.trimEnd());
        line = word.trimStart();
      } else line = test;
    }
    lines.push(line);
  }
  const lh = state.size * 1.4 * state.lineHeight * scale;
  const height = Math.max(600 * scale, Math.ceil(pad * 2 * scale + lines.length * lh + 60 * scale));
  canvas.width = width * scale;
  canvas.height = height;
  ctx.fillStyle = resolveColor(state.bg, "bg");
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = resolveColor(state.fg, "fg");
  ctx.font = font;
  ctx.textBaseline = "alphabetic";
  if ("letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${state.tracking * state.size * 1.4 * scale}px`;
  ctx.textAlign = state.align;
  const x = state.align === "left" ? pad * scale : state.align === "right" ? canvas.width - pad * scale : canvas.width / 2;
  lines.forEach((l, i) => ctx.fillText(l, x, pad * scale + lh * (i + 0.8)));
  ctx.textAlign = "left";
  ctx.globalAlpha = 0.55;
  ctx.font = `${14 * scale}px ui-sans-serif, system-ui, sans-serif`;
  ctx.fillText(caption, pad * scale, canvas.height - 40 * scale);
  return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not render image"))), "image/png"));
}
