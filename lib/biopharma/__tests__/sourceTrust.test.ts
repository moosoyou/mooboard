import { describe, expect, it } from "vitest";
import type { NewsItem } from "../../types";
import { buildEvent } from "../build";
import { clusterEvents } from "../cluster";
import { selectNewsCandidates } from "../sourceSelection";
import { canOriginateBiopharmaEvent, mentionsCompanyOrTicker } from "../sourceTrust";
import { BIO_BY_SYMBOL } from "../universe";

function item(id: string, headline: string, source: string, url: string, datetime = 1_000): NewsItem {
  return {
    id,
    headline,
    summary: "",
    source,
    url,
    datetime,
  };
}

function eventFrom(item: NewsItem, symbol = "ABBV") {
  const entry = BIO_BY_SYMBOL.get(symbol)!;
  return buildEvent(item, entry, symbol, entry.company);
}

describe("biopharma source trust policy", () => {
  it("allows official, specialist, high-quality mainstream, and official-style syndicated releases to originate primary events", () => {
    expect(
      canOriginateBiopharmaEvent(
        item("official", "AbbVie announces FDA approval for label expansion", "Business Wire", "https://businesswire.com/abbv"),
      ),
    ).toBe(true);
    expect(
      canOriginateBiopharmaEvent(
        item("specialist", "AbbVie reports Phase 3 data in immunology", "Endpoints News", "https://endpts.com/abbv"),
      ),
    ).toBe(true);
    expect(
      canOriginateBiopharmaEvent(
        item("reuters", "AbbVie to acquire Apogee in $10.9 billion deal", "Yahoo", "https://www.reuters.com/business/healthcare-pharmaceuticals/abbv-apogee"),
      ),
    ).toBe(true);
    expect(
      canOriginateBiopharmaEvent(
        item("yahoo-pr", "Pfizer Announces Topline Phase 3 Results for Sigvotatug Vedotin in Previously Treated Metastatic Lung Cancer", "Yahoo", "https://finnhub.io/api/news?id=pfizer-phase-3"),
      ),
    ).toBe(true);
    expect(
      canOriginateBiopharmaEvent(
        item("yahoo-agency-action", "FDA Approves Roche's New Oncology Drug for Earlier-Line Lung Cancer", "Yahoo", "https://finnhub.io/api/news?id=roche-fda-approval"),
      ),
    ).toBe(true);
    expect(
      canOriginateBiopharmaEvent(
        item("cnbc", "U.S. opens tariff probe targeting Germany’s drug pricing policies", "CNBC", "https://www.cnbc.com/drug-pricing-tariff-probe"),
      ),
    ).toBe(false);
  });

  it("detects whether a syndicated headline actually mentions the feed company", () => {
    expect(mentionsCompanyOrTicker("Merck (MRK) Wins FDA Expansions", "MRK", "Merck")).toBe(true);
    expect(mentionsCompanyOrTicker("GSK's Utebzi Wins FDA Nod", "MRK", "Merck")).toBe(false);
    expect(mentionsCompanyOrTicker("Incyte Japan Announces Approval of Minjuvi", "INCY", "Incyte")).toBe(true);
  });

  it("blocks low-signal opinion sources from originating even when the headline mentions a real event", () => {
    expect(
      canOriginateBiopharmaEvent(
        item("fool", "Why AbbVie Is Spending $11 Billion to Buy Apogee", "Yahoo", "https://www.fool.com/investing/abbv-apogee"),
      ),
    ).toBe(false);
    expect(
      canOriginateBiopharmaEvent(
        item("sa", "AbbVie: FDA approval strengthens the bull case", "Seeking Alpha", "https://seekingalpha.com/article/abbv-fda-approval"),
      ),
    ).toBe(false);
  });

  it("allows general-financial publishers only for clean material event headlines, not stock chatter", () => {
    const items = [
      item("fresh-benzinga", "GSK and Spero Therapeutics Announce FDA Approves Utebzi To Treat Complicated UTIs", "Benzinga", "https://benzinga.com/gsk-fda-approval", 1_005),
      item("wire", "GSK and Spero Therapeutics Announce FDA Approves Utebzi To Treat Complicated UTIs", "PR Newswire", "https://prnewswire.com/gsk-fda-approval", 1_004),
      item("analyst", "BMO Capital Upgrades Incyte to Market Perform, Raises Price Target", "Benzinga", "https://benzinga.com/incyte-price-target", 1_003),
    ];

    expect(canOriginateBiopharmaEvent(items[0])).toBe(true);
    expect(canOriginateBiopharmaEvent(items[1])).toBe(true);
    expect(canOriginateBiopharmaEvent(items[2])).toBe(false);
    expect(selectNewsCandidates(items, { recentLimit: 3, scanLimit: 3, maxSelected: 3 }).map((i) => i.id)).toEqual([
      "fresh-benzinga",
      "wire",
    ]);
  });

  it("allows low-tier articles only as coverage when a trusted source anchors the same event", () => {
    const official = eventFrom(
      item("official", "AbbVie to acquire Apogee in $10.9 billion transaction", "Business Wire", "https://businesswire.com/abbv-apogee", 1_000),
    );
    const lowTier = eventFrom(
      item("fool", "Why AbbVie Is Spending $11 Billion to Buy Apogee", "Yahoo", "https://www.fool.com/investing/abbv-apogee", 999),
      "LLY",
    );

    const clustered = clusterEvents([lowTier, official]);

    expect(clustered).toHaveLength(1);
    expect(clustered[0].source.name).toBe("Business Wire");
    expect(clustered[0].coverageCount).toBe(2);
    expect(clustered[0].coverage?.map((c) => c.name)).toContain("Yahoo");
  });

  it("drops standalone low-tier events that lack a trusted anchor", () => {
    const lowTier = eventFrom(
      item("fool", "Why AbbVie Is Spending $11 Billion to Buy Apogee", "Yahoo", "https://www.fool.com/investing/abbv-apogee"),
    );

    expect(clusterEvents([lowTier])).toHaveLength(0);
  });
});
