import { describe, expect, it } from "vitest";
import { diffTrial, parseDateMs } from "../trialDiff";
import type { TrialSnapshot } from "../trialSnapshot";

function snap(overrides: Partial<TrialSnapshot> = {}): TrialSnapshot {
  return {
    nctId: "NCT00000001",
    capturedAt: "2026-06-29T00:00:00.000Z",
    lastUpdatePostDate: "2026-06-01",
    overallStatus: "RECRUITING",
    phases: ["PHASE3"],
    primaryCompletion: { date: "2027-01-01", type: "Estimated" },
    enrollment: { count: 100, type: "Estimated" },
    arms: ["Drug A", "Placebo"],
    hasResults: false,
    ...overrides,
  };
}

describe("diffTrial", () => {
  // ── Required cases ────────────────────────────────────────────────────────

  it("flags an Estimated→Actual type flip even when the date is unchanged", () => {
    const prev = snap({ primaryCompletion: { date: "2027-01-01", type: "Estimated" } });
    const next = snap({ primaryCompletion: { date: "2027-01-01", type: "Actual" }, capturedAt: "2026-07-01T00:00:00.000Z" });
    const changes = diffTrial(prev, next);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      field: "primaryCompletion",
      kind: "date_type_flip",
      severity: "high",
      detectedAt: "2026-07-01T00:00:00.000Z",
    });
    // It must NOT also emit a medium date_shift for the same transition.
    expect(changes.some((c) => c.kind === "date_shift")).toBe(false);
  });

  it("flags primary completion moved earlier with direction + magnitude", () => {
    const prev = snap({ primaryCompletion: { date: "2027-06-01", type: "Estimated" } });
    const next = snap({ primaryCompletion: { date: "2027-01-01", type: "Estimated" } });
    const changes = diffTrial(prev, next);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ kind: "date_shift", severity: "medium", direction: "earlier", magnitudeDays: 151 });
  });

  it("flags primary completion moved later with distinct direction", () => {
    const prev = snap({ primaryCompletion: { date: "2027-01-01", type: "Estimated" } });
    const next = snap({ primaryCompletion: { date: "2027-06-01", type: "Estimated" } });
    const changes = diffTrial(prev, next);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ kind: "date_shift", direction: "later", magnitudeDays: 151 });
  });

  it("ignores a sub-30-day estimated date wobble (no noise)", () => {
    const prev = snap({ primaryCompletion: { date: "2027-01-01", type: "Estimated" } });
    const next = snap({ primaryCompletion: { date: "2027-01-15", type: "Estimated" } });
    expect(diffTrial(prev, next)).toHaveLength(0);
  });

  it("flags enrollment crossing the target (Estimated→Actual) even below 10%", () => {
    const prev = snap({ enrollment: { count: 100, type: "Estimated" } });
    const next = snap({ enrollment: { count: 105, type: "Actual" } }); // +5% but target realized
    const changes = diffTrial(prev, next);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ kind: "enrollment", severity: "medium", direction: "up", prev: 100, next: 105 });
  });

  it("flags status → Terminated and carries whyStopped into the change", () => {
    const prev = snap({ overallStatus: "RECRUITING" });
    const next = snap({ overallStatus: "TERMINATED", whyStopped: "Lack of efficacy" });
    const changes = diffTrial(prev, next);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ kind: "status", severity: "high", prev: "RECRUITING", next: "TERMINATED — Lack of efficacy" });
  });

  it("emits nothing for an admin-only update (stamp advanced, no watched field moved)", () => {
    const prev = snap({ lastUpdatePostDate: "2026-06-01" });
    const next = snap({ lastUpdatePostDate: "2026-06-28", capturedAt: "2026-06-29T12:00:00.000Z" });
    expect(diffTrial(prev, next)).toHaveLength(0);
  });

  // ── Additional coverage ───────────────────────────────────────────────────

  it("treats any phase change as high", () => {
    const changes = diffTrial(snap({ phases: ["PHASE2"] }), snap({ phases: ["PHASE3"] }));
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ kind: "phase", severity: "high", prev: "PHASE2", next: "PHASE3" });
  });

  it("flags an added arm and a removed arm distinctly (medium)", () => {
    const added = diffTrial(snap({ arms: ["Placebo"] }), snap({ arms: ["Drug B", "Placebo"] }));
    expect(added).toEqual([expect.objectContaining({ kind: "arm", severity: "medium", prev: null, next: "Drug B" })]);
    const removed = diffTrial(snap({ arms: ["Drug A", "Placebo"] }), snap({ arms: ["Placebo"] }));
    expect(removed).toEqual([expect.objectContaining({ kind: "arm", severity: "medium", prev: "Drug A", next: null })]);
  });

  it("flags results first posted as high", () => {
    const prev = snap({ hasResults: false });
    const next = snap({ hasResults: true, resultsFirstPostedDate: "2026-06-20" });
    const changes = diffTrial(prev, next);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ kind: "results_posted", severity: "high", next: "2026-06-20" });
  });

  it("fires results_posted exactly once when CT.gov populates the two fields across separate polls", () => {
    const a = snap({ hasResults: false }); // no results yet
    const b = snap({ hasResults: false, resultsFirstPostedDate: "2026-06-20" }); // date populated first
    const c = snap({ hasResults: true, resultsFirstPostedDate: "2026-06-20" }); // flag populated next
    const hop1 = diffTrial(a, b).filter((x) => x.kind === "results_posted");
    const hop2 = diffTrial(b, c).filter((x) => x.kind === "results_posted");
    expect(hop1).toHaveLength(1); // crossed into "has results" at a→b
    expect(hop2).toHaveLength(0); // already had results at b → no second fire
    expect(hop1.length + hop2.length).toBe(1); // exactly one across the sequence, never two
  });

  it("treats status → Completed as medium", () => {
    const changes = diffTrial(snap({ overallStatus: "ACTIVE_NOT_RECRUITING" }), snap({ overallStatus: "COMPLETED" }));
    expect(changes).toEqual([expect.objectContaining({ kind: "status", severity: "medium", next: "COMPLETED" })]);
  });

  it("treats status → Active-not-recruiting as medium (movement toward readout)", () => {
    const changes = diffTrial(snap({ overallStatus: "RECRUITING" }), snap({ overallStatus: "ACTIVE_NOT_RECRUITING" }));
    expect(changes).toEqual([expect.objectContaining({ kind: "status", severity: "medium", next: "ACTIVE_NOT_RECRUITING" })]);
  });

  it("treats a Recruiting transition as low, not medium (not catalyst-relevant)", () => {
    const changes = diffTrial(snap({ overallStatus: "NOT_YET_RECRUITING" }), snap({ overallStatus: "RECRUITING" }));
    expect(changes).toEqual([expect.objectContaining({ kind: "status", severity: "low", next: "RECRUITING" })]);
  });

  it("ignores sub-10% same-type enrollment drift", () => {
    expect(diffTrial(snap({ enrollment: { count: 100, type: "Estimated" } }), snap({ enrollment: { count: 105, type: "Estimated" } }))).toHaveLength(0);
  });

  it("flags a ≥10% enrollment drop with direction down", () => {
    const changes = diffTrial(snap({ enrollment: { count: 100, type: "Actual" } }), snap({ enrollment: { count: 80, type: "Actual" } }));
    expect(changes).toEqual([expect.objectContaining({ kind: "enrollment", direction: "down", prev: 100, next: 80 })]);
  });

  it("emits nothing for two identical snapshots", () => {
    expect(diffTrial(snap(), snap())).toHaveLength(0);
  });

  // ── Primary-completion precision vs genuine schedule shift ─────────────────
  describe("precision vs schedule shift", () => {
    const pc = (date: string) => ({ primaryCompletion: { date, type: "Estimated" as const } });

    it("year → month within the same year = precision_increase (low), not date_shift", () => {
      const changes = diffTrial(snap(pc("2026")), snap(pc("2026-06")));
      expect(changes).toEqual([
        expect.objectContaining({ field: "primaryCompletion", kind: "precision_increase", severity: "low", prev: "2026", next: "2026-06" }),
      ]);
      expect(changes.some((c) => c.kind === "date_shift")).toBe(false);
    });

    it("month → day within the same month = precision_increase (low)", () => {
      const changes = diffTrial(snap(pc("2026-06")), snap(pc("2026-06-20")));
      expect(changes).toEqual([
        expect.objectContaining({ kind: "precision_increase", severity: "low", prev: "2026-06", next: "2026-06-20" }),
      ]);
    });

    it("year → next year = date_shift later (different period), no precision_increase", () => {
      const changes = diffTrial(snap(pc("2026")), snap(pc("2027")));
      expect(changes).toEqual([expect.objectContaining({ kind: "date_shift", severity: "medium", direction: "later" })]);
      expect(changes.some((c) => c.kind === "precision_increase")).toBe(false);
    });

    it("month → different month, same year = date_shift (different period)", () => {
      const changes = diffTrial(snap(pc("2026-04")), snap(pc("2026-09")));
      expect(changes).toEqual([expect.objectContaining({ kind: "date_shift", severity: "medium", direction: "later" })]);
    });

    it("same-precision earlier month = date_shift earlier (a real period change), not precision_increase", () => {
      const changes = diffTrial(snap(pc("2026-06")), snap(pc("2026-03")));
      expect(changes).toEqual([expect.objectContaining({ kind: "date_shift", severity: "medium", direction: "earlier" })]);
      expect(changes.some((c) => c.kind === "precision_increase")).toBe(false);
    });

    it("keeps full-date YYYY-MM-DD shifts as date_shift (unchanged)", () => {
      const changes = diffTrial(snap(pc("2027-01-01")), snap(pc("2027-06-01")));
      expect(changes).toEqual([expect.objectContaining({ kind: "date_shift", direction: "later", magnitudeDays: 151 })]);
    });
  });
});

describe("parseDateMs", () => {
  it("parses all three CT.gov precisions to a UTC anchor (no NaN, no timezone drift)", () => {
    expect(parseDateMs("2026")).toBe(Date.UTC(2026, 0, 1)); // year → Jan 1 UTC
    expect(parseDateMs("2026-04")).toBe(Date.UTC(2026, 3, 1)); // month → 1st UTC
    expect(parseDateMs("2026-04-14")).toBe(Date.UTC(2026, 3, 14)); // full day
    for (const d of ["2026", "2026-04", "2026-04-14"]) {
      const ms = parseDateMs(d);
      expect(ms).not.toBeNull();
      expect(Number.isNaN(ms)).toBe(false);
    }
  });

  it("returns null for empty / unparseable input", () => {
    expect(parseDateMs("")).toBeNull();
    expect(parseDateMs(null)).toBeNull();
    expect(parseDateMs("not-a-date")).toBeNull();
  });
});
