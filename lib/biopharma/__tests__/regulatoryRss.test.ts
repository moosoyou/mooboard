import { describe, expect, it } from "vitest";
import { parseRssItems } from "../regulatoryRss";

const FDA_SAMPLE = `<?xml version="1.0"?>
<rss version="2.0"><channel>
<title>FDA Press Releases RSS Feed</title>
<item>
  <title>FDA Approves First Oral PCSK9 Inhibitor to Lower LDL Cholesterol in Adults with High Cholesterol</title>
  <link>https://www.fda.gov/news-events/press-announcements/fda-approves-first-oral-pcsk9-inhibitor</link>
  <description>Today, the U.S. Food and Drug Administration approved Lipfendra (enlicitide) tablets.</description>
  <pubDate>Fri, 17 Jul 2026 11:01:17 EDT</pubDate>
  <guid>https://www.fda.gov/news-events/press-announcements/fda-approves-first-oral-pcsk9-inhibitor</guid>
</item>
<item>
  <title>FDA &amp; Partners Announce Something</title>
  <link>https://www.fda.gov/example</link>
  <pubDate>Wed, 15 Jul 2026 17:04:45 EDT</pubDate>
</item>
</channel></rss>`;

const EMA_SAMPLE = `<?xml version="1.0" encoding="utf-8"?>
<rss xmlns:atom="http://www.w3.org/2005/Atom" version="2.0">
<channel><title>News and press releases</title>
<item>
  <title><![CDATA[Meeting highlights from the Committee for Medicinal Products for Human Use (CHMP) 22-25 June 2026]]></title>
  <link>https://www.ema.europa.eu/en/news/meeting-highlights-chmp</link>
  <pubDate>Fri, 26 Jun 2026 08:00:00 +0000</pubDate>
  <guid isPermaLink="false">ema-12345</guid>
</item>
<item>
  <title><![CDATA[Broken item with no link is still kept]]></title>
</item>
<item>
  <link>https://www.ema.europa.eu/en/news/no-title</link>
</item>
</channel></rss>`;

describe("parseRssItems", () => {
  it("parses FDA-style items with all fields", () => {
    const items = parseRssItems(FDA_SAMPLE);
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({
      title: "FDA Approves First Oral PCSK9 Inhibitor to Lower LDL Cholesterol in Adults with High Cholesterol",
      link: "https://www.fda.gov/news-events/press-announcements/fda-approves-first-oral-pcsk9-inhibitor",
      pubDate: "Fri, 17 Jul 2026 11:01:17 EDT",
      guid: "https://www.fda.gov/news-events/press-announcements/fda-approves-first-oral-pcsk9-inhibitor",
      description: "Today, the U.S. Food and Drug Administration approved Lipfendra (enlicitide) tablets.",
    });
  });

  it("decodes named entities in titles", () => {
    const items = parseRssItems(FDA_SAMPLE);
    expect(items[1].title).toBe("FDA & Partners Announce Something");
  });

  it("unwraps CDATA and skips title-less items without failing the feed", () => {
    const items = parseRssItems(EMA_SAMPLE);
    expect(items).toHaveLength(2);
    expect(items[0].title).toContain("Meeting highlights from the Committee for Medicinal Products");
    expect(items[0].guid).toBe("ema-12345");
    expect(items[1].link).toBeNull();
  });

  it("caps the number of items", () => {
    const many = `<rss><channel>${Array.from({ length: 60 }, (_, i) => `<item><title>t${i}</title></item>`).join("")}</channel></rss>`;
    expect(parseRssItems(many, 50)).toHaveLength(50);
  });

  it("returns [] for empty/non-RSS input rather than throwing", () => {
    expect(parseRssItems("")).toEqual([]);
    expect(parseRssItems("<html><body>404</body></html>")).toEqual([]);
  });
});
