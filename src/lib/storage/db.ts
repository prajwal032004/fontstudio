/**
 * Local persistence (IndexedDB via Dexie).
 *
 *  projects   full project documents
 *  meta       lightweight listing records (thumbnail, counts, dates)
 *  snapshots  rolling backups used to recover from corrupted/interrupted saves
 *
 * Every save writes the document, its metadata and (periodically) a snapshot
 * in a single read‑write transaction, so an interrupted save is rolled back
 * atomically and the previous version stays intact.
 */
import Dexie, { type Table } from "dexie";
import type { FontProject, ProjectMeta } from "@/types/font";
import { contoursToPathD } from "@/lib/svg-engine/path-data";
import { glyphByUnicode, glyphStatus, projectStats } from "@/lib/font-engine/project";
import { transformContour } from "@/lib/font-engine/geometry";
import { normalizeProject } from "@/lib/project-io/normalize";
import { draftIds, getDraft, isUntouched, putDraft, removeDraft } from "./drafts";
import { clearStudioSnapshot, loadStudioSnapshot } from "./studio-session";

export interface SnapshotRecord {
  id?: number;
  projectId: string;
  savedAt: number;
  data: FontProject;
}

class FontStudioDB extends Dexie {
  projects!: Table<FontProject, string>;
  meta!: Table<ProjectMeta, string>;
  snapshots!: Table<SnapshotRecord, number>;

  constructor() {
    super("font-studio");
    this.version(1).stores({
      projects: "id",
      meta: "id, updatedAt, familyName",
      snapshots: "++id, projectId, savedAt, [projectId+savedAt]",
    });
  }
}

let _db: FontStudioDB | null = null;
export function db(): FontStudioDB {
  if (typeof indexedDB === "undefined") throw new Error("IndexedDB is not available in this browser.");
  if (!_db) _db = new FontStudioDB();
  return _db;
}

const SNAPSHOT_INTERVAL = 2 * 60 * 1000;
const SNAPSHOTS_PER_PROJECT = 5;

export function buildThumbnail(p: FontProject): { d: string; viewBox: string } {
  const picks: number[] = [];
  for (const cp of [0x41, 0x61]) {
    const g = glyphByUnicode(p, cp);
    if (g && glyphStatus(g) !== "missing") picks.push(cp);
  }
  let glyphs = picks.map((cp) => glyphByUnicode(p, cp)!);
  if (glyphs.length === 0) {
    glyphs = p.glyphOrder
      .map((id) => p.glyphs[id])
      .filter((g) => g && g.id !== ".notdef" && g.contours.length > 0)
      .slice(0, 2);
  }
  const asc = Math.max(p.metrics.ascender, p.metrics.capHeight);
  const desc = p.metrics.descender;
  let x = 0;
  const parts: string[] = [];
  for (const g of glyphs) {
    // flip into y-down space for direct use in an <svg>
    const m: [number, number, number, number, number, number] = [1, 0, 0, -1, x, asc];
    parts.push(contoursToPathD(g.contours.map((c) => transformContour(c, m))));
    x += g.advanceWidth;
  }
  const width = Math.max(x, p.metrics.unitsPerEm * 0.6);
  return { d: parts.join(""), viewBox: `0 0 ${Math.round(width)} ${Math.round(asc - desc)}` };
}

export function buildMeta(p: FontProject, sizeBytes: number, isSample?: boolean): ProjectMeta {
  const stats = projectStats(p);
  const thumb = buildThumbnail(p);
  return {
    id: p.id,
    familyName: p.info.familyName,
    styleName: p.info.styleName,
    category: p.info.category,
    description: p.info.description,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    glyphCount: stats.total,
    completedCount: stats.complete,
    thumbnail: thumb.d,
    thumbnailViewBox: thumb.viewBox,
    sizeBytes,
    isSample,
  };
}

function approxSize(p: FontProject) {
  try {
    return new Blob([JSON.stringify(p)]).size;
  } catch {
    return 0;
  }
}

export async function saveProject(p: FontProject, opts: { isSample?: boolean; forceSnapshot?: boolean } = {}): Promise<ProjectMeta> {
  // a project nobody has worked on yet stays in this tab only
  if (isUntouched(p) && putDraft(p)) return buildMeta(p, 0, opts.isSample);
  const d = db();
  const size = approxSize(p);
  const existingMeta = await d.meta.get(p.id);
  const meta = buildMeta(p, size, opts.isSample ?? existingMeta?.isSample);
  await d.transaction("rw", d.projects, d.meta, d.snapshots, async () => {
    await d.projects.put(p);
    await d.meta.put(meta);
    const last = await d.snapshots.where("[projectId+savedAt]").between([p.id, Dexie.minKey], [p.id, Dexie.maxKey]).last();
    if (opts.forceSnapshot || !last || Date.now() - last.savedAt > SNAPSHOT_INTERVAL) {
      await d.snapshots.add({ projectId: p.id, savedAt: Date.now(), data: p });
      const all = await d.snapshots.where("projectId").equals(p.id).sortBy("savedAt");
      const excess = all.length - SNAPSHOTS_PER_PROJECT;
      if (excess > 0) await d.snapshots.bulkDelete(all.slice(0, excess).map((s) => s.id!));
    }
  });
  removeDraft(p.id);
  return meta;
}

export interface LoadResult {
  project: FontProject;
  recoveredFromSnapshot: boolean;
}

export async function loadProject(id: string): Promise<LoadResult | null> {
  const d = db();
  const raw = await d.projects.get(id);
  if (raw) {
    try {
      return { project: normalizeProject(raw), recoveredFromSnapshot: false };
    } catch (e) {
      console.warn("Project record is corrupt, trying snapshots", e);
    }
  }
  const snaps = await d.snapshots.where("projectId").equals(id).sortBy("savedAt");
  for (let i = snaps.length - 1; i >= 0; i--) {
    try {
      const project = normalizeProject(snaps[i].data);
      return { project, recoveredFromSnapshot: true };
    } catch {
      // try an older snapshot
    }
  }
  const draft = getDraft(id);
  return draft ? { project: normalizeProject(draft), recoveredFromSnapshot: false } : null;
}

/** Projects created in this tab that have not been worked on yet. */
export async function listDrafts(): Promise<ProjectMeta[]> {
  const metas: ProjectMeta[] = [];
  for (const id of draftIds()) {
    const r = await loadProject(id).catch(() => null);
    if (r) metas.push(buildMeta(r.project, 0));
  }
  return metas.sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Drafts with a handwriting sheet still being worked on in this tab. */
export async function listUnfinishedSheets(): Promise<ProjectMeta[]> {
  const drafts = await listDrafts();
  const snaps = await Promise.all(drafts.map((m) => loadStudioSnapshot(m.id)));
  return drafts.filter((_, i) => snaps[i]?.image);
}

/** Earlier versions stored every new project straight away; clear out the ones that were never used. */
async function dropIfUntouched(meta: ProjectMeta): Promise<boolean> {
  if (meta.thumbnail || meta.createdAt !== meta.updatedAt) return false;
  const p = await db().projects.get(meta.id);
  try {
    if (!p || !isUntouched(p)) return false;
  } catch {
    return false; // damaged record: leave it for snapshot recovery
  }
  // keep it reachable if its sheet is still being worked on in this tab
  if ((await loadStudioSnapshot(meta.id))?.image && !putDraft(p)) return false;
  await deleteRecords(meta.id);
  return true;
}

export async function listProjects(): Promise<ProjectMeta[]> {
  const d = db();
  const metas: ProjectMeta[] = [];
  for (const m of await d.meta.orderBy("updatedAt").reverse().toArray()) {
    if (!(await dropIfUntouched(m))) metas.push(m);
  }
  // repair listing records for projects that exist without meta
  const ids = new Set(metas.map((m) => m.id));
  const allIds = (await d.projects.toCollection().primaryKeys()) as string[];
  for (const id of allIds) {
    if (ids.has(id)) continue;
    const r = await loadProject(id);
    if (r) metas.push(await saveProject(r.project));
  }
  return metas.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteProject(id: string) {
  removeDraft(id);
  await clearStudioSnapshot(id);
  await deleteRecords(id);
}

async function deleteRecords(id: string) {
  const d = db();
  await d.transaction("rw", d.projects, d.meta, d.snapshots, async () => {
    await d.projects.delete(id);
    await d.meta.delete(id);
    await d.snapshots.where("projectId").equals(id).delete();
  });
}

export async function listSnapshots(projectId: string) {
  return db().snapshots.where("projectId").equals(projectId).reverse().sortBy("savedAt");
}

export async function clearAllData() {
  draftIds().forEach(removeDraft);
  const d = db();
  await d.transaction("rw", d.projects, d.meta, d.snapshots, async () => {
    await d.projects.clear();
    await d.meta.clear();
    await d.snapshots.clear();
  });
}

export async function storageEstimate(): Promise<{ usage: number; quota: number; persisted: boolean } | null> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) return null;
  const est = await navigator.storage.estimate();
  const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
  return { usage: est.usage ?? 0, quota: est.quota ?? 0, persisted };
}

export async function requestPersistence(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) return false;
  return navigator.storage.persist();
}
