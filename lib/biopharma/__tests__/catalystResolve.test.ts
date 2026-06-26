import { describe, it, expect } from "vitest";
import {
  distinctiveAnchor,
  expandAbbreviations,
  priorityForPhase,
  shouldQueryCatalysts,
  sponsorMatches,
  sponsorQuery,
} from "../catalystResolve";

describe("sponsorQuery", () => {
  it("strips legal suffixes and punctuation", () => {
    expect(sponsorQuery("Eli Lilly and Company")).toBe("Eli Lilly");
    expect(sponsorQuery("Vertex Pharmaceuticals Incorporated")).toBe("Vertex Pharmaceuticals");
    expect(sponsorQuery("Novo Nordisk A/S")).toBe("Novo Nordisk");
    expect(sponsorQuery("Roche Holding AG")).toBe("Roche");
  });

  it("handles international corporate forms", () => {
    expect(sponsorQuery("Bayer AG")).toBe("Bayer");
    expect(sponsorQuery("Sanofi S.A.")).toBe("Sanofi");
    expect(sponsorQuery("Takeda Pharmaceutical Company Limited")).toBe("Takeda Pharmaceutical");
  });

  it("expands abbreviations CT.gov indexes in full (fixes the Hanmi 'Pharm.' miss)", () => {
    // Yahoo renders these abbreviated; CT.gov files the full word.
    expect(sponsorQuery("Hanmi Pharm. Co., Ltd.")).toBe("Hanmi Pharmaceutical");
    expect(sponsorQuery("Chong Kun Dang Pharm. Co., Ltd.")).toBe("Chong Kun Dang Pharmaceutical");
    // Whole-word only — never alters "Pharma" / "Pharmaceuticals".
    expect(sponsorQuery("Vertex Pharmaceuticals Incorporated")).toBe("Vertex Pharmaceuticals");
    expect(expandAbbreviations("Genmab Pharma")).toBe("Genmab Pharma");
  });

  it("returns empty for empty/null input", () => {
    expect(sponsorQuery("")).toBe("");
    expect(sponsorQuery(null)).toBe("");
    expect(sponsorQuery(undefined)).toBe("");
  });
});

describe("distinctiveAnchor (fallback query)", () => {
  it("returns the most distinctive ≥4-char non-generic token", () => {
    expect(distinctiveAnchor("Hanmi Pharm. Co., Ltd.")).toBe("hanmi");
    expect(distinctiveAnchor("Eli Lilly and Company")).toBe("lilly");
  });
  it("returns empty when nothing is distinctive enough", () => {
    expect(distinctiveAnchor("Pharmaceuticals Inc")).toBe("");
    expect(distinctiveAnchor("")).toBe("");
  });

  it("prefers the brand token over a geographic prefix", () => {
    // "Jiangsu" (province) must not become the fallback anchor over the brand.
    expect(distinctiveAnchor("Jiangsu Hengrui Pharmaceuticals Co., Ltd.")).toBe("hengrui");
    expect(distinctiveAnchor("Shanghai Junshi Biosciences")).toBe("junshi");
  });
});

describe("sponsorMatches — geography is not a brand anchor", () => {
  it("does NOT match different companies that share only a province", () => {
    expect(sponsorMatches("Jiangsu Hengrui Pharmaceuticals Co.,Ltd", "Jiangsu Simcere Pharmaceutical Co., Ltd.")).toBe(false);
    expect(sponsorMatches("Jiangsu Hengrui", "Jiangsu Hansoh Pharmaceutical Co., Ltd.")).toBe(false);
  });
  it("still matches the same brand across different group entities/regions", () => {
    expect(sponsorMatches("Jiangsu Hengrui", "Shanghai Hengrui Pharmaceutical Co., Ltd.")).toBe(true);
    expect(sponsorMatches("Hengrui", "Jiangsu HengRui Medicine Co., Ltd.")).toBe(true);
  });
});

describe("sponsorMatches", () => {
  it("matches on the brand anchor across suffix variation", () => {
    expect(sponsorMatches("Vertex Pharmaceuticals", "Vertex Pharmaceuticals Incorporated")).toBe(true);
    expect(sponsorMatches("Eli Lilly and Company", "Eli Lilly")).toBe(true);
    expect(sponsorMatches("AstraZeneca", "AstraZeneca AB")).toBe(true);
  });

  it("rejects a mismatched sponsor (false-positive guard)", () => {
    expect(sponsorMatches("Pfizer", "Moderna, Inc.")).toBe(false);
    expect(sponsorMatches("Regeneron Pharmaceuticals", "Sanofi")).toBe(false);
  });

  it("matches an abbreviated Yahoo name to the full CT.gov lead sponsor (Hanmi)", () => {
    expect(sponsorMatches("Hanmi Pharm. Co., Ltd.", "Hanmi Pharmaceutical Company Limited")).toBe(true);
    // and does NOT bleed across two different "… Pharm" sponsors (pharm is generic once expanded)
    expect(sponsorMatches("Hanmi Pharm", "Yuhan Pharmaceutical")).toBe(false);
  });

  it("matches verified sponsor aliases against their CT.gov lead-sponsor names", () => {
    // Aliases used by the catalyst engine for subsidiary / local-name sponsors.
    expect(sponsorMatches("Janssen", "Janssen Research & Development, LLC")).toBe(true);
    expect(sponsorMatches("ModernaTX", "ModernaTX, Inc.")).toBe(true);
    expect(sponsorMatches("Hoffmann-La Roche", "Hoffmann-La Roche")).toBe(true);
    expect(sponsorMatches("UCB Biopharma", "UCB Biopharma SRL")).toBe(true);
    expect(sponsorMatches("Jiangsu HengRui", "Jiangsu HengRui Medicine Co., Ltd.")).toBe(true);
    expect(sponsorMatches("Chia Tai Tianqing", "Chia Tai Tianqing Pharmaceutical Group Co., Ltd.")).toBe(true);
  });

  it("does not match on generic domain words alone", () => {
    // Both contain "Pharmaceuticals"/"Therapeutics" but no shared brand token.
    expect(sponsorMatches("Acme Pharmaceuticals", "Globex Pharmaceuticals")).toBe(false);
    expect(sponsorMatches("Arcus Biosciences", "Mirati Therapeutics")).toBe(false);
  });

  it("returns false when either side is empty or all-generic", () => {
    expect(sponsorMatches("", "Pfizer")).toBe(false);
    expect(sponsorMatches("Pfizer", "")).toBe(false);
    expect(sponsorMatches("Pharmaceuticals", "Therapeutics")).toBe(false);
  });
});

describe("shouldQueryCatalysts", () => {
  it("queries when industry is unknown (international names often lack it)", () => {
    expect(shouldQueryCatalysts(undefined)).toBe(true);
    expect(shouldQueryCatalysts(null)).toBe(true);
    expect(shouldQueryCatalysts("")).toBe(true);
  });

  it("queries healthcare industries", () => {
    expect(shouldQueryCatalysts("Biotechnology")).toBe(true);
    expect(shouldQueryCatalysts("Pharmaceuticals")).toBe(true);
    expect(shouldQueryCatalysts("Drug Manufacturers—General")).toBe(true);
    expect(shouldQueryCatalysts("Medical Devices")).toBe(true);
  });

  it("skips clearly non-healthcare industries", () => {
    expect(shouldQueryCatalysts("Automobiles")).toBe(false);
    expect(shouldQueryCatalysts("Banking")).toBe(false);
    expect(shouldQueryCatalysts("Semiconductors")).toBe(false);
  });
});

describe("priorityForPhase", () => {
  it("maps Phase 3 to high and Phase 2 to medium", () => {
    expect(priorityForPhase("Phase 3")).toBe("high");
    expect(priorityForPhase("Phase 2 / Phase 3")).toBe("high"); // contains a 3
    expect(priorityForPhase("Phase 2")).toBe("medium");
  });

  it("falls back to recruitment status, else low", () => {
    expect(priorityForPhase(null, "RECRUITING")).toBe("medium");
    expect(priorityForPhase(null, "ACTIVE_NOT_RECRUITING")).toBe("medium");
    expect(priorityForPhase(null, "COMPLETED")).toBe("low");
    expect(priorityForPhase(null)).toBe("low");
  });
});
