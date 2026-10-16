import { describe, expect, it } from "vitest";
import {
  BOLD_YOY,
  SAMPLE_BANNER,
  buildTradePayload,
  compare,
  comparePerKg,
  destinationSeries,
  gridAt,
  gridWindow,
  boardMonth,
  boardMonthOf,
  indexCells,
  mixShift,
  momBand,
  monthMetrics,
  movementOf,
  qtdAt,
  restOfWorldSeries,
  revisionAt,
  seasonal,
  shareAt,
  tilesFor,
  topDestinations,
  tradeStatus,
  viewPoints,
  windowSum,
  type CellSeries,
} from "../trade";
import { ALL_TRADE_CODES, COSMETICS_CODES, settledFrom } from "../tradeCodes";
import { periodRange, type Period } from "../tradePeriods";
import { NAMED_PARTNERS, REGIONS, WORLD, type Region } from "../tradeRegions";
import type { TradeCell, TradeRunRow } from "../tradeTypes";
import { SYNTHETIC_UNREAD, syntheticRuns, syntheticTradeCells, tradeFixtureEnabled } from "../fixtures/tradeSynthetic";

/**
 * The Exports fold. Layer 2 (transforms of one monthly series) is pinned with
 * hand-built series whose every number can be checked by hand; layer 1 (cells
 * → series, completeness, Rest of world, code splits) with hand-built cells.
 */

// ── A series with checkable numbers ─────────────────────────────────────────
// V(year, month) = $1mn × (year − 2023) × month, so 2024-03 is $3mn, 2025-03
// $6mn and 2026-03 $9mn: every 2026 month is +50% on 2025, and every 2025
// month +100% on 2024. Unit value is $20/kg in 2024, $25 in 2025, $30 in 2026.
const PERIODS = periodRange("2024-01", "2026-12");
function v(p: Period): number {
  const [y, m] = p.split("-").map(Number);
  return 1_000_000 * (y - 2023) * m;
}
function kgOf(p: Period): number {
  const y = Number(p.slice(0, 4));
  return v(p) / (20 + (y - 2024) * 5);
}
function series(through: Period = "2026-08", tweak: (p: Period, val: number) => number | null = (_, x) => x): CellSeries {
  const value = PERIODS.map((p) => (p <= through ? tweak(p, v(p)) : null));
  return { value, kg: PERIODS.map((p, i) => (value[i] == null ? null : kgOf(p))) };
}
const at = (p: Period) => PERIODS.indexOf(p);

describe("month transforms", () => {
  const s = series();
  const m = monthMetrics(s, PERIODS, at("2026-08"));

  it("gives value, kg and $/kg", () => {
    expect(m.value).toBe(24_000_000);
    expect(m.kg).toBeCloseTo(800_000);
    expect(m.perKg).toBeCloseTo(30);
  });

  it("computes MoM, YoY and YoY of the 3-month average", () => {
    expect(m.mom.pct).toBeCloseTo(24 / 21 - 1);
    expect(m.yoy.pct).toBeCloseTo(0.5);
    expect(m.yoy.prior).toBe(16_000_000);
    // (18 + 21 + 24) / (12 + 14 + 16)
    expect(m.yoy3mma.pct).toBeCloseTo(63 / 42 - 1);
    expect(m.perKgYoY).toBeCloseTo(30 / 25 - 1);
  });

  it("withholds a comparison whose prior window is off the axis", () => {
    const early = monthMetrics(s, PERIODS, at("2024-06"));
    expect(early.yoy.pct).toBeNull();
    expect(early.yoy.prior).toBeNull();
    expect(early.mom.pct).toBeCloseTo(6 / 5 - 1);
  });

  it("computes YTD, T12M and their YoY", () => {
    const t = tilesFor(s, PERIODS)!;
    expect(t.latest.period).toBe("2026-08");
    expect(t.ytd.months).toBe(8);
    expect(t.ytd.value).toBe(108_000_000); // 3 × (1 + … + 8)
    expect(t.ytd.pct).toBeCloseTo(0.5);
    // Sep-Dec 2025 (2 × 42) + Jan-Aug 2026 (108) against Sep-Dec 2024 (42) + Jan-Aug 2025 (72)
    expect(t.t12m.value).toBe(192_000_000);
    expect(t.t12m.pct).toBeCloseTo(192 / 114 - 1);
  });

  it("tracks the quarter to date against the same months last year, n of 3", () => {
    const q = qtdAt(s, PERIODS, at("2026-08"));
    expect(q.quarter).toBe("2026-Q3");
    expect(q.months).toBe(2);
    expect(q.of).toBe(3);
    expect(q.comparison.value).toBe(45_000_000); // Jul + Aug 2026
    expect(q.comparison.prior).toBe(30_000_000); // Jul + Aug 2025
    expect(q.comparison.pct).toBeCloseTo(0.5);
    expect(qtdAt(s, PERIODS, at("2026-07")).months).toBe(1);
    expect(qtdAt(s, PERIODS, at("2026-06")).months).toBe(3);
  });

  it("takes the tiles at the newest month shown, not the end of the axis", () => {
    const withGap = series("2026-08", (p, x) => (p === "2026-08" ? null : x));
    expect(tilesFor(withGap, PERIODS)!.latest.period).toBe("2026-07");
    expect(tilesFor({ value: PERIODS.map(() => null), kg: PERIODS.map(() => null) }, PERIODS)).toBeNull();
  });
});

describe("views, computed from monthly rows at read time", () => {
  const s = series();

  it("sums complete quarters, with QoQ and the same quarter a year earlier", () => {
    const q = viewPoints(s, PERIODS, "quarterly");
    const q2 = q.find((x) => x.key === "2026-Q2")!;
    expect(q2.complete).toBe(true);
    expect(q2.value).toBe(45_000_000); // 3 × (4 + 5 + 6)
    expect(q2.pop!.pct).toBeCloseTo(45 / 18 - 1); // QoQ vs Q1 2026
    expect(q2.yoy.pct).toBeCloseTo(0.5); // vs Q2 2025
    expect(q2.perKg).toBeCloseTo(30);
  });

  it("gives a closed quarter with a month not shown no value — a gap, never a short bar", () => {
    const q = viewPoints(s, PERIODS, "quarterly");
    const q3 = q.find((x) => x.key === "2026-Q3")!;
    expect(q3.complete).toBe(false);
    expect(q3.months).toBe(2);
    expect(q3.value).toBeNull();
    expect(q3.yoy.pct).toBeNull();
    // The axis runs to Dec 2026 with Sep-Dec unpublished; Q4 is not invented.
    expect(q.find((x) => x.key === "2026-Q4")?.value ?? null).toBeNull();
  });

  it("draws no point for the quarter or year still in progress at the axis end (no '2/3' slot)", () => {
    const toAug = PERIODS.slice(0, at("2026-08") + 1);
    expect(viewPoints(s, toAug, "quarterly").map((x) => x.key)).not.toContain("2026-Q3");
    expect(viewPoints(s, toAug, "quarterly").at(-1)!.key).toBe("2026-Q2");
    expect(viewPoints(s, toAug, "annual").map((x) => x.key)).not.toContain("2026");
  });

  it("sums complete years, and leaves a quarter that began before the axis out", () => {
    const a = viewPoints(s, PERIODS, "annual");
    const y2025 = a.find((x) => x.key === "2025")!;
    expect(y2025.value).toBe(156_000_000); // 2 × 78
    expect(y2025.yoy.pct).toBeCloseTo(1);
    expect(y2025.pop).toBeNull();
    const cut = viewPoints(series(), PERIODS.slice(1), "quarterly"); // axis starts Feb 2024
    expect(cut.some((x) => x.key === "2024-Q1")).toBe(false);
  });

  it("keeps one point per month in the monthly view", () => {
    const mv = viewPoints(s, PERIODS, "monthly");
    expect(mv).toHaveLength(PERIODS.length);
    expect(mv[at("2026-08")].pop!.pct).toBeCloseTo(24 / 21 - 1);
  });
});

describe("guards", () => {
  it("shows the value but no % when the prior base averages under $1mn a month", () => {
    const s: CellSeries = { value: [900_000, 2_000_000], kg: [1, 1] };
    const c = compare(s, ["2025-01", "2025-02"], 1, 1, 1);
    expect(c.value).toBe(2_000_000);
    expect(c.pct).toBeNull();
    expect(c.smallBase).toBe(true);
  });

  it("applies the guard to the monthly average of the base, so a quarter needs $3mn", () => {
    const p = periodRange("2025-01", "2025-06");
    const s: CellSeries = { value: [900_000, 900_000, 900_000, 1_000_000, 1_000_000, 1_000_000], kg: p.map(() => 1) };
    expect(compare(s, p, 5, 3, 3).smallBase).toBe(true); // Q1 base $2.7mn
    const ok: CellSeries = { value: [1_000_000, 1_000_000, 1_000_000, 2_000_000, 2_000_000, 2_000_000], kg: p.map(() => 1) };
    expect(compare(ok, p, 5, 3, 3).pct).toBeCloseTo(1);
  });

  it("marks a revision beyond 1% and $0.5mn of the first figure, and not one within either bar", () => {
    const p = periodRange("2026-01", "2026-03");
    const s: CellSeries = { value: [60_000_000, 60_000_000, 10_000_000], kg: [1, 1, 1], first: { 0: 59_000_000, 1: 59_500_000, 2: 9_800_000 } };
    expect(revisionAt(s, p, 0)!.pct).toBeCloseTo(60 / 59 - 1); // +1.7%, +$1mn
    expect(revisionAt(s, p, 1)).toBeNull(); // +0.84%: under 1%
    expect(revisionAt(s, p, 2)).toBeNull(); // +2.0% but +$0.2mn: under $0.5mn
    expect(revisionAt({ value: [5], kg: [1] }, ["2026-01"], 0)).toBeNull();
  });

  it("withholds a comparison that spans a definition break", () => {
    // A membership change (no settled year): withheld only across it.
    const p = periodRange("2019-01", "2020-12");
    const s: CellSeries = { value: p.map(() => 5_000_000), kg: p.map(() => 1), breaks: ["2019-07"] };
    const across = compare(s, p, p.indexOf("2020-03"), 1, 12);
    expect(across.broken).toBe(true);
    expect(across.pct).toBeNull();
    expect(compare(s, p, p.indexOf("2020-07"), 1, 12).pct).toBe(0); // both sides after the change
    // A 3-month window reaching back across it is broken too.
    expect(compare(s, p, p.indexOf("2020-08"), 3, 12).broken).toBe(true);
    expect(compare(s, p, p.indexOf("2020-09"), 3, 12).pct).toBe(0);
  });

  it("compares a series holding one side of the Oct 2019 sheet-mask split only once the earlier window starts on the settled line (Jan 2022), as the long run does", () => {
    expect(settledFrom("2019-10")).toBe("2022-01");
    expect(settledFrom("2002-01")).toBe("2002-01");
    expect(settledFrom("2019-07")).toBe("2019-07");
    const p = periodRange("2019-01", "2023-12");
    const s: CellSeries = { value: p.map(() => 5_000_000), kg: p.map(() => 1), breaks: ["2019-10"] };
    const yoy = (m: Period) => compare(s, p, p.indexOf(m), 1, 12);
    // Both months on the new line, but the earlier one before exporters had finished moving to it: withheld.
    expect(yoy("2020-10").broken).toBe(true);
    expect(yoy("2021-12").broken).toBe(true);
    expect(yoy("2022-12").broken).toBe(true);
    expect(yoy("2023-01").pct).toBe(0);
    // A month-on-month change inside the move is withheld too; one wholly before the split is not.
    expect(compare(s, p, p.indexOf("2021-03"), 1, 1).broken).toBe(true);
    expect(compare(s, p, p.indexOf("2022-02"), 1, 1).pct).toBe(0);
    expect(compare(s, p, p.indexOf("2019-09"), 1, 1).pct).toBe(0);
    // A 3-month YoY reads from Mar 2023: Jan–Mar 2023 against Jan–Mar 2022.
    expect(compare(s, p, p.indexOf("2023-02"), 3, 12).broken).toBe(true);
    expect(compare(s, p, p.indexOf("2023-03"), 3, 12).pct).toBe(0);
  });

  it("returns null $/kg without weight, and no $/kg change when the value change is withheld", () => {
    const p = periodRange("2025-01", "2026-01");
    const s: CellSeries = { value: p.map(() => 500_000), kg: p.map(() => 0) };
    expect(comparePerKg(s, p, 12, 1, 12)).toBeNull();
  });
});

describe("calendar shift", () => {
  it("flags September 2026 (Chuseok moved in) and offers the Sep-Oct combined YoY", () => {
    const s = series("2026-10");
    const sep = monthMetrics(s, PERIODS, at("2026-09"));
    expect(sep.shift?.festival).toBe("Chuseok");
    expect(sep.shift?.workdays).toBe(2);
    expect(sep.shift?.priorWorkdays).toBe(0);
    expect(sep.shift?.note).toMatch(/understated/);
    // (27 + 30) / (18 + 20)
    expect(sep.pairYoY!.pct).toBeCloseTo(57 / 38 - 1);
    const oct = monthMetrics(s, PERIODS, at("2026-10"));
    expect(oct.shift?.festival).toBe("Chuseok");
    expect(oct.shift?.note).toMatch(/flattered/);
  });

  it("leaves the combined YoY empty until the second month is published", () => {
    const sep = monthMetrics(series("2026-09"), PERIODS, at("2026-09"));
    expect(sep.shift).not.toBeNull();
    expect(sep.pairYoY?.pct ?? null).toBeNull();
  });

  it("does not flag an ordinary month", () => {
    expect(monthMetrics(series(), PERIODS, at("2026-06")).shift).toBeNull();
  });
});

describe("MoM band", () => {
  it("needs three prior years of the same month", () => {
    const p = periodRange("2020-01", "2026-08");
    const s: CellSeries = { value: p.map((_, i) => 5_000_000 + i * 100_000), kg: p.map(() => 1) };
    const b = momBand(s, p, p.indexOf("2026-08"))!;
    expect(b.n).toBe(5);
    expect(b.min).toBeLessThanOrEqual(b.max);
    expect(momBand(s, p, p.indexOf("2022-08"))).toBeNull(); // only 2 prior years with a July
  });
});

describe("seasonal overlay", () => {
  it("gives one Jan-Dec line per year, newest marked current", () => {
    const lines = seasonal(series(), PERIODS, 6);
    expect(lines.map((l) => l.year)).toEqual([2024, 2025, 2026]);
    expect(lines[2].current).toBe(true);
    expect(lines[2].values[7]).toBe(24_000_000);
    expect(lines[2].values[8]).toBeNull();
    expect(lines[0].values).toHaveLength(12);
  });
});

describe("grid movement", () => {
  it("tints by direction with a flat band, and bolds |YoY| ≥ 25%", () => {
    expect(movementOf(0.005)).toBe("flat");
    expect(movementOf(-0.02)).toBe("down");
    expect(movementOf(0.3)).toBe("up");
    expect(movementOf(null)).toBeNull();
    expect(BOLD_YOY).toBe(0.25);
  });
});

// ── Layer 1: cells → series ─────────────────────────────────────────────────

const GRID = periodRange("2019-01", "2020-12");

/** Cells for every named partner and World: `val(partner, hs10, period)`, or
 *  null to leave the cell unread. World is the sum of partners, plus `row` on
 *  line `rowCode` (skincare by default) — the Rest-of-world remainder. */
function cells(
  val: (partner: string, hs10: string, period: Period) => number | null,
  opts: { periods?: Period[]; row?: number; rowCode?: string; world?: (period: Period, hs10: string, named: number) => number | null } = {},
): TradeCell[] {
  const out: TradeCell[] = [];
  for (const period of opts.periods ?? GRID) {
    for (const hs10 of ALL_TRADE_CODES) {
      let named = 0;
      for (const partner of NAMED_PARTNERS) {
        const x = val(partner, hs10, period);
        if (x == null) continue;
        named += x;
        out.push({ partner, hs10, period, value: x, qty: x / 25, first: x, vintages: 1 });
      }
      const w = opts.world ? opts.world(period, hs10, named) : named + (hs10 === (opts.rowCode ?? "3304991000") ? (opts.row ?? 0) : 0);
      if (w != null) out.push({ partner: WORLD, hs10, period, value: w, qty: w / 25, first: w, vintages: 1 });
    }
  }
  return out;
}

describe("destination totals are shown only when every member was read", () => {
  const all = cells((p, c) => (c === "3304991000" ? (p === "US" ? 10_000_000 : 1_000_000) : 0), { row: 5_000_000 });

  it("sums a region and a single-country destination", () => {
    const payload = buildTradePayload({ cells: all, runs: [], now: new Date("2021-01-20T00:00:00Z"), keyConfigured: true, source: "banked" });
    const i = payload.periods.indexOf("2020-06");
    expect(payload.bases.all.series.US.total!.value[i]).toBe(10_000_000);
    expect(payload.bases.all.series.ASEAN.total!.value[i]).toBe(10_000_000);
    expect(payload.bases.all.series.EU27.skincare!.value[i]).toBe(27_000_000);
    // Rest of world = World − all 60 named countries = the 5mn left over.
    expect(payload.bases.all.series.ROW.total!.value[i]).toBe(5_000_000);
  });

  it("withholds a region with one member unread, says n of m, and leaves the others alone", () => {
    const holed = all.filter((c) => !(c.partner === "MY" && c.period === "2020-06" && c.hs10 === "3304991000"));
    const payload = buildTradePayload({ cells: holed, runs: [], now: new Date("2021-01-20T00:00:00Z"), keyConfigured: true, source: "banked" });
    const i = payload.periods.indexOf("2020-06");
    const asean = payload.bases.all.series.ASEAN;
    expect(asean.total!.value[i]).toBeNull();
    expect(asean.total!.missing![i]).toEqual([9, 10]);
    // Skincare needs Malaysia's skincare line; makeup does not.
    expect(asean.skincare!.value[i]).toBeNull();
    expect(asean.makeup!.value[i]).toBe(0);
    // Rest of world depends on every named member AND World.
    expect(payload.bases.all.series.ROW.total!.value[i]).toBeNull();
    expect(payload.bases.all.series.ROW.total!.missing![i]).toEqual([NAMED_PARTNERS.length, NAMED_PARTNERS.length + 1]);
    expect(payload.bases.all.series.US.total!.value[i]).toBe(10_000_000);
    expect(payload.bases.all.series.WORLD.total!.value[i]).not.toBeNull();
  });

  it("banks a zero as a zero: read with nothing shipped is not unread", () => {
    const payload = buildTradePayload({ cells: all, runs: [], now: new Date("2021-01-20T00:00:00Z"), keyConfigured: true, source: "banked" });
    const i = payload.periods.indexOf("2020-06");
    expect(payload.bases.all.series.US.makeup!.value[i]).toBe(0);
    expect(payload.bases.all.series.US.makeup!.missing?.[i]).toBeUndefined();
  });

  it("withholds Rest of world when World itself was not read, counting World as the missing member", () => {
    const noWorld = all.filter((c) => !(c.partner === WORLD && c.period === "2020-06" && c.hs10 === "3304991000"));
    const payload = buildTradePayload({ cells: noWorld, runs: [], now: new Date("2021-01-20T00:00:00Z"), keyConfigured: true, source: "banked" });
    const i = payload.periods.indexOf("2020-06");
    const row = payload.bases.all.series.ROW.total!;
    expect(row.value[i]).toBeNull();
    expect(row.missing?.[i]).toEqual([NAMED_PARTNERS.length, NAMED_PARTNERS.length + 1]);
    // The named destinations were all read and stand.
    expect(payload.bases.all.series.US.total!.value[i]).toBe(10_000_000);
  });

  it("withholds Rest of world with a note when named countries exceed World", () => {
    const bad = cells((p, c) => (c === "3304991000" && p === "US" ? 10_000_000 : 0), {
      world: (period, hs10, named) => (hs10 === "3304991000" && period === "2020-06" ? named - 1_000_000 : named),
    });
    const idx = indexCells(bad);
    const s = restOfWorldSeries(idx, GRID, COSMETICS_CODES);
    const i = GRID.indexOf("2020-06");
    expect(s.value[i]).toBeNull();
    expect(s.notes![i]).toMatch(/exceed World/);
    expect(s.value[i - 1]).toBe(0);
  });

  it("carries the first print where a cell was revised", () => {
    const revised = all.map((c) =>
      c.partner === "US" && c.hs10 === "3304991000" && c.period === "2020-06" ? { ...c, first: 9_000_000, vintages: 2 } : c,
    );
    const payload = buildTradePayload({ cells: revised, runs: [], now: new Date("2021-01-20T00:00:00Z"), keyConfigured: true, source: "banked" });
    const s = payload.bases.all.series.US.total!;
    const i = payload.periods.indexOf("2020-06");
    expect(s.first![i]).toBe(9_000_000);
    expect(revisionAt(s, payload.periods, i)!.pct).toBeCloseTo(10 / 9 - 1);
  });
});

describe("the sheet-mask split (3307904000 from 2019-10)", () => {
  const masks = cells((p, c) => (p === "US" && (c === "3307904000" || c === "3307909000") ? 2_000_000 : 0), { row: 0 });
  const payload = buildTradePayload({ cells: masks, runs: [], now: new Date("2021-01-20T00:00:00Z"), keyConfigured: true, source: "banked" });
  const i = (p: Period) => payload.periods.indexOf(p);

  it("leaves Sheet masks empty — not zero, not unread — before the line existed", () => {
    const s = payload.bases.all.series.US.sheet_masks!;
    expect(s.undefinedBefore).toBe("2019-10");
    expect(s.value[i("2019-06")]).toBeNull();
    expect(s.missing?.[i("2019-06")]).toBeUndefined();
    expect(s.value[i("2019-10")]).toBe(2_000_000);
  });

  it("withholds YoY across the split for both sides of it, but not for a basis holding both", () => {
    const at2020 = i("2020-03");
    expect(compare(payload.bases.all.series.US.other!, payload.periods, at2020, 1, 12).broken).toBe(true);
    expect(compare(payload.bases.all.series.US.sheet_masks!, payload.periods, at2020, 1, 12).pct).toBeNull();
    // MFDS skincare holds both lines: comparable across the split.
    expect(compare(payload.bases.mfds.series.US.skincare!, payload.periods, at2020, 1, 12).broken).toBe(false);
    expect(compare(payload.bases.all.series.US.total!, payload.periods, at2020, 1, 12).broken).toBe(false);
  });

  it("marks the grid cell as not defined for a window before the line existed", () => {
    const w = { end: i("2019-06"), len: 1, label: "Jun 2019" };
    const cell = gridAt(payload.bases.all, payload.periods, w).find((c) => c.destination === "US" && c.bucket === "sheet_masks")!;
    expect(cell.notDefined).toBe(true);
    expect(cell.value).toBeNull();
  });
});

describe("dated membership", () => {
  it("counts a member only from its since month, and withholds YoY across the change", () => {
    const region: Region = {
      key: "ASEAN",
      label: "Test bloc",
      members: [{ iso2: "US", name: "A" }, { iso2: "JP", name: "B", since: "2020-01" }],
    };
    const c = cells((p, code) => (code === "3304991000" && (p === "US" || p === "JP") ? 3_000_000 : 0));
    const s = destinationSeries(indexCells(c), GRID, COSMETICS_CODES, (p) => (p >= "2020-01" ? ["US", "JP"] : ["US"]), ["2020-01"]);
    expect(s.value[GRID.indexOf("2019-12")]).toBe(3_000_000);
    expect(s.value[GRID.indexOf("2020-01")]).toBe(6_000_000);
    expect(compare(s, GRID, GRID.indexOf("2020-06"), 1, 12).broken).toBe(true);
    expect(region.members[1].since).toBe("2020-01");
  });

  it("holds every declared region at a fixed composition today, so no series carries a membership break", () => {
    for (const r of REGIONS) for (const m of r.members) expect(m.since ?? m.until ?? null, `${r.key} ${m.iso2}`).toBeNull();
  });
});

describe("shares, mix shift and the grid", () => {
  const p24 = periodRange("2024-01", "2026-08");
  const c = cells((p, code, period) => {
    if (code !== "3304991000") return 0;
    const y = Number(period.slice(0, 4)) - 2023;
    if (p === "US") return 4_000_000 * y; // grows
    if (p === "CN") return 12_000_000 / y; // shrinks
    return 0;
  }, { periods: p24, row: 4_000_000 });
  const payload = buildTradePayload({ cells: c, runs: [], now: new Date("2026-09-29T00:00:00Z"), keyConfigured: true, source: "banked" });
  const cube = payload.bases.all;
  const last = payload.periods.indexOf("2026-08");

  it("computes a trailing-12-month share of World and its change in pp", () => {
    const sh = shareAt(cube.series.US.total!, cube.series.WORLD.total!, last);
    // Sep-Dec 2025 at 8 of 8+6+4=18, Jan-Aug 2026 at 12 of 12+4+4=20
    const us = 4 * 8 + 8 * 12;
    const world = 4 * 18 + 8 * 20;
    expect(sh.share).toBeCloseTo(us / world);
    expect(sh.pp).not.toBeNull();
    expect(sh.pp!).toBeGreaterThan(0);
  });

  it("gives mix-shift shares that sum to one across the destinations and Rest of world", () => {
    const mix = mixShift(cube, payload.periods);
    const total = mix.reduce((a, m) => a + (m.share[last] ?? 0), 0);
    expect(total).toBeCloseTo(1);
    expect(mix.map((m) => m.key)).not.toContain("WORLD");
  });

  it("leaves out a destination the payload does not carry — a cached response from before it was added — instead of throwing", () => {
    // The Australia release: a response cached before it, without series.AU, met page code that lists AU.
    const { AU: _au, ...series } = cube.series;
    const older = { ...cube, series: series as typeof cube.series };
    const mix = mixShift(older, payload.periods);
    expect(mix.map((m) => m.key)).toEqual(mixShift(cube, payload.periods).map((m) => m.key).filter((k) => k !== "AU"));
    for (const m of mix) expect(m.share).toEqual(mixShift(cube, payload.periods).find((x) => x.key === m.key)!.share);
    // No World, no shares at all.
    const { WORLD: _w, ...noWorld } = cube.series;
    expect(mixShift({ ...cube, series: noWorld as typeof cube.series }, payload.periods)).toEqual([]);
  });

  it("builds destination × bucket cells with value and YoY together", () => {
    const w = gridWindow(cube.series.WORLD.total!, payload.periods, "monthly")!;
    expect(w.label).toBe("Aug 2026");
    const grid = gridAt(cube, payload.periods, w);
    const us = grid.find((x) => x.destination === "US" && x.bucket === "skincare")!;
    expect(us.value).toBe(12_000_000);
    expect(us.yoy.pct).toBeCloseTo(0.5);
    expect(us.movement).toBe("up");
    expect(us.bold).toBe(true);
    const cn = grid.find((x) => x.destination === "CN" && x.bucket === "total")!;
    expect(cn.movement).toBe("down");
    const usMakeup = grid.find((x) => x.destination === "US" && x.bucket === "makeup")!;
    expect(usMakeup.value).toBe(0);
    expect(usMakeup.yoy.smallBase).toBe(true);
    expect(usMakeup.movement).toBeNull();
  });

  it("picks the newest COMPLETE quarter and year for the grid, and YTD on request", () => {
    expect(gridWindow(cube.series.WORLD.total!, payload.periods, "quarterly")!.label).toBe("2026-Q2");
    expect(gridWindow(cube.series.WORLD.total!, payload.periods, "annual")!.label).toBe("2025");
    const ytd = gridWindow(cube.series.WORLD.total!, payload.periods, "ytd")!;
    expect(ytd.len).toBe(8);
  });
});

describe("home beauty devices", () => {
  it("is a separate panel: never inside a cosmetics total, and ranked by country", () => {
    const c = cells((p, code) => (code === "8543702020" ? (p === "US" ? 3_000_000 : p === "JP" ? 2_000_000 : 0) : 0), {
      periods: periodRange("2024-01", "2025-12"),
      row: 1_000_000,
      rowCode: "8543702020",
    });
    const payload = buildTradePayload({ cells: c, runs: [], now: new Date("2026-01-20T00:00:00Z"), keyConfigured: true, source: "banked" });
    const last = payload.periods.length - 1;
    expect(payload.bases.all.series.WORLD.total!.value[last]).toBe(0);
    expect(payload.devices.series.WORLD.value[last]).toBe(6_000_000);
    const top = topDestinations(payload.devices, payload.periods, last);
    expect(top.ranked.map((d) => d.iso2)).toEqual(["US", "JP"]);
    expect(top.ranked[0].comparison.value).toBe(36_000_000);
    expect(top.ranked[0].share).toBeCloseTo(0.5);
    expect(top.unread).toEqual([]);
    expect(payload.devices.excluded).toMatch(/8509\.80/);
  });

  // The United States is the largest device buyer here; its newest month is
  // the one a multi-run cycle has not reached yet.
  const devCells = cells((p, code) => (code === "8543702020" ? (p === "US" ? 3_000_000 : p === "JP" ? 2_000_000 : p === "CN" ? 1_500_000 : 0) : 0), {
    periods: periodRange("2024-01", "2025-12"),
    row: 1_000_000,
    rowCode: "8543702020",
  });
  const now = new Date("2026-01-20T00:00:00Z");

  it("returns a country with a month of the window not read apart from the ranking (the panel then leaves the table out)", () => {
    // An OLDER month: the newest month is the board month, read in full.
    const holed = devCells.filter((c) => !(c.partner === "US" && c.hs10 === "8543702020" && c.period === "2025-06"));
    const payload = buildTradePayload({ cells: holed, runs: [], now, keyConfigured: true, source: "banked" });
    const last = payload.periods.indexOf("2025-12");
    expect(last).toBe(payload.periods.length - 1);
    expect(payload.devices.series.WORLD.value[last]).toBe(7_500_000);
    const top = topDestinations(payload.devices, payload.periods, last);
    expect(top.ranked.map((d) => d.iso2)).toEqual(["JP", "CN"]);
    expect(top.unread).toEqual([{ iso2: "US", name: "United States", months: ["2025-06"] }]);
  });

  it("ends the axis at the board month: a newest month with a partner not read is not on the board", () => {
    const holed = devCells.filter((c) => !(c.partner === "US" && c.hs10 === "8543702020" && c.period === "2025-12"));
    expect(boardMonthOf(holed)).toBe("2025-11");
    const payload = buildTradePayload({ cells: holed, runs: [], now, keyConfigured: true, source: "banked" });
    expect(payload.periods.at(-1)).toBe("2025-11");
    expect(payload.status.latestBanked).toBe("2025-11");
    expect(payload.status.header).toMatch(/through Nov 2025/);
    // The cosmetics lines count too, not only the device line: a partner missing one cosmetics cell holds the month back.
    const holed2 = devCells.filter((c) => !(c.partner === "JP" && c.hs10 === COSMETICS_CODES[0] && c.period === "2025-12"));
    expect(boardMonth(indexCells(holed2))).toBe("2025-11");
  });

  it("ranks a country whose year-earlier window had an unread month, and says why it has no YoY", () => {
    const holed = devCells.filter((c) => !(c.partner === "JP" && c.hs10 === "8543702020" && c.period === "2024-06"));
    const payload = buildTradePayload({ cells: holed, runs: [], now, keyConfigured: true, source: "banked" });
    const last = payload.periods.indexOf("2025-12");
    const jp = topDestinations(payload.devices, payload.periods, last).ranked.find((d) => d.iso2 === "JP")!;
    expect(jp.comparison.value).toBe(24_000_000);
    expect(jp.comparison.pct).toBeNull();
    expect(jp.priorUnread).toBe(true);
    const us = topDestinations(payload.devices, payload.periods, last).ranked.find((d) => d.iso2 === "US")!;
    expect(us.priorUnread).toBe(false);
  });
});

// ── Status ──────────────────────────────────────────────────────────────────

const NOW = new Date("2026-09-29T03:00:00Z"); // 12:00 KST, 29 Sep → Aug 2026 is due
function run(over: Partial<TradeRunRow>): TradeRunRow {
  return {
    ranAt: "2026-09-29T01:10:00.000Z", status: "ok", expectedPeriod: "2026-08", newestPeriod: "2026-08",
    requested: 10, ok: 10, failed: 0, failedKeys: [], inserted: 5, note: null, ...over,
  };
}

describe("feed status", () => {
  it("says the feed is not connected until the key exists", () => {
    const s = tradeStatus({ latestBanked: null, runs: [], now: NOW, keyConfigured: false, source: "banked" });
    expect(s.state).toBe("not_connected");
    expect(s.message).toBe("Export feed not connected yet — waiting for the data.go.kr key.");
    expect(s.expectedLatest).toBe("2026-08");
  });

  it("says nothing is banked yet once the key exists, and names a failed first attempt", () => {
    expect(tradeStatus({ latestBanked: null, runs: [], now: NOW, keyConfigured: true, source: "banked" }).state).toBe("empty");
    const failed = tradeStatus({ latestBanked: null, runs: [run({ status: "error", note: "publication probe failed (auth)" })], now: NOW, keyConfigured: true, source: "banked" });
    expect(failed.state).toBe("fetch_failed");
    expect(failed.message).toMatch(/probe failed/);
  });

  it("is current when the expected month is banked, with the header the tab shows", () => {
    const s = tradeStatus({ latestBanked: "2026-08", runs: [run({})], now: NOW, keyConfigured: true, source: "banked" });
    expect(s.state).toBe("current");
    expect(s.header).toBe("Korea Customs · FOB USD · monthly · through Aug 2026 · next ≈ 15 Oct");
  });

  it("tells 'not yet published' apart from 'fetch failed'", () => {
    const early = new Date("2026-09-15T03:00:00Z");
    const waiting = tradeStatus({ latestBanked: "2026-07", runs: [run({ newestPeriod: "2026-07" })], now: early, keyConfigured: true, source: "banked" });
    expect(waiting.state).toBe("awaiting_release");
    expect(waiting.message).toBe("Aug 2026 not yet published by Korea Customs (checked 29 Sep 10:10 KST).");
    expect(waiting.header).toMatch(/Aug due ≈ 15 Sep$/);
    const failed = tradeStatus({ latestBanked: "2026-07", runs: [run({ status: "error", newestPeriod: null, note: "timeout" })], now: early, keyConfigured: true, source: "banked" });
    expect(failed.state).toBe("fetch_failed");
    expect(failed.message).toMatch(/^Aug 2026 check failed \(29 Sep 10:10 KST\): timeout/);
  });

  it("says published-but-partial, and stale when nobody has checked since the month fell due", () => {
    const partial = tradeStatus({ latestBanked: "2026-07", runs: [run({ status: "partial", ok: 6, failed: 1 })], now: NOW, keyConfigured: true, source: "banked" });
    expect(partial.state).toBe("partial");
    expect(partial.message).toMatch(/1 failed, 3 left/);
    const stale = tradeStatus({ latestBanked: "2026-07", runs: [run({ expectedPeriod: "2026-07" })], now: NOW, keyConfigured: true, source: "banked" });
    expect(stale.state).toBe("stale");
    expect(stale.message).toBe("Aug 2026 was due ≈ 15 Sep and has not been checked since.");
  });

  it("is partial, not current, while World is in but a run for the month left destinations to read", () => {
    const partial = tradeStatus({
      latestBanked: "2026-08",
      runs: [run({ status: "partial", requested: 4_080, ok: 1_400, failed: 2 })],
      now: NOW,
      keyConfigured: true,
      source: "banked",
    });
    expect(partial.state).toBe("partial");
    expect(partial.message).toBe("Aug 2026 is read for every destination; the last run left calls for the next one (last run 29 Sep 10:10 KST: 2 failed, 2678 left for the next run).");
    // The next run finished the cycle.
    expect(tradeStatus({ latestBanked: "2026-08", runs: [run({ status: "ok" })], now: NOW, keyConfigured: true, source: "banked" }).state).toBe("current");
    // A partial run for an OLDER expected month says nothing about this one.
    expect(tradeStatus({ latestBanked: "2026-08", runs: [run({ status: "partial", expectedPeriod: "2026-07" })], now: NOW, keyConfigured: true, source: "banked" }).state).toBe("current");
  });

  it("reads the newest run of the monthly cycle, never a history fill's run row (no expected month)", () => {
    const history = run({ ranAt: "2026-09-29T05:00:00.000Z", status: "partial", expectedPeriod: null, note: "backfill · history window Jan 2002–Dec 2012" });
    // The cron checked Aug this morning and found it partial; a history run after it does not hide that.
    const partial = tradeStatus({ latestBanked: "2026-07", runs: [history, run({ status: "partial", ok: 6, failed: 1 })], now: NOW, keyConfigured: true, source: "banked" });
    expect(partial.state).toBe("partial");
    expect(partial.lastRun?.expectedPeriod).toBe("2026-08");
    // Nor does a capped history run make a complete board read as partial.
    expect(tradeStatus({ latestBanked: "2026-08", runs: [history, run({})], now: NOW, keyConfigured: true, source: "banked" }).state).toBe("current");
    expect(tradeStatus({ latestBanked: "2026-08", runs: [history], now: NOW, keyConfigured: true, source: "banked" }).state).toBe("current");
  });

  it("is neutral on release morning until the first scheduled check has had time to run, then stale", () => {
    const before = tradeStatus({ latestBanked: "2026-07", runs: [run({ expectedPeriod: "2026-07" })], now: new Date("2026-09-15T00:30:00Z"), keyConfigured: true, source: "banked" });
    expect(before.state).toBe("awaiting_release"); // 09:30 KST on the 15th
    expect(before.message).toBe("Aug 2026 due ≈ 15 Sep; the first scheduled check is at 10:10 KST that day.");
    const grace = tradeStatus({ latestBanked: "2026-07", runs: [run({ expectedPeriod: "2026-07" })], now: new Date("2026-09-15T02:00:00Z"), keyConfigured: true, source: "banked" });
    expect(grace.state).toBe("awaiting_release"); // 11:00 KST
    const after = tradeStatus({ latestBanked: "2026-07", runs: [run({ expectedPeriod: "2026-07" })], now: new Date("2026-09-15T02:20:00Z"), keyConfigured: true, source: "banked" });
    expect(after.state).toBe("stale"); // 11:20 KST, past 10:10 + an hour, and no row
  });

  it("says a banked feed whose key went missing is not connected, and that the due month will not arrive", () => {
    const s = tradeStatus({ latestBanked: "2026-06", runs: [run({ expectedPeriod: "2026-07" })], now: NOW, keyConfigured: false, source: "banked" });
    expect(s.state).toBe("not_connected");
    expect(s.message).toBe("Through Jun 2026; the export feed is not connected (no data.go.kr key), so Aug 2026 will not arrive.");
    expect(s.header).toMatch(/through Jun 2026/);
  });

  it("labels the fixture as sample data whatever else is true", () => {
    const s = tradeStatus({ latestBanked: "2026-08", runs: [], now: NOW, keyConfigured: false, source: "fixture" });
    expect(s.state).toBe("fixture");
    expect(s.message).toContain(SAMPLE_BANNER);
  });
});

// ── The synthetic fixture through the whole fold ────────────────────────────

describe("synthetic fixture", () => {
  const through = "2026-08";
  const fx = syntheticTradeCells({ through });
  const payload = buildTradePayload({ cells: fx, runs: syntheticRuns(through), now: NOW, keyConfigured: false, source: "fixture" });
  const last = payload.periods.length - 1;

  it("is deterministic", () => {
    expect(syntheticTradeCells({ through })).toEqual(fx);
  });

  it("carries the banner, and only the fixture does", () => {
    expect(payload.banner).toBe(SAMPLE_BANNER);
    expect(payload.status.state).toBe("fixture");
    const banked = buildTradePayload({ cells: fx, runs: [], now: NOW, keyConfigured: true, source: "banked" });
    expect(banked.banner).toBeNull();
  });

  it("ends at the board month — its own end, every member read — with Malaysia's older hole a blank, not a stop", () => {
    expect(fx.some((c) => c.partner === SYNTHETIC_UNREAD.partner && c.period === "2026-05")).toBe(false);
    expect(boardMonthOf(fx)).toBe("2026-08");
    expect(payload.periods.at(-1)).toBe("2026-08");
    // Every destination is complete at the board month; ASEAN (Malaysia's bloc) has no value in May.
    for (const k of ["WORLD", "ASEAN", "ROW", "US"] as const) expect(payload.bases.all.series[k].total!.value[last]).not.toBeNull();
    expect(payload.bases.all.series.ASEAN.total!.value[payload.periods.indexOf("2026-05")]).toBeNull();
    // With Malaysia's newest month unread instead, the board stops a month earlier.
    expect(boardMonthOf(fx.filter((c) => !(c.partner === "MY" && c.period === through)))).toBe("2026-07");
  });

  it("exercises a revision and a full set of tiles", () => {
    const us = payload.bases.all.series.US.skincare!;
    // Revised two months before the fixture's end (the board month).
    expect(revisionAt(us, payload.periods, last - 2)).not.toBeNull();
    for (const b of ["all", "hs3304", "mfds"] as const) {
      const t = payload.tiles[b]!;
      expect(t.latest.period).toBe("2026-08");
      expect(t.latest.yoy.pct).not.toBeNull();
      expect(t.qtd.months).toBe(2);
    }
  });

  it("has no negative values", () => {
    expect(fx.every((c) => c.value >= 0 && c.qty >= 0)).toBe(true);
  });

  it("keeps the payload a size the edge can hold comfortably", () => {
    expect(JSON.stringify(payload).length).toBeLessThan(1_500_000);
  });

  it("is enabled only by the flag, and never in production", () => {
    expect(tradeFixtureEnabled({ KB_TRADE_FIXTURE: "1", NODE_ENV: "development" })).toBe(true);
    expect(tradeFixtureEnabled({ KB_TRADE_FIXTURE: "1", NODE_ENV: "production" })).toBe(false);
    expect(tradeFixtureEnabled({ KB_TRADE_FIXTURE: "1", NODE_ENV: "development", VERCEL_ENV: "production" })).toBe(false);
    expect(tradeFixtureEnabled({ NODE_ENV: "development" })).toBe(false);
  });
});

describe("window sums", () => {
  it("report the worst member coverage inside the window", () => {
    const s: CellSeries = { value: [1, null, 3], kg: [1, null, 1], missing: { 1: [8, 10] } };
    const w = windowSum(s, 2, 3);
    expect(w.value).toBeNull();
    expect(w.months).toBe(2);
    expect(w.missing).toEqual([8, 10]);
  });
});

// ── Value shipped with no weight (Release 2: the unit-value guard's input) ──

describe("unweighed value — dollars with no kilograms behind them", () => {
  /** Every partner ships $1mn of skincare a month with weight; `noKg` partners report the value with kg = 0. */
  function weighed(noKg: (partner: string, period: Period) => boolean, row = 5_000_000): TradeCell[] {
    return cells((p, c) => (c === "3304991000" ? 1_000_000 : 0), { row }).map((c) =>
      c.hs10 === "3304991000" && c.value > 0 && noKg(c.partner, c.period) ? { ...c, qty: 0 } : c,
    );
  }
  // The payload's axis runs DEFAULT_WINDOW_MONTHS back from the newest cell,
  // so index by the payload's own periods, not GRID's.
  const AXIS = periodRange("2014-01", "2020-12");
  const i = AXIS.indexOf("2020-06");

  it("sums the value of a destination's member cells reported with kg = 0, sparse by month", () => {
    const payload = buildTradePayload({
      cells: weighed((p, per) => (p === "MY" || p === "SG") && per === "2020-06"),
      runs: [],
      now: new Date("2021-01-20T00:00:00Z"),
      keyConfigured: true,
      source: "banked",
    });
    expect(payload.periods).toEqual(AXIS);
    const asean = payload.bases.all.series.ASEAN.skincare!;
    expect(asean.unweighed![i]).toBe(2_000_000);
    expect(asean.unweighed![i - 1]).toBeUndefined();
    // A destination with every weight reported carries no map at all.
    expect(payload.bases.all.series.US.skincare!.unweighed).toBeUndefined();
    // Makeup is zero everywhere: a zero shipment is not "value without weight".
    expect(payload.bases.all.series.ASEAN.makeup!.unweighed).toBeUndefined();
  });

  it("gives Rest of world an upper bound: World's unweighed plus every named member's, capped at its own value", () => {
    // Malaysia's weight missing: the remainder's kilograms are overstated by
    // Malaysia's true weight, so the bound charges Malaysia's dollars to it.
    const my = buildTradePayload({ cells: weighed((p, per) => p === "MY" && per === "2020-06"), runs: [], now: new Date("2021-01-20T00:00:00Z"), keyConfigured: true, source: "banked" });
    expect(my.bases.all.series.ROW.skincare!.value[i]).toBe(5_000_000);
    expect(my.bases.all.series.ROW.skincare!.unweighed![i]).toBe(1_000_000);
    // Capped at the remainder's own value: two weightless members ($2mn) against a $0.5mn remainder.
    const cap = buildTradePayload({
      cells: weighed((p, per) => (p === "MY" || p === "SG") && per === "2020-06", 500_000),
      runs: [],
      now: new Date("2021-01-20T00:00:00Z"),
      keyConfigured: true,
      source: "banked",
    });
    expect(cap.bases.all.series.ROW.skincare!.unweighed![i]).toBe(500_000);
    // World's own cell weightless: World carries all of it, and the remainder's
    // kilograms go negative — the existing "datasets disagree" rule withholds the
    // month, so the guard never sees it.
    const w = buildTradePayload({ cells: weighed((p, per) => p === WORLD && per === "2020-06"), runs: [], now: new Date("2021-01-20T00:00:00Z"), keyConfigured: true, source: "banked" });
    expect(w.bases.all.series.WORLD.skincare!.unweighed![i]).toBe(NAMED_PARTNERS.length * 1_000_000 + 5_000_000);
    expect(w.bases.all.series.ROW.skincare!.value[i]).toBeNull();
    expect(w.bases.all.series.ROW.skincare!.notes![i]).toMatch(/exceed World/);
  });

  it("is carried by windowSum, and null with the value", () => {
    const s: CellSeries = { value: [10, 20, 30], kg: [1, 2, 3], unweighed: { 1: 4 } };
    expect(windowSum(s, 2, 3).unweighed).toBe(4);
    expect(windowSum(s, 0, 1).unweighed).toBe(0);
    expect(windowSum({ ...s, value: [10, null, 30] }, 2, 3).unweighed).toBeNull();
  });

  it("leaves every value, weight and tile figure unchanged (regression)", () => {
    const base = cells((p, c) => (c === "3304991000" ? 1_000_000 : 0), { row: 5_000_000 });
    const before = buildTradePayload({ cells: base, runs: [], now: new Date("2021-01-20T00:00:00Z"), keyConfigured: true, source: "banked" });
    const after = buildTradePayload({ cells: weighed((p, per) => p === "MY" && per === "2020-06"), runs: [], now: new Date("2021-01-20T00:00:00Z"), keyConfigured: true, source: "banked" });
    for (const key of ["WORLD", "US", "ASEAN", "ROW"] as const) {
      const a = before.bases.all.series[key].total!;
      const b = after.bases.all.series[key].total!;
      expect(b.value, key).toEqual(a.value);
      // Only Malaysia's June kilograms are gone, and only where Malaysia is summed.
      if (key === "ASEAN") expect(b.kg[i]).toBe(a.kg[i]! - 1_000_000 / 25);
      else if (key === "ROW") expect(b.kg[i]).toBe(a.kg[i]! + 1_000_000 / 25);
      else expect(b.kg, key).toEqual(a.kg);
    }
    expect(after.tiles.all!.latest.value).toBe(before.tiles.all!.latest.value);
    expect(after.tiles.all!.t12m.pct).toBe(before.tiles.all!.t12m.pct);
    // A payload with every weight reported carries no unweighed map anywhere.
    const anyMap = Object.values(before.bases.all.series).some((row) => Object.values(row).some((s) => s?.unweighed));
    expect(anyMap).toBe(false);
  });
});
