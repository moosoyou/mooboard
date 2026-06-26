import { describe, it, expect } from "vitest";
import { pickMoa } from "../moaTargets";

const chembl = {
  abemaciclib: { asset: "Abemaciclib", chemblId: "CHEMBL3301610", targets: [{ gene: "CDK4", prefName: null }, { gene: "CDK6", prefName: null }] },
  pembrolizumab: { asset: "Pembrolizumab", chemblId: "CHEMBL3137343", targets: [{ gene: "PDCD1", prefName: null }] },
};

const disclosures = {
  brenipatide: { asset: "Brenipatide", target: "CB1", sourceUrl: "https://example.com/pr", quote: "Brenipatide is a CB1 inverse agonist." },
  // An asset present in BOTH tiers — ChEMBL must win.
  abemaciclib: { asset: "Abemaciclib", target: "WRONG", sourceUrl: "https://x", quote: "x" },
};

describe("pickMoa — two-tier resolution (ChEMBL authoritative, disclosure fallback)", () => {
  it("resolves ChEMBL targets, formatted", () => {
    expect(pickMoa("Abemaciclib", chembl, disclosures)).toEqual({ label: "CDK4/6", source: "chembl" });
    expect(pickMoa("Pembrolizumab", chembl, disclosures)).toEqual({ label: "PD-1", source: "chembl" });
  });

  it("prefers ChEMBL over disclosure when both have the asset", () => {
    expect(pickMoa("Abemaciclib", chembl, disclosures)?.source).toBe("chembl");
  });

  it("falls back to a citation-gated disclosure when ChEMBL lacks the asset", () => {
    expect(pickMoa("Brenipatide", chembl, disclosures)).toEqual({
      label: "CB1",
      source: "disclosure",
      citation: { url: "https://example.com/pr", quote: "Brenipatide is a CB1 inverse agonist." },
    });
  });

  it("matches via a parenthetical-stripped key", () => {
    expect(pickMoa("Pembrolizumab (MK-3475)", chembl, disclosures)?.label).toBe("PD-1");
  });

  it("returns null when neither tier resolves the asset", () => {
    expect(pickMoa("Unobtainium", chembl, disclosures)).toBeNull();
  });
});
