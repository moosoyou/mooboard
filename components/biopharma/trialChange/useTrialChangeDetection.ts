"use client";

import { useEffect, useRef, useState } from "react";
import { toTrialSnapshot } from "@/lib/biopharma/trialSnapshot";
import { diffTrial } from "@/lib/biopharma/trialDiff";
import type { TrialDetail } from "@/lib/biopharma/trialDetail";
import { useSnapshotStore } from "./SnapshotStoreProvider";

async function fetchStamps(ids: string[]): Promise<Record<string, string | null>> {
  try {
    const d = await fetch(`/api/biopharma/trial-stamps?nct=${encodeURIComponent(ids.join(","))}`).then((r) => r.json());
    return (d?.stamps as Record<string, string | null>) ?? {};
  } catch {
    return {};
  }
}

async function fetchDetail(nct: string): Promise<TrialDetail | null> {
  try {
    const d = await fetch(`/api/biopharma/trial?nct=${encodeURIComponent(nct)}`).then((r) => r.json());
    return (d?.trial as TrialDetail) ?? null;
  } catch {
    return null;
  }
}

/**
 * Detect-on-view: for the pinned NCT ids, pre-filter by lastUpdatePostDate (only
 * deep-fetch trials whose stamp advanced past the stored snapshot), fetch detail
 * via the existing trialDetail path, map → snapshot, diff against stored,
 * appendChanges, then putSnapshot. Pure logic (`diffTrial`, `toTrialSnapshot`)
 * and the store interface only — no IndexedDB import here.
 */
export function useTrialChangeDetection(nctIds: string[]): { detecting: boolean; ranAt: number } {
  const store = useSnapshotStore();
  const [detecting, setDetecting] = useState(false);
  const [ranAt, setRanAt] = useState(0);
  const key = [...new Set(nctIds)].sort().join(",");
  const ran = useRef<string>("");

  useEffect(() => {
    if (!key) {
      setRanAt(Date.now());
      return;
    }
    if (ran.current === key) return; // one detection pass per pinned set, per view
    ran.current = key;
    let cancelled = false;

    (async () => {
      setDetecting(true);
      try {
        const ids = key.split(",");
        const stamps = await fetchStamps(ids);
        for (const id of ids) {
          if (cancelled) return;
          const stored = await store.getSnapshot(id);
          const stamp = stamps[id] ?? null;
          // Deep-fetch only when we've never snapshotted it, or the registry's
          // own stamp advanced past what we stored.
          const advanced = !stored || (stamp != null && stamp > stored.lastUpdatePostDate);
          if (!advanced) continue;

          const detail = await fetchDetail(id);
          const snapshot = toTrialSnapshot(detail, new Date().toISOString());
          if (!snapshot) continue;

          if (stored) {
            const changes = diffTrial(stored, snapshot);
            if (changes.length) await store.appendChanges(changes);
          }
          await store.putSnapshot(snapshot);
        }
      } finally {
        if (!cancelled) {
          setDetecting(false);
          setRanAt(Date.now());
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [key, store]);

  return { detecting, ranAt };
}
