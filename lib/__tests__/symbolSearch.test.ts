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

  it("does not turn company-name misses into fake demo tickers", () => {
    expect(isTickerLikeQuery("AAPL")).toBe(true);
    expect(isTickerLikeQuery("0460.HK")).toBe(true);
    expect(isTickerLikeQuery("Sihuan Pharma")).toBe(false);
    expect(isTickerLikeQuery("Sichuan Biokin")).toBe(false);
  });
});
