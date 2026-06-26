import { describe, it, expect } from "vitest";
import { aggregatePipeline, assetKeyOf, normalizePhase, pickAsset, type RawStudy } from "../pipelineStats";

describe("normalizePhase", () => {
  it("takes the highest developmental phase", () => {
    expect(normalizePhase(["PHASE2", "PHASE3"])).toBe("Phase 3");
    expect(normalizePhase(["PHASE1", "PHASE2"])).toBe("Phase 2");
    expect(normalizePhase(["EARLY_PHASE1"])).toBe("Phase 1");
    expect(normalizePhase(["PHASE4"])).toBe("Phase 4");
    expect(normalizePhase(["NA"])).toBe("Other");
    expect(normalizePhase([])).toBe("Other");
  });
});

describe("pickAsset", () => {
  it("picks the experimental drug/biological, skipping comparators", () => {
    expect(pickAsset([{ name: "Placebo", type: "Drug" }, { name: "Tirzepatide", type: "Drug" }])).toBe("Tirzepatide");
    expect(pickAsset([{ name: "Pembrolizumab", type: "Biological" }])).toBe("Pembrolizumab");
  });
  it("returns null for non-drug studies", () => {
    expect(pickAsset([{ name: "Mobile EEG", type: "Device" }])).toBeNull();
    expect(pickAsset([{ name: "Cognitive Therapy", type: "Behavioral" }])).toBeNull();
    expect(pickAsset([])).toBeNull();
  });
});

describe("assetKeyOf", () => {
  it("normalizes conservatively without merging synonyms", () => {
    expect(assetKeyOf("  Tirzepatide ")).toBe("tirzepatide");
    expect(assetKeyOf("LY3298176")).toBe("ly3298176");
    // brand vs code are intentionally NOT merged
    expect(assetKeyOf("Mounjaro")).not.toBe(assetKeyOf("Tirzepatide"));
  });
});

function study(p: Partial<RawStudy>): RawStudy {
  return {
    nctId: "NCT000",
    phases: ["PHASE3"],
    status: "RECRUITING",
    interventions: [{ name: "Tirzepatide", type: "Drug" }],
    conditions: ["Type 2 Diabetes"],
    ...p,
  };
}

describe("aggregatePipeline", () => {
  it("groups asset × indication × phase into programs and assets", () => {
    const data = aggregatePipeline(
      [
        study({ nctId: "NCT1", conditions: ["Type 2 Diabetes"], phases: ["PHASE3"] }),
        study({ nctId: "NCT2", conditions: ["Obesity"], phases: ["PHASE3"] }),
        study({ nctId: "NCT3", interventions: [{ name: "Mazdutide", type: "Drug" }], conditions: ["Obesity"], phases: ["PHASE2"] }),
      ],
      { symbol: "LLY", company: "Eli Lilly" },
    );
    expect(data.assetCount).toBe(2); // Tirzepatide, Mazdutide
    expect(data.programCount).toBe(3); // T2D/Ph3, Obesity/Ph3, Obesity/Ph2
    expect(data.phaseCounts["Phase 3"]).toBe(2);
    expect(data.phaseCounts["Phase 2"]).toBe(1);
    const tirz = data.assets.find((a) => a.asset === "Tirzepatide")!;
    expect(tirz.topPhase).toBe("Phase 3");
    expect(tirz.programs).toHaveLength(2);
  });

  it("dedupes multiple trials for the same program and counts them", () => {
    const data = aggregatePipeline(
      [
        study({ nctId: "NCT1" }),
        study({ nctId: "NCT2" }), // same asset/indication/phase → same program, 2 trials
      ],
      { symbol: "LLY", company: "Eli Lilly" },
    );
    expect(data.programCount).toBe(1);
    expect(data.totalTrials).toBe(2);
    expect(data.assets[0].programs[0].trials).toHaveLength(2);
  });

  it("skips studies without a phase, drug, or condition", () => {
    const data = aggregatePipeline(
      [
        study({ nctId: "NCT1", phases: ["NA"] }), // no dev phase
        study({ nctId: "NCT2", interventions: [{ name: "MRI", type: "Device" }] }), // no drug
        study({ nctId: "NCT3", conditions: [] }), // no condition
        study({ nctId: "NCT4" }), // valid
      ],
      { symbol: "LLY", company: "Eli Lilly" },
    );
    expect(data.totalTrials).toBe(1);
    expect(data.programCount).toBe(1);
  });

  it("orders assets by most-advanced phase then program count", () => {
    const data = aggregatePipeline(
      [
        study({ nctId: "NCT1", interventions: [{ name: "EarlyDrug", type: "Drug" }], phases: ["PHASE1"], conditions: ["X"] }),
        study({ nctId: "NCT2", interventions: [{ name: "LateDrug", type: "Drug" }], phases: ["PHASE3"], conditions: ["Y"] }),
      ],
      { symbol: "T", company: "T" },
    );
    expect(data.assets[0].asset).toBe("LateDrug"); // Phase 3 first
  });
});
