"use client";

import { createContext, useContext, useRef, type ReactNode } from "react";
import type { SnapshotStore } from "@/lib/biopharma/snapshotStore";
import { createIndexedDbSnapshotStore } from "@/lib/biopharma/snapshotStore.indexeddb";

/**
 * Dependency-injection seam for the trial change-detector. This is the ONE place
 * that knows about the concrete IndexedDB store; the detector hooks and the
 * feed/badge consume `useSnapshotStore()` (the interface) and import nothing from
 * the impl. Swapping to a server-backed store = change only this file.
 */
const SnapshotStoreContext = createContext<SnapshotStore | null>(null);

export function SnapshotStoreProvider({ children }: { children: ReactNode }) {
  const ref = useRef<SnapshotStore | null>(null);
  if (!ref.current) ref.current = createIndexedDbSnapshotStore();
  return <SnapshotStoreContext.Provider value={ref.current}>{children}</SnapshotStoreContext.Provider>;
}

export function useSnapshotStore(): SnapshotStore {
  const store = useContext(SnapshotStoreContext);
  if (!store) throw new Error("useSnapshotStore must be used within a SnapshotStoreProvider");
  return store;
}
