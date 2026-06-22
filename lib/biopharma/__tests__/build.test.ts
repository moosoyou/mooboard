import { describe, it, expect } from "vitest";
import type { NewsItem } from "../../types";
import { buildEvent } from "../build";
import { BIO_BY_SYMBOL } from "../universe";
import { demoEvents } from "../demo";

const lly = BIO_BY_SYMBOL.get("LLY")!;

function news(partial: Partial<NewsItem>): NewsItem {
  return {
    id: "x1",
    headline: "Eli Lilly provides a corporate program update",
    summary: "The company shared an update on its pipeline. Further details to come.",
    source: "Reuters",
    url: "https://example.com/a",
    datetime: 1_700_000_000,
    related: "LLY",
    ...partial,
  };
}

describe("buildEvent", () => {
  it("tags provenance as 'rule' for live-derived events", () => {
    const e = buildEvent(news({}), lly, "LLY", lly.company);
    expect(e.provenance).toBe("rule");
  });

  it("defaults to low confidence when the type is uncertain", () => {
    // No event keywords in headline/summary → uncertain classification.
    const e = buildEvent(news({}), lly, "LLY", lly.company);
    expect(e.type).toBe("commercial");
    expect(e.confidence).toBe("low");
  });

  it("uses the headline as the first verbatim fact and never exceeds 3 facts", () => {
    const e = buildEvent(news({}), lly, "LLY", lly.company);
    expect(e.facts[0]).toBe("Eli Lilly provides a corporate program update");
    expect(e.facts.length).toBeLessThanOrEqual(3);
  });

  it("introduces no synthetic numbers in the deterministic scaffold", () => {
    // Source text is number-free, so neither facts nor So What should contain digits.
    const e = buildEvent(news({}), lly, "LLY", lly.company);
    for (const f of e.facts) expect(f).not.toMatch(/\d/);
    for (const v of Object.values(e.soWhat)) {
      if (typeof v === "string") expect(v).not.toMatch(/\d/);
    }
  });

  it("derives event tags from the event, not the company (BBB shuttle, not Lilly's metabolic tags)", () => {
    const e = buildEvent(
      news({
        headline: "BioArctic and Eli Lilly expand blood-brain barrier shuttle collaboration",
        summary: "The deal targets antibody delivery across the BBB for neurodegeneration.",
        source: "Business Wire",
      }),
      lly,
      "LLY",
      lly.company,
    );
    expect(e.eventTags).toContain("CNS");
    expect(e.eventTags).not.toContain("Diabetes");
    expect(e.eventTags).not.toContain("Incretin");
    // Company-level areas are demoted to labeled exposure context.
    expect(e.companyExposure).toContain("Diabetes");
  });

  it("populates clinical detail only from source-backed cues (phase), leaving comparator null", () => {
    const e = buildEvent(
      news({
        headline: "Merck Phase 3 trial meets primary endpoint",
        summary: "",
        source: "Business Wire",
      }),
      BIO_BY_SYMBOL.get("MRK"),
      "MRK",
      "Merck",
    );
    expect(e.type).toBe("clinical");
    expect(e.detail?.kind).toBe("clinical");
    if (e.detail?.kind === "clinical") {
      expect(e.detail.phase).toBe("Phase 3");
      expect(e.detail.comparator).toBeNull(); // never fabricated
      expect(e.detail.efficacy).toBeNull();
    }
  });
});

describe("demoEvents", () => {
  it("tags every demo event with provenance 'demo' and unique ids", () => {
    const events = demoEvents();
    expect(events.length).toBeGreaterThan(0);
    for (const e of events) expect(e.provenance).toBe("demo");
    expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
  });

  it("keeps facts within the 3-fact limit", () => {
    for (const e of demoEvents()) expect(e.facts.length).toBeLessThanOrEqual(3);
  });
});
