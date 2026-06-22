import { describe, it, expect } from "vitest";
import {
  classifyImpact,
  classifyType,
  extractAgency,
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
