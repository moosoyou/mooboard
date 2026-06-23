import { describe, expect, it } from "vitest";
import type { BiopharmaEvent } from "../types";
import { buildPMLensSnapshot, officialSourceLanes, sourceMix } from "../pmLens";

const NOW = Date.UTC(2026, 5, 24);

function event(partial: Partial<BiopharmaEvent>): BiopharmaEvent {
  return {
    id: partial.id ?? "e1",
    symbol: partial.symbol ?? "ABC",
    company: partial.company ?? "ABC Bio",
    asset: null,
    type: partial.type ?? "clinical",
    diseaseArea: null,
    modality: null,
    eventTags: [],
    companyExposure: [],
    impact: partial.impact ?? "positive",
    facts: partial.facts ?? [partial.headline ?? "ABC Bio expects Phase 3 topline data in Q3 2026"],
    soWhat: {
      whatChanged: null,
      whyItMatters: "Potentially changes competitive positioning.",
      whoBenefits: null,
      whoIsHurt: null,
      watchNext: null,
      confidence: "medium",
      inferred: true,
    },
    readThrough: { directImpact: null, themeImpact: null, peers: [], confidence: "low" },
    source: partial.source ?? { name: "Business Wire", url: "https://example.com", tier: "official-pr", datetime: NOW / 1000 },
    relevance: partial.relevance ?? "official_or_wire",
    opinionLike: false,
    provenance: "rule",
    factualConfidence: partial.factualConfidence ?? "high",
    confidence: partial.confidence ?? "medium",
    headline: partial.headline ?? "ABC Bio expects Phase 3 topline data in Q3 2026",
    detail: null,
    coverageCount: partial.coverageCount ?? 1,
    coverage: [],
    ...partial,
  };
}

describe("pmLens", () => {
  it("builds a quality-first snapshot with official anchors and focus cards", () => {
    const events = [
      event({
        id: "reg",
        type: "regulatory",
        headline: "ABC Bio announces FDA PDUFA target action date of July 10, 2026",
        facts: ["ABC Bio announces FDA PDUFA target action date of July 10, 2026"],
      }),
      event({
        id: "deal",
        type: "deal",
        symbol: "XYZ",
        company: "XYZ Pharma",
        headline: "XYZ Pharma to acquire target in immunology deal",
        facts: ["XYZ Pharma to acquire target in immunology deal"],
        source: { name: "Reuters", url: "https://example.com/reuters", tier: "reputable-media", datetime: NOW / 1000 },
        relevance: "reputable_media",
      }),
    ];

    const snapshot = buildPMLensSnapshot(events, NOW);
    expect(snapshot.totalEvents).toBe(2);
    expect(snapshot.officialAnchors).toBe(1);
    expect(snapshot.highImpactEvents).toBe(2);
    expect(snapshot.focusCards.map((c) => c.id)).toEqual([
      "binary-window",
      "clinical-reg",
      "capital-allocation",
      "official-anchor",
    ]);
    expect(snapshot.focusCards[0].kicker).toContain("high priority");
    expect(snapshot.calendarGradeStats).toMatchObject({
      totalCatalysts: 1,
      calendarGradeReady: 1,
      officialAnchoredCatalysts: 1,
      mediaDiscoveredCatalysts: 0,
      timingToVerify: 0,
    });
    expect(snapshot.verificationQueue).toEqual([]);
  });

  it("keeps source mix and official-source lanes explicit", () => {
    const events = [
      event({ id: "a", source: { name: "Business Wire", url: "#", tier: "official-pr", datetime: NOW / 1000 } }),
      event({ id: "b", source: { name: "SEC", url: "#", tier: "regulatory-filing", datetime: NOW / 1000 }, type: "regulatory" }),
      event({ id: "c", source: { name: "Conference Abstract", url: "#", tier: "conference", datetime: NOW / 1000 }, headline: "ABC Bio to present data at ASCO" }),
      event({ id: "d", source: { name: "Reuters", url: "#", tier: "reputable-media", datetime: NOW / 1000 }, relevance: "reputable_media" }),
    ];

    expect(sourceMix(events)).toMatchObject([
      { label: "official-pr", count: 1, share: 0.25 },
      { label: "regulatory-filing", count: 1, share: 0.25 },
      { label: "conference", count: 1, share: 0.25 },
      { label: "reputable-media", count: 1, share: 0.25 },
    ]);
    const lanes = officialSourceLanes(events);
    expect(lanes.find((l) => l.id === "company-ir")?.currentAnchors).toBeGreaterThan(0);
    expect(lanes.find((l) => l.id === "regulatory")?.currentAnchors).toBeGreaterThan(0);
    expect(lanes.find((l) => l.id === "conferences")?.currentAnchors).toBeGreaterThan(0);
  });

  it("separates calendar-grade catalysts from media-discovered verification rows", () => {
    const events = [
      event({
        id: "official-dated",
        type: "regulatory",
        headline: "ABC Bio announces FDA PDUFA target action date of July 10, 2026",
        facts: ["ABC Bio announces FDA PDUFA target action date of July 10, 2026"],
        source: { name: "Business Wire", url: "#", tier: "official-pr", datetime: NOW / 1000 },
      }),
      event({
        id: "media-tba",
        type: "clinical",
        symbol: "XYZ",
        company: "XYZ Pharma",
        headline: "XYZ Pharma is expected to present Phase 2 data at an upcoming conference",
        facts: ["XYZ Pharma is expected to present Phase 2 data at an upcoming conference"],
        source: { name: "Reuters", url: "#", tier: "reputable-media", datetime: NOW / 1000 },
        relevance: "reputable_media",
      }),
    ];

    const snapshot = buildPMLensSnapshot(events, NOW);
    expect(snapshot.calendarGradeStats).toMatchObject({
      totalCatalysts: 2,
      calendarGradeReady: 1,
      officialAnchoredCatalysts: 1,
      mediaDiscoveredCatalysts: 1,
      timingToVerify: 1,
    });
    expect(snapshot.verificationQueue).toEqual([
      expect.objectContaining({
        symbol: "XYZ",
        lane: "clinicaltrials",
        reason: "media-discovered; official anchor and timing still needed",
      }),
    ]);
    expect(snapshot.officialSourceLanes.find((l) => l.id === "clinicaltrials")?.verificationQueue).toBe(1);
  });
});
