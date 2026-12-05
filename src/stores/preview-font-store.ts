"use client";

import { create } from "zustand";
import type { FontProject } from "@/types/font";
import { compileFont } from "@/lib/font-export/compile";

/**
 * Compiles the open project into a real TrueType binary and registers it with
 * the browser through the CSS Font Loading API. Every preview in the app
 * renders text with this generated font — not with a substitute.
 */
interface PreviewFontStore {
  family: string | null;
  version: number;
  building: boolean;
  error: string | null;
  bytes: number;
}

export const usePreviewFont = create<PreviewFontStore>()(() => ({
  family: null,
  version: 0,
  building: false,
  error: null,
  bytes: 0,
}));

let currentFace: FontFace | null = null;
let buildToken = 0;

export async function buildPreviewFont(p: FontProject) {
  if (typeof document === "undefined" || typeof FontFace === "undefined") return;
  const token = ++buildToken;
  usePreviewFont.setState({ building: true });
  try {
    const version = usePreviewFont.getState().version + 1;
    const family = `FSPreview_${p.id}_${version}`;
    const res = await compileFont(p, { format: "ttf", kerning: true, familyNameOverride: family, missingAsNotdef: true });
    if (token !== buildToken) return;
    const face = new FontFace(family, res.bytes.slice().buffer as ArrayBuffer);
    await face.load();
    if (token !== buildToken) return;
    document.fonts.add(face);
    const old = currentFace;
    currentFace = face;
    usePreviewFont.setState({ family, version, building: false, error: null, bytes: res.bytes.length });
    // remove the previous face once the new one is active
    if (old) setTimeout(() => document.fonts.delete(old), 500);
  } catch (e) {
    if (token !== buildToken) return;
    usePreviewFont.setState({ building: false, error: (e as Error).message });
  }
}

export function resetPreviewFont() {
  buildToken++;
  if (currentFace && typeof document !== "undefined") document.fonts.delete(currentFace);
  currentFace = null;
  usePreviewFont.setState({ family: null, building: false, error: null });
}
