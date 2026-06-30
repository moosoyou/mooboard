"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toTrialSnapshot } from "@/lib/biopharma/trialSnapshot";
import { diffTrial } from "@/lib/biopharma/trialDiff";
import type { TrialDetail } from "@/lib/biopharma/trialDetail";
import type { SnapshotStore } from "@/lib/biopharma/snapshotStore";
import { useSnapshotStore } from "./SnapshotStoreProvider";
import { recordDetectionOutcome } from "./detectionMeta";

/** Stamps pre-filter. Returns null on a genuine failure (offline / non-200 / API
 * error) so the caller can record an honest "couldn't check" instead of treating
 * it as an empty result and falsely reporting all-clear. A 200 with no matches is
 * a real `{}` (success), distinct from null. */
async function fetchStamps(ids: string[]): Promise<Record<string, string | null> | null> {
  try {
    const res = await fetch(`/api/biopharma/trial-stamps?nct=${encodeURIComponent(ids.join(","))}`);
    if (!res.ok) return null;
    const d = await res.json();
    return (d?.stamps as Record<string, string | null>) ?? {};
  } catch {
    return null;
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

type PassResult = "ok" | "fetch-failed" | "cancelled";

/**
 * One detection pass over the given NCT ids: pre-filter by lastUpdatePostDate
 * (deep-fetch only trials whose stamp advanced past the stored snapshot), fetch
 * detail via the existing trialDetail path, map → snapshot, diff against stored,
 * appendChanges, then putSnapshot. Pure logic (`diffTrial`, `toTrialSnapshot`) +
 * the store interface only — no IndexedDB import. `shouldCancel` lets a superseded
 * pass bail between awaits. If the pre-filter fetch fails we abort WITHOUT blindly
 * deep-fetching everything, and report "fetch-failed".
 */
async function runDetectionPass(
  ids: string[],
  store: SnapshotStore,
  shouldCancel: () => boolean,
): Promise<PassResult> {
  const stamps = await fetchStamps(ids);
  if (stamps === null) return "fetch-failed";
  for (const id of ids) {
    if (shouldCancel()) return "cancelled";
    const stored = await store.getSnapshot(id);
    const stamp = stamps[id] ?? null;
    // Deep-fetch only when we've never snapshotted it, or the registry's own
    // stamp advanced past what we stored.
    const advanced = !stored || (stamp != null && stamp > stored.lastUpdatePostDate);
    if (!advanced) continue;

    const detail = await fetchDetail(id);
    const snapshot = toTrialSnapshot(detail, new Date().toISOString());
    if (!snapshot) continue;

    // Re-check right before writing: if a newer pass superseded us between the
    // getSnapshot read and here, bail so we don't diff a now-stale `stored` and
    // append a duplicate change the winning pass will also append.
    if (shouldCancel()) return "cancelled";
    if (stored) {
      const changes = diffTrial(stored, snapshot);
      if (changes.length) await store.appendChanges(changes);
    }
    await store.putSnapshot(snapshot);
  }
  return "ok";
}

/**
 * Detect-on-view + manual recheck for the pinned set.
 *
 * - `auto` (default true): runs one pass per distinct pinned set per mount, as
 *   before — this is the Biopharma panel's behavior.
 * - `recheck()`: forces a fresh pass on demand (fixes "detect-once-per-mount"
 *   staleness, and lets the home tile trigger a pass WITHOUT auto-running on
 *   mount — pass `{ auto: false }` there so opening the home wall never fires
 *   CT.gov requests).
 *
 * Every completed pass records its outcome (ok / fetch-failed) to the detection
 * meta so any surface can show honest freshness/failure states. A new pass
 * supersedes an in-flight one (latest pinned set / latest recheck wins).
 */
export function useTrialChangeDetection(
  nctIds: string[],
  opts: { auto?: boolean } = {},
): { detecting: boolean; ranAt: number; recheck: () => void } {
  const { auto = true } = opts;
  const store = useSnapshotStore();
  const [detecting, setDetecting] = useState(false);
  const [ranAt, setRanAt] = useState(0);
  const key = [...new Set(nctIds)].sort().join(",");

  const ranKey = useRef<string>(""); // last auto-run key (one auto pass per set per mount)
  const seq = useRef(0); // bumped per pass; a pass whose seq is stale was superseded
  const latestKey = useRef(key);
  latestKey.current = key;
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);

  const run = useCallback(async () => {
    if (!key) {
      setRanAt(Date.now());
      return;
    }
    const myKey = key;
    const mySeq = ++seq.current;
    const shouldCancel = () => mySeq !== seq.current || latestKey.current !== myKey;
    setDetecting(true);
    let result: PassResult = "ok";
    try {
      result = await runDetectionPass(myKey.split(","), store, shouldCancel);
    } catch {
      result = "fetch-failed";
    }
    // If a NEWER pass has started, it owns the UI + meta — defer to it entirely.
    if (mySeq !== seq.current) return;
    // This pass is the latest. Record the outcome only if it actually completed
    // (a key change can cancel it with no successor — don't bank a half-result).
    if (result !== "cancelled") recordDetectionOutcome(result, new Date().toISOString());
    // Always clear the in-flight flag for the latest pass (even when cancelled by
    // a key change), so the "checking…" button can never stick. Skip the state
    // writes if we've unmounted.
    if (!alive.current) return;
    setDetecting(false);
    setRanAt(Date.now());
  }, [key, store]);

  // Auto detect-on-view: one pass per distinct pinned set per mount.
  useEffect(() => {
    if (!auto) return;
    if (!key) {
      setRanAt(Date.now());
      return;
    }
    if (ranKey.current === key) return;
    ranKey.current = key;
    void run();
  }, [auto, key, run]);

  // Manual recheck: always force a fresh pass (even for an unchanged set), and
  // mark this set as auto-run so the effect won't double-fire.
  const recheck = useCallback(() => {
    ranKey.current = key;
    void run();
  }, [key, run]);

  return { detecting, ranAt, recheck };
}
