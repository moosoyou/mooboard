import { describe, it, expect } from "vitest";
import { formatTargets, type MoaTargetFact } from "../moaFormat";

const t = (gene: string | null, prefName: string | null = null): MoaTargetFact => ({ gene, prefName });

describe("formatTargets — render ChEMBL target facts cleanly", () => {
  it("maps a gene symbol to its clinical shorthand", () => {
    expect(formatTargets([t("PDCD1")])).toBe("PD-1");
    expect(formatTargets([t("ERBB2")])).toBe("HER2");
    expect(formatTargets([t("GLP1R")])).toBe("GLP-1");
  });

  it("leaves a gene symbol unchanged when it already reads conventionally", () => {
    expect(formatTargets([t("EGFR")])).toBe("EGFR");
    expect(formatTargets([t("KRAS")])).toBe("KRAS");
  });

  it("collapses sibling kinases sharing an alpha prefix", () => {
    expect(formatTargets([t("CDK4"), t("CDK6")])).toBe("CDK4/6");
    expect(formatTargets([t("FGFR1"), t("FGFR2"), t("FGFR3")])).toBe("FGFR1/2/3");
  });

  it("renders an antigen + CD3 engager as ANTIGEN×CD3 (antigen first)", () => {
    // ChEMBL lists CD3 first for teclistamab; output should still read BCMA×CD3.
    expect(formatTargets([t("CD3E"), t("TNFRSF17")])).toBe("BCMA×CD3");
  });

  it("maps the incretin dual agonist to GIP/GLP-1", () => {
    expect(formatTargets([t("GIPR"), t("GLP1R")])).toBe("GIP/GLP-1");
  });

  it("dedupes repeated targets (e.g. two PARP isoforms → one token)", () => {
    expect(formatTargets([t("PARP1"), t("PARP2")])).toBe("PARP");
  });

  it("labels an antigen + cytotoxic payload as an ADC", () => {
    // trastuzumab deruxtecan: ERBB2 antibody + TOP1 payload
    expect(formatTargets([t("ERBB2"), t("TOP1")])).toBe("HER2 ADC");
    // brentuximab vedotin: TUBB4B payload + CD30 antigen (order shouldn't matter)
    expect(formatTargets([t("TUBB4B"), t("TNFRSF8")])).toBe("CD30 ADC");
    // sacituzumab govitecan: TROP2 + TOP1
    expect(formatTargets([t("TACSTD2"), t("TOP1")])).toBe("TROP2 ADC");
  });

  it("resolves ChEMBL's ambiguous 'pol' gene via the protein name", () => {
    expect(formatTargets([t("pol", "Human immunodeficiency virus type 1 integrase")])).toBe("HIV integrase");
    expect(formatTargets([t("pol", "Human immunodeficiency virus type 1 reverse transcriptase")])).toBe("HIV RT");
  });

  it("falls back to the protein name when no gene symbol is present", () => {
    expect(formatTargets([t(null, "Some novel target")])).toBe("Some novel target");
  });

  it("returns null when nothing resolves", () => {
    expect(formatTargets([])).toBeNull();
    expect(formatTargets([t(null, null)])).toBeNull();
  });
});
