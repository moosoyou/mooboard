import { describe, expect, it } from "vitest";
import { isTickerLikeQuery, mapYahooSearchQuotes } from "../symbolSearch";

describe("Yahoo-backed equity symbol search helpers", () => {
  it("maps Sihuan Pharma to the HKEX Yahoo ticker", () => {
    const rows = mapYahooSearchQuotes([
      {
        symbol: "0460.HK",
        shortname: "SIHUAN PHARM",
        longname: "Sihuan Pharmaceutical Holdings Group Ltd.",
        quoteType: "EQUITY",
        exchDisp: "Hong Kong",
      },
    ]);

    expect(rows).toEqual([
      {
        symbol: "0460.HK",
        description: "Sihuan Pharmaceutical Holdings Group Ltd.",
        type: "Common Stock",
      },
    ]);
  });

  it("maps Biokin to the Shanghai STAR Yahoo ticker", () => {
    const rows = mapYahooSearchQuotes([
      {
        symbol: "688506.SS",
        shortname: "SICHUAN BIOKIN PHARMACEUTICAL C",
        longname: "Sichuan Biokin Pharmaceutical Co., Ltd.",
        quoteType: "EQUITY",
        exchDisp: "Shanghai",
      },
    ]);

    expect(rows[0]).toMatchObject({
      symbol: "688506.SS",
      description: "Sichuan Biokin Pharmaceutical Co., Ltd.",
      type: "Common Stock",
    });
  });

  it("drops OTC/pink-sheet foreign-ordinary duplicates but keeps the real listing", () => {
    const quotes = [
      // The HKEX listing we want to keep.
      { symbol: "2269.HK", longname: "WuXi Biologics (Cayman) Inc.", quoteType: "EQUITY", exchange: "HKG", exchDisp: "Hong Kong" },
      // OTC duplicate (WXIBF) — drop.
      { symbol: "WXIBF", longname: "WuXi Biologics (Cayman) Inc.", quoteType: "EQUITY", exchange: "PNK", exchDisp: "OTC Markets" },
      // Unsponsored ADR via the "OID" other-OTC venue (e.g. NSRGY) — drop.
      { symbol: "NSRGY", longname: "Nestlé S.A.", quoteType: "EQUITY", exchange: "OID", exchDisp: "OID" },
      // A genuine NYSE-listed ADR — keep.
      { symbol: "BABA", longname: "Alibaba Group Holding Limited", quoteType: "EQUITY", exchange: "NYQ", exchDisp: "NYSE" },
    ];
    expect(mapYahooSearchQuotes(quotes).map((r) => r.symbol)).toEqual(["2269.HK", "BABA"]);
  });

  it("records dropped OTC tickers in `seen` so a later source skips them too", () => {
    const seen = new Set<string>();
    mapYahooSearchQuotes(
      [{ symbol: "WXIBF", longname: "WuXi Biologics (Cayman) Inc.", quoteType: "EQUITY", exchange: "PNK", exchDisp: "OTC Markets" }],
      seen,
    );
    expect(seen.has("WXIBF")).toBe(true);
  });

  it("does not turn company-name misses into fake demo tickers", () => {
    expect(isTickerLikeQuery("AAPL")).toBe(true);
    expect(isTickerLikeQuery("0460.HK")).toBe(true);
    expect(isTickerLikeQuery("Sihuan Pharma")).toBe(false);
    expect(isTickerLikeQuery("Sichuan Biokin")).toBe(false);
  });
});
