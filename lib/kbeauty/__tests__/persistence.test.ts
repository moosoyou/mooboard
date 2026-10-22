import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildHistory, DEPTH as HISTORY_DEPTH } from "../history";
import { classOf, DEPTH, medianRank, rankPoints, REGULAR_MIN, STAYER_MIN } from "../persistence";
import type { ShelfCapture } from "../shelf";

/**
 * T3 — the Track record's persistence measures, defined once (persistence.ts):
 * the class thresholds, the median rank and the rank points; and a scoped lint
 * that no other file defines a presence class or compares a presence with a
 * literal, nor redefines History's durable / transient.
 */
describe("persistence — classes, median, rank points", () => {
  it("classes presence at the thresholds: 0.8 is a stayer, 0.4 regular, just under 0.4 occasional", () => {
    expect(STAYER_MIN).toBe(0.8);
    expect(REGULAR_MIN).toBe(0.4);
    expect(classOf(1)).toBe("STAYER");
    expect(classOf(0.8)).toBe("STAYER");
    expect(classOf(24 / 30)).toBe("STAYER");
    expect(classOf(0.79999)).toBe("REGULAR");
    expect(classOf(0.4)).toBe("REGULAR");
    expect(classOf(12 / 30)).toBe("REGULAR");
    expect(classOf(0.39999)).toBe("OCCASIONAL");
    expect(classOf(0)).toBe("OCCASIONAL");
  });

  it("takes the median rank as the mean of the two middle ranks for an even count", () => {
    expect(medianRank([3, 6])).toBe(4.5);
    expect(medianRank([6, 3, 9])).toBe(6);
    expect(medianRank([1, 2, 3, 10])).toBe(2.5);
    expect(medianRank([])).toBeNull();
  });

  it("gives a read's rank points as 101 − rank: 100 at #1, 1 at #100", () => {
    expect(DEPTH).toBe(100);
    expect(HISTORY_DEPTH).toBe(DEPTH);
    expect(rankPoints(1)).toBe(100);
    expect(rankPoints(100)).toBe(1);
  });

  it("weights History's rank-weighted slot-days by the same rank points, for every rank 1–100", () => {
    // One listing at each rank on one read: its weight in the ledger is History's `weightOf`.
    const slots = Array.from({ length: 100 }, (_, i) => ({ rank: i + 1, asin: `A${i + 1}`, title: `medicube item ${i + 1}` }));
    const cap: ShelfCapture = { marketplace: "US", node: "beauty", date: "2026-10-01", expectedSlots: 100, slots };
    const owner = { id: "apr", name: "APR", listed: true, expression: "direct" as const };
    const h = buildHistory({ node: "beauty", captures: { US: { "2026-10-01": cap } }, runs: [], attribute: (t) => (t.startsWith("medicube") ? "medicube" : null), resolve: () => owner });
    const listings = h.owners[0].markets.US.listings;
    expect(listings).toHaveLength(100);
    for (const l of listings) expect(l.weight).toBe(rankPoints(l.latestRank!));
  });
});

describe("persistence — one definition (scoped lint)", () => {
  const ROOT = path.resolve(__dirname, "../../..");
  const files = (dir: string, ext: RegExp): string[] =>
    fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
      const rel = path.join(dir, e.name);
      if (e.isDirectory()) return e.name === "__tests__" || e.name === "fixtures" ? [] : files(rel, ext);
      return ext.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [rel] : [];
    });
  const sources = [...files("lib/kbeauty", /\.ts$/), ...files("components/kbeauty", /\.tsx$/)].map((f) => ({ f, src: fs.readFileSync(path.join(ROOT, f), "utf8") }));

  it("reads every K-beauty source file", () => {
    expect(sources.some((s) => s.f.endsWith("persistence.ts"))).toBe(true);
    expect(sources.length).toBeGreaterThan(50);
  });

  it("declares a presence-class constant (STAYER_/REGULAR_/OCCASIONAL_) only in persistence.ts", () => {
    const offenders = sources.filter(({ f, src }) => !f.endsWith("persistence.ts") && /\b(?:const|let|var)\s+(?:STAYER|REGULAR|OCCASIONAL)_\w*/.test(src));
    expect(offenders.map((o) => o.f)).toEqual([]);
  });

  it("compares a presence with a numeric literal nowhere: every threshold is read from persistence.ts", () => {
    const offenders = sources.filter(({ src }) => /\bpresence\s*[<>]=?\s*\d*\.\d/.test(src));
    expect(offenders.map((o) => o.f)).toEqual([]);
  });

  it("declares History's durable / transient thresholds only in history.ts", () => {
    const offenders = sources.filter(({ f, src }) => !f.endsWith("/history.ts") && /\b(?:const|let|var)\s+(?:DURABLE_RESIDENCY|TRANSIENT_RESIDENCY)\b/.test(src));
    expect(offenders.map((o) => o.f)).toEqual([]);
  });
});
