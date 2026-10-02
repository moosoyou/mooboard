import { describe, expect, it } from "vitest";
import { FX_HISTORY_FROM, MIN_CLOSES_PER_MONTH, SPIKE_GUARD, fxPeriodAverage, fxQuarterAverages, fxSpanOf } from "../fx";
import type { DailyBar } from "../equityIndex";

/** Weekday closes from `from` to `to` (inclusive), from `rate(date)`. */
function weekdays(from: string, to: string, rate: (d: string) => number): DailyBar[] {
  const out: DailyBar[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    const w = new Date(t).getUTCDay();
    if (w === 0 || w === 6) continue;
    const d = new Date(t).toISOString().slice(0, 10);
    out.push({ date: d, close: rate(d) });
  }
  return out;
}

const H1 = { label: "H1 2025", from: "2025-01", to: "2025-06" };

describe("USD/KRW period average", () => {
  it("is the plain mean of every daily close in the period's months", () => {
    // Jan-Mar at 1,400, Apr-Jun at 1,500: the mean of all closes, not of the
    // two quarter means — the months have different numbers of weekdays.
    const bars = weekdays("2024-12-20", "2025-07-10", (d) => (d < "2025-04-01" ? 1400 : 1500));
    const inPeriod = bars.filter((b) => b.date >= "2025-01-01" && b.date <= "2025-06-30");
    const want = inPeriod.reduce((s, b) => s + b.close, 0) / inPeriod.length;
    const fx = fxPeriodAverage(bars, H1);
    expect(fx.rate).toBeCloseTo(want, 9);
    expect(fx.closes).toBe(inPeriod.length);
    expect(fx.months.map((m) => m.period)).toEqual(["2025-01", "2025-02", "2025-03", "2025-04", "2025-05", "2025-06"]);
    expect(fx.withheld).toBeUndefined();
    // Bars outside the period never enter it.
    expect(fx.months[0].mean).toBe(1400);
    expect(fx.months[5].mean).toBe(1500);
  });

  it("drops a bad tick far from its month's median, and names it", () => {
    const bars = weekdays("2025-01-01", "2025-07-10", () => 1400).map((b) => (b.date === "2025-03-12" ? { ...b, close: 140 } : b));
    const fx = fxPeriodAverage(bars, H1);
    expect(fx.rate).toBe(1400);
    expect(fx.dropped).toEqual([{ date: "2025-03-12", close: 140, median: 1400 }]);
  });

  it("keeps a real move inside the guard", () => {
    // A 5.8% gap to the month's median is the largest real one measured
    // (Nov 2022); the guard must not touch it.
    const bars = weekdays("2025-01-01", "2025-07-10", (d) => (d === "2025-03-12" ? 1400 * 1.058 : 1400));
    expect(SPIKE_GUARD).toBeGreaterThan(0.058);
    expect(fxPeriodAverage(bars, H1).dropped).toEqual([]);
  });

  it("withholds the whole period when a month is short of closes — never averages over a hole", () => {
    const bars = weekdays("2025-01-01", "2025-07-10", () => 1400).filter((b) => !(b.date >= "2025-04-01" && b.date <= "2025-04-20"));
    const fx = fxPeriodAverage(bars, H1);
    expect(fx.rate).toBeNull();
    expect(fx.withheld).toMatch(/Apr 2025 has \d+/);
    expect(fx.withheld).toContain(String(MIN_CLOSES_PER_MONTH));
  });

  it("withholds a period that has not ended", () => {
    const bars = weekdays("2025-01-01", "2025-06-20", () => 1400);
    const fx = fxPeriodAverage(bars, H1);
    expect(fx.rate).toBeNull();
    expect(fx.withheld).toMatch(/has not ended.*2025-06-20/);
  });

  it("says so when nothing was read", () => {
    expect(fxPeriodAverage([], H1).withheld).toMatch(/no USD\/KRW closes/);
  });
});

describe("USD/KRW quarter averages for the ten-year view", () => {
  // Weekday closes from FX_HISTORY_FROM, a different level each quarter: 1,100 + 10 × the quarter's index.
  const level = (d: string) => 1100 + 10 * ((Number(d.slice(0, 4)) - 2015) * 4 + Math.floor((Number(d.slice(5, 7)) - 1) / 3));
  const bars = weekdays(FX_HISTORY_FROM, "2019-12-31", level);

  it("averages every quarter from 2015 over its own months, under the same guards", () => {
    const keys = ["2015-Q1", "2016-Q1", "2017-Q4", "2019-Q4"];
    const fx = fxQuarterAverages(bars, keys);
    expect([...fx.keys()]).toEqual(keys);
    expect(fx.get("2015-Q1")!.rate).toBe(1100);
    expect(fx.get("2016-Q1")!.rate).toBe(1140);
    expect(fx.get("2017-Q4")!.rate).toBe(1210);
    expect(fx.get("2019-Q4")!.rate).toBe(1290);
    expect(fx.get("2015-Q1")!.label).toBe("1Q15");
    expect(fx.get("2015-Q1")!.months.map((m) => m.period)).toEqual(["2015-01", "2015-02", "2015-03"]);
    // The December 2014 lead-in never enters January 2015.
    expect(fx.get("2015-Q1")!.closes).toBe(bars.filter((b) => b.date >= "2015-01-01" && b.date <= "2015-03-31").length);
  });

  it("averages a first half over January–June for a half-year row", () => {
    const h = fxQuarterAverages(bars, ["2016-H1"]).get("2016-H1")!;
    expect(fxSpanOf("2016-H1")).toEqual({ label: "H1 2016", from: "2016-01", to: "2016-06" });
    const inH = bars.filter((b) => b.date >= "2016-01-01" && b.date <= "2016-06-30");
    expect(h.rate).toBeCloseTo(inH.reduce((s, b) => s + b.close, 0) / inH.length, 9);
  });

  it("withholds only the quarter with a short month, and a quarter not over", () => {
    const holed = bars.filter((b) => !(b.date >= "2017-05-01" && b.date <= "2017-05-20"));
    const fx = fxQuarterAverages(holed, ["2017-Q1", "2017-Q2", "2017-Q3"]);
    expect(fx.get("2017-Q1")!.rate).not.toBeNull();
    expect(fx.get("2017-Q2")!.rate).toBeNull();
    expect(fx.get("2017-Q2")!.withheld).toMatch(/May 2017 has \d+/);
    expect(fx.get("2017-Q3")!.rate).not.toBeNull();
    expect(fxQuarterAverages(bars, ["2020-Q1"]).get("2020-Q1")!.withheld).toMatch(/has not ended/);
    expect(() => fxSpanOf("2020-H2")).toThrow(/not a quarter or first-half key/);
  });
});
