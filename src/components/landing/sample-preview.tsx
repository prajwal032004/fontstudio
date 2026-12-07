"use client";

import { useState } from "react";
import { ArrowRight, FileDown, Minus, Plus } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { downloadTemplate } from "@/components/import-tools/template-guide";

/** Characters drawn in Studio Geometric. */
const SETS = [
  { label: "A–Z", chars: "ABCDEFGHIJKLMNOPQRSTUVWXYZ" },
  { label: "a–z", chars: "abcdefghijklmnopqrstuvwxyz" },
  { label: "0–9 & more", chars: "0123456789!?&@#$%()+-=:;,.'\"/" },
];

const SAMPLES = [
  "The quick brown fox jumps over the lazy dog.",
  "Handwritten notes, birthday cards & little letters.",
  "ABCDEFGHIJKLM nopqrstuvwxyz 0123456789",
  "Thank you so much! See you soon :)",
];

/** Click any character to see it large, with its writing guides. Preview only. */
export function CharacterPanel({ className }: { className?: string }) {
  const [set, setSet] = useState(0);
  const [ch, setCh] = useState("A");
  return (
    <div className={cn("flex h-full min-h-[340px] flex-col rounded-xl border border-line bg-panel", className)}>
      <div className="relative flex flex-1 items-center justify-center overflow-hidden border-b border-line bg-canvas">
        {/* writing guides */}
        <div aria-hidden className="pointer-events-none absolute inset-x-4 top-[22%] border-t border-dashed border-[var(--guide-metric)]" />
        <div aria-hidden className="pointer-events-none absolute inset-x-4 top-[44%] border-t border-dashed border-[var(--guide-xheight)]" />
        <div aria-hidden className="pointer-events-none absolute inset-x-4 top-[72%] border-t border-[var(--guide-baseline)]" />
        <span aria-hidden className="absolute right-5 top-[72%] -translate-y-full pb-0.5 font-mono text-[9px] text-[var(--guide-baseline)]">baseline</span>
        <span key={ch} className="display-hand animate-pop-in relative text-[150px] leading-none text-fg" style={{ transform: "translateY(4%)" }}>
          {ch}
        </span>
        <span className="absolute left-3 top-3 rounded-sm border border-line bg-panel px-2 py-1 font-mono text-[10px] text-muted shadow-card">
          U+{ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}
        </span>
        <span className="absolute bottom-3 right-3 rounded-full border border-line bg-panel px-2 py-0.5 text-[10px] text-muted shadow-card">
          Click a letter below
        </span>
      </div>
      <div className="p-3">
        <div className="mb-2 flex gap-1">
          {SETS.map((s, i) => (
            <button
              key={s.label}
              type="button"
              onClick={() => {
                setSet(i);
                setCh(s.chars[0]);
              }}
              className={cn(
                "rounded-full px-3 py-2 text-xs font-medium transition-colors lg:py-1",
                set === i ? "bg-primary text-on-primary" : "text-muted hover:bg-hover hover:text-fg",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-9 lg:grid-cols-13 lg:gap-1">
          {Array.from(SETS[set].chars).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCh(c)}
              aria-label={`Show ${c}`}
              aria-pressed={c === ch}
              className={cn(
                "display-hand flex aspect-square items-center justify-center rounded-md border text-lg leading-none transition-all",
                c === ch ? "border-accent bg-butter text-fg shadow-card" : "border-line bg-raised text-fg hover:-translate-y-0.5 hover:border-line-strong",
              )}
            >
              {c}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** "Sample" popup: test the Studio Geometric font. Nothing to edit, it's a preview. */
export function SamplePreviewDialog({ open, onClose, onMakeOwn }: { open: boolean; onClose: () => void; onMakeOwn: () => void }) {
  const [text, setText] = useState(SAMPLES[0]);
  const [size, setSize] = useState(56);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title={
        <span className="flex items-center gap-2">
          Studio Geometric
          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent-strong">Preview</span>
        </span>
      }
      description="A real handwriting font made with Font Studio. Type below to see how it reads. This sample is for previewing only."
      footer={
        <>
          <Button variant="ghost" icon={<FileDown className="size-4" />} onClick={downloadTemplate}>
            Get the template
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              onClose();
              onMakeOwn();
            }}
          >
            Make my own font <ArrowRight className="size-4" />
          </Button>
        </>
      }
    >
      <div className="grid gap-4 p-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap gap-1.5">
            {SAMPLES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setText(s)}
                className={cn(
                  "max-w-[220px] truncate rounded-full border px-2.5 py-1 text-[11px] transition-colors",
                  text === s ? "border-accent bg-butter text-fg" : "border-line text-muted hover:text-fg",
                )}
              >
                {s}
              </button>
            ))}
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            aria-label="Type to preview Studio Geometric"
            spellCheck={false}
            className="display-hand min-h-[220px] w-full flex-1 resize-none rounded-xl border border-line bg-canvas p-4 leading-snug text-fg outline-none transition-colors focus:border-accent-line"
            style={{ fontSize: size }}
          />
          <div className="flex items-center gap-2 text-xs text-muted">
            <span>Size</span>
            <button type="button" aria-label="Smaller" onClick={() => setSize((v) => Math.max(20, v - 8))} className="flex size-7 items-center justify-center rounded-full border border-line hover:bg-hover">
              <Minus className="size-3.5" />
            </button>
            <span className="w-10 text-center font-mono">{size}px</span>
            <button type="button" aria-label="Bigger" onClick={() => setSize((v) => Math.min(120, v + 8))} className="flex size-7 items-center justify-center rounded-full border border-line hover:bg-hover">
              <Plus className="size-3.5" />
            </button>
          </div>
        </div>
        <CharacterPanel />
      </div>
    </Dialog>
  );
}
