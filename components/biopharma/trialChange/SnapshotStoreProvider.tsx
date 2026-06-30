"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { SnapshotStore } from "@/lib/biopharma/snapshotStore";
import { createIndexedDbSnapshotStore, isIndexedDbAvailable } from "@/lib/biopharma/snapshotStore.indexeddb";

/**
 * Dependency-injection seam for the trial change-detector. This is the ONE place
 * that knows about the concrete IndexedDB store; the detector hooks and the
 * feed/badge consume `useSnapshotStore()` (the interface) and import nothing from
 * the impl. Swapping to a server-backed store = change only this file.
 *
 * Also exposes a reactive availability flag (`useSnapshotStoreReady`) so surfaces
 * can tell a genuine "all clear" apart from "couldn't check" when IndexedDB is
 * blocked (private mode / SSR). Availability is a read-only health signal — it
 * does not change the SnapshotStore interface.
 */
const SnapshotStoreContext = createContext<SnapshotStore | null>(null);
/** null = probing, true = IndexedDB usable, false = unavailable (SSR/private/blocked). */
const StoreReadyContext = createContext<boolean | null>(null);

export function SnapshotStoreProvider({ children }: { children: ReactNode }) {
  const ref = useRef<SnapshotStore | null>(null);
  if (!ref.current) ref.current = createIndexedDbSnapshotStore();

  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    isIndexedDbAvailable().then((ok) => {
      if (alive) setReady(ok);
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <SnapshotStoreContext.Provider value={ref.current}>
      <StoreReadyContext.Provider value={ready}>{children}</StoreReadyContext.Provider>
    </SnapshotStoreContext.Provider>
  );
}

export function useSnapshotStore(): SnapshotStore {
  const store = useContext(SnapshotStoreContext);
  if (!store) throw new Error("useSnapshotStore must be used within a SnapshotStoreProvider");
  return store;
}

/**
 * Reactive IndexedDB availability: `null` while the one-shot probe is in flight,
 * `false` when the store can't persist (private mode / blocked / SSR), `true`
 * when it's usable. Surfaces use `false` to show "couldn't check" rather than a
 * false all-clear. Returns `null` outside a provider (treated as "unknown").
 */
export function useSnapshotStoreReady(): boolean | null {
  return useContext(StoreReadyContext);
}
