import type { CatalystCalendarRow, CatalystCalendarStats } from "./catalystCalendarTypes";

const DAY_MS = 86400_000;

/**
 * Catalyst rows are day-granular, so "future" includes rows dated today in UTC.
 * This avoids showing yesterday/last-month completed events as Next while not
 * hiding a same-day event just because its normalized timestamp is 00:00Z.
 */
export function startOfUtcDayMs(nowMs = Date.now()): number {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

export function isForwardCalendarRow(row: CatalystCalendarRow, nowMs = Date.now()): boolean {
  return row.timingStartMs == null || row.timingStartMs >= startOfUtcDayMs(nowMs);
}

export function isForwardDatedCalendarRow(row: CatalystCalendarRow, nowMs = Date.now()): boolean {
  return row.timingStartMs != null && row.timingStartMs >= startOfUtcDayMs(nowMs);
}

export function filterForwardCalendarRows(rows: CatalystCalendarRow[], nowMs = Date.now()): CatalystCalendarRow[] {
  return rows.filter((row) => isForwardCalendarRow(row, nowMs));
}

export function catalystStats(rows: CatalystCalendarRow[], nowMs = Date.now()): CatalystCalendarStats {
  const forwardRows = filterForwardCalendarRows(rows, nowMs);
  return {
    total: forwardRows.length,
    next30: forwardRows.filter((r) => r.timingStartMs != null && r.timingStartMs - nowMs <= 30 * DAY_MS).length,
    next90: forwardRows.filter((r) => r.timingStartMs != null && r.timingStartMs - nowMs <= 90 * DAY_MS).length,
    highPriority: forwardRows.filter((r) => r.priority === "high").length,
    calendarGrade: forwardRows.filter((r) => r.sourceStatus === "calendar-grade").length,
    timingToVerify: forwardRows.filter((r) => r.sourceStatus === "timing-to-verify").length,
    officialVerify: forwardRows.filter((r) => r.sourceStatus === "official-verify").length,
  };
}
