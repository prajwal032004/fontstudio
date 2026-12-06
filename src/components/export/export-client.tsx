"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Download,
  FileArchive,
  FileCode2,
  FileJson,
  ImageIcon,
  Info,
  PartyPopper,
  Type,
  XCircle,
} from "lucide-react";
import type { FontProject } from "@/types/font";
import { useEditor } from "@/stores/editor-store";
import { useProject } from "@/stores/project-store";
import { useSettings } from "@/stores/settings-store";
import { compileFont } from "@/lib/font-export/compile";
import { sfntToWoff, sfntToWoff2 } from "@/lib/font-export/woff";
import { registerFontBytes, unregisterFont } from "@/lib/font-export/font-face";
import { deriveStyle, styleLabel, type StyleRequest } from "@/lib/font-engine/derive-style";
import { projectFileName, serializeProject } from "@/lib/project-io/project-file";
import { createZip, type ZipEntry } from "@/lib/files/zip";
import { validateProject } from "@/lib/validation/validate";
import { cn, downloadBlob, formatBytes } from "@/lib/utils";
import { letterEditorHref } from "@/components/layout/nav";
import { ProjectRoute } from "@/components/layout/project-shell";
import { DEFAULT_TESTER, renderSpecimenPng, TypeTester, type TesterState } from "@/components/font/type-tester";
import { Button } from "@/components/ui/button";
import { Slider, Switch } from "@/components/ui/fields";
import { BrowserOnly } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";

type ExportFormat = "ttf" | "otf" | "woff" | "woff2";
type StyleKey = "regular" | "bold" | "italic" | "boldItalic";

const FORMATS: { id: ExportFormat; label: string; hint: string; mime: string }[] = [
  { id: "ttf", label: "TTF", hint: "Install on Windows, Mac, Word, Canva, Figma", mime: "font/ttf" },
  { id: "otf", label: "OTF", hint: "Design & print apps (cubic outlines)", mime: "font/otf" },
  { id: "woff2", label: "WOFF2", hint: "Websites — smallest file", mime: "font/woff2" },
  { id: "woff", label: "WOFF", hint: "Websites — older browsers", mime: "font/woff" },
];

const STYLES: { id: StyleKey; label: string; req: StyleRequest; hint: string }[] = [
  { id: "regular", label: "Regular", req: { bold: false, italic: false }, hint: "Your letters as drawn" },
  { id: "bold", label: "Bold", req: { bold: true, italic: false }, hint: "Thicker strokes" },
  { id: "italic", label: "Italic", req: { bold: false, italic: true }, hint: "12° slant" },
  { id: "boldItalic", label: "Bold Italic", req: { bold: true, italic: true }, hint: "Both" },
];

const STORAGE_KEY = "font-studio:export-choices";
interface Choices {
  styles: StyleKey[];
  formats: ExportFormat[];
  backup: boolean;
  specimen: boolean;
  css: boolean;
}
const DEFAULT_CHOICES: Choices = { styles: ["regular"], formats: ["ttf"], backup: true, specimen: false, css: false };

function loadChoices(): Choices {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (v && Array.isArray(v.styles) && Array.isArray(v.formats)) return { ...DEFAULT_CHOICES, ...v };
  } catch {
    /* ignore */
  }
  return DEFAULT_CHOICES;
}

function ExportInner() {
  const router = useRouter();
  const project = useProject((s) => s.project)!;
  const setActiveGlyph = useEditor((s) => s.setActiveGlyph);
  const quadToleranceDefault = useSettings((s) => s.quadTolerance);

  const [choices, setChoices] = useState<Choices>(loadChoices);
  const [includeKerning, setIncludeKerning] = useState(true);
  const [removeOverlaps, setRemoveOverlaps] = useState(false);
  const [includeEmpty, setIncludeEmpty] = useState(false);
  const [quadTolerance, setQuadTolerance] = useState(quadToleranceDefault);

  const [tester, setTester] = useState<TesterState>(DEFAULT_TESTER);
  const [previewStyle, setPreviewStyle] = useState<StyleKey>("regular");
  const [previewFamily, setPreviewFamily] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);

  const [downloading, setDownloading] = useState<string | null>(null);
  const [done, setDone] = useState<{ files: { name: string; size: number }[]; zipName?: string } | null>(null);

  const report = useMemo(() => validateProject(project), [project]);
  const blocked = report.errors.length > 0;
  const base = `${project.info.familyName}`.replace(/[^\w.-]+/g, "_") || "MyFont";

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(choices));
    } catch {
      /* ignore */
    }
  }, [choices]);

  // derived Bold / Italic projects are cached until the font changes
  const derivedRef = useRef<{ src: FontProject | null; map: Map<StyleKey, Promise<FontProject>> }>({ src: null, map: new Map() });
  const getStyleProject = (key: StyleKey): Promise<FontProject> => {
    const cache = derivedRef.current;
    if (cache.src !== project) {
      cache.src = project;
      cache.map = new Map();
    }
    let p = cache.map.get(key);
    if (!p) {
      const req = STYLES.find((s) => s.id === key)!.req;
      p = deriveStyle(project, req);
      cache.map.set(key, p);
    }
    return p;
  };

  // live preview font for the selected style
  useEffect(() => {
    let cancelled = false;
    let face: FontFace | null = null;
    const t = setTimeout(async () => {
      setPreviewBusy(true);
      try {
        const sp = await getStyleProject(previewStyle);
        const res = await compileFont(sp, { format: "ttf", kerning: true, includeEmpty: true, missingAsNotdef: false });
        if (cancelled) return;
        const reg = await registerFontBytes(res.bytes, "fs-export");
        if (cancelled) {
          unregisterFont(reg.face);
          return;
        }
        face = reg.face;
        setPreviewFamily(reg.family);
      } catch {
        if (!cancelled) setPreviewFamily(null);
      } finally {
        if (!cancelled) setPreviewBusy(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
      unregisterFont(face);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, previewStyle]);

  const fileCount =
    (blocked ? 0 : choices.styles.length * choices.formats.length) + (choices.backup ? 1 : 0) + (choices.specimen && previewFamily ? 1 : 0) + (choices.css && choices.formats.some((f) => f.startsWith("woff")) ? 1 : 0);

  const toggle = <K extends "styles" | "formats">(key: K, v: Choices[K][number]) =>
    setChoices((c) => {
      const list = c[key] as string[];
      const next = list.includes(v as string) ? list.filter((x) => x !== v) : [...list, v as string];
      return { ...c, [key]: next };
    });

  const handleDownload = async () => {
    if (!fileCount) return;
    const entries: ZipEntry[] = [];
    try {
      if (!blocked) {
        for (const sk of choices.styles) {
          const st = STYLES.find((s) => s.id === sk)!;
          setDownloading(`Building ${st.label}…`);
          const sp = await getStyleProject(sk);
          let ttf: Uint8Array | null = null;
          for (const fmt of FORMATS.filter((f) => choices.formats.includes(f.id))) {
            setDownloading(`Building ${st.label} .${fmt.id}…`);
            let bytes: Uint8Array;
            if (fmt.id === "otf") {
              bytes = (await compileFont(sp, { format: "otf", kerning: includeKerning, removeOverlaps, includeEmpty, quadTolerance })).bytes;
            } else {
              ttf ??= (await compileFont(sp, { format: "ttf", kerning: includeKerning, removeOverlaps, includeEmpty, quadTolerance })).bytes;
              bytes = fmt.id === "ttf" ? ttf : fmt.id === "woff" ? await sfntToWoff(ttf) : await sfntToWoff2(ttf);
            }
            entries.push({ name: `${base}-${styleLabel(st.req).replace(/\s+/g, "")}.${fmt.id}`, data: bytes });
          }
        }
      }
      if (choices.backup) entries.push({ name: projectFileName(project), data: serializeProject(project) });
      if (choices.specimen && previewFamily) {
        setDownloading("Rendering specimen…");
        const png = await renderSpecimenPng(previewFamily, tester, `${project.info.familyName} ${STYLES.find((s) => s.id === previewStyle)!.label} — made with Font Studio`);
        entries.push({ name: `${base}-specimen.png`, data: new Uint8Array(await png.arrayBuffer()) });
      }
      if (choices.css) {
        const web = choices.formats.filter((f) => f === "woff2" || f === "woff");
        if (web.length && !blocked) {
          const css = choices.styles
            .map((sk) => {
              const st = STYLES.find((s) => s.id === sk)!;
              const file = `${base}-${styleLabel(st.req).replace(/\s+/g, "")}`;
              const src = web.map((f) => `url("./${file}.${f}") format("${f}")`).join(",\n       ");
              return `@font-face {\n  font-family: "${project.info.familyName}";\n  src: ${src};\n  font-weight: ${st.req.bold ? 700 : 400};\n  font-style: ${st.req.italic ? "italic" : "normal"};\n  font-display: swap;\n}`;
            })
            .join("\n\n");
          entries.push({ name: `${base}.css`, data: `${css}\n\n/* usage: font-family: "${project.info.familyName}", cursive; */\n` });
        }
      }

      if (entries.length === 1) {
        const e = entries[0];
        const ext = e.name.split(".").pop()!;
        const mime = FORMATS.find((f) => f.id === ext)?.mime ?? (ext === "png" ? "image/png" : ext === "css" ? "text/css" : "application/json");
        downloadBlob(e.data as BlobPart, e.name, mime);
        setDone({ files: [{ name: e.name, size: typeof e.data === "string" ? e.data.length : e.data.length }] });
      } else {
        entries.push({ name: "HOW-TO-INSTALL.txt", data: INSTALL_TXT(project.info.familyName) });
        const zipName = `${base}-font.zip`;
        downloadBlob(createZip(entries), zipName, "application/zip");
        setDone({ files: entries.map((e) => ({ name: e.name, size: typeof e.data === "string" ? e.data.length : e.data.length })), zipName });
      }
      toast.success("Download ready", entries.length > 1 ? `${entries.length} files in one .zip` : entries[0].name);
    } catch (e) {
      toast.error("Export failed", (e as Error).message);
    } finally {
      setDownloading(null);
    }
  };

  const openGlyph = (glyphId: string) => {
    setActiveGlyph(glyphId);
    router.push(letterEditorHref(project.id, glyphId));
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
        {/* header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display-sans text-[28px] text-fg sm:text-[34px]">
              Test it, then <span className="display-hand text-[1.15em] font-normal text-accent">download</span>
            </h1>
            <p className="mt-1 text-sm text-muted">Type anything below to see your font for real, then tick exactly what you want to take with you.</p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <Chip tone="success">{report.completed.length} letters ready</Chip>
            {report.incomplete.length > 0 && <Chip tone="warning">{report.incomplete.length} incomplete</Chip>}
            <Chip tone="neutral">{report.missing.length} not drawn</Chip>
          </div>
        </div>

        {blocked && (
          <div className="flex flex-col gap-1.5 rounded-2xl border border-danger/25 bg-danger-soft p-4">
            <span className="flex items-center gap-2 text-sm font-semibold text-danger">
              <XCircle className="size-4" /> Fix {report.errors.length} problem{report.errors.length > 1 ? "s" : ""} before downloading font files
            </span>
            {report.errors.map((issue, idx) => (
              <div key={idx} className="flex items-center justify-between gap-2 text-xs text-danger">
                <span>
                  {issue.glyphId && <strong className="mr-1 font-mono">{issue.glyphId}:</strong>}
                  {issue.message}
                </span>
                {issue.glyphId && (
                  <Button size="xs" variant="ghost" onClick={() => openGlyph(issue.glyphId!)}>
                    Fix
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1.55fr_1fr]">
          {/* ---------- tester ---------- */}
          <section className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-fg">Preview style</span>
              <div className="inline-flex flex-wrap rounded-md border border-line bg-hover p-0.5">
                {STYLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setPreviewStyle(s.id)}
                    aria-pressed={previewStyle === s.id}
                    className={cn(
                      "h-7 rounded-[5px] px-3 text-xs transition-colors",
                      previewStyle === s.id ? "bg-panel font-medium text-fg shadow-card" : "text-muted hover:text-fg",
                      s.req.bold && "font-bold",
                      s.req.italic && "italic",
                    )}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
            <TypeTester
              family={previewFamily}
              value={tester}
              onChange={setTester}
              loading={previewBusy}
              empty={previewBusy ? "Building your font…" : "Draw or import some letters to preview your font."}
            />
          </section>

          {/* ---------- checklist ---------- */}
          <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
            {done ? (
              <DoneCard done={done} onAgain={() => setDone(null)} familyName={project.info.familyName} />
            ) : (
              <div className="flex flex-col gap-5 rounded-[20px] border border-line bg-panel p-5 shadow-card">
                <div>
                  <h2 className="text-base font-semibold tracking-tight text-fg">What do you want to download?</h2>
                  <p className="mt-0.5 text-xs text-subtle">Tick everything you need. Your choices are remembered.</p>
                </div>

                <Fieldset title="Styles" note="Bold & italic are generated from your letters">
                  <div className="grid grid-cols-2 gap-2">
                    {STYLES.map((s) => (
                      <CheckCard key={s.id} checked={choices.styles.includes(s.id)} disabled={blocked} onChange={() => toggle("styles", s.id)} title={s.label} hint={s.hint} titleClass={cn(s.req.bold && "font-bold", s.req.italic && "italic")} />
                    ))}
                  </div>
                </Fieldset>

                <Fieldset title="File formats">
                  <div className="grid grid-cols-2 gap-2">
                    {FORMATS.map((f) => (
                      <CheckCard key={f.id} checked={choices.formats.includes(f.id)} disabled={blocked} onChange={() => toggle("formats", f.id)} title={`.${f.label.toLowerCase()}`} hint={f.hint} mono />
                    ))}
                  </div>
                </Fieldset>

                <Fieldset title="Extras">
                  <div className="flex flex-col gap-2">
                    <CheckRow checked={choices.backup} onChange={() => setChoices((c) => ({ ...c, backup: !c.backup }))} icon={<FileJson />} title="Project backup (.fontstudio.json)" hint="All your letters, spacing, kerning & settings — open it again later to keep editing" />
                    <CheckRow checked={choices.specimen} onChange={() => setChoices((c) => ({ ...c, specimen: !c.specimen }))} icon={<ImageIcon />} title="Specimen image (.png)" hint="Your test text in the colours you picked" />
                    <CheckRow checked={choices.css} onChange={() => setChoices((c) => ({ ...c, css: !c.css }))} icon={<FileCode2 />} title="Website CSS (@font-face)" hint="Needs WOFF or WOFF2 ticked" />
                  </div>
                </Fieldset>

                <details className="group rounded-md border border-line bg-raised">
                  <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-xs font-medium text-muted">
                    Advanced options <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="flex flex-col gap-3 border-t border-line p-3">
                    <Switch checked={includeKerning} onChange={setIncludeKerning} label="Include kerning (letter-pair spacing)" />
                    <Switch checked={removeOverlaps} onChange={setRemoveOverlaps} label="Merge overlapping strokes" />
                    <Switch checked={includeEmpty} onChange={setIncludeEmpty} label="Keep empty character slots" />
                    <Slider label="TTF curve accuracy" min={0.25} max={4} step={0.25} value={quadTolerance} format={(v) => `${v}u`} onChange={setQuadTolerance} />
                  </div>
                </details>

                {report.warnings.length > 0 && (
                  <details className="rounded-md border border-warning/25 bg-warning-soft text-xs text-warning">
                    <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 font-medium">
                      <AlertTriangle className="size-3.5" /> {report.warnings.length} suggestion{report.warnings.length > 1 ? "s" : ""} (optional)
                    </summary>
                    <div className="flex max-h-40 flex-col gap-1 overflow-y-auto border-t border-warning/20 px-3 py-2">
                      {report.warnings.map((w, i) => (
                        <button key={i} type="button" disabled={!w.glyphId} onClick={() => w.glyphId && openGlyph(w.glyphId)} className="text-left hover:underline disabled:no-underline">
                          {w.glyphId && <strong className="mr-1 font-mono">{w.glyphId}:</strong>}
                          {w.message}
                        </button>
                      ))}
                    </div>
                  </details>
                )}
                {report.errors.length === 0 && report.warnings.length === 0 && (
                  <p className="flex items-center gap-1.5 text-xs text-success">
                    <CheckCircle2 className="size-3.5" /> All font checks passed
                  </p>
                )}
                {report.infos.slice(0, 2).map((i, idx) => (
                  <p key={idx} className="flex items-start gap-1.5 text-2xs text-subtle">
                    <Info className="mt-0.5 size-3 shrink-0" /> {i.message}
                  </p>
                ))}

                <Button
                  variant="primary"
                  size="lg"
                  className="h-11"
                  disabled={!fileCount || !!downloading}
                  loading={!!downloading}
                  icon={fileCount > 1 ? <FileArchive className="size-4" /> : <Download className="size-4" />}
                  onClick={() => void handleDownload()}
                >
                  {downloading ?? (fileCount === 0 ? "Tick something to download" : fileCount === 1 ? "Download 1 file" : `Download ${fileCount} files (.zip)`)}
                </Button>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}

function DoneCard({ done, onAgain, familyName }: { done: { files: { name: string; size: number }[]; zipName?: string }; onAgain: () => void; familyName: string }) {
  return (
    <div className="flex flex-col gap-4 rounded-[20px] border border-honey bg-butter bg-sunlit p-5 shadow-card">
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-success text-white">
          <PartyPopper className="size-5" />
        </span>
        <div>
          <h2 className="text-base font-semibold text-fg">Downloaded!</h2>
          <p className="text-xs text-muted">{done.zipName ?? done.files[0]?.name}</p>
        </div>
      </div>
      <ul className="flex max-h-44 flex-col gap-1 overflow-y-auto rounded-md border border-line bg-panel p-2 font-mono text-2xs text-muted">
        {done.files.map((f) => (
          <li key={f.name} className="flex justify-between gap-3">
            <span className="truncate">{f.name}</span>
            <span className="shrink-0 text-subtle">{formatBytes(f.size)}</span>
          </li>
        ))}
      </ul>
      <div className="rounded-md border border-line bg-panel p-3 text-xs leading-relaxed text-muted">
        <p className="font-semibold text-fg">Install {familyName}</p>
        <p className="mt-1">
          <b>Windows:</b> right-click the .ttf → <i>Install</i>. <b>Mac:</b> double-click → <i>Install Font</i>. Then pick it in Word, Canva, Figma…
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <Link href="/#tester" className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-on-primary shadow-card hover:opacity-90">
          <Type className="size-4" /> Check the downloaded file in the font tester
        </Link>
        <Button variant="secondary" size="lg" onClick={onAgain}>
          Download something else
        </Button>
      </div>
    </div>
  );
}

function Chip({ tone, children }: { tone: "success" | "warning" | "neutral"; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center rounded-full border px-3 font-medium",
        tone === "success" ? "border-success/25 bg-success-soft text-success" : tone === "warning" ? "border-warning/25 bg-warning-soft text-warning" : "border-line bg-hover text-muted",
      )}
    >
      {children}
    </span>
  );
}

function Fieldset({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 flex w-full items-baseline justify-between text-2xs font-semibold uppercase tracking-wider text-subtle">
        {title}
        {note && <span className="text-[10px] font-normal normal-case tracking-normal">{note}</span>}
      </legend>
      {children}
    </fieldset>
  );
}

function Box({ checked }: { checked: boolean }) {
  return (
    <span className={cn("flex size-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors", checked ? "border-primary bg-primary text-on-primary" : "border-line-strong bg-panel")}>
      {checked && (
        <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
          <path d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  );
}

function CheckCard({ checked, onChange, title, hint, disabled, mono, titleClass }: { checked: boolean; onChange: () => void; title: string; hint: string; disabled?: boolean; mono?: boolean; titleClass?: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={onChange}
      className={cn(
        "flex flex-col gap-1 rounded-lg border p-2.5 text-left transition-colors disabled:opacity-40",
        checked ? "border-fg/50 bg-hover" : "border-line hover:bg-hover",
      )}
    >
      <span className="flex items-center gap-2">
        <Box checked={checked} />
        <span className={cn("text-[13px] text-fg", mono ? "font-mono font-semibold" : "font-medium", titleClass)}>{title}</span>
      </span>
      <span className="pl-6 text-[10px] leading-snug text-subtle">{hint}</span>
    </button>
  );
}

function CheckRow({ checked, onChange, icon, title, hint }: { checked: boolean; onChange: () => void; icon: ReactNode; title: string; hint: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={onChange}
      className={cn("flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors", checked ? "border-fg/50 bg-hover" : "border-line hover:bg-hover")}
    >
      <span className="mt-0.5">
        <Box checked={checked} />
      </span>
      <span className="mt-px text-muted [&_svg]:size-4">{icon}</span>
      <span>
        <span className="block text-[13px] font-medium text-fg">{title}</span>
        <span className="block text-[11px] leading-snug text-subtle">{hint}</span>
      </span>
    </button>
  );
}

function INSTALL_TXT(family: string) {
  return `${family} — made with Font Studio (free & open source)

INSTALL ON YOUR COMPUTER
  Windows: right-click a .ttf or .otf file and choose "Install" (or "Install for all users").
  macOS:   double-click the .ttf or .otf file and press "Install Font".
  Linux:   copy the files to ~/.local/share/fonts and run: fc-cache -f

USE ON A WEBSITE
  Upload the .woff2 / .woff files and the .css file next to each other,
  link the CSS, then use: font-family: "${family}", cursive;

KEEP EDITING
  Open Font Studio and import the .fontstudio.json backup to continue where you left off.
`;
}

export default function ExportPage() {
  return (
    <BrowserOnly reason="Font compilation runs locally in the browser.">
      <ProjectRoute section="export">
        <ExportInner />
      </ProjectRoute>
    </BrowserOnly>
  );
}
