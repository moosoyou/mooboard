import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { exportsViews } from "../boardTabs";
import { EARLIEST_RELEASE_HELD, SMALL_BASE_USD, compare, indexCells, type CellSeries } from "../trade";
import { BASES, BASIS_KEYS, DEVICE_LINE, LONG_RUN_FROM } from "../tradeCodes";
import { syntheticTradeCells, SYNTHETIC_UNREAD } from "../fixtures/tradeSynthetic";
import {
  GROWTH_RULE,
  HISTORY_READ,
  HISTORY_READ_TEXT,
  lastNeverReread,
  annualOf,
  annualShares,
  axisYears,
  beforeStartText,
  buildLongRunPayload,
  cagr,
  cardShares,
  cardStartText,
  changeText,
  chartFlags,
  devicesView,
  firstYearOn,
  growthWhyText,
  longRunFirstYear,
  longRunView,
  notesOnAxis,
  oneDefinitionFrom,
  settledYearOf,
  destinationInfo,
  growthTable,
  largestByYear,
  lastFlipYear,
  ledeLines,
  smallBaseText,
  smallBaseYears,
  lineName,
  longRunEnd,
  longRunHeader,
  longRunLede,
  maskShareText,
  maskSplitText,
  mixEntriesLine,
  noteLands,
  notesFor,
  noteText,
  omissions,
  periodGrowth,
  periodSpans,
  shareMarks,
  sliceFrom,
  spanLabel,
  startAt,
  yearSpan,
  yearValue,
  ytdOf,
  type LongRunBasis,
  type LongRunNote,
} from "../tradeLongRun";
import { TRADE_NOTES, windowLetters } from "../tradeNotes";
import { recordsOf } from "../tradeRecords";
import { chartPoints } from "../tradeView";
import { addMonths, periodRange, periodYear, type Period } from "../tradePeriods";
import { REGIONS } from "../tradeRegions";
import { cycleWindow } from "../tradeCycle";
import type { TradeCell } from "../tradeTypes";

/**
 * The long run's transforms on hand-built monthly series whose every year is
 * known: World grows exactly 10% a year from $100mn a month in 2002, and each
 * bucket and destination is a fixed or linear share of it.
 */
const PERIODS = periodRange("2002-01", "2026-08");
const M = (y: number) => 100e6 * 1.1 ** (y - 2002);
const yr = (p: Period) => periodYear(p);

function series(f: (p: Period) => number | null, meta: Partial<CellSeries> = {}, periods = PERIODS): CellSeries {
  return { value: periods.map(f), kg: [], ...meta };
}

/** Destination shares of World: the United States rises a point a year, China falls one; they tie in 2012. */
const SHARE: Record<string, (y: number) => number> = {
  // Whole percents, so the 2012 tie is exact in floating point.
  US: (y) => (10 + (y - 2002)) / 100,
  CN: (y) => (30 - (y - 2002)) / 100,
  JP: () => 0.08,
  HK: () => 0.05,
  TW: () => 0.02,
  ASEAN: () => 0.05,
  EU27: () => 0.04,
  UK: () => 0.01,
  AU: () => 0.01,
  ME: () => 0.02,
  RUCA: () => 0.03,
  // A residual larger than any named destination: never "the largest".
  ROW: () => 0.29,
};

function basisAll(periods = PERIODS): LongRunBasis {
  const total = series((p) => M(yr(p)), { breaks: ["2002-01"] }, periods);
  const part = (share: number, meta: Partial<CellSeries> = {}) => series((p) => share * M(yr(p)), meta, periods);
  const destinations: LongRunBasis["destinations"] = {};
  for (const [k, f] of Object.entries(SHARE)) {
    destinations[k as keyof typeof destinations] = series((p) => (k === "JP" && p === "2016-03" ? null : f(yr(p)) * M(yr(p))), {}, periods);
  }
  return {
    key: "all",
    label: "All cosmetics",
    note: "",
    inferred: false,
    buckets: BASES.all.buckets.map((b) => ({ key: b.key, label: b.label, tooltip: b.tooltip })),
    world: {
      total,
      skincare: part(0.4),
      functional: part(0.2),
      makeup: part(0.15),
      sheet_masks: series((p) => (p < "2019-10" ? null : 0.05 * M(yr(p))), { undefinedBefore: "2019-10", breaks: ["2019-10"] }, periods),
      other: series((p) => (p < "2019-10" ? 0.25 : 0.2) * M(yr(p)), { breaks: ["2002-01", "2019-10"] }, periods),
    },
    destinations,
  };
}

const DESTS = destinationInfo();
const close = (a: number | null, b: number) => {
  expect(a).not.toBeNull();
  expect(Math.abs(a! - b)).toBeLessThan(1e-9);
};

describe("complete years only", () => {
  it("draws only calendar years wholly on the axis — no slot for the year in progress", () => {
    expect(axisYears(PERIODS)).toEqual(periodRange("2002-01", "2025-01").filter((p) => p.endsWith("-01")).map(yr));
    expect(axisYears(periodRange("2002-03", "2026-12"))[0]).toBe(2003);
    const t = basisAll().world.total!;
    const years = annualOf(t, PERIODS);
    expect(years).toHaveLength(24);
    expect(years.at(-1)!.year).toBe(2025);
    expect(yearValue(t, PERIODS, 2002).value).toBeCloseTo(12 * M(2002), 0);
    // A break AT January is the axis start, not a break inside the year.
    expect(yearValue(t, PERIODS, 2002).why).toBeNull();
  });

  it("omits Other cosmetics' 2019 — the definition changes inside it — and its YoY until the base year is on the settled line (2022), keeping 2018 and 2020", () => {
    const o = basisAll().world.other!;
    expect(yearValue(o, PERIODS, 2019)).toEqual({ year: 2019, value: null, why: "break", at: "2019-10" });
    expect(yearValue(o, PERIODS, 2018).value).not.toBeNull();
    expect(yearValue(o, PERIODS, 2020).value).not.toBeNull();
    const yoy = (y: number) => compare(o, PERIODS, PERIODS.indexOf(`${y}-12`), 12, 12);
    expect(yoy(2019).broken).toBe(true);
    expect(yoy(2020).broken).toBe(true);
    // 2021 on 2020 and 2022 on 2021: both years on the new line, but exporters were still moving to it (the growth table's "settling").
    expect(yoy(2021).broken).toBe(true);
    expect(yoy(2022).broken).toBe(true);
    expect(yoy(2023).broken).toBe(false);
    expect(yoy(2023).pct).toBeCloseTo(0.1, 12);
  });

  it("starts Sheet masks in 2020, its first complete year", () => {
    const s = basisAll().world.sheet_masks!;
    expect(yearSpan(s, PERIODS)).toEqual({ first: 2020, last: 2025 });
    expect(yearValue(s, PERIODS, 2019).why).toBe("undefined");
  });

  it("marks a year with a member unread as not drawn, and says why", () => {
    const jp = basisAll().destinations.JP!;
    expect(yearValue(jp, PERIODS, 2016)).toEqual({ year: 2016, value: null, why: "not_banked" });
    const unread: CellSeries = { ...jp, missing: { [PERIODS.indexOf("2016-03")]: [0, 1] } };
    expect(yearValue(unread, PERIODS, 2016).why).toBe("unread");
  });
});

describe("year to date", () => {
  it("compares the months published with the same months a year earlier, never the full prior year", () => {
    const y = ytdOf(basisAll().world.total!, PERIODS)!;
    expect(y).toMatchObject({ year: 2026, months: 8, label: "Jan–Aug 2026", shift: null });
    expect(y.value).toBeCloseTo(8 * M(2026), 0);
    expect(y.prior).toBeCloseTo(8 * M(2025), 0);
    expect(y.pct).toBeCloseTo(0.1, 12);
  });

  it("carries the calendar-shift marker when the window holds one month of a festival's pair", () => {
    const periods = periodRange("2002-01", "2026-09");
    const y = ytdOf(basisAll(periods).world.total!, periods)!;
    expect(y.label).toBe("Jan–Sep 2026");
    expect(y.shift?.festival).toBe("Chuseok");
  });

  it("has none when the axis ends in December — the year is complete", () => {
    const periods = periodRange("2002-01", "2025-12");
    expect(ytdOf(basisAll(periods).world.total!, periods)).toBeNull();
  });
});

describe("growth by five-year period", () => {
  it("anchors every five years from the first complete year, the last period running to the latest", () => {
    expect(periodSpans(2002, 2025)).toEqual([[2002, 2007], [2007, 2012], [2012, 2017], [2017, 2022], [2022, 2025]]);
    expect(periodSpans(2002, 2027)).toEqual([[2002, 2007], [2007, 2012], [2012, 2017], [2017, 2022], [2022, 2027]]);
    expect(periodSpans(2002, 2002)).toEqual([]);
    expect(periodSpans(2002, 2004)).toEqual([[2002, 2004]]);
    expect(periodSpans(2002, 2025).map(spanLabel)).toEqual(["2002–07", "07–12", "12–17", "17–22", "22–25"]);
  });

  it("is (end / start)^(1/years) − 1 — a three-year last period included", () => {
    expect(cagr(100, 161.051, 5)).toBeCloseTo(0.1, 12);
    expect(cagr(100, 133.1, 3)).toBeCloseTo(0.1, 12);
    const t = basisAll().world.total!;
    expect(periodGrowth(t, PERIODS, 2002, 2007).pct).toBeCloseTo(0.1, 12);
    expect(periodGrowth(t, PERIODS, 2022, 2025).pct).toBeCloseTo(0.1, 12);
  });

  it("leaves a cell empty on a break between the endpoints, a missing endpoint, or a small base", () => {
    const b = basisAll();
    expect(periodGrowth(b.world.other!, PERIODS, 2017, 2022)).toMatchObject({ pct: null, why: "break", at: "2019-10" });
    expect(periodGrowth(b.world.other!, PERIODS, 2012, 2017)).toMatchObject({ pct: null, why: "before", at: "2019-10" });
    // A start year before the line existed says so.
    expect(periodGrowth(b.world.sheet_masks!, PERIODS, 2017, 2022)).toMatchObject({ pct: null, why: "undefined", at: "2019-10" });
    expect(growthWhyText({ why: "undefined", at: "2019-10" })).toBe("the line starts in Oct 2019");
    expect(periodGrowth(b.world.sheet_masks!, PERIODS, 2022, 2025).pct).toBeCloseTo(0.1, 12);
    expect(periodGrowth(b.destinations.JP!, PERIODS, 2012, 2017).pct).toBeCloseTo(0.1, 12);
    expect(periodGrowth(b.destinations.JP!, PERIODS, 2016, 2021).why).toBe("incomplete");
    // $0.9mn a month in the start year: under $12mn a year.
    const small = series((p) => 0.9e6 * 1.1 ** (yr(p) - 2002));
    expect(periodGrowth(small, PERIODS, 2002, 2007)).toMatchObject({ pct: null, why: "small_base" });
    expect(periodGrowth(small, PERIODS, 2022, 2025).pct).toBeCloseTo(0.1, 12);
  });

  it("starts a rate on the settled definition: never from 2020 or 2021 for a series holding one side of the sheet-mask split", () => {
    const b = basisAll();
    expect(settledYearOf("2019-10")).toBe(2022);
    expect(settledYearOf("2002-01")).toBe(2002);
    expect(settledYearOf("2020-02")).toBe(2021);
    // Both years complete and no change between them — but exporters were still moving.
    expect(periodGrowth(b.world.other!, PERIODS, 2021, 2025)).toMatchObject({ pct: null, why: "settling", at: "2019-10" });
    expect(periodGrowth(b.world.other!, PERIODS, 2020, 2025)).toMatchObject({ pct: null, why: "settling", at: "2019-10" });
    expect(periodGrowth(b.world.sheet_masks!, PERIODS, 2020, 2025)).toMatchObject({ pct: null, why: "settling", at: "2019-10" });
    expect(periodGrowth(b.world.sheet_masks!, PERIODS, 2021, 2024).why).toBe("settling");
    expect(periodGrowth(b.world.other!, PERIODS, 2022, 2025).pct).toBeCloseTo(0.1, 12);
    expect(periodGrowth(b.world.sheet_masks!, PERIODS, 2022, 2025).pct).toBeCloseTo(0.1, 12);
    // Old definition on both ends: no rate either — the row's rates start where its card does.
    expect(periodGrowth(b.world.other!, PERIODS, 2012, 2018)).toMatchObject({ pct: null, why: "before", at: "2019-10" });
    expect(growthWhyText({ why: "before", at: "2019-10" })).toBe("until Oct 2019 the series also held fabric sheet masks");
    // A change after the axis' last month is not inside it.
    expect(periodGrowth(b.world.other!, periodRange("2002-01", "2019-09"), 2012, 2017).pct).toBeCloseTo(0.1, 12);
    // A series holding both sides, or neither, is untouched.
    expect(periodGrowth(b.world.total!, PERIODS, 2020, 2025).pct).toBeCloseTo(0.1, 12);
    expect(periodGrowth(b.world.skincare!, PERIODS, 2021, 2025).pct).toBeCloseTo(0.1, 12);
    expect(growthWhyText({ why: "settling", at: "2019-10" })).toBe("the start year is before 2022, while exporters were still moving to the line created in Oct 2019");
    expect(growthWhyText({ why: "break", at: "2019-10" })).toBe("the series' definition changes between the two years (Oct 2019)");
    // The rule printed under the table covers the "before" cells too: a period wholly on the old definition is not on the current one.
    expect(GROWTH_RULE).toBe("A rate is shown where both years are complete, both on the series' current definition after it settled, and the start year is $12mn or more.");
  });

  it("leaves All cosmetics' Other cosmetics empty before 2022 — 2002–07, 07–12 and 12–17 too — and changes no rate on HS 3304, MFDS or any destination", () => {
    const t = growthTable(basisAll(), PERIODS, DESTS)!;
    const other = t.rows.find((r) => r.bucket === "other")!;
    expect(other.cells.map((c) => [c.why, c.pct == null])).toEqual([["before", true], ["before", true], ["before", true], ["break", true], [null, false]]);
    // The rule before this change: a change counted only when it fell inside or before the period.
    const before = (s: CellSeries, periods: Period[], from: number, to: number) => {
      const a = yearValue(s, periods, from).value;
      const z = yearValue(s, periods, to).value;
      if (a == null || z == null) return null;
      if (s.breaks?.some((x) => from < settledYearOf(x) && x <= `${to}-12`)) return null;
      return a < 12 * SMALL_BASE_USD ? null : cagr(a, z, to - from);
    };
    const p = buildLongRunPayload({ cells: syntheticTradeCells({ through: "2026-08", months: 296 }), runs: [], now: new Date("2026-10-05T03:00:00Z"), keyConfigured: true, source: "fixture" });
    let compared = 0;
    for (const key of BASIS_KEYS) {
      const g = growthTable(p.bases[key], p.periods, p.destinations)!;
      for (const r of g.rows) {
        if (key === "all" && r.group === "world" && r.bucket !== "total") continue;
        const s = r.dest === "WORLD" ? p.bases[key].world[r.bucket]! : p.bases[key].destinations[r.dest as Exclude<typeof r.dest, "WORLD">]!;
        r.cells.forEach((c, i) => {
          expect(c.why, `${key} ${r.label} ${spanLabel(g.spans[i], i)}`).not.toBe("before");
          expect(c.pct, `${key} ${r.label} ${spanLabel(g.spans[i], i)}`).toBe(before(s, p.periods, c.from, c.to));
          compared += 1;
        });
      }
    }
    // HS 3304 (World and 3 buckets), MFDS (World and 3) and every basis' 12 destinations, five periods each.
    expect(compared).toBe(5 * (4 + 4 + 1 + 3 * 12));
  });

  it("lists rows in declared order — World, its buckets, the eleven destinations, Rest of world — with the latest year's value and share", () => {
    const t = growthTable(basisAll(), PERIODS, DESTS)!;
    expect(t.first).toBe(2002);
    expect(t.latest).toBe(2025);
    expect(t.rows.map((r) => r.label)).toEqual([
      "World", "Skincare", "Functional & sun care", "Makeup", "Sheet masks", "Other cosmetics",
      ...REGIONS.map((r) => r.label), "Rest of world",
    ]);
    const us = t.rows.find((r) => r.dest === "US")!;
    expect(us.share).toBeCloseTo(0.33, 12);
    expect(t.rows[0].share).toBe(1);
    expect(t.rows.find((r) => r.bucket === "sheet_masks")!.cells.map((c) => c.why)).toEqual(["undefined", "undefined", "undefined", "undefined", null]);
  });
});

describe("shares", () => {
  it("named destinations plus Rest of world make World for a complete year", () => {
    const b = basisAll();
    for (const year of [2005, 2019]) {
      const sum = DESTS.filter((d) => d.key !== "WORLD").reduce((a, d) => a + annualShares(b.destinations[d.key as "US"]!, b.world.total!, PERIODS).find((x) => x.year === year)!.share!, 0);
      expect(sum).toBeCloseTo(1, 12);
    }
  });

  it("marks the first, the highest and the latest share", () => {
    const b = basisAll();
    const cn = annualShares(b.destinations.CN!, b.world.total!, PERIODS);
    const m = shareMarks(cn)!;
    expect(m.first.year).toBe(2002);
    expect(m.high.year).toBe(2002);
    expect(m.latest.year).toBe(2025);
    close(m.latest.share, 0.07);
  });

  it("starts the Sheet masks and Other cosmetics cards in 2022, once the sheet-mask move had settled — no reclassification drawn as market change", () => {
    const b = basisAll();
    const other = cardShares(b.world.other!, b.world.total!, PERIODS);
    expect(other.from).toEqual({ year: 2022, at: "2019-10", text: "sheet masks have had their own line since Oct 2019" });
    expect(cardStartText(other.from!)).toBe("the card starts in 2022, once exporters had moved to the line created in Oct 2019");
    // 2020-21 are complete years on the new line — drawn by yearValue — but exporters were still moving to it.
    expect(annualShares(b.world.other!, b.world.total!, PERIODS).find((x) => x.year === 2021)!.share).not.toBeNull();
    expect(other.shares.filter((x) => x.year < 2022).every((x) => x.share == null)).toBe(true);
    expect(other.shares).toHaveLength(axisYears(PERIODS).length);
    const m = shareMarks(other.shares)!;
    expect(m.first.year).toBe(2022);
    close(m.first.share, 0.2);
    close(m.high.share, 0.2);
    const masks = cardShares(b.world.sheet_masks!, b.world.total!, PERIODS);
    expect(masks.from?.year).toBe(2022);
    expect(shareMarks(masks.shares)!.first.year).toBe(2022);
    // The view on today's bank, from 2017, and on a bank whose axis starts inside the move: the same first year.
    for (const from of ["2017-01", "2020-01", "2021-01"] as Period[]) {
      const v = startAt(b, PERIODS, from);
      for (const k of ["other", "sheet_masks"] as const) {
        const card = cardShares(v.basis.world[k]!, v.basis.world.total!, v.periods);
        expect(card.from?.year, `${k} from ${from}`).toBe(2022);
        expect(shareMarks(card.shares)!.first.year, `${k} from ${from}`).toBe(2022);
      }
    }
    // An axis that starts on the settled definition has nothing to cut.
    const settled = startAt(b, PERIODS, "2022-01");
    expect(cardShares(settled.basis.world.other!, settled.basis.world.total!, settled.periods).from).toBeNull();
    // A bucket with no change has no cut; a change AT the axis start is where the axis starts.
    expect(cardShares(b.world.skincare!, b.world.total!, PERIODS).from).toBeNull();
    expect(oneDefinitionFrom(PERIODS, b.world.total!)).toBeNull();
    expect(oneDefinitionFrom(periodRange("2022-01", "2026-08"), b.world.other!)).toBeNull();
    expect(oneDefinitionFrom(periodRange("2019-10", "2026-08"), b.world.other!)).toEqual({ at: "2019-10", year: 2022 });
    // A change with no declared settling (a destination's membership) starts the card the year after.
    const moved = series((p) => 0.1 * M(yr(p)), { breaks: ["2020-02"] });
    const card = cardShares(moved, b.world.total!, PERIODS);
    expect(card.from).toEqual({ year: 2021, at: "2020-02", text: "the destination's membership changes in Feb 2020" });
    expect(cardStartText(card.from!)).toBe("the card starts in 2021, on one definition (the destination's membership changes in Feb 2020)");
    expect(firstYearOn("2019-10")).toBe(2020);
    expect(firstYearOn("2020-01")).toBe(2020);
  });

  it("never starts a card before its series' changes have settled — every basis, bucket and destination, on the full axis and from 2017", () => {
    const p = buildLongRunPayload({ cells: syntheticTradeCells({ through: "2026-08", months: 296 }), runs: [], now: new Date("2026-10-05T03:00:00Z"), keyConfigured: true, source: "fixture" });
    let checked = 0;
    for (const key of BASIS_KEYS) {
      for (const view of [{ basis: p.bases[key], periods: p.periods }, startAt(p.bases[key], p.periods, "2017-01")]) {
        const total = view.basis.world.total!;
        const all = [...view.basis.buckets.map((b) => view.basis.world[b.key]!), ...Object.values(view.basis.destinations)];
        for (const s of all) {
          const m = shareMarks(cardShares(s, total, view.periods).shares);
          if (!m) continue;
          const settled = Math.max(0, ...[...(s.breaks ?? []), ...(total.breaks ?? [])].filter((x) => x <= view.periods.at(-1)!).map(settledYearOf));
          if (settled > axisYears(view.periods)[0]) {
            checked += 1;
            for (const x of [m.first, m.high, m.latest]) expect(x.year).toBeGreaterThanOrEqual(settled);
          }
        }
      }
    }
    // All cosmetics' Sheet masks and Other cosmetics, on both axes.
    expect(checked).toBe(4);
  });

  it("names the largest destination by year as runs: Rest of world never, ties to the one declared first, a year with one unread left out", () => {
    const runs = largestByYear(basisAll(), PERIODS, DESTS);
    expect(runs.map((r) => [r.key, r.from, r.to])).toEqual([
      ["CN", 2002, 2011],
      ["US", 2012, 2015],
      ["US", 2017, 2025],
    ]);
  });

  it("dates the last flip of two annual shares to the first year the new order was seen", () => {
    const b = basisAll();
    const us = annualShares(b.destinations.US!, b.world.total!, PERIODS);
    const cn = annualShares(b.destinations.CN!, b.world.total!, PERIODS);
    expect(lastFlipYear(us, cn)).toEqual({ year: 2013, aAhead: true });
  });
});

describe("the lede and the header", () => {
  it("pins both sentences", () => {
    const l = longRunLede(basisAll(), PERIODS, DESTS)!;
    expect(ledeLines(l)).toEqual([
      "All cosmetics: $1.20bn in 2002 and $10.75bn in 2025, +10.0% a year on average. Jan–Aug 2026: $7.88bn, +10.0% on the same months of 2025.",
      "Largest destination: China 2002–2011; United States 2012–2015; United States 2017–2025.",
    ]);
  });

  it("letters the year in progress after its value and after its change, each by what its windows hold — the numbers as without", () => {
    const l = longRunLede(basisAll(), PERIODS, DESTS)!;
    const [one] = ledeLines(l, { value: ["c"], change: ["c"] });
    expect(one).toBe("All cosmetics: $1.20bn in 2002 and $10.75bn in 2025, +10.0% a year on average. Jan–Aug 2026: $7.88bn[c], +10.0%[c] on the same months of 2025.");
    // A year on, only the change's earlier window holds it.
    expect(ledeLines(l, { value: [], change: ["c"] })[0]).toMatch(/Jan–Aug 2026: \$7\.88bn, \+10\.0%\[c\] on the same months/);
    expect(one.replace(/\[c\]/g, "")).toBe(ledeLines(l)[0]);
  });

  it("prints the span the data holds, never the declared start", () => {
    expect(longRunHeader(basisAll(), PERIODS)).toBe("Korea Customs · FOB USD · complete years 2002–2025 · Jan–Aug 2026");
    const late = basisAll();
    late.world.total = series((p) => (p < "2003-04" ? null : M(yr(p))));
    expect(longRunHeader(late, PERIODS)).toBe("Korea Customs · FOB USD · complete years 2004–2025 · Jan–Aug 2026");
    expect(ledeLines(longRunLede(late, PERIODS, DESTS)!)[0]).toMatch(/^All cosmetics: \$1\.45bn in 2004 and/);
  });
});

describe("single-month entries", () => {
  const [shampoo, functional] = TRADE_NOTES;

  it("are declared without a single number, lettered in date order", () => {
    expect(TRADE_NOTES.map((n) => [n.letter, n.period, n.partner, n.hs10])).toEqual([
      ["a", "2004-12", "CN", "3305100000"],
      ["b", "2010-12", "CN", "3304999000"],
    ]);
    for (const n of TRADE_NOTES) expect(Object.keys(n).sort()).toEqual(["hs10", "id", "letter", "partner", "period", "source"]);
  });

  it("date where they were found, not when the printed figures were read — the Revisions sentence dates those", () => {
    for (const n of TRADE_NOTES) {
      expect(n.source).toMatch(/; found in a research read of 5 Oct 2026, figures as the board stores them$/);
      expect(n.source).not.toMatch(/\), read 2026/);
      // In the Method's own day-month-year form, never ISO beside "6–9 Oct 2026".
      expect(n.source).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    }
  });

  it("land only on series holding that partner and line", () => {
    expect(noteLands(shampoo, "all", "total", "WORLD")).toBe(true);
    expect(noteLands(shampoo, "all", "other", "WORLD")).toBe(true);
    expect(noteLands(shampoo, "all", "skincare", "WORLD")).toBe(false);
    expect(noteLands(shampoo, "all", "total", "CN")).toBe(true);
    expect(noteLands(shampoo, "all", "total", "US")).toBe(false);
    expect(noteLands(shampoo, "all", "total", "ROW")).toBe(false);
    expect(noteLands(shampoo, "hs3304", "total", "WORLD")).toBe(false);
    expect(noteLands(shampoo, "mfds", "other", "WORLD")).toBe(true);
    expect(noteLands(functional, "all", "functional", "WORLD")).toBe(true);
    expect(noteLands(functional, "hs3304", "functional", "WORLD")).toBe(true);
    expect(noteLands(functional, "mfds", "skincare", "WORLD")).toBe(true);
    expect(noteLands(functional, "all", "other", "WORLD")).toBe(false);
    const notes: LongRunNote[] = TRADE_NOTES.map((n) => ({ ...n, text: "x" }));
    expect(notesFor(notes, "hs3304", "total", "WORLD").map((n) => n.letter)).toEqual(["b"]);
    // The chart letters each over the year holding it, and on the next year's YoY (tradeView.pointMarks).
    const cn = notesFor(notes, "all", "total", "CN");
    expect(windowLetters(cn, "2004-12", 12)).toEqual(["a"]);
    expect(windowLetters(cn, "2005-12", 12)).toEqual([]);
    expect(windowLetters(cn, "2005-12", 12, 12)).toEqual(["a"]);
    expect(windowLetters(cn, "2010-12", 12)).toEqual(["b"]);
    expect(windowLetters(cn, "2011-12", 12, 12)).toEqual(["b"]);
  });

  it("are said once under each mix header: every card is a share of a World total that holds them", () => {
    const notes: LongRunNote[] = TRADE_NOTES.map((n) => ({ ...n, text: "x" }));
    expect(mixEntriesLine(notesFor(notes, "all", "total", "WORLD"))).toBe(
      "Shares in 2004 (a) and 2010 (b) are of a World total that holds a single-month entry, listed under World exports by year.",
    );
    // HS 3304 holds the functional line only.
    expect(mixEntriesLine(notesFor(notes, "hs3304", "total", "WORLD"))).toBe("Shares in 2010 (b) are of a World total that holds a single-month entry, listed under World exports by year.");
    expect(mixEntriesLine([])).toBeNull();
  });

  it("are worded from the cells: the month, its dollars per kilogram, and the rest of the year's range", () => {
    expect(lineName("3305100000")).toBe("Shampoo");
    expect(lineName("3304999000")).toBe("Functional & sun care");
    const cells: TradeCell[] = periodRange("2004-01", "2004-12").map((period) => {
      const value = period === "2004-12" ? 30_000_000 : period === "2004-03" ? 1_000_000 : 500_000;
      return { partner: "CN", hs10: "3305100000", period, value, qty: period === "2004-12" ? 10_000 : 1_000, first: value, vintages: 1 };
    });
    expect(noteText(indexCells(cells), shampoo)).toBe("Dec 2004: Shampoo (3305100000) to China $30.0mn at $3000.0/kg; the rest of 2004 to China under that line: $0.50mn–$1.0mn a month.");
    // A month of the year not banked: the range is left out, not guessed.
    expect(noteText(indexCells(cells.filter((c) => c.period !== "2004-05")), shampoo)).toBe("Dec 2004: Shampoo (3305100000) to China $30.0mn at $3000.0/kg.");
    expect(noteText(indexCells([]), shampoo)).toBeNull();
  });
});

describe("the method's list of gaps", () => {
  it("names each gap the view draws and each growth cell left empty, once, with the reason", () => {
    const o = omissions(basisAll(), PERIODS, DESTS);
    // A card leaves out every year before its settled start, whatever else also keeps them out: one line.
    expect(o).toContain("Other cosmetics, share of World: 2002–2021 not drawn — the card starts in 2022, once exporters had moved to the line created in Oct 2019.");
    expect(o).toContain("Sheet masks, share of World: 2002–2021 not drawn — the card starts in 2022, once exporters had moved to the line created in Oct 2019.");
    // A destination drawn only as a share: its gap is the card's.
    expect(o).toContain("Japan, share of World: 2016 not drawn — not stored.");
    expect(o).toContain("Growth 17–22, Other cosmetics: left empty — the series' definition changes between the two years (Oct 2019).");
    // The periods before the split: one line, its own reason.
    expect(o).toContain("Growth 2002–07, 07–12, 12–17, Other cosmetics: left empty — until Oct 2019 the series also held fabric sheet masks.");
    expect(o).toContain("Growth 2002–07, 07–12, 12–17, 17–22, Sheet masks: left empty — the line starts in Oct 2019.");
    expect(o.filter((x) => x.startsWith("World"))).toEqual([]);
    // No line about a yearly value no chart draws.
    expect(o.filter((x) => !x.startsWith("Growth") && !x.includes(", share of World: "))).toEqual([]);
    expect(o.join("\n")).not.toMatch(/inside the year|not a complete year at one end/);
    expect(o).toHaveLength(6);
  });


  it("words the sheet-mask migration from computed shares", () => {
    expect(
      maskShareText([
        { period: "2019-10", share: 0.214 },
        { period: "2019-12", share: 0.5 },
        { period: "2021-10", share: 0.82 },
        { period: "2021-11", share: 0.8 },
        { period: "2021-12", share: 0.7 },
      ]),
    ).toBe("21% in Oct 2019, 50% in Dec 2019, 70–82% in Oct–Dec 2021");
    expect(maskShareText([])).toBeNull();
  });

  it("tells the sheet-mask split on each basis naming only the buckets that basis draws", () => {
    const labels = [...new Set(BASIS_KEYS.flatMap((k) => BASES[k].buckets.map((b) => b.label)))].sort((a, b) => b.length - a.length);
    // Longest first, so "Other cosmetics (MFDS)" is never also read as "Other cosmetics".
    const named = (t: string) => {
      const out: string[] = [];
      for (const l of labels) {
        if (!t.includes(l)) continue;
        out.push(l);
        t = t.split(l).join("·");
      }
      return out.sort();
    };
    const masks = "21% in Oct 2019, 50% in Dec 2019, 70–82% in Oct–Dec 2021";
    for (const k of BASIS_KEYS) {
      const t = maskSplitText(k, masks);
      expect(t).toMatch(/^Oct 2019: fabric sheet masks got their own line, 3307904000, carved out of 3307909000 \(Ministry of Economy and Finance notice 2019-17, in force 1 Oct 2019\)\. /);
      for (const l of named(t)) expect(BASES[k].buckets.map((b) => b.label), `${k}: ${l}`).toContain(l);
    }
    expect(named(maskSplitText("all", masks))).toEqual(["Other cosmetics", "Sheet masks"]);
    expect(maskSplitText("all", masks)).toContain(`Exporters moved to it gradually, not on the day: the new line's share of the two lines (World) was ${masks}. `);
    expect(maskSplitText("all", null)).toContain("Exporters moved to it gradually, not on the day. So Sheet masks and Other cosmetics");
    expect(maskSplitText("all", masks)).toContain("their shares of World and their growth rates start in 2022, the first complete year after the move");
    expect(maskSplitText("mfds", masks)).toMatch(/ Skincare \(MFDS\) holds both lines and Other cosmetics \(MFDS\) neither, so both are unaffected\.$/);
    expect(maskSplitText("hs3304", masks)).toMatch(/ HS 3304 holds neither line, so nothing on this basis is affected\.$/);
    expect(named(maskSplitText("hs3304", masks))).toEqual([]);
  });
});

describe("slicing a series from a month", () => {
  it("re-indexes every sparse map", () => {
    const s: CellSeries = { value: [1, 2, 3, 4], kg: [], first: { 1: 9, 3: 8 }, missing: { 0: [0, 1] } };
    const out = sliceFrom(s, ["2006-11", "2006-12", "2007-01", "2007-02"], "2007-01");
    expect(out.periods).toEqual(["2007-01", "2007-02"]);
    expect(out.series.value).toEqual([3, 4]);
    expect(out.series.first).toEqual({ 1: 8 });
    expect(out.series.missing).toBeUndefined();
  });
});

describe("starting the view at the first complete year", () => {
  it("slices every series and the axis together, so a bank from Sep 2016 draws from 2017 and computes the same years", () => {
    const b = basisAll();
    b.world.total = series((p) => (p < "2016-09" ? null : M(yr(p))), { breaks: ["2002-01"] });
    const span = yearSpan(b.world.total, PERIODS)!;
    expect(span.first).toBe(2017);
    const v = startAt(b, PERIODS, "2017-01");
    expect(v.periods[0]).toBe("2017-01");
    expect(v.basis.world.total!.value).toHaveLength(v.periods.length);
    expect(v.basis.destinations.US!.value).toHaveLength(v.periods.length);
    expect(yearValue(v.basis.world.total!, v.periods, 2020).value).toBe(yearValue(b.world.total, PERIODS, 2020).value);
    expect(growthTable(v.basis, v.periods, DESTS)!.spans).toEqual([[2017, 2022], [2022, 2025]]);
    expect(longRunHeader(v.basis, v.periods)).toBe("Korea Customs · FOB USD · complete years 2017–2025 · Jan–Aug 2026");
  });
});

describe("the payload", () => {
  const through = "2026-08";
  // Malaysia unread in the newest month as well as the fixture's own older hole
  // (SYNTHETIC_UNREAD, three months back): the newest month is not on the axis,
  // the older hole does not stop it.
  const cells = syntheticTradeCells({ through, months: 296 }).filter((c) => !(c.partner === SYNTHETIC_UNREAD.partner && c.period === through));
  const p = buildLongRunPayload({ cells, runs: [], now: new Date("2026-10-05T03:00:00Z"), keyConfigured: true, source: "fixture" });

  it("runs from LONG_RUN_FROM to the newest month every partner is read in", () => {
    expect(SYNTHETIC_UNREAD.partner).toBe("MY");
    expect(syntheticTradeCells({ through, months: 296 }).some((c) => c.partner === "MY" && c.period === addMonths(through, -SYNTHETIC_UNREAD.monthsBack))).toBe(false);
    expect(longRunEnd(indexCells(cells))).toBe(addMonths(through, -1));
    expect(p.periods[0]).toBe(LONG_RUN_FROM);
    expect(p.periods.at(-1)).toBe("2026-07");
    expect(p.status.latestBanked).toBe("2026-07");
  });

  it("is lean: dollars only, World by bucket, each destination's total, the World device line from 2007", () => {
    expect(p.bases.all.world.total!.kg).toEqual([]);
    expect(p.bases.all.world.total!.unweighed).toBeUndefined();
    expect(Object.keys(p.bases.hs3304.world)).toEqual(["skincare", "functional", "makeup", "total"]);
    expect(Object.keys(p.bases.mfds.destinations)).toHaveLength(12);
    expect(p.devices.hs10).toBe(DEVICE_LINE.hs10);
    expect(p.devices.world.undefinedBefore).toBe("2007-01");
    expect(p.devices.world.value[p.periods.indexOf("2006-12")]).toBeNull();
    expect(p.devices.world.value[p.periods.indexOf("2007-01")]).toBeGreaterThan(0);
    // The basis totals that hold the 2002 skin-wash line break at the axis start, and nowhere after it.
    expect(p.bases.all.world.total!.breaks).toEqual(["2002-01"]);
    expect(p.bases.hs3304.world.total!.breaks).toBeUndefined();
    expect(JSON.stringify(p).length).toBeLessThan(600_000);
  });

  it("words the declared entries from the cells and computes the method's facts", () => {
    expect(p.notes.map((n) => n.letter)).toEqual(["a", "b"]);
    expect(p.notes[0].text).toMatch(/^Dec 2004: Shampoo \(3305100000\) to China \$[\d.]+mn at \$[\d.]+\/kg; the rest of 2004 to China under that line: \$[\d.]+mn–\$[\d.]+mn a month\.$/);
    expect(p.facts.skinWashFirst).toBe("2002-01");
    // A bank that starts later says nothing about the line's first record.
    const late = buildLongRunPayload({ cells: syntheticTradeCells({ through, months: 60 }), runs: [], now: new Date("2026-10-05T03:00:00Z"), keyConfigured: true, source: "fixture" });
    expect(late.facts.skinWashFirst).toBeNull();
    expect(p.facts.maskShare.map((x) => x.period)).toEqual(["2019-10", "2019-12", "2021-10", "2021-11", "2021-12"]);
  });

  it("draws every complete year of the World total from 2002", () => {
    const t = p.bases.all.world.total!;
    expect(yearSpan(t, p.periods)).toEqual({ first: 2002, last: 2025 });
    expect(longRunHeader(p.bases.all, p.periods)).toBe("Korea Customs · FOB USD · complete years 2002–2025 · Jan–Jul 2026");
  });
});

describe("the span the switch and the header claim — from the payload, never the declared start", () => {
  const now = new Date("2026-10-05T03:00:00Z");
  const through = "2026-08";
  const all = syntheticTradeCells({ through, months: 296 });
  const build = (cells: TradeCell[]) => buildLongRunPayload({ cells, runs: [], now, keyConfigured: true, source: "fixture" });
  // Today's bank: the history fill has banked 2002–2012, the monthly bank runs from Sep 2016, and 2013–2016 are still to come.
  const today = build(all.filter((c) => c.period <= "2012-12" || c.period >= "2016-09"));
  const loaded = build(all);
  const label = (y: number | null) => exportsViews(y).find((v) => v.id === "history")!;

  it("reads 'Since 2017' on today's bank, whose complete years from 2002 stop at a gap", () => {
    expect(yearValue(today.bases.all.world.total!, today.periods, 2005).value).not.toBeNull();
    expect(longRunFirstYear(today)).toBe(2017);
    expect(label(longRunFirstYear(today))).toEqual({
      id: "history",
      label: "Since 2017",
      title: "Complete calendar years from 2017: World, the categories and the destinations, growth by five-year period, and home beauty devices",
    });
    for (const key of BASIS_KEYS) {
      const v = longRunView(today, key)!;
      expect(v.from).toBe(2017);
      expect(v.periods[0]).toBe("2017-01");
      expect(longRunHeader(v.basis, v.periods)).toBe("Korea Customs · FOB USD · complete years 2017–2025 · Jan–Aug 2026");
    }
    // The header holds the run even when handed the whole axis.
    expect(longRunHeader(today.bases.all, today.periods)).toBe("Korea Customs · FOB USD · complete years 2017–2025 · Jan–Aug 2026");
    expect(beforeStartText(today.bases.all.world.total!, today.periods, 2017)).toBe(
      "2002–2016 not drawn — the view draws one unbroken run of complete years, from 2017, and 2013–2016 are not complete among the months the board stores.",
    );
  });

  it("reads 'Since 2002' once the history is loaded", () => {
    expect(longRunFirstYear(loaded)).toBe(2002);
    expect(label(longRunFirstYear(loaded)).label).toBe("Since 2002");
    // The record line's small read carries the same year, so the switch names it before the long run is opened.
    expect(recordsOf(loaded)!.firstYear).toBe(2002);
    expect(label(longRunFirstYear(loaded)).title).toMatch(/^Complete calendar years from 2002: /);
    const v = longRunView(loaded, "all")!;
    expect(v.from).toBe(2002);
    expect(longRunHeader(v.basis, v.periods)).toBe("Korea Customs · FOB USD · complete years 2002–2025 · Jan–Aug 2026");
    expect(beforeStartText(loaded.bases.all.world.total!, loaded.periods, 2002)).toBeNull();
  });

  it("claims no year before the payload is read, and none on a bank with no complete year", () => {
    expect(label(null).label).toBe("Long run");
    expect(label(null).title).not.toMatch(/\b(19|20)\d\d\b(?! at the earliest)/);
    const thin = build(all.filter((c) => c.period >= "2026-01"));
    expect(longRunFirstYear(thin)).toBeNull();
    expect(longRunView(thin, "all")).toBeNull();
    // A bank from Sep 2016: nothing before it at all.
    const recent = build(all.filter((c) => c.period >= "2016-09"));
    expect(longRunFirstYear(recent)).toBe(2017);
    expect(recordsOf(recent)!.firstYear).toBe(2017);
    expect(beforeStartText(recent.bases.all.world.total!, recent.periods, 2017)).toBe("2002–2016 not drawn — not complete among the months the board stores.");
  });

  it("starts every basis at the latest of their runs, so no basis opens on a year it does not hold", () => {
    // HS 3304 alone holds 2016: its lines are banked for the whole year, the other lines from Sep.
    const hs = new Set(BASES.hs3304.buckets.flatMap((b) => b.codes));
    const p = build(all.filter((c) => c.period >= "2016-09" || (c.period >= "2016-01" && hs.has(c.hs10))));
    expect(yearSpan(p.bases.hs3304.world.total!, p.periods)!.first).toBe(2016);
    expect(longRunFirstYear(p)).toBe(2017);
    expect(longRunView(p, "hs3304")!.periods[0]).toBe("2017-01");
  });

  it("lists the lettered entries and the device line only where the view reaches", () => {
    expect(today.notes.every((n) => n.text != null)).toBe(true);
    expect(notesOnAxis(today.notes, longRunView(today, "all")!.periods)).toEqual([]);
    expect(notesOnAxis(loaded.notes, longRunView(loaded, "all")!.periods).map((n) => n.letter)).toEqual(["a", "b"]);
    expect(devicesView(today, 2017)!.first).toBe(2017);
    expect(devicesView(today, 2017)!.periods[0]).toBe("2017-01");
    expect(devicesView(loaded, 2002)!.first).toBe(2007);
    expect(devicesView(loaded, 2002)!.series.value).toHaveLength(devicesView(loaded, 2002)!.periods.length);
  });

  it("lists a YoY left empty for a small base once, in the Method's words — the device line's 2008 and 2009", () => {
    // $0.8mn a month in 2007 and 2008, $1.2mn from 2009: the 2008 and 2009 YoYs stand on a base under $12mn a year.
    const P = periodRange("2007-01", "2025-12");
    const dev = series((p) => (yr(p) <= 2008 ? 0.8e6 : 1.2e6), { undefinedBefore: "2007-01" }, P);
    expect(smallBaseYears(dev, P)).toEqual([2008, 2009]);
    expect(smallBaseText("Home beauty devices", dev, P)).toBe("YoY 2008–2009, Home beauty devices: left empty — the year before is under $12mn, too small a base for a rate.");
    expect(smallBaseText("World", series((p) => M(yr(p)), {}, P), P)).toBeNull();
  });
});

describe("the R flag on the long run", () => {
  // A December 2025 that Korea Customs moved from $50mn to $100mn since the earliest figure held: the Monthly view
  // marks the month; a year never carries R at all (trade.ts revisionAt — monthly charts in US dollars only), and
  // chartFlags hides R under completeOnly whatever a point carries.
  const periods = periodRange("2023-01", "2026-08");
  const s: CellSeries = { ...series(() => 100e6, {}, periods), first: { [periods.indexOf("2025-12")]: 50e6 } };
  const y2025 = chartPoints(s, periods, "annual", "usd").find((p) => p.key === "2025")!;
  const dec2025 = chartPoints(s, periods, "monthly", "usd").find((p) => p.key === "2025-12")!;

  it("is hidden under completeOnly and kept on the Monthly view; C is kept on both", () => {
    expect(y2025.revised).toBeNull();
    expect(chartFlags(y2025, false)).toEqual({ shift: false, revised: false });
    expect(dec2025.revised).not.toBeNull();
    expect(chartFlags(dec2025, false)).toEqual({ shift: false, revised: true });
    expect(chartFlags(dec2025, true)).toEqual({ shift: false, revised: false });
    const shifted = { shift: { festival: "Chuseok" }, revised: null };
    expect(chartFlags(shifted, true)).toEqual({ shift: true, revised: false });
    expect(chartFlags(shifted, false)).toEqual({ shift: true, revised: false });
  });

  it("is decided in one place: the chart's lane, readout and legend all ask chartFlags, and the Method marks no revision", () => {
    const ROOT = path.resolve(__dirname, "../../..");
    const chart = fs.readFileSync(path.join(ROOT, "components/kbeauty/ExportsSeriesChart.tsx"), "utf8");
    // The lane, the legend's C and R, and the readout's C and R.
    expect(chart.match(/chartFlags\(p, completeOnly\)/g)).toHaveLength(5);
    expect(chart).not.toMatch(/p\.revised \? "R"/);
    expect(chart).not.toMatch(/any\(\(p\) => !!p\.revised\)/);
    const view = fs.readFileSync(path.join(ROOT, "components/kbeauty/ExportsLongRun.tsx"), "utf8");
    expect(view).not.toMatch(/marked R/);
    expect(view).toMatch(/this view marks no revision/);
  });
});

describe("the long-run view's face", () => {
  const ROOT = path.resolve(__dirname, "../../..");
  const src = fs.readFileSync(path.join(ROOT, "components/kbeauty/ExportsLongRun.tsx"), "utf8");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");

  it("states the growth table's rule, never why a cell is empty — no reason tooltip, no 'hover for why'", () => {
    expect(code).toMatch(/<span>\{GROWTH_RULE\}<\/span>/);
    expect(code).not.toMatch(/hover it for why|no rate —|GROWTH_WHY_TEXT/);
    expect(code).toMatch(/title=\{c\.pct == null \? undefined : /);
  });

  it("prints no per-card caveat — the Method says the settled start once — and draws no empty card", () => {
    expect(code).not.toMatch(/cardFromText|from=\{card/);
    expect(code).toMatch(/A category with no year drawn has no card|card && m \? \[\{ b, card, m \}\] : \[\]/);
    expect(code).toMatch(/shareMarks\(share\.get\(d\.key\)\?\.shares \?\? \[\]\) != null/);
    expect(code).toMatch(/<b className="font-medium text-text-dim">Code changes<\/b> \{maskSplitText\(basisKey, masks\)\}/);
  });

  it("tells the code changes and single-month entries of the open basis only, and leaves the published totals to the Reference", () => {
    expect(src).not.toMatch(/MFDS Skincare|Sheet masks and Other cosmetics|Skincare \(MFDS\) holds/);
    // The Method lists the entries World by year letters on this basis — on HS 3304, b but not a (shampoo) — and the
    // lede's that it does not, each once.
    expect(code).toMatch(/const landed = notesFor\(notes, basisKey, "total", "WORLD"\);\s+const entries = \[\.\.\.landed, \.\.\.ledeEntries\(ytdEntries, landed\)\];/);
    // The scented-sachets sentence only on the bases that hold 3307909000.
    expect(code).toMatch(/\{basisKey !== "hs3304" &&\s+" 3307902000 \(scented sachets\)/);
    expect(code).toMatch(/const landed = notesFor\(notes, basis\.key, "total", "WORLD"\);/);
    // Untrue on HS 3304, whose years run below the cited all-cosmetics totals: said once, in the Reference's customs entry.
    expect(code).not.toMatch(/most often cited|AboutLink/);
  });

  it("lists the device line's small-base YoYs on their own, never under the open basis' gaps — the device line is in no basis", () => {
    expect(code).toMatch(/<b className="font-medium text-text-dim">Not drawn on any basis<\/b> \{devSmall\}/);
    expect(code).toMatch(/return \[\.\.\.\(before \? \[before\] : \[\]\), \.\.\.omissions\(basis, periods, data\.destinations\)\];/);
  });

  it("claims no more than is true of the start and of revisions", () => {
    expect(src).toMatch(/the earliest every basis can start on one definition/);
    expect(src).not.toMatch(/the earliest it can start|serves it now/);
    expect(src).toMatch(/HS 3304 alone could start there, but every basis starts together, on one span\./);
    expect(src).toMatch(/Each year is summed from its months as the board last read them\./);
    expect(HISTORY_READ).toEqual({ from: "2002-01", to: "2016-08", on: "6–9 Oct 2026", release: EARLIEST_RELEASE_HELD });
    // The history read and the earliest figure held are one release, said one way in the Method and the Reference.
    expect(HISTORY_READ_TEXT).toBe(
      "Jan 2002 to Aug 2016, other than Australia's: read 6–9 Oct 2026, as served since Korea Customs' mid-Sep 2026 release; Australia's, Jan 2002 to Aug 2025: read 15 Oct 2026, as served since Korea Customs' mid-Oct 2026 release",
    );
    // A late-read destination's read day holds only for months no cycle re-reads: those before its first release's window.
    // Australia was read from the mid-Oct 2026 release, whose cycle re-reads Sep 2025 to Sep 2026; from the mid-Dec release on,
    // Oct 2025 and later were last read by a cycle, not on 15 Oct.
    expect(lastNeverReread("2026-10")).toBe("2025-08");
    expect(cycleWindow(addMonths("2026-10", -1))[0]).toBe(addMonths(lastNeverReread("2026-10"), 1));
    for (const r of REGIONS.filter((x) => x.firstRead))
      expect(cycleWindow(addMonths(r.firstRead!.release, -1))[0], r.key).toBe(addMonths(lastNeverReread(r.firstRead!.release), 1));
    expect(code).toMatch(/\(\$\{HISTORY_READ_TEXT\}\)/);
    expect(code).toMatch(/is not known\. \{EARLIEST_HELD_NOTE\} So\s+this view marks no revision\./);
    expect(src).not.toMatch(/that\s+load\b|when the history was loaded/);
  });

  it("starts from the payload's run and lists entries on its axis only", () => {
    expect(code).toMatch(/const view = useMemo\(\(\) => longRunView\(data, basisKey\), \[data, basisKey\]\);/);
    // a and b, and an entry inside Rest of world once its year is drawn (tradeLongRun.longRunNotes: notesOnAxis over both).
    expect(code).toMatch(/longRunNotes\(data, view\.periods\)/);
    expect(code).not.toMatch(/data\.notes\.(?:some|filter)|notesFor\(data\.notes/);
    expect(code).not.toMatch(/Why \{LONG_RUN_FROM/);
  });

  it("leaves a YoY the chart does not show out of its readout — no '—', no reason", () => {
    const chart = fs.readFileSync(path.join(ROOT, "components/kbeauty/ExportsSeriesChart.tsx"), "utf8");
    expect(chart).toMatch(/<DeltaText d=\{p\.yoy\} label="YoY" \/>/);
    const bits = fs.readFileSync(path.join(ROOT, "components/kbeauty/ExportsBits.tsx"), "utf8");
    expect(bits).toMatch(/export function DeltaText\([^)]*\) \{\n\s*if \(d\.pct == null\) return null;/);
  });
});
