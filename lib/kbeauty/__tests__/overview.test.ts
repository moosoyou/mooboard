import { describe, expect, it } from "vitest";
import { mixCell } from "../companiesView";
import { COMPANY_DRIVERS } from "../companyDrivers";
import { buildCompaniesPayload, marketContext, spanKey } from "../companyFold";
import { PERIOD_IDS, type EquityIndexResult } from "../equityIndex";
import { BARE_TOLERANCE, WINDOW_OK_DAYS } from "../history";
import {
  CROSS_MARKETS,
  DEFAULT_WINDOW_DAYS,
  FLAT_SLOTS,
  SESSION_GAP_MS,
  SHELF_LOOKBACK_DAYS,
  SHELF_WINDOW_DAYS,
  VISIT_KEY,
  agreement,
  brandsRead,
  capturesSince,
  combineDirections,
  companiesRead,
  crossCheck,
  demandRead,
  exportsDirection,
  kstIsoDate,
  noStorageWindow,
  openVisit,
  parseVisit,
  recentMonths,
  regionRead,
  returnSince,
  shelfChange,
  shelfDirection,
  shelfMarkets,
  shelfSeenThrough,
  snapshotOf,
  sparkPaths,
  stocksRead,
  withSnapshot,
  largestOwner,
  ownerShares,
  shelfWindows,
  snapBreadth,
  topOwnerAsOf,
  type Direction,
  type VisitRecord,
} from "../overview";
import { L, ledgerOf, type Place } from "./shelfFixtures";
import { syntheticCells as cellsFor } from "./companyFixtures";
import { buildTradePayload } from "../trade";
import type { ShelfCapture } from "../shelf";
import { FLAT_YOY } from "../trade";
import { GERMANY_UNREAD, calendarOf, companiesPayload, cube, days, ledger, shelfRead } from "./overviewFixtures";
import { H1_25, H1_26, fxAt, line, syntheticCells, testDriver } from "./companyFixtures";

// ─── Shelf: the 30-day change ───────────────────────────────────────────────

describe("the shelf's 30-day change", () => {
  const LAST = "2026-10-01";
  // 20 slots a day to 1 Sep, 15 after: the two windows are 26 Aug – 1 Sep and 25 Sep – 1 Oct.
  const base = days("2026-07-26", LAST, (d) => (d <= "2026-09-01" ? 20 : 15), () => 2);
  const cal = (ds = base, breaks = []) => calendarOf("US", "2026-07-26", LAST, ds, breaks);

  it("compares the 7-day mean to the newest read day with the 7 days ending 30 days earlier", () => {
    const c = shelfChange(base, cal());
    expect(c.delta).toBe(-5);
    expect(c.why).toBeNull();
    expect(c.caution).toBe(false);
    expect(c.now).toMatchObject({ from: "2026-09-25", to: LAST, days: SHELF_WINDOW_DAYS, k: 15, bare: 2 });
    expect(c.then).toMatchObject({ from: "2026-08-26", to: "2026-09-01", days: SHELF_WINDOW_DAYS, k: 20 });
    expect(SHELF_LOOKBACK_DAYS).toBe(30);
  });

  it("averages only the days read — a failed day is a gap, never a zero", () => {
    const gappy = base.filter((d) => d.date !== "2026-09-30" && d.date !== "2026-08-30");
    const c = shelfChange(gappy, cal(gappy));
    expect(c.now.days).toBe(6);
    expect(c.then.days).toBe(6);
    expect(c.delta).toBe(-5);
  });

  it("is not a change for a market collected for less than the lookback — neutral, a standing fact", () => {
    const c = shelfChange(base, cal(), "2026-09-20");
    expect(c.delta).toBeNull();
    expect(c.why).toBe("not_collected");
    expect(c.caution).toBe(false);
    expect(c.detail).toBe("collected only since 20 Sep");
  });

  it("is not a change when the bank does not reach back that far", () => {
    const young = base.filter((d) => d.date >= "2026-09-10");
    const c = shelfChange(young, calendarOf("US", "2026-09-10", LAST, young));
    expect(c.why).toBe("not_collected");
    expect(c.detail).toBe("collected only since 10 Sep");
  });

  it(`is withheld in amber when a window has fewer than ${WINDOW_OK_DAYS} days read`, () => {
    const thin = base.filter((d) => !(d.date >= "2026-08-26" && d.date <= "2026-08-30"));
    const c = shelfChange(thin, cal(thin));
    expect(c.then.days).toBe(2);
    expect(c.delta).toBeNull();
    expect(c.why).toBe("thin");
    expect(c.caution).toBe(true);
    expect(c.detail).toContain(`at least ${WINDOW_OK_DAYS} needed`);
  });

  it("is withheld in amber when the ladder was reshuffled between the windows, and not for a break before them", () => {
    const inside = shelfChange(base, calendarOf("US", "2026-07-26", LAST, base, [{ date: "2026-09-15", kind: "reshuffle", churn: 0.4 }]));
    expect(inside.why).toBe("break");
    expect(inside.caution).toBe(true);
    expect(inside.detail).toBe("the ladder was reshuffled on 15 Sep");
    const gap = shelfChange(base, calendarOf("US", "2026-07-26", LAST, base, [{ date: "2026-09-02", kind: "continuity_unobservable", churn: 0.4 }]));
    expect(gap.detail).toBe("turnover is unobservable across a gap before 2 Sep");
    const before = shelfChange(base, calendarOf("US", "2026-07-26", LAST, base, [{ date: "2026-08-10", kind: "reshuffle", churn: 0.4 }]));
    expect(before.delta).toBe(-5);
  });

  it(`is withheld in amber when the bare-slot means differ by ${BARE_TOLERANCE} or more — the floor moved on its own`, () => {
    const hydration = (gap: number) => days("2026-07-26", LAST, (d) => (d <= "2026-09-01" ? 20 : 15), (d) => (d <= "2026-09-01" ? 1 : 1 + gap));
    const over = shelfChange(hydration(BARE_TOLERANCE), cal(hydration(BARE_TOLERANCE)));
    expect(over.why).toBe("bare");
    expect(over.caution).toBe(true);
    expect(over.detail).toBe("bare slots 1.0 → 3.5 a day, so the floor moved on its own");
    const under = shelfChange(hydration(BARE_TOLERANCE - 0.1), cal(hydration(BARE_TOLERANCE - 0.1)));
    expect(under.delta).toBe(-5);
  });

  it("says a market with no ladder read has nothing to compare, in amber", () => {
    const c = shelfChange([], { days: [], breaks: [] });
    expect(c).toMatchObject({ delta: null, why: "thin", caution: true, detail: "no ladder read" });
  });

  it(`calls a change flat when it is under ${FLAT_SLOTS} slot either way, exclusive at the edge (exactly ${FLAT_SLOTS} is up)`, () => {
    expect(shelfDirection(FLAT_SLOTS)).toBe("up");
    expect(shelfDirection(-FLAT_SLOTS)).toBe("down");
    expect(shelfDirection(FLAT_SLOTS - 0.01)).toBe("flat");
    expect(shelfDirection(0)).toBe("flat");
    expect(shelfDirection(null)).toBeNull();
    expect(shelfDirection(Number.NaN)).toBeNull();
  });
});

describe("the shelf markets", () => {
  const h = ledger("2026-07-26", "2026-10-01", {
    US: { days: days("2026-07-26", "2026-10-01", () => 16, () => 3), brands: ["medicube", "Anua", "COSRX"] },
    DE: { days: days("2026-07-26", "2026-10-01", () => 18, () => 2, (d) => Number(d.slice(8)) % 3 === 0), brands: ["Anua"] },
    JP: { days: days("2026-09-20", "2026-09-27", () => 10, () => 14, (d) => d === "2026-09-22") },
  });
  const ms = shelfMarkets(h);

  it("lists every market configured on the node, in the collector's order, read or not", () => {
    expect(ms.map((m) => m.market)).toEqual(["US", "UK", "DE", "FR", "ES", "JP"]);
    expect(ms.map((m) => m.label)).toEqual(["US", "UK", "Germany", "France", "Spain", "Japan"]);
    const uk = ms.find((m) => m.market === "UK")!;
    expect(uk.latest).toBeNull();
    expect(uk.change.caution).toBe(true);
    expect(uk.brands).toEqual([]);
  });

  it("reads each market's newest day, its coverage and the brands on its latest ladder", () => {
    const us = ms[0];
    expect(us.latest).toEqual({ date: "2026-10-01", k: 16, kt: 8, bare: 3 });
    expect(us.coverage).toEqual({ read: 68, span: 68, low: false });
    expect(us.brands).toEqual(["Anua", "COSRX", "medicube"]);
    expect(us.change.delta).toBe(0);
    const de = ms.find((m) => m.market === "DE")!;
    expect(de.coverage.low).toBe(true); // a third of its days unread — under the 80% bar
    expect(de.coverage.read).toBeLessThan(de.coverage.span);
  });

  it("counts a late-joining market's coverage from its declared start, and says how far it trails", () => {
    const jp = ms.find((m) => m.market === "JP")!;
    expect(jp.coverage).toEqual({ read: 7, span: 12, since: "2026-09-20", low: true });
    expect(jp.lagDays).toBe(4);
    expect(jp.change.why).toBe("not_collected");
  });
});

// ─── Exports and the cross-check ────────────────────────────────────────────

describe("exports for the Overview", () => {
  const c = cube({ WORLD: 1.3, US: 1.2, JP: 0.9, CN: 1.15, UK: 1.005, TW: 0.95 }, { unread: { EU27: { from: "2026-08", missing: [10, 27] } } });

  it("is the Exports tab's own lede — nothing re-derived; the two ends named only over every destination", () => {
    const d = demandRead(c.cube, c.periods, c.destinations)!;
    expect(d.lede.period).toBe("2026-08");
    expect(d.lede.world.usd).toBe(130_000_000);
    expect(d.lede.world.yoy.delta.pct).toBeCloseTo(0.3, 10);
    // EU-27 not read: a ranking over ten of eleven is not a complete fact, so neither end is named.
    expect(d.lede.fastest).toBeNull();
    expect(d.lede.weakest).toBeNull();
    expect(Object.keys(d.lede)).not.toContain("withheld");
    expect(d.destinations).toBe(11);
    const full = cube({ WORLD: 1.3, US: 1.2, JP: 0.9, CN: 1.15, UK: 1.005, TW: 0.95 });
    const f = demandRead(full.cube, full.periods, full.destinations)!;
    expect(f.lede.fastest?.label).toBe("United States");
    expect(f.lede.weakest?.label).toBe("Japan");
    expect(f.lede.of).toBe(11);
  });

  it("reads a region's 3-month YoY at World's newest month, or the reason it has none", () => {
    expect(regionRead(c.cube, c.periods, "US", 19).pct).toBeCloseTo(0.2, 10);
    const eu = regionRead(c.cube, c.periods, "EU27", 19);
    expect(eu).toMatchObject({ pct: null, why: "unread", missing: [10, 27], period: "2026-08" });
  });

  it("hands the Demand strip the newest 24 months, gaps kept as gaps", () => {
    const xs = recentMonths(c.cube, c.periods, 19);
    expect(xs).toHaveLength(20); // the axis holds only 20 months
    expect(xs[19]).toEqual({ period: "2026-08", value: 130_000_000 });
    expect(recentMonths(c.cube, c.periods, 19, 3).map((x) => x.period)).toEqual(["2026-06", "2026-07", "2026-08"]);
  });

  it(`calls an export change flat within ±${FLAT_YOY * 100}%, inclusive at the edge`, () => {
    expect(exportsDirection(0.2)).toBe("up");
    expect(exportsDirection(-0.2)).toBe("down");
    expect(exportsDirection(FLAT_YOY)).toBe("flat");
    expect(exportsDirection(-FLAT_YOY)).toBe("flat");
    expect(exportsDirection(null)).toBeNull();
    expect(exportsDirection(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

/**
 * THE AGREEMENT RULE — the one judgement the cross-check makes. Same
 * direction agrees, different directions diverge, anything missing is n/a;
 * a row's Amazon markets pointing different ways is n/a too, never averaged.
 */
describe("the agreement rule", () => {
  const D: Direction[] = ["up", "down", "flat"];

  it("agrees only when both directions are the same, flat included", () => {
    for (const a of D) for (const b of D) expect(agreement(a, b), `${a}/${b}`).toBe(a === b ? "agree" : "diverge");
  });

  it("reads a split shelf as mixed — never agree or diverge", () => {
    for (const a of D) expect(agreement(a, "mixed")).toBe("mixed");
  });

  it("combines several Amazon markets only when they point the same way", () => {
    expect(combineDirections(["down", "down", "down"])).toBe("down");
    expect(combineDirections(["down", null, "down"])).toBe("down");
    expect(combineDirections(["down", "up"])).toBe("mixed");
    expect(combineDirections(["flat", "up"])).toBe("mixed");
    expect(combineDirections([null, null])).toBeNull();
    expect(combineDirections([])).toBeNull();
  });
});

describe("the cross-check", () => {
  const c = cube({ WORLD: 1.3, US: 1.2, JP: 0.9, CN: 1.15, UK: 1.005, EU27: 1.1 }, { unread: { EU27: { from: "2026-08", missing: [10, 27] } } });
  const trade = { cube: c.cube, periods: c.periods, end: 19 };
  const shelf = [
    shelfRead("US", "US", 15, 2),
    shelfRead("UK", "UK", 9, 0.5),
    shelfRead("DE", "Germany", 14, -2),
    shelfRead("FR", "France", 16, -1.5),
    shelfRead("ES", "Spain", 20, null),
    shelfRead("JP", "Japan", 10, 3),
  ];
  const rows = crossCheck(trade, shelf);
  const row = (k: string) => rows.find((r) => r.def.key === k)!;

  it("reads the four markets with an Amazon marketplace, in their fixed order — China has none, so no row", () => {
    expect(CROSS_MARKETS.map((m) => m.label)).toEqual(["United States", "Japan", "EU-27", "United Kingdom"]);
    expect(CROSS_MARKETS.find((m) => m.key === "EU27")!.amazon).toEqual(["DE", "FR", "ES"]);
    // EU-27's exports are not read and Spain has no change: the row is left out, not shown as n/a.
    expect(rows.map((r) => r.def.key)).toEqual(["US", "JP", "UK"]);
  });

  it("agrees or diverges by the rule, on rows whose two sides are both complete", () => {
    expect(row("US")).toMatchObject({ read: "agree", shelfDirection: "up" });
    expect(row("US").exports.direction).toBe("up");
    expect(row("JP")).toMatchObject({ read: "diverge" });
    expect(row("UK")).toMatchObject({ read: "agree", shelfDirection: "flat" });
    for (const r of rows) {
      expect(r.exports.pct, r.def.key).not.toBeNull();
      expect(r.shelf.length, r.def.key).toBe(r.def.amazon.length);
    }
  });

  it("keeps each Amazon market's own figure — nothing averaged", () => {
    const read = cube({ EU27: 1.1, US: 1.2 });
    const r = crossCheck({ cube: read.cube, periods: read.periods, end: 19 }, [shelfRead("DE", "Germany", 1, -2), shelfRead("FR", "France", 1, -1.5), shelfRead("ES", "Spain", 1, -1.5), shelfRead("US", "US", 1, 2)]);
    const eu = r.find((x) => x.def.key === "EU27")!;
    expect(eu.shelf.map((x) => [x.market, x.delta, x.direction])).toEqual([
      ["DE", -2, "down"],
      ["FR", -1.5, "down"],
      ["ES", -1.5, "down"],
    ]);
    expect(eu).toMatchObject({ shelfDirection: "down", read: "diverge" });
    // Japan and the UK have no shelf read here: no row.
    expect(r.map((x) => x.def.key)).toEqual(["US", "EU27"]);
  });

  it("calls a split shelf mixed, not a disagreement", () => {
    const read = cube({ EU27: 1.1 });
    const r = crossCheck({ cube: read.cube, periods: read.periods, end: 19 }, [shelfRead("DE", "Germany", 1, 2), shelfRead("FR", "France", 1, -2), shelfRead("ES", "Spain", 1, 1.5)]);
    expect(r.find((x) => x.def.key === "EU27")).toMatchObject({ read: "mixed", shelfDirection: "mixed" });
  });

  it("has no rows while either payload is missing", () => {
    expect(crossCheck(null, shelf)).toEqual([]);
    expect(crossCheck(trade, null)).toEqual([]);
  });
});

// ─── Brands ─────────────────────────────────────────────────────────────────

describe("the Brands tile's read of the latest pair", () => {
  const cap = (market: string, date: string, asins: string[], brands: Record<string, string> = {}, expected = asins.length): ShelfCapture => ({
    marketplace: market,
    node: "beauty",
    date,
    expectedSlots: expected,
    slots: asins.map((asin, i) => ({ rank: i + 1, asin, ...(brands[asin] ? { brand: brands[asin], title: `${brands[asin]} thing` } : {}) })),
  });
  const P = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9", "p10"];
  const BR = { p1: "X", p2: "Y", p8: "Z", n1: "W" };
  const prior = { US: cap("US", "2026-09-30", P, BR), JP: cap("JP", "2026-09-29", P, BR) };
  const latest = {
    // Z climbs 1 ← 8 (seven ranks); W is a new ASIN; X and Y move under the threshold; p10 leaves.
    US: cap("US", "2026-10-01", ["p8", "p1", "n1", "p2", "p3", "p4", "p5", "p6", "p7", "p9"], BR),
    // A failed capture: 2 of 10 slots.
    JP: cap("JP", "2026-09-30", ["p1", "p2"], BR, 10),
    // A capture with no prior at all.
    UK: cap("UK", "2026-10-01", P, BR),
  };
  const b = brandsRead(latest, prior);

  it("is the Shelf lede's own read — the most notable mover, entrants by ASIN, the largest climb", () => {
    expect(b.lede?.top.brand).toBe("W");
    expect(b.entrants).toEqual([{ brand: "W", entries: 1, markets: ["US"] }]);
    expect(b.climb).toEqual({ brand: "Z", ranks: 7 });
    expect(b.baseline).toBe(false);
  });

  it("pools only the markets read on the header pair — states its dates, never the markets left out", () => {
    expect(b.latestDate).toBe("2026-10-01");
    expect(b.priorDate).toBe("2026-09-30");
    expect(Object.keys(b)).not.toEqual(expect.arrayContaining(["unread"]));
    expect(Object.keys(b)).not.toEqual(expect.arrayContaining(["noPrior"]));
  });

  it("reports a baseline — no usable prior anywhere — rather than a quiet day", () => {
    const base = brandsRead({ UK: latest.UK });
    expect(base).toMatchObject({ baseline: true, lede: null, entrants: [], climb: null });
    // The same ladder a day later: a pair, and nothing moved.
    const quiet = brandsRead({ US: { ...prior.US, date: "2026-10-01" } }, { US: prior.US });
    expect(quiet).toMatchObject({ baseline: false, lede: null, climb: null });
  });
});

// ─── Stocks ─────────────────────────────────────────────────────────────────

const DATES = ["2025-09-29", "2025-09-30", "2026-03-31", "2026-09-29", "2026-09-30"];
function eqResult(over: Partial<EquityIndexResult> = {}): EquityIndexResult {
  const ret = (x: number) => Object.fromEntries(PERIOD_IDS.map((p) => [p, p === "ytd" ? x : p === "1y" ? x * 2 : null]));
  return {
    asOf: "2026-09-30",
    dates: DATES,
    periods: PERIOD_IDS.map((id) => ({ id, label: id.toUpperCase(), detail: `detail ${id}`, from: id === "1y" ? "2025-09-30" : "2025-12-30", to: "2026-09-30" })),
    lines: [{ id: "all", label: "All members", levels: [90, 100, 120, 95, 110], returns: ret(0.236) }],
    benchmarks: [
      { symbol: "^KS11", label: "KOSPI", levels: [50, 50, 75, 90, 100], returns: ret(0.623) },
      { symbol: "^KQ11", label: "KOSDAQ", levels: [200, 200, 190, 180, 185], returns: ret(-0.075) },
    ],
    members: [
      { symbol: "1.KS", inIndexNow: true },
      { symbol: "2.KQ", inIndexNow: true },
      { symbol: "3.KQ", inIndexNow: true },
      { symbol: "4.KQ", inIndexNow: false },
    ],
    excluded: [],
    calendar: { sessions: 5, offSessionBars: [], unprintedSessions: [], commonGaps: [] },
    ...over,
  } as unknown as EquityIndexResult;
}

describe("the Stocks tile", () => {
  const s = stocksRead(eqResult())!;

  it("sets the All-members line against BOTH exchange indices, as differences in pp", () => {
    expect(s.rows.map((r) => r.label)).toEqual(["K-beauty, all members", "KOSPI", "KOSDAQ"]);
    expect(s.rows[0].returns.ytd).toBe(0.236);
    expect(s.vs.kospi!.ytd).toBeCloseTo(-38.7, 10);
    expect(s.vs.kosdaq!.ytd).toBeCloseTo(31.1, 10);
    expect(s.vs.kospi!["1m"]).toBeNull();
    expect(s.members).toEqual({ n: 3, kospi: 1, kosdaq: 2 });
    expect(s.periods.map((p) => p.id)).toEqual(["1m", "3m", "ytd", "1y"]);
  });

  it("rebases the last year to 100 for the sparkline, from the 1Y start to the latest close", () => {
    expect(s.spark?.dates).toEqual(DATES.slice(1));
    expect(s.spark?.all).toEqual([100, 120, 95, 110]);
    expect(s.spark?.kospi).toEqual([100, 150, 180, 200]);
    expect(s.spark?.kosdaq?.[0]).toBe(100);
  });

  it("leaves out an index that was not read, and the whole read when a member was not — never a caution chip", () => {
    expect(Object.keys(s)).not.toContain("cautions");
    // KOSPI not read; KOSDAQ absent from this read: only the All-members row, and no "against" figure for either.
    const noIndex = stocksRead(
      eqResult({
        benchmarks: [{ symbol: "^KS11", label: "KOSPI", levels: null, returns: eqResult().benchmarks[0].returns, error: "HTTP 429" }],
        excluded: [{ symbol: "8.KS", companyId: "y", name: "Gone Co", basket: "odm", reason: "delisted", gone: true }],
      } as never),
    )!;
    expect(noIndex.rows.map((r) => r.label)).toEqual(["K-beauty, all members"]);
    expect(noIndex.vs).toEqual({ kospi: null, kosdaq: null });
    // A member not read: the equal-weight line's inputs are incomplete — no read at all.
    const failed = stocksRead(eqResult({ excluded: [{ symbol: "9.KS", companyId: "x", name: "Failed Co", basket: "odm", reason: "read failed" }] } as never));
    expect(failed).toBeNull();
  });

  it("is null without an All-members line", () => {
    expect(stocksRead(eqResult({ lines: [] }))).toBeNull();
  });

  it("measures 'since you last looked' from the last close on or before that day", () => {
    const all = eqResult().lines[0].levels;
    expect(returnSince(DATES, all, "2026-09-29", "2026-09-30")).toEqual({ from: "2026-09-29", to: "2026-09-30", sessions: 1, pct: 110 / 95 - 1 });
    expect(returnSince(DATES, all, "2026-01-15", "2026-09-30")).toMatchObject({ from: "2025-09-30", sessions: 3 });
    expect(returnSince(DATES, all, "2026-09-30", "2026-09-30")).toBeNull();
    expect(returnSince(DATES, all, "2024-01-01", "2026-09-30")).toBeNull();
    expect(returnSince(DATES, [null, null, null, null, 1], "2026-09-29", "2026-09-30")).toBeNull();
    expect(returnSince(DATES, null, "2026-09-29", "2026-09-30")).toBeNull();
    expect(returnSince(DATES, all, "2026-09-29", "2026-10-01")).toBeNull();
  });

  it("draws lines on one scale that always includes 100", () => {
    const g = sparkPaths([[100, 120], [100, 80], null], 100, 50, 0);
    expect(g.paths[0]).toBe("M0.0,25.0L100.0,0.0");
    expect(g.paths[1]).toBe("M0.0,25.0L100.0,50.0");
    expect(g.paths[2]).toBeNull();
    expect(g.y100).toBe(25);
    expect(sparkPaths([[100, null, 100]], 100, 50, 0).paths[0]).toBe("M0.0,25.0M100.0,25.0");
  });
});

// ─── Companies ──────────────────────────────────────────────────────────────

const companies = (o: { skip?: typeof GERMANY_UNREAD; fx?: null; noExports?: boolean } = {}) =>
  companiesPayload({ skip: o.skip, ...(o.fx === null ? { fxRate: null } : {}), noExports: o.noExports });

describe("the Companies tile's groups", () => {
  const FULL = companies();
  const PARTIAL = companies({ skip: GERMANY_UNREAD });

  it("puts every company in exactly one group, in declared order — never sorted by outgrowth", () => {
    for (const p of [FULL, PARTIAL]) {
      const r = companiesRead(p);
      const ids = [...r.faster, ...r.slower, ...r.level, ...r.notCompared].map((c) => c.companyId);
      expect(ids.sort()).toEqual(COMPANY_DRIVERS.map((d) => d.companyId).sort());
      const order = COMPANY_DRIVERS.map((d) => d.companyId);
      for (const g of [r.faster, r.slower, r.notCompared]) {
        const idx = g.map((c) => order.indexOf(c.companyId));
        expect(idx).toEqual([...idx].sort((a, b) => a - b));
      }
      expect(r.total).toBe(COMPANY_DRIVERS.length);
    }
  });

  it("splits on the outgrowth as printed, exactly as the Companies tab colours it", () => {
    const r = companiesRead(FULL);
    for (const c of r.faster) expect(Number(c.pp!.toFixed(1))).toBeGreaterThan(0);
    for (const c of r.slower) expect(Number(c.pp!.toFixed(1))).toBeLessThan(0);
    for (const c of r.level) expect(Number(c.pp!.toFixed(1))).toBe(0);
    for (const c of [...r.faster, ...r.slower]) expect(mixCell(FULL.companies.find((e) => e.companyId === c.companyId)!).state).toBe("ok");
  });

  it("counts a company as not compared exactly when the tab has no complete comparison for it — no reason on the face", () => {
    const r = companiesRead(PARTIAL);
    // Germany unread for May 2026: the companies whose H1 windows hold it are not compared.
    expect(r.notCompared.length).toBeGreaterThan(companiesRead(FULL).notCompared.length);
    for (const c of r.notCompared) expect(mixCell(PARTIAL.companies.find((e) => e.companyId === c.companyId)!).state, c.companyId).toBe("none");
    for (const c of [...r.faster, ...r.slower, ...r.level]) expect(mixCell(PARTIAL.companies.find((e) => e.companyId === c.companyId)!).state, c.companyId).toBe("ok");
    for (const c of r.notCompared) expect(Object.keys(c), c.companyId).not.toContain("why");
    // No USD/KRW, or no export store: nobody is compared.
    for (const p of [companies({ fx: null }), companies({ noExports: true })]) {
      const x = companiesRead(p);
      expect([x.faster, x.slower, x.level]).toEqual([[], [], []]);
      expect(x.notCompared.length).toBe(COMPANY_DRIVERS.length);
    }
  });

  it("calls an outgrowth that prints 0.0pp level — not slower — even at −0.04pp", () => {
    // US exports +30%; revenue +29.96%: −0.04pp, which the tab prints as 0.0 and does not colour.
    const d = testDriver([line("us", ["US"], 10_000, 12_996)], { companyId: "lvl", name: "Level Co" });
    const p = buildCompaniesPayload({
      now: new Date("2026-10-02T12:00:00Z"),
      drivers: [d],
      exports: { ctx: marketContext(syntheticCells("2025-01", "2026-08", { region: { US: 1.3 } })), source: "banked", banner: null, state: "current", message: "", behind: false, readFailed: false },
      fx: new Map([H1_26, H1_25].map((s) => [spanKey(s), fxAt(1400, s)])),
      prices: { result: null, failed: [] },
    });
    expect(p.companies[0].fold.mix!.outgrowthPp).toBeCloseTo(-0.04, 9);
    const r = companiesRead(p);
    expect(r.level.map((c) => c.companyId)).toEqual(["lvl"]);
    expect([r.faster, r.slower]).toEqual([[], []]);
  });

  it("names iFamily SC as not compared — no regional split — and states the periods", () => {
    const r = companiesRead(FULL);
    expect(r.notCompared.map((c) => c.companyId)).toEqual(["ifamily-sc"]);
    expect(r.periods[0].label).toBe("H1 2026 vs H1 2025");
    expect(r.periods.find((p) => p.label === "2Q26 vs 2Q25")?.names).toEqual(["APR Corp", "CLIO Cosmetics"]);
  });
});

// ─── The visit record ───────────────────────────────────────────────────────

describe("'since you last looked'", () => {
  const NOW = Date.parse("2026-10-02T03:00:00Z");
  const iso = (ms: number) => new Date(ms).toISOString();
  const rec = (lastSeenAgo: number, over: Partial<VisitRecord> = {}): VisitRecord => ({
    v: 1,
    lastSeen: iso(NOW - lastSeenAgo),
    since: iso(NOW - lastSeenAgo - 86_400_000),
    kind: "last_visit",
    prevSnap: { exports: { latest: "2026-07", withheld: [] } },
    snap: { exports: { latest: "2026-08", withheld: ["UK"] } },
    ...over,
  });

  it("is stored per browser under one versioned key", () => {
    expect(VISIT_KEY).toMatch(/kbeauty.*overview.*v1/);
  });

  it(`opens a first visit on the last ${DEFAULT_WINDOW_DAYS} days, with nothing to diff against`, () => {
    const { window, record } = openVisit(null, NOW);
    expect(window).toEqual({ since: iso(NOW - DEFAULT_WINDOW_DAYS * 86_400_000), kind: "default", prevSnap: null });
    expect(record).toMatchObject({ v: 1, lastSeen: iso(NOW), kind: "default", snap: null });
  });

  it("starts a new visit's window at the previous visit, and diffs against what it last saw", () => {
    const prev = rec(2 * 86_400_000);
    const { window, record } = openVisit(prev, NOW);
    expect(window).toEqual({ since: prev.lastSeen, kind: "last_visit", prevSnap: prev.snap });
    expect(record).toEqual({ v: 1, lastSeen: iso(NOW), since: prev.lastSeen, kind: "last_visit", prevSnap: prev.snap, snap: prev.snap });
  });

  it(`keeps the window through a reload or a tab hop inside ${SESSION_GAP_MS / 60_000} minutes`, () => {
    const prev = rec(SESSION_GAP_MS - 1);
    const { window, record } = openVisit(prev, NOW);
    expect(window).toEqual({ since: prev.since, kind: "last_visit", prevSnap: prev.prevSnap });
    expect(record).toEqual({ ...prev, lastSeen: iso(NOW) });
    // A first visit reloaded stays a first visit.
    const first = openVisit(null, NOW - 60_000).record;
    expect(openVisit(first, NOW).window.kind).toBe("default");
  });

  it("treats a record dated in the future as absent", () => {
    expect(openVisit(rec(-3_600_000), NOW).window.kind).toBe("default");
  });

  it("parses only its own shape — absent, corrupt or another version is no record", () => {
    expect(parseVisit(null)).toBeNull();
    expect(parseVisit("")).toBeNull();
    expect(parseVisit("{not json")).toBeNull();
    expect(parseVisit(JSON.stringify({ v: 2, lastSeen: iso(NOW), since: iso(NOW) }))).toBeNull();
    expect(parseVisit(JSON.stringify({ v: 1, lastSeen: "yesterday", since: iso(NOW) }))).toBeNull();
    const ok = rec(1000);
    expect(parseVisit(JSON.stringify(ok))).toEqual(ok);
    expect(parseVisit(JSON.stringify({ v: 1, lastSeen: iso(NOW), since: iso(NOW) }))).toEqual({ v: 1, lastSeen: iso(NOW), since: iso(NOW), kind: "default", prevSnap: null, snap: null });
  });

  it("says when the browser keeps nothing, rather than calling it a first visit", () => {
    expect(noStorageWindow(NOW)).toEqual({ since: iso(NOW - DEFAULT_WINDOW_DAYS * 86_400_000), kind: "no_storage", prevSnap: null });
  });

  it("merges a snapshot part by part, so a feed that failed keeps what was last seen", () => {
    const r = withSnapshot(rec(0), { companies: { compared: ["a"], withheld: [], periods: {} } });
    expect(r.snap).toEqual({ exports: { latest: "2026-08", withheld: ["UK"] }, companies: { compared: ["a"], withheld: [], periods: {} } });
  });

  it("snapshots the export month, its withheld destinations and who is compared", () => {
    const c = cube({}, { unread: { UK: { from: "2026-08", missing: [0, 1] } } });
    const p = companies({ skip: GERMANY_UNREAD });
    const s = snapshotOf({ demand: demandRead(c.cube, c.periods, c.destinations), companies: p });
    // The record keeps its v1 shape; nothing withheld is remembered, because nothing withheld is shown.
    expect(s.exports).toEqual({ latest: "2026-08", withheld: [] });
    const r = companiesRead(p);
    expect(s.companies?.compared).toEqual([...r.faster, ...r.slower, ...r.level].map((x) => x.companyId));
    expect(s.companies?.withheld).toEqual([]);
    expect(s.companies?.periods.apr).toBe("2Q26");
    expect(snapshotOf({})).toEqual({});
  });

  it("dates a capture by when it was banked (07:00 KST), so a midnight reader still gets the morning's", () => {
    expect(kstIsoDate("2026-09-29T15:56:00Z")).toBe("2026-09-30");
    expect(shelfSeenThrough("2026-09-29T15:56:00Z")).toBe("2026-09-29"); // 30 Sep 00:56 KST: 30 Sep not banked yet
    expect(shelfSeenThrough("2026-09-29T23:30:00Z")).toBe("2026-09-30"); // 30 Sep 08:30 KST: it was
  });

  it("counts the captures after a day, per market", () => {
    const h = ledger("2026-09-25", "2026-10-01", {
      US: { days: days("2026-09-25", "2026-10-01", () => 1) },
      JP: { days: days("2026-09-25", "2026-09-29", () => 1) },
    });
    expect(capturesSince(h, "2026-09-28")).toEqual({ max: 3, latest: "2026-10-01", perMarket: [{ market: "JP", n: 1 }, { market: "US", n: 3 }] });
    expect(capturesSince(h, "2026-10-01").max).toBe(0);
  });
});

// ─── Release 2: the top owner, breadth on the visit record ──────────────────

describe("largestOwner — the Shelf tile's Top owner column, on the 30-day change's own windows", () => {
  const FROM = "2026-08-01";
  const TO = "2026-09-29";
  /** APR holds three slots a day until 31 Aug, one after; The Founders one, then three. */
  const day = (d: string): { place: Record<number, Place> } => ({
    place:
      d < "2026-09-01"
        ? { 3: L("AN1", "Anua toner"), 5: L("MC1", "medicube cream"), 20: L("MC2", "medicube pad"), 21: L("MC3", "medicube toner"), 70: "bare" }
        : { 3: L("AN1", "Anua toner"), 5: L("MC1", "medicube cream"), 9: L("AN2", "Anua oil"), 10: L("AN3", "Anua pad"), 70: "bare" },
  });

  it("reads the owner with the most K-brand slots, 'x.x of y.y K slots', and names a different owner 30 days earlier instead of a delta", () => {
    const h = ledgerOf(FROM, TO, { US: day });
    const us = largestOwner(h).find((r) => r.market === "US")!;
    expect(us.now).toMatchObject({ name: "The Founders", meanSlots: 3, meanK: 4, tradable: false });
    expect(us.then).toMatchObject({ name: "APR Corp", meanSlots: 3, meanK: 4, tradable: true });
    expect(us.change).toMatchObject({ delta: null, why: "owner_changed", caution: false, previous: { id: "apr", name: "APR Corp" } });
  });

  it("prints the same owner's 30-day change, on the ±1 slot band", () => {
    const h = ledgerOf(FROM, TO, { US: (d) => ({ place: { ...day(d).place, 30: L("MC4", "medicube serum"), 31: L("MC5", "medicube mask"), 32: L("MC6", "medicube ampoule") } }) });
    const us = largestOwner(h).find((r) => r.market === "US")!;
    expect(us.now!.name).toBe("APR Corp");
    expect(us.change.delta).toBe(4 - 6);
    expect(us.change.direction).toBe("down");
    expect(us.change.why).toBeNull();
  });

  it("says 'not collected' in neutral for a market the root node did not read that far back (JP from 20 Sep)", () => {
    const h = ledgerOf(FROM, TO, { US: day, JP: (d) => (d >= "2026-09-20" ? day(d) : null) });
    const jp = largestOwner(h).find((r) => r.market === "JP")!;
    expect(jp.now!.name).toBe("The Founders");
    expect(jp.change.why).toBe("not_collected");
    expect(jp.change.caution).toBe(false);
    expect(jp.change.detail).toBe("collected only since 20 Sep");
  });

  it("names no owner from a current window under WINDOW_OK_DAYS read days, even when 'not collected' is the reason given", () => {
    // Collected from 20 Sep (the root node's JP `since`), then nothing read 23–26 Sep:
    // the 7 days to 29 Sep hold 3 read days. "Not collected" is checked first.
    const h = ledgerOf(FROM, TO, { US: day, JP: (d) => (d >= "2026-09-20" && !(d >= "2026-09-23" && d <= "2026-09-26") ? day(d) : null) });
    const jp = largestOwner(h).find((r) => r.market === "JP")!;
    expect(jp.now).toBeNull();
    expect(jp.change.why).toBe("not_collected");
    expect(jp.change.caution).toBe(false);
    expect(jp.change.detail).toBe("collected only since 20 Sep; 3 of 7 days read, so no owner is named (at least 4 needed)");
    // The same window topOwnerAsOf refuses.
    expect(topOwnerAsOf(h, "JP", TO)).toBeNull();
    expect(largestOwner(h).find((r) => r.market === "US")!.now!.name).toBe("The Founders");
  });

  it("withholds the change on the 30-day change's gates, amber", () => {
    const h = ledgerOf(FROM, TO, { US: (d) => (d >= "2026-08-24" && d <= "2026-08-28" ? null : day(d)) });
    const us = largestOwner(h).find((r) => r.market === "US")!;
    expect(us.change.why).toBe("thin");
    expect(us.change.caution).toBe(true);
    const win = shelfWindows(h.backdrop.US, h.calendar.US, undefined, SHELF_LOOKBACK_DAYS);
    expect(shelfChange(h.backdrop.US, h.calendar.US).why).toBe(win.why);
  });

  it("never counts listings whose parent is not established as an owner", () => {
    const d = days("2026-09-01", "2026-09-07", () => 3).map((x) => ({ ...x, owners: { unresolved: 2, apr: 1 } }));
    const shares = ownerShares(d, "2026-09-01", "2026-09-07", []);
    expect(shares.map((o) => o.id)).toEqual(["apr"]);
  });

  it("computes the 30-day change and the Top owner across a market-wide sale day, and withholds them across a two-market turnover", () => {
    // 15 Sep lies between the two windows (26 Aug–1 Sep and 23–29 Sep).
    const turned = (d: string) => ({ ...day(d), shift: d >= "2026-09-15" ? 40 : 0 });
    const sale = ledgerOf(FROM, TO, { US: turned, UK: turned, DE: turned, FR: day, ES: day });
    expect(sale.marketEvents.map((e) => e.markets)).toEqual([["US", "UK", "DE"]]);
    const markets = shelfMarkets(sale);
    for (const m of ["US", "UK", "DE", "FR", "ES"]) {
      expect(markets.find((x) => x.market === m)!.change.why, m).toBeNull();
      expect(largestOwner(sale).find((r) => r.market === m)!.change.why, m).toBe("owner_changed");
    }
    const two = ledgerOf(FROM, TO, { US: turned, UK: turned, DE: day });
    expect(shelfMarkets(two).filter((x) => ["US", "UK", "DE"].includes(x.market)).map((x) => x.change.why)).toEqual(["break", "break", null]);
    expect(largestOwner(two).find((r) => r.market === "US")!.change.why).toBe("break");
  });

  it("reads the top owner as of a past day — what the column showed then", () => {
    const h = ledgerOf(FROM, TO, { US: day });
    expect(topOwnerAsOf(h, "US", "2026-08-30")!.name).toBe("APR Corp");
    expect(topOwnerAsOf(h, "US", TO)!.name).toBe("The Founders");
    expect(topOwnerAsOf(h, "US", "2026-07-01")).toBeNull();
  });
});

describe("the visit record carries breadth (optional; VISIT_KEY stays v1)", () => {
  it("parses an old record without the field, and reads its breadth as absent", () => {
    const old = { v: 1, lastSeen: "2026-10-01T00:00:00.000Z", since: "2026-09-30T00:00:00.000Z", kind: "last_visit", prevSnap: { exports: { latest: "2026-07", withheld: [] } }, snap: { exports: { latest: "2026-08", withheld: ["UK"] } } };
    const r = parseVisit(JSON.stringify(old))!;
    expect(r).not.toBeNull();
    expect(VISIT_KEY).toBe("mooboard:kbeauty:overview:v1");
    expect(snapBreadth(r.prevSnap)).toBeNull();
    expect(snapBreadth({ breadth: { period: "2026-08", n: 7, m: 8, u: 3 } })).toEqual({ period: "2026-08", n: 7, m: 8, u: 3 });
    expect(snapBreadth({ breadth: { period: "2026-08", n: "7", m: 8 } as never })).toBeNull();
  });

  it("snapshots n of m compared at the lede month — a complete reading only", () => {
    // Russia unread from Jul 2026: the board month is Jun 2026, and the reading there is complete.
    const cells = cellsFor("2025-01", "2026-08", { region: { US: 1.4 } }, (partner, _hs, period) => partner === "RU" && period >= "2026-07");
    const p = buildTradePayload({ cells, runs: [], now: new Date("2026-09-20T00:00:00Z"), keyConfigured: true, source: "banked", windowMonths: 132, since: "2025-01" });
    const d = demandRead(p.bases.all, p.periods, p.destinations)!;
    expect(d.breadth!.period).toBe("2026-06");
    expect(snapshotOf({ demand: d }).breadth).toEqual({ period: "2026-06", n: d.breadth!.up, m: 11, u: 0 });
    expect(d.contributions!.state).toBe("ok");
    // A reading with a destination not read is never remembered.
    const partial = { ...d, breadth: { ...d.breadth!, unread: ["RUCA" as const] } };
    expect(snapshotOf({ demand: partial as never }).breadth).toBeUndefined();
  });
});
