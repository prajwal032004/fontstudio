/**
 * Projects that were created but never worked on.
 *
 * They live in sessionStorage, so they survive page changes and a refresh in
 * this tab and disappear when it closes. `saveProject` moves a project into
 * the real database on its first change.
 */
import type { FontProject } from "@/types/font";
import { defaultMetrics } from "@/lib/font-engine/project";

const PREFIX = "font-studio:draft:";

/** True while nothing has been drawn, imported or changed. Every edit moves `updatedAt` past `createdAt`. */
export function isUntouched(p: FontProject): boolean {
  if (p.updatedAt !== p.createdAt || p.kerning.length || p.imports.length) return false;
  if (Object.values(p.glyphs).some((g) => g.id !== ".notdef" && (g.contours.length > 0 || g.edited || g.background))) return false;
  // a copy of an edited project gets fresh dates, so compare its metrics too
  const base = defaultMetrics(p.metrics.unitsPerEm, p.info.category);
  return (Object.keys(base) as (keyof typeof base)[]).every((k) => p.metrics[k] === base[k]);
}

/** Returns false when the browser refuses (storage blocked or full). */
export function putDraft(p: FontProject): boolean {
  try {
    sessionStorage.setItem(PREFIX + p.id, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}

export function getDraft(id: string): unknown {
  try {
    const raw = sessionStorage.getItem(PREFIX + id);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function removeDraft(id: string) {
  try {
    sessionStorage.removeItem(PREFIX + id);
  } catch {
    /* storage blocked: nothing was stored */
  }
}

export function draftIds(): string[] {
  try {
    return Object.keys(sessionStorage)
      .filter((k) => k.startsWith(PREFIX))
      .map((k) => k.slice(PREFIX.length));
  } catch {
    return [];
  }
}
