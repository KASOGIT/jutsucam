import { readRecordings, type Recordings } from "../core/gesture";
import type { Plate, PlateBackend } from "../core/plateStore";

const STORE = "plates";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("vanishcam", 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(db: IDBDatabase, mode: IDBTransactionMode, op: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = op(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function idbPlateBackend(): PlateBackend {
  const db = open();
  return {
    get: async (key) => run<Plate | undefined>(await db, "readonly", (s) => s.get(key)),
    put: async (key, value) => void (await run(await db, "readwrite", (s) => s.put(value, key))),
  };
}

// Recorded gestures share the plate store under their own key.
export function idbGestureStore() {
  const db = open();
  return {
    load: async () => readRecordings(await run<unknown>(await db, "readonly", (s) => s.get("gestures"))),
    save: async (recordings: Recordings) => void (await run(await db, "readwrite", (s) => s.put(recordings, "gestures"))),
  };
}
