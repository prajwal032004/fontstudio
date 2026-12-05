/**
 * Per-tab session storage for the handwriting studio.
 *
 * The studio's in-progress state (uploaded sheet, clean-up settings, detected
 * boxes, typed letters, per-letter edits, current step) is kept in IndexedDB
 * so it survives page changes, Back/Forward and refreshes. Snapshots belong to
 * the current browser-tab session: closing the tab ends the session and old
 * snapshots are purged the next time the studio opens.
 */

const DB_NAME = "font-studio-session";
const STORE = "handwriting";
const SESSION_KEY = "font-studio:session-id";

export interface StudioSnapshot<T = unknown> {
  projectId: string;
  sessionId: string;
  savedAt: number;
  image: Blob | null;
  fileName: string;
  state: T;
}

function sessionId(): string {
  try {
    let id = sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return "default";
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "projectId" });
    };
    req.onsuccess = () => {
      const db = req.result;
      // drop snapshots left over from earlier (closed) sessions
      const sid = sessionId();
      const tx = db.transaction(STORE, "readwrite");
      const cur = tx.objectStore(STORE).openCursor();
      cur.onsuccess = () => {
        const c = cur.result;
        if (!c) return;
        if ((c.value as StudioSnapshot).sessionId !== sid) c.delete();
        c.continue();
      };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
  dbPromise.catch(() => (dbPromise = null));
  return dbPromise;
}

export async function loadStudioSnapshot<T>(projectId: string): Promise<StudioSnapshot<T> | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).get(projectId);
      req.onsuccess = () => {
        const v = req.result as StudioSnapshot<T> | undefined;
        resolve(v && v.sessionId === sessionId() ? v : null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function saveStudioSnapshot<T>(projectId: string, data: { image: Blob | null; fileName: string; state: T }): Promise<void> {
  try {
    const db = await openDb();
    const snap: StudioSnapshot<T> = { projectId, sessionId: sessionId(), savedAt: Date.now(), ...data };
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(snap);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    /* storage unavailable: the studio still works, it just won't restore */
  }
}

export async function clearStudioSnapshot(projectId: string): Promise<void> {
  try {
    const db = await openDb();
    db.transaction(STORE, "readwrite").objectStore(STORE).delete(projectId);
  } catch {
    /* ignore */
  }
}
