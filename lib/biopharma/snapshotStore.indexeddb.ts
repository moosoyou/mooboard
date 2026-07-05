import type { SnapshotStore } from "./snapshotStore";
import type { TrialSnapshot } from "./trialSnapshot";
import type { MaterialChange } from "./trialDiff";

/**
 * IndexedDB implementation of SnapshotStore — a new, separate client store
 * (`mooboard.trialChanges`), independent of the existing `mooboard.*.v1`
 * localStorage config. This is the ONLY concrete storage impl; everything else
 * goes through the `SnapshotStore` interface, so it can be replaced wholesale.
 */
const DB_NAME = "mooboard.trialChanges";
const DB_VERSION = 1;
const SNAPSHOTS = "snapshots";
const CHANGES = "changes";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SNAPSHOTS)) {
        db.createObjectStore(SNAPSHOTS, { keyPath: "nctId" });
      }
      if (!db.objectStoreNames.contains(CHANGES)) {
        const changes = db.createObjectStore(CHANGES, { keyPath: "id", autoIncrement: true });
        changes.createIndex("nctId", "nctId", { unique: false });
        changes.createIndex("detectedAt", "detectedAt", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * One-shot availability probe for the IndexedDB-backed store. Resolves true when
 * the DB opens (reusing the canonical opener, so it never creates a store-less
 * version), false on SSR / private-mode / blocked storage. Never throws. The
 * client provider uses this so surfaces can distinguish a genuine "all clear"
 * from "couldn't check because storage is unavailable". Read-only health signal
 * — it does not touch the SnapshotStore interface or any other impl.
 */
export async function isIndexedDbAvailable(): Promise<boolean> {
  try {
    const db = await openDb();
    db.close();
    return true;
  } catch {
    return false;
  }
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export function createIndexedDbSnapshotStore(): SnapshotStore {
  // A single lazily-opened connection, reused across calls.
  let dbPromise: Promise<IDBDatabase> | null = null;
  const db = () => (dbPromise ??= openDb());

  return {
    async getSnapshot(nctId) {
      try {
        const conn = await db();
        const tx = conn.transaction(SNAPSHOTS, "readonly");
        const value = await reqToPromise<TrialSnapshot | undefined>(tx.objectStore(SNAPSHOTS).get(nctId));
        return value ?? null;
      } catch {
        return null; // store unavailable (e.g. SSR / private mode) — degrade quietly
      }
    },

    async putSnapshot(s) {
      try {
        const conn = await db();
        const tx = conn.transaction(SNAPSHOTS, "readwrite");
        tx.objectStore(SNAPSHOTS).put(s);
        await txDone(tx);
      } catch {
        /* no-op when the store is unavailable */
      }
    },

    async appendChanges(changes) {
      if (!changes.length) return;
      try {
        const conn = await db();
        const tx = conn.transaction(CHANGES, "readwrite");
        const store = tx.objectStore(CHANGES);
        for (const c of changes) store.add(c);
        await txDone(tx);
      } catch {
        /* no-op */
      }
    },

    async listChanges(filter) {
      try {
        const conn = await db();
        const tx = conn.transaction(CHANGES, "readonly");
        const all = (await reqToPromise<MaterialChange[]>(tx.objectStore(CHANGES).getAll())) ?? [];
        const idSet = filter.nctIds?.length ? new Set(filter.nctIds) : null;
        const sevSet = filter.severities?.length ? new Set(filter.severities) : null;
        const sorted = all
          .filter(
            (c) =>
              (!idSet || idSet.has(c.nctId)) &&
              (!sevSet || sevSet.has(c.severity)) &&
              (!filter.since || c.detectedAt >= filter.since) &&
              (!filter.until || c.detectedAt < filter.until),
          )
          .sort((a, b) => (a.detectedAt < b.detectedAt ? 1 : a.detectedAt > b.detectedAt ? -1 : 0));
        return filter.limit != null ? sorted.slice(0, filter.limit) : sorted;
      } catch {
        return [];
      }
    },

    async getEarliestChangeDate() {
      try {
        const conn = await db();
        const tx = conn.transaction(CHANGES, "readonly");
        const all = (await reqToPromise<MaterialChange[]>(tx.objectStore(CHANGES).getAll())) ?? [];
        if (!all.length) return null;
        return all.reduce((min, c) => (c.detectedAt < min ? c.detectedAt : min), all[0].detectedAt);
      } catch {
        return null;
      }
    },
  };
}
