import { describe, expect, it } from "vitest";
import {
  COLLAPSE_MIN_PROGRAMS,
  describePipelineChange,
  diffPipeline,
  flattenPipeline,
  type ProgramRow,
} from "../pipelineDiff";
import type { PipelineData } from "../pipelineStats";

const row = (
  o: Partial<ProgramRow> & { asset: string; indication: string; phase: ProgramRow["phase"] },
): ProgramRow => ({
  symbol: "LLY",
  assetKey: o.asset.toLowerCase(),
  nctIds: ["NCT00000001"],
  ...o,
});

describe("diffPipeline", () => {
  it("treats a missing prior as a baseline, which is not 'no changes'", () => {
    const r = diffPipeline("LLY", null, [row({ asset: "Orforglipron", indication: "Obesity", phase: "Phase 3" })]);
    expect(r.baseline).toBe(true);
    expect(r.changes).toEqual([]);
  });

  it("emits one asset-level change when a whole asset appears or vanishes, not one per indication", () => {
    const prev = [
      row({ asset: "Retatrutide", indication: "Obesity", phase: "Phase 3" }),
      row({ asset: "Retatrutide", indication: "Type 2 Diabetes", phase: "Phase 3" }),
    ];
    const next = [row({ asset: "Olomorasib", indication: "NSCLC", phase: "Phase 2" })];
    const r = diffPipeline("LLY", prev, next);
    // Both high, so the tie-break is asset name — deterministic, not emission order.
    expect(r.changes.map((c) => [c.kind, c.asset])).toEqual([
      ["asset_new", "Olomorasib"],
      ["asset_gone", "Retatrutide"],
    ]);
    expect(r.changes.every((c) => c.severity === "high")).toBe(true);
    expect(r.changes[1].prevPhase).toBe("Phase 3");
  });

  it("detects a phase move on the same (asset, indication) and grades the Phase 3 boundary high", () => {
    const prev = [row({ asset: "Imlunestrant", indication: "Breast Cancer", phase: "Phase 2" })];
    const next = [row({ asset: "Imlunestrant", indication: "Breast Cancer", phase: "Phase 3", nctIds: ["NCT09999999"] })];
    const r = diffPipeline("LLY", prev, next);
    expect(r.changes).toHaveLength(1);
    expect(r.changes[0]).toMatchObject({ kind: "phase_up", prevPhase: "Phase 2", nextPhase: "Phase 3", severity: "high" });
    expect(describePipelineChange(r.changes[0])).toBe("Imlunestrant · Breast Cancer: Phase 2 → Phase 3");
  });

  it("grades a Phase 1 -> Phase 2 move medium and a move touching 'Other' low", () => {
    const a = diffPipeline(
      "X",
      [row({ asset: "A", indication: "I", phase: "Phase 1" })],
      [row({ asset: "A", indication: "I", phase: "Phase 2" })],
    );
    expect(a.changes[0].severity).toBe("medium");
    const b = diffPipeline(
      "X",
      [row({ asset: "A", indication: "I", phase: "Other" })],
      [row({ asset: "A", indication: "I", phase: "Phase 1" })],
    );
    expect(b.changes[0].severity).toBe("low");
  });

  it("reports a new or dropped indication as a program change while the asset stays", () => {
    const prev = [row({ asset: "Tirzepatide", indication: "Obesity", phase: "Phase 3" })];
    const next = [
      row({ asset: "Tirzepatide", indication: "Obesity", phase: "Phase 3" }),
      row({ asset: "Tirzepatide", indication: "Sleep Apnea", phase: "Phase 3" }),
    ];
    const r = diffPipeline("LLY", prev, next);
    expect(r.changes).toHaveLength(1);
    expect(r.changes[0]).toMatchObject({ kind: "program_new", indication: "Sleep Apnea", severity: "medium" });
    const back = diffPipeline("LLY", next, prev);
    expect(back.changes[0]).toMatchObject({ kind: "program_gone", indication: "Sleep Apnea" });
  });

  /**
   * A re-registration is not a pipeline change. Trial ids are provenance, not
   * identity — otherwise every NCT renumbering would read as an asset leaving
   * and re-entering the pipeline on the same day.
   */
  it("ignores a changed NCT id when asset, indication and phase are unchanged", () => {
    const prev = [row({ asset: "A", indication: "I", phase: "Phase 2", nctIds: ["NCT1"] })];
    const next = [row({ asset: "A", indication: "I", phase: "Phase 2", nctIds: ["NCT2"] })];
    expect(diffPipeline("X", prev, next).changes).toEqual([]);
  });

  it("matches indications case- and whitespace-insensitively", () => {
    const prev = [row({ asset: "A", indication: "Non Small Cell Lung Cancer", phase: "Phase 2" })];
    const next = [row({ asset: "A", indication: " non small cell lung cancer ", phase: "Phase 2" })];
    expect(diffPipeline("X", prev, next).changes).toEqual([]);
  });

  /**
   * THE COLLAPSE GUARD. CT.gov returning a fraction of yesterday's programs is
   * a partial read far more often than a pipeline halving overnight. Diffing it
   * would emit a wall of false "asset gone". The guard refuses, and the cron
   * keeps the prior capture.
   */
  it("refuses to diff a capture that retains under half of a sizeable prior", () => {
    const prev = Array.from({ length: COLLAPSE_MIN_PROGRAMS + 4 }, (_, i) =>
      row({ asset: `A${i}`, indication: "I", phase: "Phase 2" }),
    );
    const next = prev.slice(0, 3);
    const r = diffPipeline("X", prev, next);
    expect(r.collapsed).toBe(true);
    expect(r.changes).toEqual([]);
  });

  it("does not apply the collapse guard to a small pipeline, where a 50% drop is one trial completing", () => {
    const prev = [
      row({ asset: "A", indication: "I", phase: "Phase 2" }),
      row({ asset: "B", indication: "J", phase: "Phase 1" }),
    ];
    const r = diffPipeline("X", prev, prev.slice(0, 1));
    expect(r.collapsed).toBe(false);
    expect(r.changes[0].kind).toBe("asset_gone");
  });

  it("orders high severity first, then by asset", () => {
    const prev = [
      row({ asset: "Zeta", indication: "I", phase: "Phase 1" }),
      row({ asset: "Alpha", indication: "I", phase: "Phase 2" }),
    ];
    const next = [
      row({ asset: "Zeta", indication: "I", phase: "Phase 2" }), // medium
      row({ asset: "Alpha", indication: "I", phase: "Phase 3" }), // high
    ];
    expect(diffPipeline("X", prev, next).changes.map((c) => c.asset)).toEqual(["Alpha", "Zeta"]);
  });
});

describe("flattenPipeline", () => {
  it("emits one row per program with sorted trial ids", () => {
    const data = {
      symbol: "LLY",
      company: "Eli Lilly",
      source: "clinicaltrials",
      totalTrials: 2,
      assetCount: 1,
      programCount: 2,
      phaseCounts: { Other: 0, "Phase 1": 0, "Phase 2": 1, "Phase 3": 1, "Phase 4": 0 },
      updatedAt: 0,
      assets: [
        {
          assetKey: "orforglipron",
          asset: "Orforglipron",
          topPhase: "Phase 3",
          area: "Metabolic",
          programs: [
            {
              assetKey: "orforglipron", asset: "Orforglipron", indication: "Obesity", phase: "Phase 3", area: "Metabolic",
              trials: [{ nctId: "NCT2", status: "RECRUITING" }, { nctId: "NCT1", status: "RECRUITING" }],
            },
            {
              assetKey: "orforglipron", asset: "Orforglipron", indication: "T2D", phase: "Phase 2", area: "Metabolic",
              trials: [{ nctId: "NCT3", status: "RECRUITING" }],
            },
          ],
        },
      ],
    } as unknown as PipelineData;
    const rows = flattenPipeline("LLY", data);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      symbol: "LLY", assetKey: "orforglipron", indication: "Obesity", phase: "Phase 3", nctIds: ["NCT1", "NCT2"],
    });
  });
});
