"use client";

import { useState } from "react";
import { downloadTemplate, useFilledExample } from "@/components/import-tools/template-guide";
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

/** Taped-down sheet of handwriting plus the font file it becomes. */
function DeskComposition() {
  const example = useFilledExample();
  return (
    <div aria-hidden className="relative mx-auto aspect-[4/4.4] w-full max-w-[480px] select-none">
      {/* the sheet */}
      <div className="paper-sheet absolute left-[17%] top-[2%] w-[70%] rotate-[3.5deg] rounded-[3px] p-2 transition-transform duration-700 hover:rotate-[1.5deg]">
        <span className="tape -left-8 top-5 -rotate-[38deg]" />
        <span className="tape -right-9 bottom-10 -rotate-[32deg]" />
        {example ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={example} alt="" className="block w-full" />
        ) : (
          <div className="aspect-[210/297] w-full animate-pulse bg-[#f6f1e6]" />
        )}
      </div>

      {/* annotation */}
      <div className="absolute -left-8 top-[12%] hidden -rotate-6 sm:block">
        <p className="display-hand text-[22px] text-accent">your sheet</p>
        <svg viewBox="0 0 90 50" className="ml-8 mt-1 h-10 w-20 text-accent" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 6c18 2 40 10 58 30" />
          <path d="M50 34l13 3-2-13" />
        </svg>
      </div>

      {/* the font file */}
      <div className="absolute bottom-[2%] right-0 w-[58%] -rotate-[4deg] rounded-xl border border-line bg-panel p-4 shadow-float transition-transform duration-500 hover:-rotate-[2deg] sm:p-5">
        <span className="tape -top-3 left-1/2 h-6 w-20 -translate-x-1/2 rotate-[3deg]" />
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-subtle">specimen</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-medium text-success">
            <Check className="size-3" /> validated
          </span>
        </div>
        <p className="display-hand mt-2 text-[64px] leading-none text-fg sm:text-[76px]">aa</p>
        <p className="display-hand mt-1 text-xl text-muted">the quick brown fox</p>
        <div className="rule-x-soft mt-3" />
        <p className="mt-2 flex items-center justify-between font-mono text-[11px] text-muted">
          <span>MyHand-Regular.ttf</span>
          <span className="text-subtle">68 glyphs</span>
        </p>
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
    <section className="relative overflow-hidden">
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        {/* masthead */}
        <div className="flex items-center justify-between gap-4 pt-8 text-[11px] font-medium uppercase tracking-[0.22em] text-subtle">
          <span>№ 01 — The handwriting issue</span>
          <span className="hidden md:inline">Free · Open source · No login</span>
          <span className="hidden sm:inline">Made in your browser</span>
        </div>
        <div className="rule-x mt-3" />
        <div className="rule-x-soft mt-[3px]" />

        <div className="grid items-center gap-12 pb-16 pt-12 lg:grid-cols-[1.08fr_0.92fr] lg:gap-10 lg:pt-16">
          {/* copy */}
          <div className="animate-pop-in text-center lg:text-left">
            <p className="font-editorial text-xl italic text-accent sm:text-2xl">A tiny type foundry, for your own hand.</p>
            <h1 className="font-editorial mt-4 text-[56px] text-fg sm:text-[80px] lg:text-[92px]">
              Turn your{" "}
              <span className="relative inline-block whitespace-nowrap">
                <span className="display-hand relative z-10 text-[0.8em] text-accent">handwriting</span>
                <svg aria-hidden viewBox="0 0 300 24" preserveAspectRatio="none" className="scribble absolute -bottom-[0.06em] left-0 h-[0.22em] w-full text-honey">
                  <path d="M4 16C60 6 130 4 200 9s80 6 92 2" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" />
                </svg>
              </span>{" "}
              into a <em>real font.</em>
            </h1>
            <p className="drop-cap mx-auto mt-7 max-w-xl text-left text-[17px] leading-relaxed text-muted lg:mx-0">
              Photograph a sheet of letters and the studio finds every character, traces smooth curves and hands you an installable TTF,
              OTF, WOFF or WOFF2. No account, no uploads — it all happens on your device.
            </p>

            {/* upload */}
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
                "mt-9 rounded-2xl border-[1.5px] border-dashed p-5 text-left transition-all duration-200 sm:p-6",
                over ? "scale-[1.01] border-accent bg-butter" : "border-line-strong bg-panel/70 hover:border-accent-line",
              )}
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center lg:flex-col lg:items-stretch">
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-honey bg-butter text-accent">
                    <ImagePlus className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold tracking-tight text-fg">{over ? "Drop it — we'll find every letter" : "Drop your handwriting sheet"}</p>
                    <p className="text-[13px] text-subtle">PNG, JPG or WebP · a phone photo works fine</p>
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button variant="primary" size="lg" icon={<ImagePlus className="size-4" />} loading={busy} className="group/btn h-11 rounded-full px-5" onClick={onUpload}>
                    Choose a photo
                    <ArrowRight className="size-4 transition-transform group-hover/btn:translate-x-0.5" />
                  </Button>
                  {onSample && (
                    <Button variant="secondary" size="lg" icon={<Sparkles className="size-4" />} className="h-11 rounded-full px-4" onClick={onSample}>
                      Sample
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <p className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[13px] text-subtle lg:justify-start">
              <button type="button" onClick={downloadTemplate} className="inline-flex items-center gap-1.5 font-medium text-fg underline decoration-honey decoration-2 underline-offset-4 hover:decoration-accent">
                <FileDown className="size-3.5" /> Printable template
              </button>
              <button type="button" onClick={onStudio} className="inline-flex items-center gap-1.5 font-medium text-muted underline-offset-4 hover:text-fg hover:underline">
                <Signature className="size-3.5" /> Handwriting studio
              </button>
              <button type="button" onClick={onNew} className="inline-flex items-center gap-1.5 font-medium text-muted underline-offset-4 hover:text-fg hover:underline">
                <PenTool className="size-3.5" /> Start blank
              </button>
            </p>

            <ul className="mt-7 flex flex-wrap justify-center gap-x-6 gap-y-2 text-[13px] text-subtle lg:justify-start">
              <li className="flex items-center gap-1.5"><UserX className="size-3.5" /> No account</li>
              <li className="flex items-center gap-1.5"><ShieldCheck className="size-3.5" /> Never uploaded</li>
              <li className="flex items-center gap-1.5"><Zap className="size-3.5" /> Fonts in minutes</li>
            </ul>
          </div>

          {/* desk */}
          <div className="animate-pop-in" style={{ animationDelay: "140ms", animationFillMode: "both" }}>
            <DeskComposition />
          </div>
        </div>

        {/* Fig. 1 — live specimen */}
        <figure className="pb-20">
          <figcaption className="mb-4 flex items-baseline justify-between gap-4">
            <span className="font-editorial text-2xl text-fg sm:text-3xl">
              <em>Fig. 1</em> — a real font, made here.
            </span>
            <span className="hidden text-[11px] font-medium uppercase tracking-[0.22em] text-subtle sm:inline">Try typing</span>
          </figcaption>
          <div className="rounded-[22px] border border-line bg-raised p-2 shadow-float">
            <div className="flex items-center gap-1.5 px-3 pb-2 pt-1">
              <span className="size-2.5 rounded-full bg-line-strong" />
              <span className="size-2.5 rounded-full bg-line-strong" />
              <span className="size-2.5 rounded-full bg-line-strong" />
              <span className="ml-3 font-mono text-[11px] text-subtle">font-studio / specimen / a</span>
            </div>
            <div className="grid gap-2 text-left md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
              <HandwritingTester />
              <div className="aspect-square overflow-hidden rounded-xl border border-line md:aspect-auto">
                <GlyphShowcase />
              </div>
            </div>
          </div>
        </figure>
      </div>

      {/* ticker */}
      <div className="marquee-mask relative border-y border-line-strong py-4">
        <div className="marquee flex w-max gap-10 whitespace-nowrap">
          {[0, 1].map((k) => (
            <div key={k} className="flex gap-10" aria-hidden={k === 1}>
              {["TrueType", "OpenType", "WOFF & WOFF2", "Kerning", "Bézier curves", "Handwriting tracing", "SVG editor", "Live specimen", "MIT licensed"].map((t) => (
                <span key={t} className="font-editorial flex items-center gap-10 text-2xl italic text-muted">
                  {t}
                  <span className="not-italic text-accent">❦</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
