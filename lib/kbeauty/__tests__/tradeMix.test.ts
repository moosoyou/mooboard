import { describe, expect, it } from "vitest";
import { buildTradePayload, lastShown, windowSum } from "../trade";
import { MIX_LEAN, mixTable } from "../tradeMix";
import { syntheticRuns, syntheticTradeCells } from "../fixtures/tradeSynthetic";

const THROUGH = "2026-09";
const payload = buildTradePayload({ cells: syntheticTradeCells({ through: THROUGH, months: 48 }), runs: syntheticRuns(THROUGH), now: new Date("2026-10-16T00:00:00Z"), keyConfigured: true, source: "banked" });
const cube = payload.bases.all;
const END = lastShown(cube.series.WORLD.total!);
const t = mixTable(cube, payload.destinations, END)!;

describe("mixTable", () => {
  it("gives World's mix as shares that sum to 1", () => {
    expect(t.world.reduce((a, c) => a + c.share!, 0)).toBeCloseTo(1, 10);
  });

  it("indexes each category's share of a destination against World's share, over the same 12 months", () => {
    const us = t.rows.find((r) => r.key === "US")!;
    const total = windowSum(cube.series.US.total!, END, 12).value!;
    const wTotal = windowSum(cube.series.WORLD.total!, END, 12).value!;
    for (const c of us.cells) {
      const v = windowSum(cube.series.US[c.bucket]!, END, 12).value!;
      const wv = windowSum(cube.series.WORLD[c.bucket]!, END, 12).value!;
      expect(c.share).toBeCloseTo(v / total, 12);
      expect(c.index).toBeCloseTo(v / total / (wv / wTotal), 12);
    }
    // The shares of a destination add up to its own total.
    expect(us.cells.reduce((a, c) => a + c.share!, 0)).toBeCloseTo(1, 10);
  });

  it("shows no index for a destination with a month not read in the window (the fixture's Malaysia → ASEAN-10, Rest of world)", () => {
    for (const k of ["ASEAN", "ROW"]) for (const c of t.rows.find((r) => r.key === k)!.cells) expect(c.index).toBeNull();
  });

  it("names only leans of at least 1.5× in markets over $100mn a year, largest first, never Rest of world", () => {
    for (const l of t.leans) {
      expect(l.index).toBeGreaterThanOrEqual(MIX_LEAN);
      expect(l.key).not.toBe("ROW");
      expect(t.rows.find((r) => r.key === l.key)!.total!).toBeGreaterThanOrEqual(100_000_000);
    }
    for (let i = 1; i < t.leans.length; i++) expect(t.leans[i - 1].index).toBeGreaterThanOrEqual(t.leans[i].index);
  });

  it("needs two years on the axis", () => {
    expect(mixTable(cube, payload.destinations, 20)).toBeNull();
  });
});
