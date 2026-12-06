"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Contour } from "@/types/font";
import type { CharCategory } from "@/lib/font-engine/charsets";

export type Tool = "select" | "transform" | "pen" | "brush" | "line" | "rect" | "ellipse" | "hand";

export interface ViewState {
  zoom: number;
  x: number;
  y: number;
}

export type StatusFilter = "all" | "missing" | "incomplete" | "complete" | "edited";

export interface PreviewPanelSettings {
  text: string;
  size: number;
  tracking: number;
  lineHeight: number;
  background: string;
  color: string;
  align: "left" | "center" | "right";
}

interface EditorStore {
  activeGlyphId: string | null;
  tool: Tool;
  selection: string[];
  view: ViewState;
  fitRequest: number;
  clipboard: Contour[];

  showGrid: boolean;
  snapToGrid: boolean;
  snapToMetrics: boolean;
  snapToNodes: boolean;
  showFill: boolean;
  showNodes: boolean;
  showMetrics: boolean;
  showBackground: boolean;
  showDirection: boolean;

  brushSize: number;
  brushSmoothing: number;
  brushPressure: boolean;
  strokeWidth: number;

  /** Advanced mode shows every pro tool; simple mode keeps the essentials. */
  advanced: boolean;

  leftOpen: boolean;
  rightOpen: boolean;
  previewOpen: boolean;
  preview: PreviewPanelSettings;

  categoryFilter: CharCategory | "all";
  statusFilter: StatusFilter;
  search: string;
  multiSelected: string[];

  set: (patch: Partial<Omit<EditorStore, "set">>) => void;
  setActiveGlyph: (id: string | null) => void;
  setTool: (t: Tool) => void;
  setSelection: (keys: string[]) => void;
  requestFit: () => void;
  setPreview: (patch: Partial<PreviewPanelSettings>) => void;
}

export const useEditor = create<EditorStore>()(
  persist(
    (set) => ({
      activeGlyphId: null,
      tool: "select",
      selection: [],
      view: { zoom: 0.5, x: 0, y: 0 },
      fitRequest: 0,
      clipboard: [],

      showGrid: true,
      snapToGrid: false,
      snapToMetrics: true,
      snapToNodes: true,
      showFill: true,
      showNodes: true,
      showMetrics: true,
      showBackground: true,
      showDirection: false,

      brushSize: 70,
      brushSmoothing: 0.5,
      brushPressure: true,
      strokeWidth: 70,

      advanced: false,

      leftOpen: true,
      rightOpen: true,
      previewOpen: true,
      preview: {
        text: "Hamburgefonstiv 0123456789",
        size: 48,
        tracking: 0,
        lineHeight: 1.2,
        background: "#ffffff",
        color: "#1a1a1d",
        align: "left",
      },

      categoryFilter: "all",
      statusFilter: "all",
      search: "",
      multiSelected: [],

      set: (patch) => set(patch),
      setActiveGlyph: (id) => set({ activeGlyphId: id, selection: [] }),
      setTool: (t) => set({ tool: t }),
      setSelection: (keys) => set({ selection: keys }),
      requestFit: () => set((s) => ({ fitRequest: s.fitRequest + 1 })),
      setPreview: (patch) => set((s) => ({ preview: { ...s.preview, ...patch } })),
    }),
    {
      name: "font-studio-editor",
      version: 1,
      partialize: (s) => ({
        showGrid: s.showGrid,
        snapToGrid: s.snapToGrid,
        snapToMetrics: s.snapToMetrics,
        snapToNodes: s.snapToNodes,
        showFill: s.showFill,
        showNodes: s.showNodes,
        showMetrics: s.showMetrics,
        showBackground: s.showBackground,
        showDirection: s.showDirection,
        brushSize: s.brushSize,
        brushSmoothing: s.brushSmoothing,
        brushPressure: s.brushPressure,
        strokeWidth: s.strokeWidth,
        previewOpen: s.previewOpen,
        preview: s.preview,
        advanced: s.advanced,
      }),
    },
  ),
);
