import { describe, expect, it } from "vitest";
import type { CatalystCalendarRow } from "../catalystCalendarTypes";
import type { BiopharmaEvent } from "../types";
import { buildBiopharmaTapeSummary, buildCatalystDeckSummary, buildPMLensSnapshot, officialSourceLanes, sourceMix } from "../pmLens";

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

function calendarRow(partial: Partial<CatalystCalendarRow>): CatalystCalendarRow {
  return {
    id: partial.id ?? "ctgov:NCT00000000",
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
    watchNext: partial.watchNext ?? "Track registry updates and topline timing.",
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

  it("rolls the public catalyst calendar into PM Lens official/calendar stats", () => {
    const events = [
      event({
        id: "media-reg",
        type: "regulatory",
        source: { name: "Reuters", url: "#", tier: "reputable-media", datetime: NOW / 1000 },
        relevance: "reputable_media",
        factualConfidence: "medium",
      }),
    ];
    const snapshot = buildPMLensSnapshot(events, NOW, [
      calendarRow({ id: "ctgov:near", symbol: "REGN", company: "Regeneron", timingLabel: "Jul 14, 2026" }),
      calendarRow({ id: "ctgov:later", symbol: "VRTX", company: "Vertex", timingLabel: "Sep 17, 2026" }),
    ]);

    expect(snapshot.totalEvents).toBe(1);
    expect(snapshot.officialAnchors).toBe(2);
    expect(snapshot.highConfidence).toBe(2);
    expect(snapshot.calendarGradeStats).toMatchObject({
      totalCatalysts: 2,
      calendarGradeReady: 2,
      officialAnchoredCatalysts: 2,
    });
    expect(snapshot.officialSourceLanes.find((l) => l.id === "clinicaltrials")?.calendarAnchors).toBe(2);
    expect(snapshot.focusCards[0]).toMatchObject({
      id: "binary-window",
      kicker: "Jul 14, 2026 · high priority",
      sourceLabel: "ClinicalTrials.gov · calendar-grade",
    });
  });

  it("includes public calendar rows that still need verification in the PM Lens queue", () => {
    const snapshot = buildPMLensSnapshot([], NOW, [
      calendarRow({
        id: "ctgov:official-check",
        symbol: "REGN",
        company: "Regeneron",
        sourceLane: "clinicaltrials",
        sourceStatus: "official-verify",
        timingLabel: "Jul 14, 2026",
        timingStartMs: Date.UTC(2026, 6, 14),
      }),
      calendarRow({
        id: "media:tba",
        symbol: "VRTX",
        company: "Vertex",
        eventLabel: "Phase 2 readout watch",
        sourceLane: "company-ir",
        sourceStatus: "timing-to-verify",
        timingLabel: "Timing TBA",
        timingStartMs: null,
      }),
    ]);

    expect(snapshot.verificationQueue).toEqual([
      expect.objectContaining({
        id: "ctgov:official-check",
        symbol: "REGN",
        lane: "clinicaltrials",
        timing: "Jul 14, 2026",
        reason: "official/public row needs final source verification before calendar-grade use",
      }),
      expect.objectContaining({
        id: "media:tba",
        symbol: "VRTX",
        lane: "company-ir",
        timing: "Timing TBA",
        reason: "timing still not pinned to a source-stated date/window",
      }),
    ]);
    expect(snapshot.officialSourceLanes.find((l) => l.id === "clinicaltrials")?.verificationQueue).toBe(1);
    expect(snapshot.officialSourceLanes.find((l) => l.id === "company-ir")?.verificationQueue).toBe(1);
  });

  it("builds a Home tape freshness summary from official, regulatory, and verification signals", () => {
    const recent = NOW / 1000 - 60 * 60;
    const old = NOW / 1000 - 60 * 60 * 49;
    const summary = buildBiopharmaTapeSummary(
      [
        event({
          id: "official-pr-today",
          type: "clinical",
          headline: "ABC Bio announces positive Phase 3 topline data",
          source: { name: "GlobeNewswire", url: "#", tier: "official-pr", datetime: recent },
        }),
        event({
          id: "reg-today",
          type: "regulatory",
          headline: "FDA accepts XYZ Pharma BLA for priority review",
          source: { name: "FDA", url: "#", tier: "regulatory-filing", datetime: recent },
        }),
        event({
          id: "old-media",
          type: "deal",
          headline: "Old acquisition recap should not count as fresh",
          source: { name: "Reuters", url: "#", tier: "reputable-media", datetime: old },
          relevance: "reputable_media",
        }),
      ],
      NOW,
      [calendarRow({ id: "verify-row", sourceStatus: "timing-to-verify", timingStartMs: null, timingLabel: "Timing TBA" })],
    );

    expect(summary).toMatchObject({
      newToday: 2,
      highMaterialToday: 2,
      officialPrToday: 1,
      regulatoryToday: 1,
      timingToVerify: 1,
      statusLabel: "Active tape",
      primaryLine: "2 new high-materiality events today",
    });
    expect(summary.chips).toEqual(["Official PR detected", "Regulatory update", "Timing to verify"]);
  });

  it("builds a Home catalyst deck summary without implying unverified rows are calendar-grade", () => {
    const summary = buildCatalystDeckSummary([
      calendarRow({ id: "grade", sourceStatus: "calendar-grade", timingStartMs: NOW + 5 * 86400_000 }),
      calendarRow({ id: "official", sourceStatus: "official-verify", timingStartMs: NOW + 20 * 86400_000 }),
      calendarRow({ id: "tba", sourceStatus: "timing-to-verify", timingStartMs: null, timingLabel: "Timing TBA" }),
    ], NOW);

    expect(summary).toMatchObject({
      total: 3,
      next30: 2,
      calendarGrade: 1,
      officialVerify: 1,
      timingToVerify: 1,
      statusLabel: "Verification queue",
      primaryLine: "1 timing row needs verification before calendar-grade use",
    });
    expect(summary.chips).toEqual(["1 calendar-grade", "1 official check", "1 timing verify"]);
  });

  it("does not classify past-dated calendar rows as next catalysts", () => {
    const summary = buildCatalystDeckSummary([
      calendarRow({
        id: "past-amgen",
        symbol: "AMGN",
        company: "Amgen",
        timingLabel: "May 30, 2026",
        timingStartMs: Date.UTC(2026, 4, 30),
        sourceStatus: "calendar-grade",
      }),
      calendarRow({
        id: "future-regn",
        symbol: "REGN",
        company: "Regeneron",
        timingLabel: "Jul 10, 2026",
        timingStartMs: Date.UTC(2026, 6, 10),
        sourceStatus: "calendar-grade",
      }),
    ], NOW);

    expect(summary).toMatchObject({
      total: 1,
      next30: 1,
      calendarGrade: 1,
      primaryLine: "1 source-anchored catalyst in the next 30 days",
    });
  });

  it("selects the binary-window row from future calendar rows only", () => {
    const snapshot = buildPMLensSnapshot([], NOW, [
      calendarRow({
        id: "past-amgen",
        symbol: "AMGN",
        company: "Amgen",
        timingLabel: "May 30, 2026",
        timingStartMs: Date.UTC(2026, 4, 30),
        sourceStatus: "calendar-grade",
      }),
      calendarRow({
        id: "future-regn",
        symbol: "REGN",
        company: "Regeneron",
        timingLabel: "Jul 10, 2026",
        timingStartMs: Date.UTC(2026, 6, 10),
        sourceStatus: "calendar-grade",
      }),
    ]);

    expect(snapshot.focusCards[0]).toMatchObject({
      kicker: "Jul 10, 2026 · high priority",
      takeaway: expect.stringContaining("Regeneron"),
    });
  });
});
