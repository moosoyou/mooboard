import { describe, expect, it } from "vitest";
import { buildPortfolioComposition } from "../portfolioComposition";
import type { PortfolioExposureInputRow } from "../portfolioExposure";

function row(partial: Partial<PortfolioExposureInputRow> & { symbol: string; mktValue: number }): PortfolioExposureInputRow {
  return {
    id: partial.symbol,
    ccy: "USD",
    costValue: partial.mktValue,
    dayPL: 0,
    totalPL: 0,
    totalPLPct: 0,
    ...partial,
  };
}

describe("portfolioComposition", () => {
  it("groups by sourced sector with day-P&L attribution and a top bucket", () => {
    const comp = buildPortfolioComposition(
      [
        row({ symbol: "LLY", mktValue: 40, dayPL: 2 }),
        row({ symbol: "NVDA", mktValue: 35, dayPL: -3 }),
        row({ symbol: "AAPL", mktValue: 25, dayPL: 1 }),
      ],
      { sectorBySymbol: { LLY: "Healthcare", NVDA: "Technology", AAPL: "Technology" } },
    );
    const sectors = comp.sector.buckets.map((b) => [b.key, b.value, b.dayPL]);
    expect(sectors).toEqual([
      ["Technology", 60, -2],
      ["Healthcare", 40, 2],
    ]);
    expect(comp.sector.topBucket?.key).toBe("Technology");
    expect(comp.sector.classifiedWeight).toBeCloseTo(1, 5);
    // Healthcare bucket day move: 2 / (40 - 2) ≈ 5.26%
    const hc = comp.sector.buckets.find((b) => b.key === "Healthcare")!;
    expect(hc.dayPLPct).toBeCloseTo((2 / 38) * 100, 4);
  });

  it("buckets non-equity by asset class and unknown equities as Unclassified (sunk to bottom)", () => {
    const comp = buildPortfolioComposition([
      row({ symbol: "ZZZZ", mktValue: 50 }),
      row({ symbol: "BTC-USD", mktValue: 30 }),
      row({ symbol: "GC=F", mktValue: 20 }),
    ]);
    const keys = comp.sector.buckets.map((b) => b.key);
    expect(keys).toEqual(["Crypto", "Commodity", "Unclassified"]);
    expect(comp.sector.buckets.at(-1)).toEqual(expect.objectContaining({ key: "Unclassified", residual: true }));
    expect(comp.sector.classifiedWeight).toBeCloseTo(0.5, 5);
    expect(comp.sector.topBucket?.key).toBe("Crypto");
  });

  it("buckets size by market cap in fixed order, missing caps as Unclassified", () => {
    const comp = buildPortfolioComposition(
      [
        row({ symbol: "A", mktValue: 10 }),
        row({ symbol: "B", mktValue: 10 }),
        row({ symbol: "C", mktValue: 10 }),
        row({ symbol: "D", mktValue: 10 }),
        row({ symbol: "E", mktValue: 10 }),
      ],
      { marketCapBySymbol: { A: 500e9, B: 50e9, C: 5e9, D: 1e9 } },
    );
    expect(comp.size.buckets.map((b) => b.key)).toEqual(["Mega", "Large", "Mid", "Small", "Unclassified"]);
    expect(comp.size.classifiedWeight).toBeCloseTo(0.8, 5);
  });

  it("groups geography by listing currency", () => {
    const comp = buildPortfolioComposition([
      row({ symbol: "LLY", ccy: "USD", mktValue: 60 }),
      row({ symbol: "NVO", ccy: "DKK", mktValue: 40 }),
    ]);
    expect(comp.geography.buckets.map((b) => [b.key, b.value])).toEqual([
      ["USD", 60],
      ["DKK", 40],
    ]);
  });

  it("splits catalyst overlap into bio-linked vs no-signal (residual)", () => {
    const comp = buildPortfolioComposition(
      [
        row({ symbol: "LLY", mktValue: 60 }),
        row({ symbol: "AAPL", mktValue: 40 }),
      ],
      { bioLinkedSymbols: new Set(["LLY"]) },
    );
    expect(comp.catalyst.buckets.map((b) => b.key)).toEqual(["Bio-linked", "No signal"]);
    expect(comp.catalyst.topBucket?.key).toBe("Bio-linked");
    expect(comp.catalyst.classifiedWeight).toBeCloseTo(0.6, 5);
    expect(comp.catalyst.buckets.find((b) => b.key === "No signal")?.residual).toBe(true);
  });

  it("ignores unpriced rows (never invents weight)", () => {
    const comp = buildPortfolioComposition(
      [
        row({ symbol: "LLY", mktValue: 0 }),
        row({ symbol: "AAPL", mktValue: 100 }),
      ],
      { sectorBySymbol: { LLY: "Healthcare", AAPL: "Technology" } },
    );
    expect(comp.sector.buckets.map((b) => b.key)).toEqual(["Technology"]);
  });
});
