import { describe, it, expect } from "vitest";
import type { NewsItem } from "../../types";
import type { BiopharmaEvent } from "../types";
import { buildEvent } from "../build";
import { BIO_BY_SYMBOL } from "../universe";
import { clusterEvents, extractDealAmount, extractDealTarget } from "../cluster";

const DT = 1_700_000_000;

function ev(
  id: string,
  headline: string,
  source: string,
  sym = "ABBV",
  summary = "",
  dt = DT,
): BiopharmaEvent {
  const entry = BIO_BY_SYMBOL.get(sym)!;
  const item: NewsItem = { id, headline, summary, source, url: `https://example.com/${id}`, datetime: dt, related: sym };
  return buildEvent(item, entry, sym, entry.company);
}

describe("extraction helpers", () => {
  it("normalizes deal amounts to a canonical key", () => {
    expect(extractDealAmount("AbbVie in $10.9 Billion Deal")?.key).toBe("10.9b");
    expect(extractDealAmount("a $10.9 billion takeover")?.key).toBe("10.9b");
    expect(extractDealAmount("no money here")).toBeNull();
  });
  it("extracts an acquisition target name + key, dropping corporate suffixes", () => {
    expect(extractDealTarget("AbbVie to Acquire Apogee Therapeutics in $10.9B Deal")).toEqual({
      name: "Apogee",
      key: "apogee",
    });
    expect(extractDealTarget("AbbVie strikes $10.9 Billion Deal for Apogee to Strengthen")?.key).toBe("apogee");
  });
});

describe("clusterEvents — same-event dedup", () => {
  it("clusters the three AbbVie–Apogee acquisition articles into one event", () => {
    const events = [
      ev("1", "AbbVie to Acquire Apogee Therapeutics in $10.9 Billion Deal", "Business Wire"),
      ev("2", "AbbVie Goes On The Offensive With $10.9 Billion Takeover", "Yahoo"),
      ev("3", "AbbVie Strikes $10.9 Billion Deal for Apogee to Strengthen Future Immunology Portfolio", "Reuters"),
    ];
    // all three must classify as deals for clustering to apply
    expect(events.every((e) => e.type === "deal")).toBe(true);

    const clustered = clusterEvents(events);
    expect(clustered).toHaveLength(1);
    expect(clustered[0].coverageCount).toBe(3);
    // primary = official/wire (Business Wire) over Reuters/Yahoo
    expect(clustered[0].source.name).toBe("Business Wire");
    expect(clustered[0].coverage).toHaveLength(2);
    const covNames = clustered[0].coverage!.map((c) => c.name).sort();
    expect(covNames).toEqual(["Reuters", "Yahoo"]);
    // coverage preserves headlines + urls
    expect(clustered[0].coverage!.every((c) => c.headline && c.url.startsWith("https://"))).toBe(true);
  });

  it("does NOT merge an acquisition with an FDA approval for the same company", () => {
    const clustered = clusterEvents([
      ev("d", "AbbVie to Acquire Apogee Therapeutics for $10.9 Billion", "Reuters"),
      ev("r", "FDA approves AbbVie therapy for expanded use", "Reuters"),
    ]);
    expect(clustered).toHaveLength(2);
  });

  it("does NOT merge two acquisitions with different targets/amounts", () => {
    const clustered = clusterEvents([
      ev("a", "AbbVie to acquire Apogee for $10.9 billion", "Reuters"),
      ev("b", "AbbVie to acquire Cerevel for $8.7 billion", "Reuters"),
    ]);
    expect(clustered).toHaveLength(2);
  });

  it("picks a reputable primary over general/opinion sources", () => {
    const clustered = clusterEvents([
      ev("y", "AbbVie to acquire Apogee for $10.9 billion", "Yahoo"),
      ev("s", "AbbVie to acquire Apogee for $10.9 billion", "Seeking Alpha"),
      ev("r", "AbbVie to acquire Apogee for $10.9 billion", "Reuters"),
    ]);
    expect(clustered).toHaveLength(1);
    expect(clustered[0].source.name).toBe("Reuters");
    expect(clustered[0].coverageCount).toBe(3);
  });

  it("leaves single-article events as coverageCount 1 with no coverage", () => {
    const clustered = clusterEvents([ev("solo", "Reuters: AbbVie reports Phase 3 clinical data met primary endpoint", "Reuters")]);
    expect(clustered).toHaveLength(1);
    expect(clustered[0].coverageCount).toBe(1);
    expect(clustered[0].coverage).toBeUndefined();
  });

  it("clusters same-ticker regulatory coverage around the same vaccine FDA panel event", () => {
    const clustered = clusterEvents([
      ev("m1", "Moderna’s mRNA flu vaccine passes FDA AdCom, review underway", "Yahoo", "MRNA", "", 2_000),
      ev("m2", "Moderna's Flu Vaccine Clears Key FDA Panel Vote As Advisory Committee Backs Shot 9-0", "Benzinga", "MRNA", "", 1_995),
      ev("m3", "Moderna Announces FDA Advisory Committee Votes Unanimously in Favor of mRNA-1010 Seasonal Flu Vaccine", "Yahoo", "MRNA", "", 1_990),
    ]);
    expect(clustered).toHaveLength(1);
    expect(clustered[0].coverageCount).toBe(3);
  });
});

describe("clusterEvents — cross-ticker deal coverage", () => {
  it("clusters AbbVie–Apogee articles served under ABBV, LLY and REGN into one ABBV event", () => {
    const events = [
      ev("abbv", "AbbVie deepens immunology legacy in $10.9bn Apogee buyout", "Business Wire", "ABBV"),
      ev("lly", "Why AbbVie Is Spending $11 Billion to Buy Apogee Therapeutics", "Yahoo", "LLY"),
      ev("regn", "AbbVie’s $10.9 Billion Apogee Therapeutics Buyout Protects Its Immunology Crown", "Reuters", "REGN"),
    ];
    const clustered = clusterEvents(events);
    expect(clustered).toHaveLength(1);
    expect(clustered[0].coverageCount).toBe(3);
    // re-attributed to the acquirer, not the LLY/REGN feed ticker
    expect(clustered[0].symbol).toBe("ABBV");
    expect(clustered[0].company).toBe("AbbVie");
    expect(clustered[0].coverage).toHaveLength(2);
  });

  it("attributes the card to the acquirer even with NO ABBV-feed article present", () => {
    const clustered = clusterEvents([
      ev("lly", "Why AbbVie Is Spending $11 Billion to Buy Apogee Therapeutics", "Yahoo", "LLY"),
      ev("regn", "AbbVie’s $10.9 Billion Apogee Therapeutics Buyout Protects Its Immunology Crown", "Reuters", "REGN"),
    ]);
    expect(clustered).toHaveLength(1);
    expect(clustered[0].symbol).toBe("ABBV");
    expect(clustered[0].coverageCount).toBe(2);
  });

  it("folds a 'Deal with X' roundup into the same acquisition event", () => {
    const clustered = clusterEvents([
      ev("abbv", "AbbVie deepens immunology legacy in $10.9bn Apogee buyout", "Business Wire", "ABBV"),
      ev("mv", "AbbVie's Deal with Apogee; Regenxbio Moves on Gene Therapy Drug | Stock Movers", "Yahoo", "ABBV"),
    ]);
    expect(clustered).toHaveLength(1);
    expect(clustered[0].coverageCount).toBe(2);
  });

  it("does NOT merge a cross-ticker same-sector mention lacking acquirer+target", () => {
    const clustered = clusterEvents([
      ev("abbv", "AbbVie to acquire Apogee for $10.9 billion", "Reuters", "ABBV"),
      ev("regn", "Regeneron reports Phase 3 oncology data met primary endpoint", "Reuters", "REGN"),
    ]);
    expect(clustered).toHaveLength(2);
  });

  it("does NOT merge different acquirers buying different targets", () => {
    const clustered = clusterEvents([
      ev("a", "AbbVie to acquire Apogee for $10.9 billion", "Reuters", "ABBV"),
      ev("b", "Merck to acquire Harpoon for $0.7 billion", "Reuters", "MRK"),
    ]);
    expect(clustered).toHaveLength(2);
  });
});

describe("clustered deterministic So What", () => {
  it("is event-specific (target + value + theme), not boilerplate", () => {
    const e = ev(
      "1",
      "AbbVie to Acquire Apogee Therapeutics in $10.9 Billion Deal",
      "Business Wire",
      "ABBV",
      "AbbVie will acquire Apogee Therapeutics to deepen its immunology pipeline.",
    );
    expect(e.soWhat.whyItMatters).toContain("$10.9 Billion");
    expect(e.soWhat.whyItMatters).toContain("Apogee");
    expect(e.soWhat.whyItMatters).not.toContain("reshape the pipeline, capital allocation");
  });
});
