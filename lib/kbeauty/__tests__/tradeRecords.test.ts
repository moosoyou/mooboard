import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { windowSum, type CellSeries, type DestinationInfo } from "../trade";
import { calendarShift } from "../tradeCalendar";
import type { LongRunBasis } from "../tradeLongRun";
import type { TradeNote } from "../tradeNotes";
import type { Period } from "../tradePeriods";
import { periodRange } from "../tradePeriods";
import {
  LEVEL_BASIS_FROM,
  RUN_MIN_MONTHS,
  SINCE_MIN_MONTHS,
  largestText,
  levelClause,
  rankedWindows,
  recordsLine,
  seriesClauses,
  seriesLine,
  tradeRecords,
  type TradeRecords,
} from "../tradeRecords";

/**
 * The record readings on the stored history as GET /api/kbeauty/trade-history
 * served it on 2026-10-09, through Aug 2026 (data/long-run-all-2026-08.json:
 * the All cosmetics totals only). The numbers are today's; a new month
 * changes them, which is the point — re-read the fixture from the route when
 * one lands and update the figures here.
 */
const FIXTURE = JSON.parse(fs.readFileSync(path.join(__dirname, "data/long-run-all-2026-08.json"), "utf8")) as {
  periods: Period[];
  world: CellSeries;
  destinations: Record<string, CellSeries>;
  notes: TradeNote[];
  destinationInfo: { key: DestinationInfo["key"]; label: string }[];
};

const withKg = (s: CellSeries): CellSeries => ({ ...s, kg: [] });

function basisOf(f: typeof FIXTURE, cut?: (s: CellSeries) => CellSeries): LongRunBasis {
  const c = cut ?? ((s: CellSeries) => s);
  return {
    key: "all",
    label: "All cosmetics",
    note: "",
    inferred: false,
    buckets: [],
    world: { total: c(withKg(f.world)) },
    destinations: Object.fromEntries(Object.entries(f.destinations).map(([k, s]) => [k, c(withKg(s))])),
  };
}

const destinations: DestinationInfo[] = FIXTURE.destinationInfo.map((d) => ({ ...d, members: [] }));
const records = tradeRecords(basisOf(FIXTURE), FIXTURE.periods, FIXTURE.notes, destinations)!;
const dest = (r: TradeRecords, key: string) => r.destinations.find((d) => d.key === key)!;
const entryIdx = (key: string) => FIXTURE.notes.filter((n) => key === "WORLD" || n.partner === key).map((n) => FIXTURE.periods.indexOf(n.period));

/** The history up to `end`, every series cut there. */
function upTo(end: Period): TradeRecords {
  const n = FIXTURE.periods.indexOf(end) + 1;
  const cut = (s: CellSeries): CellSeries => ({ ...s, value: s.value.slice(0, n) });
  return tradeRecords(basisOf(FIXTURE, cut), FIXTURE.periods.slice(0, n), FIXTURE.notes, destinations)!;
}

describe("in the record since 2002 — today's readings (to Aug 2026)", () => {
  it("reads to the newest month the route serves", () => {
    expect(FIXTURE.periods[0]).toBe("2002-01");
    expect(records.end).toBe("2026-08");
  });

  it("World: the 12-month total $13.71bn is a record — over every window from Jan–Dec 2002", () => {
    expect(records.world.level).toMatchObject({ record: true, rankedFrom: null, since: null, peak: null });
    expect(levelClause(records.world.level!)).toBe("12-month total $13.71bn, a record");
  });

  it("World: the 3-month YoY, +43.3%, is the highest since Jul 2018 — Aug 2026 is not calendar-shifted, so it is ranked", () => {
    expect(calendarShift("2026-08", 3)).toBeNull(); // Jun-Aug holds no festival month
    expect(records.world.growth!.pct).toBeCloseTo(0.433, 3);
    expect(records.world.growth!.rank).toEqual({ kind: "high", since: "2018-07", rankedFrom: null });
    // The margin is thin: Jun 2021's 3-month YoY, the highest between, was +42.5%.
    const w = rankedWindows(withKg(FIXTURE.world), FIXTURE.periods, FIXTURE.periods.length - 1, entryIdx("WORLD"));
    const between = w.growth.filter((x) => x.period > "2018-07" && x.period < "2026-08");
    const top = between.reduce((m, x) => (x.value > m.value ? x : m));
    expect(top.period).toBe("2021-06");
    expect(top.value).toBeCloseTo(0.425, 3);
  });

  it("World: the 3-month YoY has been above zero for 38 months in a row, from Jul 2023", () => {
    expect(records.world.run).toEqual({ months: 38, from: "2023-07" });
  });

  it("China: 59% below its Nov 2021 peak, and its 3-month YoY the highest since Nov 2021", () => {
    const cn = dest(records, "CN");
    expect(cn.level).toMatchObject({ record: false, since: null, peak: { period: "2021-11" } });
    expect(cn.level!.peak!.below).toBeCloseTo(0.593, 3);
    expect(seriesClauses(cn)).toEqual(["12-month total $1.99bn, 59% below its Nov 2021 peak", "3-month YoY +17.8%, the highest since Nov 2021"]);
  });

  it("8 of 11 destinations are at a record 12-month total — all but China, Hong Kong and Taiwan", () => {
    expect(records.atRecord).toEqual({ count: 8, of: 11 });
    expect(records.destinations.filter((d) => !d.level!.record).map((d) => d.key)).toEqual(["CN", "HK", "TW"]);
  });

  it("the United States: the largest destination on 12-month totals to Aug 2026 since Oct 2025, passing China — no earlier time named", () => {
    expect(records.largest).toEqual({ key: "US", label: "United States", since: "2025-10", passed: { key: "CN", label: "China" }, before: null });
    expect(largestText(records.largest!, records.end)).toBe("On 12-month totals to Aug 2026, the United States has been the largest destination since Oct 2025, passing China.");
    // On the board's own totals it was last larger in the window to Apr 2004 — by 1.1%, and by 0.1-5.4%
    // from Jul 2003: soap lines the cited totals leave out are in both, so that order is not established
    // and, as a window before 2020, never named.
    const end = FIXTURE.periods.indexOf("2004-04");
    const us = windowSum(withKg(FIXTURE.destinations.US), end, 12).value!;
    const cn = windowSum(withKg(FIXTURE.destinations.CN), end, 12).value!;
    expect(us / cn - 1).toBeCloseTo(0.011, 3);
    expect(largestText(records.largest!, records.end)).not.toMatch(/2004|first time/);
  });

  it("says it in one line, tied to the data month, with the records as one count — a record 12-month total, never a '12-month record'", () => {
    expect(recordsLine(records)).toBe(
      "In the record since 2002, to Aug 2026: World 12-month total $13.71bn, a record; 3-month YoY +43.3%, the highest since Jul 2018, above zero for 38 months in a row; 8 of 11 destinations at a record 12-month total.",
    );
    expect(recordsLine(records)).not.toMatch(/12-month (record|high)/);
  });

  it("gives a destination its own line, tied to the month — the grid tooltip's and the picked panel's", () => {
    expect(seriesLine(records, "CN")).toBe("In the record since 2002, to Aug 2026: 12-month total $1.99bn, 59% below its Nov 2021 peak; 3-month YoY +17.8%, the highest since Nov 2021.");
    expect(seriesLine(records, "WORLD")).toBe(
      "In the record since 2002, to Aug 2026: 12-month total $13.71bn, a record; 3-month YoY +43.3%, the highest since Jul 2018, above zero for 38 months in a row.",
    );
    expect(seriesLine(records, "HK")).toBeNull();
  });

  it("the United Kingdom: a record-high 3-month YoY says its ranking starts in Jun 2013, not 2002 — a small base before", () => {
    const uk = dest(records, "UK");
    expect(uk.growth!.rank).toEqual({ kind: "high", since: null, rankedFrom: "2013-06" });
    expect(seriesClauses(uk)[1]).toBe("3-month YoY +215.9%, a record high (ranked from Jun 2013), above zero for 48 months in a row");
    // Rest of world's ranking reaches back to Jan–Mar 2003, so its record says nothing more.
    expect(seriesClauses(dest(records, "ROW"))[1]).toBe("3-month YoY +105.0%, a record high, above zero for 73 months in a row");
  });
});

describe("the ranking rule", () => {
  it("skips every window touching a lettered China entry — the Dec 2010–Feb 2011 3-month window among them", () => {
    const end = FIXTURE.periods.length - 1;
    const world = rankedWindows(withKg(FIXTURE.world), FIXTURE.periods, end, entryIdx("WORLD"));
    const china = rankedWindows(withKg(FIXTURE.destinations.CN), FIXTURE.periods, end, entryIdx("CN"));
    const growthAt = (w: typeof world) => new Set(w.growth.map((x) => x.period));
    const levelAt = (w: typeof world) => new Set(w.levels.map((x) => x.period));
    for (const w of [world, china]) {
      // As the window itself (Oct–Dec 2010 to Dec 2010–Feb 2011) and as the year-earlier base (to Dec 2011 – Feb 2012).
      for (const p of ["2010-12", "2011-01", "2011-02", "2011-12", "2012-01", "2012-02", "2004-12", "2005-02", "2005-12", "2006-02"]) expect(growthAt(w).has(p), p).toBe(false);
      for (const p of [...periodRange("2004-12", "2005-11"), ...periodRange("2010-12", "2011-11")]) expect(levelAt(w).has(p), p).toBe(false);
      expect(growthAt(w).has("2011-03")).toBe(true);
      expect(levelAt(w).has("2011-12")).toBe(true);
    }
    // Ranked, Dec 2010–Feb 2011 would be World's highest 3-month YoY of all (+184%).
    const unskipped = rankedWindows(withKg(FIXTURE.world), FIXTURE.periods, end, []);
    const feb2011 = unskipped.growth.find((x) => x.period === "2011-02")!;
    expect(feb2011.value).toBeGreaterThan(1.8);
    expect(Math.max(...unskipped.growth.map((x) => x.value))).toBe(feb2011.value);
    // A destination the entries do not land on keeps the window.
    const japan = rankedWindows(withKg(FIXTURE.destinations.JP), FIXTURE.periods, end, []);
    expect(japan.growth.some((x) => x.period === "2011-02")).toBe(true);
  });

  it("draws no 3-month superlative from a calendar-shifted month, and skips such months as benchmarks — the run counts them as printed", () => {
    // Nov 2023–Jan 2024: Seollal took two working days in Jan 2023 and none in Jan 2024.
    expect(calendarShift("2024-01", 3)).toMatchObject({ festival: "Seollal" });
    const jan = upTo("2024-01");
    expect(jan.world.growth!.pct).toBeCloseTo(0.33, 2);
    expect(jan.world.growth!.rank).toBeNull();
    expect(jan.world.run).toEqual({ months: 7, from: "2023-07" });
    // The 12-month reading stands: a whole year holds both months of each festival.
    expect(levelClause(jan.world.level!)).toBe("12-month total $8.79bn, 4.3% below its Dec 2021 peak");
    const w = rankedWindows(withKg(FIXTURE.world), FIXTURE.periods, FIXTURE.periods.length - 1, entryIdx("WORLD"));
    expect(w.growth.some((x) => x.period === "2024-01")).toBe(false);
  });

  it("on the Sep 2026 print (15 Oct), Jul–Sep is calendar-shifted: the line keeps the 12-month reading and the run, and ranks no 3-month YoY", () => {
    // Synthetic: every series' Sep 2026 set at its Sep 2025 figure plus a third. Not a forecast — the shape of the line only.
    const periods = [...FIXTURE.periods, "2026-09"];
    const grow = (s: CellSeries): CellSeries => ({ ...s, value: [...s.value, Math.round(s.value[s.value.length - 12]! * 1.33)] });
    const r = tradeRecords(basisOf(FIXTURE, grow), periods, FIXTURE.notes, destinations)!;
    expect(calendarShift("2026-09", 3)).toMatchObject({ festival: "Chuseok" });
    expect(r.world.growth!.rank).toBeNull();
    expect(r.world.run!.months).toBe(39);
    expect(recordsLine(r)).toMatch(/^In the record since 2002, to Sep 2026: World 12-month total \$[\d.]+bn, a record; 3-month YoY above zero for 39 months in a row; \d+ of 11 destinations at a record 12-month total\.$/);
  });

  it(`compares a 12-month total with windows before ${LEVEL_BASIS_FROM} only where it is above them — no "since" or "peak" names one`, () => {
    // Hong Kong's highest 12 months end Jul 2018: on the most-cited count, lower — so nothing is said of its level.
    const hk = dest(records, "HK");
    const w = rankedWindows(withKg(FIXTURE.destinations.HK), FIXTURE.periods, FIXTURE.periods.length - 1, []);
    expect(w.levels.reduce((m, x) => (x.value > m.value ? x : m)).period).toBe("2018-07");
    expect(hk.level).toMatchObject({ record: false, since: null, peak: null });
    expect(levelClause(hk.level!)).toBeNull();
    expect(seriesClauses(hk)).toEqual([]);
    // A record over pre-2020 windows holds on either count: the board's totals then ran above the cited ones.
    expect(records.world.level!.record).toBe(true);
  });

  it(`says "since" only ${SINCE_MIN_MONTHS} months or more back; a nearer window falls to the distance below the highest window`, () => {
    const tw = dest(records, "TW");
    expect(tw.level).toMatchObject({ record: false, since: null, peak: { period: "2026-06" } });
    expect(seriesClauses(tw)[0]).toBe("12-month total $365mn, 1.7% below its Jun 2026 peak");
    expect(seriesClauses(tw)[1]).toBe("3-month YoY −7.1%, the lowest since Jun 2023");
    // One place per total: a "since" does not also give the distance below the highest window.
    expect(levelClause({ value: 1.5e9, record: false, rankedFrom: null, since: "2023-03", peak: { period: "2021-11", value: 3e9, below: 0.5 } })).toBe(
      "12-month total $1.50bn, the highest since Mar 2023",
    );
  });

  it(`names a run of 3-month YoYs above zero only from ${RUN_MIN_MONTHS} months`, () => {
    expect(dest(records, "CN").run).toEqual({ months: 2, from: "2026-07" });
    expect(seriesClauses(dest(records, "CN")).join(" ")).not.toMatch(/in a row/);
    expect(seriesClauses(dest(records, "ASEAN"))).toEqual(["12-month total $1.62bn, a record", "3-month YoY above zero for 17 months in a row"]);
  });

  it("names the largest destination only from a month it passed another, on windows from 2020 — never a run reaching back to the first", () => {
    // Cut at Sep 2025, China had been the largest in every window from Jan–Dec 2020: there is no month it began.
    expect(upTo("2025-09").largest).toBeNull();
    expect(upTo("2025-10").largest).toEqual({ key: "US", label: "United States", since: "2025-10", passed: { key: "CN", label: "China" }, before: null });
  });

  it("skips a YoY on a small base and any window starting before a definition change", () => {
    const periods = periodRange("2010-01", "2014-12");
    // $0.5mn a month through 2011, then $2mn: 2012's YoYs sit on a base under $1mn a month.
    const value = periods.map((p) => (p < "2012-01" ? 500_000 : p < "2013-01" ? 2_000_000 : 2_400_000));
    const s: CellSeries = { value, kg: [] };
    const w = rankedWindows(s, periods, periods.length - 1, []);
    expect(w.growth.every((x) => x.period >= "2013-01")).toBe(true);
    // The same series with a definition change in Jul 2013: only windows from Jul 2013 on count.
    const broken = rankedWindows({ ...s, breaks: ["2013-07"] }, periods, periods.length - 1, []);
    expect(broken.levels.map((x) => x.period)[0]).toBe("2014-06");
    expect(broken.growth.map((x) => x.period)[0]).toBe("2014-09");
  });
});
