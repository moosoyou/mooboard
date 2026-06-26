import { describe, it, expect } from "vitest";
import { BIO_SEO_SYMBOLS, bioName, slugToTicker, tickerToSlug } from "../seo";

describe("SEO ticker slugs", () => {
  it("slugifies tickers to URL-safe segments", () => {
    expect(tickerToSlug("LLY")).toBe("lly");
    expect(tickerToSlug("RO.SW")).toBe("ro-sw");
    expect(tickerToSlug("4519.T")).toBe("4519-t");
    expect(tickerToSlug("600276.SS")).toBe("600276-ss");
    expect(tickerToSlug("1801.HK")).toBe("1801-hk");
  });

  it("round-trips every universe symbol slug back to its ticker", () => {
    for (const sym of BIO_SEO_SYMBOLS) {
      expect(slugToTicker(tickerToSlug(sym))).toBe(sym);
    }
  });

  it("upper-cases unknown single-segment slugs as a best effort", () => {
    expect(slugToTicker("abcl")).toBe("ABCL");
  });

  it("has a non-empty universe with display names", () => {
    expect(BIO_SEO_SYMBOLS.length).toBeGreaterThan(40);
    expect(bioName("LLY")).toBe("Eli Lilly");
    expect(bioName("ZZZZ")).toBe("ZZZZ"); // fallback to ticker
  });
});
