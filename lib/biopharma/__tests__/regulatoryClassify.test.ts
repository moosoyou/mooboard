import { describe, expect, it } from "vitest";
import {
  classifyOpenFdaSubmission,
  classifyRssItem,
  dedupePressAgainstOpenFda,
  extractApprovedName,
  isAndaApplication,
  openFdaNaturalKey,
  resolveSponsorTicker,
} from "../regulatoryClassify";
import type { OpenFdaSubmissionInput } from "../regulatoryTypes";

function sub(over: Partial<OpenFdaSubmissionInput>): OpenFdaSubmissionInput {
  return {
    applicationNumber: "NDA218141",
    submissionType: "ORIG",
    submissionNumber: "1",
    submissionStatus: "AP",
    submissionStatusDate: "20260716",
    reviewPriority: "PRIORITY",
    submissionClassCode: "TYPE 1",
    submissionClassCodeDescription: "Type 1 - New Molecular Entity",
    ...over,
  };
}

describe("classifyOpenFdaSubmission", () => {
  it("classifies an approved ORIG NME as a high new-approval", () => {
    expect(classifyOpenFdaSubmission(sub({}))).toEqual({ actionType: "new-approval", severity: "high" });
  });

  it("classifies an approved efficacy supplement as a medium label-expansion", () => {
    expect(
      classifyOpenFdaSubmission(
        sub({
          submissionType: "SUPPL",
          submissionNumber: "21",
          submissionClassCode: "TYPE 6",
          submissionClassCodeDescription: "Type 6 - New Indication",
        }),
      ),
    ).toEqual({ actionType: "label-expansion", severity: "medium" });
  });

  it("classifies a labeling-only supplement as low", () => {
    expect(
      classifyOpenFdaSubmission(
        sub({ submissionType: "SUPPL", submissionNumber: "9", submissionClassCode: "LABELING", submissionClassCodeDescription: "Labeling" }),
      ),
    ).toEqual({ actionType: "label-expansion", severity: "low" });
  });

  it("excludes tentative approvals (TA is not a final action)", () => {
    expect(classifyOpenFdaSubmission(sub({ submissionStatus: "TA" }))).toBeNull();
  });

  it("excludes ANDAs (generics) from the openFDA stream", () => {
    expect(classifyOpenFdaSubmission(sub({ applicationNumber: "ANDA090121" }))).toBeNull();
  });

  it("excludes unknown submission types", () => {
    expect(classifyOpenFdaSubmission(sub({ submissionType: "ANIMAL" }))).toBeNull();
  });
});

describe("isAndaApplication / openFdaNaturalKey", () => {
  it("detects ANDA application numbers case-insensitively", () => {
    expect(isAndaApplication("ANDA090121")).toBe(true);
    expect(isAndaApplication("anda090121")).toBe(true);
    expect(isAndaApplication("NDA218141")).toBe(false);
    expect(isAndaApplication("BLA761234")).toBe(false);
  });

  it("builds a stable natural key", () => {
    expect(openFdaNaturalKey(sub({}))).toBe("fda:drugsfda:NDA218141:ORIG-1");
    expect(openFdaNaturalKey(sub({ submissionType: "SUPPL", submissionNumber: "21" }))).toBe("fda:drugsfda:NDA218141:SUPPL-21");
  });
});

describe("classifyRssItem — FDA press", () => {
  const fda = (title: string, description: string | null = null) =>
    classifyRssItem({ agency: "FDA", title, description });

  it("maps an approval headline to high new-approval", () => {
    expect(fda("FDA Approves First Oral PCSK9 Inhibitor to Lower LDL Cholesterol in Adults with High Cholesterol")).toEqual({
      actionType: "new-approval",
      severity: "high",
    });
  });

  it("maps a new-indication headline to medium label-expansion", () => {
    expect(
      fda("FDA Approves New Indication for Tzield (teplizumab) for Certain Pediatric Patients with Recently Diagnosed Stage 3 Type 1 Diabetes"),
    ).toEqual({ actionType: "label-expansion", severity: "medium" });
  });

  it("maps a first-generic headline to medium first-generic", () => {
    expect(fda("FDA Approves First Single-Dose Generic Treatment for Influenza")).toEqual({
      actionType: "first-generic",
      severity: "medium",
    });
  });

  it("maps a safety headline to medium safety-action", () => {
    expect(fda("FDA Warns of Rare Liver Injury with Pain Reliever")).toEqual({
      actionType: "safety-action",
      severity: "medium",
    });
  });

  it("blocks veterinary items", () => {
    expect(fda("FDA Issues Emergency Use Authorization for Drug for Short-Term Prevention of New World Screwworm in Horses")).toBeNull();
  });

  it("blocks manufacturing-rule / pilot-program items", () => {
    expect(fda("FDA Proposes Rule to Modernize Drug Manufacturing Registration")).toBeNull();
    expect(fda("FDA Selects Seven Participants for PreCheck Pilot Program to Advance U.S. Drug Manufacturing")).toBeNull();
  });

  it("blocks tobacco items", () => {
    expect(fda("FDA Proposes Rule That Would Help Hold Foreign Tobacco Product Manufacturers Accountable")).toBeNull();
  });

  it("returns null for non-actionable headlines", () => {
    expect(fda("FDA Announces New Office of Therapeutic Products Leadership")).toBeNull();
  });
});

describe("classifyRssItem — EMA news", () => {
  const ema = (title: string, description: string | null = null) =>
    classifyRssItem({ agency: "EMA", title, description });

  it("maps a medicine-opinion item to high chmp-opinion", () => {
    expect(ema("EMA fast tracks review of a medicine for metastatic pancreatic cancer")).toEqual({
      actionType: "chmp-opinion",
      severity: "high",
    });
    expect(ema("CHMP recommends granting of a marketing authorisation for X")).toEqual({
      actionType: "chmp-opinion",
      severity: "high",
    });
  });

  it("maps CHMP meeting highlights to low committee-highlight", () => {
    expect(ema("Meeting highlights from the Committee for Medicinal Products for Human Use (CHMP) 22-25 June 2026")).toEqual({
      actionType: "committee-highlight",
      severity: "low",
    });
  });

  it("blocks veterinary (CVMP) highlights", () => {
    expect(ema("Meeting highlights from the Committee for Veterinary Medicinal Products (CVMP) 14-16 July 2026")).toBeNull();
  });

  it("returns null for corporate items", () => {
    expect(ema("EMA and EISMEA boost cooperation to accelerate health innovations")).toBeNull();
  });
});

describe("extractApprovedName", () => {
  it("extracts brand + generic from a typical FDA press description", () => {
    expect(
      extractApprovedName(
        "Today, the U.S. Food and Drug Administration approved Lipfendra (enlicitide) tablets to reduce low-density lipoprotein cholesterol.",
      ),
    ).toEqual({ brand: "Lipfendra", generic: "enlicitide" });
  });

  it("returns nulls when no approval name pattern is present", () => {
    expect(extractApprovedName("The FDA announced a new pilot program.")).toEqual({ brand: null, generic: null });
    expect(extractApprovedName(null)).toEqual({ brand: null, generic: null });
  });
});

describe("resolveSponsorTicker", () => {
  it("resolves curated sponsor strings to covered tickers", () => {
    expect(resolveSponsorTicker("Merck Sharp & Dohme LLC")).toBe("MRK");
    expect(resolveSponsorTicker("Eli Lilly and Company")).toBe("LLY");
    expect(resolveSponsorTicker("Janssen Biotech, Inc.")).toBe("JNJ");
    expect(resolveSponsorTicker("Hoffmann-La Roche")).toBe("RO.SW");
    expect(resolveSponsorTicker("Jiangsu Hengrui Pharmaceuticals Co., Ltd.")).toBe("600276.SS");
  });

  it("handles openFDA's uppercase sponsor_name", () => {
    expect(resolveSponsorTicker("ACCORD HLTHCARE")).toBeNull(); // not a covered name
    expect(resolveSponsorTicker("ASTRAZENECA AB")).toBe("AZN");
  });

  it("returns null for unknown or empty sponsors — never a guess", () => {
    expect(resolveSponsorTicker("AtaiBeckley, Inc.")).toBeNull();
    expect(resolveSponsorTicker(null)).toBeNull();
    expect(resolveSponsorTicker("")).toBeNull();
  });
});

describe("dedupePressAgainstOpenFda", () => {
  const mk = (drugName: string | null, decisionDate: string, genericName: string | null = null) => ({
    drugName,
    genericName,
    decisionDate,
    label: drugName ?? "x",
  });

  it("drops a press row duplicating an openFDA row on the same drug within 3 days", () => {
    const openFda = [mk("Lipfendra", "2026-07-16")];
    const press = [mk("Lipfendra", "2026-07-17"), mk("Other Drug", "2026-07-17")];
    expect(dedupePressAgainstOpenFda(openFda, press)).toEqual([mk("Other Drug", "2026-07-17")]);
  });

  it("keeps a press row when the drug name differs only by case — case-insensitive dedupe", () => {
    const openFda = [mk("LIPFENDRA", "2026-07-16")];
    const press = [mk("lipfendra", "2026-07-16")];
    expect(dedupePressAgainstOpenFda(openFda, press)).toEqual([]);
  });

  it("dedupes cross-field: press brand matching an openFDA generic-name (the PCSK9 case)", () => {
    // openFDA products.brand_name arrived as "ENLICITIDE"; the press item named "Lipfendra (enlicitide)".
    const openFda = [mk("Enlicitide", "2026-07-16")];
    const press = [mk("Lipfendra", "2026-07-17", "enlicitide")];
    expect(dedupePressAgainstOpenFda(openFda, press)).toEqual([]);
  });

  it("keeps a press row outside the 3-day window", () => {
    const openFda = [mk("Lipfendra", "2026-07-01")];
    const press = [mk("Lipfendra", "2026-07-10")];
    expect(dedupePressAgainstOpenFda(openFda, press)).toHaveLength(1);
  });

  it("keeps press rows with no drug name (nothing to match on)", () => {
    const openFda = [mk("Lipfendra", "2026-07-16")];
    const press = [mk(null, "2026-07-16")];
    expect(dedupePressAgainstOpenFda(openFda, press)).toHaveLength(1);
  });
});
