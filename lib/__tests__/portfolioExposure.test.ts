import { describe, expect, it } from "vitest";
import { buildPortfolioExposureSummary } from "../portfolioExposure";

describe("portfolioExposure", () => {
  it("keeps an honest disconnected state when no holdings exist", () => {
    const summary = buildPortfolioExposureSummary([]);
    expect(summary.connected).toBe(false);
    expect(summary.concentrationLabel).toBe("not-connected");
    expect(summary.chips).toContain("No portfolio weights connected");
    expect(summary.topPosition).toBeNull();
  });

  it("computes weights, concentration, currency exposure, and P&L drivers from priced rows", () => {
    const summary = buildPortfolioExposureSummary([
      { id: "a", symbol: "LLY", ccy: "USD", mktValue: 40, costValue: 30, dayPL: 2, totalPL: 10, totalPLPct: 33.3 },
      { id: "b", symbol: "NVO", ccy: "DKK", mktValue: 35, costValue: 40, dayPL: -5, totalPL: -5, totalPLPct: -12.5 },
      { id: "c", symbol: "AZN", ccy: "GBP", mktValue: 25, costValue: 20, dayPL: 1, totalPL: 5, totalPLPct: 25 },
    ]);

    expect(summary.connected).toBe(true);
    expect(summary.holdingCount).toBe(3);
    expect(summary.totalValue).toBe(100);
    expect(summary.topPosition).toEqual(expect.objectContaining({ symbol: "LLY", weight: 0.4 }));
    expect(summary.topThreeWeight).toBe(1);
    expect(summary.concentrationLabel).toBe("concentrated");
    expect(summary.largestDayDriver).toEqual(expect.objectContaining({ symbol: "NVO" }));
    expect(summary.largestTotalPLDriver).toEqual(expect.objectContaining({ symbol: "LLY" }));
    expect(summary.currencyExposure.map((c) => c.currency)).toEqual(["USD", "DKK", "GBP"]);
  });

  it("marks unpriced holdings without inventing weights", () => {
    const summary = buildPortfolioExposureSummary([
      { id: "a", symbol: "A", ccy: "USD", mktValue: 0, costValue: 10, dayPL: 0, totalPL: 0, totalPLPct: 0 },
      { id: "b", symbol: "B", ccy: "USD", mktValue: 20, costValue: 10, dayPL: 1, totalPL: 10, totalPLPct: 100 },
    ]);

    expect(summary.holdingCount).toBe(2);
    expect(summary.pricedCount).toBe(1);
    expect(summary.chips).toContain("1 unpriced");
    expect(summary.topPosition).toEqual(expect.objectContaining({ symbol: "B", weight: 1 }));
  });

  it("links held symbols to exact biopharma tape and catalyst rows", () => {
    const summary = buildPortfolioExposureSummary(
      [
        { id: "lly", symbol: "LLY", ccy: "USD", mktValue: 60, costValue: 50, dayPL: 2, totalPL: 10, totalPLPct: 20 },
        { id: "azn", symbol: "AZN", ccy: "GBP", mktValue: 40, costValue: 35, dayPL: -1, totalPL: 5, totalPLPct: 14.3 },
      ],
      {
        events: [
          { id: "event-lly", symbol: "LLY", type: "clinical", company: "Eli Lilly", source: { tier: "official-pr" } },
          { id: "event-lilly-asia", symbol: "LILLY-ASIA", type: "deal", company: "Lilly Asia Ventures", source: { tier: "reputable-media" } },
        ] as any,
        calendarRows: [
          { id: "cal-azn", symbol: "AZN", sourceStatus: "calendar-grade" },
          { id: "cal-lly", symbol: "LLY", sourceStatus: "timing-to-verify" },
        ] as any,
      },
    );

    expect(summary.biopharmaLinks).toEqual(expect.objectContaining({
      linkedHoldingCount: 2,
      linkedWeight: 1,
      tapeEventCount: 1,
      catalystCount: 2,
      calendarGradeCount: 1,
      timingToVerifyCount: 1,
    }));
    expect(summary.biopharmaLinks.holdings.map((h) => h.symbol)).toEqual(["LLY", "AZN"]);
    expect(summary.biopharmaLinks.holdings[0]).toEqual(expect.objectContaining({ symbol: "LLY", weight: 0.6, value: 60 }));
    expect(summary.biopharmaLinks.chips).toContain("2 bio-linked holdings");
    expect(summary.biopharmaLinks.chips).toContain("100% bio signal weight");
    expect(summary.biopharmaLinks.holdings.find((h) => h.symbol === "LLY")?.tapeEvents).toHaveLength(1);
  });

  describe("homeBriefLine", () => {
    it("reports an honest disconnected state with no holdings", () => {
      const summary = buildPortfolioExposureSummary([]);
      expect(summary.homeBriefLine).toBe("No portfolio weights connected yet");
    });

    it("waits on quotes when holdings exist but none are priced", () => {
      const summary = buildPortfolioExposureSummary([
        { id: "a", symbol: "LLY", ccy: "USD", mktValue: 0, costValue: 100, dayPL: 0, totalPL: 0, totalPLPct: 0 },
        { id: "b", symbol: "AZN", ccy: "USD", mktValue: 0, costValue: 50, dayPL: 0, totalPL: 0, totalPLPct: 0 },
      ]);
      expect(summary.pricedCount).toBe(0);
      expect(summary.homeBriefLine).toBe("Holdings connected · quotes pending for weighted exposure");
    });

    it("leads with the dominant holding when concentrated and no bio link", () => {
      const summary = buildPortfolioExposureSummary([
        { id: "a", symbol: "LLY", ccy: "USD", mktValue: 80, costValue: 60, dayPL: 1, totalPL: 20, totalPLPct: 33.3 },
        { id: "b", symbol: "AAPL", ccy: "USD", mktValue: 20, costValue: 15, dayPL: 0.5, totalPL: 5, totalPLPct: 33.3 },
      ]);
      expect(summary.weightsReliable).toBe(true);
      expect(summary.homeBriefLine).toBe("LLY drives 80% of portfolio exposure");
    });

    it("combines concentration and exact bio-linked exposure", () => {
      const summary = buildPortfolioExposureSummary(
        [
          { id: "a", symbol: "LLY", ccy: "USD", mktValue: 80, costValue: 60, dayPL: 1, totalPL: 20, totalPLPct: 33.3 },
          { id: "b", symbol: "AZN", ccy: "USD", mktValue: 20, costValue: 15, dayPL: 0.5, totalPL: 5, totalPLPct: 33.3 },
        ],
        {
          events: [
            { id: "e-lly", symbol: "LLY", type: "clinical", company: "Eli Lilly", source: { tier: "official-pr" } },
            { id: "e-azn", symbol: "AZN", type: "regulatory", company: "AstraZeneca", source: { tier: "regulatory-filing" } },
          ] as any,
        },
      );
      expect(summary.biopharmaLinks.linkedWeight).toBe(1);
      expect(summary.homeBriefLine).toBe("LLY drives 80% · bio-linked exposure 100%");
    });

    it("reports bio-linked share when present but not concentrated", () => {
      const summary = buildPortfolioExposureSummary(
        [
          { id: "a", symbol: "LLY", ccy: "USD", mktValue: 42, costValue: 40, dayPL: 1, totalPL: 2, totalPLPct: 5 },
          { id: "b", symbol: "AAPL", ccy: "USD", mktValue: 30, costValue: 25, dayPL: 0.5, totalPL: 5, totalPLPct: 20 },
          { id: "c", symbol: "MSFT", ccy: "USD", mktValue: 28, costValue: 25, dayPL: 0.2, totalPL: 3, totalPLPct: 12 },
        ],
        {
          events: [
            { id: "e-lly", symbol: "LLY", type: "clinical", company: "Eli Lilly", source: { tier: "official-pr" } },
          ] as any,
        },
      );
      expect(summary.topPosition?.weight).toBeLessThan(0.5);
      expect(summary.homeBriefLine).toBe("Bio-linked holdings represent 42% of portfolio");
    });

    it("states a connected portfolio with no exact bio links", () => {
      const summary = buildPortfolioExposureSummary([
        { id: "a", symbol: "AAPL", ccy: "USD", mktValue: 40, costValue: 35, dayPL: 1, totalPL: 5, totalPLPct: 14 },
        { id: "b", symbol: "MSFT", ccy: "USD", mktValue: 35, costValue: 30, dayPL: 0.5, totalPL: 5, totalPLPct: 16 },
        { id: "c", symbol: "GOOGL", ccy: "USD", mktValue: 25, costValue: 20, dayPL: 0.2, totalPL: 5, totalPLPct: 25 },
      ]);
      expect(summary.biopharmaLinks.linkedHoldingCount).toBe(0);
      expect(summary.homeBriefLine).toBe("Portfolio connected · no exact bio signal links");
    });

    it("suppresses a concentration % for an un-normalized multi-currency book", () => {
      const rows = [
        { id: "a", symbol: "LLY", ccy: "USD", mktValue: 60, costValue: 50, dayPL: 2, totalPL: 10, totalPLPct: 20 },
        { id: "b", symbol: "NVO", ccy: "DKK", mktValue: 40, costValue: 35, dayPL: -1, totalPL: 5, totalPLPct: 14 },
      ];
      const native = buildPortfolioExposureSummary(rows);
      expect(native.weightsReliable).toBe(false);
      expect(native.homeBriefLine).toBe("Holdings connected · open Portfolio for FX-weighted exposure");

      // Same book, but declared FX-normalized (Portfolio page) → weights trusted.
      const converted = buildPortfolioExposureSummary(rows, { fxConverted: true });
      expect(converted.weightsReliable).toBe(true);
      expect(converted.homeBriefLine).toBe("LLY drives 60% of portfolio exposure");
    });
  });

  describe("attentionQueue", () => {
    it("emits no queue when no holdings are connected", () => {
      const summary = buildPortfolioExposureSummary([]);
      expect(summary.attentionQueue).toEqual([]);
    });

    it("emits an honest data-quality cue when holdings are unpriced", () => {
      const summary = buildPortfolioExposureSummary([
        { id: "a", symbol: "LLY", ccy: "USD", mktValue: 0, costValue: 100, dayPL: 0, totalPL: 0, totalPLPct: 0 },
        { id: "b", symbol: "AZN", ccy: "USD", mktValue: 0, costValue: 50, dayPL: 0, totalPL: 0, totalPLPct: 0 },
      ]);
      const kinds = summary.attentionQueue.map((i) => i.kind);
      expect(kinds).toEqual(["data-quality"]);
      expect(summary.attentionQueue[0]).toEqual(expect.objectContaining({
        kind: "data-quality",
        detail: "Quotes pending for weighted exposure",
      }));
    });

    it("emits a concentration cue for a dominant priced holding", () => {
      const summary = buildPortfolioExposureSummary([
        { id: "a", symbol: "LLY", ccy: "USD", mktValue: 80, costValue: 60, dayPL: 0, totalPL: 20, totalPLPct: 33 },
        { id: "b", symbol: "AAPL", ccy: "USD", mktValue: 20, costValue: 15, dayPL: 0, totalPL: 5, totalPLPct: 33 },
      ]);
      const concentration = summary.attentionQueue.find((i) => i.kind === "concentration");
      expect(concentration).toEqual(expect.objectContaining({
        kind: "concentration",
        severity: "high",
        symbol: "LLY",
        detail: "80% of priced portfolio value",
        route: "/portfolio",
      }));
    });

    it("emits a bio-signal cue from exact held-symbol links only", () => {
      const summary = buildPortfolioExposureSummary(
        [
          { id: "a", symbol: "LLY", ccy: "USD", mktValue: 80, costValue: 60, dayPL: 0, totalPL: 20, totalPLPct: 33 },
          { id: "b", symbol: "AZN", ccy: "USD", mktValue: 20, costValue: 15, dayPL: 0, totalPL: 5, totalPLPct: 33 },
        ],
        {
          calendarRows: [
            { id: "cal-lly", symbol: "LLY", sourceStatus: "calendar-grade" },
            { id: "cal-azn", symbol: "AZN", sourceStatus: "timing-to-verify" },
          ] as any,
        },
      );
      const bio = summary.attentionQueue.find((i) => i.kind === "bio-signal");
      expect(bio).toEqual(expect.objectContaining({
        kind: "bio-signal",
        symbol: "LLY",
        detail: "100% linked · 2 catalyst rows",
        route: "/biopharma/catalyst",
      }));
    });

    it("states the bio-signal cue by count (not weight) when weights are unreliable", () => {
      const summary = buildPortfolioExposureSummary(
        [
          { id: "a", symbol: "LLY", ccy: "USD", mktValue: 60, costValue: 50, dayPL: 0, totalPL: 10, totalPLPct: 20 },
          { id: "b", symbol: "NVO", ccy: "DKK", mktValue: 40, costValue: 35, dayPL: 0, totalPL: 5, totalPLPct: 14 },
        ],
        {
          // Multi-currency, NOT FX-normalized → weights cannot be trusted.
          calendarRows: [{ id: "cal-lly", symbol: "LLY", sourceStatus: "calendar-grade" }] as any,
        },
      );
      expect(summary.weightsReliable).toBe(false);
      const bio = summary.attentionQueue.find((i) => i.kind === "bio-signal");
      expect(bio?.detail).toBe("1 holding linked · 1 catalyst row");
      expect(bio?.detail).not.toContain("%");
    });

    it("emits a currency cue stating the mix (FX-normalized book)", () => {
      const summary = buildPortfolioExposureSummary(
        [
          { id: "a", symbol: "LLY", ccy: "USD", mktValue: 60, costValue: 50, dayPL: 0, totalPL: 10, totalPLPct: 20 },
          { id: "b", symbol: "NVO", ccy: "DKK", mktValue: 40, costValue: 35, dayPL: 0, totalPL: 5, totalPLPct: 14 },
        ],
        { fxConverted: true },
      );
      const currency = summary.attentionQueue.find((i) => i.kind === "currency");
      expect(currency).toEqual(expect.objectContaining({ kind: "currency", detail: "USD + DKK" }));
    });

    it("orders cues deterministically and never references a non-held symbol", () => {
      const summary = buildPortfolioExposureSummary(
        [
          { id: "a", symbol: "LLY", ccy: "USD", mktValue: 60, costValue: 50, dayPL: 3, totalPL: 10, totalPLPct: 20 },
          { id: "b", symbol: "NVO", ccy: "DKK", mktValue: 40, costValue: 35, dayPL: -1, totalPL: 5, totalPLPct: 14 },
        ],
        {
          fxConverted: true,
          calendarRows: [
            { id: "cal-lly", symbol: "LLY", sourceStatus: "calendar-grade" },
            { id: "cal-nvo", symbol: "NVO", sourceStatus: "calendar-grade" },
          ] as any,
        },
      );
      expect(summary.attentionQueue.map((i) => i.kind)).toEqual([
        "concentration",
        "bio-signal",
        "day-driver",
        "currency",
      ]);
      const held = new Set(["LLY", "NVO"]);
      for (const item of summary.attentionQueue) {
        if (item.symbol) expect(held.has(item.symbol)).toBe(true);
      }
    });

    it("raises a sector-concentration cue from sourced classification", () => {
      const summary = buildPortfolioExposureSummary(
        [
          { id: "a", symbol: "NVDA", ccy: "USD", mktValue: 35, costValue: 30, dayPL: 0, totalPL: 5, totalPLPct: 16 },
          { id: "b", symbol: "AAPL", ccy: "USD", mktValue: 30, costValue: 25, dayPL: 0, totalPL: 5, totalPLPct: 20 },
          { id: "c", symbol: "LLY", ccy: "USD", mktValue: 35, costValue: 30, dayPL: 0, totalPL: 5, totalPLPct: 16 },
        ],
        { sectorBySymbol: { NVDA: "Technology", AAPL: "Technology", LLY: "Healthcare" } },
      );
      // No single holding >= 50%, so the only concentration cue is sector-level.
      const cue = summary.attentionQueue.find((i) => i.id === "sector-concentration");
      expect(cue).toEqual(expect.objectContaining({
        kind: "concentration",
        severity: "high",
        title: "Technology concentration",
        detail: "65% of book in Technology",
      }));
    });

    it("suppresses the sector cue when classification coverage is low", () => {
      const summary = buildPortfolioExposureSummary(
        [
          { id: "a", symbol: "NVDA", ccy: "USD", mktValue: 30, costValue: 25, dayPL: 0, totalPL: 5, totalPLPct: 20 },
          { id: "b", symbol: "AAPL", ccy: "USD", mktValue: 25, costValue: 20, dayPL: 0, totalPL: 5, totalPLPct: 25 },
          // Unclassified (no sourced sector) → drags coverage below the 70% gate.
          { id: "c", symbol: "ZZZZ", ccy: "USD", mktValue: 45, costValue: 40, dayPL: 0, totalPL: 5, totalPLPct: 12 },
        ],
        { sectorBySymbol: { NVDA: "Technology", AAPL: "Technology" } },
      );
      // Technology is 55% of the book (≥ watch), but only 55% is classified.
      expect(summary.composition.sector.classifiedWeight).toBeCloseTo(0.55, 5);
      expect(summary.attentionQueue.find((i) => i.id === "sector-concentration")).toBeUndefined();
    });
    it("tracks classification coverage and pending symbols without guessing", () => {
      const summary = buildPortfolioExposureSummary(
        [
          { id: "a", symbol: "LLY", ccy: "USD", mktValue: 50, costValue: 45, dayPL: 1, totalPL: 5, totalPLPct: 11 },
          { id: "b", symbol: "ZZZZ", ccy: "USD", mktValue: 30, costValue: 25, dayPL: 0, totalPL: 5, totalPLPct: 20 },
          { id: "c", symbol: "AAPL", ccy: "USD", mktValue: 20, costValue: 18, dayPL: -1, totalPL: 2, totalPLPct: 11 },
        ],
        {
          sectorBySymbol: { LLY: "Healthcare", AAPL: "Technology" },
          marketCapBySymbol: { LLY: 700e9 },
        },
      );

      expect(summary.classificationCoverage).toEqual(expect.objectContaining({
        sectorClassifiedCount: 2,
        sectorUnclassifiedCount: 1,
        sectorUnclassifiedSymbols: ["ZZZZ"],
        sizeClassifiedCount: 1,
        sizeUnclassifiedCount: 2,
        sizeUnclassifiedSymbols: ["ZZZZ", "AAPL"],
      }));
      expect(summary.classificationCoverage.sectorClassifiedWeight).toBeCloseTo(0.7, 5);
      expect(summary.classificationCoverage.sizeClassifiedWeight).toBeCloseTo(0.5, 5);
    });

    it("computes single-name day contribution in basis points from priced portfolio value", () => {
      const summary = buildPortfolioExposureSummary([
        { id: "a", symbol: "LLY", ccy: "USD", mktValue: 102, costValue: 90, dayPL: 2, totalPL: 12, totalPLPct: 13 },
        { id: "b", symbol: "AAPL", ccy: "USD", mktValue: 98, costValue: 100, dayPL: -2, totalPL: -2, totalPLPct: -2 },
      ]);

      expect(summary.totalValue).toBe(200);
      expect(summary.largestDayDriver?.symbol).toBe("LLY");
      expect(summary.largestDayDriver?.dayContributionBps).toBeCloseTo(100, 5);
    });
  });

  describe("riskFlags", () => {
    it("surfaces quantified concentration and top-heavy flags without advice", () => {
      const summary = buildPortfolioExposureSummary([
        { id: "a", symbol: "LLY", ccy: "USD", mktValue: 70, costValue: 60, dayPL: 1, totalPL: 10, totalPLPct: 16 },
        { id: "b", symbol: "AAPL", ccy: "USD", mktValue: 20, costValue: 18, dayPL: 0, totalPL: 2, totalPLPct: 11 },
        { id: "c", symbol: "MSFT", ccy: "USD", mktValue: 10, costValue: 9, dayPL: 0, totalPL: 1, totalPLPct: 11 },
      ]);

      expect(summary.riskFlags.map((f) => f.id)).toContain("risk:single-name");
      expect(summary.riskFlags.map((f) => f.id)).toContain("risk:top-three");
      const single = summary.riskFlags.find((f) => f.id === "risk:single-name");
      expect(single).toEqual(expect.objectContaining({
        severity: "elevated",
        category: "concentration",
        priority: 100,
        metric: "LLY 70%",
        threshold: "Watch ≥35% · Elevated ≥60% of priced portfolio value",
        basis: "Market value / total priced portfolio value",
      }));
      expect(single?.implication.toLowerCase()).not.toContain("buy");
      expect(single?.implication.toLowerCase()).not.toContain("sell");
    });

    it("surfaces classification coverage as an incomplete read-through, not guessed exposure", () => {
      const summary = buildPortfolioExposureSummary(
        [
          { id: "a", symbol: "LLY", ccy: "USD", mktValue: 50, costValue: 45, dayPL: 1, totalPL: 5, totalPLPct: 11 },
          { id: "b", symbol: "ZZZZ", ccy: "USD", mktValue: 50, costValue: 45, dayPL: 0, totalPL: 5, totalPLPct: 11 },
        ],
        { sectorBySymbol: { LLY: "Healthcare" } },
      );

      const flag = summary.riskFlags.find((f) => f.id === "risk:sector-coverage");
      expect(flag).toEqual(expect.objectContaining({
        category: "classification",
        metric: "50% classified",
        threshold: "Shown when exact sector profile coverage is <70% of priced value",
        basis: "Exact Yahoo profile match only",
      }));
    });
  });

  describe("composition", () => {
    it("exposes a sourced 4-axis composition on the summary", () => {
      const summary = buildPortfolioExposureSummary(
        [
          { id: "a", symbol: "LLY", ccy: "USD", mktValue: 60, costValue: 50, dayPL: 2, totalPL: 10, totalPLPct: 20 },
          { id: "b", symbol: "AAPL", ccy: "USD", mktValue: 40, costValue: 35, dayPL: -1, totalPL: 5, totalPLPct: 14 },
        ],
        {
          sectorBySymbol: { LLY: "Healthcare", AAPL: "Technology" },
          calendarRows: [{ id: "cal-lly", symbol: "LLY", sourceStatus: "calendar-grade" }] as any,
        },
      );
      expect(summary.composition.sector.topBucket?.key).toBe("Healthcare");
      expect(summary.composition.geography.buckets.map((b) => b.key)).toEqual(["USD"]);
      expect(summary.composition.catalyst.buckets.map((b) => b.key)).toEqual(["Bio-linked", "No signal"]);
      expect(summary.composition.catalyst.topBucket?.weight).toBeCloseTo(0.6, 5);
    });
  });
});
