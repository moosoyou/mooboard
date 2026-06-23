import type { CatalystCalendarRow, CatalystCalendarStats } from "./catalystCalendarTypes";

export function catalystStats(rows: CatalystCalendarRow[], nowMs = Date.now()): CatalystCalendarStats {
  return {
    total: rows.length,
    next30: rows.filter((r) => r.timingStartMs != null && r.timingStartMs - nowMs <= 30 * 86400_000 && r.timingStartMs >= nowMs - 86400_000).length,
    next90: rows.filter((r) => r.timingStartMs != null && r.timingStartMs - nowMs <= 90 * 86400_000 && r.timingStartMs >= nowMs - 86400_000).length,
    highPriority: rows.filter((r) => r.priority === "high").length,
    calendarGrade: rows.filter((r) => r.sourceStatus === "calendar-grade").length,
    timingToVerify: rows.filter((r) => r.sourceStatus === "timing-to-verify").length,
    officialVerify: rows.filter((r) => r.sourceStatus === "official-verify").length,
  };
}
