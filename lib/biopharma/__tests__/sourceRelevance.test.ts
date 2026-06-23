import { describe, it, expect } from "vitest";
import { scoreRelevance, shouldDrop } from "../sourceRelevance";
import { demoEvents } from "../demo";

describe("scoreRelevance — high-quality biopharma sources", () => {
  it("scores wires and specialist trade press high", () => {
    const wire = scoreRelevance({
      headline: "Lilly announces topline Phase 3 results",
      source: "PR Newswire",
    });
    expect(wire.tier).toBe("official_or_wire");
    expect(wire.score).toBeGreaterThanOrEqual(90);

    const bw = scoreRelevance({ headline: "Company enters licensing deal", source: "Business Wire" });
    expect(bw.tier).toBe("official_or_wire");

    const fierce = scoreRelevance({ headline: "FDA approves new therapy", source: "Fierce Biotech" });
    expect(fierce.tier).toBe("specialist");
    expect(fierce.score).toBeGreaterThanOrEqual(100);

    const dive = scoreRelevance({ headline: "Biotech reports Phase 2 data", source: "BioPharma Dive" });
    expect(dive.tier).toBe("specialist");
  });

  it("scores FDA / approval / Phase 3 / collaboration headlines high and relevant", () => {
    const reg = scoreRelevance({
      headline: "FDA grants approval after Phase 3 trial met its primary endpoint",
      source: "Reuters",
    });
    expect(reg.biopharmaRelevant).toBe(true);
    expect(reg.score).toBeGreaterThanOrEqual(100);

    const deal = scoreRelevance({
      headline: "Merck announces licensing collaboration for an oncology antibody",
      source: "Business Wire",
    });
    expect(deal.biopharmaRelevant).toBe(true);
    expect(shouldDrop(deal)).toBe(false);
  });

  it("treats company-announced clinical data updates as material even without explicit phase wording", () => {
    const data = scoreRelevance({
      headline: "BioMarin Announces New Three-Year VOXZOGO Data in Hypochondroplasia",
      source: "Yahoo",
    });

    expect(data.biopharmaRelevant).toBe(true);
    expect(data.materialEventSubstance).toBe(true);
    expect(shouldDrop(data)).toBe(false);
  });
});

describe("scoreRelevance — low-signal stock opinion", () => {
  it("scores a generic 'is this stock a buy?' piece low and drops it", () => {
    const r = scoreRelevance({ headline: "Is Eli Lilly Stock a Buy Now?", source: "Seeking Alpha" });
    expect(r.tier).toBe("opinion_low_signal");
    expect(r.opinionLike).toBe(true);
    expect(r.biopharmaRelevant).toBe(false);
    expect(r.score).toBeLessThanOrEqual(10);
    expect(shouldDrop(r)).toBe(true);
  });

  it("scores price-target-only / analyst-rating-only headlines low", () => {
    const pt = scoreRelevance({
      headline: "Analyst raises price target on Eli Lilly to new high",
      source: "Zacks",
    });
    expect(pt.opinionLike).toBe(true);
    expect(shouldDrop(pt)).toBe(true);

    // Even from a reputable source, a rating-only headline scores low (kept but
    // demoted) rather than leading the feed.
    const rating = scoreRelevance({
      headline: "Eli Lilly given new Buy rating by brokerage",
      source: "Reuters",
    });
    expect(rating.opinionLike).toBe(true);
    expect(rating.score).toBeLessThanOrEqual(30);
  });
});

describe("scoreRelevance — opinion source with real substance", () => {
  it("keeps a Seeking Alpha article with real clinical/deal keywords, but lower priority", () => {
    const sa = scoreRelevance({
      headline: "Eli Lilly's Phase 3 obesity data supports an FDA filing",
      source: "Seeking Alpha",
    });
    expect(sa.biopharmaRelevant).toBe(true);
    // An opinion-publisher article is flagged opinion-like, but a real event
    // (Phase 3 / FDA filing) keeps it in the feed — just downranked + labeled.
    expect(sa.opinionLike).toBe(true);
    expect(sa.materialEventSubstance).toBe(true);
    expect(shouldDrop(sa)).toBe(false); // not auto-discarded

    const wire = scoreRelevance({
      headline: "Eli Lilly's Phase 3 obesity data supports an FDA filing",
      source: "PR Newswire",
    });
    // Same content from a wire outranks the opinion-source version.
    expect(wire.score).toBeGreaterThan(sa.score);
  });
});

describe("aggregator-masked opinion (Finnhub reports 'Yahoo')", () => {
  it("drops 'X vs. Y: Which Stock Is a Better Buy' even when sourced as Yahoo", () => {
    const r = scoreRelevance({
      headline: "Amgen vs. NovoCure: Which Health Care Stock Is a Better Buy in 2026?",
      source: "Yahoo",
    });
    expect(r.opinionLike).toBe(true);
    expect(r.materialEventSubstance).toBe(false);
    expect(shouldDrop(r)).toBe(true);
  });

  it("drops 'What If X Stock's Patent Worries...Growth Engine' narrative pieces", () => {
    const r = scoreRelevance({
      headline: "What If Amgen Stock’s Patent Worries Are Hiding Its Real Growth Engine?",
      source: "Yahoo",
    });
    expect(r.opinionLike).toBe(true);
    expect(r.materialEventSubstance).toBe(false);
    expect(shouldDrop(r)).toBe(true);
  });

  it("flags opinion via the Motley Fool / Seeking Alpha domain even if source is Yahoo", () => {
    const fool = scoreRelevance({
      headline: "3 reasons Amgen looks attractive",
      source: "Yahoo",
      url: "https://www.fool.com/investing/2026/01/05/amgen-analysis/",
    });
    expect(fool.tier).toBe("opinion_low_signal");
    expect(fool.opinionLike).toBe(true);

    const sa = scoreRelevance({
      headline: "Amgen: a closer look",
      source: "Yahoo",
      url: "https://seekingalpha.com/article/123-amgen",
    });
    expect(sa.opinionLike).toBe(true);
  });

  it("keeps an opinion-like headline that carries a real event, but downranked", () => {
    const opinionWithEvent = scoreRelevance({
      headline: "Is Amgen a Buy After FDA Approves New Therapy?",
      source: "Yahoo",
    });
    expect(opinionWithEvent.opinionLike).toBe(true);
    expect(opinionWithEvent.materialEventSubstance).toBe(true);
    expect(shouldDrop(opinionWithEvent)).toBe(false);

    const cleanEvent = scoreRelevance({
      headline: "Amgen Phase 3 trial meets primary endpoint",
      source: "Reuters",
    });
    // The opinion variant must rank below the clean event variant.
    expect(opinionWithEvent.score).toBeLessThan(cleanEvent.score);
  });

  it("does not drop a real FDA/Phase 3 event reported via Yahoo", () => {
    const r = scoreRelevance({
      headline: "Amgen's Phase 3 trial meets primary endpoint in obesity",
      source: "Yahoo",
    });
    expect(r.opinionLike).toBe(false);
    expect(r.materialEventSubstance).toBe(true);
    expect(shouldDrop(r)).toBe(false);
  });

  it("never flags a clinical 'vs.' comparison as opinion", () => {
    const r = scoreRelevance({
      headline: "Drug A improved overall survival vs. chemotherapy in Phase 3",
      source: "Reuters",
    });
    expect(r.opinionLike).toBe(false);
  });
});

describe("filtered feed graceful states", () => {
  it("filters an all-opinion batch down to an empty list (engine then shows the empty state)", () => {
    const batch = [
      { headline: "Is LLY a buy now?", source: "Seeking Alpha" },
      { headline: "3 stocks to buy this week", source: "Motley Fool" },
    ];
    const kept = batch.filter((i) => !shouldDrop(scoreRelevance(i)));
    expect(kept).toHaveLength(0);
  });

  it("demo events all carry a relevance tier and are non-opinion", () => {
    const events = demoEvents();
    expect(events.length).toBeGreaterThan(0);
    for (const e of events) {
      expect(e.relevance).toBeTruthy();
      expect(e.opinionLike).toBe(false);
    }
  });
});
