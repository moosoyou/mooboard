import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { gridWindow, windowSum, type CellSeries, type DestinationInfo } from "../trade";
import { calendarShift } from "../tradeCalendar";
import { headline } from "../tradeView";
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
  levelReading,
  rankedWindows,
  recordsLine,
  seriesClauses,
  seriesLine,
  tradeRecords,
  windowLine,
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

describe("the record line, since 2002 — today's readings (to Aug 2026)", () => {
  it("reads to the newest month the route serves", () => {
    expect(FIXTURE.periods[0]).toBe("2002-01");
    expect(records.end).toBe("2026-08");
  });

  it("World: the 12-month total $13.71bn is a record — over every window from Jan–Dec 2002, the calendar-shifted ones skipped or not", () => {
    expect(calendarShift("2026-08", 12)).toBeNull(); // Sep 2025 - Aug 2026 holds both months of each festival's pair
    expect(records.world.level).toMatchObject({ record: true, rankedFrom: null, since: null, peak: null });
    expect(levelClause(records.world.level!)).toBe("12-month total $13.71bn, a record");
    // Skipping the calendar-shifted benchmarks changes nothing here: it is above every window, shifted ones included.
    const w = rankedWindows(withKg(FIXTURE.world), FIXTURE.periods, FIXTURE.periods.length - 1, entryIdx("WORLD"));
    const before = w.sizes.filter((x) => x.period < "2026-08");
    expect(before.length).toBeGreaterThan(w.levels.length - 1);
    expect(Math.max(...before.map((x) => x.value))).toBeLessThan(records.world.level!.value);
  });

  it("World: the 3-month YoY, +43.3%, was last this high in Jul 2018 — Aug 2026 is not calendar-shifted, so it is ranked", () => {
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

  it("China: 59% below its Nov 2021 peak, and its 3-month YoY last this high in Nov 2021", () => {
    const cn = dest(records, "CN");
    expect(cn.level).toMatchObject({ record: false, since: null, peak: { period: "2021-11" } });
    expect(cn.level!.peak!.below).toBeCloseTo(0.593, 3);
    expect(seriesClauses(cn)).toEqual(["12-month total $1.99bn, 59% below its Nov 2021 peak", "3-month YoY +17.8%, last this high in Nov 2021"]);
  });

  it("9 of 12 destinations are at a record 12-month total — all but China, Hong Kong and Taiwan", () => {
    expect(records.atRecord).toEqual({ count: 9, of: 12 });
    expect(records.destinations.filter((d) => !d.level!.record).map((d) => d.key)).toEqual(["CN", "HK", "TW"]);
  });

  it("the United States: the largest destination in every 12-month total from the one to Oct 2025 to the one to Aug 2026, passing China — no earlier time named", () => {
    expect(records.largest).toEqual({ key: "US", label: "United States", since: "2025-10", passed: { key: "CN", label: "China" }, before: null });
    expect(largestText(records.largest!, records.end)).toBe(
      "The United States has been the largest destination in every 12-month total from the one to Oct 2025, when it passed China, to the one to Aug 2026.",
    );
    // Under United States vs China, whose header already says "United States passed China in 2025", China is not named twice.
    expect(largestText(records.largest!, records.end, ["US", "CN"])).toBe(
      "The United States has been the largest destination in every 12-month total from the one to Oct 2025 to the one to Aug 2026.",
    );
    // "Every": the run is unbroken — the calendar-shifted windows to Jan 2026 (Seollal) and Sep 2025 (Chuseok) are read
    // for it, since a shift moves no destination past another in one window. China led the one to Sep 2025.
    const usw = rankedWindows(withKg(FIXTURE.destinations.US), FIXTURE.periods, FIXTURE.periods.length - 1, []);
    const cnw = rankedWindows(withKg(FIXTURE.destinations.CN), FIXTURE.periods, FIXTURE.periods.length - 1, entryIdx("CN"));
    for (const p of ["2025-09", "2026-01"]) {
      expect(calendarShift(p, 12), p).not.toBeNull();
      expect(usw.levels.some((x) => x.period === p)).toBe(false);
      expect(usw.sizes.some((x) => x.period === p)).toBe(true);
    }
    const at = (w: typeof usw, p: string) => w.sizes.find((x) => x.period === p)!.value;
    expect(at(cnw, "2025-09")).toBeGreaterThan(at(usw, "2025-09"));
    expect(at(usw, "2026-01")).toBeGreaterThan(at(cnw, "2026-01"));
    // On the board's own totals it was last larger in the window to Apr 2004 — by 1.1%, and by 0.1-5.4%
    // from Jul 2003: soap lines the cited totals leave out are in both, so that order is not established
    // and, as a window before 2020, never named.
    const end = FIXTURE.periods.indexOf("2004-04");
    const us = windowSum(withKg(FIXTURE.destinations.US), end, 12).value!;
    const cn = windowSum(withKg(FIXTURE.destinations.CN), end, 12).value!;
    expect(us / cn - 1).toBeCloseTo(0.011, 3);
    expect(largestText(records.largest!, records.end)).not.toMatch(/2004|before that/);
  });

  it("says it in one line, tied to the data month, with the records as one count — 'record' once, never a '12-month record', never 'highest'", () => {
    const line = recordsLine(records)!;
    expect(line).toBe(
      "Since 2002, to Aug 2026: World 12-month total $13.71bn, a record, as for 9 of 12 destinations; 3-month YoY +43.3%, last this high in Jul 2018, above zero for 38 months in a row.",
    );
    expect(line).not.toMatch(/12-month (record|high)/);
    expect(line.match(/record/g)).toHaveLength(1);
    // The Overview tile prints this line under its "Highest 3-month YoY" (the fastest destination): no second sense of "highest".
    expect(line).not.toMatch(/highest/i);
  });

  it("never has a World record 'back to' a month, so the count always joins it and 'record' is said once", () => {
    // World's first 12-month window, Jan–Dec 2002, holds whole festival pairs, no lettered entry (Dec 2004, Dec 2010)
    // and no definition change after its first month: its ranking reaches the history's first window.
    const w = rankedWindows(withKg(FIXTURE.world), FIXTURE.periods, FIXTURE.periods.length - 1, entryIdx("WORLD"));
    expect(w.levels[0].period).toBe("2002-12");
    expect(FIXTURE.world.breaks ?? []).toEqual(["2002-01"]);
    expect(FIXTURE.notes.map((n) => n.period)).toEqual(["2004-12", "2010-12"]);
    // Its only break is its first month, so at any newest month the ranking starts at that same window.
    for (const p of ["2003-12", "2011-12", "2019-12", "2026-08"]) expect(rankedWindows(withKg(FIXTURE.world), FIXTURE.periods, FIXTURE.periods.indexOf(p), entryIdx("WORLD")).levels[0].period, p).toBe("2002-12");
    expect(records.world.level!.rankedFrom).toBeNull();
  });

  it("states the count as its own clause when World's total is not a record", () => {
    const r: TradeRecords = { ...records, world: { ...records.world, level: { value: 1.3e10, record: false, rankedFrom: null, since: null, peak: { period: "2026-06", value: 1.32e10, below: 0.015 } } } };
    expect(recordsLine(r)).toBe(
      "Since 2002, to Aug 2026: World 12-month total $13.00bn, 1.5% below its Jun 2026 peak; 3-month YoY +43.3%, last this high in Jul 2018, above zero for 38 months in a row; 9 of 12 destinations at a record 12-month total.",
    );
    expect(recordsLine({ ...records, atRecord: { count: 0, of: 12 } })).toMatch(/^Since 2002, to Aug 2026: World 12-month total \$13\.71bn, a record, as for none of the 12 destinations; /);
  });

  it("gives a destination its own line, tied to the month — the grid tooltip's and the picked panel's", () => {
    expect(seriesLine(records, "CN")).toBe("Since 2002, to Aug 2026: 12-month total $1.99bn, 59% below its Nov 2021 peak; 3-month YoY +17.8%, last this high in Nov 2021.");
    expect(seriesLine(records, "WORLD")).toBe(
      "Since 2002, to Aug 2026: 12-month total $13.71bn, a record; 3-month YoY +43.3%, last this high in Jul 2018, above zero for 38 months in a row.",
    );
    expect(seriesLine(records, "HK")).toBeNull();
    for (const d of destinations) expect((seriesLine(records, d.key) ?? "").match(/record/g)?.length ?? 0, d.key).toBeLessThanOrEqual(1);
  });

  it("puts a destination's line only under a grid window ending at the readings' month — Monthly, not Quarterly (Q2 2026) or Annual (2025)", () => {
    const world = withKg(FIXTURE.world);
    const end = (view: "monthly" | "quarterly" | "annual") => FIXTURE.periods[gridWindow(world, FIXTURE.periods, view)!.end];
    expect([end("monthly"), end("quarterly"), end("annual")]).toEqual(["2026-08", "2026-06", "2025-12"]);
    expect(windowLine(records, end("monthly"), "CN")).toBe(seriesLine(records, "CN"));
    expect(windowLine(records, end("quarterly"), "CN")).toBeNull();
    expect(windowLine(records, end("annual"), "CN")).toBeNull();
    expect(windowLine(null, end("monthly"), "CN")).toBeNull();
    expect(windowLine(records, null, "CN")).toBeNull();
    // A quarter that closes at the readings' month carries it: Q3 2026 once Sep 2026 is the newest month.
    expect(windowLine({ ...records, end: "2026-09" }, "2026-09", "CN")).toMatch(/^Since 2002, to Sep 2026: /);
  });

  it("the United Kingdom: a 3-month YoY above every earlier one says how far back that reaches — Jun 2013, not 2002, a small base before", () => {
    const uk = dest(records, "UK");
    expect(uk.growth!.rank).toEqual({ kind: "high", since: null, rankedFrom: "2013-06" });
    expect(seriesClauses(uk)[1]).toBe("3-month YoY +215.9%, above every earlier one back to Jun 2013, above zero for 48 months in a row");
    // Rest of world's ranking reaches back to Jan–Mar 2003, so its record says nothing more.
    expect(seriesClauses(dest(records, "ROW"))[1]).toBe("3-month YoY +107.9%, above every earlier one, above zero for 73 months in a row");
  });

  it("Australia, a destination of its own since 15 Oct 2026, read from Jan 2002: its line reaches back to the history's first window", () => {
    expect(seriesLine(records, "AU")).toBe(
      "Since 2002, to Aug 2026: 12-month total $226mn, a record; 3-month YoY +90.0%, last this high in Oct 2014, above zero for 55 months in a row.",
    );
    expect(dest(records, "AU").level!.rankedFrom).toBeNull();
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

  it("draws no superlative from a calendar-shifted window, 3 months or 12, and skips such windows as benchmarks — the run counts them as printed", () => {
    // Nov 2023–Jan 2024: Seollal took two working days in Jan 2023 and none in Jan 2024. Feb 2023–Jan 2024 held
    // no Seollal at all (2023's fell in January 2023, 2024's in February 2024); Feb 2022–Jan 2023 held two.
    expect(calendarShift("2024-01", 3)).toMatchObject({ festival: "Seollal" });
    expect(calendarShift("2024-01", 12)).toMatchObject({ festival: "Seollal", workdays: 0, priorWorkdays: 4 });
    const jan = upTo("2024-01");
    expect(jan.world.growth!.pct).toBeCloseTo(0.33, 2);
    expect(jan.world.growth!.rank).toBeNull();
    expect(jan.world.level).toBeNull();
    expect(jan.atRecord).toBeNull();
    expect(jan.world.run).toEqual({ months: 7, from: "2023-07" });
    expect(recordsLine(jan)).toBeNull(); // a run under 12 months is not named either
    // A month on, both windows count again.
    expect(levelClause(upTo("2024-02").world.level!)).toBe("12-month total $8.86bn, last this high in Feb 2022");
    const w = rankedWindows(withKg(FIXTURE.world), FIXTURE.periods, FIXTURE.periods.length - 1, entryIdx("WORLD"));
    expect(w.growth.some((x) => x.period === "2024-01")).toBe(false);
    // Every 12-month window skipped for the calendar since 2020 ends in January or September.
    expect(w.sizes.filter((x) => x.period >= "2020-01" && !w.levels.includes(x)).map((x) => x.period)).toEqual([
      "2020-01", "2021-01", "2021-09", "2022-01", "2022-09", "2024-01", "2024-09", "2025-01", "2025-09", "2026-01",
    ]);
  });

  it("skips a calendar-shifted 12-month window as a benchmark: one holding a festival twice cannot hold a record back", () => {
    // Synthetic: $100mn a month; Feb 2024 and Jan 2025 each $60mn more — only Feb 2024–Jan 2025, which holds
    // Seollal 2024 and 2025 (6 working days against none a year earlier), holds both — and the newest month $90mn more.
    const periods = periodRange("2020-01", "2026-08");
    const value = periods.map((p) => 1e8 + (p === "2024-02" || p === "2025-01" ? 6e7 : 0) + (p === "2026-08" ? 9e7 : 0));
    const end = periods.length - 1;
    const w = rankedWindows({ value, kg: [] }, periods, end, []);
    expect(calendarShift("2025-01", 12)).toMatchObject({ festival: "Seollal", workdays: 6, priorWorkdays: 0 });
    expect(w.sizes.reduce((m, x) => (x.value > m.value ? x : m)).period).toBe("2025-01"); // above the newest, and read for the largest destination…
    expect(w.levels.some((x) => x.period === "2025-01")).toBe(false); // …but no benchmark
    expect(levelReading(w, periods, end)).toMatchObject({ record: true });
  });

  it("on the Sep 2026 print (15 Oct), Jul–Sep and Oct 2025–Sep 2026 are calendar-shifted: the line keeps only the run, and the largest destination still reads", () => {
    // Synthetic: every series' Sep 2026 set at its Sep 2025 figure plus a third. Not a forecast — the shape of the line only.
    const periods = [...FIXTURE.periods, "2026-09"];
    const grow = (s: CellSeries): CellSeries => ({ ...s, value: [...s.value, Math.round(s.value[s.value.length - 12]! * 1.33)] });
    const r = tradeRecords(basisOf(FIXTURE, grow), periods, FIXTURE.notes, destinations)!;
    expect(calendarShift("2026-09", 3)).toMatchObject({ festival: "Chuseok" });
    expect(calendarShift("2026-09", 12)).toMatchObject({ festival: "Chuseok", workdays: 5, priorWorkdays: 0 });
    expect(r.world.growth!.rank).toBeNull();
    expect(r.world.level).toBeNull();
    expect(r.atRecord).toBeNull();
    expect(r.world.run!.months).toBe(39);
    expect(recordsLine(r)).toBe("Since 2002, to Sep 2026: 3-month YoY above zero for 39 months in a row.");
    // Destinations set against each other within one window: the shift moves none past another.
    expect(r.largest).toMatchObject({ key: "US", since: "2025-10" });
    // A month later both windows (Aug–Oct, Nov 2025–Oct 2026) hold both of Chuseok's months, and count again.
    expect(calendarShift("2026-10", 3)).toBeNull();
    expect(calendarShift("2026-10", 12)).toBeNull();
  });

  it("matches the Reference on what the Monthly view marks: a month, a 3-month YoY, a quarter to date and a year to date — never its trailing 12 months", () => {
    // The Reference says a calendar-shifted 12-month total is skipped here though the Monthly view does not mark it.
    // Should the Trailing 12 months tile ever carry the marker, that sentence changes with it.
    const h = headline(withKg(FIXTURE.world), FIXTURE.periods, "usd")!;
    expect(Object.keys(h)).toEqual(expect.arrayContaining(["shift", "shift3"]));
    expect(h.qtd).toHaveProperty("shift");
    expect(h.ytd).toHaveProperty("shift");
    expect(h.t12m).not.toHaveProperty("shift");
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

  it(`says "last this high (low) in" only ${SINCE_MIN_MONTHS} months or more back; a nearer window falls to the distance below the highest window`, () => {
    const tw = dest(records, "TW");
    expect(tw.level).toMatchObject({ record: false, since: null, peak: { period: "2026-06" } });
    expect(seriesClauses(tw)[0]).toBe("12-month total $365mn, 1.7% below its Jun 2026 peak");
    expect(seriesClauses(tw)[1]).toBe("3-month YoY −7.1%, last this low in Jun 2023");
    // One place per total: a "last this high" does not also give the distance below the highest window.
    expect(levelClause({ value: 1.5e9, record: false, rankedFrom: null, since: "2023-03", peak: { period: "2021-11", value: 3e9, below: 0.5 } })).toBe(
      "12-month total $1.50bn, last this high in Mar 2023",
    );
    // A record whose ranking starts later than the history says how far back it reaches.
    expect(levelClause({ value: 1.5e9, record: true, rankedFrom: "2021-12", since: null, peak: null })).toBe("12-month total $1.50bn, a record back to Dec 2021");
  });

  it(`gives a 12-month total no clause when it is no record, its highest window starts before ${LEVEL_BASIS_FROM} and the latest window at least as high is near or also before it`, () => {
    // Hong Kong today: highest Aug 2017–Jul 2018; the latest window at least as high ends Jul 2026, under 24 months back.
    const w = rankedWindows(withKg(FIXTURE.destinations.HK), FIXTURE.periods, FIXTURE.periods.length - 1, []);
    const cur = w.levels.at(-1)!;
    expect(w.levels.filter((x) => x.end < cur.end && x.value >= cur.value).at(-1)!.period).toBe("2026-07");
    expect(dest(records, "HK").level).toMatchObject({ record: false, since: null, peak: null });
    // Were that latest window 24 months or more back and from 2020, the total would say so, highest window or not.
    expect(levelClause({ value: 7e8, record: false, rankedFrom: null, since: "2023-03", peak: null })).toBe("12-month total $700mn, last this high in Mar 2023");
  });

  it(`names a run of 3-month YoYs above zero only from ${RUN_MIN_MONTHS} months`, () => {
    expect(dest(records, "CN").run).toEqual({ months: 2, from: "2026-07" });
    expect(seriesClauses(dest(records, "CN")).join(" ")).not.toMatch(/in a row/);
    expect(seriesClauses(dest(records, "ASEAN"))).toEqual(["12-month total $1.62bn, a record", "3-month YoY above zero for 17 months in a row"]);
  });

  it("names the largest destination only for an unbroken run that began when it passed another, on windows from 2020 — never a run reaching back to the first", () => {
    // Cut at Sep 2025, China had been the largest in every window from Jan–Dec 2020: there is no month it began.
    expect(upTo("2025-09").largest).toBeNull();
    expect(upTo("2025-10").largest).toEqual({ key: "US", label: "United States", since: "2025-10", passed: { key: "CN", label: "China" }, before: null });
    // A window not read just before the run (synthetic: one US month unread, Oct 2024, so the US windows to
    // Oct 2024 - Sep 2025 are not read): there is no window the run began in, so nothing is said.
    const n = FIXTURE.periods.indexOf("2025-12") + 1;
    const gap = FIXTURE.periods.indexOf("2024-10");
    const cut = (s: CellSeries): CellSeries => ({ ...s, value: s.value.slice(0, n) });
    const b = basisOf(FIXTURE, cut);
    const us = b.destinations.US!;
    b.destinations.US = { ...us, value: us.value.map((v, k) => (k === gap ? null : v)) };
    const r = tradeRecords(b, FIXTURE.periods.slice(0, n), FIXTURE.notes, destinations)!;
    expect(upTo("2025-12").largest).toMatchObject({ key: "US", since: "2025-10" });
    expect(r.largest).toBeNull();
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
