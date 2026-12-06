"use client";

import { downloadTemplate } from "@/components/import-tools/template-guide";
import { useState, type ReactNode } from "react";
import { ArrowRight, Check, FileDown, ImagePlus, PenTool, ShieldCheck, Signature, Sparkles, UserX, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Vector letter "a" with visible anchor points and handles, drawn on load. */
function GlyphShowcase() {
  // anchors and handles of a hand-tuned single-storey "a" (viewBox 0 0 320 320, y-down)
  const bowl = "M214 168c-14-8-34-12-56-12-46 0-78 22-78 58 0 32 26 52 62 52 38 0 62-22 72-50";
  const stem = "M214 266V140c0-40-28-62-70-62-32 0-56 14-66 38";
  const handles: [number, number, number, number][] = [
    [214, 168, 200, 160],
    [158, 156, 112, 156],
    [80, 214, 80, 246],
    [142, 266, 180, 266],
    [144, 78, 176, 78],
    [78, 116, 86, 98],
  ];
  return (
    <div className="relative size-full rounded-xl bg-canvas">
      <svg viewBox="0 0 320 320" className="size-full" aria-label="Animated vector outline of the letter a">
        {[
          { y: 266, label: "baseline", c: "var(--guide-baseline)" },
          { y: 78, label: "x-height", c: "var(--guide-xheight)" },
          { y: 30, label: "ascender", c: "var(--guide-metric)" },
        ].map((g) => (
          <g key={g.label}>
            <line x1="16" x2="304" y1={g.y} y2={g.y} stroke={g.c} strokeWidth="0.75" strokeDasharray={g.label === "baseline" ? undefined : "3 4"} />
            <text x="302" y={g.y - 5} textAnchor="end" fontSize="9" fill={g.c} fontFamily="var(--font-jetbrains), monospace">
              {g.label}
            </text>
          </g>
        ))}
        <line x1="56" x2="56" y1="20" y2="300" stroke="var(--guide-advance)" strokeWidth="0.6" strokeDasharray="2 4" />
        <line x1="250" x2="250" y1="20" y2="300" stroke="var(--guide-advance)" strokeWidth="0.6" strokeDasharray="2 4" />
        <path d={stem} fill="none" stroke="var(--glyph-fill)" strokeWidth="26" strokeLinecap="round" className="draw-path" style={{ ["--len" as string]: 520 }} />
        <path d={bowl} fill="none" stroke="var(--glyph-fill)" strokeWidth="26" strokeLinecap="round" className="draw-path" style={{ ["--len" as string]: 520, animationDelay: "0.5s" }} />
        <path d={stem} fill="none" stroke="var(--honey)" strokeWidth="1" />
        <path d={bowl} fill="none" stroke="var(--honey)" strokeWidth="1" />
        {handles.map(([x, y, hx, hy], i) => (
          <g key={i} className="animate-fade-in" style={{ animationDelay: `${1.6 + i * 0.08}s`, animationFillMode: "both" }}>
            <line x1={x} y1={y} x2={hx} y2={hy} stroke="var(--handle)" strokeWidth="0.9" />
            <circle cx={hx} cy={hy} r="3.2" fill="var(--canvas-em)" stroke="var(--handle)" strokeWidth="1.2" />
            <rect x={x - 4} y={y - 4} width="8" height="8" fill={i % 2 ? "var(--node-smooth)" : "var(--canvas-em)"} stroke="var(--node-corner)" strokeWidth="1.2" />
          </g>
        ))}
      </svg>
      <div className="absolute left-3 top-3 rounded-sm border border-line bg-panel px-2 py-1 font-mono text-[10px] text-muted shadow-card">
        x <span className="text-fg">214</span> · y <span className="text-fg">168</span>
      </div>
      <div className="absolute bottom-3 right-3 rounded-sm border border-line bg-panel px-2 py-1 text-[10px] text-muted shadow-card">
        <span className="text-success">●</span> 6 nodes · smooth
      </div>
    </div>
  );
}

/** Live type tester rendered in the author's handwriting face. */
function HandwritingTester() {
  const [text, setText] = useState("hello there, this is my handwriting");
  return (
    <label className="group relative flex h-full min-w-0 cursor-text flex-col rounded-xl border border-line bg-panel p-5 transition-colors focus-within:border-accent-line">
      <span className="mb-2 flex items-center justify-between text-2xs font-medium uppercase tracking-[0.12em] text-subtle">
        <span>Try it · type anything</span>
        <span className="font-mono normal-case tracking-normal">{text.length}/80</span>
      </span>
      <span
        className={cn(
          "display-hand block min-h-[2.4em] min-w-0 flex-1 leading-snug text-fg transition-[font-size] duration-200 [overflow-wrap:anywhere]",
          text.length > 56 ? "text-[24px] sm:text-[28px]" : text.length > 32 ? "text-[28px] sm:text-[34px]" : "text-[32px] sm:text-[40px]",
        )}
        aria-hidden
      >
        {text}
        <span className="caret ml-0.5 inline-block h-[0.9em] w-[2px] translate-y-[0.12em] bg-accent" />
      </span>
      <span className="mt-3 text-xs text-subtle">This is a real font made with Font Studio — rendered live in your browser.</span>
      <input
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, 80))}
        aria-label="Type text to preview in handwriting"
        className="absolute inset-0 size-full cursor-text opacity-0"
        spellCheck={false}
        autoComplete="off"
      />
    </label>
  );
}

/** Pastel sticky note that floats beside the hero headline. */
function Note({ className, tone, children, rotate = 0, delay = 0 }: { className?: string; tone: "butter" | "blue" | "lilac" | "mint"; children: ReactNode; rotate?: number; delay?: number }) {
  const tones = {
    butter: "bg-butter border-honey",
    blue: "bg-note-blue border-note-blue-edge",
    lilac: "bg-note-lilac border-note-lilac-edge",
    mint: "bg-note-mint border-note-mint-edge",
  } as const;
  return (
    <div
      aria-hidden
      className={cn("pointer-events-none absolute hidden xl:block", className)}
      style={{ transform: `rotate(${rotate}deg)` }}
    >
      <div className={cn("float-y rounded-2xl border p-4 shadow-float", tones[tone])} style={{ animationDelay: `${delay}s` }}>
        {children}
      </div>
    </div>
  );
}

export function Hero({
  onUpload,
  onDropFile,
  onSample,
  onStudio,
  onNew,
  busy,
}: {
  onUpload: () => void;
  onDropFile?: (file: File) => void;
  onSample?: () => void;
  onStudio: () => void;
  onNew: () => void;
  busy?: boolean;
}) {
  const [over, setOver] = useState(false);
  return (
    <section className="relative overflow-hidden bg-sunlit">
      <div className="bg-dots pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_60%_50%_at_50%_30%,#000_20%,transparent_100%)]" />

      {/* floating notes */}
      <Note tone="butter" rotate={-6} className="left-[4%] top-24 w-48">
        <p className="text-2xs font-semibold uppercase tracking-wider text-accent">Your sheet</p>
        <p className="display-hand mt-1 text-4xl text-fg">abc xyz</p>
      </Note>
      <Note tone="blue" rotate={5} delay={1.2} className="right-[5%] top-20 w-44">
        <div className="flex items-end justify-center gap-0 text-5xl font-bold tracking-tighter text-fg">
          <span>A</span>
          <span className="-ml-2">V</span>
        </div>
        <p className="mt-1 text-center font-mono text-[10px] text-muted">kerning −70</p>
      </Note>
      <Note tone="lilac" rotate={4} delay={0.6} className="left-[7%] top-[330px] w-52">
        <div className="flex items-center gap-2 text-xs font-medium text-fg">
          <Signature className="size-4 text-accent" /> Letters detected
        </div>
        <div className="mt-2 grid grid-cols-6 gap-1">
          {"handwr".split("").map((c) => (
            <span key={c} className="display-hand flex aspect-square items-center justify-center rounded-md border border-note-lilac-edge bg-panel text-lg text-fg">
              {c}
            </span>
          ))}
        </div>
      </Note>
      <Note tone="mint" rotate={-4} delay={1.8} className="right-[8%] top-[320px] w-48">
        <div className="flex items-center gap-2 text-xs font-medium text-fg">
          <span className="flex size-5 items-center justify-center rounded-full bg-success text-white">
            <Check className="size-3" />
          </span>
          Font validated
        </div>
        <p className="mt-2 font-mono text-[11px] text-muted">MyFont-Regular.ttf</p>
      </Note>

      <div className="relative mx-auto max-w-6xl px-4 pb-20 pt-16 text-center sm:px-6 sm:pt-24">
        <span className="inline-flex animate-pop-in items-center gap-2 rounded-full border border-line bg-panel px-3 py-1 text-xs font-medium text-muted shadow-card">
          <span className="size-1.5 rounded-full bg-success" />
          Free · open source · no login
        </span>

        <h1
          className="font-display-sans mx-auto mt-6 max-w-4xl leading-[1.12] animate-pop-in text-[44px] text-fg sm:text-[64px]"
          style={{ animationDelay: "60ms", animationFillMode: "both" }}
        >
          Turn your handwriting
          <br />
          into{" "}
          <span className="relative inline-block">
            <span className="display-hand relative z-10 px-1 text-[1.18em] font-normal text-accent">a real font</span>
            <span aria-hidden className="absolute inset-x-0 bottom-[0.12em] -z-0 h-[0.32em] rounded-sm bg-honey/70" />
          </span>
        </h1>

        <p
          className="mx-auto mt-6 max-w-xl animate-pop-in text-base leading-relaxed text-muted sm:text-lg"
          style={{ animationDelay: "120ms", animationFillMode: "both" }}
        >
          Photograph a sheet of letters, let the studio find every character, fine-tune the curves, and download an installable
          TTF, OTF, WOFF or WOFF2 — all in your browser.
        </p>

        {/* PRIMARY: upload card */}
        <div className="mx-auto mt-10 max-w-2xl animate-pop-in" style={{ animationDelay: "180ms", animationFillMode: "both" }}>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f && onDropFile) onDropFile(f);
            }}
            className={cn(
              "group relative cursor-pointer rounded-[20px] border-2 border-dashed bg-panel p-8 shadow-float transition-all duration-200 sm:p-10",
              over ? "scale-[1.01] border-accent bg-butter" : "border-line-strong hover:border-accent-line hover:bg-butter/60",
            )}
          >
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl border border-honey bg-butter text-accent transition-transform duration-300 group-hover:-translate-y-1">
              <ImagePlus className="size-6" />
            </div>
            <p className="mt-5 text-lg font-semibold tracking-tight text-fg">
              {over ? "Drop it — we'll find every letter" : "Drop your handwriting sheet here"}
            </p>
            <p className="mt-1 text-sm text-muted">PNG, JPG or WebP · a phone photo works fine</p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Button variant="primary" size="lg" icon={<ImagePlus className="size-4" />} loading={busy} className="group/btn h-11 px-5" onClick={(e) => { e.stopPropagation(); onUpload(); }}>
                Choose a photo
                <ArrowRight className="size-4 transition-transform group-hover/btn:translate-x-0.5" />
              </Button>
              {onSample && (
                <Button variant="secondary" size="lg" icon={<Sparkles className="size-4" />} className="h-11 px-5" onClick={(e) => { e.stopPropagation(); onSample(); }}>
                  Try a sample sheet
                </Button>
              )}
            </div>
            <ul className="mx-auto mt-6 grid max-w-lg gap-2 text-left text-xs text-subtle sm:grid-cols-3">
              <li className="flex items-start gap-1.5"><Check className="mt-0.5 size-3.5 shrink-0 text-success" /> White paper, dark pen</li>
              <li className="flex items-start gap-1.5"><Check className="mt-0.5 size-3.5 shrink-0 text-success" /> Letters spaced apart</li>
              <li className="flex items-start gap-1.5"><Check className="mt-0.5 size-3.5 shrink-0 text-success" /> Even light, no shadows</li>
            </ul>
          </div>

          <p className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[13px] text-subtle">
            <span>Or:</span>
            <button type="button" onClick={onStudio} className="inline-flex items-center gap-1.5 font-medium text-muted underline-offset-4 hover:text-fg hover:underline">
              <Signature className="size-3.5" /> Open handwriting studio
            </button>
            <button type="button" onClick={onNew} className="inline-flex items-center gap-1.5 font-medium text-muted underline-offset-4 hover:text-fg hover:underline">
              <PenTool className="size-3.5" /> Draw from scratch
            </button>
            <button type="button" onClick={downloadTemplate} className="inline-flex items-center gap-1.5 font-medium text-muted underline-offset-4 hover:text-fg hover:underline">
              <FileDown className="size-3.5" /> Printable template
            </button>
          </p>
        </div>

        <ul className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-2 text-[13px] text-subtle">
          <li className="flex items-center gap-1.5"><UserX className="size-3.5" /> No account needed</li>
          <li className="flex items-center gap-1.5"><ShieldCheck className="size-3.5" /> Files never leave your device</li>
          <li className="flex items-center gap-1.5"><Zap className="size-3.5" /> Installable fonts in minutes</li>
        </ul>

        {/* product window */}
        <p className="mt-16 text-2xs font-semibold uppercase tracking-[0.14em] text-subtle">A real font made with Font Studio — try typing</p>
        <div className="relative mx-auto mt-4 max-w-4xl animate-pop-in text-left" style={{ animationDelay: "260ms", animationFillMode: "both" }}>
          <div className="rounded-[20px] border border-line bg-raised p-2 shadow-float">
            <div className="flex items-center gap-1.5 px-3 pb-2 pt-1">
              <span className="size-2.5 rounded-full bg-line-strong" />
              <span className="size-2.5 rounded-full bg-line-strong" />
              <span className="size-2.5 rounded-full bg-line-strong" />
              <span className="ml-3 font-mono text-[11px] text-subtle">font-studio / editor / a</span>
            </div>
            <div className="grid gap-2 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
              <HandwritingTester />
              <div className="aspect-square overflow-hidden rounded-xl border border-line md:aspect-auto">
                <GlyphShowcase />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* format marquee */}
      <div className="marquee-mask relative border-y border-line bg-panel py-3.5">
        <div className="marquee flex w-max gap-10 whitespace-nowrap text-[13px] font-medium text-subtle">
          {[0, 1].map((k) => (
            <div key={k} className="flex gap-10" aria-hidden={k === 1}>
              {["TrueType .ttf", "OpenType .otf", "WOFF", "WOFF2", "Kerning (GPOS)", "Bézier editing", "Handwriting tracing", "SVG import", "Live specimen", "MIT licensed"].map((t) => (
                <span key={t} className="flex items-center gap-10">
                  {t}
                  <span className="text-honey">✦</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
