import { describe, expect, it } from "vitest";
import type { BiopharmaEvent } from "../types";
import { buildEvent } from "../build";
import { orderEventsNewestFirst } from "../feedOrdering";
import { BIO_BY_SYMBOL } from "../universe";
import type { NewsItem } from "../../types";

function news(id: string, headline: string, source: string, datetime: number): NewsItem {
  return {
    id,
    headline,
    summary: "",
    source,
    url: `https://example.com/${id}`,
    datetime,
    related: "LLY",
  };
}

function event(id: string, headline: string, source: string, datetime: number): BiopharmaEvent {
  const entry = BIO_BY_SYMBOL.get("LLY")!;
  return buildEvent(news(id, headline, source, datetime), entry, "LLY", entry.company);
}

describe("orderEventsNewestFirst", () => {
  it("orders qualified biopharma cards by newest source datetime before relevance score", () => {
    const staleHighQuality = event("old", "Eli Lilly announces Phase 3 obesity trial met primary endpoint", "PR Newswire", 1_000);
    const freshRelevant = event("new", "Eli Lilly announces FDA advisory committee date for obesity therapy", "Yahoo", 1_200);

    expect(orderEventsNewestFirst([staleHighQuality, freshRelevant], 1_300).map((e) => e.id)).toEqual([
      freshRelevant.id,
      staleHighQuality.id,
    ]);
  });

  it("uses relevance and coverage only as tie-breakers within the same timestamp", () => {
    const a = event("a", "Eli Lilly announces Phase 3 data", "Yahoo", 1_100);
    const b = event("b", "Eli Lilly announces FDA approval", "PR Newswire", 1_100);

    expect(orderEventsNewestFirst([a, b], 1_300)[0].source.name).toBe("PR Newswire");
  });
});
