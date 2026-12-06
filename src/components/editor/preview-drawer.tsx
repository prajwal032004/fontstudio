"use client";

import { AlignCenter, AlignLeft, AlignRight, ChevronDown, ChevronUp } from "lucide-react";
import { useEditor } from "@/stores/editor-store";
import { usePreviewFont } from "@/stores/preview-font-store";
import { ColorField, Segmented, Slider } from "@/components/ui/fields";
import { IconButton } from "@/components/ui/button";

const PRESETS = [
  { label: "Hamburgefonstiv", text: "Hamburgefonstiv 0123456789" },
  { label: "Pangram", text: "The quick brown fox jumps over the lazy dog" },
  { label: "Alphabet", text: "ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz" },
  { label: "Kerning", text: "AVATAR WAVE Yo To LT VA" },
];

export function PreviewDrawer() {
  const previewOpen = useEditor((s) => s.previewOpen);
  const preview = useEditor((s) => s.preview);
  const setEditor = useEditor((s) => s.set);
  const setPreview = useEditor((s) => s.setPreview);
  const advanced = useEditor((s) => s.advanced);

  const family = usePreviewFont((s) => s.family);
  const building = usePreviewFont((s) => s.building);
  const error = usePreviewFont((s) => s.error);

  return (
    <section className="shrink-0 border-t border-line bg-panel">
      <div className="flex h-8 items-center justify-between gap-2 px-3">
        <button
          type="button"
          onClick={() => setEditor({ previewOpen: !previewOpen })}
          className="flex items-center gap-2 text-2xs font-semibold uppercase tracking-[0.08em] text-subtle hover:text-fg"
        >
          {previewOpen ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />}
          Live Font Preview
          {building && <span className="font-normal normal-case text-accent">compiling…</span>}
          {error && <span className="font-normal normal-case text-danger">{error}</span>}
        </button>

        {previewOpen && (
          <div className="hidden items-center gap-2 sm:flex">
            {PRESETS.map((pr) => (
              <button
                key={pr.label}
                type="button"
                onClick={() => setPreview({ text: pr.text })}
                className="rounded-xs px-1.5 py-0.5 text-2xs text-subtle hover:bg-hover hover:text-fg"
              >
                {pr.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {previewOpen && (
        <div className="flex flex-col gap-2 border-t border-line p-2.5">
          <div className={advanced ? "flex flex-wrap items-center gap-3" : "flex flex-wrap items-center gap-3 [&>*:not(:first-child)]:hidden"}>
            <div className="w-32">
              <Slider
                label="Size"
                min={16}
                max={120}
                value={preview.size}
                format={(v) => `${v}px`}
                onChange={(size) => setPreview({ size })}
              />
            </div>
            <div className="w-32">
              <Slider
                label="Spacing"
                min={-0.1}
                max={0.4}
                step={0.01}
                value={preview.tracking}
                format={(v) => `${v.toFixed(2)}em`}
                onChange={(tracking) => setPreview({ tracking })}
              />
            </div>
            <div className="w-28">
              <Slider
                label="Line"
                min={0.9}
                max={2.0}
                step={0.05}
                value={preview.lineHeight}
                format={(v) => v.toFixed(2)}
                onChange={(lineHeight) => setPreview({ lineHeight })}
              />
            </div>
            <Segmented
              size="sm"
              value={preview.align}
              onChange={(align) => setPreview({ align })}
              options={[
                { value: "left", label: <AlignLeft />, title: "Align left" },
                { value: "center", label: <AlignCenter />, title: "Align center" },
                { value: "right", label: <AlignRight />, title: "Align right" },
              ]}
            />
            <ColorField label="Background" value={preview.background} onChange={(background) => setPreview({ background })} />
            <ColorField label="Text" value={preview.color} onChange={(color) => setPreview({ color })} />
            <IconButton
              label="Swap light/dark preview"
              size="sm"
              onClick={() => setPreview({ background: preview.color, color: preview.background })}
            >
              ⇄
            </IconButton>
          </div>

          <textarea
            value={preview.text}
            onChange={(e) => setPreview({ text: e.target.value })}
            rows={2}
            aria-label="Live font preview text"
            className="w-full resize-none rounded-sm border border-line px-3 py-2 outline-none transition-colors focus:border-accent-line"
            style={{
              backgroundColor: preview.background,
              color: preview.color,
              fontFamily: family ? `"${family}", sans-serif` : "inherit",
              fontSize: `${preview.size}px`,
              letterSpacing: `${preview.tracking}em`,
              lineHeight: preview.lineHeight,
              textAlign: preview.align,
            }}
          />
        </div>
      )}
    </section>
  );
}
