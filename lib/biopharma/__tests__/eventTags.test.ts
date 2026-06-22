import { describe, it, expect } from "vitest";
import { companyExposure, deriveEventTags } from "../eventTags";
import { BIO_BY_SYMBOL } from "../universe";

const lly = BIO_BY_SYMBOL.get("LLY")!; // Diabetes / Obesity / Alzheimer's; GLP-1; Cardiometabolic / Incretin

describe("deriveEventTags — event text drives tags, not the company", () => {
  it("BioArctic × Lilly BBB shuttle: CNS/BBB tags, NOT Lilly's metabolic tags", () => {
    const text =
      "BioArctic and Eli Lilly enter a blood-brain barrier (BBB) shuttle collaboration to deliver antibodies across the BBB for neurodegeneration";
    const d = deriveEventTags(text, lly);
    expect(d.tags).toContain("BBB shuttle");
    expect(d.tags).toContain("CNS");
    // Company-level metabolic tags must NOT leak onto the event.
    expect(d.tags).not.toContain("Diabetes");
    expect(d.tags).not.toContain("Incretin");
    expect(d.tags).not.toContain("Cardiometabolic");
  });

  it("Lilly GLP-1 / obesity: incretin + obesity + cardiometabolic tags (text-supported)", () => {
    const d = deriveEventTags(
      "Eli Lilly's GLP-1 medicine shows significant weight loss in patients with obesity",
      lly,
    );
    expect(d.tags).toContain("Incretin");
    expect(d.tags).toContain("Obesity");
    expect(d.tags).toContain("Cardiometabolic");
  });

  it("no event-supported tags → empty (never padded with company tags)", () => {
    const d = deriveEventTags("Eli Lilly announces a new board member appointment", lly);
    expect(d.tags).toHaveLength(0);
    expect(d.diseaseArea).toBeNull();
    expect(d.modality).toBeNull();
  });

  it("caps event tags at 4", () => {
    const d = deriveEventTags(
      "GLP-1 obesity diabetes oncology ADC immunology vaccine gene therapy",
      lly,
    );
    expect(d.tags.length).toBeLessThanOrEqual(4);
  });
});

describe("companyExposure — labeled secondary context only", () => {
  it("surfaces the company's other areas that are not event tags", () => {
    const exposure = companyExposure(lly, ["CNS", "BBB shuttle"]);
    expect(exposure).toContain("Diabetes");
    expect(exposure).toContain("Incretin");
    // Anything already used as an event tag is excluded from exposure.
    expect(exposure).not.toContain("CNS");
  });

  it("returns nothing when there is no universe entry", () => {
    expect(companyExposure(undefined, [])).toHaveLength(0);
  });
});
