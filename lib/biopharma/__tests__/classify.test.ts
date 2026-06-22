import { describe, it, expect } from "vitest";
import {
  classifyImpact,
  classifyType,
  extractAgency,
  extractDealTerms,
  extractDecision,
  extractPhase,
} from "../classify";

describe("classifyType", () => {
  it("classifies clinical readouts", () => {
    const r = classifyType("Merck Phase 3 trial meets primary endpoint in lung cancer");
    expect(r.type).toBe("clinical");
    expect(r.certain).toBe(true);
  });

  it("classifies deals / M&A", () => {
    expect(classifyType("Pfizer to acquire oncology biotech").type).toBe("deal");
    expect(classifyType("Company signs licensing agreement").type).toBe("deal");
  });

  it("classifies regulatory news and prioritizes it over clinical cues", () => {
    expect(classifyType("FDA approves new therapy").type).toBe("regulatory");
    expect(
      classifyType("FDA approves drug following Phase 3 trial results").type,
    ).toBe("regulatory");
  });

  it("classifies commercial news", () => {
    expect(classifyType("Novo Nordisk reports record quarterly sales").type).toBe(
      "commercial",
    );
  });

  it("classifies forward-looking catalysts", () => {
    expect(
      classifyType("Vertex to present pivotal data at an upcoming conference").type,
    ).toBe("catalyst");
  });

  it("defaults conservatively to low certainty when no keyword matches", () => {
    const r = classifyType("Company announces new board member appointment");
    expect(r.certain).toBe(false);
    expect(r.type).toBe("commercial");
  });
});

describe("classifyImpact", () => {
  it("detects positive", () => {
    expect(classifyImpact("trial meets primary endpoint")).toBe("positive");
  });
  it("detects negative", () => {
    expect(classifyImpact("trial fails to meet endpoint")).toBe("negative");
  });
  it("detects mixed", () => {
    expect(classifyImpact("approval granted but trial misses secondary endpoint")).toBe(
      "mixed",
    );
  });
  it("returns unclear with no sentiment cue", () => {
    expect(classifyImpact("company provides program update")).toBe("unclear");
  });
});

describe("source-backed extraction", () => {
  it("extracts phase only when present, normalizing roman numerals", () => {
    expect(extractPhase("topline Phase 3 data")).toBe("Phase 3");
    expect(extractPhase("phase iii study")).toBe("Phase 3");
    expect(extractPhase("a corporate update")).toBeNull();
  });

  it("extracts agency only when named", () => {
    expect(extractAgency("FDA grants approval")).toBe("FDA");
    expect(extractAgency("EMA review")).toBe("EMA");
    expect(extractAgency("no agency mentioned")).toBeNull();
  });

  it("extracts decision label from explicit cues", () => {
    expect(extractDecision("FDA issues complete response letter")).toBe(
      "Complete Response Letter (CRL)",
    );
    expect(extractDecision("FDA approves the therapy")).toBe("Approval");
    expect(extractDecision("routine update")).toBeNull();
  });
});

describe("extractDealTerms (source-backed, verbatim only)", () => {
  it("extracts AbbVie/Apogee-style acquisition terms when explicitly stated", () => {
    const t = extractDealTerms(
      "AbbVie agreed to acquire Apogee for $90.00 per share, a transaction value of $2.5 billion, " +
        "representing a 40% premium; $400 million upfront and up to $1 billion in milestones with tiered royalties of 12%.",
    );
    expect(t.perShare).toMatch(/\$90\.00 per share/i);
    expect(t.transactionValue).toMatch(/\$2\.5 billion/i);
    expect(t.premium).toMatch(/40% premium/i);
    expect(t.upfront).toMatch(/\$400 million upfront/i);
    expect(t.milestones).toMatch(/\$1 billion in milestones/i);
    expect(t.royalty).toMatch(/12%/);
  });

  it("handles USD wording and 'amount in upfront payment' order, plus 'worth up to'", () => {
    const t = extractDealTerms(
      "BioArctic will receive USD 30 million in upfront payment under the collaboration.",
    );
    expect(t.upfront).toMatch(/USD 30 million/i);

    const w = extractDealTerms("Biogen to acquire RayThera in a deal worth up to $1 billion.");
    expect(w.transactionValue).toMatch(/\$1 billion/i);
  });

  it("returns null for terms not present in the text (never invented)", () => {
    const t = extractDealTerms("Pfizer to acquire an oncology biotech to expand its pipeline.");
    expect(t.perShare).toBeNull();
    expect(t.transactionValue).toBeNull();
    expect(t.upfront).toBeNull();
    expect(t.milestones).toBeNull();
    expect(t.royalty).toBeNull();
    expect(t.premium).toBeNull();
  });
});
