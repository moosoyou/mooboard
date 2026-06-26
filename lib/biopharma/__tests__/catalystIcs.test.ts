import { describe, it, expect } from "vitest";
import { rowsToIcs } from "../catalystIcs";
import type { CatalystCalendarRow } from "../catalystCalendarTypes";

const NOW = Date.parse("2026-06-24T12:00:00Z");

function row(overrides: Partial<CatalystCalendarRow> = {}): CatalystCalendarRow {
  return {
    id: "seed:LLY:pdufa:2026-08-15",
    symbol: "LLY",
    company: "Eli Lilly",
    asset: "tirzepatide",
    indication: "HFpEF",
    phase: "Phase 3",
    eventType: "pdufa",
    eventLabel: "PDUFA target action date",
    timingLabel: "Aug 15, 2026",
    timingStartMs: Date.parse("2026-08-15T00:00:00Z"),
    timingEndMs: Date.parse("2026-08-15T00:00:00Z"),
    priority: "high",
    sourceLane: "fda-ema-sec",
    sourceStatus: "calendar-grade",
    sourceName: "Company IR",
    sourceUrl: "https://example.com/ir",
    lastVerified: NOW,
    evidence: "Transcribed from IR release; one, two.",
    watchNext: "Watch for FDA action.",
    ...overrides,
  };
}

describe("rowsToIcs", () => {
  it("wraps events in a valid VCALENDAR envelope", () => {
    const ics = rowsToIcs([row()], NOW);
    expect(ics.startsWith("BEGIN:VCALENDAR")).toBe(true);
    expect(ics.trimEnd().endsWith("END:VCALENDAR")).toBe(true);
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("END:VEVENT");
    expect(ics.split("\r\n").length).toBeGreaterThan(1); // CRLF line endings
  });

  it("emits an all-day DTSTART date for the event", () => {
    const ics = rowsToIcs([row()], NOW);
    expect(ics).toContain("DTSTART;VALUE=DATE:20260815");
  });

  it("escapes commas and semicolons in text per RFC 5545", () => {
    const ics = rowsToIcs([row({ evidence: "a, b; c" })], NOW);
    expect(ics).toContain("a\\, b\\; c");
  });

  it("skips undated (TBA) rows", () => {
    const ics = rowsToIcs([row({ timingStartMs: null, timingEndMs: null })], NOW);
    expect(ics).not.toContain("BEGIN:VEVENT");
  });

  it("uses the row id as a stable UID", () => {
    const ics = rowsToIcs([row()], NOW);
    expect(ics).toContain("UID:seed:LLY:pdufa:2026-08-15@mooboard");
  });
});
