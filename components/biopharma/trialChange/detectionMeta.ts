"use client";

import { useEffect, useState } from "react";

/**
 * Durable record of the LAST detection pass, kept in localStorage so any surface
 * — including the home cockpit, which never runs detection itself — can tell the
 * honest states apart: a genuine "all clear" (recent successful check, no
 * changes) vs. "couldn't check" (the pass failed) vs. "stale" (last good check
 * is old). The detection hook writes it; surfaces read it. Tiny, client-only,
 * separate from the SnapshotStore (so the shared interface / server store are
 * untouched) and from the pinned-trials config key.
 */
const META_KEY = "mooboard.biopharma.trialChangeMeta.v1";

/** "ok" = the pass ran end to end (pre-filter fetched, store reachable);
 *  "fetch-failed" = the registry pre-filter couldn't be fetched (offline / API). */
export type DetectionOutcome = "ok" | "fetch-failed";

export interface DetectionMeta {
  /** ISO of the most recent detection attempt (success or failure), or null. */
  lastAttemptAt: string | null;
  /** Outcome of the most recent attempt, or null if none has run on this device. */
  lastOutcome: DetectionOutcome | null;
  /** ISO of the most recent attempt that completed without a fetch failure —
   *  the basis for the "checked Xm ago" freshness cue. */
  lastSuccessAt: string | null;
}

const EMPTY: DetectionMeta = { lastAttemptAt: null, lastOutcome: null, lastSuccessAt: null };

export function readDetectionMeta(): DetectionMeta {
  if (typeof window === "undefined") return EMPTY;
  try {
    const v = JSON.parse(localStorage.getItem(META_KEY) || "null");
    if (!v || typeof v !== "object") return EMPTY;
    return {
      lastAttemptAt: typeof v.lastAttemptAt === "string" ? v.lastAttemptAt : null,
      lastOutcome: v.lastOutcome === "ok" || v.lastOutcome === "fetch-failed" ? v.lastOutcome : null,
      lastSuccessAt: typeof v.lastSuccessAt === "string" ? v.lastSuccessAt : null,
    };
  } catch {
    return EMPTY;
  }
}

/**
 * Record one detection attempt. `lastSuccessAt` only advances on an "ok" pass, so
 * a later failure never overwrites the freshness anchor — a surface can show
 * "couldn't check (last good check 3h ago)" rather than losing the good time.
 */
export function recordDetectionOutcome(outcome: DetectionOutcome, atIso: string): void {
  if (typeof window === "undefined") return;
  const prev = readDetectionMeta();
  const next: DetectionMeta = {
    lastAttemptAt: atIso,
    lastOutcome: outcome,
    lastSuccessAt: outcome === "ok" ? atIso : prev.lastSuccessAt,
  };
  try {
    localStorage.setItem(META_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable — meta is best-effort, never throws into a pass */
  }
}

/**
 * Reactive read of the detection meta. Re-reads on window focus + cross-tab
 * `storage` events (mirrors usePinnedTrials), and whenever `refreshKey` changes —
 * which lets the SAME tab refresh after a local detection pass completes (storage
 * events don't fire in the originating tab).
 */
export function useDetectionMeta(refreshKey?: number): DetectionMeta {
  const [meta, setMeta] = useState<DetectionMeta>(EMPTY);
  useEffect(() => {
    setMeta(readDetectionMeta());
    const refresh = () => setMeta(readDetectionMeta());
    const onStorage = (e: StorageEvent) => {
      if (e.key === META_KEY) refresh();
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  useEffect(() => {
    setMeta(readDetectionMeta());
  }, [refreshKey]);
  return meta;
}
