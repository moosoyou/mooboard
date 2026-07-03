import { describe, expect, it } from "vitest";
import { mergeChanges } from "../mergeChanges";
import type { MaterialChange } from "../trialDiff";

function change(over: Partial<MaterialChange> = {}): MaterialChange {
  return {
    nctId: "NCT00000001",
    field: "overallStatus",
    kind: "status",
    prev: "RECRUITING",
    next: "TERMINATED",
    severity: "high",
    detectedAt: "2026-06-01T00:00:00.000Z",
    ...over,
  };
}

describe("mergeChanges", () => {
  it("returns empty for two empty lists", () => {
    expect(mergeChanges([], [])).toEqual([]);
  });

  it("passes through a single source, newest-first", () => {
    const a = change({ field: "phases", detectedAt: "2026-06-01T00:00:00.000Z" });
    const b = change({ field: "enrollment", detectedAt: "2026-06-03T00:00:00.000Z" });
    expect(mergeChanges([a, b], []).map((c) => c.field)).toEqual(["enrollment", "phases"]);
    expect(mergeChanges([], [a, b]).map((c) => c.field)).toEqual(["enrollment", "phases"]);
  });

  it("keeps distinct changes (different field/prev/next) from both sources", () => {
    const local = [change({ field: "phases", prev: "PHASE2", next: "PHASE3" })];
    const remote = [change({ field: "enrollment", prev: 100, next: 150 })];
    expect(mergeChanges(local, remote)).toHaveLength(2);
  });

  it("dedups the same logical change across sources on (nctId,field,kind,prev,next)", () => {
    const local = [change({ detectedAt: "2026-06-10T00:00:00.000Z" })];
    const remote = [change({ detectedAt: "2026-06-02T00:00:00.000Z" })]; // same change, cron saw it earlier
    const merged = mergeChanges(local, remote);
    expect(merged).toHaveLength(1);
  });

  it("on collision keeps the EARLIEST detectedAt — remote (cron) earlier than local", () => {
    const local = [change({ detectedAt: "2026-06-10T09:00:00.000Z" })];
    const remote = [change({ detectedAt: "2026-06-02T04:00:00.000Z" })];
    const merged = mergeChanges(local, remote);
    expect(merged).toHaveLength(1);
    expect(merged[0].detectedAt).toBe("2026-06-02T04:00:00.000Z"); // earliest wins
  });

  it("on collision keeps the EARLIEST detectedAt — local earlier than remote (order-independent)", () => {
    const local = [change({ detectedAt: "2026-06-02T04:00:00.000Z" })];
    const remote = [change({ detectedAt: "2026-06-10T09:00:00.000Z" })];
    const merged = mergeChanges(local, remote);
    expect(merged).toHaveLength(1);
    expect(merged[0].detectedAt).toBe("2026-06-02T04:00:00.000Z"); // earliest wins regardless of side
  });

  it("does not collide null prev with empty-string prev", () => {
    const a = change({ kind: "results_posted", field: "results", prev: null, next: "posted" });
    const b = change({ kind: "results_posted", field: "results", prev: "", next: "posted" });
    expect(mergeChanges([a], [b])).toHaveLength(2);
  });

  it("does not collide numeric prev with string prev", () => {
    const a = change({ field: "enrollment", kind: "enrollment", prev: 100, next: 150 });
    const b = change({ field: "enrollment", kind: "enrollment", prev: "100", next: "150" });
    expect(mergeChanges([a], [b])).toHaveLength(2);
  });

  it("sorts the merged result newest-first by kept detectedAt", () => {
    const local = [
      change({ field: "phases", detectedAt: "2026-06-05T00:00:00.000Z" }),
      change({ field: "arms", detectedAt: "2026-06-01T00:00:00.000Z" }),
    ];
    const remote = [change({ field: "enrollment", detectedAt: "2026-06-09T00:00:00.000Z" })];
    expect(mergeChanges(local, remote).map((c) => c.field)).toEqual(["enrollment", "phases", "arms"]);
  });
});
