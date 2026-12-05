"use client";

import { useMemo, useState } from "react";
import type { FontCategory, FontStyleKind } from "@/types/font";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, NumberField, Select, Textarea } from "@/components/ui/fields";
import { CHARSET_PRESETS, charsetCodePoints, type CharsetPreset } from "@/lib/font-engine/charsets";
import { createProject, FONT_CATEGORIES, STYLE_WEIGHTS, type NewProjectOptions } from "@/lib/font-engine/project";
import { saveProject } from "@/lib/storage/db";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/toast";

const STYLES: FontStyleKind[] = ["Regular", "Italic", "Bold", "Bold Italic", "Light", "Medium", "Custom"];
const UPMS = [1000, 1024, 2048];

export function NewProjectDialog({
  open,
  onClose,
  onCreated,
  presetFamily,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
  presetFamily?: string;
}) {
  const [family, setFamily] = useState(presetFamily ?? "");
  const [style, setStyle] = useState<FontStyleKind>("Regular");
  const [customStyle, setCustomStyle] = useState("");
  const [weight, setWeight] = useState(400);
  const [category, setCategory] = useState<FontCategory>("Sans Serif");
  const [upm, setUpm] = useState(1000);
  const [charset, setCharset] = useState<CharsetPreset>("basic");
  const [custom, setCustom] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  const glyphCount = useMemo(() => charsetCodePoints(charset, custom).length + 1, [charset, custom]);
  const valid = family.trim().length > 0 && upm >= 16 && upm <= 16384 && (charset !== "custom" || custom.trim().length > 0);

  const submit = async () => {
    if (!valid) return;
    setBusy(true);
    try {
      const opts: NewProjectOptions = {
        familyName: family,
        style,
        styleName: style === "Custom" ? customStyle : undefined,
        weight,
        category,
        unitsPerEm: upm,
        charset,
        customChars: custom,
        description,
      };
      const p = createProject(opts);
      await saveProject(p);
      onCreated(p.id);
    } catch (e) {
      toast.error("Could not create project", (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New font project"
      description="Everything stays on this device. You can change all of these later."
      size="lg"
      footer={
        <>
          <span className="mr-auto text-2xs text-subtle">{glyphCount} glyphs will be created</span>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!valid} loading={busy} onClick={submit}>Create project</Button>
        </>
      }
    >
      <form
        className="grid gap-5 px-5 py-5 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Field label="Font family name" className="sm:col-span-2" htmlFor="np-family">
          <Input id="np-family" data-autofocus value={family} onChange={(e) => setFamily(e.target.value)} placeholder="e.g. Harbor Sans" maxLength={63} required />
        </Field>
        <Field label="Style" htmlFor="np-style">
          <Select
            id="np-style"
            value={style}
            onChange={(e) => {
              const s = e.target.value as FontStyleKind;
              setStyle(s);
              setWeight(STYLE_WEIGHTS[s].weight);
            }}
          >
            {STYLES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </Field>
        {style === "Custom" ? (
          <Field label="Custom style name" htmlFor="np-cstyle">
            <Input id="np-cstyle" value={customStyle} onChange={(e) => setCustomStyle(e.target.value)} placeholder="e.g. Condensed Semibold" />
          </Field>
        ) : (
          <Field label="Weight class" hint="100 Thin · 400 Regular · 700 Bold · 900 Black">
            <NumberField value={weight} onChange={setWeight} min={1} max={1000} step={10} />
          </Field>
        )}
        {style === "Custom" && (
          <Field label="Weight class">
            <NumberField value={weight} onChange={setWeight} min={1} max={1000} step={10} />
          </Field>
        )}
        <Field label="Category" htmlFor="np-cat">
          <Select id="np-cat" value={category} onChange={(e) => setCategory(e.target.value as FontCategory)}>
            {FONT_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
        <Field label="Units per em" hint="1000 is standard for PostScript/OTF, 2048 for TrueType.">
          <div className="flex gap-2">
            {UPMS.map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setUpm(u)}
                className={cn("h-8 flex-1 rounded-sm border text-xs font-mono", upm === u ? "border-accent-line bg-accent-soft text-accent-strong" : "border-line bg-field text-muted hover:border-line-strong")}
              >
                {u}
              </button>
            ))}
            <NumberField value={upm} onChange={setUpm} min={16} max={16384} className="w-24" />
          </div>
        </Field>
        <div className="sm:col-span-2">
          <p className="mb-2 text-2xs font-medium uppercase tracking-[0.06em] text-subtle">Initial character set</p>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup">
            {CHARSET_PRESETS.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={charset === c.id}
                onClick={() => setCharset(c.id)}
                className={cn(
                  "rounded-md border px-3 py-2.5 text-left transition-colors",
                  charset === c.id ? "border-accent-line bg-accent-soft" : "border-line bg-raised hover:border-line-strong",
                )}
              >
                <span className={cn("block text-[13px] font-medium", charset === c.id ? "text-accent-strong" : "text-fg")}>{c.label}</span>
                <span className="mt-0.5 block text-2xs leading-snug text-subtle">{c.hint}</span>
              </button>
            ))}
          </div>
          {charset === "custom" && (
            <Textarea className="mt-2 font-mono" rows={2} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Type or paste the characters to include, e.g. ABCabc123€" />
          )}
        </div>
        <Field label="Description (optional)" className="sm:col-span-2" htmlFor="np-desc">
          <Textarea id="np-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Purpose, inspiration, notes…" />
        </Field>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
