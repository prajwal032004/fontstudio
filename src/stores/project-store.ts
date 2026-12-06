"use client";

import { create } from "zustand";
import type { FontProject, Glyph } from "@/types/font";
import { loadProject, saveProject } from "@/lib/storage/db";
import { useSettings } from "./settings-store";
import { SCRATCH_GLYPH_ID, isScratchProject, saveScratchContours } from "@/lib/svg-engine/scratch";

export type SaveState = "saved" | "dirty" | "saving" | "error";
export type LoadStatus = "idle" | "loading" | "ready" | "not-found" | "error";

interface HistoryEntry {
  label: string;
  project: FontProject;
  key?: string;
  at: number;
}

const HISTORY_LIMIT = 200;

interface ProjectStore {
  project: FontProject | null;
  status: LoadStatus;
  error: string | null;
  saveState: SaveState;
  saveError: string | null;
  lastSavedAt: number | null;
  recovered: boolean;
  past: HistoryEntry[];
  future: HistoryEntry[];
  /** checkpoint for interactive edits (drags) */
  txn: { project: FontProject; label: string } | null;

  load: (id: string) => Promise<void>;
  /** adopt an in-memory project (e.g. freshly created) and save it */
  adopt: (p: FontProject) => void;
  close: () => void;
  /** apply a change; records an undo step unless `history` is false */
  mutate: (fn: (p: FontProject) => FontProject, label: string, opts?: { history?: boolean; coalesceKey?: string }) => void;
  updateGlyph: (id: string, fn: (g: Glyph) => Glyph, label: string, opts?: { history?: boolean; coalesceKey?: string }) => void;
  beginTransaction: (label: string) => void;
  commitTransaction: () => void;
  cancelTransaction: () => void;
  undo: () => void;
  redo: () => void;
  save: () => Promise<void>;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let savingPromise: Promise<void> | null = null;

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  const delay = useSettings.getState().autosaveDelay;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void useProject.getState().save();
  }, delay);
}

export const useProject = create<ProjectStore>()((set, get) => ({
  project: null,
  status: "idle",
  error: null,
  saveState: "saved",
  saveError: null,
  lastSavedAt: null,
  recovered: false,
  past: [],
  future: [],
  txn: null,

  load: async (id) => {
    const cur = get().project;
    if (cur?.id === id && get().status === "ready") return;
    if (cur && get().saveState !== "saved") await get().save();
    set({ status: "loading", error: null, project: null, past: [], future: [], txn: null, recovered: false });
    try {
      const res = await loadProject(id);
      if (!res) {
        set({ status: "not-found" });
        return;
      }
      set({ project: res.project, status: "ready", saveState: "saved", lastSavedAt: res.project.updatedAt, recovered: res.recoveredFromSnapshot });
      if (res.recoveredFromSnapshot) {
        // persist the recovered version immediately
        await saveProject(res.project, { forceSnapshot: true });
      }
    } catch (e) {
      set({ status: "error", error: (e as Error).message });
    }
  },

  adopt: (p) => {
    set({ project: p, status: "ready", past: [], future: [], txn: null, saveState: "dirty", recovered: false });
    void get().save();
  },

  close: () => {
    if (get().saveState !== "saved") void get().save();
    set({ project: null, status: "idle", past: [], future: [], txn: null });
  },

  mutate: (fn, label, opts = {}) => {
    const p = get().project;
    if (!p) return;
    const next = fn(p);
    if (next === p) return;
    const stamped = { ...next, updatedAt: Date.now() };
    const history = opts.history !== false && !get().txn;
    if (history) {
      const past = get().past;
      const last = past[past.length - 1];
      const coalesce = opts.coalesceKey && last?.key === opts.coalesceKey && Date.now() - last.at < 1200;
      const entry: HistoryEntry = { label, project: p, key: opts.coalesceKey, at: Date.now() };
      set({
        project: stamped,
        past: coalesce ? [...past.slice(0, -1), { ...last, at: Date.now() }] : [...past, entry].slice(-HISTORY_LIMIT),
        future: [],
        saveState: "dirty",
      });
    } else set({ project: stamped, saveState: "dirty" });
    scheduleSave();
  },

  updateGlyph: (id, fn, label, opts) => {
    get().mutate(
      (p) => {
        const g = p.glyphs[id];
        if (!g) return p;
        const ng = fn(g);
        if (ng === g) return p;
        return { ...p, glyphs: { ...p.glyphs, [id]: ng } };
      },
      label,
      opts,
    );
  },

  beginTransaction: (label) => {
    const p = get().project;
    if (!p || get().txn) return;
    set({ txn: { project: p, label } });
  },
  commitTransaction: () => {
    const t = get().txn;
    const p = get().project;
    if (!t) return;
    if (p && p !== t.project) {
      set({
        txn: null,
        past: [...get().past, { label: t.label, project: t.project, at: Date.now() }].slice(-HISTORY_LIMIT),
        future: [],
      });
    } else set({ txn: null });
  },
  cancelTransaction: () => {
    const t = get().txn;
    if (!t) return;
    set({ project: t.project, txn: null });
  },

  undo: () => {
    const { past, project, future } = get();
    if (!past.length || !project || get().txn) return;
    const prev = past[past.length - 1];
    set({
      project: { ...prev.project, updatedAt: Date.now() },
      past: past.slice(0, -1),
      future: [...future, { label: prev.label, project, at: Date.now() }],
      saveState: "dirty",
    });
    scheduleSave();
  },
  redo: () => {
    const { past, project, future } = get();
    if (!future.length || !project || get().txn) return;
    const next = future[future.length - 1];
    set({
      project: { ...next.project, updatedAt: Date.now() },
      future: future.slice(0, -1),
      past: [...past, { label: next.label, project, at: Date.now() }],
      saveState: "dirty",
    });
    scheduleSave();
  },

  save: async () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (savingPromise) await savingPromise;
    const p = get().project;
    if (!p) return;
    if (isScratchProject(p)) {
      // the standalone SVG editor's drawing never goes into the projects database
      saveScratchContours(p.glyphs[SCRATCH_GLYPH_ID]?.contours ?? []);
      set({ saveState: "saved", lastSavedAt: Date.now(), saveError: null });
      return;
    }
    set({ saveState: "saving" });
    const run = (async () => {
      try {
        await saveProject(p);
        // only mark clean if nothing changed while saving
        if (get().project === p) set({ saveState: "saved", lastSavedAt: Date.now(), saveError: null });
        else set({ saveState: "dirty" });
      } catch (e) {
        set({ saveState: "error", saveError: (e as Error).message || "Could not write to local storage" });
        // retry later
        setTimeout(() => {
          if (useProject.getState().saveState === "error") scheduleSave();
        }, 5000);
      }
    })();
    savingPromise = run;
    await run;
    savingPromise = null;
    if (get().saveState === "dirty") scheduleSave();
  },
}));

/** Selector helpers */
export const useGlyph = (id: string | null) => useProject((s) => (id ? s.project?.glyphs[id] ?? null : null));
