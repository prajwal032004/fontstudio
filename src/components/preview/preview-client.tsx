"use client";

import { useState } from "react";
import { AlignCenter, AlignLeft, AlignRight, Moon, Sun } from "lucide-react";
import { usePreviewFont } from "@/stores/preview-font-store";
import { useProject } from "@/stores/project-store";
import { formatBytes } from "@/lib/utils";
import { ProjectRoute } from "@/components/layout/project-shell";
import { Button } from "@/components/ui/button";
import { Badge, Segmented, Slider, Textarea } from "@/components/ui/fields";
import { BrowserOnly, Panel, SectionTitle } from "@/components/ui/misc";

const WATERFALL_SIZES = [14, 18, 24, 32, 48, 64, 84];

function PreviewInner() {
  const project = useProject((s) => s.project)!;
  const family = usePreviewFont((s) => s.family);
  const building = usePreviewFont((s) => s.building);
  const bytes = usePreviewFont((s) => s.bytes);
  const error = usePreviewFont((s) => s.error);

  const [text, setText] = useState("Hamburgefonstiv — The quick brown fox jumps over the lazy dog 0123456789");
  const [fontSize, setFontSize] = useState(44);
  const [tracking, setTracking] = useState(0);
  const [lineHeight, setLineHeight] = useState(1.25);
  const [align, setAlign] = useState<"left" | "center" | "right">("left");
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  const fontCss = family ? `"${family}", sans-serif` : "inherit";
  const surfaceCls = theme === "dark" ? "bg-[#141416] text-[#f2f1ef] border-line" : "bg-white text-[#1a1a1d] border-line";

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto flex max-w-5xl flex-col gap-5">
        {/* Controls */}
        <Panel className="flex flex-col gap-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-fg">
                {project.info.familyName} {project.info.styleName}
              </span>
              <Badge>{project.info.weight}</Badge>
              {project.info.italic && <Badge tone="accent">Italic</Badge>}
              <Badge tone={building ? "warning" : error ? "danger" : "success"}>
                {building ? "Compiling TTF…" : error ? "Compile error" : `Live TTF · ${formatBytes(bytes)}`}
              </Badge>
            </div>

            <div className="flex items-center gap-2">
              <Segmented
                size="sm"
                value={align}
                onChange={setAlign}
                options={[
                  { value: "left", label: <AlignLeft /> },
                  { value: "center", label: <AlignCenter /> },
                  { value: "right", label: <AlignRight /> },
                ]}
              />
              <Button
                size="xs"
                variant="secondary"
                icon={theme === "dark" ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
                onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              >
                {theme === "dark" ? "Light paper" : "Dark studio"}
              </Button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Slider label="Font size" min={12} max={120} value={fontSize} format={(v) => `${v}px`} onChange={setFontSize} />
            <Slider
              label="Letter spacing"
              min={-0.1}
              max={0.4}
              step={0.01}
              value={tracking}
              format={(v) => `${v.toFixed(2)}em`}
              onChange={setTracking}
            />
            <Slider
              label="Line height"
              min={0.9}
              max={2.2}
              step={0.05}
              value={lineHeight}
              format={(v) => v.toFixed(2)}
              onChange={setLineHeight}
            />
          </div>

          <Textarea
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type specimen text…"
          />
        </Panel>

        {/* Main Editable Specimen */}
        <section className={`overflow-hidden rounded-md border p-4 transition-colors [overflow-wrap:anywhere] sm:p-6 ${surfaceCls}`}>
          <p
            style={{
              fontFamily: fontCss,
              fontSize: `${fontSize}px`,
              letterSpacing: `${tracking}em`,
              lineHeight,
              textAlign: align,
              fontKerning: "normal",
            }}
          >
            {text || "Type anything to preview"}
          </p>
        </section>

        {/* Size Waterfall */}
        <section className={`flex flex-col gap-3 rounded-md border p-6 transition-colors ${surfaceCls}`}>
          <SectionTitle>Size Waterfall</SectionTitle>
          {WATERFALL_SIZES.map((sz) => (
            <div key={sz} className="flex items-baseline gap-4 border-b border-current/10 pb-2 last:border-0">
              <span className="w-10 shrink-0 font-mono text-2xs opacity-50">{sz}px</span>
              <p
                className="min-w-0 flex-1 truncate"
                style={{ fontFamily: fontCss, fontSize: `${sz}px`, letterSpacing: `${tracking}em`, fontKerning: "normal" }}
              >
                {text || "Hamburgefonstiv 0123456789"}
              </p>
            </div>
          ))}
        </section>

        {/* Paragraph & Case Comparison */}
        <div className="grid gap-4 md:grid-cols-2">
          <section className={`rounded-md border p-5 ${surfaceCls}`}>
            <SectionTitle>Uppercase vs Lowercase</SectionTitle>
            <div className="mt-3 flex flex-col gap-3" style={{ fontFamily: fontCss, fontKerning: "normal" }}>
              <p className="text-2xl tracking-wide">ABCDEFGHIJKLMNOPQRSTUVWXYZ</p>
              <p className="text-2xl tracking-wide">abcdefghijklmnopqrstuvwxyz</p>
              <p className="text-xl opacity-80">Aa Bb Cc Dd Ee Ff Gg Hh Ii Jj Kk Ll Mm Nn Oo Pp Qq Rr Ss Tt Uu Vv Ww Xx Yy Zz</p>
            </div>
          </section>

          <section className={`rounded-md border p-5 ${surfaceCls}`}>
            <SectionTitle>Figures &amp; Punctuation</SectionTitle>
            <div className="mt-3 flex flex-col gap-3" style={{ fontFamily: fontCss, fontKerning: "normal" }}>
              <p className="text-2xl">0 1 2 3 4 5 6 7 8 9</p>
              <p className="text-xl">! ? @ # $ % &amp; * ( ) [ ] {"{"} {"}"} + − × ÷ = / \ | : ; , . &apos; &quot;</p>
            </div>
          </section>
        </div>

        {/* Paragraph Specimen */}
        <section className={`rounded-md border p-6 ${surfaceCls}`}>
          <SectionTitle>Paragraph Composition</SectionTitle>
          <p
            className="mt-3 max-w-3xl"
            style={{
              fontFamily: fontCss,
              fontSize: "19px",
              lineHeight: 1.55,
              letterSpacing: `${tracking}em`,
              textAlign: align,
              fontKerning: "normal",
            }}
          >
            Typography is the craft of endowing human language with a durable visual form. Every glyph in this preview is compiled in real time from your vector Bézier outlines, metrics, and kerning pairs into a genuine TrueType binary loaded via the CSS Font Loading API.
          </p>
        </section>
      </div>
    </div>
  );
}

export default function PreviewPage() {
  return (
    <BrowserOnly reason="Font preview compiles a live TrueType binary in the browser.">
      <ProjectRoute section="preview">
        <PreviewInner />
      </ProjectRoute>
    </BrowserOnly>
  );
}
