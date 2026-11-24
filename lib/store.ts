"use client";

/**
 * IndexedDB, wrapped in promises. Browser-only.
 *
 * History outgrew localStorage for two reasons. The budget: localStorage is a
 * ~5MB origin-wide string quota, which is why the old version capped at 12
 * entries and kept no photo. And the shape: solutions are deeply nested
 * objects, so every read was a full `JSON.parse` of the entire archive.
 *
 * IndexedDB stores structured values directly, is measured in hundreds of MB,
 * and indexes by timestamp — so the list page reads newest-first off a cursor
 * instead of parsing and sorting everything.
 *
 * Every call degrades to a no-op rather than throwing. Firefox private windows
 * block IndexedDB outright, and losing history must never cost a student the
 * solution in front of them.
 */

const DB_NAME = "dsolve";
const DB_VERSION = 1;
export const STORE = "solves";
const BY_AT = "by_at";

let dbPromise: Promise<IDBDatabase | null> | null = null;

function open(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);

    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch {
      return resolve(null);
    }

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex(BY_AT, "at");
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // A newer tab running a later schema version will ask us to let go.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });

  return dbPromise;
}

/** True when this browser will actually keep anything we save. */
export async function storageAvailable(): Promise<boolean> {
  return (await open()) !== null;
}

function run<T>(
  mode: IDBTransactionMode,
  body: (store: IDBObjectStore) => IDBRequest<T> | null,
): Promise<T | null> {
  return open().then(
    (db) =>
      new Promise<T | null>((resolve) => {
        if (!db) return resolve(null);
        let tx: IDBTransaction;
        try {
          tx = db.transaction(STORE, mode);
        } catch {
          return resolve(null);
        }
        const req = body(tx.objectStore(STORE));
        // Resolve on transaction completion, not request success: for writes,
        // success fires before the data is durable.
        tx.oncomplete = () => resolve((req?.result ?? null) as T | null);
        tx.onerror = () => resolve(null);
        tx.onabort = () => resolve(null);
      }),
  );
}

export function put<T>(value: T): Promise<unknown> {
  return run("readwrite", (s) => s.put(value) as IDBRequest<unknown>);
}

export function get<T>(id: string): Promise<T | null> {
  return run<T>("readonly", (s) => s.get(id) as IDBRequest<T>);
}

export function del(id: string): Promise<unknown> {
  return run("readwrite", (s) => s.delete(id) as unknown as IDBRequest<unknown>);
}

export function clear(): Promise<unknown> {
  return run("readwrite", (s) => s.clear() as unknown as IDBRequest<unknown>);
}

export function count(): Promise<number> {
  return run<number>("readonly", (s) => s.count()).then((n) => n ?? 0);
}

/** Newest first, off the timestamp index. `limit` of 0 means everything. */
export function listByAtDesc<T>(limit = 0): Promise<T[]> {
  return open().then(
    (db) =>
      new Promise<T[]>((resolve) => {
        if (!db) return resolve([]);
        const out: T[] = [];
        let tx: IDBTransaction;
        try {
          tx = db.transaction(STORE, "readonly");
        } catch {
          return resolve([]);
        }
        const cursorReq = tx.objectStore(STORE).index(BY_AT).openCursor(null, "prev");
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          out.push(cursor.value as T);
          if (limit > 0 && out.length >= limit) return;
          cursor.continue();
        };
        tx.oncomplete = () => resolve(out);
        tx.onerror = () => resolve(out);
        tx.onabort = () => resolve(out);
      }),
  );
}

/** Rough bytes used by this origin, for the honest line on the history page. */
export async function usage(): Promise<number | null> {
  try {
    const est = await navigator.storage?.estimate?.();
    return typeof est?.usage === "number" ? est.usage : null;
  } catch {
    return null;
  }
}
