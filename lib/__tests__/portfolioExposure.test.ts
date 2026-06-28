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
});
