"use client";

import { ArrowUpRight, Download, FileUp, GitFork, Grid3x3, Lock, PenTool, ScanLine, Signature, SpellCheck2, Star, Type } from "lucide-react";
import type { ReactNode } from "react";
import { SITE } from "@/lib/site";
import { cn } from "@/lib/utils";
import { Eyebrow, GithubIcon, Reveal, trackPointer } from "./primitives";

function SectionHeading({ eyebrow, title, accent, children }: { eyebrow: string; title: string; accent?: string; children?: ReactNode }) {
  return (
    <Reveal className="mx-auto mb-9 max-w-3xl text-center lg:mb-14">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="font-editorial mt-3 text-balance text-[38px] text-fg sm:text-[52px] lg:text-[60px]">
        {title}{" "}
        {accent && <span className="display-hand hand-accent">{accent}</span>}
      </h2>
      {children && <p className="mt-4 text-base leading-relaxed text-muted">{children}</p>}
    </Reveal>
  );
}

type Tone = "butter" | "blue" | "lilac" | "mint" | "plain";
const TONE: Record<Tone, string> = {
  butter: "bg-butter text-accent border-honey",
  blue: "bg-note-blue text-[#2563eb] dark:text-[#93c5fd] border-note-blue-edge",
  lilac: "bg-note-lilac text-[#7c3aed] dark:text-[#d8b4fe] border-note-lilac-edge",
  mint: "bg-note-mint text-success border-note-mint-edge",
  plain: "bg-hover text-fg border-line",
};

function FeatureCard({
  icon,
  title,
  children,
  className,
  visual,
  delay,
  tone = "plain",
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
  className?: string;
  visual?: ReactNode;
  delay?: number;
  tone?: Tone;
}) {
  return (
    <Reveal delay={delay} className={className}>
      <article
        onPointerMove={trackPointer}
        className="glow-card group flex h-full flex-col overflow-hidden rounded-[20px] border border-line bg-panel p-5 shadow-card transition-shadow duration-300 hover:shadow-float sm:p-6"
      >
        <div className="flex items-center gap-3 sm:block">
          <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg border transition-transform duration-300 group-hover:-translate-y-0.5 sm:mb-5 [&_svg]:size-[18px]", TONE[tone])}>
            {icon}
          </div>
          <h3 className="text-lg font-semibold tracking-tight text-fg">{title}</h3>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-muted">{children}</p>
        {visual && <div className="mt-5 flex-1 sm:mt-6">{visual}</div>}
      </article>
    </Reveal>
  );
}

const SHEET_LETTERS = "abcdefghijklmnopqrstuvwxyz";

export function Features() {
  return (
    <section id="features" className="scroll-mt-20 px-4 py-16 sm:px-6 lg:py-24">
      <div className="mx-auto max-w-6xl">
        <SectionHeading eyebrow="Features" title="A complete type studio," accent="in a tab">
          From a phone photo to a production font file, with professional tools at every step.
        </SectionHeading>

        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-6">
          <FeatureCard
            className="sm:col-span-2 lg:col-span-4"
            tone="butter"
            icon={<Signature />}
            title="Handwriting → font"
            visual={
              <div className="relative grid grid-cols-9 gap-1.5 rounded-2xl border border-honey bg-butter p-3 sm:grid-cols-13">
                {SHEET_LETTERS.split("").map((ch, i) => (
                  <div
                    key={ch}
                    className="display-hand flex aspect-square items-center justify-center rounded-md border border-line bg-panel text-xl text-fg shadow-card transition-transform duration-300 group-hover:scale-[1.04]"
                    style={{ transitionDelay: `${i * 12}ms` }}
                  >
                    {ch}
                  </div>
                ))}
                <ScanLine className="absolute -right-2 -top-2 size-7 rounded-md border border-line bg-panel p-1.5 text-accent shadow-card" />
              </div>
            }
          >
            Upload a scanned or photographed sheet. Image cleanup, connected-component segmentation and contour tracing find every
            letter and preserve counters in letters like o, a and e. You confirm each line of characters before anything is generated.
          </FeatureCard>

          <FeatureCard
            className="lg:col-span-2"
            tone="blue"
            icon={<PenTool />}
            title="Real Bézier editing"
            delay={80}
            visual={
              <svg viewBox="0 0 200 110" className="mx-auto w-full max-w-[220px] lg:max-w-none" aria-hidden>
                <path d="M10 95 C 40 10, 90 10, 100 55 S 170 100, 190 20" fill="none" stroke="var(--fg)" strokeWidth="2.5" />
                <line x1="10" y1="95" x2="40" y2="10" stroke="var(--handle)" strokeWidth="0.8" />
                <line x1="100" y1="55" x2="90" y2="10" stroke="var(--handle)" strokeWidth="0.8" />
                <line x1="100" y1="55" x2="110" y2="100" stroke="var(--handle)" strokeWidth="0.8" />
                {[[40, 10], [90, 10], [110, 100]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="3" fill="var(--panel)" stroke="var(--handle)" />)}
                {[[10, 95], [100, 55], [190, 20]].map(([x, y]) => <rect key={`${x}${y}`} x={x - 3.5} y={y - 3.5} width="7" height="7" fill="var(--node-smooth)" />)}
              </svg>
            }
          >
            Pen, brush, shapes, node editing, smooth/corner conversion, snapping and metric guides — in font units, not pixels.
          </FeatureCard>

          <FeatureCard
            className="lg:col-span-2"
            tone="lilac"
            icon={<SpellCheck2 />}
            title="Kerning that ships"
            delay={40}
            visual={
              <div className="flex items-end justify-center text-6xl font-bold tracking-tight text-fg">
                <span>A</span>
                <span className="-ml-2 transition-all duration-500 group-hover:-ml-4">V</span>
                <span className="mb-2 ml-3 rounded-full border border-line px-1.5 font-mono text-[10px] font-normal text-accent">−70</span>
              </div>
            }
          >
            Pair-by-pair spacing with live context, exported as a real GPOS kerning feature.
          </FeatureCard>

          <FeatureCard
            className="lg:col-span-2"
            tone="mint"
            icon={<Download />}
            title="Installable exports"
            delay={80}
            visual={
              <div className="flex flex-wrap gap-2">
                {["TTF", "OTF", "WOFF", "WOFF2"].map((f) => (
                  <span key={f} className="rounded-full border border-line bg-hover px-3 py-1 font-mono text-xs text-fg">
                    .{f.toLowerCase()}
                  </span>
                ))}
              </div>
            }
          >
            Validated, installable fonts for Windows, macOS, Word, Figma, Canva and the web.
          </FeatureCard>

          <FeatureCard className="lg:col-span-2" icon={<Lock />} title="Private by design" delay={120}>
            No accounts, no servers, no tracking. Images and fonts are processed on your device and never uploaded.
          </FeatureCard>

          <FeatureCard className="lg:col-span-2" icon={<FileUp />} title="SVG & image import" delay={40}>
            Drop in SVGs or images, trace them to vectors and assign them to characters in batches.
          </FeatureCard>
          <FeatureCard className="lg:col-span-2" icon={<Grid3x3 />} title="Glyph manager" delay={80}>
            Organise the character set, edit letter offsets, scale and side bearings, and compose accented letters.
          </FeatureCard>
          <FeatureCard className="sm:col-span-2" icon={<Type />} title="Live specimen" delay={120}>
            Preview paragraphs, sizes and pairings using the actual compiled font — never a substitute.
          </FeatureCard>
        </div>
      </div>
    </section>
  );
}

const STEPS: { n: string; title: string; body: string; tone: Tone }[] = [
  { n: "I", title: "write", body: "Write your letters on white paper with a dark pen, then take a photo or scan it.", tone: "butter" },
  { n: "II", title: "detect", body: "The studio cleans the image and boxes every character. Adjust any box you like.", tone: "blue" },
  { n: "III", title: "confirm", body: "Type the characters line by line so each shape is mapped to the right letter.", tone: "lilac" },
  { n: "IV", title: "download", body: "Tweak spacing and curves, preview it, then export an installable font.", tone: "mint" },
];

export function HowItWorks() {
  return (
    <section id="how" className="ruled scroll-mt-20 border-y border-line bg-raised px-4 py-16 sm:px-6 lg:py-24">
      <div className="mx-auto max-w-6xl">
        <SectionHeading eyebrow="How it works" title="Four steps to" accent="your own font" />
        <ol className="grid gap-6 sm:grid-cols-2 sm:gap-8 lg:grid-cols-4 lg:gap-6">
          {STEPS.map((s, i) => (
            <Reveal as="li" key={s.n} delay={i * 90}>
              <div
                className={cn("relative flex h-full flex-col rounded-md border p-6 pt-8 shadow-float transition-transform duration-500 hover:rotate-0", TONE[s.tone])}
                style={{ transform: `rotate(${[-1.6, 1.2, -0.8, 1.6][i]}deg)` }}
              >
                <span className="tape -top-3 left-1/2 h-6 w-24 -translate-x-1/2" style={{ transform: `translateX(-50%) rotate(${[3, -4, 2, -3][i]}deg)` }} />
                <div className="flex items-baseline gap-3 sm:block">
                  <span className="font-editorial text-4xl italic text-fg/80 sm:text-5xl">{s.n}.</span>
                  <h3 className="display-hand text-3xl text-fg sm:mt-4">{s.title}</h3>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted">{s.body}</p>
              </div>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function OpenSourceBand() {
  return (
    <section id="open-source" className="scroll-mt-20 px-4 py-16 sm:px-6 lg:py-24">
      <Reveal className="mx-auto max-w-6xl">
        <div className="relative overflow-hidden rounded-[20px] border border-honey bg-butter bg-sunlit px-5 py-12 text-center shadow-card sm:px-12 sm:py-16">
          <div className="bg-dots pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_70%_70%_at_50%_50%,#000_10%,transparent_100%)]" />
          <div className="relative">
            <span className="inline-flex items-center gap-2 rounded-full border border-honey bg-panel px-3 py-1 text-xs font-medium text-accent shadow-card">
              <GithubIcon className="size-3.5" /> {SITE.license} licensed · free forever
            </span>
            <h2 className="font-editorial mx-auto mt-6 max-w-3xl text-balance text-[40px] text-fg sm:text-[56px] lg:text-[68px]">
              Built in the open,{" "}
              <span className="display-hand hand-accent">for everyone</span>
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-muted">
              No paywalls, no “Pro” tier, no sign-up. Read the code, report issues, suggest features or send a pull request.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <a
                href={SITE.github}
                target="_blank"
                rel="noreferrer"
                className="group inline-flex h-11 items-center gap-2 rounded-sm bg-primary px-5 text-sm font-medium text-on-primary shadow-card transition-transform hover:-translate-y-0.5"
              >
                <Star className="size-4" /> Star on GitHub
                <ArrowUpRight className="size-4 opacity-60 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </a>
              <a
                href={`${SITE.github}/fork`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-sm border border-line-strong bg-panel px-5 text-sm font-medium text-fg shadow-card hover:bg-hover"
              >
                <GitFork className="size-4" /> Fork it
              </a>
            </div>
            <p className="mt-10 text-sm text-muted">
              Designed &amp; built by <span className="display-hand text-3xl text-fg">Prajwal</span>
            </p>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

export function SectionDivider({ className }: { className?: string }) {
  return <div className={cn("mx-auto h-px max-w-6xl bg-line", className)} />;
}
