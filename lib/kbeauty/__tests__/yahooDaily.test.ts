import { describe, expect, it } from "vitest";
import { parseYahooChart } from "../yahooDaily";

/**
 * The provider parse. Shapes copied from a live 278470.KS response
 * (2026-09-29): KRX daily bars are stamped 00:00 UTC with gmtoffset 32400.
 */
const chart = (over: Record<string, unknown> = {}) => ({
  chart: {
    result: [
      {
        meta: { gmtoffset: 32400, exchangeTimezoneName: "Asia/Seoul" },
        timestamp: [1708992000, 1709078400, 1709164800, 1790607600],
        indicators: { quote: [{ close: [63500, null, 59600, 362500] }] },
        events: { splits: { "1730332800": { date: 1730332800, numerator: 5, denominator: 1, splitRatio: "5:1" } } },
        ...over,
      },
    ],
    error: null,
  },
});

describe("parseYahooChart", () => {
  it("dates each bar in exchange-local time and leaves null closes out as gaps", () => {
    const h = parseYahooChart(chart());
    expect(h.bars).toEqual([
      { date: "2024-02-27", close: 63500 },
      { date: "2024-02-29", close: 59600 },
      // 15:00 UTC on the 28th is 00:00 KST on the 29th — the KRX date, not the UTC one.
      { date: "2026-09-29", close: 362500 },
    ]);
  });

  it("keeps the provider's split records for explaining breaks", () => {
    expect(parseYahooChart(chart()).splits).toEqual([{ date: "2024-10-31", ratio: "5:1" }]);
  });

  it("throws on a provider error or an empty answer — never an empty series", () => {
    expect(() => parseYahooChart({ chart: { result: null, error: { description: "No data found, symbol may be delisted" } } })).toThrow(/delisted/);
    expect(() => parseYahooChart({ chart: { result: [], error: null } })).toThrow(/no chart result/);
    expect(() => parseYahooChart(null)).toThrow();
  });
});
