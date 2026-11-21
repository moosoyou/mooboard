import { describe, expect, it } from "vitest";
import { driverById, type CategoryBasis } from "../companyDrivers";
import {
  COMPANIES_METHOD,
  EXCESS_PERIODS,
  MIX_NOTE_PP,
  SMALL_LINE_KRW_MN_PER_MONTH,
  buildCompaniesPayload,
  cellsAsOf,
  codesFor,
  foldCompany,
  marketContext,
  monthRuns,
  nowcast,
  nowcastAsOf,
  registerAsOf,
  odmComparator,
  quarterAfter,
  quarterBeforeMethod,
  quarterMonths,
  quarterWindow,
  sparkWindow,
  stockExcess,
  stockSpark,
  trackRecordMonths,
  applyRegister,
  isCompared,
  type CompaniesParts,
} from "../companyFold";
import { recordOnBoard } from "../companyDriversArchive";
import type { HistoryEvent } from "../companyHistory/types";
import { PERIOD_IDS, computeEquityIndex, type DailyBar, type EquityIndexResult, type MemberIn } from "../equityIndex";
import { BASES } from "../tradeCodes";
import { NAMED_PARTNERS, regionByKey, regionsOn } from "../tradeRegions";
import type { TradeVintage } from "../tradeTypes";
import { BASE, H1_25, H1_26, ROW_BASE, fxAt, line, syntheticCells, testDriver } from "./companyFixtures";

/**
 * The companies fold, pinned on hand-built cells whose growth is known in
 * advance (companyFixtures.ts: every cell is $1mn, times a 2026 factor per
 * region and per bucket).
 */

const FLAT_FX = { current: fxAt(1400, H1_26), prior: fxAt(1400, H1_25) };
const ctxOf = (g: Parameters<typeof syntheticCells>[2] = {}, skip?: Parameters<typeof syntheticCells>[3], to = "2026-08") => marketContext(syntheticCells("2025-01", to, g, skip));

describe("company growth in USD", () => {
  it("converts each period at its own average rate, and keeps KRW growth alongside", () => {
    const d = testDriver([line("us", ["US"], 1_000_000, 1_500_000)]);
    const f = foldCompany({ driver: d, market: ctxOf({ region: { US: 1.2 } }), fx: { current: fxAt(1500, H1_26), prior: fxAt(1400, H1_25) } });
    const us = f.lines[0];
    expect(us.krw.growth).toBeCloseTo(0.5, 12);
    // (1.5m / 1500) / (1.0m / 1400) − 1
    expect(us.usd.current).toBeCloseTo(1000, 9);
    expect(us.usd.prior).toBeCloseTo(714.2857142857, 6);
    expect(us.usd.growth).toBeCloseTo(0.4, 12);
    expect(us.market!.growth).toBeCloseTo(0.2, 12);
    expect(us.outgrowthPp).toBeCloseTo(20, 9);
    expect(f.mix!.outgrowthPp).toBeCloseTo(20, 9);
    expect(f.state).toBe("complete");
  });

  it("withholds USD figures and outgrowth — never the market — when an FX average is missing", () => {
    const d = testDriver([line("us", ["US"], 1_000_000, 1_500_000)]);
    const f = foldCompany({ driver: d, market: ctxOf({ region: { US: 1.2 } }), fx: { current: fxAt(null, H1_26, "too few USD/KRW daily closes"), prior: fxAt(1400, H1_25) } });
    expect(f.lines[0].usd.growth).toBeNull();
    expect(f.lines[0].krw.growth).toBeCloseTo(0.5, 12);
    expect(f.lines[0].outgrowthPp).toBeNull();
    expect(f.mix!.marketGrowth).toBeCloseTo(0.2, 12);
    expect(f.mix!.outgrowthPp).toBeNull();
    expect(f.state).toBe("partial");
    expect(f.gaps).toEqual(["USD/KRW average for H1 2026: too few USD/KRW daily closes."]);
    expect(f.readsAs).toBeNull();
  });
});

describe("market growth at mix", () => {
  const twoLines = (usCur: number, jpCur: number) => testDriver([line("us", ["US"], 100_000, usCur), line("jp", ["JP"], 300_000, jpCur), line("korea", [], 600_000, 600_000)]);
  const g = { region: { US: 1.1, JP: 1.3 } };

  it("weights each compared line by its PRIOR-period share of the compared revenue", () => {
    const f = foldCompany({ driver: twoLines(130_000, 330_000), market: ctxOf(g), fx: FLAT_FX });
    // 0.25 × 10% + 0.75 × 30%
    expect(f.mix!.marketGrowth).toBeCloseTo(0.25, 12);
    expect(f.mix!.weights).toBe("prior");
    expect(f.mix!.weightsLabel).toBe("H1 2025 revenue shares");
    expect(f.mix!.comparedLines).toBe(2);
    // The domestic line is in the total, not the comparison.
    expect(f.mix!.coverage.prior).toBeCloseTo(0.4, 12);
    expect(f.mix!.company.usd.growth).toBeCloseTo(60_000 / 400_000, 12);
  });

  it("adds up exactly: line contributions sum to company growth, market at mix and outgrowth", () => {
    const f = foldCompany({ driver: twoLines(170_000, 290_000), market: ctxOf(g), fx: { current: fxAt(1500, H1_26), prior: fxAt(1400, H1_25) } });
    const c = f.lines.filter((l) => l.compared).map((l) => l.contribution!);
    const sum = (k: "companyPp" | "marketPp" | "outgrowthPp") => c.reduce((s, x) => s + x[k]!, 0);
    expect(sum("companyPp")).toBeCloseTo(f.mix!.company.usd.growth! * 100, 9);
    expect(sum("marketPp")).toBeCloseTo(f.mix!.marketGrowth! * 100, 9);
    expect(sum("outgrowthPp")).toBeCloseTo(f.mix!.outgrowthPp!, 9);
    // And per line: contribution = prior share × the line's own rates.
    const us = f.lines.find((l) => l.id === "us")!;
    expect(us.contribution!.outgrowthPp).toBeCloseTo(0.25 * us.outgrowthPp!, 9);
  });

  it("mentions the current-weight mix only when it differs by more than the stated margin", () => {
    const quiet = foldCompany({ driver: twoLines(130_000, 330_000), market: ctxOf(g), fx: FLAT_FX });
    // Current shares 130/460 and 330/460: 24.35% against 25% — under the bar.
    expect(quiet.mix!.currentWeights.marketGrowth).toBeCloseTo((130 / 460) * 0.1 + (330 / 460) * 0.3, 12);
    expect(quiet.mix!.currentWeights.note).toBeNull();
    // The US line grows ninefold: current shares 0.75 / 0.25 give 15%, 10pp under.
    const loud = foldCompany({ driver: twoLines(900_000, 300_000), market: ctxOf(g), fx: FLAT_FX });
    expect(loud.mix!.currentWeights.differencePp).toBeCloseTo(-10, 9);
    expect(Math.abs(loud.mix!.currentWeights.differencePp!)).toBeGreaterThan(MIX_NOTE_PP);
    expect(loud.mix!.currentWeights.note).toMatch(/H1 2026 revenue shares the market growth would be \+15\.0% \(−10\.0pp against the H1 2025 mix\)/);
    // The headline stays on base weights.
    expect(loud.mix!.marketGrowth).toBeCloseTo(0.25, 12);
  });
});

describe("composite mappings", () => {
  it("sum their regions, and are flagged with their share of the comparison", () => {
    const d = testDriver([line("gc", ["CN", "HK", "TW"], 200_000, 300_000), line("us", ["US"], 200_000, 200_000)]);
    const f = foldCompany({ driver: d, market: ctxOf({ region: { CN: 1, HK: 1.5, TW: 2 } }), fx: FLAT_FX });
    const gc = f.lines.find((l) => l.id === "gc")!;
    // One partner each at the same base: (1 + 1.5 + 2) / 3 − 1.
    expect(gc.market!.growth).toBeCloseTo(0.5, 12);
    expect(gc.mapping).toBe("composite");
    expect(gc.mappingNote).toMatch(/summed/);
    expect(gc.regions.map((r) => r.label)).toEqual(["China", "Hong Kong", "Taiwan"]);
    expect(f.mix!.compositeShare).toBeCloseTo(0.5, 12);
    expect(f.readsAs!.limit).toMatch(/50% of it maps to several export regions summed/);
  });

  it("sum a whole bloc's members, and compare Rest of world as World minus every named member", () => {
    const d = testDriver([line("eu", ["EU27"], 100_000, 100_000), line("other", ["ME", "ROW"], 100_000, 100_000)]);
    const f = foldCompany({ driver: d, market: ctxOf({ region: { EU27: 1.25, ME: 1.1, ROW: 1.5 } }), fx: FLAT_FX });
    expect(f.lines[0].market!.growth).toBeCloseTo(0.25, 12);
    // Middle East 10 partners × $1mn per line, Rest of world $5mn per line.
    expect(f.lines[1].market!.growth).toBeCloseTo((10 * 1.1 + 5 * 1.5) / 15 - 1, 12);
  });
});

describe("withheld lines", () => {
  // Malaysia unread in Apr 2026.
  const unread = (p: string, _: string, period: string) => p === "MY" && period === "2026-04";
  const d = testDriver([line("asean", ["ASEAN"], 100_000, 120_000), line("us", ["US"], 100_000, 120_000)]);

  it("withhold a line whose markets were not fully read, and name the destination and months", () => {
    const f = foldCompany({ driver: d, market: ctxOf({}, unread), fx: FLAT_FX });
    const asean = f.lines.find((l) => l.id === "asean")!;
    expect(asean.market!.growth).toBeNull();
    expect(asean.market!.withheld!.kind).toBe("unread");
    expect(asean.market!.withheld!.gaps).toEqual(["ASEAN-10: 9 of 10 read in Apr 2026"]);
    expect(asean.outgrowthPp).toBeNull();
    // The other line is still read.
    expect(f.lines.find((l) => l.id === "us")!.market!.growth).toBeCloseTo(0, 12);
  });

  it("withhold the mix with it — never recomputed over the lines that remain", () => {
    const f = foldCompany({ driver: d, market: ctxOf({}, unread), fx: FLAT_FX });
    expect(f.mix!.marketGrowth).toBeNull();
    expect(f.mix!.outgrowthPp).toBeNull();
    expect(f.mix!.withheld).toEqual([{ lineId: "asean", label: "Line asean", reason: expect.stringMatching(/ASEAN-10 was read/) }]);
    expect(f.state).toBe("partial");
    expect(f.gaps).toEqual([expect.stringMatching(/^Line asean: market growth withheld — .* ASEAN-10: 9 of 10 read in Apr 2026\.$/)]);
    expect(f.readsAs).toBeNull();
  });

  it("withhold every compared line, named, when the export store is not available", () => {
    const f = foldCompany({ driver: d, market: null, marketUnavailable: "Export store could not be read: timeout", fx: FLAT_FX });
    expect(f.lines.filter((l) => l.compared).every((l) => l.market!.withheld!.kind === "unavailable")).toBe(true);
    expect(f.mix!.marketGrowth).toBeNull();
    expect(f.gaps).toContain("Korea Customs exports: Export store could not be read: timeout.");
    // Company growth is still there.
    expect(f.mix!.company.usd.growth).toBeCloseTo(0.2, 12);
  });

  it("withhold, as a definition change, a window that spans a customs code split", () => {
    // Sheet masks got their own line in Oct 2019: a sheet-mask comparison
    // across it compares two different baskets.
    const masks: CategoryBasis = { groups: [{ id: "masks", label: "Masks", buckets: ["sheet_masks"], compared: true }], rationale: "test" };
    const q1_19 = { label: "1Q19", from: "2019-01", to: "2019-03" };
    const q1_20 = { label: "1Q20", from: "2020-01", to: "2020-03" };
    const old = testDriver([line("us", ["US"], 100_000, 110_000)], { categories: masks, current: q1_20, prior: q1_19 });
    const f = foldCompany({ driver: old, market: marketContext(syntheticCells("2018-12", "2020-03")), fx: { current: fxAt(1200, q1_20), prior: fxAt(1150, q1_19) } });
    expect(f.lines[0].market!.withheld!.kind).toBe("definition_break");
  });

  it("withhold a market too small to carry a growth rate", () => {
    // One partner, one line, $1mn a month is the bar; half that is under it.
    const small: CategoryBasis = { groups: [{ id: "kids", label: "Children's", buckets: ["skincare"], compared: true }], rationale: "test" };
    const cells = syntheticCells("2025-01", "2026-06").map((c) => (c.partner === "KG" ? { ...c, value: c.value / 4 } : c));
    const f = foldCompany({ driver: testDriver([line("kg", ["RUCA"], 100_000, 100_000)], { categories: small }), market: marketContext(cells), fx: FLAT_FX });
    // RUCA is six partners and Skincare two lines, so the base is far over $1mn — still read.
    expect(f.lines[0].market!.growth).toBeCloseTo(0, 12);
    const tiny = marketContext(syntheticCells("2025-01", "2026-06").map((c) => ({ ...c, value: c.value / 100 })));
    const g = foldCompany({ driver: testDriver([line("kg", ["UK"], 100_000, 100_000)], { categories: small }), market: tiny, fx: FLAT_FX });
    expect(g.lines[0].market!.withheld!.kind).toBe("small_base");
  });
});

describe("the small-base guard on company lines", () => {
  it("shows the values but no growth rate, and keeps the line in the mix by its contribution", () => {
    const small = SMALL_LINE_KRW_MN_PER_MONTH * 6 - 1;
    const d = testDriver([line("eu", ["EU27"], small, small * 6), line("us", ["US"], 300_000, 330_000)]);
    const f = foldCompany({ driver: d, market: ctxOf({ region: { EU27: 1.2, US: 1.1 } }), fx: FLAT_FX });
    const eu = f.lines.find((l) => l.id === "eu")!;
    expect(eu.smallBase).toBe(true);
    expect(eu.krw.growth).toBeNull();
    expect(eu.usd.growth).toBeNull();
    expect(eu.outgrowthPp).toBeNull();
    expect(eu.krw.current).toBe(small * 6);
    expect(eu.contribution!.companyPp).not.toBeNull();
    // Still in the mix: weights over both lines.
    const w = small / (small + 300_000);
    expect(f.mix!.marketGrowth).toBeCloseTo(w * 0.2 + (1 - w) * 0.1, 12);
    expect(f.lines.find((l) => l.id === "us")!.smallBase).toBe(false);
  });
});

describe("which months are compared", () => {
  // Months of different sizes, so only the right months give these rates: a
  // window shifted by one month, or a nowcast set against −11 months, reads
  // a different number.
  const g = { region: { US: 1.3 }, month: { "2025-01": 2, "2025-04": 3, "2025-07": 5, "2025-08": 7 } };
  const us = () => [line("us", ["US"], 100_000, 120_000)];
  const Q2_26 = { label: "2Q26", from: "2026-04", to: "2026-06" };
  const Q2_25 = { label: "2Q25", from: "2025-04", to: "2025-06" };
  const Q_FX = { current: fxAt(1400, Q2_26), prior: fxAt(1400, Q2_25) };

  it("reads H1 against H1 a year earlier — January to June of each year, no other month", () => {
    const f = foldCompany({ driver: testDriver(us()), market: ctxOf(g), fx: FLAT_FX });
    // H1 2025: 2 + 1 + 1 + 3 + 1 + 1 = 9 units; H1 2026: 6 × 1.3 = 7.8.
    expect(f.lines[0].market!.growth).toBeCloseTo(7.8 / 9 - 1, 12);
  });

  it("reads a quarter against the same quarter a year earlier", () => {
    const f = foldCompany({ driver: testDriver(us(), { current: Q2_26, prior: Q2_25 }), market: ctxOf(g), fx: Q_FX });
    // 2Q25: 3 + 1 + 1 = 5 units; 2Q26: 3 × 1.3 = 3.9.
    expect(f.lines[0].market!.growth).toBeCloseTo(3.9 / 5 - 1, 12);
  });

  it("sets the quarter not yet filed against the same months twelve months earlier", () => {
    const n = nowcast(testDriver(us()), ctxOf(g, undefined, "2026-08"))!;
    expect(n.monthsIn).toEqual(["2026-07", "2026-08"]);
    // Jul–Aug 2025: 5 + 7 = 12 units; Jul–Aug 2026: 2 × 1.3 = 2.6.
    expect(n.marketGrowth).toBeCloseTo(2.6 / 12 - 1, 12);
  });

  it("divides the small-base bar by the period's months: ₩3bn for a quarter, ₩6bn for a half", () => {
    // ₩4bn of prior revenue is ₩1.33bn a month over a quarter, ₩0.67bn over a half.
    const quarter = foldCompany({ driver: testDriver([line("us", ["US"], 4_000, 5_000)], { current: Q2_26, prior: Q2_25 }), market: ctxOf(g), fx: Q_FX });
    expect(quarter.lines[0].smallBase).toBe(false);
    expect(quarter.lines[0].krw.growth).toBeCloseTo(0.25, 12);
    const half = foldCompany({ driver: testDriver([line("us", ["US"], 4_000, 5_000)]), market: ctxOf(g), fx: FLAT_FX });
    expect(half.lines[0].smallBase).toBe(true);
    expect(half.lines[0].krw.growth).toBeNull();
  });

  it("weighs categories by the PRIOR split in the quarter not yet filed, exactly as in the mix", () => {
    const cats: CategoryBasis = {
      groups: [
        { id: "skin", label: "Skin", buckets: ["skincare"], compared: true, weight: { prior: 1, current: 3 } },
        { id: "colour", label: "Colour", buckets: ["makeup"], compared: true, weight: { prior: 3, current: 1 } },
      ],
      rationale: "test",
    };
    const ctx = ctxOf({ bucket: { skincare: 1.5 } }, undefined, "2026-08");
    // Skincare +50%, makeup flat. Prior split 0.25 / 0.75 in both; the current split (0.75 / 0.25) is in neither.
    expect(nowcast(testDriver(us(), { categories: cats }), ctx)!.marketGrowth).toBeCloseTo(0.25 * 0.5, 12);
    expect(foldCompany({ driver: testDriver(us(), { categories: cats }), market: ctx, fx: FLAT_FX }).mix!.marketGrowth).toBeCloseTo(0.25 * 0.5, 12);
  });
});

describe("category weights", () => {
  const cats: CategoryBasis = {
    groups: [
      { id: "skin", label: "Skin", buckets: ["skincare", "functional"], compared: true, weight: { prior: 60, current: 70 } },
      { id: "colour", label: "Colour", buckets: ["makeup"], compared: true, weight: { prior: 40, current: 30 } },
      { id: "devices", label: "Devices", buckets: [], compared: false, weight: { prior: 50, current: 25 } },
    ],
    rationale: "test",
  };
  const g = { bucket: { skincare: 1.1, functional: 1.1, makeup: 1.5 } };

  it("weigh disclosed category groups by the base period's split", () => {
    const f = foldCompany({ driver: testDriver([line("us", ["US"], 100_000, 120_000)], { categories: cats }), market: ctxOf(g), fx: FLAT_FX });
    const m = f.lines[0].market!;
    expect(m.weighted).toBe(true);
    expect(m.groups.map((x) => [x.id, x.weight])).toEqual([
      ["skin", 0.6],
      ["colour", 0.4],
    ]);
    expect(m.growth).toBeCloseTo(0.6 * 0.1 + 0.4 * 0.5, 12);
    // The current-weight variant uses the current split.
    expect(f.mix!.currentWeights.marketGrowth).toBeCloseTo(0.7 * 0.1 + 0.3 * 0.5, 12);
    // Category coverage counts the unmatched slice against the comparison.
    expect(f.mix!.categoryCoverage!.prior).toBeCloseTo(100 / 150, 12);
    expect(f.mix!.categoryCoverage!.current).toBeCloseTo(100 / 125, 12);
  });

  it("pool the categories, unweighted, when no split is disclosed", () => {
    const pooled: CategoryBasis = { groups: cats.groups.slice(0, 2).map(({ weight: _, ...x }) => x), rationale: "test" };
    const f = foldCompany({ driver: testDriver([line("us", ["US"], 100_000, 120_000)], { categories: pooled }), market: ctxOf(g), fx: FLAT_FX });
    const nSkin = codesFor(["skincare", "functional"]).length;
    const nMake = codesFor(["makeup"]).length;
    expect(f.lines[0].market!.weighted).toBe(false);
    expect(f.lines[0].market!.growth).toBeCloseTo((nSkin * 1.1 + nMake * 1.5) / (nSkin + nMake) - 1, 12);
  });

  it("name an unread destination once, at its coverage across all the compared categories", () => {
    const skip = (p: string, hs10: string, period: string) => p === "US" && period === "2026-02" && codesFor(["makeup"]).includes(hs10);
    const f = foldCompany({ driver: testDriver([line("us", ["US"], 100_000, 120_000)], { categories: cats }), market: ctxOf(g, skip), fx: FLAT_FX });
    expect(f.lines[0].market!.withheld!.gaps).toEqual(["United States: 0 of 1 read in Feb 2026"]);
  });
});

describe("category coverage in the sentence's limit", () => {
  it("says how much of the business the compared categories cover when it is not nearly all", () => {
    const apr = driverById("apr")!;
    const f = foldCompany({ driver: apr, market: ctxOf({ region: { US: 1.5 } }), fx: { current: fxAt(1500, apr.current), prior: fxAt(1400, apr.prior) } });
    // Cosmetics was 227,062 of 327,734 (with devices and other) in 2Q25.
    expect(f.mix!.categoryCoverage!.prior).toBeCloseTo(227_062 / (227_062 + 90_049 + 10_623), 12);
    expect(f.readsAs!.limit).toMatch(/The compared categories are 69% of 2Q25 revenue by business; the rest has no export comparator\./);
    const dalba = driverById("dalba-global")!;
    const g = foldCompany({ driver: dalba, market: ctxOf({}, undefined, dalba.current.to), fx: { current: fxAt(1480, dalba.current), prior: fxAt(1420, dalba.prior) } });
    expect(g.readsAs!.limit).not.toMatch(/compared categories/);
  });

  it("never calls an elimination line a small base", () => {
    const f = foldCompany({ driver: driverById("cosmax")!, market: ctxOf({}), fx: FLAT_FX });
    expect(f.lines.find((l) => l.id === "elimination")!.smallBase).toBe(false);
  });
});

describe("the ODM path", () => {
  it("compares the Korea parent with all-cosmetics exports to the World; overseas plants are not compared", () => {
    // The H1 2026 record, as it was on the board on 6 Oct 2026 (archived since its 3Q26 record shipped).
    const cosmax = recordOnBoard("cosmax", "2026-10-06")!;
    const f = foldCompany({ driver: cosmax, market: ctxOf({ region: { US: 1.3, CN: 1.3, ROW: 1.3, JP: 1.3 } }), fx: FLAT_FX });
    const parent = f.lines.find((l) => l.id === "parent")!;
    expect(parent.compared).toBe(true);
    expect(parent.regions.map((r) => r.key)).toEqual(["WORLD"]);
    // World = every named partner + Rest of world; here the four regions
    // above and Rest of world grew 30%, the rest not at all.
    expect(parent.market!.growth).toBeGreaterThan(0);
    expect(f.lines.filter((l) => l.compared).map((l) => l.id)).toEqual(["parent"]);
    for (const id of ["asia", "us", "korea_other", "elimination"]) expect(f.lines.find((l) => l.id === id)!.compared, id).toBe(false);
    expect(f.mix!.coverage.prior).toBeCloseTo(783_233.6 / 1_212_134.8, 12);
    expect(f.mix!.company.usd.growth).toBeCloseTo(941_655.4 / 783_233.6 - 1, 12);
    // No destination match is claimed: an ODM's comparator is total cosmetics exports to the World.
    // One line against the World has no mix to name: the table's "World cosmetics exports", not "at its H1 2025 mix".
    expect(f.readsAs!.text).toMatch(/^Cosmax's Korea-entity revenue rose 20\.2% in USD \(H1 2026 against H1 2025\); Korea's total cosmetics exports to the World (rose|fell) /);
    expect(f.readsAs!.text).not.toMatch(/mix/);
    expect(f.readsAs!.text).not.toMatch(/same destinations/);
  });

  it("World growth equals the growth of every named partner plus Rest of world", () => {
    // The H1 2026 record, as it was on the board on 6 Oct 2026 (archived since its 3Q26 record shipped).
    const f = foldCompany({ driver: recordOnBoard("kolmar-korea", "2026-10-06")!, market: ctxOf({ region: { US: 2 } }), fx: FLAT_FX });
    const named = NAMED_PARTNERS.length;
    const lines = BASES.all.buckets.flatMap((b) => b.codes).length;
    const prior = lines * (named * BASE + ROW_BASE);
    const cur = lines * (named * BASE + BASE + ROW_BASE); // the US doubles
    expect(f.lines[0].market!.growth).toBeCloseTo(cur / prior - 1, 12);
  });

  it("carries C&C's Makeup comparison as a labelled secondary beside the default", () => {
    // The H1 2026 record, as it was on the board on 6 Oct 2026 (archived since its 3Q26 record shipped).
    const f = foldCompany({ driver: recordOnBoard("cnc-intl", "2026-10-06")!, market: ctxOf({ bucket: { makeup: 1.1, skincare: 1.4, functional: 1.4, sheet_masks: 1.4, other: 1.4 } }), fx: FLAT_FX });
    expect(f.mix!.marketGrowth).toBeGreaterThan(0.3);
    expect(f.secondary!.label).toMatch(/Makeup/);
    expect(f.secondary!.mix!.marketGrowth).toBeCloseTo(0.1, 12);
    expect(f.secondary!.markets).toHaveLength(1);
  });

  it("carries Genic's Skincare + Functional & sun care + Sheet masks comparison as a labelled secondary beside the default", () => {
    const g = { bucket: { skincare: 1.2, functional: 1.2, sheet_masks: 1.2, makeup: 2.0, other: 2.0 } };
    // The H1 2026 record, as it was on the board on 6 Oct 2026 (archived since its 3Q26 record shipped).
    const f = foldCompany({ driver: recordOnBoard("genic", "2026-10-06")!, market: ctxOf(g), fx: FLAT_FX });
    // The default stays all cosmetics to the World — here pulled up by makeup and other.
    expect(f.mix!.marketGrowth).toBeGreaterThan(0.3);
    expect(f.readsAs!.text).toMatch(/^Genic's Korea-entity revenue .*Korea's total cosmetics exports to the World/);
    expect(f.secondary!.label).toMatch(/Skincare, Functional & sun care and Sheet masks/);
    expect(f.secondary!.mix!.marketGrowth).toBeCloseTo(0.2, 12);
    expect(f.secondary!.markets.map((m) => m.lineId)).toEqual(["parent"]);
    // Same company growth on both, so the context difference is the default's plus the market gap.
    expect(f.secondary!.mix!.outgrowthPp! - f.mix!.outgrowthPp!).toBeCloseTo((f.mix!.marketGrowth! - 0.2) * 100, 9);
  });

  it("withholds a context comparison with the default when Korea Customs is unavailable", () => {
    const f = foldCompany({ driver: driverById("genic")!, market: null, marketUnavailable: "not connected", fx: FLAT_FX });
    expect(f.mix!.marketGrowth).toBeNull();
    expect(f.secondary!.mix!.marketGrowth).toBeNull();
  });
});

describe("iFamily SC — not disclosed", () => {
  it("shows its own growth with no market comparison, no mix and no nowcast", () => {
    // The H1 2026 record, as it was on the board on 6 Oct 2026 (archived since its 3Q26 record shipped).
    const d = recordOnBoard("ifamily-sc", "2026-10-06")!;
    const ctx = ctxOf();
    const f = foldCompany({ driver: d, market: ctx, fx: FLAT_FX });
    expect(f.disclosure).toBe("not_disclosed");
    expect(f.mix).toBeNull();
    expect(f.readsAs).toBeNull();
    expect(f.lines.every((l) => !l.compared && l.market === null)).toBe(true);
    expect(f.lines.find((l) => l.id === "exports")!.notCompared).toMatch(/No destination is disclosed/);
    expect(f.total.krw.growth).toBeCloseTo(113_507.4 / 112_053.4 - 1, 12);
    expect(f.state).toBe("complete");
    const n = nowcast(d, ctx)!;
    expect(n.state).toBe("not_disclosed");
    expect(n.marketGrowth).toBeNull();
  });
});

describe("the templated sentence", () => {
  it("states the numbers and its limit, never a verdict", () => {
    const d = testDriver([line("us", ["US"], 1_000_000, 1_500_000), line("korea", [], 1_000_000, 1_000_000)]);
    const f = foldCompany({ driver: d, market: ctxOf({ region: { US: 1.2 } }), fx: { current: fxAt(1500, H1_26), prior: fxAt(1400, H1_25) } });
    // One compared line (US) has no mix: the sentence names its comparator and claims no mix.
    expect(f.readsAs!.text).toBe(
      "Test Co's compared revenue (the lines with an export comparator) rose 40.0% in USD (H1 2026 against H1 2025); Korea's exports to the United States in its categories rose 20.0% — a difference of +20.0pp.",
    );
    // Two compared lines are weighed at the base period's mix, and say so.
    const two = testDriver([line("us", ["US"], 1_000_000, 1_500_000), line("jp", ["JP"], 1_000_000, 1_000_000), line("korea", [], 1_000_000, 1_000_000)]);
    const f2 = foldCompany({ driver: two, market: ctxOf({ region: { US: 1.2 } }), fx: FLAT_FX });
    expect(f2.readsAs!.text).toMatch(/; Korea's exports to those lines' regions in its categories, at its H1 2025 mix, rose 10\.0% — /);
    expect(f.readsAs!.limit).toMatch(/^Covers 50% of H1 2025 revenue\. Exports are Korea-reported shipments, not the company's sales/);
    expect(f.readsAs!.text).not.toMatch(/outperform|beat|strong|weak|good|bad/i);
  });
});

describe("every declared company folds", () => {
  it("on complete data: each disclosed company gets a mix and a sentence", () => {
    // Read through Sep 2026: the 3Q26 records (CLIO, Manyo, Silicon2) need the quarter's three months.
    const ctx = ctxOf({ region: { US: 1.3, JP: 1.1, CN: 0.9, EU27: 1.4, UK: 1.6, ME: 1.2, RUCA: 1.1, ASEAN: 1.2, HK: 1.0, TW: 1.1, ROW: 1.3 } }, undefined, "2026-09");
    for (const id of ["apr", "dalba-global", "vt", "clio", "manyo", "silicon2", "amorepacific", "lg-hnh", "cosmax", "kolmar-korea", "cosmecca", "cnc-intl", "genic"]) {
      const d = driverById(id)!;
      const f = foldCompany({ driver: d, market: ctx, fx: { current: fxAt(1480, d.current), prior: fxAt(1420, d.prior) } });
      expect(f.state, id).toBe("complete");
      expect(f.mix!.marketGrowth, id).not.toBeNull();
      expect(f.mix!.withheld, id).toEqual([]);
      expect(f.readsAs, id).not.toBeNull();
      const c = f.lines.filter((l) => l.compared);
      expect(c.reduce((s, l) => s + l.contribution!.marketPp!, 0), id).toBeCloseTo(f.mix!.marketGrowth! * 100, 9);
    }
  });
});

describe("the quarter not yet filed", () => {
  const d = testDriver([line("us", ["US"], 100_000, 300_000), line("jp", ["JP"], 100_000, 100_000), line("korea", [], 500_000, 500_000)]);
  const g = { region: { US: 1.2, JP: 1.4 } };
  const Q2_26 = { label: "2Q26", from: "2026-04", to: "2026-06" };
  const Q2_25 = { label: "2Q25", from: "2025-04", to: "2025-06" };
  const Q3_26 = { label: "3Q26", from: "2026-07", to: "2026-09" };
  const Q3_25 = { label: "3Q25", from: "2025-07", to: "2025-09" };

  it("reads the oldest quarter not yet filed at the filed comparison's BASE mix", () => {
    const n = nowcast(d, ctxOf(g, undefined, "2026-08"))!;
    expect(n.quarter).toBe("2026-Q3");
    expect(n.label).toBe("3Q26");
    expect([n.months, n.of]).toEqual([2, 3]);
    expect(n.monthsIn).toEqual(["2026-07", "2026-08"]);
    expect(n.weights).toBe("prior");
    expect(n.base).toBe("H1 2025");
    expect(n.weightsLabel).toBe("H1 2025 revenue shares");
    // Base shares 0.5 / 0.5 (the latest mix, 0.75 / 0.25, would give 25%).
    expect(n.lines.map((l) => l.weight)).toEqual([0.5, 0.5]);
    expect(n.marketGrowth).toBeCloseTo(0.5 * 0.2 + 0.5 * 0.4, 12);
    expect(n.state).toBe("ok");
    expect(n.linesDiffer).toBe(false);
    // The months published lead: a fact for those months, never a projection of the quarter.
    expect(n.note).toBe(
      "3Q26, Jul–Aug 2026 (2 of 3 months): exports to the compared lines' regions against Jul–Aug 2025, weighted by H1 2025 revenue shares, as the filed comparison beside it is. A market reading, not a revenue estimate.",
    );
  });

  it("weighs each line exactly as the filed column's mix does", () => {
    const ctx = ctxOf(g, undefined, "2026-08");
    const f = foldCompany({ driver: d, market: ctx, fx: FLAT_FX });
    const n = nowcast(d, ctx)!;
    const cmp = f.lines.filter((l) => l.compared);
    const base = cmp.reduce((s, l) => s + l.krw.prior, 0);
    expect(n.lines.map((l) => [l.id, l.weight])).toEqual(cmp.map((l) => [l.id, l.krw.prior / base]));
    // And the contributions agree: each line's market pp is its weight × its own market growth.
    for (const l of cmp) expect(l.contribution!.marketPp! / (l.market!.growth! * 100)).toBeCloseTo(n.lines.find((x) => x.id === l.id)!.weight, 12);
  });

  it("is, at all three months on the same lines and base revenue, the filed column's market term (the identity) — a real filing of the quarter brings its own base", () => {
    // Months of different sizes and a weighted category split, so only the identical rule gives the identical number.
    const cats: CategoryBasis = {
      groups: [
        { id: "skin", label: "Skin", buckets: ["skincare"], compared: true, weight: { prior: 1, current: 3 } },
        { id: "colour", label: "Colour", buckets: ["makeup"], compared: true, weight: { prior: 3, current: 1 } },
      ],
      rationale: "test",
    };
    const lines = [line("us", ["US"], 120_000, 300_000), line("eu", ["EU27", "UK"], 80_000, 90_000), line("korea", [], 500_000, 500_000)];
    const ctx = ctxOf({ region: { US: 1.3, EU27: 1.1, UK: 1.6 }, bucket: { skincare: 1.4 }, month: { "2025-07": 2, "2026-09": 3 } }, undefined, "2026-09");
    const n = nowcast(testDriver(lines, { current: Q2_26, prior: Q2_25, categories: cats }), ctx)!;
    expect([n.label, n.months]).toEqual(["3Q26", 3]);
    const filed = foldCompany({ driver: testDriver(lines, { current: Q3_26, prior: Q3_25, categories: cats }), market: ctx, fx: { current: fxAt(1400, Q3_26), prior: fxAt(1400, Q3_25) } });
    expect(n.marketGrowth).toBeCloseTo(filed.mix!.marketGrowth!, 12);
  });

  it("never shows a quarter the card already holds: a record on 3Q26 reads 4Q26, blank until a month of it is read", () => {
    const filed = testDriver(d.lines, { current: Q3_26, prior: Q3_25 });
    const n = nowcast(filed, ctxOf(g, undefined, "2026-09"))!;
    expect(n.quarter).toBe("2026-Q4");
    expect(n.state).toBe("no_data");
    expect(n.note).toBe("No month of 4Q26 is read in full yet.");
    // Pinned to the quarter it filed: no reading at all, not a second 3Q26.
    expect(nowcast(filed, ctxOf(g, undefined, "2026-09"), { quarter: "2026-Q3" })).toBeNull();
    // October read: 4Q26, one month.
    expect(nowcast(filed, ctxOf(g, undefined, "2026-10"))!.monthsIn).toEqual(["2026-10"]);
  });

  it("keeps 3Q26 for a name still on H1 2026 after September — all three months — until its own card moves", () => {
    const n = nowcast(d, ctxOf(g, undefined, "2026-10"))!;
    expect(n.quarter).toBe("2026-Q3");
    expect(n.monthsIn).toEqual(["2026-07", "2026-08", "2026-09"]);
    expect(n.state).toBe("ok");
    expect(n.note).toMatch(/^3Q26, Jul–Sep 2026 \(all 3 months\): exports .* against Jul–Sep 2025,/);
  });

  it("names the first quarter after a filed period", () => {
    expect(quarterAfter("2026-06")).toBe("2026-Q3");
    expect(quarterAfter("2026-09")).toBe("2026-Q4");
    expect(quarterAfter("2026-12")).toBe("2027-Q1");
    // A period ending mid-quarter: the quarter it touches is not "not yet filed".
    expect(quarterAfter("2026-05")).toBe("2026-Q3");
    expect(quarterWindow("2026-Q3")).toEqual({ from: "2025-07", to: "2026-09" });
  });

  it("can be pinned to a quarter not yet filed, never to one already filed", () => {
    const n = nowcast(d, ctxOf(g, undefined, "2026-10"), { quarter: "2026-Q4" })!;
    expect(n.monthsIn).toEqual(["2026-10"]);
    expect(nowcast(d, ctxOf(g, undefined, "2026-08"), { quarter: "2026-Q2" })).toBeNull();
  });

  it("stops at the board month: a partner's newest month not read moves the quarter back a month", () => {
    const n = nowcast(d, ctxOf(g, (p, _h, period) => p === "JP" && period === "2026-08", "2026-08"))!;
    expect(n.monthsIn).toEqual(["2026-07"]);
    expect(n.state).toBe("ok");
  });

  it("has no reading (partial) when an older month of the quarter is not fully read", () => {
    const n = nowcast(d, ctxOf(g, (p, _h, period) => p === "JP" && period === "2026-07", "2026-08"))!;
    expect(n.monthsIn).toEqual(["2026-07", "2026-08"]);
    expect(n.state).toBe("partial");
    expect(n.marketGrowth).toBeNull();
    expect(n.gaps).toEqual([expect.stringMatching(/^Line jp: .* Japan: 0 of 1 read in Jul 2026\.$/)]);
  });

  it("has a no_lines state — never 'ok' with no figure — when no line is compared", () => {
    const none = testDriver([line("kr", [], 100_000, 120_000, "none")]);
    const n = nowcast(none, ctxOf(g, undefined, "2026-08"))!;
    expect(n.state).toBe("no_lines");
    expect(n.marketGrowth).toBeNull();
    expect(n.lines).toEqual([]);
    expect(n.note).toBe("No revenue line is compared for 3Q26, so there is no mix to weigh exports by.");
  });

  it("says so when nothing of the quarter is read", () => {
    const n = nowcast(d, ctxOf(g, undefined, "2026-06"))!;
    expect(n.quarter).toBe("2026-Q3");
    expect(n.state).toBe("no_data");
    expect(n.note).toBe("No month of 3Q26 is read in full yet.");
  });

  it("applies the register on the quarter's own window — the same quarter a year earlier through the quarter", () => {
    const withSeries = testDriver([line("us", ["US"], 100_000, 300_000, undefined, { historySeries: "t.us" }), line("jp", ["JP"], 300_000, 100_000, undefined, { historySeries: "t.jp" })]);
    const ev = (id: string, day: string, series: string) =>
      ({ id, marker: "X", date: { from: day, to: day }, precision: "day", lines: [series], kind: "perimeter_in", effect: "withhold", label: id, text: id, source: "test" }) as unknown as HistoryEvent;
    const ctx = ctxOf(g, undefined, "2026-08");
    // In H1 2025–H1 2026, not in 3Q25–3Q26: out of the filed comparison, in the quarter — and the quarter says its lines differ.
    const early = nowcast(withSeries, ctx, { events: [ev("early", "2025-05-15", "t.us")] })!;
    expect(early.lines.map((l) => l.id)).toEqual(["us", "jp"]);
    expect(early.linesDiffer).toBe(true);
    expect(applyRegister(withSeries, [ev("early", "2025-05-15", "t.us")]).lines.filter(isCompared).map((l) => l.id)).toEqual(["jp"]);
    // In 3Q25–3Q26 only: the quarter drops the line, and reweighs the rest over their own base revenue.
    const late = nowcast(withSeries, ctx, { events: [ev("late", "2026-08-01", "t.jp")] })!;
    expect(late.lines.map((l) => [l.id, l.weight])).toEqual([["us", 1]]);
    expect(late.marketGrowth).toBeCloseTo(0.2, 12);
    expect(late.linesDiffer).toBe(true);
    // Nothing touched: the same lines as the filed comparison.
    expect(nowcast(withSeries, ctx)!.linesDiffer).toBe(false);
  });

  it("knows its quarters", () => {
    expect(quarterMonths("2026-Q4")).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(() => quarterMonths("2026-Q5")).toThrow();
  });
});

describe("the rule before the change (the one-time What changed line only)", () => {
  it("read the board month's quarter at the LATEST disclosed mix", () => {
    const d = testDriver([line("us", ["US"], 100_000, 300_000), line("jp", ["JP"], 100_000, 100_000), line("korea", [], 500_000, 500_000)]);
    const ctx = ctxOf({ region: { US: 1.2, JP: 1.4 } }, undefined, "2026-08");
    expect(quarterBeforeMethod(d, ctx)).toEqual({ quarter: "2026-Q3", marketGrowth: expect.closeTo(0.75 * 0.2 + 0.25 * 0.4, 12) });
    expect(quarterBeforeMethod(driverById("ifamily-sc")!, ctx)).toBeNull();
  });
});

describe("nowcastAsOf — a past day's reading from banked vintages", () => {
  const d = testDriver([line("us", ["US"], 100_000, 300_000), line("jp", ["JP"], 100_000, 100_000)]);
  const cells = syntheticCells("2025-01", "2026-08", { region: { US: 1.2, JP: 1.4 } });
  // Everything banked on 1 Oct except Aug 2026, banked on 2 Oct; on 5 Oct
  // Korea Customs revised the US's July 2026 to 1.5× (from 1.2×).
  const vintages: TradeVintage[] = [
    ...cells.map((c) => ({ partner: c.partner, hs10: c.hs10, period: c.period, value: c.value, qty: c.qty, firstSeen: c.period === "2026-08" ? "2026-10-02" : "2026-10-01" })),
    ...cells
      .filter((c) => c.partner === "US" && c.period === "2026-07")
      .map((c) => ({ partner: c.partner, hs10: c.hs10, period: c.period, value: BASE * 1.5, qty: c.qty, firstSeen: "2026-10-05" })),
  ];

  it("rebuilds each cell's latest vintage as of the date, and counts its vintages", () => {
    const at1 = cellsAsOf(vintages, "2026-10-01");
    expect(at1.some((c) => c.period === "2026-08")).toBe(false);
    const at5 = cellsAsOf(vintages, "2026-10-05");
    const usJul = at5.find((c) => c.partner === "US" && c.period === "2026-07")!;
    expect(usJul.value).toBe(BASE * 1.5);
    expect(usJul.first).toBe(BASE * 1.2);
    expect(usJul.vintages).toBe(2);
  });

  it("says what the board could have known on each day", () => {
    // 1 Oct: only July banked. Base shares 0.5 / 0.5.
    const n1 = nowcastAsOf(d, vintages, "2026-10-01")!;
    expect(n1.asOf).toBe("2026-10-01");
    expect(n1.monthsIn).toEqual(["2026-07"]);
    expect(n1.marketGrowth).toBeCloseTo(0.5 * 0.2 + 0.5 * 0.4, 12);
    // 2 Oct: August in, July as first read.
    expect(nowcastAsOf(d, vintages, "2026-10-02")!.monthsIn).toEqual(["2026-07", "2026-08"]);
    // 5 Oct: the US July revision moves the US to (1.5 + 1.2) / 2 − 1.
    const n5 = nowcastAsOf(d, vintages, "2026-10-05")!;
    expect(n5.marketGrowth).toBeCloseTo(0.5 * 0.35 + 0.5 * 0.4, 12);
    // Pinning the quarter gives the same answer here; pinning a filed one gives none.
    expect(nowcastAsOf(d, vintages, "2026-10-05", { quarter: "2026-Q3" })!.marketGrowth).toBeCloseTo(n5.marketGrowth!, 12);
    expect(nowcastAsOf(d, vintages, "2026-10-05", { quarter: "2026-Q2" })).toBeNull();
  });

  it("reproduces a past day with the record that was on the board that day — the archive's, not today's", () => {
    // The record on the board until 3 Oct weighed US and JP 1 : 3; a re-transcription then replaced it.
    const old = testDriver([line("us", ["US"], 100_000, 300_000), line("jp", ["JP"], 300_000, 100_000)]);
    const archive = [{ record: old, until: "2026-10-03" }];
    const on = (date: string) => recordOnBoard("test", date, [d], archive)!;
    expect(on("2026-10-03")).toBe(old);
    expect(on("2026-10-04")).toBe(d);
    expect(nowcastAsOf(on("2026-10-02"), vintages, "2026-10-02")!.marketGrowth).toBeCloseTo(0.25 * 0.2 + 0.75 * 0.4, 12);
    expect(nowcastAsOf(on("2026-10-05"), vintages, "2026-10-05")!.marketGrowth).toBeCloseTo(0.5 * 0.35 + 0.5 * 0.4, 12);
    expect(recordOnBoard("nobody", "2026-10-05", [d], archive)).toBeNull();
  });

  it("applies only the register events on the board that day: an event added later carries the day it joined (`declared`)", () => {
    const withSeries = testDriver([line("us", ["US"], 100_000, 300_000, undefined, { historySeries: "t.us" }), line("jp", ["JP"], 100_000, 100_000, undefined, { historySeries: "t.jp" })]);
    // A JP perimeter change in Aug 2026 (inside 3Q25–3Q26), added to the register on 4 Oct.
    const ev = {
      id: "late",
      marker: "X",
      date: { from: "2026-08-01", to: "2026-08-01" },
      precision: "day",
      lines: ["t.jp"],
      kind: "perimeter_in",
      effect: "withhold",
      label: "late",
      text: "late",
      source: "test",
      declared: "2026-10-04",
    } as unknown as HistoryEvent;
    const ids = (date: string, events: HistoryEvent[]) => nowcastAsOf(withSeries, vintages, date, { events })!.lines.map((l) => l.id);
    // 2 Oct: not on the register yet, so JP was read; 5 Oct: it was, so JP was not.
    expect(ids("2026-10-02", [ev])).toEqual(["us", "jp"]);
    expect(ids("2026-10-05", [ev])).toEqual(["us"]);
    expect(registerAsOf([ev], "2026-10-03")).toEqual([]);
    expect(registerAsOf([ev], "2026-10-04")).toEqual([ev]);
    // Undated: on the register from the start of the method.
    const undated = { ...ev, declared: undefined };
    expect(ids("2026-10-02", [undated])).toEqual(["us"]);
    expect(registerAsOf(null, "2026-10-02")).toBeNull();
  });

  it("says nothing had been banked before the first read", () => {
    const n = nowcastAsOf(d, vintages, "2026-09-30")!;
    expect(n.state).toBe("no_data");
    expect(n.note).toBe("Nothing for 3Q26 had been banked by the end of 2026-09-30 (KST).");
  });

  it("says no month was read in full — not 'nothing banked' — when a named partner was banked only later", () => {
    // Live, 4 Oct 2026: every month was banked except the Russia–Central Asia partners, first read on 5 Oct, so
    // no month had World and every named partner — the board month the quarter stops at.
    const late = new Set(["RU", "KZ"]);
    const v = vintages.map((x) => (late.has(x.partner) ? { ...x, firstSeen: "2026-10-05" } : x));
    const n4 = nowcastAsOf(d, v, "2026-10-04")!;
    expect(n4.state).toBe("no_data");
    expect(n4.note).toBe("No month of 3Q26 was read in full (World and every named partner, every line) by the end of 2026-10-04 (KST).");
    expect(n4.note).not.toMatch(/banked/);
    // The next day the partners are in, and the quarter is there.
    expect(nowcastAsOf(d, v, "2026-10-05")!.state).toBe("ok");
  });

  it("rebuilds a day before a destination was named on the regions then on the board (Australia, first read 15 Oct 2026, on the board from its `named` day)", () => {
    // Live: every Australia cell, Jan 2002 on, was first seen on 15 Oct 2026; everything else earlier. Until it went
    // live (`firstRead.named`, the deploy day) Australia was inside Rest of world: the board month did not wait for
    // it, and a line naming it compared what the board then named.
    const named = regionByKey("AU").firstRead!.named;
    const eve = new Date(Date.parse(`${named}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    expect(named > "2026-10-15").toBe(true);
    const g = { region: { JP: 1.4, AU: 1.6, ME: 1.3, ROW: 1.1 } };
    const au = syntheticCells("2025-01", "2026-08", g).map((c) => ({
      partner: c.partner,
      hs10: c.hs10,
      period: c.period,
      value: c.value,
      qty: c.qty,
      firstSeen: c.partner === "AU" ? "2026-10-15" : "2026-10-01",
    }));
    const rec = testDriver([line("apac", ["JP", "AU"], 100_000, 100_000), line("other", ["AU", "ME", "ROW"], 100_000, 100_000)]);
    const before = nowcastAsOf(rec, au, "2026-10-10")!;
    expect(before.state).toBe("ok");
    expect(before.monthsIn).toEqual(["2026-07", "2026-08"]);
    expect(before.lines.map((l) => l.regions.map((r) => r.key))).toEqual([["JP"], ["ME", "ROW"]]);
    expect(before.lines[0].market.growth).toBeCloseTo(0.4, 12);
    // Rest of world then held Australia: (ME 10 × 1.3 + ROW 5 × 1.1 + AU 1 × 1.6) ÷ (10 + 5 + 1) − 1.
    expect(before.lines[1].market.growth).toBeCloseTo((13 + 5.5 + 1.6) / 16 - 1, 12);
    // From 15 Oct, the day it was read, to the eve of `named`: banked, but the board still held it inside Rest of
    // world — read as that day's board.
    for (const day of ["2026-10-15", eve]) {
      const read = nowcastAsOf(rec, au, day)!;
      expect(read.lines.map((l) => l.regions.map((r) => r.key)), day).toEqual([["JP"], ["ME", "ROW"]]);
      expect(read.lines.map((l) => l.market.growth), day).toEqual(before.lines.map((l) => l.market.growth));
      expect(regionsOn(day).map((r) => r.key), day).not.toContain("AU");
    }
    expect(regionsOn(named).map((r) => r.key)).toContain("AU");
    // From `named`: Australia is its own destination; the line that sums Rest of world keeps its sum.
    const after = nowcastAsOf(rec, au, named)!;
    expect(after.state).toBe("ok");
    expect(after.lines.map((l) => l.regions.map((r) => r.key))).toEqual([["JP", "AU"], ["AU", "ME", "ROW"]]);
    expect(after.lines[0].market.growth).toBeCloseTo(0.5, 12);
    expect(after.lines[1].market.growth).toBeCloseTo(before.lines[1].market.growth!, 12);
  });

  it("reads the months the reconstruction needs, with the year before", () => {
    expect(trackRecordMonths("2026-11-12", "2026-Q3")).toEqual(["2025-07", "2025-08", "2025-09", "2026-07", "2026-08", "2026-09"]);
    const m = trackRecordMonths("2026-10-05");
    expect(m).toContain("2026-05");
    expect(m).toContain("2026-10");
    expect(m).toContain("2025-05");
    expect(m).toHaveLength(12);
    // Each record's quarter not yet filed is read too, however far behind the date it lies.
    const q = trackRecordMonths("2027-02-20", undefined, ["2026-Q3"]);
    expect(q).toEqual(expect.arrayContaining(["2025-07", "2025-09", "2026-07", "2026-09", "2027-02", "2026-02"]));
  });
});

describe("stock against its own index", () => {
  const ret = (r: number) => ({ mom: null, qoq: null, ytd: r, yoy: null, "1m": r / 10, "3m": r / 3, "6m": null, "1y": r * 2 });
  const result = {
    asOf: "2026-10-01",
    periods: PERIOD_IDS.map((id) => ({ id, label: id.toUpperCase(), detail: `detail ${id}`, from: "2025-10-01", to: "2026-10-01" })),
    members: [
      { symbol: "278470.KS", returns: ret(0.3), flags: [{ kind: "break", caution: true, text: "An unadjusted corporate action." }, { kind: "gap_move", caution: false, text: "neutral" }] },
      { symbol: "237880.KQ", returns: ret(0.1), flags: [] },
    ],
    benchmarks: [
      { symbol: "^KS11", label: "KOSPI", returns: ret(0.2), levels: [] },
      { symbol: "^KQ11", label: "KOSDAQ", returns: ret(-0.1), levels: [] },
    ],
    excluded: [{ symbol: "018290.KQ", companyId: "vt", name: "VT Co.", basket: "new_wave", reason: "the provider read failed — HTTP 500" }],
  } as unknown as EquityIndexResult;

  it("measures a .KS ticker against KOSPI and a .KQ ticker against KOSDAQ, in percentage points", () => {
    const apr = stockExcess(result, driverById("apr")!);
    expect(apr.benchmark).toEqual({ symbol: "^KS11", label: "KOSPI" });
    expect(apr.periods.map((p) => p.id)).toEqual(EXCESS_PERIODS);
    expect(apr.periods.find((p) => p.id === "ytd")!.excessPp).toBeCloseTo(10, 9);
    expect(apr.periods.find((p) => p.id === "1y")!.excessPp).toBeCloseTo(20, 9);
    expect(apr.cautions).toEqual(["An unadjusted corporate action."]);
    const clio = stockExcess(result, driverById("clio")!);
    expect(clio.benchmark.symbol).toBe("^KQ11");
    expect(clio.periods.find((p) => p.id === "ytd")!.excessPp).toBeCloseTo(20, 9);
    expect(clio.error).toBeUndefined();
  });

  it("names a ticker whose prices could not be used", () => {
    const vt = stockExcess(result, driverById("vt")!);
    expect(vt.error).toMatch(/HTTP 500/);
    expect(vt.periods.every((p) => p.excessPp === null)).toBe(true);
  });

  it("names a missing benchmark, and a fold that did not run", () => {
    const noKospi = { ...result, benchmarks: [{ symbol: "^KS11", label: "KOSPI", returns: ret(0), levels: null, error: "HTTP 429" }] } as unknown as EquityIndexResult;
    expect(stockExcess(noKospi, driverById("apr")!).error).toBe("KOSPI not read: HTTP 429");
    expect(stockExcess(null, driverById("apr")!, "no KRX session calendar").error).toBe("no KRX session calendar");
  });

  it("uses only periods the price fold defines", () => {
    for (const id of EXCESS_PERIODS) expect(PERIOD_IDS).toContain(id);
  });
});

/**
 * The 1Y sparkline, on a real price fold: weekdays Jan 2025 to Mar 2026, so
 * the 1Y window (5 Mar 2025 to 5 Mar 2026) sits inside the fetched history.
 */
describe("the 1Y sparkline", () => {
  const days: string[] = [];
  for (let t = Date.parse("2025-01-02T00:00:00Z"); t <= Date.parse("2026-03-05T00:00:00Z"); t += 86_400_000) {
    const w = new Date(t).getUTCDay();
    if (w !== 0 && w !== 6) days.push(new Date(t).toISOString().slice(0, 10));
  }
  const series = (f: (d: string, i: number) => number, from = ""): DailyBar[] => days.filter((d) => d >= from).map((d, i) => ({ date: d, close: f(d, i) }));
  const mem = (symbol: string, bars: DailyBar[], listedOn = "2000-01-01"): MemberIn => ({ symbol, companyId: symbol, name: symbol, basket: "new_wave", listedOn, bars });
  const i0 = days.indexOf("2025-03-05");
  // A steady climb from the window's first session: +0.4 a session for UP,
  // +0.1% of the start a session for KOSPI — never near the ±30% limit.
  const ramp = (start: number, step: number) => (_: string, i: number) => (i < i0 ? start : start + (i - i0) * step);
  const fold = (memberSeries = true, kospi: DailyBar[] | null = series(ramp(1000, 1))) =>
    computeEquityIndex({
      baseDate: days[0],
      closedThrough: days[days.length - 1],
      holidays: { dates: new Set(), horizon: { start: 2030, end: 2030 } },
      // KOSDAQ is read in every case, so the session calendar always exists.
      benchmarks: [
        { symbol: "^KS11", label: "KOSPI", bars: kospi },
        { symbol: "^KQ11", label: "KOSDAQ", bars: series(() => 900) },
      ],
      members: [
        mem("UP.KS", series(ramp(100, 0.4))),
        // An unadjusted 2:1 on 2025-09-01, inside the window.
        mem("BRK.KS", series((d) => (d >= "2025-09-01" ? 50 : 100))),
        // Lists on 2025-06-02, inside the window.
        mem("NEW.KS", series(() => 100, "2025-06-02"), "2025-06-02"),
      ],
      lines: [{ id: "all", label: "All", basket: null, minMembersAtBase: 1, benchmark: "^KS11" }],
      memberSeries,
    });
  const r = fold();

  it("spans the 1Y excess period, start to latest close", () => {
    const w = sparkWindow(r)!;
    expect(w.dates[0]).toBe(r.periods.find((p) => p.id === "1y")!.from);
    expect(w.dates.at(-1)).toBe(r.asOf);
  });

  it("rebases the stock and its index to 100 on the first session, so the end gap is the 1Y excess", () => {
    const sp = stockSpark(r, "UP.KS", "^KS11")!;
    expect(sp.from).toBe(sparkWindow(r)!.dates[0]);
    expect(sp.stock[0]).toBe(100);
    expect(sp.index![0]).toBe(100);
    const n = sparkWindow(r)!.dates.length - 1;
    expect(sp.stock.at(-1)).toBeCloseTo(100 + n * 0.4, 1);
    expect(sp.index!.at(-1)).toBeCloseTo(100 + n * 0.1, 1);
    const m = r.members.find((x) => x.symbol === "UP.KS")!;
    const b = r.benchmarks[0];
    expect(sp.stock.at(-1)! - sp.index!.at(-1)!).toBeCloseTo((m.returns["1y"]! - b.returns["1y"]!) * 100, 1);
    expect(sp.startNote).toBeUndefined();
  });

  it("starts after a break inside the year, in the caution hue, rather than draw a split as a crash", () => {
    const sp = stockSpark(r, "BRK.KS", "^KS11")!;
    expect(sp.from).toBe("2025-09-01");
    expect(sp.stock[sparkWindow(r)!.dates.indexOf("2025-09-01")]).toBe(100);
    expect(sp.stock[0]).toBeNull();
    expect(Math.min(...sp.stock.filter((v): v is number => v != null))).toBe(100);
    expect(sp.startNote).toMatchObject({ caution: true });
    expect(sp.startNote!.text).toMatch(/1 Sep 2025.*±30%/);
  });

  it("starts at the first close of a listing inside the year, neutrally", () => {
    const sp = stockSpark(r, "NEW.KS", "^KS11")!;
    expect(sp.from).toBe("2025-06-02");
    expect(sp.startNote).toMatchObject({ caution: false });
  });

  it("draws the stock alone when its index was not read, and nothing without member closes", () => {
    const sp = stockSpark(fold(true, null), "UP.KS", "^KS11")!;
    expect(sp.index).toBeNull();
    expect(sp.stock[0]).toBe(100);
    expect(stockSpark(fold(false), "UP.KS", "^KS11")).toBeNull();
    expect(stockSpark(null, "UP.KS", "^KS11")).toBeNull();
    expect(stockSpark(r, "NOPE.KS", "^KS11")).toBeNull();
  });

  it("rides on the stock excess, and the payload names the window once", () => {
    const apr = { ...driverById("apr")!, ticker: "UP.KS" };
    expect(stockExcess(r, apr).spark?.from).toBe(sparkWindow(r)!.dates[0]);
    expect(stockExcess(null, apr, "no calendar").spark).toBeNull();
  });
});

describe("the payload", () => {
  const ret = { mom: null, qoq: null, ytd: 0.1, yoy: null, "1m": 0.01, "3m": 0.03, "6m": null, "1y": 0.2 };
  const prices: EquityIndexResult = {
    asOf: "2026-10-01",
    periods: PERIOD_IDS.map((id) => ({ id, label: id, detail: "", from: "2025-10-01", to: "2026-10-01" })),
    members: ["192820.KS", "278470.KS"].map((symbol) => ({ symbol, returns: ret, flags: [] })),
    benchmarks: [{ symbol: "^KS11", label: "KOSPI", returns: ret, levels: [] }],
    excluded: [],
  } as unknown as EquityIndexResult;
  const spans = [H1_25, H1_26, { label: "2Q26", from: "2026-04", to: "2026-06" }, { label: "2Q25", from: "2025-04", to: "2025-06" }];
  const parts = (over: Partial<CompaniesParts> = {}): CompaniesParts => ({
    now: new Date("2026-10-02T12:00:00Z"),
    // The records on the board on 2 Oct 2026 (Cosmax's H1 2026 record, archived since its 3Q26 record shipped).
    drivers: [recordOnBoard("cosmax", "2026-10-02")!, recordOnBoard("apr", "2026-10-02")!],
    exports: { ctx: ctxOf({}, undefined, "2026-08"), source: "banked", banner: null, state: "current", message: "Through Aug 2026.", behind: false, readFailed: false },
    fx: new Map(spans.map((s) => [`${s.from}..${s.to}`, fxAt(1450, s)])),
    prices: { result: prices, failed: [] },
    ...over,
  });

  it("is complete, on the long cache, when every read is in and every line compared", () => {
    const p = buildCompaniesPayload(parts());
    expect(p.gaps).toEqual([]);
    expect(p.companies.map((c) => [c.companyId, c.state])).toEqual([
      ["cosmax", "complete"],
      ["apr", "complete"],
    ]);
    expect(p.state).toBe("complete");
    expect(p.cacheKind).toBe("complete");
    expect(p.exports.latestBanked).toBe("2026-08");
    expect(p.companies[0].nowcast!.quarter).toBe("2026-Q3");
    expect(p.fx.map((f) => f.label)).toEqual(["H1 2026", "H1 2025", "2Q26", "2Q25"]);
  });

  it("caches an exports-only gap on the export feed's short policy", () => {
    const p = buildCompaniesPayload(parts({ exports: { ...parts().exports, state: "partial", message: "Aug 2026 World total is in; the destinations are not fully banked yet.", behind: true } }));
    expect(p.gaps).toEqual([{ source: "exports", text: "Aug 2026 World total is in; the destinations are not fully banked yet." }]);
    expect(p.state).toBe("partial");
    expect(p.cacheKind).toBe("exports");
    // An unread member is an exports gap too.
    const unread = buildCompaniesPayload(parts({ exports: { ...parts().exports, ctx: ctxOf({}, (q, _h, period) => q === "DE" && period === "2026-05", "2026-08") } }));
    expect(unread.companies.find((c) => c.companyId === "apr")!.gaps[0]).toMatch(/^Europe \(유럽\): market growth withheld — .* EU-27: 26 of 27 read in May 2026\.$/);
    expect(unread.cacheKind).toBe("exports");
  });

  it("is partial with a provider-class cache when a price read failed, and names it", () => {
    const p = buildCompaniesPayload(parts({ prices: { result: null, error: "no member has usable daily closes", failed: ["278470.KS: HTTP 429"] } }));
    expect(p.cacheKind).toBe("provider");
    expect(p.gaps).toEqual([
      { source: "prices", text: "Share prices: no member has usable daily closes" },
      { source: "prices", text: "Price read failed — 278470.KS: HTTP 429" },
    ]);
    expect(p.companies.every((c) => c.gaps.includes("Share price: no member has usable daily closes"))).toBe(true);
    // The driver numbers are still all there.
    expect(p.companies[0].fold.mix!.marketGrowth).not.toBeNull();
  });

  it("is provider-class when the export store read failed", () => {
    const p = buildCompaniesPayload(
      parts({ exports: { ctx: null, source: "unavailable", banner: null, state: "failed", message: "Export store could not be read: timeout", behind: true, readFailed: true, unavailable: "Export store could not be read: timeout" } }),
    );
    expect(p.cacheKind).toBe("provider");
    expect(p.companies.every((c) => c.nowcast === null)).toBe(true);
    expect(p.companies[0].gaps).toContain("Korea Customs exports: Export store could not be read: timeout.");
  });

  it("names a missing FX average once per period", () => {
    const fx = new Map(parts().fx);
    fx.set("2025-01..2025-06", fxAt(null, H1_25, "too few USD/KRW daily closes (Apr 2025 has 9)"));
    const p = buildCompaniesPayload(parts({ fx }));
    expect(p.gaps).toEqual([{ source: "fx", text: "USD/KRW average for H1 2025: too few USD/KRW daily closes (Apr 2025 has 9)." }]);
    expect(p.cacheKind).toBe("provider");
  });

  it("states the method, including base-period weights", () => {
    const p = buildCompaniesPayload(parts());
    expect(p.method.join(" ")).toMatch(/PRIOR period \(base-period weights\)/);
    expect(p.method.join(" ")).toMatch(/KOSPI for \.KS, KOSDAQ for \.KQ/);
  });
});

describe("month runs", () => {
  it("collapses consecutive months, across a year end too", () => {
    expect(monthRuns(["2026-04", "2026-05", "2026-06", "2025-04", "2025-05", "2025-06"])).toBe("Apr–Jun 2025, Apr–Jun 2026");
    expect(monthRuns(["2025-12", "2026-01"])).toBe("Dec 2025–Jan 2026");
    expect(monthRuns(["2026-02"])).toBe("Feb 2026");
  });
});

describe("the ODM comparator in words", () => {
  it("names the World for an ODM compared only by its Korea parent, and Cosmecca's US line where it has one", () => {
    expect(odmComparator(driverById("cosmax")!)).toBe("Korea's total cosmetics exports to the World");
    expect(odmComparator(driverById("cosmecca")!)).toBe("Korea's total cosmetics exports to the World (and, for Englewood Lab Korea, to the United States)");
  });
});

describe("the method as printed", () => {
  it("weights by the COMPARED prior revenue, as the fold does, and reads its thresholds from the constants", () => {
    const text = COMPANIES_METHOD.join(" ");
    expect(text).toContain("by its share of the compared revenue in the PRIOR period");
    expect(text).not.toContain("share of the company's revenue");
    expect(text).toContain(`more than ${MIX_NOTE_PP}pp`);
    expect(SMALL_LINE_KRW_MN_PER_MONTH).toBe(1_000);
    expect(text).toContain("A line under ₩1bn a month");
    expect(text).not.toMatch(/equity index/);
  });
});
