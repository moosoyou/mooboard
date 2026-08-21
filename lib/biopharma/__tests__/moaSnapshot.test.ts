import { describe, expect, it } from "vitest";
import { MOA_SNAPSHOT, MOA_STALE_DAYS, moaSnapshotAgeDays } from "../moaTargets";

/**
 * The target snapshot went stale for 53 days without anything appearing broken:
 * the file parsed, the matrix rendered, assets just resolved to no target. These
 * pin the arithmetic that now makes that visible.
 */
describe("moaSnapshotAgeDays", () => {
  it("exposes the committed snapshot's own provenance", () => {
    // Guards against the field being dropped from the generated file or the
    // type again — it was absent from ChemblData entirely, which is why no
    // surface could report the age.
    expect(MOA_SNAPSHOT.syncedAt).toMatch(/^\d{4}-\d{2}-\d{2}/);
    expect(MOA_SNAPSHOT.assetsResolved).toBeGreaterThan(0);
    expect(MOA_SNAPSHOT.assetsScanned).toBeGreaterThan(0);
  });

  it("counts whole days from the sync date", () => {
    const synced = (MOA_SNAPSHOT.syncedAt as string).slice(0, 10);
    expect(moaSnapshotAgeDays(synced)).toBe(0);

    const d = new Date(`${synced}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 53);
    expect(moaSnapshotAgeDays(d.toISOString().slice(0, 10))).toBe(53);
  });

  it("never reports a negative age when the clock is behind the snapshot", () => {
    const d = new Date(`${(MOA_SNAPSHOT.syncedAt as string).slice(0, 10)}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 5);
    expect(moaSnapshotAgeDays(d.toISOString().slice(0, 10))).toBe(0);
  });

  it("puts the stale threshold inside a refresh cadence, not beyond it", () => {
    // The sync runs daily. A snapshot older than three weeks means the delivery
    // path has been broken for weeks, which is the case this exists to catch.
    expect(MOA_STALE_DAYS).toBeGreaterThan(1);
    expect(MOA_STALE_DAYS).toBeLessThan(60);
  });
});
