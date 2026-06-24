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

  it("accepts non-US listed tickers using suffix/base ticker and global official sources", () => {
    const item = news({
      headline: "Tencent Holdings (0700) announces annual results",
      source: "HKEX",
      related: "0700.HK",
    });

    const result = classifyCompanyNews(item, { symbol: "0700.HK", companyName: "Tencent Holdings" });

    expect(result.scope).toBe("company");
    expect(result.sourceTier).toBe("official");
    expect(result.confidence).toBe("high");
  });

  it("rejects analyst-rating and stock-picking chatter even when the ticker is explicit", () => {
    const rating = classifyCompanyNews(
      news({
        headline: "Cantor Fitzgerald reiterates Eli Lilly stock Overweight rating at $1,230",
        summary: "Analyst rating note.",
        source: "Investing.com",
        related: "LLY",
      }),
      { symbol: "LLY", companyName: "Eli Lilly" },
    );
    const roomToRun = classifyCompanyNews(
      news({
        headline: "Nvidia (NVDA) Stock Has Made Early Investors a Fortune. Is There Still Room to Run?",
        summary: "Stock-picking commentary.",
        source: "The Globe and Mail",
        related: "NVDA",
      }),
      { symbol: "NVDA", companyName: "NVIDIA" },
    );
    const investorRightsAlert = classifyCompanyNews(
      news({
        headline: "Investor Rights Alert: Microsoft (MSFT) Faces Securities",
        summary: "Law firm alert.",
        source: "GlobeNewswire",
        related: "MSFT",
      }),
      { symbol: "MSFT", companyName: "Microsoft" },
    );
    const ratingNoTarget = classifyCompanyNews(
      news({
        headline: "Baird reiterates Tesla stock rating ahead of Q2 deliveries",
        summary: "Analyst note.",
        source: "Investing.com",
        related: "TSLA",
      }),
      { symbol: "TSLA", companyName: "Tesla" },
    );
    const boringStory = classifyCompanyNews(
      news({
        headline: "Microsoft’s Boring Stock Story May Be Its Biggest Strength",
        summary: "Stock commentary.",
        source: "Investing.com",
        related: "MSFT",
      }),
      { symbol: "MSFT", companyName: "Microsoft" },
    );
    const ratingNoRatingWord = classifyCompanyNews(
      news({
        headline: "BMO reiterates Pfizer stock Outperform on pipeline strength",
        summary: "Analyst note.",
        source: "Investing.com",
        related: "PFE",
      }),
      { symbol: "PFE", companyName: "Pfizer" },
    );
    const analystCalls = classifyCompanyNews(
      news({
        headline: "Here are Monday's biggest analyst calls: Nvidia, Micron, Ferrari, Rocket Lab, DataDog & more",
        summary: "Roundup of analyst calls.",
        source: "CNBC",
        related: "NVDA",
      }),
      { symbol: "NVDA", companyName: "NVIDIA" },
    );
    const event = classifyCompanyNews(
      news({
        headline: "Pfizer Announces Topline Phase 3 Results for Sigvotatug Vedotin",
        summary: "Pfizer announced Phase 3 clinical data.",
        source: "Business Wire",
        related: "PFE",
      }),
      { symbol: "PFE", companyName: "Pfizer" },
    );

    expect(rating.scope).toBe("rejected");
    expect(roomToRun.scope).toBe("rejected");
    expect(investorRightsAlert.scope).toBe("rejected");
    expect(ratingNoTarget.scope).toBe("rejected");
    expect(boringStory.scope).toBe("rejected");
    expect(ratingNoRatingWord.scope).toBe("rejected");
    expect(analystCalls.scope).toBe("rejected");
    expect(event.scope).toBe("company");
  });

  it("distinguishes trusted search fallback sources from commentary aggregators", () => {
    expect(isTrustedNewsSource("Reuters")).toBe(true);
    expect(isTrustedNewsSource("AP News")).toBe(true);
    expect(isTrustedNewsSource("Barron's")).toBe(true);
    expect(isTrustedNewsSource("Axios")).toBe(true);
    expect(isTrustedNewsSource("HKEX")).toBe(true);
    expect(isTrustedNewsSource("London Stock Exchange")).toBe(true);
    expect(isTrustedNewsSource("Investing.com")).toBe(true);
    expect(isTrustedNewsSource("marketscreener.com")).toBe(true);
    expect(isTrustedNewsSource("FirstWord Pharma")).toBe(true);
    expect(isTrustedNewsSource("TIKR.com")).toBe(false);
    expect(isTrustedNewsSource("AOL.com")).toBe(false);
  });
});
