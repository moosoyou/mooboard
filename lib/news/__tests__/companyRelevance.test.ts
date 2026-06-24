import { describe, expect, it } from "vitest";
import type { NewsItem } from "../../types";
import { annotateCompanyNews, classifyCompanyNews, isLowQualityNewsItem, isTrustedNewsSource } from "../companyRelevance";

function news(partial: Partial<NewsItem>): NewsItem {
  return {
    id: partial.id ?? "n1",
    headline: partial.headline ?? "",
    summary: partial.summary ?? "",
    source: partial.source ?? "Reuters",
    url: partial.url ?? "https://example.com",
    datetime: partial.datetime ?? 1_700_000_000,
    related: partial.related,
  };
}

describe("company news relevance", () => {
  it("accepts high-quality company-specific material news", () => {
    const item = news({
      headline: "Apple raises quarterly guidance as iPhone demand improves",
      source: "Reuters",
      related: "AAPL",
    });

    const result = classifyCompanyNews(item, { symbol: "AAPL", companyName: "Apple" });

    expect(result.scope).toBe("company");
    expect(result.confidence).toBe("high");
    expect(result.reasons).toContain("material event cue");
  });

  it("rejects excluded syndicated/opinion sources even when the company is mentioned", () => {
    const item = news({
      headline: "Apple Stock: Is It A Buy After The Latest Rally?",
      source: "Benzinga",
      related: "AAPL",
    });

    const result = classifyCompanyNews(item, { symbol: "AAPL", companyName: "Apple" });

    expect(result.scope).toBe("rejected");
    expect(result.sourceTier).toBe("excluded-opinion");

    const compactSource = classifyCompanyNews(
      news({ headline: "Apple earnings estimate lifted", source: "SeekingAlpha", related: "AAPL" }),
      { symbol: "AAPL", companyName: "Apple" },
    );
    expect(compactSource.scope).toBe("rejected");

    const fallbackJunk = classifyCompanyNews(
      news({ headline: "Apple (AAPL) Stock Could Be Overvalued", source: "simplywall.st", related: "AAPL" }),
      { symbol: "AAPL", companyName: "Apple" },
    );
    expect(fallbackJunk.scope).toBe("rejected");
  });

  it("rejects stock-picking opinion headlines from otherwise unknown sources", () => {
    const item = news({
      headline: "Is Nvidia Stock a Buy Before Earnings?",
      source: "Random Investing Blog",
      related: "NVDA",
    });

    const result = classifyCompanyNews(item, { symbol: "NVDA", companyName: "NVIDIA" });

    expect(result.scope).toBe("rejected");
    expect(result.reasons).toContain("stock-picking opinion");
  });

  it("does not treat provider related ticker as enough for random market backdrop", () => {
    const item = news({
      headline: "Nasdaq futures climb as traders await Fed rate decision",
      source: "Reuters",
      related: "AAPL",
    });

    const result = classifyCompanyNews(item, { symbol: "AAPL", companyName: "Apple" });

    expect(result.scope).toBe("market");
    expect(result.reasons).toContain("market backdrop");
  });

  it("guards ambiguous tickers from accidental word matches", () => {
    const item = news({
      headline: "Stocks are on track for gains as chipmakers rally",
      source: "Reuters",
      related: "ON",
    });

    const result = classifyCompanyNews(item, { symbol: "ON", companyName: "ON Semiconductor" });

    expect(result.scope).not.toBe("company");
  });

  it("filters rejected rows before returning ticker-specific company news", () => {
    const items = annotateCompanyNews(
      [
        news({ id: "good", headline: "Apple unveils new iPhone lineup", source: "Reuters", related: "AAPL" }),
        news({ id: "bad", headline: "Nasdaq futures climb as Fed decision nears", source: "Reuters", related: "AAPL" }),
        news({ id: "opinion", headline: "Apple Stock: Is It A Buy?", source: "Zacks", related: "AAPL" }),
      ],
      { symbol: "AAPL", companyName: "Apple" },
    );

    expect(items.map((item) => item.id)).toEqual(["good"]);
    expect(items[0].relevanceScope).toBe("company");
  });

  it("flags stock-picking and lifestyle clutter as low-quality even in the market feed", () => {
    expect(
      isLowQualityNewsItem(news({ headline: "Here's why we decided to put money to work in Tuesday's pullback", source: "CNBC" })),
    ).toBe(true);
    expect(
      isLowQualityNewsItem(news({ headline: "Highly successful people do 5 things to get luckier", source: "CNBC" })),
    ).toBe(true);
    expect(isLowQualityNewsItem(news({ headline: "US stocks fall as Fed decision nears", source: "Reuters" }))).toBe(false);
  });

  it("distinguishes trusted search fallback sources from commentary aggregators", () => {
    expect(isTrustedNewsSource("Reuters")).toBe(true);
    expect(isTrustedNewsSource("AP News")).toBe(true);
    expect(isTrustedNewsSource("Barron's")).toBe(true);
    expect(isTrustedNewsSource("Axios")).toBe(true);
    expect(isTrustedNewsSource("TIKR.com")).toBe(false);
    expect(isTrustedNewsSource("AOL.com")).toBe(false);
  });
});
