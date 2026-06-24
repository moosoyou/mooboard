import { describe, expect, it } from "vitest";
import { buildCikMap, secSubmissionToNewsItems } from "../secFilings";

describe("SEC filing news", () => {
  it("builds a ticker to zero-padded CIK map from SEC company_tickers rows", () => {
    const map = buildCikMap({
      "0": { cik_str: 320193, ticker: "AAPL", title: "Apple Inc." },
      "1": { cik_str: 789019, ticker: "MSFT", title: "Microsoft Corp" },
    });

    expect(map.get("AAPL")).toBe("0000320193");
    expect(map.get("MSFT")).toBe("0000789019");
  });

  it("converts material SEC submissions into factual NewsItem rows only", () => {
    const items = secSubmissionToNewsItems(
      {
        cik: "320193",
        name: "Apple Inc.",
        filings: {
          recent: {
            accessionNumber: ["0000320193-26-000001", "0000320193-26-000002"],
            filingDate: ["2026-06-23", "2026-06-22"],
            reportDate: ["2026-06-23", ""],
            form: ["8-K", "4"],
            primaryDocument: ["aapl-20260623.htm", "xslF345X05/doc4.xml"],
            primaryDocDescription: ["Current report", "Insider transaction"],
          },
        },
      },
      "AAPL",
      "Apple Inc.",
    );

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      headline: "Apple Inc. (AAPL) filed Form 8-K",
      summary: "Factual SEC filing record dated 2026-06-23. Report date: 2026-06-23. Document: Current report.",
      source: "SEC",
      related: "AAPL",
      relevanceScope: "company",
      sourceTier: "official",
      confidence: "high",
    });
    expect(items[0].url).toBe("https://www.sec.gov/Archives/edgar/data/320193/000032019326000001/aapl-20260623.htm");
  });
});
