import { describe, expect, it } from "vitest";
import { buildTradePayload, type BasisCube, type CellSeries } from "../trade";
import {
  BLOCK_SLOTS,
  MIN_READABLE_SLOTS,
  RESIDUAL,
  UNIT_VALUE_BUCKETS,
  breadthAt,
  breadthChartMonths,
  breadthSeries,
  contributions,
  contributionsDrawn,
  directionOf,
  hasBreadthReading,
  identityHolds,
  latestBreadth,
  unitValueBasisReason,
  unitValueSplit,
} from "../tradeBreadth";
import { MAX_UNIT_VALUE_LINES, UNIT_AXIS, unitAxisLabels, unitAxisX, unitTickLabel } from "../tradeBreadth";
import { BASES } from "../tradeCodes";
import { TICK_CHAR_PX, TICK_GAP_PX, contributionTickLabel, contributionTicks, tickLabelsClear } from "../tradeBreadth";
import { periodRange, type Period } from "../tradePeriods";
import { REGIONS, REGION_KEYS, type SeriesKey } from "../tradeRegions";
import { syntheticCells } from "./companyFixtures";

/**
 * Release 2's export readings. Classes and counts are pinned on hand-built
 * series whose every number is round; the residual identity and the unread
 * cases on the real fold (cells → buildTradePayload), so Rest of world is the
 * fold's own remainder, not a stand-in.
 */

const PERIODS = periodRange("2025-01", "2026-08");
const END = PERIODS.length - 1;
const MONTH = 100_000_000;

/** One total series per slot: MONTH a month in 2025, MONTH × factor in 2026. */
function handCube(factors: Partial<Record<SeriesKey, number>>, over: Partial<Record<SeriesKey, (s: CellSeries) => CellSeries>> = {}): BasisCube {
  const series = {} as BasisCube["series"];
  for (const key of ["WORLD", ...BLOCK_SLOTS] as SeriesKey[]) {
    const f = factors[key] ?? 1.1;
    const value = PERIODS.map((p) => (p >= "2026-01" ? MONTH * f : MONTH));
    let s: CellSeries = { value, kg: value.map((v) => v / 10) };
    if (over[key]) s = over[key]!(s);
    series[key] = { total: s };
  }
  return { key: "all", label: "All cosmetics", note: "", inferred: false, buckets: [], series };
}

/** The real fold on synthetic cells: 2025-01 → 2026-08, growth per region in 2026. */
function foldCube(region: Partial<Record<SeriesKey, number>>, skip?: (partner: string, hs10: string, period: Period) => boolean, from: Period = "2025-01") {
  const cells = syntheticCells(from, "2026-08", { region: region as never }, skip);
  const p = buildTradePayload({ cells, runs: [], now: new Date("2026-09-20T00:00:00Z"), keyConfigured: true, source: "banked", windowMonths: 132, since: from });
  return { cube: p.bases.all, periods: p.periods, end: p.periods.length - 1 };
}

describe("direction classes — the fold's ±1% band", () => {
  it("+1.0% is flat, +1.0001% is up; −1.0% is flat, below it down", () => {
    expect(directionOf(0.01)).toBe("flat");
    expect(directionOf(1.01 - 1)).toBe("flat"); // a double stores 1.01 a hair above
    expect(directionOf(0.010001)).toBe("up");
    expect(directionOf(-0.01)).toBe("flat");
    expect(directionOf(0.99 - 1)).toBe("flat");
    expect(directionOf(-0.010001)).toBe("down");
    expect(directionOf(null)).toBeNull();
  });

  it("classes each slot on its 3-month YoY and counts the risers out of the read", () => {
    const b = breadthAt(handCube({ US: 1.01, JP: 1.010001, CN: 0.99, TW: 0.9 }), PERIODS, END);
    const cls = Object.fromEntries(b.slots.map((s) => [s.key, s.cls]));
    expect(cls.US).toBe("flat");
    expect(cls.JP).toBe("up");
    expect(cls.CN).toBe("flat");
    expect(cls.TW).toBe("down");
    expect(b.slots.map((s) => s.key)).toEqual(BLOCK_SLOTS);
    expect(BLOCK_SLOTS).toHaveLength(12);
    expect(b.of).toBe(12);
    expect(b.up).toBe(9); // JP + the eight at +10%
    expect(b.down).toBe(1);
    expect(b.flat).toBe(2);
    expect(b.state).toBe("ok");
    expect(b.thin).toBe(false);
  });
});

describe("withheld slots leave the denominator and are named — never counted as falling", () => {
  it("an unread slot is 'unread', whatever its partial sum would say", () => {
    const b = breadthAt(
      handCube({ ME: 0.2 }, { ME: (s) => ({ ...s, value: s.value.map((v, i) => (i === END ? null : v)), missing: { [END]: [9, 10] } }) }),
      PERIODS,
      END,
    );
    const me = b.slots.find((s) => s.key === "ME")!;
    expect(me.cls).toBe("unread");
    expect(me.missing).toEqual([9, 10]);
    expect(b.unread).toEqual(["ME"]);
    expect(b.down).toBe(0);
    expect(b.of).toBe(11);
  });

  it("a small base is named and out of the denominator", () => {
    const tiny = (s: CellSeries): CellSeries => ({ ...s, value: s.value.map((v) => v! / 200) });
    const b = breadthAt(handCube({}, { RUCA: tiny }), PERIODS, END);
    expect(b.slots.find((s) => s.key === "RUCA")!.cls).toBe("small_base");
    expect(b.smallBase).toEqual(["RUCA"]);
    expect(b.of).toBe(11);
    expect(b.readable).toBe(12);
  });

  it("a definition break reads 'not comparable' (break), out of the denominator", () => {
    const b = breadthAt(handCube({}, { HK: (s) => ({ ...s, breaks: ["2026-02"] }) }), PERIODS, END);
    expect(b.slots.find((s) => s.key === "HK")!.cls).toBe("break");
    expect(b.broken).toEqual(["HK"]);
    expect(b.of).toBe(11);
  });

  it("Russia & Central Asia and Israel not read inside the window: ME, RUCA and Rest of world out — and the month has no reading", () => {
    // Older months (Jun–Jul) inside the 3-month window to the board month (Aug, read in full).
    const skip = (partner: string, hs10: string, period: Period) =>
      period >= "2026-06" && period <= "2026-07" && (partner === "RU" || (partner === "IL" && hs10.startsWith("3305")));
    const { cube, periods, end } = foldCube({ US: 1.4, CN: 1.1, JP: 1.2, HK: 1.05, TW: 0.93, ASEAN: 1.3, EU27: 1.6, UK: 2.2, AU: 1.6, ME: 1.2, RUCA: 1.2, ROW: 1.3 }, skip);
    expect(periods[end]).toBe("2026-08");
    const b = breadthAt(cube, periods, end);
    expect(b.unread).toEqual(["ME", "RUCA", "ROW"]);
    expect(b.of).toBe(9);
    expect(b.up).toBe(8);
    expect(b.down).toBe(1);
    expect(b.slots.find((s) => s.key === "TW")!.pct).toBeCloseTo(-0.07, 10);
    // A count over an incomplete set is not a reading: a gap in the chart, no sentence.
    expect(hasBreadthReading(b)).toBe(false);
    expect(latestBreadth([b])).toBeNull();
  });

  it("with only Russia not read, Rest of world goes with it: 'of 10', and no reading", () => {
    const { cube, periods, end } = foldCube({ US: 1.4 }, (partner, _hs, period) => partner === "RU" && period === "2026-07");
    const b = breadthAt(cube, periods, end);
    expect(b.unread).toEqual(["RUCA", "ROW"]);
    expect(b.of).toBe(10);
    expect(hasBreadthReading(b)).toBe(false);
  });

  it("no breadth when World itself is unread for the month", () => {
    const b = breadthAt(handCube({}, { WORLD: (s) => ({ ...s, value: s.value.map((v, i) => (i === END ? null : v)), missing: { [END]: [0, 1] } }) }), PERIODS, END);
    expect(b.state).toBe("world_unread");
    expect(b.of).toBe(0);
    expect(b.up).toBe(0);
    expect(b.thin).toBe(true);
  });

  it(`a thin month: fewer than ${MIN_READABLE_SLOTS} readable slots`, () => {
    const unread = (s: CellSeries): CellSeries => ({ ...s, value: s.value.map((v, i) => (i >= END - 2 ? null : v)), missing: { [END]: [0, 1] } });
    const over = Object.fromEntries(["CN", "JP", "HK", "TW", "ASEAN", "EU27", "UK"].map((k) => [k, unread])) as Partial<Record<SeriesKey, (s: CellSeries) => CellSeries>>;
    const b = breadthAt(handCube({}, over), PERIODS, END);
    expect(b.readable).toBe(5);
    expect(b.thin).toBe(true);
    expect(hasBreadthReading(b)).toBe(false); // a gap in the count, not a short bar
  });
});

describe("the count over time", () => {
  it("starts at the fifteenth month (three months plus a year) and keeps months with no reading", () => {
    const s = breadthSeries(handCube({}), PERIODS);
    expect(s[0].period).toBe("2026-03");
    expect(s[s.length - 1].period).toBe("2026-08");
    expect(latestBreadth(s)!.period).toBe("2026-08");
    // On a bank from 2016-09 the first is Nov 2017.
    expect(periodRange("2016-09", "2026-08")[14]).toBe("2017-11");
  });

  it("starts the chart at the first month with a reading (Sheet masks: Mar 2023, once the Oct 2019 split had settled)", () => {
    // A definition change in Mar 2025: the windows to Mar and Apr 2026 reach back across it, so the first reading is May 2026.
    const s = breadthSeries(handCube({}, { WORLD: (x) => ({ ...x, breaks: ["2025-03"] }) }), PERIODS);
    expect(s[0].period).toBe("2026-03");
    expect(s[0].state).toBe("break");
    const months = breadthChartMonths(s);
    expect(months[0].period).toBe("2026-05");
    expect(hasBreadthReading(months[0])).toBe(true);
    expect(breadthChartMonths([])).toEqual([]);
  });
});

describe("contributions — pp of World growth, with an exact residual", () => {
  it("bloc pp plus the residual equal World's growth, all blocs read: the residual is Rest of world", () => {
    // From 2024-01, so the 12-month window has its year-earlier window on the axis.
    const { cube, periods, end } = foldCube({ US: 1.4, CN: 0.8, JP: 1.2, EU27: 1.6, UK: 2.2, ROW: 1.3 }, undefined, "2024-01");
    for (const len of [3, 12] as const) {
      const c = contributions(cube, periods, end, len);
      expect(c.state).toBe("ok");
      expect(c.slots.map((s) => s.key)).toEqual([...REGION_KEYS, RESIDUAL]);
      const sum = c.slots.reduce((a, s) => a + (s.pp ?? 0), 0);
      expect(Math.abs(sum - c.world.pp!)).toBeLessThan(1e-9);
      const residual = c.slots[c.slots.length - 1];
      expect(residual.label).toBe("Rest of world");
      // The computed residual equals the fold's own Rest-of-world window.
      const row = cube.series.ROW.total!;
      expect(residual.value).toBe(row.value.slice(end - len + 1, end + 1).reduce((a, v) => a! + v!, 0));
    }
  });

  it("is not drawn when a bloc cannot be: folded in, the residual would stop being Rest of world", () => {
    const skip = (partner: string, hs10: string, period: Period) => period >= "2026-06" && period <= "2026-07" && (partner === "RU" || (partner === "IL" && hs10.startsWith("3305")));
    const { cube, periods, end } = foldCube({ US: 1.4, ME: 1.5, RUCA: 0.7, ROW: 1.3 }, skip);
    const c = contributions(cube, periods, end, 3);
    expect(c.notRead.map((n) => n.key)).toEqual(["ME", "RUCA"]);
    expect(contributionsDrawn(c)).toBe(false);
    // The arithmetic still adds up, but the card is left out; the residual is never relabelled.
    const sum = c.slots.reduce((a, s) => a + (s.pp ?? 0), 0);
    expect(Math.abs(sum - c.world.pp!)).toBeLessThan(1e-9);
    expect(c.slots[c.slots.length - 1].label).toBe("Rest of world");
    // All read: drawn.
    const ok = foldCube({ US: 1.4 });
    expect(contributionsDrawn(contributions(ok.cube, ok.periods, ok.end, 3))).toBe(true);
    expect(contributionsDrawn(null)).toBe(false);
  });

  it("names the largest contributor only when World rose more than 1% and every bloc is read", () => {
    const up = foldCube({ US: 3.0, UK: 1.2, CN: 1.0, ROW: 1.0, JP: 1.0, HK: 1.0, TW: 1.0, ASEAN: 1.0, EU27: 1.0, ME: 1.0, RUCA: 1.0 });
    const c = contributions(up.cube, up.periods, up.end, 3);
    expect(c.world.pct!).toBeGreaterThan(0.01);
    expect(c.largest?.key).toBe("US");
    // World down: a share of a decline is not a contribution.
    const down = foldCube({ US: 0.6, CN: 0.9, ROW: 0.9 });
    expect(contributions(down.cube, down.periods, down.end, 3).largest).toBeNull();
    // World within the flat band.
    const flat = foldCube({ US: 1.0, CN: 1.0, JP: 1.0, HK: 1.0, TW: 1.0, ASEAN: 1.0, EU27: 1.0, UK: 1.0, ME: 1.0, RUCA: 1.0, ROW: 1.0 });
    expect(contributions(flat.cube, flat.periods, flat.end, 3).largest).toBeNull();
    // A bloc not read (an older month inside the window): it could be the largest.
    const holed = foldCube({ US: 3.0 }, (partner, _hs, period) => partner === "RU" && period === "2026-07");
    const h = contributions(holed.cube, holed.periods, holed.end, 3);
    expect(h.world.pct!).toBeGreaterThan(0.01);
    expect(h.largest).toBeNull();
  });

  it("names a bloc, never the residual, even when Rest of world added more pp than every bloc", () => {
    const flatBlocs = { CN: 1.0, JP: 1.0, HK: 1.0, TW: 1.0, ASEAN: 1.0, EU27: 1.0, UK: 1.0, ME: 1.0, RUCA: 1.0 };
    const f = foldCube({ ...flatBlocs, US: 1.2, ROW: 3.0 });
    const c = contributions(f.cube, f.periods, f.end, 3);
    const residual = c.slots.find((s) => s.key === RESIDUAL)!;
    const us = c.slots.find((s) => s.key === "US")!;
    expect(c.notRead).toEqual([]);
    expect(residual.pp!).toBeGreaterThan(us.pp!);
    expect(c.largest).toEqual({ key: "US", label: "United States", pp: us.pp });
    // World up on Rest of world alone: no bloc added anything, so none is named.
    const g = foldCube({ ...flatBlocs, US: 1.0, ROW: 3.0 });
    const r = contributions(g.cube, g.periods, g.end, 3);
    expect(r.world.pct!).toBeGreaterThan(0.01);
    expect(r.largest).toBeNull();
  });

  it("carries the window a year earlier as a ghost tick, and nothing when World is unread", () => {
    const cells = syntheticCells("2024-01", "2026-08", { region: { US: 1.4 } });
    const p = buildTradePayload({ cells, runs: [], now: new Date("2026-09-20T00:00:00Z"), keyConfigured: true, source: "banked", windowMonths: 132, since: "2024-01" });
    const c = contributions(p.bases.all, p.periods, p.periods.length - 1, 3);
    // 2025 grew nothing on 2024 in the fixture: every ghost is 0pp.
    expect(c.ghost.US).toBeCloseTo(0, 10);
    expect(c.ghost[RESIDUAL]).toBeCloseTo(0, 10);
    const w = handCube({}, { WORLD: (s) => ({ ...s, value: s.value.map((v, i) => (i === END ? null : v)), missing: { [END]: [0, 1] } }) });
    const u = contributions(w, PERIODS, END, 3);
    expect(u.state).toBe("world_unread");
    expect(u.slots).toEqual([]);
    expect(u.largest).toBeNull();
  });
});

describe("volume and unit value — kilograms × dollars per kilogram, inside one category", () => {
  /** Skincare grows 20% in value; kilograms 10%; so $/kg +9.09…%. */
  function uvCube(over: { kgFactor?: number; unweighed?: number; zeroKg?: boolean } = {}) {
    const series = {} as BasisCube["series"];
    for (const key of ["WORLD", ...BLOCK_SLOTS] as SeriesKey[]) {
      const value = PERIODS.map((p) => (p >= "2026-01" ? 1.2 : 1) * MONTH);
      const kg = PERIODS.map((p, i) => (over.zeroKg && p >= "2026-01" ? 0 : (value[i] / 25) * (p >= "2026-01" ? (over.kgFactor ?? 1.1) / 1.2 : 1)));
      const s: CellSeries = { value, kg };
      if (over.unweighed != null) s.unweighed = { [END]: over.unweighed };
      series[key] = { skincare: s, functional: s, sheet_masks: s, makeup: s, other: s, total: s };
    }
    return { key: "all", label: "All cosmetics", note: "", inferred: false, buckets: [], series } as BasisCube;
  }

  it("splits value YoY exactly into kilograms and $/kg: (1+v) = (1+k)(1+p) to 1e-12", () => {
    const u = unitValueSplit(uvCube(), PERIODS, END, 3, "skincare");
    expect(u.state).toBe("ok");
    expect(u.rows.map((r) => r.key)).toEqual(["WORLD", ...BLOCK_SLOTS]);
    const w = u.rows[0];
    expect(w.v).toBeCloseTo(0.2, 12);
    expect(w.k).toBeCloseTo(0.1, 12);
    expect(w.p).toBeCloseTo(1.2 / 1.1 - 1, 12);
    expect(identityHolds(w)).toBe(true);
    for (const r of u.rows) expect(identityHolds(r, 1e-12), r.key).toBe(true);
    expect(UNIT_VALUE_BUCKETS).toEqual(["skincare", "functional", "sheet_masks"]);
  });

  it("no weight in either window → 'no unit value' (no_weight), the value change still shown", () => {
    const r = unitValueSplit(uvCube({ zeroKg: true }), PERIODS, END, 3, "skincare").rows[0];
    expect(r.why).toBe("no_weight");
    expect(r.v).toBeCloseTo(0.2, 12);
    expect(r.k).toBeNull();
    expect(r.p).toBeNull();
  });

  it("withholds $/kg when more than 0.5% of a window's value has no weight, and not at 0.5%", () => {
    const window = 3 * 1.2 * MONTH;
    const over = unitValueSplit(uvCube({ unweighed: window * 0.0051 }), PERIODS, END, 3, "skincare").rows[0];
    expect(over.why).toBe("weight_missing");
    expect(over.unweighedShare).toBeCloseTo(0.0051, 10);
    expect(over.p).toBeNull();
    expect(over.v).toBeCloseTo(0.2, 12);
    const at = unitValueSplit(uvCube({ unweighed: window * 0.005 }), PERIODS, END, 3, "skincare").rows[0];
    expect(at.why).toBeNull();
    expect(at.p).not.toBeNull();
  });

  it("has no Makeup, Other cosmetics or All-cosmetics path, and no other basis", () => {
    for (const b of ["makeup", "other", "total"] as const) {
      const u = unitValueSplit(uvCube(), PERIODS, END, 12, b);
      expect(u.state, b).toBe("not_offered");
      expect(u.rows).toEqual([]);
      expect(u.reason).toMatch(/customs lines/);
    }
    const hs = { ...uvCube(), key: "hs3304" } as BasisCube;
    expect(unitValueSplit(hs, PERIODS, END, 12, "skincare").state).toBe("basis");
  });

  it("says why there is no unit value on another basis in words true of that basis", () => {
    // HS 3304's Skincare and Functional & sun care are the very lines All cosmetics reads: the reason is the rule, not
    // product mix ("this basis pools lines whose $ per kg is mostly product mix" was false there). Its Makeup, and every
    // MFDS bucket, does pool more than two lines.
    expect(unitValueBasisReason("hs3304")).toBe(
      "Unit value is read on the All cosmetics basis only, in its buckets of one or two customs lines (Skincare, Functional & sun care, Sheet masks). " +
        "On HS 3304, Skincare and Functional & sun care hold the same customs lines as on All cosmetics — switch the Basis to All cosmetics to read them; " +
        "Makeup pools 9 customs lines, so its $ per kg moves mostly with the product mix.",
    );
    expect(unitValueBasisReason("mfds")).toBe(
      "Unit value is read on the All cosmetics basis only, in its buckets of one or two customs lines (Skincare, Functional & sun care, Sheet masks). " +
        "On the MFDS basis, Skincare (MFDS) pools 4 customs lines, Makeup 9 and Other cosmetics (MFDS) 20, so their $ per kg moves mostly with the product mix.",
    );
    for (const key of ["hs3304", "mfds"] as const) {
      const cube = { ...uvCube(), key } as BasisCube;
      const u = unitValueSplit(cube, PERIODS, END, 12, "skincare");
      expect(u.state).toBe("basis");
      expect(u.reason).toBe(unitValueBasisReason(key));
      expect(u.reason).not.toMatch(/this basis pools/);
    }
    // Every claim checks against the code lists: "the same customs lines" are the same lines; "pools n" is n > 2.
    const read = BASES.all.buckets.filter((b) => (UNIT_VALUE_BUCKETS as readonly string[]).includes(b.key));
    const same = (codes: string[]) => read.some((a) => a.codes.length === codes.length && a.codes.every((c) => codes.includes(c)));
    for (const b of BASES.hs3304.buckets) {
      if (b.key === "makeup") expect(b.codes.length).toBeGreaterThan(MAX_UNIT_VALUE_LINES);
      else expect(same(b.codes), b.key).toBe(true);
    }
    for (const b of BASES.mfds.buckets) {
      expect(same(b.codes), b.key).toBe(false);
      expect(b.codes.length, b.key).toBeGreaterThan(MAX_UNIT_VALUE_LINES);
      expect(unitValueBasisReason("mfds")).toContain(`${b.label}${b === BASES.mfds.buckets[0] ? " pools" : ""} ${b.codes.length}`);
    }
  });

  it("follows the fold's guards for the value change: unread, small base", () => {
    const c = uvCube();
    c.series.US.skincare = { ...c.series.US.skincare!, value: c.series.US.skincare!.value.map((v, i) => (i === END ? null : v)), missing: { [END]: [0, 1] } };
    const us = unitValueSplit(c, PERIODS, END, 3, "skincare").rows.find((r) => r.key === "US")!;
    expect(us.why).toBe("unread");
    expect(us.valueWhy).toBe("unread");
    expect(us.v).toBeNull();
    expect(us.missing).toEqual([0, 1]);
  });

  it("withholds sheet masks across the 2019-10 code split until both windows start on the settled line (Jan 2022), and reads them from then", () => {
    const cells = syntheticCells("2018-01", "2023-12", { month: {} });
    const p = buildTradePayload({ cells, runs: [], now: new Date("2024-01-20T00:00:00Z"), keyConfigured: true, source: "banked", windowMonths: 132, since: "2018-01" });
    const at = (x: Period) => p.periods.indexOf(x);
    // Both 12-month windows on the new line, but the earlier one starts before exporters had finished moving to it.
    expect(unitValueSplit(p.bases.all, p.periods, at("2021-09"), 12, "sheet_masks").rows[0].why).toBe("break");
    expect(unitValueSplit(p.bases.all, p.periods, at("2023-11"), 12, "sheet_masks").rows[0].why).toBe("break");
    const after = unitValueSplit(p.bases.all, p.periods, at("2023-12"), 12, "sheet_masks").rows[0];
    expect(after.why).toBeNull();
    expect(identityHolds(after)).toBe(true);
    // The 3-month window reads from 2023-03 (Jan–Mar 2023 against Jan–Mar 2022).
    expect(unitValueSplit(p.bases.all, p.periods, at("2020-12"), 3, "sheet_masks").rows[0].why).toBe("break");
    expect(unitValueSplit(p.bases.all, p.periods, at("2023-02"), 3, "sheet_masks").rows[0].why).toBe("break");
    expect(unitValueSplit(p.bases.all, p.periods, at("2023-03"), 3, "sheet_masks").rows[0].why).toBeNull();
    // The breadth count for Sheet masks starts there too; the total (both sides of the split) is unaffected.
    expect(breadthChartMonths(breadthSeries(p.bases.all, p.periods, "sheet_masks"))[0].period).toBe("2023-03");
    expect(breadthChartMonths(breadthSeries(p.bases.all, p.periods, "total"))[0].period).toBe("2019-03");
  });

  it("reads unit value only in buckets of at most two customs lines (the tab-wide $ per kg mode is gone)", () => {
    for (const b of BASES.all.buckets) expect((UNIT_VALUE_BUCKETS as readonly string[]).includes(b.key), b.key).toBe(b.codes.length <= MAX_UNIT_VALUE_LINES);
  });
});

describe("slots follow the declared regions", () => {
  it("are the eleven blocs in tradeRegions order, then Rest of world", () => {
    expect(BLOCK_SLOTS).toEqual([...REGIONS.map((r) => r.key), "ROW"]);
  });
});

describe("the contribution axis", () => {
  /** ExportsBreadth's ContributionBars: 46px kept each side that has a value, the rest is the scale. */
  const pxPerPp = (tw: number, lo: number, hi: number) => Math.max(0, tw - (lo < 0 ? 46 : 4) - (hi > 0 ? 46 : 4)) / Math.max(0.5, hi - lo);
  const clearAll = (t: number[], k: number) => t.every((x, i) => i === 0 || tickLabelsClear(t[i - 1], x, k));

  it("labels its ticks the board's way, and measures them by their own width", () => {
    expect([0, 5, -5, 2.5, -0.5, 10].map(contributionTickLabel)).toEqual(["0", "+5pp", "−5pp", "+2.5pp", "−0.5pp", "+10pp"]);
    // "0" and "+5pp" need (6.6 + 26.4) / 2 + 6 = 22.5px; "+7.5pp" and "+10pp" need (39.6 + 33) / 2 + 6 = 42.3px.
    expect(tickLabelsClear(0, 5, 22.5 / 5)).toBe(true);
    expect(tickLabelsClear(0, 5, 22 / 5)).toBe(false);
    expect(tickLabelsClear(7.5, 10, 42.3 / 2.5)).toBe(true);
    expect(tickLabelsClear(7.5, 10, 41 / 2.5)).toBe(false);
    expect(TICK_CHAR_PX * "+7.5pp".length).toBeCloseTo(39.6, 9);
    expect(TICK_GAP_PX).toBeGreaterThan(0);
  });

  it("spaces its pp ticks so no two labels touch at any width", () => {
    // Live at 1440: 0 to +11pp on five ticks put "+7.5pp" and "+10pp" 2px apart.
    expect(contributionTicks(0, 11.8, 15)).toEqual([0, 5, 10]);
    expect(contributionTicks(0, 11.8, 30)).toEqual([0, 2.5, 5, 7.5, 10]);
    // A wide card is not ruled every pp: at most five intervals (live, 12 months at 1024: −3pp to +6pp on ten ticks).
    expect(contributionTicks(-3.4, 6.4, 73)).toEqual([-2, 0, 2, 4, 6]);
    expect(contributionTicks(-3.2, 9.5, 12)).toEqual([0, 5]);
    expect(contributionTicks(-0.6, 0.9, 120)).toEqual([-0.5, 0, 0.5]);
    for (const k of [4, 9, 15, 22, 35, 60, 140])
      for (const [lo, hi] of [[0, 11.8], [-4, 24], [-0.7, 1.1], [-40, 60]] as const) {
        const t = contributionTicks(lo, hi, k);
        // A scale besides 0, always ("0" gives way where only it would fit: −0.7 to +1.1pp at 4px a pp reads "+1pp").
        expect(t.some((x) => x !== 0), `${k} ${lo}..${hi}: ${t}`).toBe(true);
        expect(clearAll(t, k), `${k} ${lo}..${hi}: ${t}`).toBe(true);
        expect(t.length, `${k} ${lo}..${hi}`).toBeLessThanOrEqual(6);
        for (const x of t) expect(x >= lo - 1e-9 && x <= hi + 1e-9, `${x} in ${lo}..${hi}`).toBe(true);
      }
  });

  it("keeps a scale tick besides 0 on a phone — the step that clears is never one that falls off the range", () => {
    // Live at 375, Sheet masks over 3 months: −4.1 to +8.2pp at 8.5px a pp read "0" alone (step 5 refused at 42.5px
    // under a 48px floor, step 10 off the range); Skincare over 12 months, −6.1 to +7.7pp at 7.6px, likewise.
    expect(contributionTicks(-4.1, 8.2, 8.5)).toEqual([0, 5]);
    expect(contributionTicks(-6.1, 7.7, 7.6)).toEqual([-5, 0, 5]);
    // Where no clean step clears and marks anything but 0, a step of 4 does: −4.8 to +4.8pp on a phone.
    expect(contributionTicks(-4.8, 4.8, pxPerPp(197, -4.8, 4.8))).toEqual([-4, 0, 4]);
    // …and never where a clean step works.
    expect(contributionTicks(0, 11.8, 15)).toEqual([0, 5, 10]);
    // Every range with a value at least half a pp out (the finest step), at the phone track (197px) and wider.
    let n = 0;
    for (const tw of [197, 260, 330, 520, 760, 1100])
      for (let lo = 0; lo >= -30; lo = Number((lo - 0.3).toFixed(1)))
        for (let hi = 0; hi <= 30; hi = Number((hi + 0.3).toFixed(1))) {
          const k = pxPerPp(tw, lo, hi);
          const t = contributionTicks(lo, hi, k);
          const at = `${tw}px ${lo}..${hi}: ${t.join(" ")}`;
          expect(clearAll(t, k), at).toBe(true);
          expect(t.length, at).toBeLessThanOrEqual(6);
          if (Math.max(-lo, hi) >= 0.5) {
            expect(t.length, at).toBeGreaterThanOrEqual(2);
            // From 375 up, 0 keeps its label: it gives way only where nothing else could be marked beside it.
            expect(t, at).toContain(0);
          }
          n++;
        }
    expect(n).toBeGreaterThan(10_000);
  });

  it("marks a scale on a 320px phone too, where '0' gives way to it — the zero rule is in every row", () => {
    // Live at 320 (a 142px track, about 50px of it for the bars): Skincare over 12 months and Sheet masks over
    // 3 months read "0" alone — "0" and "+5pp" need 22.5px and had 18 and 20.
    expect(contributionTicks(-6.1, 7.7, pxPerPp(142, -6.1, 7.7))).toEqual([-5, 5]);
    expect(contributionTicks(-4.1, 8.2, pxPerPp(142, -4.1, 8.2))).toEqual([5]);
    // Both sides of 0 where they clear, a step of 4 included; else the wider side alone.
    expect(contributionTicks(-4.8, 4.8, pxPerPp(142, -4.8, 4.8))).toEqual([-4, 4]);
    expect(contributionTicks(-15, 15, pxPerPp(142, -15, 15))).toEqual([10]);
    expect(contributionTicks(-9, 3, pxPerPp(142, -9, 3))).toEqual([-5]);
    // The same two cards a little wider keep their "0".
    expect(contributionTicks(-6.1, 7.7, pxPerPp(160, -6.1, 7.7))).toEqual([-5, 0, 5]);
    expect(contributionTicks(-4.1, 8.2, pxPerPp(160, -4.1, 8.2))).toEqual([0, 5]);
    // Below half a pp either way there is no clean tick to mark: "0" stays.
    expect(contributionTicks(-0.3, 0.4, pxPerPp(142, -0.3, 0.4))).toEqual([0]);
    let n = 0;
    for (const tw of [120, 142, 160, 175, 185])
      for (let lo = 0; lo >= -30; lo = Number((lo - 0.3).toFixed(1)))
        for (let hi = 0; hi <= 30; hi = Number((hi + 0.3).toFixed(1))) {
          const k = pxPerPp(tw, lo, hi);
          const t = contributionTicks(lo, hi, k);
          const at = `${tw}px ${lo}..${hi}: ${t.join(" ")}`;
          expect(clearAll(t, k), at).toBe(true);
          expect(t.length, at).toBeLessThanOrEqual(6);
          for (const x of t) expect(x >= lo - 1e-9 && x <= hi + 1e-9, at).toBe(true);
          if (Math.max(-lo, hi) >= 0.5) expect(t.some((x) => x !== 0), at).toBe(true);
          n++;
        }
    expect(n).toBeGreaterThan(10_000);
  });
});

describe("the unit-value axis", () => {
  /** What "never touch" means on screen: neighbours TICK_GAP_PX apart at TICK_CHAR_PX a character, all on the plot. */
  const clear = (pw: number) => {
    const l = unitAxisLabels(pw);
    return l.every((x, i) => x.left >= 0 && x.right <= pw && (i === 0 || x.left - l[i - 1].right >= TICK_GAP_PX - 1e-9));
  };

  it("labels the ticks the board's way", () => {
    expect(UNIT_AXIS.ticks.map(unitTickLabel)).toEqual(["−50%", "0", "+50%", "+100%", "+150%"]);
    expect(unitAxisX(0, 100)).toBeCloseTo(6 + (0.6 / 2.1) * 88, 9);
    // Clipped at the axis ends.
    expect(unitAxisX(9, 100)).toBe(unitAxisX(UNIT_AXIS.hi, 100));
  });

  it("keeps labels apart on a 320px phone: about 100px of plot reads '0  +100%', never '0 +50%100%'", () => {
    // Live at 320: '+50%' (x 158–182) ran into '+100%' (x 177–207) — the old rule kept the middle three below 260px.
    expect(unitAxisLabels(100).map((l) => l.text)).toEqual(["0", "+100%"]);
    expect(clear(100)).toBe(true);
    // The old set at that width: +50% and +100% overlap.
    const mid = (t: number) => ({ x: unitAxisX(t, 100), w: unitTickLabel(t).length * TICK_CHAR_PX });
    expect(mid(0.5).x + mid(0.5).w / 2).toBeGreaterThan(mid(1).x - mid(1).w / 2);
  });

  it("never lets two labels touch at any width, keeps 0 wherever it fits, and labels every tick on a wide plot", () => {
    let prev = 0;
    for (let pw = 12; pw <= 1200; pw++) {
      const l = unitAxisLabels(pw);
      expect(clear(pw), `${pw}px: ${l.map((x) => x.text).join(" ")}`).toBe(true);
      if (pw >= 40) expect(l.map((x) => x.t), `${pw}px`).toContain(0);
      // A wider plot never shows fewer labels.
      expect(l.length, `${pw}px`).toBeGreaterThanOrEqual(prev);
      prev = l.length;
    }
    expect(unitAxisLabels(600).map((l) => l.text)).toEqual(["−50%", "0", "+50%", "+100%", "+150%"]);
  });
});
