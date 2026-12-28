import { readRecordings, type Recordings } from "../core/gesture";
import type { Plate, PlateBackend } from "../core/plateStore";

const STORE = "plates";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("jutsucam", 1);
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
    // Read and written in one transaction, so two changes at once (a recording and a delete, or two call
    // tabs) both land. Resolves with what is stored.
    update: async (change: (stored: Recordings) => Recordings): Promise<Recordings> => {
      const tx = (await db).transaction(STORE, "readwrite");
      return new Promise((resolve, reject) => {
        const store = tx.objectStore(STORE);
        const read = store.get("gestures");
        let next: Recordings;
        read.onsuccess = () => {
          next = change(readRecordings(read.result));
          store.put(next, "gestures");
        };
        tx.oncomplete = () => resolve(next);
        tx.onabort = () => reject(tx.error);
      });
    },
  };
}
