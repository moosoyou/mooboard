import { describe, expect, it } from "vitest";
import { buildCompanyDisclosureSearchUrl, buildCompanyNewsSearchUrl, parseGoogleNewsRss } from "../searchFallback";

describe("company news search fallback", () => {
  it("builds a per-symbol company search URL", () => {
    const url = buildCompanyNewsSearchUrl("AAPL", "Apple");
    expect(url).toContain("news.google.com/rss/search");
    expect(decodeURIComponent(url)).toContain('"Apple" OR AAPL stock when:14d');
    expect(url).toContain("ceid=US:en");
  });

  it("builds a region-aware company search URL for non-US listed symbols", () => {
    const url = buildCompanyNewsSearchUrl("0700.HK", "Tencent Holdings Limited");
    const decoded = decodeURIComponent(url);
    expect(decoded).toContain('"Tencent Holdings Limited" OR "Tencent" OR 0700.HK OR 0700 stock when:14d');
    expect(url).toContain("hl=en-HK");
    expect(url).toContain("gl=HK");
    expect(url).toContain("ceid=HK:en");
  });

  it("builds a region-aware disclosure search URL with exchange/regulator terms", () => {
    const hk = decodeURIComponent(buildCompanyDisclosureSearchUrl("0700.HK", "Tencent Holdings Limited"));
    expect(hk).toContain('"Tencent Holdings Limited" OR "Tencent" (0700.HK OR 0700)');
    expect(hk).toContain("filing OR disclosure OR announcement OR results OR report");
    expect(hk).toContain('"HKEX" OR "Hong Kong Stock Exchange"');

    const london = decodeURIComponent(buildCompanyDisclosureSearchUrl("AZN.L", "AstraZeneca PLC"));
    expect(london).toContain('"AstraZeneca PLC" OR "AstraZeneca" (AZN.L OR AZN)');
    expect(london).toContain('"London Stock Exchange" OR "RNS"');
  });

  it("parses Google News RSS items into NewsItem rows", () => {
    const xml = `<?xml version="1.0"?><rss><channel>
      <item>
        <title>Apple unveils new iPhone lineup - Reuters</title>
        <link>https://news.google.com/rss/articles/abc</link>
        <guid>abc</guid>
        <pubDate>Tue, 23 Jun 2026 12:00:00 GMT</pubDate>
        <source url="https://reuters.com">Reuters</source>
        <description>&lt;a href="https://reuters.com"&gt;Apple unveils new iPhone lineup&lt;/a&gt;</description>
      </item>
    </channel></rss>`;

    const items = parseGoogleNewsRss(xml, "AAPL");

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      headline: "Apple unveils new iPhone lineup",
      source: "Reuters",
      related: "AAPL",
      url: "https://news.google.com/rss/articles/abc",
    });
    expect(items[0].datetime).toBeGreaterThan(0);
  });
});
