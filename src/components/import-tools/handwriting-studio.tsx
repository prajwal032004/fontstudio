"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileUp,
  PenTool,
  Plus,
  RotateCw,
  Scan,
  Sparkles,
  Trash2,
  Wand2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { Contour, FontMetrics } from "@/types/font";
import { useEditor } from "@/stores/editor-store";
import { useProject } from "@/stores/project-store";
import { glyphNameFor, parseCharInput } from "@/lib/font-engine/charsets";
import { transformContour } from "@/lib/font-engine/geometry";
import { createGlyph } from "@/lib/font-engine/project";
import { touch } from "@/lib/font-engine/glyph-ops";
import { loadOpenCV } from "@/lib/image-processing/opencv-loader";
import { takePendingHandwritingFile } from "@/lib/image-processing/pending-sheet";
import {
  detectCharacters,
  generateSampleHandwritingSheet,
  preprocessImageData,
  traceRegionToContours,
  type DetectedRegion,
  type PreprocessOptions,
  type ProcessedImage,
  type TraceOptions,
} from "@/lib/image-processing/vision";
import { contoursToPathD } from "@/lib/svg-engine/path-data";
import { cn, downloadBlob } from "@/lib/utils";
import { EditLetterDialog, type EditableLetterData } from "@/components/glyphs/edit-letter-dialog";
import { LivePreviewSidebar } from "@/components/glyphs/live-preview-sidebar";
import { projectHref } from "@/components/layout/nav";
import { loadStudioSnapshot, saveStudioSnapshot } from "@/lib/storage/studio-session";
import { ProjectRoute } from "@/components/layout/project-shell";
import { Button, IconButton } from "@/components/ui/button";
import { Input, Slider, Switch } from "@/components/ui/fields";
import { BrowserOnly, Panel, SectionTitle } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";

const STEPS = ["Upload", "Clean up", "Detect", "Check letters", "Fine-tune", "Apply"] as const;

/** Everything needed to resume the studio exactly where the user left it. */
interface StudioSessionState {
  step: number;
  rotation: number;
  zoom: number;
  prepOpts: PreprocessOptions;
  autoDeskewOnDetect: boolean;
  regions: DetectedRegion[];
  assignMode: "lines" | "guided" | "grid";
  guidedIdx: number;
  sequenceText: string;
  traceOpts: TraceOptions;
  deselectedRegions: string[];
  letterEdits: Record<string, EditableLetterData>;
}

interface ConvertedGlyph {
  regionId: string;
  char: string;
  contours: Contour[];
  advanceWidth: number;
  selected: boolean;
}

function HandwritingInner() {
  const router = useRouter();
  const project = useProject((s) => s.project)!;
  const mutate = useProject((s) => s.mutate);
  const setActiveGlyph = useEditor((s) => s.setActiveGlyph);

  const [step, setStep] = useState(0);
  const [dropOver, setDropOver] = useState(false);
  const [cvReady, setCvReady] = useState(false);

  // Step 1: source image + rotation + zoom
  const [srcCanvas, setSrcCanvas] = useState<HTMLCanvasElement | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [rotation, setRotation] = useState(0); // 0, 90, 180, 270
  const [zoom, setZoom] = useState(1);

  // Step 2: preprocessing
  const [prepOpts, setPrepOpts] = useState<PreprocessOptions>({
    threshold: 128,
    autoThreshold: true,
    contrast: 1.4,
    removeBackground: true,
    denoise: 0,
    invert: false,
    deskewAngle: 0,
    crop: null,
  });
  const [autoDeskewOnDetect, setAutoDeskewOnDetect] = useState(true);
  const [processed, setProcessed] = useState<ProcessedImage | null>(null);
  const [busy, setBusy] = useState(false);

  // Step 3 & 4: regions
  const [regions, setRegions] = useState<DetectedRegion[]>([]);
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const [assignMode, setAssignMode] = useState<"lines" | "guided" | "grid">("lines");
  const [guidedIdx, setGuidedIdx] = useState(0);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [sequenceText, setSequenceText] = useState("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!?.,&@");

  // Step 5 & 6: vectorize
  const [traceOpts, setTraceOpts] = useState<TraceOptions>({
    error: 2.8,
    cornerAngle: 42,
    minSpeckArea: 10,
    targetHeightRatio: 0.92,
  });
  const [deselectedRegions, setDeselectedRegions] = useState<string[]>([]);
  const [letterEdits, setLetterEdits] = useState<Record<string, EditableLetterData>>({});
  const [editingRegionId, setEditingRegionId] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<SVGSVGElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const dragBoxRef = useRef<{
    mode: "move" | "resize" | "create";
    id: string;
    startX: number;
    startY: number;
    orig: { x: number; y: number; w: number; h: number };
  } | null>(null);

  useEffect(() => {
    void loadOpenCV().then((cv) => {
      if (cv) setCvReady(true);
    });
    try {
      workerRef.current = new Worker(new URL("@/workers/trace.worker.ts", import.meta.url));
    } catch {
      workerRef.current = null;
    }
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  const rotatedCanvas = useMemo(() => {
    if (!srcCanvas) return null;
    const c = document.createElement("canvas");
    const swap = rotation === 90 || rotation === 270;
    c.width = swap ? srcCanvas.height : srcCanvas.width;
    c.height = swap ? srcCanvas.width : srcCanvas.height;
    const ctx = c.getContext("2d")!;
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.drawImage(srcCanvas, -srcCanvas.width / 2, -srcCanvas.height / 2);
    return c;
  }, [srcCanvas, rotation]);

  const loadImageFile = useCallback(async (file: File) => {
    if (!/^image\/(png|jpeg|jpg|webp)/i.test(file.type) && !/\.(png|jpe?g|webp)$/i.test(file.name)) {
      toast.error("Unsupported file", "Please upload a PNG, JPG, JPEG, or WebP image.");
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 2200;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      setSrcCanvas(c);
      setFileName(file.name);
      setRotation(0);
      setPrepOpts((o) => ({ ...o, deskewAngle: 0 }));
      setProcessed(null);
      setRegions([]);
      setDeselectedRegions([]);
      setLetterEdits({});
      setStep(1);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      toast.error("Could not decode image");
    };
    img.src = url;
  }, []);

  // ---------- session persistence: every stage survives page changes, Back and refresh ----------
  const [restoring, setRestoring] = useState(true);
  const initRef = useRef(false);
  const reprocessRef = useRef(false);
  const blobRef = useRef<Promise<Blob | null>>(Promise.resolve(null));

  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true;
    const pending = takePendingHandwritingFile();
    if (pending) {
      void loadImageFile(pending).finally(() => setRestoring(false));
      return;
    }
    void loadStudioSnapshot<StudioSessionState>(project.id).then(async (snap) => {
      try {
        if (snap?.image) {
          const bmp = await createImageBitmap(snap.image);
          const c = document.createElement("canvas");
          c.width = bmp.width;
          c.height = bmp.height;
          c.getContext("2d")!.drawImage(bmp, 0, 0);
          const st = snap.state;
          setSrcCanvas(c);
          setFileName(snap.fileName);
          setRotation(st.rotation);
          setZoom(st.zoom);
          setPrepOpts(st.prepOpts);
          setAutoDeskewOnDetect(st.autoDeskewOnDetect);
          setRegions(st.regions);
          setAssignMode(st.assignMode);
          setGuidedIdx(st.guidedIdx);
          setSequenceText(st.sequenceText);
          setTraceOpts(st.traceOpts);
          setDeselectedRegions(st.deselectedRegions);
          setLetterEdits(st.letterEdits);
          setStep(st.step);
          // the cleaned-up bitmap is rebuilt from the saved settings (deterministic), not stored
          if (st.step >= 2) reprocessRef.current = true;
          toast.success("Progress restored", "Picked up where you left off in this session.");
        }
      } catch {
        /* corrupt snapshot: start fresh */
      } finally {
        setRestoring(false);
      }
    });
  }, [loadImageFile, project.id]);


  // encode the source image once per upload
  useEffect(() => {
    if (!srcCanvas) {
      blobRef.current = Promise.resolve(null);
      return;
    }
    blobRef.current = new Promise((resolve) => srcCanvas.toBlob(resolve, "image/png"));
  }, [srcCanvas]);

  const snapshotRef = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => {
    if (restoring || !srcCanvas) {
      snapshotRef.current = null;
      return;
    }
    const state: StudioSessionState = {
      step,
      rotation,
      zoom,
      prepOpts,
      autoDeskewOnDetect,
      regions,
      assignMode,
      guidedIdx,
      sequenceText,
      traceOpts,
      deselectedRegions,
      letterEdits,
    };
    const save = async () => saveStudioSnapshot(project.id, { image: await blobRef.current, fileName, state });
    snapshotRef.current = save;
    const t = setTimeout(() => void save(), 400);
    return () => clearTimeout(t);
  }, [restoring, srcCanvas, fileName, step, rotation, zoom, prepOpts, autoDeskewOnDetect, regions, assignMode, guidedIdx, sequenceText, traceOpts, deselectedRegions, letterEdits, project.id]);

  // flush immediately when the tab is hidden or the page is left
  useEffect(() => {
    const flush = () => void snapshotRef.current?.();
    const onVis = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", flush);
    return () => {
      flush();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", flush);
    };
  }, []);

  const handleLoadSampleSheet = () => {
    const c = generateSampleHandwritingSheet();
    setSrcCanvas(c);
    setFileName("sample-handwriting-sheet.png");
    setRotation(0);
    setProcessed(null);
    setRegions([]);
    setDeselectedRegions([]);
    setLetterEdits({});
    setStep(1);
    toast.success("Sample sheet generated", "Ready for thresholding and segmentation.");
  };

  const handleDownloadTemplate = () => {
    const c = document.createElement("canvas");
    c.width = 1600;
    c.height = 1000;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    ctx.strokeStyle = "#d4d4d8";
    ctx.fillStyle = "#9ca3af";
    ctx.font = "16px sans-serif";
    const cols = 13;
    const cellW = 112;
    const cellH = 150;
    const ox = 72;
    const oy = 70;
    Array.from(chars).forEach((ch, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = ox + col * cellW;
      const y = oy + row * cellH;
      ctx.strokeRect(x, y, cellW - 10, cellH - 22);
      ctx.fillText(ch, x + 6, y + 18);
    });
    c.toBlob((blob) => {
      if (blob) downloadBlob(blob, "font-studio-handwriting-template.png", "image/png");
    });
  };

  const runProcessing = useCallback(
    async (alsoDetect: boolean, overrideOpts?: PreprocessOptions) => {
      if (!rotatedCanvas) return;
      const activeOpts = overrideOpts ?? prepOpts;
      setBusy(true);
      const ctx = rotatedCanvas.getContext("2d")!;
      const imgData = ctx.getImageData(0, 0, rotatedCanvas.width, rotatedCanvas.height);

      const finish = (res: ProcessedImage, autoRegions?: DetectedRegion[]) => {
        setProcessed(res);
        if (autoRegions) {
          setRegions(autoRegions);
          setSelectedRegionId(autoRegions[0]?.id ?? null);
          setGuidedIdx(0);
        }
        setBusy(false);
      };

      const w = workerRef.current;
      if (w) {
        const reqId = Date.now();
        const copy = new Uint8ClampedArray(imgData.data);
        const onMsg = (ev: MessageEvent) => {
          if (ev.data.id !== reqId) return;
          w.removeEventListener("message", onMsg);
          const d = ev.data;
          finish(
            {
              width: d.width,
              height: d.height,
              binary: new Uint8Array(d.binary),
              previewRgba: new Uint8ClampedArray(d.previewRgba),
              estimatedSkewDeg: d.estimatedSkewDeg,
            },
            d.regions,
          );
        };
        w.addEventListener("message", onMsg);
        w.postMessage(
          { id: reqId, rgba: copy.buffer, width: rotatedCanvas.width, height: rotatedCanvas.height, opts: activeOpts, detect: alsoDetect },
          [copy.buffer],
        );
      } else {
        const res = preprocessImageData(imgData.data, rotatedCanvas.width, rotatedCanvas.height, activeOpts);
        const auto = alsoDetect ? detectCharacters(res.binary, res.width, res.height) : undefined;
        finish(res, auto);
      }
    },
    [rotatedCanvas, prepOpts],
  );

  // after restoring a session, rebuild the cleaned-up bitmap the later steps need
  useEffect(() => {
    if (reprocessRef.current && rotatedCanvas) {
      reprocessRef.current = false;
      void runProcessing(false);
    }
  }, [rotatedCanvas, runProcessing]);

  // Re-run preview processing when on Step 2
  useEffect(() => {
    if (step === 1 && rotatedCanvas) {
      const t = setTimeout(() => void runProcessing(false), 120);
      return () => clearTimeout(t);
    }
  }, [step, rotatedCanvas, prepOpts, runProcessing]);

  // Paint processed RGBA onto preview canvas
  useEffect(() => {
    const c = previewCanvasRef.current;
    if (!c) return;
    if (step === 0 && rotatedCanvas) {
      c.width = rotatedCanvas.width;
      c.height = rotatedCanvas.height;
      c.getContext("2d")!.drawImage(rotatedCanvas, 0, 0);
      return;
    }
    if (processed) {
      c.width = processed.width;
      c.height = processed.height;
      const img = new ImageData(new Uint8ClampedArray(processed.previewRgba), processed.width, processed.height);
      c.getContext("2d")!.putImageData(img, 0, 0);
    }
  }, [step, rotatedCanvas, processed]);

  const runSegmentation = async () => {
    if (autoDeskewOnDetect && Math.abs(prepOpts.deskewAngle) < 0.05 && processed && Math.abs(processed.estimatedSkewDeg) >= 0.5) {
      const nextAngle = -processed.estimatedSkewDeg;
      const nextOpts = { ...prepOpts, deskewAngle: nextAngle };
      setPrepOpts(nextOpts);
      await runProcessing(true, nextOpts);
      setStep(2);
      return;
    }
    if (!processed) await runProcessing(true);
    else {
      const detected = detectCharacters(processed.binary, processed.width, processed.height);
      setRegions(detected);
      setSelectedRegionId(detected[0]?.id ?? null);
      setGuidedIdx(0);
    }
    setStep(2);
  };

  const applySequence = () => {
    const chars = Array.from(sequenceText.replace(/\s+/g, ""));
    setRegions((prev) =>
      prev.map((r, idx) => ({
        ...r,
        assignedChar: chars[idx] ?? r.assignedChar,
      })),
    );
    toast.success("Assigned character sequence to detected boxes");
  };

  const converted: ConvertedGlyph[] = useMemo(() => {
    if (step < 4 || !processed) return [];
    const desel = new Set(deselectedRegions);
    const assigned = regions.filter((r) => r.assignedChar.trim().length > 0);
    return assigned.map((r) => {
      const override = letterEdits[r.id];
      if (override) {
        return {
          regionId: r.id,
          char: override.char,
          contours: override.contours,
          advanceWidth: override.advanceWidth,
          selected: override.contours.length > 0 && !desel.has(r.id),
        };
      }
      const ch = r.assignedChar.trim();
      const { contours, advanceWidth } = traceRegionToContours(
        processed.binary,
        processed.width,
        processed.height,
        r,
        project.metrics,
        { ...traceOpts, assignedChar: ch },
      );
      return {
        regionId: r.id,
        char: ch,
        contours,
        advanceWidth,
        selected: contours.length > 0 && !desel.has(r.id),
      };
    });
  }, [step, processed, regions, project.metrics, traceOpts, deselectedRegions, letterEdits]);

  const livePreviewProject = useMemo(() => {
    if (step < 4) return project;
    const glyphs = { ...project.glyphs };
    const order = [...project.glyphOrder];
    for (const item of converted) {
      if (!item.selected || !item.contours.length) continue;
      const cp = parseCharInput(item.char);
      if (cp == null) continue;
      const id = glyphNameFor(cp);
      if (!glyphs[id]) {
        glyphs[id] = createGlyph(cp, project.metrics, id);
        order.push(id);
      }
      glyphs[id] = touch(glyphs[id], {
        contours: item.contours,
        advanceWidth: item.advanceWidth,
        source: "handwriting",
      });
    }
    return { ...project, glyphs, glyphOrder: order };
  }, [step, project, converted]);

  const handleApplyToFont = (focusChar?: string) => {
    const chosen = converted.filter((c) => (c.selected || c.char === focusChar) && c.contours.length > 0);
    if (!chosen.length) {
      toast.warning("No glyphs selected", "Select at least one converted glyph to import.");
      return;
    }
    let firstId = "";
    let focusId = "";
    const importedIds: string[] = [];
    mutate((p) => {
      const glyphs = { ...p.glyphs };
      const order = [...p.glyphOrder];
      for (const item of chosen) {
        const cp = parseCharInput(item.char);
        if (cp == null) continue;
        const id = glyphNameFor(cp);
        if (!glyphs[id]) {
          glyphs[id] = createGlyph(cp, p.metrics, id);
          order.push(id);
        }
        glyphs[id] = touch(glyphs[id], {
          contours: item.contours,
          advanceWidth: item.advanceWidth,
          source: "handwriting",
        });
        importedIds.push(id);
        if (!firstId) firstId = id;
        if (focusChar && item.char === focusChar) focusId = id;
      }
      return {
        ...p,
        glyphs,
        glyphOrder: order,
        imports: [
          ...p.imports,
          {
            id: `hw_${Date.now()}`,
            kind: "handwriting",
            fileName: fileName || "handwriting-sheet",
            date: Date.now(),
            glyphIds: importedIds,
          },
        ],
      };
    }, "Import handwriting glyphs");

    toast.success(`Imported ${importedIds.length} glyph(s) into ${project.info.familyName}`);
    const target = focusId || firstId;
    if (target) setActiveGlyph(target);
    router.push(projectHref("editor", project.id));
  };

  // SVG coordinate helper for Step 3 interactive boxes
  const svgPt = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const w = processed?.width ?? 1;
    const h = processed?.height ?? 1;
    return {
      x: ((e.clientX - r.left) / r.width) * w,
      y: ((e.clientY - r.top) / r.height) * h,
    };
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => e.target.files?.[0] && void loadImageFile(e.target.files[0])}
      />

      {/* Stepper Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-bg px-4 py-2.5">
        <ol className="flex items-center gap-1 overflow-x-auto py-0.5">
          {STEPS.map((label, idx) => {
            const done = idx < step;
            const current = idx === step;
            return (
              <li key={label} className="flex items-center gap-1">
                {idx > 0 && <span className={cn("h-px w-3 sm:w-5", done || current ? "bg-fg/40" : "bg-line-strong")} aria-hidden />}
                <button
                  type="button"
                  disabled={idx > 0 && !srcCanvas}
                  onClick={() => setStep(idx)}
                  aria-current={current ? "step" : undefined}
                  className={cn(
                    "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border py-1 pl-1 pr-3 text-xs transition-colors disabled:opacity-40",
                    current
                      ? "border-transparent bg-primary font-medium text-on-primary shadow-card"
                      : done
                        ? "border-line bg-panel text-fg hover:bg-hover"
                        : "border-transparent text-subtle hover:bg-hover hover:text-fg",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-5 items-center justify-center rounded-full font-mono text-[10px] font-semibold",
                      current ? "bg-on-primary text-primary" : done ? "bg-success text-white" : "border border-line-strong",
                    )}
                  >
                    {done ? <Check className="size-3" /> : idx + 1}
                  </span>
                  {label}
                </button>
              </li>
            );
          })}
        </ol>

        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 text-2xs text-subtle xl:inline-flex" title={cvReady ? "OpenCV.js loaded" : "Built-in vision pipeline"}>
            <span className={cn("size-1.5 rounded-full", cvReady ? "bg-success" : "bg-faint")} /> {cvReady ? "Enhanced detection" : "Standard detection"}
          </span>
          {step > 0 && (
            <Button size="sm" variant="ghost" icon={<ChevronLeft className="size-3.5" />} onClick={() => setStep(step - 1)}>
              Back
            </Button>
          )}
          {step === 0 && srcCanvas && (
            <Button size="sm" variant="primary" onClick={() => setStep(1)}>
              Next: Process <ChevronRight className="size-3.5" />
            </Button>
          )}
          {step === 1 && (
            <Button size="sm" variant="primary" loading={busy} onClick={() => void runSegmentation()}>
              Detect characters <ChevronRight className="size-3.5" />
            </Button>
          )}
          {step === 2 && (
            <Button size="sm" variant="primary" disabled={!regions.length} onClick={() => setStep(3)}>
              Assign characters <ChevronRight className="size-3.5" />
            </Button>
          )}
          {step === 3 && (
            <Button size="sm" variant="primary" disabled={!regions.some((r) => r.assignedChar)} onClick={() => setStep(4)}>
              Vectorize <ChevronRight className="size-3.5" />
            </Button>
          )}
          {step === 4 && (
            <Button size="sm" variant="primary" disabled={!converted.length} onClick={() => setStep(5)}>
              Review &amp; apply <ChevronRight className="size-3.5" />
            </Button>
          )}
          {step === 5 && (
            <Button size="sm" variant="primary" icon={<Check className="size-3.5" />} onClick={() => handleApplyToFont()}>
              Apply to font
            </Button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left: Workspace / Canvas */}
        <div className="min-h-0 flex-1 overflow-auto bg-[var(--canvas-bg)] p-4">
          {!srcCanvas ? (
            <div className="mx-auto mt-6 max-w-2xl text-center">
              <h2 className="font-display-sans text-[28px] text-fg sm:text-[36px]">
                Upload your <span className="display-hand text-[1.15em] font-normal text-accent">handwriting</span>
              </h2>
              <p className="mt-2 text-sm text-muted">Every other step — letters, spacing, preview and export — starts from this sheet.</p>
              <div
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropOver(true);
                }}
                onDragLeave={() => setDropOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDropOver(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void loadImageFile(f);
                }}
                className={cn(
                  "group mt-8 cursor-pointer rounded-[20px] border-2 border-dashed bg-panel p-10 shadow-float transition-all",
                  dropOver ? "scale-[1.01] border-accent bg-butter" : "border-line-strong hover:border-accent-line hover:bg-butter/60",
                )}
              >
                <div className="mx-auto flex size-14 items-center justify-center rounded-2xl border border-honey bg-butter text-accent transition-transform group-hover:-translate-y-1">
                  <FileUp className="size-6" />
                </div>
                <p className="mt-5 text-lg font-semibold tracking-tight text-fg">{dropOver ? "Drop to start" : "Drop a photo or scan here"}</p>
                <p className="mt-1 text-sm text-muted">PNG, JPG or WebP · processed on your device, never uploaded</p>
                <div className="mt-6 flex flex-wrap justify-center gap-2.5" onClick={(e) => e.stopPropagation()}>
                  <Button variant="primary" size="lg" icon={<FileUp className="size-4" />} onClick={() => fileRef.current?.click()}>
                    Choose image
                  </Button>
                  <Button variant="secondary" size="lg" icon={<Sparkles className="size-4" />} onClick={handleLoadSampleSheet}>
                    Try sample sheet
                  </Button>
                </div>
              </div>
              <div className="mt-6 grid gap-3 text-left sm:grid-cols-3">
                {[
                  ["White paper, dark pen", "A felt-tip or gel pen gives the cleanest outlines."],
                  ["Space your letters", "Leave a gap so each character is found separately."],
                  ["Flat, even light", "Avoid shadows and shoot straight from above."],
                ].map(([t, d]) => (
                  <div key={t} className="rounded-2xl border border-line bg-panel p-4 shadow-card">
                    <div className="flex items-center gap-1.5 text-[13px] font-semibold text-fg">
                      <Check className="size-3.5 text-success" /> {t}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-subtle">{d}</p>
                  </div>
                ))}
              </div>
              <button type="button" onClick={handleDownloadTemplate} className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-muted underline-offset-4 hover:text-fg hover:underline">
                <Download className="size-3.5" /> Download a printable letter grid
              </button>
            </div>
          ) : step <= 2 ? (
            <div className="flex flex-col items-center gap-3">
              <div className="flex items-center gap-2 rounded-sm border border-line bg-panel px-2.5 py-1 text-xs">
                <IconButton label="Zoom out" size="sm" onClick={() => setZoom((z) => Math.max(0.25, z - 0.15))}>
                  <ZoomOut />
                </IconButton>
                <span className="font-mono text-2xs text-muted">{Math.round(zoom * 100)}%</span>
                <IconButton label="Zoom in" size="sm" onClick={() => setZoom((z) => Math.min(3, z + 0.15))}>
                  <ZoomIn />
                </IconButton>
                {step === 0 && (
                  <Button size="xs" variant="ghost" icon={<RotateCw className="size-3.5" />} onClick={() => setRotation((r) => (r + 90) % 360)}>
                    Rotate 90°
                  </Button>
                )}
              </div>

              <div className="relative inline-block overflow-hidden rounded-sm border border-line bg-black" style={{ width: `${(processed?.width ?? rotatedCanvas?.width ?? 600) * zoom}px` }}>
                <canvas ref={previewCanvasRef} className="block h-auto w-full" />
                {step === 2 && processed && (
                  <svg
                    ref={overlayRef}
                    viewBox={`0 0 ${processed.width} ${processed.height}`}
                    className="absolute inset-0 h-full w-full cursor-crosshair"
                    onPointerDown={(e) => {
                      const p = svgPt(e);
                      // Check resize handle of selected region
                      const sel = regions.find((r) => r.id === selectedRegionId);
                      if (sel && Math.abs(p.x - (sel.x + sel.w)) < 14 && Math.abs(p.y - (sel.y + sel.h)) < 14) {
                        e.currentTarget.setPointerCapture(e.pointerId);
                        dragBoxRef.current = { mode: "resize", id: sel.id, startX: p.x, startY: p.y, orig: { ...sel } };
                        return;
                      }
                      const hit = [...regions].reverse().find((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
                      if (hit) {
                        setSelectedRegionId(hit.id);
                        e.currentTarget.setPointerCapture(e.pointerId);
                        dragBoxRef.current = { mode: "move", id: hit.id, startX: p.x, startY: p.y, orig: { ...hit } };
                      } else {
                        const newId = `reg_${Date.now()}`;
                        const box: DetectedRegion = { id: newId, x: Math.round(p.x), y: Math.round(p.y), w: 4, h: 4, area: 0, row: 0, assignedChar: "" };
                        setRegions((prev) => [...prev, box]);
                        setSelectedRegionId(newId);
                        e.currentTarget.setPointerCapture(e.pointerId);
                        dragBoxRef.current = { mode: "create", id: newId, startX: p.x, startY: p.y, orig: { ...box } };
                      }
                    }}
                    onPointerMove={(e) => {
                      const d = dragBoxRef.current;
                      if (!d) return;
                      const p = svgPt(e);
                      setRegions((prev) =>
                        prev.map((r) => {
                          if (r.id !== d.id) return r;
                          if (d.mode === "move") {
                            return { ...r, x: Math.round(d.orig.x + p.x - d.startX), y: Math.round(d.orig.y + p.y - d.startY) };
                          }
                          if (d.mode === "resize") {
                            return { ...r, w: Math.max(8, Math.round(d.orig.w + p.x - d.startX)), h: Math.max(8, Math.round(d.orig.h + p.y - d.startY)) };
                          }
                          return {
                            ...r,
                            x: Math.round(Math.min(d.startX, p.x)),
                            y: Math.round(Math.min(d.startY, p.y)),
                            w: Math.max(4, Math.round(Math.abs(p.x - d.startX))),
                            h: Math.max(4, Math.round(Math.abs(p.y - d.startY))),
                          };
                        }),
                      );
                    }}
                    onPointerUp={() => {
                      const d = dragBoxRef.current;
                      if (d?.mode === "create") {
                        setRegions((prev) => prev.filter((r) => r.w >= 8 && r.h >= 8));
                      }
                      dragBoxRef.current = null;
                    }}
                  >
                    {regions.map((r, idx) => {
                      const sel = r.id === selectedRegionId;
                      return (
                        <g key={r.id}>
                          <rect
                            x={r.x}
                            y={r.y}
                            width={r.w}
                            height={r.h}
                            fill={sel ? "color-mix(in oklab, var(--accent) 18%, transparent)" : "color-mix(in oklab, var(--success) 10%, transparent)"}
                            stroke={sel ? "var(--accent)" : "var(--success)"}
                            strokeWidth={sel ? 2.5 : 1.5}
                          />
                          <text x={r.x + 2} y={Math.max(13, r.y - 4)} fill="var(--accent-strong)" fontSize={13} fontFamily="var(--font-jetbrains), monospace">
                            #{idx + 1}{r.assignedChar ? ` ${r.assignedChar}` : ""}
                          </text>
                          {sel && (
                            <rect x={r.x + r.w - 6} y={r.y + r.h - 6} width={12} height={12} fill="var(--accent)" />
                          )}
                        </g>
                      );
                    })}
                  </svg>
                )}
              </div>
            </div>
          ) : step === 3 ? (
            /* Step 4: Check Your Letters (Line-by-Line), One-by-One Prompt, or Grid */
            <div className="mx-auto flex max-w-5xl flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Button
                    size="xs"
                    variant={assignMode === "lines" ? "primary" : "secondary"}
                    onClick={() => setAssignMode("lines")}
                  >
                    Line by line
                  </Button>
                  <Button
                    size="xs"
                    variant={assignMode === "guided" ? "primary" : "secondary"}
                    onClick={() => setAssignMode("guided")}
                  >
                    One by one
                  </Button>
                  <Button
                    size="xs"
                    variant={assignMode === "grid" ? "primary" : "secondary"}
                    onClick={() => setAssignMode("grid")}
                  >
                    All grid ({regions.length})
                  </Button>
                </div>
                <span className="text-2xs text-subtle">
                  {regions.filter((r) => r.assignedChar.trim()).length} / {regions.length} assigned
                </span>
              </div>

              {assignMode === "lines" && regions.length > 0 ? (
                <LineCheckBoard
                  processed={processed!}
                  regions={regions}
                  onUpdateRegions={setRegions}
                  onInspectTile={(idx) => {
                    setGuidedIdx(idx);
                    setAssignMode("guided");
                  }}
                  onVectorize={() => setStep(4)}
                />
              ) : assignMode === "guided" && regions.length > 0 ? (
                <GuidedAssignCard
                  processed={processed!}
                  regions={regions}
                  index={Math.min(guidedIdx, regions.length - 1)}
                  metrics={project.metrics}
                  traceOpts={traceOpts}
                  autoAdvance={autoAdvance}
                  onIndexChange={setGuidedIdx}
                  onChangeChar={(id, ch, advance) => {
                    setRegions((prev) => prev.map((it) => (it.id === id ? { ...it, assignedChar: ch } : it)));
                    if (advance && autoAdvance) {
                      setGuidedIdx((i) => Math.min(regions.length - 1, i + 1));
                    }
                  }}
                  onMergeWith={(idxA, idxB) => {
                    const a = regions[idxA];
                    const b = regions[idxB];
                    if (!a || !b) return;
                    const x0 = Math.min(a.x, b.x);
                    const y0 = Math.min(a.y, b.y);
                    const x1 = Math.max(a.x + a.w, b.x + b.w);
                    const y1 = Math.max(a.y + a.h, b.y + b.h);
                    const merged: DetectedRegion = {
                      ...a,
                      x: x0,
                      y: y0,
                      w: x1 - x0,
                      h: y1 - y0,
                      area: a.area + b.area,
                    };
                    setRegions((prev) => prev.filter((_, i) => i !== idxB).map((r, i) => (i === idxA ? merged : r)));
                    setGuidedIdx(Math.min(idxA, regions.length - 2));
                    toast.success("Merged split glyph parts");
                  }}
                  onDelete={(id) => {
                    setRegions((prev) => prev.filter((it) => it.id !== id));
                    setGuidedIdx((i) => Math.max(0, Math.min(i, regions.length - 2)));
                  }}
                />
              ) : (
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-8">
                  {regions.map((r, idx) => (
                    <RegionAssignCard
                      key={r.id}
                      processed={processed!}
                      region={r}
                      onFocus={() => {
                        setGuidedIdx(idx);
                        setAssignMode("guided");
                      }}
                      onChangeChar={(ch) =>
                        setRegions((prev) => prev.map((it) => (it.id === r.id ? { ...it, assignedChar: ch } : it)))
                      }
                      onDelete={() => setRegions((prev) => prev.filter((it) => it.id !== r.id))}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Step 5 & 6: Letters Grid with Red Baseline Underline + Quick-Tune */
            <div className="mx-auto max-w-5xl">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-subtle">
                  Click any letter to adjust its <span className="text-danger">baseline height</span>, left/right spacing, scale, or open in Vector Studio.
                </p>
                <div className="flex items-center gap-2">
                  <Slider
                    label="Smooth"
                    min={1}
                    max={8}
                    step={0.5}
                    value={traceOpts.error}
                    onChange={(error) => {
                      setLetterEdits({});
                      setTraceOpts((o) => ({ ...o, error }));
                    }}
                    className="w-28"
                  />
                  <Slider
                    label="Height"
                    min={0.65}
                    max={1.15}
                    step={0.02}
                    value={traceOpts.targetHeightRatio}
                    format={(v) => `${Math.round(v * 100)}%`}
                    onChange={(targetHeightRatio) => {
                      setLetterEdits({});
                      setTraceOpts((o) => ({ ...o, targetHeightRatio }));
                    }}
                    className="w-28"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 md:grid-cols-6 xl:grid-cols-8">
                {converted.map((item) => {
                  const asc = Math.max(project.metrics.ascender, project.metrics.capHeight);
                  const desc = project.metrics.descender;
                  const vbW = Math.max(item.advanceWidth, 420);
                  const vbH = Math.max(120, asc - desc);
                  const d = contoursToPathD(item.contours.map((c) => transformContour(c, [1, 0, 0, -1, 0, asc])));
                  return (
                    <div
                      key={item.regionId}
                      onClick={() => setEditingRegionId(item.regionId)}
                      className={cn(
                        "group relative flex cursor-pointer flex-col items-center rounded-md border p-2.5 transition-colors",
                        item.selected ? "border-line-strong bg-panel hover:border-accent-line" : "border-line bg-panel opacity-45",
                      )}
                    >
                      <div className="flex h-20 w-full items-center justify-center rounded-xs bg-canvas px-1">
                        <svg viewBox={`0 0 ${vbW} ${vbH}`} className="h-full w-full text-fg">
                          {/* Cap & x-height subtle guides */}
                          <line x1={0} y1={asc - project.metrics.capHeight} x2={vbW} y2={asc - project.metrics.capHeight} stroke="var(--fg)" strokeOpacity={0.1} strokeWidth={5} />
                          <line x1={0} y1={asc - project.metrics.xHeight} x2={vbW} y2={asc - project.metrics.xHeight} stroke="var(--fg)" strokeOpacity={0.1} strokeWidth={5} />
                          {/* RED baseline underline */}
                          <line x1={0} y1={asc} x2={vbW} y2={asc} stroke="var(--danger)" strokeOpacity={0.85} strokeWidth={9} />
                          <path d={d} fill="currentColor" fillRule="nonzero" />
                        </svg>
                      </div>
                      <div className="mt-2 flex w-full items-center justify-between font-mono text-xs">
                        <span className="font-semibold text-fg">{item.char}</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            title={`Edit ${item.char} baseline & scale`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingRegionId(item.regionId);
                            }}
                            className="rounded-xs p-0.5 text-subtle hover:bg-hover hover:text-fg"
                          >
                            <PenTool className="size-3" />
                          </button>
                          <input
                            type="checkbox"
                            checked={item.selected}
                            aria-label={`Include ${item.char}`}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() =>
                              setDeselectedRegions((prev) =>
                                prev.includes(item.regionId) ? prev.filter((x) => x !== item.regionId) : [...prev, item.regionId],
                              )
                            }
                            className="size-3 accent-[var(--accent)]"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right: Step Controls OR Live Preview Sidebar in Step 5/6 */}
        {step >= 4 ? (
          <LivePreviewSidebar
            project={livePreviewProject}
            onAdjustGlobalSpacing={(delta) => {
              setLetterEdits((prev) => {
                const next = { ...prev };
                for (const item of converted) {
                  next[item.regionId] = {
                    char: item.char,
                    contours: item.contours,
                    advanceWidth: Math.max(40, item.advanceWidth + delta),
                  };
                }
                return next;
              });
              toast.success(`Adjusted spacing by ${delta > 0 ? `+${delta}` : delta}u`);
            }}
          />
        ) : (
        <aside className="w-full shrink-0 overflow-y-auto border-t border-line bg-panel p-4 lg:w-76 lg:border-l lg:border-t-0">
          {step === 0 && (
            <div className="flex flex-col gap-3">
              <SectionTitle>Step 1 — Upload Sheet</SectionTitle>
              <p className="text-xs text-subtle">
                Upload a high-contrast photo or scan of handwritten characters, or generate a sample sheet to test the pipeline.
              </p>
              <Button variant="secondary" size="sm" icon={<FileUp className="size-3.5" />} onClick={() => fileRef.current?.click()}>
                Upload another image
              </Button>
              <Button variant="outline" size="sm" icon={<Sparkles className="size-3.5" />} onClick={handleLoadSampleSheet}>
                Load sample sheet
              </Button>
            </div>
          )}

          {step === 1 && (
            <div className="flex flex-col gap-4">
              <SectionTitle>Step 2 — Image Processing</SectionTitle>
              <Switch
                checked={prepOpts.autoThreshold}
                onChange={(autoThreshold) => setPrepOpts((o) => ({ ...o, autoThreshold }))}
                label="Auto Otsu threshold"
              />
              <Slider
                label={prepOpts.autoThreshold ? "Threshold offset" : "Threshold"}
                min={20}
                max={235}
                value={prepOpts.threshold}
                onChange={(threshold) => setPrepOpts((o) => ({ ...o, threshold }))}
              />
              <Slider
                label="Contrast"
                min={0.5}
                max={3}
                step={0.05}
                value={prepOpts.contrast}
                format={(v) => `${v.toFixed(2)}×`}
                onChange={(contrast) => setPrepOpts((o) => ({ ...o, contrast }))}
              />
              <Switch
                checked={prepOpts.removeBackground}
                onChange={(removeBackground) => setPrepOpts((o) => ({ ...o, removeBackground }))}
                label="Remove paper shading"
              />
              <Slider
                label="Noise reduction"
                min={0}
                max={2}
                step={1}
                value={prepOpts.denoise}
                onChange={(denoise) => setPrepOpts((o) => ({ ...o, denoise }))}
              />
              <Switch
                checked={autoDeskewOnDetect}
                onChange={setAutoDeskewOnDetect}
                label="Auto-deskew on detect"
              />
              <Slider
                label="Deskew rotation"
                min={-15}
                max={15}
                step={0.25}
                value={prepOpts.deskewAngle}
                format={(v) => `${v}°`}
                onChange={(deskewAngle) => setPrepOpts((o) => ({ ...o, deskewAngle }))}
              />
              {processed && Math.abs(processed.estimatedSkewDeg) >= 0.5 && (
                <Button
                  size="xs"
                  variant="secondary"
                  onClick={() => setPrepOpts((o) => ({ ...o, deskewAngle: -processed.estimatedSkewDeg }))}
                >
                  Auto-deskew ({-processed.estimatedSkewDeg}°)
                </Button>
              )}
              <Switch
                checked={prepOpts.invert}
                onChange={(invert) => setPrepOpts((o) => ({ ...o, invert }))}
                label="Invert light/dark"
              />
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col gap-3">
              <SectionTitle>Step 3 — Segmentation ({regions.length})</SectionTitle>
              <p className="text-xs text-subtle">
                Click a box to move it, drag its bottom-right handle to resize, or drag on empty space to draw a new character box.
              </p>
              <div className="flex gap-2">
                <Button size="xs" variant="secondary" icon={<Scan className="size-3.5" />} onClick={() => void runSegmentation()}>
                  Re-detect
                </Button>
                <Button
                  size="xs"
                  variant="secondary"
                  icon={<Plus className="size-3.5" />}
                  onClick={() => {
                    const b: DetectedRegion = { id: `reg_${Date.now()}`, x: 40, y: 40, w: 64, h: 80, area: 0, row: 0, assignedChar: "" };
                    setRegions((p) => [...p, b]);
                    setSelectedRegionId(b.id);
                  }}
                >
                  Add box
                </Button>
                <Button
                  size="xs"
                  variant="danger"
                  disabled={!selectedRegionId}
                  icon={<Trash2 className="size-3.5" />}
                  onClick={() => {
                    setRegions((p) => p.filter((r) => r.id !== selectedRegionId));
                    setSelectedRegionId(null);
                  }}
                >
                  Delete
                </Button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="flex flex-col gap-3">
              <SectionTitle>Step 4 — Character Assignment</SectionTitle>
              <p className="text-xs text-subtle">
                Identify each extracted character one by one in order, merge split dots (! ? i j), or bulk-apply a sequence.
              </p>
              <Switch
                checked={autoAdvance}
                onChange={setAutoAdvance}
                label="Auto-advance on typing"
              />
              <Input
                value={sequenceText}
                onChange={(e) => setSequenceText(e.target.value)}
                aria-label="Character sequence"
                className="font-mono text-xs"
              />
              <Button size="sm" variant="secondary" icon={<Wand2 className="size-3.5" />} onClick={applySequence}>
                Apply sequence to boxes
              </Button>
            </div>
          )}

          {(step === 4 || step === 5) && (
            <div className="flex flex-col gap-4">
              <SectionTitle>Step 5 — Vector Tracing</SectionTitle>
              <Slider
                label="Curve smoothing"
                min={1}
                max={10}
                step={0.5}
                value={traceOpts.error}
                onChange={(error) => setTraceOpts((o) => ({ ...o, error }))}
              />
              <Slider
                label="Corner threshold"
                min={20}
                max={75}
                value={traceOpts.cornerAngle}
                format={(v) => `${v}°`}
                onChange={(cornerAngle) => setTraceOpts((o) => ({ ...o, cornerAngle }))}
              />
              <Slider
                label="Speck filter"
                min={1}
                max={60}
                value={traceOpts.minSpeckArea}
                format={(v) => `${v}px²`}
                onChange={(minSpeckArea) => setTraceOpts((o) => ({ ...o, minSpeckArea }))}
              />
              <Slider
                label="Cap height scale"
                min={0.6}
                max={1.15}
                step={0.02}
                value={traceOpts.targetHeightRatio}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(targetHeightRatio) => setTraceOpts((o) => ({ ...o, targetHeightRatio }))}
              />
              <div className="rounded-sm border border-line bg-raised p-2.5 text-xs text-muted">
                {converted.filter((c) => c.selected).length} / {converted.length} glyphs selected for import.
              </div>
            </div>
          )}
        </aside>
        )}
      </div>

      {(() => {
        const editingItem = editingRegionId ? converted.find((c) => c.regionId === editingRegionId) ?? null : null;
        return (
          <EditLetterDialog
            open={!!editingItem}
            letter={editingItem ? { char: editingItem.char, contours: editingItem.contours, advanceWidth: editingItem.advanceWidth } : null}
            metrics={project.metrics}
            onClose={() => setEditingRegionId(null)}
            onDelete={() => {
              if (!editingItem) return;
              setDeselectedRegions((prev) => [...new Set([...prev, editingItem.regionId])]);
            }}
            onEditDrawing={(updated) => {
              if (!editingItem) return;
              setLetterEdits((prev) => ({ ...prev, [editingItem.regionId]: updated }));
              setRegions((prev) => prev.map((r) => (r.id === editingItem.regionId ? { ...r, assignedChar: updated.char } : r)));
              setEditingRegionId(null);
              handleApplyToFont(updated.char);
            }}
            onSave={(updated, aliases) => {
              if (!editingItem) return;
              setLetterEdits((prev) => ({ ...prev, [editingItem.regionId]: updated }));
              setRegions((prev) => prev.map((r) => (r.id === editingItem.regionId ? { ...r, assignedChar: updated.char } : r)));
              if (aliases.trim()) {
                mutate((p) => {
                  const glyphs = { ...p.glyphs };
                  const order = [...p.glyphOrder];
                  for (const ch of Array.from(aliases.trim())) {
                    const cp = ch.codePointAt(0)!;
                    if (cp < 0x20) continue;
                    const id = glyphNameFor(cp);
                    if (!glyphs[id]) {
                      glyphs[id] = createGlyph(cp, p.metrics, id);
                      order.push(id);
                    }
                    glyphs[id] = touch(glyphs[id], {
                      contours: updated.contours,
                      advanceWidth: updated.advanceWidth,
                      source: "handwriting",
                    });
                  }
                  return { ...p, glyphs, glyphOrder: order };
                }, "Link alias characters");
              }
            }}
          />
        );
      })()}
    </div>
  );
}

function CropTileCanvas({
  processed,
  region,
  invertedPaper = true,
}: {
  processed: ProcessedImage;
  region: DetectedRegion;
  invertedPaper?: boolean;
}) {
  const cRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = cRef.current;
    if (!c) return;
    c.width = region.w;
    c.height = region.h;
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(region.w, region.h);
    for (let y = 0; y < region.h; y++) {
      for (let x = 0; x < region.w; x++) {
        const sx = Math.min(processed.width - 1, Math.max(0, region.x + x));
        const sy = Math.min(processed.height - 1, Math.max(0, region.y + y));
        const fg = processed.binary[sy * processed.width + sx];
        const p = (y * region.w + x) * 4;
        if (invertedPaper) {
          img.data[p] = fg ? 16 : 250;
          img.data[p + 1] = fg ? 17 : 250;
          img.data[p + 2] = fg ? 20 : 250;
          img.data[p + 3] = 255;
        } else {
          img.data[p] = fg ? 236 : 17;
          img.data[p + 1] = fg ? 236 : 18;
          img.data[p + 2] = fg ? 238 : 20;
          img.data[p + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [processed, region, invertedPaper]);

  return <canvas ref={cRef} className="max-h-full max-w-full object-contain" />;
}

const LINE_PRESETS: { label: string; chars: string }[] = [
  { label: "A–Z", chars: "ABCDEFGHIJKLMNOPQRSTUVWXYZ" },
  { label: "a–z", chars: "abcdefghijklmnopqrstuvwxyz" },
  { label: "0–9", chars: "0123456789" },
  { label: "!?.,&@", chars: "!?.,&@" },
];

function LineCheckBoard({
  processed,
  regions,
  onUpdateRegions,
  onInspectTile,
  onVectorize,
}: {
  processed: ProcessedImage;
  regions: DetectedRegion[];
  onUpdateRegions: React.Dispatch<React.SetStateAction<DetectedRegion[]>>;
  onInspectTile: (globalIdx: number) => void;
  onVectorize: () => void;
}) {
  const lines = useMemo(() => {
    const map = new Map<number, { region: DetectedRegion; globalIdx: number }[]>();
    regions.forEach((region, globalIdx) => {
      const r = region.row ?? 0;
      const list = map.get(r);
      if (list) list.push({ region, globalIdx });
      else map.set(r, [{ region, globalIdx }]);
    });
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [regions]);

  const [activeRow, setActiveRow] = useState<number>(() => lines[0]?.[0] ?? 0);
  const inputRefs = useRef<Record<number, HTMLInputElement | null>>({});

  const setLineString = (rowIdx: number, raw: string) => {
    const chars = Array.from(raw.replace(/\s+/g, ""));
    const lineItems = lines.find(([r]) => r === rowIdx)?.[1] ?? [];
    const idToChar = new Map<string, string>();
    lineItems.forEach(({ region }, i) => {
      idToChar.set(region.id, chars[i] ?? "");
    });
    onUpdateRegions((prev) => prev.map((r) => (idToChar.has(r.id) ? { ...r, assignedChar: idToChar.get(r.id)! } : r)));
  };

  const applyPresetFromActiveLine = (charsStr: string) => {
    const chars = Array.from(charsStr);
    const startLineIdx = Math.max(0, lines.findIndex(([r]) => r === activeRow));
    const flatTargets = lines.slice(startLineIdx).flatMap(([, items]) => items);
    const idToChar = new Map<string, string>();
    flatTargets.forEach(({ region }, i) => {
      if (i < chars.length) idToChar.set(region.id, chars[i]);
    });
    onUpdateRegions((prev) => prev.map((r) => (idToChar.has(r.id) ? { ...r, assignedChar: idToChar.get(r.id)! } : r)));
  };

  const activeLineItems = lines.find(([r]) => r === activeRow)?.[1] ?? [];
  const activeRemaining = activeLineItems.filter(({ region }) => !region.assignedChar.trim()).length;
  const totalAssigned = regions.filter((r) => r.assignedChar.trim().length > 0).length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-panel px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-fg">Check your letters</h3>
          <p className="text-2xs text-subtle">
            Type the characters for each line in order, or click a quick preset to fill from the highlighted line. Click any tile to merge/edit.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {LINE_PRESETS.map((p) => (
            <Button key={p.label} size="xs" variant="secondary" onClick={() => applyPresetFromActiveLine(p.chars)}>
              {p.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        {lines.map(([rowKey, items], lineNumber) => {
          const isActive = rowKey === activeRow;
          const lineValue = items.map(({ region }) => region.assignedChar.trim()).join("");
          const filled = items.filter(({ region }) => region.assignedChar.trim().length > 0).length;
          const complete = filled === items.length && items.length > 0;
          const partial = filled > 0 && filled < items.length;

          return (
            <div
              key={rowKey}
              onClick={() => {
                setActiveRow(rowKey);
                inputRefs.current[rowKey]?.focus();
              }}
              className={cn(
                "rounded-md border p-3 transition-colors",
                isActive ? "border-warning/70 bg-panel" : "border-line bg-panel/70 hover:border-line-strong",
              )}
            >
              <div className="flex items-center gap-3">
                <span className={cn("w-5 text-center font-mono text-xs font-semibold", isActive ? "text-accent-strong" : "text-subtle")}>
                  {lineNumber + 1}
                </span>
                <Input
                  ref={(el) => {
                    inputRefs.current[rowKey] = el;
                  }}
                  value={lineValue}
                  maxLength={items.length}
                  onFocus={() => setActiveRow(rowKey)}
                  onChange={(e) => setLineString(rowKey, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const nextLine = lines[lineNumber + 1];
                      if (nextLine) {
                        setActiveRow(nextLine[0]);
                        inputRefs.current[nextLine[0]]?.focus();
                      }
                    }
                  }}
                  placeholder={`Line ${lineNumber + 1} (${items.length} characters)`}
                  aria-label={`Characters for line ${lineNumber + 1}`}
                  className="h-8 flex-1 font-mono text-xs tracking-widest"
                />
                <span
                  className={cn(
                    "w-14 text-right font-mono text-xs tabular-nums",
                    complete ? "text-success" : partial ? "text-warning" : "text-subtle",
                  )}
                >
                  {filled} / {items.length}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5 pl-8">
                {items.map(({ region, globalIdx }) => {
                  const ch = region.assignedChar.trim();
                  return (
                    <button
                      key={region.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onInspectTile(globalIdx);
                      }}
                      title={`Box #${globalIdx + 1} — click to inspect, merge split parts, or delete`}
                      className="group flex w-11 flex-col items-center rounded-sm border border-line bg-raised p-1 transition-colors hover:border-accent-line"
                    >
                      <div className="flex h-10 w-full items-center justify-center overflow-hidden rounded-[2px] bg-[#fafafa] p-0.5">
                        <CropTileCanvas processed={processed} region={region} invertedPaper />
                      </div>
                      <span
                        className={cn(
                          "mt-1 font-mono text-xs leading-none",
                          ch ? "font-semibold text-fg" : isActive ? "text-warning" : "text-faint",
                        )}
                      >
                        {ch || (isActive ? "?" : "-")}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-panel/95 px-4 py-3 backdrop-blur-sm">
        <span className="text-xs italic text-muted">
          {activeRemaining > 0
            ? `Line ${Math.max(1, lines.findIndex(([r]) => r === activeRow) + 1)}: type ${activeRemaining} more character${activeRemaining === 1 ? "" : "s"}`
            : `${totalAssigned} of ${regions.length} characters assigned`}
        </span>
        <Button variant="primary" size="sm" disabled={totalAssigned === 0} onClick={onVectorize}>
          Vectorize &amp; create {totalAssigned} letter{totalAssigned === 1 ? "" : "s"} →
        </Button>
      </div>
    </div>
  );
}

function GuidedAssignCard({
  processed,
  regions,
  index,
  metrics,
  traceOpts,
  autoAdvance,
  onIndexChange,
  onChangeChar,
  onMergeWith,
  onDelete,
}: {
  processed: ProcessedImage;
  regions: DetectedRegion[];
  index: number;
  metrics: FontMetrics;
  traceOpts: TraceOptions;
  autoAdvance: boolean;
  onIndexChange: (i: number) => void;
  onChangeChar: (id: string, ch: string, advance: boolean) => void;
  onMergeWith: (idxA: number, idxB: number) => void;
  onDelete: (id: string) => void;
}) {
  const region = regions[index];
  const cropCanvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const c = cropCanvasRef.current;
    if (!c || !region) return;
    c.width = region.w;
    c.height = region.h;
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(region.w, region.h);
    for (let y = 0; y < region.h; y++) {
      for (let x = 0; x < region.w; x++) {
        const sx = Math.min(processed.width - 1, Math.max(0, region.x + x));
        const sy = Math.min(processed.height - 1, Math.max(0, region.y + y));
        const fg = processed.binary[sy * processed.width + sx];
        const p = (y * region.w + x) * 4;
        img.data[p] = fg ? 236 : 17;
        img.data[p + 1] = fg ? 236 : 18;
        img.data[p + 2] = fg ? 238 : 20;
        img.data[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [processed, region]);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [index]);

  const liveVector = useMemo(() => {
    if (!region) return { d: "", w: 400, h: 1000 };
    const { contours, advanceWidth } = traceRegionToContours(
      processed.binary,
      processed.width,
      processed.height,
      region,
      metrics,
      traceOpts,
    );
    const asc = metrics.ascender;
    const h = Math.max(100, asc - metrics.descender);
    const d = contoursToPathD(contours.map((c) => transformContour(c, [1, 0, 0, -1, 0, asc])));
    return { d, w: Math.max(advanceWidth, 400), h };
  }, [processed, region, metrics, traceOpts]);

  if (!region) return null;

  const quickPicks = ["!", "?", ".", ",", "&", "@", "-", ":", ";", "'"];
  const prevChar = index > 0 ? regions[index - 1]?.assignedChar.trim() : "";
  const suggestedNext = (() => {
    if (!prevChar && index === 0) return "A";
    if (!prevChar) return "";
    const cp = prevChar.codePointAt(0)!;
    if (cp >= 0x41 && cp < 0x5a) return String.fromCodePoint(cp + 1);
    if (cp === 0x5a) return "a";
    if (cp >= 0x61 && cp < 0x7a) return String.fromCodePoint(cp + 1);
    if (cp === 0x7a) return "0";
    if (cp >= 0x30 && cp < 0x39) return String.fromCodePoint(cp + 1);
    return "";
  })();

  return (
    <Panel className="flex flex-col gap-5 p-5">
      {/* Header & progress */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-fg">
            What character is this? <span className="ml-2 font-mono text-xs text-accent-strong">#{index + 1} of {regions.length}</span>
          </h3>
          <p className="mt-0.5 text-2xs text-subtle">
            Detected in reading order (top-left → bottom-right). Type a key to assign{autoAdvance ? " and advance automatically" : ""}.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="xs" variant="secondary" disabled={index <= 0} onClick={() => onIndexChange(index - 1)}>
            <ChevronLeft className="size-3.5" /> Prev
          </Button>
          <Button size="xs" variant="secondary" disabled={index >= regions.length - 1} onClick={() => onIndexChange(index + 1)}>
            Next <ChevronRight className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* Raster Crop + Live Vector + Sheet Context */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="flex flex-col items-center gap-2 rounded-md border border-line bg-canvas p-4">
          <span className="text-2xs uppercase tracking-[0.06em] text-subtle">Extracted Ink</span>
          <div className="flex h-40 w-full items-center justify-center">
            <canvas ref={cropCanvasRef} className="max-h-full max-w-full object-contain" />
          </div>
          <span className="font-mono text-2xs text-subtle">{region.w}×{region.h} px</span>
        </div>

        <div className="flex flex-col items-center gap-2 rounded-md border border-line bg-[var(--canvas-bg)] p-4">
          <span className="text-2xs uppercase tracking-[0.06em] text-subtle">Live Vector Trace</span>
          <div className="flex h-40 w-full items-center justify-center">
            <svg viewBox={`0 0 ${liveVector.w} ${liveVector.h}`} className="h-full w-full text-fg">
              <line x1={0} y1={metrics.ascender} x2={liveVector.w} y2={metrics.ascender} stroke="var(--accent)" strokeOpacity={0.35} strokeWidth={4} />
              <path d={liveVector.d} fill="currentColor" fillRule="nonzero" />
            </svg>
          </div>
          <span className="font-mono text-2xs text-subtle">Counters preserved</span>
        </div>

        <div className="flex flex-col items-center gap-2 rounded-md border border-line bg-raised p-4">
          <span className="text-2xs uppercase tracking-[0.06em] text-subtle">Sheet Position</span>
          <svg viewBox={`0 0 ${processed.width} ${processed.height}`} className="h-40 w-full rounded-xs bg-canvas">
            {regions.map((r, i) => (
              <rect
                key={r.id}
                x={r.x}
                y={r.y}
                width={r.w}
                height={r.h}
                fill={i === index ? "color-mix(in oklab, var(--accent) 45%, transparent)" : "color-mix(in oklab, var(--fg) 8%, transparent)"}
                stroke={i === index ? "var(--accent-strong)" : "var(--faint)"}
                strokeWidth={i === index ? 6 : 2}
                className="cursor-pointer"
                onClick={() => onIndexChange(i)}
              />
            ))}
          </svg>
          <span className="text-2xs text-subtle">Click any box to jump</span>
        </div>
      </div>

      {/* Character Entry & Quick Fixes */}
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-muted">Assign character:</span>
          <Input
            ref={inputRef}
            value={region.assignedChar}
            onChange={(e) => {
              const v = e.target.value;
              // Take last typed character if replacing an existing 1-char assignment
              const nextChar = v.length > 1 && region.assignedChar.length === 1 ? v.slice(-1) : v;
              onChangeChar(region.id, nextChar, nextChar.trim().length > 0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (!region.assignedChar && suggestedNext) {
                  onChangeChar(region.id, suggestedNext, true);
                } else {
                  onIndexChange(Math.min(regions.length - 1, index + 1));
                }
              }
            }}
            placeholder={suggestedNext || "?"}
            className="h-10 w-20 text-center font-mono text-lg font-semibold"
          />
          {suggestedNext && (
            <Button
              size="xs"
              variant="secondary"
              onClick={() => onChangeChar(region.id, suggestedNext, true)}
              title="Accept suggested next character (or press Enter)"
            >
              Use “{suggestedNext}”
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {quickPicks.map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => onChangeChar(region.id, ch, true)}
              className="h-7 min-w-7 rounded-xs border border-line bg-raised px-2 font-mono text-xs text-fg hover:border-accent-line hover:bg-accent-soft"
            >
              {ch}
            </button>
          ))}
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <Button size="xs" variant="ghost" disabled={index <= 0} onClick={() => onMergeWith(index - 1, index)}>
            Merge w/ prev
          </Button>
          <Button size="xs" variant="ghost" disabled={index >= regions.length - 1} onClick={() => onMergeWith(index, index + 1)}>
            Merge w/ next
          </Button>
          <Button size="xs" variant="ghost" onClick={() => onChangeChar(region.id, "", true)}>
            Skip
          </Button>
          <Button size="xs" variant="danger" icon={<Trash2 className="size-3" />} onClick={() => onDelete(region.id)}>
            Delete noise
          </Button>
        </div>
      </div>
    </Panel>
  );
}

function RegionAssignCard({
  processed,
  region,
  onFocus,
  onChangeChar,
  onDelete,
}: {
  processed: ProcessedImage;
  region: DetectedRegion;
  onFocus: () => void;
  onChangeChar: (ch: string) => void;
  onDelete: () => void;
}) {
  const cRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = cRef.current;
    if (!c) return;
    c.width = region.w;
    c.height = region.h;
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(region.w, region.h);
    for (let y = 0; y < region.h; y++) {
      for (let x = 0; x < region.w; x++) {
        const sx = Math.min(processed.width - 1, Math.max(0, region.x + x));
        const sy = Math.min(processed.height - 1, Math.max(0, region.y + y));
        const fg = processed.binary[sy * processed.width + sx];
        const p = (y * region.w + x) * 4;
        img.data[p] = fg ? 236 : 17;
        img.data[p + 1] = fg ? 236 : 18;
        img.data[p + 2] = fg ? 238 : 20;
        img.data[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [processed, region]);

  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-line bg-panel p-2">
      <div
        onClick={onFocus}
        title="Click to inspect & prompt one-by-one"
        className="relative flex h-16 cursor-pointer items-center justify-center overflow-hidden rounded-xs bg-canvas hover:ring-1 hover:ring-accent"
      >
        <canvas ref={cRef} className="max-h-full max-w-full object-contain" />
        <button
          type="button"
          aria-label="Remove region"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="absolute right-1 top-1 rounded-xs bg-panel/80 p-0.5 text-subtle hover:text-danger"
        >
          <Trash2 className="size-3" />
        </button>
      </div>
      <Input
        value={region.assignedChar}
        onChange={(e) => onChangeChar(e.target.value)}
        placeholder="Char"
        aria-label="Assigned character"
        className="h-7 text-center font-mono text-xs"
      />
    </div>
  );
}

export default function HandwritingPage() {
  return (
    <BrowserOnly reason="Handwriting processing runs locally in the browser.">
      <ProjectRoute section="handwriting">
        <HandwritingInner />
      </ProjectRoute>
    </BrowserOnly>
  );
}
