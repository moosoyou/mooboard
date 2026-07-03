import type { MaterialChange } from "./trialDiff";

/**
 * Merge the two independent change sources — the per-browser IndexedDB feed
 * (detect-on-view) and the Supabase-banked backfill (the cron) — into one list.
 *
 * Pure: no React, no I/O. Dedup key is (nctId, field, kind, prev, next) and
 * deliberately EXCLUDES detectedAt, because the same logical change is often
 * stamped at different times by the local detector vs the cron. On a collision
 * we keep the EARLIEST detectedAt: the cron usually banked the change before the
 * user pinned it, so its earlier timestamp is the honest "first seen". Result is
 * sorted newest-first by the kept detectedAt, matching the store/feed ordering.
 */

/** JSON-encoded so null is distinct from "" and 5 is distinct from "5". */
function changeKey(c: MaterialChange): string {
  return JSON.stringify([c.nctId, c.field, c.kind, c.prev, c.next]);
}

export function mergeChanges(local: MaterialChange[], remote: MaterialChange[]): MaterialChange[] {
  const byKey = new Map<string, MaterialChange>();
  for (const c of [...local, ...remote]) {
    const k = changeKey(c);
    const existing = byKey.get(k);
    // No collision → take it. Collision → keep whichever was detected earlier
    // (ISO timestamps compare lexicographically = chronologically).
    if (!existing || c.detectedAt < existing.detectedAt) byKey.set(k, c);
  }
  return [...byKey.values()].sort((a, b) =>
    a.detectedAt < b.detectedAt ? 1 : a.detectedAt > b.detectedAt ? -1 : 0,
  );
}
