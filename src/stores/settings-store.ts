"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface Settings {
  gridSize: number;
  autosaveDelay: number;
  nudge: number;
  bigNudge: number;
  snapThreshold: number;
  showCoordinates: boolean;
  quadTolerance: number;
  confirmDeletes: boolean;
  previewText: string;
  reduceMotion: boolean;
}

interface SettingsStore extends Settings {
  set: (patch: Partial<Settings>) => void;
  reset: () => void;
}

export const DEFAULT_SETTINGS: Settings = {
  gridSize: 20,
  autosaveDelay: 800,
  nudge: 1,
  bigNudge: 10,
  snapThreshold: 8,
  showCoordinates: true,
  quadTolerance: 1,
  confirmDeletes: true,
  previewText: "The quick brown fox jumps over the lazy dog",
  reduceMotion: false,
};

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      set: (patch) => set(patch),
      reset: () => set(DEFAULT_SETTINGS),
    }),
    { name: "font-studio-settings", version: 1 },
  ),
);
