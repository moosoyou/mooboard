import { describe, expect, it } from "vitest";
import type { BiopharmaEvent } from "../types";
import { catalystStats, deriveCatalystItems, extractCatalystTiming } from "../catalysts";

const NOW = Date.UTC(2026, 5, 24); // Jun 24 2026 UTC

function event(partial: Partial<BiopharmaEvent>): BiopharmaEvent {
  return {
    id: "e1",
    symbol: "ABC",
    company: "ABC Bio",
    asset: null,
    type: "clinical",
    diseaseArea: null,
    modality: null,
    eventTags: [],
    companyExposure: [],
    impact: "unclear",
    facts: [partial.headline ?? "ABC Bio expects Phase 3 topline data in Q3 2026"],
    soWhat: {
      whatChanged: null,
      whyItMatters: null,
      whoBenefits: null,
      whoIsHurt: null,
      watchNext: null,
      confidence: "medium",
      inferred: true,
    },
    readThrough: { directImpact: null, themeImpact: null, peers: [], confidence: "low" },
    source: { name: "Business Wire", url: "https://example.com", tier: "official-pr", datetime: NOW / 1000 },
    relevance: "official_or_wire",
    opinionLike: false,
    provenance: "rule",
    factualConfidence: "high",
    confidence: "medium",
    headline: "ABC Bio expects Phase 3 topline data in Q3 2026",
    detail: null,
    coverageCount: 1,
    ...partial,
  };
}

describe("extractCatalystTiming", () => {
  it("extracts explicit month/day dates and assumes the next occurrence when year is omitted", () => {
    const timing = extractCatalystTiming("FDA PDUFA target action date September 12", NOW);
    expect(timing.kind).toBe("date");
    expect(timing.label).toBe("Sep 12, 2026");
    expect(timing.source).toBe("explicit-date");
  });

  it("extracts quarter windows", () => {
    const timing = extractCatalystTiming("topline results expected in Q3 2026", NOW);
    expect(timing.kind).toBe("quarter");
    expect(timing.label).toBe("Q3 2026");
    expect(timing.startMs).toBe(Date.UTC(2026, 6, 1));
  });

  it("keeps timing TBA when the source does not state timing", () => {
    const timing = extractCatalystTiming("company plans to present updated data", NOW);
    expect(timing.kind).toBe("tba");
    expect(timing.label).toBe("Timing TBA");
  });
});

describe("deriveCatalystItems", () => {
  it("builds a high-priority regulatory PDUFA catalyst from source text", () => {
    const items = deriveCatalystItems(
      [
        event({
          type: "regulatory",
          headline: "ABC Bio announces FDA PDUFA target action date of September 12, 2026",
          facts: ["ABC Bio announces FDA PDUFA target action date of September 12, 2026"],
        }),
      ],
      NOW,
    );
    expect(items).toHaveLength(1);
    expect(items[0].category).toBe("regulatory");
    expect(items[0].priority).toBe("high");
    expect(items[0].timing.label).toBe("Sep 12, 2026");
  });

  it("does not recast completed approvals as upcoming catalysts", () => {
    const items = deriveCatalystItems(
      [
        event({
          type: "regulatory",
          headline: "ABC Bio receives FDA approval for therapy",
          facts: ["ABC Bio receives FDA approval for therapy"],
        }),
      ],
      NOW,
    );
    expect(items).toHaveLength(0);
  });

  it("summarizes calendar stats for next-30/90 day insight chips", () => {
    const items = deriveCatalystItems(
      [
        event({
          id: "a",
          headline: "ABC Bio announces FDA PDUFA target action date of July 10, 2026",
          facts: ["ABC Bio announces FDA PDUFA target action date of July 10, 2026"],
          type: "regulatory",
        }),
        event({
          id: "b",
          headline: "XYZ Bio expects Phase 2 data in Q4 2026",
          facts: ["XYZ Bio expects Phase 2 data in Q4 2026"],
        }),
      ],
      NOW,
    );
    expect(catalystStats(items)).toMatchObject({ total: 2, next30: 1, next90: 0, highPriority: 1 });
  });
});
