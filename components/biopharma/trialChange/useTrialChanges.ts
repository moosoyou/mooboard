"use client";

import { useCallback, useEffect, useState } from "react";
import type { MaterialChange } from "@/lib/biopharma/trialDiff";
import { useSnapshotStore } from "./SnapshotStoreProvider";

/**
 * Read side of the feed/badge — lists material changes via the SnapshotStore
 * interface only (no storage impl import). `refreshKey` lets a caller re-query
 * after a detection pass completes.
 */
export function useTrialChanges(
  filter: { nctIds?: string[]; since?: string },
  refreshKey?: number,
): { changes: MaterialChange[]; loading: boolean; reload: () => void } {
  const store = useSnapshotStore();
  const [changes, setChanges] = useState<MaterialChange[]>([]);
  const [loading, setLoading] = useState(true);
  const filterKey = JSON.stringify(filter);

  const reload = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    store
      .listChanges(JSON.parse(filterKey))
      .then((rows) => {
        if (!cancelled) setChanges(rows);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [store, filterKey]);

  useEffect(() => reload(), [reload, refreshKey]);

  return { changes, loading, reload };
}
