import { describe, expect, it } from "vitest";
import {
  buildOfficialCompanySearchUrl,
  officialCompanyNewsFromRss,
  officialDomainsForSymbol,
} from "../officialCompanyNews";

describe("official company news lane", () => {
  it("maps core symbols to verified company-owned IR/newsroom domains", () => {
    expect(officialDomainsForSymbol("AAPL")).toEqual(
      expect.arrayContaining(["apple.com/newsroom", "investor.apple.com"]),
    );
    expect(officialDomainsForSymbol("NVDA")).toEqual(
      expect.arrayContaining(["nvidianews.nvidia.com", "investor.nvidia.com"]),
    );
    expect(officialDomainsForSymbol("LLY")).toEqual(
      expect.arrayContaining(["investor.lilly.com", "lilly.com/news"]),
    );
  });

  it("builds a Google News RSS query constrained to official domains", () => {
    const built = buildOfficialCompanySearchUrl("LLY", "Eli Lilly");
    expect(built).toBeDefined();
    const url = decodeURIComponent(built!);

    expect(url).toContain("news.google.com/rss/search");
    expect(url).toContain("site:investor.lilly.com");
    expect(url).toContain("site:lilly.com/news");
    expect(url).toContain('"Eli Lilly"');
    expect(url).toContain("when:30d");
  });

  it("turns official-domain RSS rows into source-constrained factual company news", () => {
    const xml = `<?xml version="1.0"?><rss><channel>
      <item>
        <title><![CDATA[Lilly Announces New Phase 3 Data - Eli Lilly and Company]]></title>
        <link>https://investor.lilly.com/news-releases/news-release-details/lilly-announces-new-phase-3-data</link>
        <guid>lly-phase3</guid>
        <pubDate>Tue, 23 Jun 2026 13:00:00 GMT</pubDate>
        <description><![CDATA[Lilly announced Phase 3 data.]]></description>
        <source>Eli Lilly and Company</source>
      </item>
      <item>
        <title><![CDATA[Fake repost - Random Blog]]></title>
        <link>https://random.example.com/lilly-announces-new-phase-3-data</link>
        <guid>random</guid>
        <pubDate>Tue, 23 Jun 2026 14:00:00 GMT</pubDate>
        <description>Not official.</description>
        <source>Random Blog</source>
      </item>
    </channel></rss>`;

    const items = officialCompanyNewsFromRss(xml, "LLY", "Eli Lilly");

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: "official-lly-phase3",
      headline: "Lilly Announces New Phase 3 Data",
      summary: "Official company source. Lilly announced Phase 3 data.",
      source: "Investor Relations",
      related: "LLY",
      relevanceScope: "company",
      relevanceScore: 96,
      sourceTier: "official",
      confidence: "high",
    });
    expect(items[0].url).toBe("https://investor.lilly.com/news-releases/news-release-details/lilly-announces-new-phase-3-data");
  });

  it("excludes official-domain archive/profile pages that are not factual company events", () => {
    const xml = `<?xml version="1.0"?><rss><channel>
      <item>
        <title><![CDATA[Microsoft Source, Author at Source Asia - Page 67 of 68]]></title>
        <link>https://news.microsoft.com/source-asia/author/microsoft-source/page/67/</link>
        <guid>msft-author-page</guid>
        <pubDate>Tue, 23 Jun 2026 13:00:00 GMT</pubDate>
        <description>Archive page.</description>
        <source>Microsoft</source>
      </item>
      <item>
        <title><![CDATA[Microsoft announces quarterly dividend - Microsoft News]]></title>
        <link>https://news.microsoft.com/2026/06/23/microsoft-announces-quarterly-dividend/</link>
        <guid>msft-dividend</guid>
        <pubDate>Tue, 23 Jun 2026 14:00:00 GMT</pubDate>
        <description>Microsoft Corp. announced a quarterly dividend.</description>
        <source>Microsoft</source>
      </item>
    </channel></rss>`;

    const items = officialCompanyNewsFromRss(xml, "MSFT", "Microsoft");

    expect(items.map((item) => item.headline)).toEqual(["Microsoft announces quarterly dividend"]);
  });

  it("returns no rows for symbols without curated official domains", () => {
    expect(officialDomainsForSymbol("UNKNOWN")).toEqual([]);
    expect(buildOfficialCompanySearchUrl("UNKNOWN", "Unknown Co")).toBeUndefined();
  });
});
