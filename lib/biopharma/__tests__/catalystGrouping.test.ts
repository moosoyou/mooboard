import { describe, it, expect } from "vitest";
import {
  HORIZON_ORDER,
  groupByHorizon,
  horizonFor,
} from "../catalystGrouping";
import type { CatalystCalendarRow } from "../catalystCalendarTypes";

const NOW = Date.parse("2026-06-24T00:00:00Z");
const DAY = 86400_000;

function row(id: string, daysOut: number | null): CatalystCalendarRow {
  return {
    id,
    symbol: "LLY",
    company: "Eli Lilly",
    asset: null,
    indication: null,
    phase: null,
    eventType: "pdufa",
    eventLabel: "PDUFA",
    timingLabel: "label",
    timingStartMs: daysOut == null ? null : NOW + daysOut * DAY,
    timingEndMs: daysOut == null ? null : NOW + daysOut * DAY,
    priority: "high",
    sourceLane: "fda-ema-sec",
    sourceStatus: "calendar-grade",
    sourceName: "FDA",
    sourceUrl: "https://example.com",
    lastVerified: NOW,
    evidence: "",
    watchNext: "",
  };
}

describe("horizonFor", () => {
  it("buckets by how soon the event is", () => {
    expect(horizonFor(row("a", 2), NOW)).toBe("this-week");
    expect(horizonFor(row("b", 20), NOW)).toBe("next-30d");
    expect(horizonFor(row("c", 60), NOW)).toBe("next-90d");
    expect(horizonFor(row("d", 200), NOW)).toBe("later");
  });

  it("treats undated rows as TBA", () => {
    expect(horizonFor(row("e", null), NOW)).toBe("tba");
  });

  it("keeps an event from yesterday in 'this week' but pushes older dated rows to 'later'", () => {
    expect(horizonFor(row("recent", -0.5), NOW)).toBe("this-week");
    expect(horizonFor(row("stale", -10), NOW)).toBe("later");
  });
});

describe("groupByHorizon", () => {
  it("returns groups in calendar order and omits empty buckets", () => {
    const groups = groupByHorizon([row("a", 2), row("c", 60)], NOW);
    expect(groups.map((g) => g.horizon)).toEqual(["this-week", "next-90d"]);
  });

  it("preserves the incoming order within a bucket", () => {
    const groups = groupByHorizon([row("first", 1), row("second", 3)], NOW);
    expect(groups[0].rows.map((r) => r.id)).toEqual(["first", "second"]);
  });

  it("never emits a horizon outside the canonical order", () => {
    const groups = groupByHorizon([row("a", 2), row("e", null)], NOW);
    for (const g of groups) expect(HORIZON_ORDER).toContain(g.horizon);
  });
});
