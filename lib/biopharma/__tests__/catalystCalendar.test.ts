import { describe, expect, it } from "vitest";
import { catalystStats } from "../catalystCalendarStats";
import type { CatalystCalendarRow } from "../catalystCalendarTypes";

const NOW = Date.UTC(2026, 5, 24);

function row(partial: Partial<CatalystCalendarRow>): CatalystCalendarRow {
  return {
    id: partial.id ?? "row1",
    symbol: partial.symbol ?? "ABC",
    company: partial.company ?? "ABC Bio",
    asset: partial.asset ?? "Drug A",
    indication: partial.indication ?? "Oncology",
    phase: partial.phase ?? "Phase 3",
    eventType: partial.eventType ?? "clinical-readout",
    eventLabel: partial.eventLabel ?? "Primary completion / readout watch",
    timingLabel: partial.timingLabel ?? "Jul 10, 2026",
    timingStartMs: partial.timingStartMs ?? Date.UTC(2026, 6, 10),
    timingEndMs: partial.timingEndMs ?? Date.UTC(2026, 6, 10),
    priority: partial.priority ?? "high",
    sourceLane: partial.sourceLane ?? "clinicaltrials",
    sourceStatus: partial.sourceStatus ?? "calendar-grade",
    sourceName: partial.sourceName ?? "ClinicalTrials.gov",
    sourceUrl: partial.sourceUrl ?? "https://clinicaltrials.gov/study/NCT00000000",
    lastVerified: partial.lastVerified ?? NOW,
    evidence: partial.evidence ?? "Registry-stated primary completion date.",
    watchNext: partial.watchNext ?? "Track readout timing.",
    ...partial,
  };
}

describe("catalystCalendar", () => {
  it("counts calendar-grade public-data rows separately from verification rows", () => {
    const stats = catalystStats(
      [
        row({ id: "near", timingStartMs: NOW + 20 * 86400_000, sourceStatus: "calendar-grade" }),
        row({ id: "verify", timingStartMs: null, timingLabel: "Timing TBA", sourceStatus: "official-verify", priority: "medium" }),
      ],
      NOW,
    );

    expect(stats).toMatchObject({
      total: 2,
      next30: 1,
      next90: 1,
      highPriority: 1,
      calendarGrade: 1,
      timingToVerify: 0,
      officialVerify: 1,
    });
  });

  it("excludes past-dated rows from forward-window counts", () => {
    const stats = catalystStats(
      [
        row({ id: "past-amgen", timingStartMs: Date.UTC(2026, 4, 30), sourceStatus: "calendar-grade" }),
        row({ id: "future-regn", timingStartMs: NOW + 20 * 86400_000, sourceStatus: "calendar-grade" }),
      ],
      NOW,
    );

    expect(stats).toMatchObject({
      total: 1,
      next30: 1,
      next90: 1,
      calendarGrade: 1,
    });
  });
});
