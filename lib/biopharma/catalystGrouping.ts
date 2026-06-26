import type { CatalystCalendarRow } from "./catalystCalendarTypes";

/**
 * Time horizons for the catalyst agenda. A forward calendar reads best grouped
 * by "how soon", not as one flat table. `tba` collects rows with no pinned date.
 */
export type CatalystHorizon = "this-week" | "next-30d" | "next-90d" | "later" | "tba";

export const HORIZON_ORDER: CatalystHorizon[] = ["this-week", "next-30d", "next-90d", "later", "tba"];

export const HORIZON_LABELS: Record<CatalystHorizon, string> = {
  "this-week": "This week",
  "next-30d": "Next 30 days",
  "next-90d": "31–90 days",
  later: "Later",
  tba: "Timing TBA",
};

const WEEK_MS = 7 * 86400_000;
const D30_MS = 30 * 86400_000;
const D90_MS = 90 * 86400_000;
const GRACE_MS = 86400_000; // a row that passed within the last day still counts as "this week"

export function horizonFor(row: CatalystCalendarRow, nowMs = Date.now()): CatalystHorizon {
  if (row.timingStartMs == null) return "tba";
  const delta = row.timingStartMs - nowMs;
  if (delta < -GRACE_MS) return "later"; // stale dated rows sort last rather than masquerading as soon
  if (delta <= WEEK_MS) return "this-week";
  if (delta <= D30_MS) return "next-30d";
  if (delta <= D90_MS) return "next-90d";
  return "later";
}

export interface CatalystHorizonGroup {
  horizon: CatalystHorizon;
  label: string;
  rows: CatalystCalendarRow[];
}

/**
 * Buckets rows into horizons in calendar order, preserving each row's incoming
 * sort within a bucket (caller sorts by date first). Empty buckets are omitted.
 */
export function groupByHorizon(rows: CatalystCalendarRow[], nowMs = Date.now()): CatalystHorizonGroup[] {
  const buckets = new Map<CatalystHorizon, CatalystCalendarRow[]>();
  for (const row of rows) {
    const h = horizonFor(row, nowMs);
    const arr = buckets.get(h) ?? [];
    arr.push(row);
    buckets.set(h, arr);
  }
  return HORIZON_ORDER.flatMap((horizon) => {
    const bucketRows = buckets.get(horizon);
    if (!bucketRows || bucketRows.length === 0) return [];
    return [{ horizon, label: HORIZON_LABELS[horizon], rows: bucketRows }];
  });
}
