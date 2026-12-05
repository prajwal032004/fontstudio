"use client";

import { useEffect, useRef, useState } from "react";
import { FileType2, Upload, X } from "lucide-react";
import { registerFontBytes, unregisterFont } from "@/lib/font-export/font-face";
import { cn, formatBytes } from "@/lib/utils";
import { DEFAULT_TESTER, TypeTester, type TesterState } from "@/components/font/type-tester";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { Eyebrow, Reveal } from "./primitives";

interface LoadedFont {
  id: string;
  name: string;
  size: number;
  family: string;
  face: FontFace;
}

const ACCEPT = ".ttf,.otf,.woff,.woff2";

/** Try any font file (TTF/OTF/WOFF/WOFF2) right in the browser. Nothing is uploaded or stored. */
export function FontTester() {
  const [fonts, setFonts] = useState<LoadedFont[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [tester, setTester] = useState<TesterState>({ ...DEFAULT_TESTER, text: "Hello! This is my handwriting font.", size: 56 });
  const [over, setOver] = useState(false);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fontsRef = useRef<LoadedFont[]>([]);

  useEffect(() => {
    fontsRef.current = fonts;
  }, [fonts]);
  useEffect(() => () => fontsRef.current.forEach((f) => unregisterFont(f.face)), []);

  const addFiles = async (files: FileList | File[] | null) => {
    const list = Array.from(files ?? []).filter((f) => /\.(ttf|otf|woff2?)$/i.test(f.name));
    if (!list.length) {
      toast.error("Not a font file", "Choose a .ttf, .otf, .woff or .woff2 file.");
      return;
    }
    setLoading(true);
    const added: LoadedFont[] = [];
    for (const file of list.slice(0, 8)) {
      try {
        const { family, face } = await registerFontBytes(await file.arrayBuffer(), "fs-tester");
        added.push({ id: family, name: file.name, size: file.size, family, face });
      } catch {
        toast.error(`Couldn't read ${file.name}`, "The file may be damaged or not a font.");
      }
    }
    setLoading(false);
    if (added.length) {
      setFonts((prev) => [...prev, ...added]);
      setActiveId(added[added.length - 1].id);
    }
    if (inputRef.current) inputRef.current.value = "";
  };

  const remove = (id: string) => {
    setFonts((prev) => {
      const f = prev.find((x) => x.id === id);
      unregisterFont(f?.face);
      const next = prev.filter((x) => x.id !== id);
      if (activeId === id) setActiveId(next[next.length - 1]?.id ?? null);
      return next;
    });
  };

  const active = fonts.find((f) => f.id === activeId) ?? null;

  return (
    <section id="tester" className="scroll-mt-20 px-4 py-20 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <Reveal className="mx-auto mb-10 max-w-2xl text-center">
          <Eyebrow>Font tester</Eyebrow>
          <h2 className="font-display-sans mt-4 text-[32px] text-fg sm:text-[44px]">
            Try any font file{" "}
            <span className="display-hand inline-block whitespace-nowrap text-[1.15em] font-normal text-accent">before you use it</span>
          </h2>
          <p className="mt-3 text-base text-muted">
            Drop a .ttf, .otf, .woff or .woff2 — like the one you just downloaded — and type with it. It stays on your device.
          </p>
        </Reveal>

        <input ref={inputRef} type="file" accept={ACCEPT} multiple hidden onChange={(e) => void addFiles(e.target.files)} />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation(); // don't let the page-wide drop import it as a project
            setOver(false);
            void addFiles(e.dataTransfer.files);
          }}
          className={cn("rounded-[20px] border bg-panel p-4 shadow-card transition-colors sm:p-6", over ? "border-accent bg-butter" : "border-line")}
        >
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {fonts.map((f) => (
              <span
                key={f.id}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border pl-3 pr-1 text-xs transition-colors",
                  f.id === activeId ? "border-transparent bg-primary text-on-primary" : "border-line bg-raised text-muted hover:text-fg",
                )}
              >
                <button type="button" onClick={() => setActiveId(f.id)} className="inline-flex items-center gap-1.5">
                  <FileType2 className="size-3.5" />
                  <span className="max-w-40 truncate">{f.name}</span>
                  <span className="opacity-60">{formatBytes(f.size)}</span>
                </button>
                <button type="button" aria-label={`Remove ${f.name}`} onClick={() => remove(f.id)} className="flex size-6 items-center justify-center rounded-full hover:bg-black/10">
                  <X className="size-3" />
                </button>
              </span>
            ))}
            <Button variant={fonts.length ? "secondary" : "primary"} size="md" icon={<Upload className="size-3.5" />} loading={loading} onClick={() => inputRef.current?.click()}>
              {fonts.length ? "Add another font" : "Choose a font file"}
            </Button>
            {fonts.length > 1 && <span className="text-2xs text-subtle">Click a file to switch and compare</span>}
          </div>

          <TypeTester
            family={active?.family ?? null}
            value={tester}
            onChange={setTester}
            empty={
              <button type="button" onClick={() => inputRef.current?.click()} className="flex flex-col items-center gap-3 text-muted">
                <span className="flex size-14 items-center justify-center rounded-2xl border border-honey bg-butter text-accent">
                  <Upload className="size-6" />
                </span>
                <span className="text-base font-semibold text-fg">{over ? "Drop to test" : "Drop a font file here"}</span>
                <span className="text-xs">TTF · OTF · WOFF · WOFF2 — never uploaded</span>
              </button>
            }
          />
        </div>
      </div>
    </section>
  );
}
