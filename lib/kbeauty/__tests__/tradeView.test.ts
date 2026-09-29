import { describe, expect, it } from "vitest";
import { buildTradePayload, compare, gridWindow, type CellSeries } from "../trade";
import {
  MONTHLY_BARS,
  chartPoints,
  coverageText,
  crossover,
  deltaOf,
  exportsLede,
  formatMeasure,
  formatTick,
  gridShift,
  gridView,
  headline,
  lastIndex,
  niceTicks,
  ppMovement,
  periodKeyLabel,
  quarterLabel,
  seasonLines,
  shareWithheld,
  spreadLabels,
} from "../tradeView";
import { ALL_TRADE_CODES } from "../tradeCodes";
import { expectedLatest, periodRange, type Period } from "../tradePeriods";
import { NAMED_PARTNERS, WORLD } from "../tradeRegions";
import type { TradeCell } from "../tradeTypes";
import { syntheticRuns, syntheticTradeCells } from "../fixtures/tradeSynthetic";

/**
 * The Exports tab's view layer: the measure toggle ($ vs $/kg), chart points
 * with their reasons for being empty, the headline, the grid in a measure, the
 * seasonal lines, the crossover, the lede and the axis helpers. Hand-built
 * series whose every number can be checked by hand, as in trade.test.ts.
 */

// V(year, month) = $1mn × (year − 2023) × month; unit value $20/kg in 2024,
// $25 in 2025, $30 in 2026 — so every 2026 month is +50% in value and +20% in
// $/kg on 2025.
const PERIODS = periodRange("2024-01", "2026-12");
const at = (p: Period) => PERIODS.indexOf(p);
function v(p: Period): number {
  const [y, m] = p.split("-").map(Number);
  return 1_000_000 * (y - 2023) * m;
}
function kgOf(p: Period): number {
  return v(p) / (20 + (Number(p.slice(0, 4)) - 2024) * 5);
}
function series(through: Period = "2026-08", tweak: (p: Period, val: number) => number | null = (_, x) => x): CellSeries {
  const value = PERIODS.map((p) => (p <= through ? tweak(p, v(p)) : null));
  return { value, kg: PERIODS.map((p, i) => (value[i] == null ? null : kgOf(p))) };
}

describe("a change in either measure, with the reason when there is none", () => {
  const s = series();

  it("agrees with the fold in USD and computes $/kg over the same windows", () => {
    const i = at("2026-08");
    expect(deltaOf(s, PERIODS, i, 1, 12, "usd").pct).toBeCloseTo(compare(s, PERIODS, i, 1, 12).pct!);
    expect(deltaOf(s, PERIODS, i, 1, 12, "perKg").pct).toBeCloseTo(30 / 25 - 1);
    // 3-month $/kg is dollars ÷ kilograms over the window, both years at a flat
    // unit value, so +20% whatever the monthly weights.
    expect(deltaOf(s, PERIODS, i, 3, 12, "perKg").pct).toBeCloseTo(0.2);
  });

  it("names why a change is withheld", () => {
    expect(deltaOf(s, PERIODS, at("2024-06"), 1, 12, "usd")).toEqual({ pct: null, why: "no_prior" });
    const small: CellSeries = { value: [900_000, 5_000_000], kg: [1, 1] };
    expect(deltaOf(small, ["2025-01", "2025-02"], 1, 1, 1, "usd").why).toBe("small_base");
    // The $/kg reading inherits the dollar guard, never skips it.
    expect(deltaOf(small, ["2025-01", "2025-02"], 1, 1, 1, "perKg").why).toBe("small_base");
    const broken: CellSeries = { ...s, breaks: ["2026-03"] };
    expect(deltaOf(broken, PERIODS, at("2026-08"), 1, 12, "usd").why).toBe("break");
    const unread: CellSeries = { ...series("2026-08", (p, x) => (p === "2025-08" ? null : x)), missing: { [at("2025-08")]: [9, 10] } };
    expect(deltaOf(unread, PERIODS, at("2026-08"), 1, 12, "usd").why).toBe("unread");
    const weightless: CellSeries = { ...s, kg: s.kg.map(() => 0) };
    expect(deltaOf(weightless, PERIODS, at("2026-08"), 1, 12, "perKg").why).toBe("no_weight");
    expect(deltaOf(weightless, PERIODS, at("2026-08"), 1, 12, "usd").pct).toBeCloseTo(0.5);
  });
});

describe("chart points", () => {
  const s = series();

  it("draws the newest three years monthly, with a 3-month average line", () => {
    const pts = chartPoints(s, PERIODS, "monthly", "usd", MONTHLY_BARS);
    expect(pts).toHaveLength(36);
    const aug = pts.find((p) => p.key === "2026-08")!;
    expect(aug.value).toBe(24_000_000);
    expect(aug.avg).toBeCloseTo((18 + 21 + 24) * 1e6 / 3);
    expect(aug.yoy.pct).toBeCloseTo(0.5);
    expect(aug.pop!.pct).toBeCloseTo(24 / 21 - 1);
    expect(aug.yoy3mma!.pct).toBeCloseTo(63 / 42 - 1);
    // Unpublished months are points with no value, not zero bars.
    const dec = pts.find((p) => p.key === "2026-12")!;
    expect(dec.value).toBeNull();
    expect(dec.avg).toBeNull();
  });

  it("reads unit value in the $/kg measure, the average as a window ratio", () => {
    const aug = chartPoints(s, PERIODS, "monthly", "perKg").find((p) => p.key === "2026-08")!;
    expect(aug.value).toBeCloseTo(30);
    expect(aug.avg).toBeCloseTo(30);
    expect(aug.usd).toBe(24_000_000);
    expect(aug.yoy.pct).toBeCloseTo(0.2);
  });

  it("leaves the trailing partial quarter empty with its reason, and draws no average line off the monthly view", () => {
    const q = chartPoints(s, PERIODS, "quarterly", "usd");
    const q3 = q.find((p) => p.key === "2026-Q3")!;
    expect(q3.value).toBeNull();
    expect(q3.months).toBe(2);
    expect(q3.yoy.why).toBe("incomplete");
    expect(q.every((p) => p.avg == null && p.yoy3mma == null)).toBe(true);
    const q2 = q.find((p) => p.key === "2026-Q2")!;
    expect(q2.value).toBe(45_000_000);
    expect(q2.pop!.pct).toBeCloseTo(45 / 18 - 1);
    expect(chartPoints(s, PERIODS, "annual", "usd").every((p) => p.pop == null)).toBe(true);
  });

  it("withholds a quarter holding a month the fold withheld with a note, and says why", () => {
    const noted: CellSeries = { ...series("2026-08", (p, x) => (p === "2026-05" ? null : x)), notes: { [at("2026-05")]: "datasets disagree" } };
    const q2 = chartPoints(noted, PERIODS, "quarterly", "usd").find((p) => p.key === "2026-Q2")!;
    expect(q2.value).toBeNull();
    expect(q2.note).toBe("datasets disagree");
    expect(chartPoints(noted, PERIODS, "quarterly", "usd").find((p) => p.key === "2026-Q1")!.note).toBeUndefined();
  });

  it("writes coverage as n of m for a bloc and 'not read' for a destination of one", () => {
    expect(coverageText([9, 10])).toBe("9 of 10 read");
    expect(coverageText([0, 1])).toBe("not read");
  });

  it("carries an unread month's coverage and a not-yet-defined line", () => {
    const holed: CellSeries = { ...series("2026-08", (p, x) => (p === "2026-08" ? null : x)), missing: { [at("2026-08")]: [9, 10] } };
    const aug = chartPoints(holed, PERIODS, "monthly", "usd").find((p) => p.key === "2026-08")!;
    expect(aug.value).toBeNull();
    expect(aug.missing).toEqual([9, 10]);
    const late: CellSeries = { ...s, undefinedBefore: "2025-01" };
    const pts = chartPoints(late, PERIODS, "monthly", "usd");
    expect(pts.find((p) => p.key === "2024-12")!.notDefined).toBe(true);
    expect(pts.find((p) => p.key === "2025-01")!.notDefined).toBe(false);
  });
});

describe("headline", () => {
  it("reads the newest month shown, with n of 3 months for the quarter to date", () => {
    const h = headline(series(), PERIODS, "usd")!;
    expect(h.period).toBe("2026-08");
    expect(h.value).toBe(24_000_000);
    expect(h.yoy.prior).toBe(16_000_000);
    expect(h.yoy.delta.pct).toBeCloseTo(0.5);
    expect(h.qtd.quarter).toBe("2026-Q3");
    expect(h.qtd.months).toBe(2);
    expect(h.qtd.value).toBe(45_000_000);
    expect(h.ytd.months).toBe(8);
    expect(h.t12m.delta.pct).toBeCloseTo(192 / 114 - 1);
    expect(h.withheldAfter).toBeUndefined();
  });

  it("says which newer month was withheld rather than silently showing an older one", () => {
    const holed: CellSeries = { ...series("2026-08", (p, x) => (p === "2026-08" ? null : x)), missing: { [at("2026-08")]: [9, 10] } };
    const cut = { value: holed.value.slice(0, at("2026-08") + 1), kg: holed.kg.slice(0, at("2026-08") + 1), missing: holed.missing };
    const h = headline(cut, PERIODS, "usd")!;
    expect(h.period).toBe("2026-07");
    expect(h.withheldAfter).toEqual({ period: "2026-08", missing: [9, 10], note: undefined });
  });

  it("gives the MoM seasonal range only in dollars, and the tiles in $/kg", () => {
    const k = headline(series(), PERIODS, "perKg")!;
    expect(k.value).toBeCloseTo(30);
    expect(k.yoy.prior).toBeCloseTo(25);
    expect(k.yoy.delta.pct).toBeCloseTo(0.2);
    expect(k.momBand).toBeNull();
    expect(k.pair).toBeNull();
  });

  it("flags a calendar-shifted month and waits for its pair", () => {
    const h = headline(series("2026-09"), PERIODS, "usd")!;
    expect(h.period).toBe("2026-09");
    expect(h.shift?.festival).toBe("Chuseok");
    expect(h.pair).toEqual({ pct: null, why: "incomplete" });
    const both = headline(series("2026-10"), PERIODS, "usd")!;
    expect(both.pair!.pct).toBeCloseTo(0.5);
  });

  it("flags the 3-month YoY when its window holds one month of the pair, and not when it holds both", () => {
    // Jul-Sep 2026 holds September only: Chuseok's two working days count.
    expect(headline(series("2026-09"), PERIODS, "usd")!.shift3?.festival).toBe("Chuseok");
    // Aug-Oct 2026 holds both months: the festival moved inside the window.
    const oct = headline(series("2026-10"), PERIODS, "usd")!;
    expect(oct.shift?.festival).toBe("Chuseok");
    expect(oct.shift3).toBeNull();
    expect(headline(series(), PERIODS, "usd")!.shift3).toBeNull();
  });

  it("is null for a series with nothing shown", () => {
    expect(headline({ value: PERIODS.map(() => null), kg: PERIODS.map(() => null) }, PERIODS, "usd")).toBeNull();
  });
});

// ── Payload-level helpers ───────────────────────────────────────────────────

/** Cells for every named partner and World (World = named + `row` on skincare). */
function cells(val: (partner: string, hs10: string, period: Period) => number | null, periods: Period[], kg: (partner: string, value: number) => number = (_, x) => x / 25, row = 0): TradeCell[] {
  const out: TradeCell[] = [];
  for (const period of periods) {
    for (const hs10 of ALL_TRADE_CODES) {
      let named = 0;
      let namedKg = 0;
      for (const partner of NAMED_PARTNERS) {
        const x = val(partner, hs10, period);
        if (x == null) continue;
        named += x;
        namedKg += kg(partner, x);
        out.push({ partner, hs10, period, value: x, qty: kg(partner, x), first: x, vintages: 1 });
      }
      const extra = hs10 === "3304991000" ? row : 0;
      out.push({ partner: WORLD, hs10, period, value: named + extra, qty: namedKg + extra / 25, first: named + extra, vintages: 1 });
    }
  }
  return out;
}

const P24 = periodRange("2024-01", "2026-08");
const yearsIn = (p: Period) => Number(p.slice(0, 4)) - 2023;

describe("the grid in a measure", () => {
  // US skincare grows 50% in value while its unit value falls (more kilograms
  // per dollar each year); Japan is flat in value.
  const c = cells(
    (p, code, period) => (code !== "3304991000" ? 0 : p === "US" ? 4_000_000 * yearsIn(period) : p === "JP" ? 5_000_000 : 0),
    P24,
    (p, x) => (p === "US" ? x / 10 : x / 25),
  );
  const payload = buildTradePayload({ cells: c, runs: [], now: new Date("2026-09-29T00:00:00Z"), keyConfigured: true, source: "banked" });
  const cube = payload.bases.all;
  const w = gridWindow(cube.series.WORLD.total!, payload.periods, "monthly")!;

  it("tints a cell by the change in the measure on screen", () => {
    const usd = gridView(cube, payload.periods, w, "usd").find((x) => x.destination === "US" && x.bucket === "skincare")!;
    expect(usd.value).toBe(12_000_000);
    expect(usd.delta.pct).toBeCloseTo(0.5);
    expect(usd.movement).toBe("up");
    expect(usd.bold).toBe(true);
    const kg = gridView(cube, payload.periods, w, "perKg").find((x) => x.destination === "US" && x.bucket === "skincare")!;
    expect(kg.value).toBeCloseTo(10);
    expect(kg.delta.pct).toBeCloseTo(0);
    expect(kg.movement).toBe("flat");
    const jp = gridView(cube, payload.periods, w, "usd").find((x) => x.destination === "JP" && x.bucket === "skincare")!;
    expect(jp.movement).toBe("flat");
    expect(jp.bold).toBe(false);
  });

  it("keeps an unread destination withheld in both measures", () => {
    const holed = c.filter((x) => !(x.partner === "MY" && x.period === "2026-08"));
    const p2 = buildTradePayload({ cells: holed, runs: [], now: new Date("2026-09-29T00:00:00Z"), keyConfigured: true, source: "banked" });
    for (const m of ["usd", "perKg"] as const) {
      const asean = gridView(p2.bases.all, p2.periods, w, m).find((x) => x.destination === "ASEAN" && x.bucket === "total")!;
      expect(asean.value).toBeNull();
      expect(asean.missing).toEqual([9, 10]);
      expect(asean.movement).toBeNull();
    }
  });

  it("reports small-base cells with their reason and no tint", () => {
    const mk = gridView(cube, payload.periods, w, "usd").find((x) => x.destination === "US" && x.bucket === "makeup")!;
    expect(mk.value).toBe(0);
    expect(mk.delta.why).toBe("small_base");
    expect(mk.movement).toBeNull();
  });
});

describe("the grid's calendar flag", () => {
  // US skincare only; the numbers do not matter, the window does.
  const through = (last: Period) =>
    buildTradePayload({
      cells: cells((p, code, period) => (code === "3304991000" && p === "US" ? 4_000_000 * yearsIn(period) : 0), periodRange("2024-01", last)),
      runs: [],
      now: new Date("2026-11-20T00:00:00Z"),
      keyConfigured: true,
      source: "banked",
    });

  it("flags the Sep 2026 window — Chuseok moved into it — and waits for October's pair", () => {
    const p = through("2026-09");
    const cube = p.bases.all;
    const w = gridWindow(cube.series.WORLD.total!, p.periods, "monthly")!;
    expect(w.label).toBe("Sep 2026");
    const f = gridShift(cube.series.WORLD.total!, p.periods, w, "usd")!;
    expect(f.shift.festival).toBe("Chuseok");
    expect(f.shift.workdays).toBe(2);
    expect(f.shift.priorWorkdays).toBe(0);
    expect(f.shift.note).toMatch(/understated/);
    expect(f.pair).toEqual({ pct: null, why: "incomplete" });
    // The quarter holding September (Q3) is shifted the same way.
    const q = gridWindow(cube.series.WORLD.total!, p.periods, "quarterly")!;
    expect(q.label).toBe("2026-Q3");
    expect(gridShift(cube.series.WORLD.total!, p.periods, q, "usd")?.shift.festival).toBe("Chuseok");
  });

  it("flags Oct 2026 the other way, with the Sep-Oct combined YoY once both are out", () => {
    const p = through("2026-10");
    const world = p.bases.all.series.WORLD.total!;
    const f = gridShift(world, p.periods, gridWindow(world, p.periods, "monthly")!, "usd")!;
    expect(f.shift.note).toMatch(/flattered/);
    // US skincare is World here: +50% in both months, so +50% combined.
    expect(f.pair!.pct).toBeCloseTo(0.5);
    // In $/kg the flag stays; the combined dollar YoY is not offered.
    expect(gridShift(world, p.periods, gridWindow(world, p.periods, "monthly")!, "perKg")!.pair).toBeNull();
  });

  it("leaves an ordinary month and a whole year unflagged", () => {
    const p = through("2026-08");
    const world = p.bases.all.series.WORLD.total!;
    expect(gridShift(world, p.periods, gridWindow(world, p.periods, "monthly")!, "usd")).toBeNull();
    expect(gridShift(world, p.periods, gridWindow(world, p.periods, "annual")!, "usd")).toBeNull();
  });
});

describe("why a share is withheld", () => {
  const c = cells((p, code) => (code === "3304991000" ? (p === "US" ? 4_000_000 : p === "CN" ? 3_000_000 : 0) : 0), P24, undefined, 3_000_000);
  const build = (xs: TradeCell[]) => buildTradePayload({ cells: xs, runs: [], now: new Date("2026-09-29T00:00:00Z"), keyConfigured: true, source: "banked", since: "2024-01" });

  it("names the destination's unread month, World's, and nothing when the share is shown or history is short", () => {
    const ok = build(c);
    const i = ok.periods.indexOf("2026-08");
    expect(ok.periods[0]).toBe("2024-01");
    expect(shareWithheld(ok.bases.all.series.US.total!, ok.bases.all.series.WORLD.total!, i)).toBeNull();
    // The axis's first eleven months cannot hold twelve: short, not unread.
    expect(shareWithheld(ok.bases.all.series.US.total!, ok.bases.all.series.WORLD.total!, ok.periods.indexOf("2024-06"))).toBeNull();

    const noUs = build(c.filter((x) => !(x.partner === "US" && x.period === "2026-03"))).bases.all.series;
    // A month anywhere inside the trailing twelve withholds the share.
    expect(shareWithheld(noUs.US.total!, noUs.WORLD.total!, i)).toEqual({ who: "destination", missing: [0, 1] });
    expect(shareWithheld(noUs.CN.total!, noUs.WORLD.total!, i)).toBeNull();

    const noWorld = build(c.filter((x) => !(x.partner === WORLD && x.period === "2026-03"))).bases.all.series;
    expect(shareWithheld(noWorld.US.total!, noWorld.WORLD.total!, i)).toEqual({ who: "world", missing: [0, 1] });
  });
});

describe("seasonal lines", () => {
  it("gives one Jan-Dec line per year in the measure, with gaps as gaps", () => {
    const s = series("2026-08", (p, x) => (p === "2025-05" ? null : x));
    const lines = seasonLines(s, PERIODS, "usd", 6);
    expect(lines.map((l) => l.year)).toEqual([2024, 2025, 2026]);
    expect(lines[2].current).toBe(true);
    expect(lines[1].values[4]).toBeNull();
    expect(lines[2].values[7]).toBe(24_000_000);
    expect(lines[2].values[8]).toBeNull();
    expect(seasonLines(s, PERIODS, "perKg")[0].values[0]).toBeCloseTo(20);
  });
});

describe("crossover", () => {
  it("dates the newest change of order, stepping over gaps", () => {
    expect(crossover([1, 2, 3, 4], [4, 3, 2, 1])).toEqual({ index: 2, aAhead: true });
    expect(crossover([1, null, 3], [2, 2, 2])).toEqual({ index: 2, aAhead: true });
    expect(crossover([5, 6], [1, 2])).toBeNull();
    expect(crossover([null, null], [1, 2])).toBeNull();
    // Flipped twice: the newest flip wins.
    expect(crossover([1, 3, 1], [2, 2, 2])).toEqual({ index: 2, aAhead: false });
    expect(lastIndex([1, null, 3, null])).toBe(2);
    expect(lastIndex([null])).toBe(-1);
  });
});

describe("share movement", () => {
  it("is flat when the change prints as 0.0pp, and moves either way beyond it", () => {
    expect(ppMovement(0.04)).toBe("flat");
    expect(ppMovement(-0.04)).toBe("flat");
    expect(ppMovement(0.06)).toBe("up");
    expect(ppMovement(-1.2)).toBe("down");
    expect(ppMovement(null)).toBeNull();
  });
});

describe("the lede", () => {
  const c = cells(
    (p, code, period) => {
      if (code !== "3304991000") return 0;
      if (p === "US") return 4_000_000 * yearsIn(period); // +50% in 2026
      if (p === "CN") return 12_000_000 / yearsIn(period); // −33%
      if (p === "JP") return 5_000_000; // flat
      if (p === "MY" && period === "2026-08") return null; // unread
      return 0;
    },
    P24,
    undefined,
    3_000_000,
  );
  const payload = buildTradePayload({ cells: c, runs: [], now: new Date("2026-09-29T00:00:00Z"), keyConfigured: true, source: "banked" });

  it("names the fastest and weakest destination on the 3-month YoY, and what was withheld", () => {
    const l = exportsLede(payload.bases.all, payload.periods, payload.destinations)!;
    expect(l.period).toBe("2026-08");
    expect(l.fastest!.key).toBe("US");
    expect(l.fastest!.pct).toBeCloseTo(0.5);
    expect(l.weakest!.key).toBe("CN");
    expect(l.withheld.map((w) => w.key)).toEqual(["ASEAN", "ROW"]);
    expect(l.withheld[0].missing).toEqual([9, 10]);
  });

  it("names no fastest or weakest when fewer than two destinations can be compared", () => {
    const thin = buildTradePayload({ cells: cells(() => 0, P24, undefined, 3_000_000), runs: [], now: new Date("2026-09-29T00:00:00Z"), keyConfigured: true, source: "banked" });
    const l = exportsLede(thin.bases.all, thin.periods, thin.destinations)!;
    expect(l.fastest).toBeNull();
    expect(l.weakest).toBeNull();
  });
});

describe("the synthetic fixture, read through the view layer", () => {
  const now = new Date("2026-09-29T03:00:00Z");
  const through = expectedLatest(now);
  const payload = buildTradePayload({ cells: syntheticTradeCells({ through }), runs: syntheticRuns(through), now, keyConfigured: false, source: "fixture" });

  it("heads World at the newest month and says ASEAN's newest month is withheld", () => {
    expect(headline(payload.bases.all.series.WORLD.total!, payload.periods, "usd")!.period).toBe(through);
    const asean = headline(payload.bases.all.series.ASEAN.total!, payload.periods, "usd")!;
    expect(asean.period).toBe("2026-07");
    expect(asean.withheldAfter?.missing).toEqual([9, 10]);
  });

  it("draws sheet masks as not defined before Oct 2019, never as zero", () => {
    const pts = chartPoints(payload.bases.all.series.WORLD.sheet_masks!, payload.periods, "monthly", "usd");
    const sep19 = pts.find((p) => p.key === "2019-09");
    if (sep19) {
      expect(sep19.notDefined).toBe(true);
      expect(sep19.value).toBeNull();
    }
    expect(pts.find((p) => p.key === "2019-10")?.notDefined ?? false).toBe(false);
  });
});

describe("axes and labels", () => {
  it("rounds gridlines to 1, 2, 2.5 or 5 × 10ⁿ three to six of them, the top tick at or just above the max", () => {
    expect(niceTicks(2.2e9)).toEqual([0, 5e8, 1e9, 1.5e9, 2e9, 2.5e9]);
    expect(niceTicks(7)).toEqual([0, 2.5, 5, 7.5]);
    expect(niceTicks(10)).toEqual([0, 2.5, 5, 7.5, 10]);
    expect(niceTicks(0)).toEqual([0, 1]);
    const t = niceTicks(31.4);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(31.4);
  });

  it("writes ticks without trailing zeros", () => {
    expect(formatTick(0, "usd")).toBe("$0");
    expect(formatTick(5e8, "usd")).toBe("$500mn");
    expect(formatTick(1.5e9, "usd")).toBe("$1.5bn");
    expect(formatTick(2e9, "usd")).toBe("$2bn");
    expect(formatTick(25, "perKg")).toBe("$25/kg");
    expect(formatMeasure(2_214_046_490, "usd")).toBe("$2.21bn");
    expect(formatMeasure(30.8, "perKg")).toBe("$30.8/kg");
  });

  it("spreads colliding end labels in order, inside the plot", () => {
    expect(spreadLabels([10, 12, 50], 10, 0, 100)).toEqual([10, 20, 50]);
    expect(spreadLabels([12, 10], 10, 0, 100)).toEqual([20, 10]);
    expect(spreadLabels([95, 96, 97], 10, 0, 100)).toEqual([80, 90, 100]);
  });

  it("labels period keys for people", () => {
    expect(periodKeyLabel("2026-Q3")).toBe("Q3 2026");
    expect(periodKeyLabel("2026-08")).toBe("Aug 2026");
    expect(periodKeyLabel("2025")).toBe("2025");
    expect(quarterLabel("2026-08")).toBe("Q3 2026");
  });
});
