import { describe, expect, it } from "vitest";
import type { NewsItem } from "../../types";
import { selectNewsCandidates } from "../sourceSelection";

function item(id: string, headline: string, ageRank: number, source = "Yahoo", url = `https://example.com/${id}`): NewsItem {
  return {
    id,
    headline,
    summary: "",
    source,
    url,
    // Larger datetime = fresher. ageRank 0 is freshest.
    datetime: 1_000 - ageRank,
  };
}

describe("selectNewsCandidates", () => {
  it("keeps the freshest trusted-source baseline items for timely quantity", () => {
    const items = Array.from({ length: 8 }, (_, i) =>
      item(`n${i}`, `Company announces Phase 3 clinical update ${i}`, i, "Reuters", `https://reuters.com/${i}`),
    );

    expect(selectNewsCandidates(items, { recentLimit: 5, scanLimit: 8, maxSelected: 5 }).map((i) => i.id)).toEqual([
      "n0",
      "n1",
      "n2",
      "n3",
      "n4",
    ]);
  });

  it("scans deeper to rescue high-signal material biopharma events buried behind lower-signal headlines", () => {
    const items = [
      ...Array.from({ length: 18 }, (_, i) =>
        item(`n${i}`, `Eli Lilly shares move in routine market update ${i}`, i),
      ),
      item("n18", "Eli Lilly announces Phase 3 obesity trial met primary endpoint", 18, "PR Newswire", "https://prnewswire.com/lly-phase-3"),
    ];

    expect(selectNewsCandidates(items).map((i) => i.id)).toContain("n18");
  });

  it("does not pad the feed with deeper generic stock opinion when scanning for quality", () => {
    const items = [
      item("n0", "AbbVie announces FDA approval for label expansion", 0, "Business Wire"),
      item("n1", "AbbVie market update", 1),
      item("n2", "AbbVie shares tick up", 2),
      item("n3", "AbbVie dividend watch", 3),
      item("n4", "AbbVie trading volume rises", 4),
      item("n5", "Should you buy AbbVie stock before July?", 5, "Yahoo", "https://fool.com/abbv-buy"),
      item("n6", "AbbVie valuation concerns grow", 6, "Seeking Alpha", "https://seekingalpha.com/abbv"),
    ];

    expect(selectNewsCandidates(items, { recentLimit: 5, scanLimit: 7, maxSelected: 8 }).map((i) => i.id)).toEqual([
      "n0",
    ]);
  });
});
