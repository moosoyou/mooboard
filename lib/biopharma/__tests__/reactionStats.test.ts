import { describe, it, expect } from "vitest";
import { computeMoveStats, toDateUTC } from "../reactionStats";

const DAY = 86400;
const start = Date.parse("2026-01-01T00:00:00Z") / 1000;

/** Build daily candles from a list of closes (one trading day apart). */
function candles(closes: number[]) {
  return closes.map((close, i) => ({ time: start + i * DAY, close }));
}

describe("toDateUTC", () => {
  it("formats epoch seconds as YYYY-MM-DD", () => {
    expect(toDateUTC(Date.parse("2026-08-14T13:30:00Z") / 1000)).toBe("2026-08-14");
  });
});

describe("computeMoveStats", () => {
  it("returns empty stats for insufficient data", () => {
    expect(computeMoveStats([]).sampleDays).toBe(0);
    expect(computeMoveStats(candles([100])).sampleDays).toBe(0);
  });

  it("computes daily moves, big-move count, and ranks the largest", () => {
    // closes: 100 → 110 (+10%), 110 → 99 (-10%), 99 → 100.98 (+2%)
    const s = computeMoveStats(candles([100, 110, 99, 100.98]));
    expect(s.sampleDays).toBe(3);
    expect(s.bigMoveDays).toBe(2); // +10% and -10%
    // largest by magnitude first; both ±10% ahead of the +2% day
    expect(s.topMoves[0].pct).toBeCloseTo(10, 1);
    expect(s.topMoves[s.topMoves.length - 1].pct).toBeCloseTo(2, 1);
    expect(Math.abs(s.topMoves[1].pct)).toBeCloseTo(10, 1);
  });

  it("dates each move to the day the move completed", () => {
    const s = computeMoveStats(candles([100, 125])); // +25% on day 2
    expect(s.topMoves[0]).toMatchObject({ date: "2026-01-02" });
    expect(s.topMoves[0].pct).toBeCloseTo(25, 1);
  });

  it("ignores non-positive/non-finite prior closes", () => {
    const s = computeMoveStats([
      { time: start, close: 0 },
      { time: start + DAY, close: 50 }, // prior close 0 → skipped
      { time: start + 2 * DAY, close: 55 }, // +10%
    ]);
    expect(s.sampleDays).toBe(1);
    expect(s.bigMoveDays).toBe(1);
  });

  it("caps topMoves at topN", () => {
    const closes = Array.from({ length: 40 }, (_, i) => 100 + i);
    expect(computeMoveStats(candles(closes), 6).topMoves.length).toBe(6);
  });
});
