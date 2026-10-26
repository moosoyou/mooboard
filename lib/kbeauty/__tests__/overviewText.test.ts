import { describe, expect, it } from "vitest";
import type { EquityIndexResult } from "../equityIndex";
import { BARE_TOLERANCE, WINDOW_OK_DAYS } from "../history";
import {
  companiesRead,
  demandRead,
  snapshotOf,
  type BrandsRead,
  type CompaniesRead,
  type CompanyGroupEntry,
  type CrossRow,
  type DemandRead,
  type StocksRead,
} from "../overview";
import * as overviewText from "../overviewText";
import {
  CHANGES_FOOTER,
  EXPORTS_SHELF_LEDE,
  SHELF_RULE,
  brandsChangeLines,
  brandsText,
  companiesChangeLines,
  companiesText,
  crossExportsFact,
  crossShelfFacts,
  demandText,
  exportsChangeLines,
  moved,
  shelfChangeLines,
  shelfText,
  sinceText,
  slots,
  stocksChangeLines,
  stocksText,
  BLOCS_LIMIT,
  breadthChangeLines,
  breadthLine,
  ownerChangeLines,
  topOwnerClause,
} from "../overviewText";
import { largestOwner, type TopOwnerRead } from "../overview";
import { buildTradePayload } from "../trade";
import { BLOCK_SLOTS, BLOCK_SLOTS_KEY } from "../tradeBreadth";
import { bannedIn } from "../signalsText";
import { syntheticCells } from "./companyFixtures";
import { L, ledgerOf, type Place } from "./shelfFixtures";
import type { BrandMovement } from "../shelfLede";
import type { TradeStatus } from "../trade";
import { formatPct, formatPp } from "../tradeFormat";
import { GERMANY_UNREAD, companiesPayload, cube, days, ledger, shelfRead } from "./overviewFixtures";

/**
 * Every template, every branch. The sentences are the Overview's whole
 * content for a reader with a minute, so each is pinned word for word where
 * the wording carries a rule (a threshold, a complete set, a limit), and by
 * the words it must and must not use everywhere else.
 *
 * FACTS ONLY (2026-10-05): a sentence carries complete clauses only. A figure
 * whose inputs are incomplete is left out — never named as withheld, never
 * chipped — and what the board leaves out is stated once, in the Reference.
 */

/** Words that pass judgement — never in a template. */
const VERDICT = /outperform|underperform|\bbeats?\b|\bstrong(er)?\b|\bweak(er)?\b|\bgood\b|\bbad\b|\bwinners?\b|\blosers?\b|\bhealthy\b|\bbullish\b|\bbearish\b|\bmomentum\b/i;
/** Words that name something incomplete — never on the Overview's face. */
const INCOMPLETE = /withheld|not read|unread|not fully|no prior|not compared|incomplete|no figure|not available|not loaded|n\/a/i;

// ─── Fixtures ───────────────────────────────────────────────────────────────

type DemandOver = {
  yoy?: number | null;
  y3?: number | null;
  shift?: { festival: string; pair: [string, string] } | null;
  shift3?: { festival: string; pair: [string, string] } | null;
  pair?: number | null;
  fastest?: [string, number] | null;
  weakest?: [string, number] | null;
};
function demand(o: DemandOver = {}): DemandRead {
  return {
    destinations: 12,
    lede: {
      period: "2026-08",
      world: {
        usd: 1_310_000_000,
        index: 19,
        yoy: { delta: { pct: o.yoy === undefined ? 0.52 : o.yoy, why: null } },
        yoy3mma: { pct: o.y3 === undefined ? 0.433 : o.y3, why: null },
        shift: o.shift ?? null,
        shift3: o.shift3 ?? null,
        pair: o.pair == null ? null : { pct: o.pair, why: null },
      },
      fastest: o.fastest === undefined ? { key: "US", label: "United States", pct: 0.49 } : o.fastest && { key: "X", label: o.fastest[0], pct: o.fastest[1] },
      weakest: o.weakest === undefined ? { key: "TW", label: "Taiwan", pct: -0.071 } : o.weakest && { key: "Y", label: o.weakest[0], pct: o.weakest[1] },
      of: 12,
    },
  } as unknown as DemandRead;
}

const mv = (brand: string, over: Partial<BrandMovement> = {}): BrandMovement => ({
  brand,
  markets: ["US", "UK"],
  entries: 0,
  exits: 0,
  climbs: 2,
  falls: 1,
  netSkus: 1,
  bestClimb: 9,
  best: 3,
  momentum: 20,
  ...over,
});
function brands(over: Partial<BrandsRead> = {}): BrandsRead {
  return {
    lede: { top: mv("medicube"), runnersUp: [], baseline: false, unread: [], noPrior: [] },
    baseline: false,
    entrants: [{ brand: "Biodance", entries: 2, markets: ["US"] }],
    climb: { brand: "medicube", ranks: 55 },
    latestDate: "2026-10-01",
    priorDate: "2026-09-30",
    markets: ["US", "UK"],
    ...over,
  };
}

/** The Stocks read as stocksRead builds it: an index not read has no row and no "against" figure. */
function stocks(over: { all?: number | null; ks?: number | null; kq?: number | null } = {}): StocksRead {
  const r = (x: number | null) => ({ "1m": null, "3m": null, ytd: x, "1y": null });
  const all = over.all === undefined ? 0.236 : over.all;
  const ks = over.ks === undefined ? 0.623 : over.ks;
  const kq = over.kq === undefined ? -0.075 : over.kq;
  const vs = (x: number | null) => r(all != null && x != null ? (all - x) * 100 : null);
  return {
    asOf: "2026-09-30",
    members: { n: 14, kospi: 6, kosdaq: 8 },
    rows: [
      { id: "all", label: "K-beauty, all members", returns: r(all) },
      ...(ks != null ? [{ id: "^KS11" as const, label: "KOSPI", returns: r(ks) }] : []),
      ...(kq != null ? [{ id: "^KQ11" as const, label: "KOSDAQ", returns: r(kq) }] : []),
    ],
    periods: [],
    vs: { kospi: ks != null ? vs(ks) : null, kosdaq: kq != null ? vs(kq) : null },
    spark: null,
  };
}

const co = (id: string, name: string, pp: number | null, kind = "odm", period = "H1 2026 vs H1 2025", offWorld: CompanyGroupEntry["offWorld"] = []): CompanyGroupEntry => ({
  companyId: id,
  name,
  kind,
  pp,
  period,
  filed: period.split(" vs ")[0],
  offWorld,
});
/** Cosmecca as the live payload has it: its Incheon plant is compared with US exports, not the World. */
const COSMECCA_US = [{ line: "Englewood Lab Korea", regions: "the United States" }];
function companies(over: Partial<CompaniesRead> = {}): CompaniesRead {
  return {
    faster: [co("cosmecca", "Cosmecca Korea", 27.2, "odm", undefined, COSMECCA_US), co("genic", "Genic", 51)],
    slower: [co("cosmax", "Cosmax", -11.2), co("kolmar", "Kolmar Korea", -3.4), co("cnc", "C&C International", -28.1)],
    level: [],
    notCompared: ["APR Corp", "d'Alba Global", "VT Co.", "CLIO Cosmetics", "Manyo Factory", "Silicon2", "Amorepacific Corp", "LG H&H", "iFamily SC"].map((n, i) => co(`n${i}`, n, null, "brand")),
    total: 14,
    periods: [
      { label: "H1 2026 vs H1 2025", names: ["Cosmax"] },
      { label: "2Q26 vs 2Q25", names: ["APR Corp", "CLIO Cosmetics"] },
    ],
    ...over,
  };
}

const status = (state: TradeStatus["state"], next: TradeStatus["next"] = { period: "2026-09", approxDate: "2026-10-15", overdue: false }) =>
  ({ state, message: `state ${state}`, next }) as unknown as TradeStatus;

// ─── Formatting ─────────────────────────────────────────────────────────────

describe("formatting", () => {
  it("says rose / fell / was unchanged as printed, one decimal", () => {
    expect(moved(0.236)).toBe("rose 23.6%");
    expect(moved(-0.075)).toBe("fell 7.5%");
    expect(moved(0.0004)).toBe("was unchanged");
    expect(moved(-0.0004)).toBe("was unchanged");
  });

  it("prints a slot change with a true minus and no signed zero", () => {
    // A change is the difference of two printed floors (amazonTerms.floorChange): printed exactly, as many decimals as it holds, at least one.
    expect(slots(2.4)).toBe("+2.4");
    expect(slots(-5.6)).toBe("−5.6");
    expect(slots(0)).toBe("0.0");
    expect(slots(1)).toBe("+1.0");
    expect(slots(0.9)).toBe("+0.9");
    // A floor under 0.1 prints to its first non-zero decimal ("≥0.05"), so a change against it ends there too.
    expect(slots(0.05)).toBe("+0.05");
    expect(slots(-0.25)).toBe("−0.25");
    expect(slots(0.004)).toBe("+0.004");
    // Floating point's own noise is not a decimal: 64/30 − 85/30 is −0.7.
    expect(slots(64 / 30 - 85 / 30)).toBe("−0.7");
    // A figure off every grid of up to three decimals is cut toward zero at one: never more movement than it holds, never the flat band's edge.
    expect(slots(0.97651)).toBe("+0.9");
    expect(slots(-0.99651)).toBe("−0.9");
    expect(slots(0.00049)).toBe("0.0");
  });
});

// ─── Exports ────────────────────────────────────────────────────────────────

describe("the Exports tile's sentence", () => {
  it("states the month, both YoYs and the two ends over every destination", () => {
    const r = demandText(demand());
    expect(r.text).toBe(
      "Korean cosmetics exports were $1.31bn in Aug 2026, +52.0% YoY; Jun–Aug +43.3% on a year earlier. Of the 12 destinations, the United States had the highest 3-month YoY (+49.0%), Taiwan the lowest (−7.1%).",
    );
    expect(r.limit).toBe("FOB shipments leaving Korea, not sell-through or K-brand sales — they include ODM output for foreign brands. Destinations are countries or blocs of countries; Rest of world is a residual.");
  });

  it("leaves out a YoY it cannot compute — never a reason or a dash in its place", () => {
    expect(demandText(demand({ yoy: null, fastest: null, weakest: null })).text).toBe("Korean cosmetics exports were $1.31bn in Aug 2026; Jun–Aug +43.3% on a year earlier.");
    expect(demandText(demand({ yoy: null, y3: null, fastest: null, weakest: null })).text).toBe("Korean cosmetics exports were $1.31bn in Aug 2026.");
    expect(demandText(demand({ y3: null, fastest: null, weakest: null })).text).toBe("Korean cosmetics exports were $1.31bn in Aug 2026, +52.0% YoY.");
  });

  it("flags a calendar shift, with the festival pair's combined YoY once both months are out", () => {
    const pair = demandText(demand({ shift: { festival: "Chuseok", pair: ["2026-09", "2026-10"] }, pair: 0.31 })).text;
    expect(pair).toContain(" Calendar-shifted by Chuseok; Sep–Oct combined +31.0%.");
    const open = demandText(demand({ shift3: { festival: "Chuseok", pair: ["2026-09", "2026-10"] } })).text;
    expect(open).toContain(" Calendar-shifted by Chuseok.");
  });

  it("names neither end without the complete set — and says nothing about it", () => {
    const t = demandText(demand({ fastest: null, weakest: null })).text;
    expect(t).toBe("Korean cosmetics exports were $1.31bn in Aug 2026, +52.0% YoY; Jun–Aug +43.3% on a year earlier.");
    expect(t).not.toMatch(INCOMPLETE);
  });

  it("reads a real cube end to end: no ranking while a destination is not read, and a real Chuseok shift", () => {
    const c = cube({ WORLD: 1.3, US: 1.2, JP: 0.9 }, { unread: { UK: { from: "2026-08", missing: [0, 1] } } });
    expect(demandText(demandRead(c.cube, c.periods, c.destinations)!).text).toBe("Korean cosmetics exports were $130mn in Aug 2026, +30.0% YoY; Jun–Aug +30.0% on a year earlier.");
    const all = cube({ WORLD: 1.3, US: 1.2, JP: 0.9 });
    expect(demandText(demandRead(all.cube, all.periods, all.destinations)!).text).toBe(
      "Korean cosmetics exports were $130mn in Aug 2026, +30.0% YoY; Jun–Aug +30.0% on a year earlier. Of the 12 destinations, the United States had the highest 3-month YoY (+20.0%), Japan the lowest (−10.0%).",
    );
    const oct = cube({ WORLD: 1.3 }, { to: "2026-10" });
    expect(demandText(demandRead(oct.cube, oct.periods, oct.destinations)!).text).toContain("Calendar-shifted by Chuseok; Sep–Oct combined +30.0%.");
    const sep = cube({ WORLD: 1.3 }, { to: "2026-09" });
    expect(demandText(demandRead(sep.cube, sep.periods, sep.destinations)!).text).toContain("Calendar-shifted by Chuseok.");
  });

  it("has no chips: the module exports no chip builder", () => {
    for (const k of ["demandChips", "shelfChips", "brandsChips", "companiesChips"]) expect(Object.keys(overviewText), k).not.toContain(k);
  });
});

// ─── Shelf ──────────────────────────────────────────────────────────────────

describe("the Shelf tile's sentence", () => {
  const six = [
    shelfRead("US", "US", 15, null),
    shelfRead("UK", "UK", 9, -5.6),
    shelfRead("DE", "Germany", 14, -2.8),
    shelfRead("FR", "France", 16, 0.4),
    shelfRead("ES", "Spain", 20, 1.2),
    shelfRead("JP", "Japan", 10, null),
  ];

  it("gives the range across markets, then which way each comparable market moved over 30 days — the others unnamed", () => {
    const r = shelfText(six)!;
    expect(r.text).toBe(
      "K-brands held ≥9 (UK) to ≥20 (Spain) of the Amazon Best Sellers Beauty top 100 on each market's latest read (one day's snapshot). Over 30 days (7-day means) the count rose in Spain, fell in the UK and Germany and moved less than 1 slot in France.",
    );
    expect(r.limit).toBe(
      "A floor (≥): untitled slots (up to 2 on a latest read), brands outside the board's map and titles the matcher misses are not counted. A rank is Amazon's own relative ranking in one category on one marketplace, recalculated about hourly from sales, recent ones weighted more, and read here once a day; slots are listings, not units, revenue or market share. A change in K-brand slots can come from K listings gaining or from other listings slowing; it does not show that K-brands sold more.",
    );
    // The agreed framing (21 Oct 2026): rank, not sales — no unit-sales, velocity or demand reading of a rank.
    expect(r.limit).not.toMatch(/unit sales|velocity|demand|best-selling|node/i);
  });

  it("names every market at a tied end", () => {
    const r = shelfText([shelfRead("US", "US", 9, 1), shelfRead("UK", "UK", 9, 2), shelfRead("DE", "Germany", 12, null)])!;
    expect(r.text).toBe("K-brands held ≥9 (US and UK) to ≥12 (Germany) of the Amazon Best Sellers Beauty top 100 on each market's latest read (one day's snapshot). Over 30 days (7-day means) the count rose in the US and the UK.");
  });

  it("handles one market, equal markets, no comparable change and no market read", () => {
    expect(shelfText([shelfRead("US", "US", 15, 3)])!.text).toBe("K-brands held ≥15 of the Amazon Best Sellers Beauty top 100 in the US on the latest read (one day's snapshot). Over 30 days (7-day means) the count rose in the US.");
    expect(shelfText([shelfRead("US", "US", 15, null), shelfRead("UK", "UK", 15, null)])!.text).toBe("K-brands held ≥15 of the Amazon Best Sellers Beauty top 100 in each of 2 marketplaces on each one's latest read (one day's snapshot).");
    expect(shelfText([shelfRead("US", "US", null, null)])).toBeNull();
  });

  it("states its rule with the thresholds that decide it, as the conditions under which a change is shown", () => {
    expect(SHELF_RULE).toContain("7 days to the newest read day");
    expect(SHELF_RULE).toContain("30 days earlier");
    // The band as the code draws it: a change of exactly 1 slot is "up" (shelfDirection).
    expect(SHELF_RULE).toContain("flat when it moved less than 1 slot either way");
    expect(SHELF_RULE).not.toContain("±1 slot");
    // Read from the constants that decide them, so the text cannot drift.
    expect(WINDOW_OK_DAYS).toBe(4);
    expect(BARE_TOLERANCE).toBe(2.5);
    expect(SHELF_RULE).toContain(`Shown where each window has at least ${WINDOW_OK_DAYS} days read`);
    expect(SHELF_RULE).toContain(`differ by less than ${BARE_TOLERANCE}`);
    // The gate in the Reference's own words (aboutData's reshuffle: "in one or two markets alone, or in Japan"), not a second
    // phrasing of it: a turnover in two Western markets is a reshuffle in each and blanks the change; three or more is the
    // market-wide turnover, labelled. "In one market alone" read as if two were market-wide.
    expect(SHELF_RULE).toContain(
      `the list was not reshuffled between them (more than 25% of its listings turned over in one or two markets alone, or in Japan; a market-wide turnover is labelled, never excluded), and the two windows' mean untitled slots a day differ by less than ${BARE_TOLERANCE}.`,
    );
    expect(SHELF_RULE).not.toMatch(/in one market alone/);
    expect(SHELF_RULE).not.toMatch(/withheld|amber/i);
  });
});

// ─── Brands ─────────────────────────────────────────────────────────────────

describe("the Brands tile's sentence", () => {
  it("names who moved most between the header pair's dates, who entered and the largest climb", () => {
    const r = brandsText(brands())!;
    expect(r.text).toBe("medicube moved most between 30 Sep and 1 Oct: +1 listing · 2 climbing · 1 falling across 2 markets. New or returning listings: Biodance (2). Largest single climb: medicube, up 55 ranks.");
    // A dash never begins a line: each is held to the word before it (at 390 "— rank moves" began one).
    expect(r.limit).toContain('"Moved most" is the Shelf lede\'s order\u00a0— rank moves plus 12 per listing in or out\u00a0— a sort, not a score.');
    expect(r.limit).not.toMatch(/ —/);
    expect(r.limit).toContain("a climb can come from the listing gaining or from others slowing, and is not a measure of units, revenue or market share.");
    expect(r.limit).toContain("the markets read on both days of the pair");
    // Its counts are K counts: floors, as every other Amazon tile says (framing point 5).
    expect(r.limit.endsWith("Counts are floors: untitled slots, brands outside the board's map and titles the matcher misses are not counted.")).toBe(true);
  });

  it("lists at most three entrants and counts the rest", () => {
    const e = ["A", "B", "C", "D", "E"].map((b) => ({ brand: b, entries: 1, markets: ["US"] }));
    expect(brandsText(brands({ entrants: e }))!.text).toContain("New or returning listings: A (1), B (1), C (1) and 2 more brands.");
    expect(brandsText(brands({ entrants: e.slice(0, 4) }))!.text).toContain("C (1) and 1 more brand.");
  });

  it("says when no brand added a SKU and there was no climb", () => {
    const r = brandsText(brands({ entrants: [], climb: { brand: "Anua", ranks: 1 } }))!;
    expect(r.text).toContain(" No K-brand added a listing. Largest single climb: Anua, up 1 rank.");
    expect(brandsText(brands({ climb: null }))!.text).not.toContain("Largest single climb");
  });

  it("keeps a quiet day quiet, and has no sentence without a pair", () => {
    expect(brandsText(brands({ lede: null }))!.text).toBe("No K-brand moved between 30 Sep and 1 Oct.");
    expect(brandsText(brands({ baseline: true, lede: null }))).toBeNull();
  });

  it("never names the markets left out of the pair", () => {
    const r = brandsText(brands())!;
    expect(`${r.text} ${r.limit}`).not.toMatch(/left out|unread|no prior/);
  });
});

// ─── Stocks ─────────────────────────────────────────────────────────────────

describe("the Stocks tile's sentence", () => {
  it("sets the line against both indices over the same sessions, as differences in pp", () => {
    const r = stocksText(stocks())!;
    expect(r.text).toBe("The equal-weight line of 14 K-beauty names rose 23.6% this year to 30 Sep 2026; KOSPI rose 62.3% and KOSDAQ fell 7.5%. That is −38.7pp against KOSPI and +31.1pp against KOSDAQ.");
    expect(r.limit).toBe("Prices only (split-adjusted, no dividends), equal weight, rebalanced each month-end. 6 names list on KOSPI and 8 on KOSDAQ, so both are shown. A line, not a score or a portfolio.");
  });

  it("leaves out an index that was not read, keeps the other, and has no sentence without the line's own figure", () => {
    expect(stocksText(stocks({ ks: null }))!.text).toBe("The equal-weight line of 14 K-beauty names rose 23.6% this year to 30 Sep 2026; KOSDAQ fell 7.5%. That is +31.1pp against KOSDAQ.");
    expect(stocksText(stocks({ kq: null }))!.text).toContain("That is −38.7pp against KOSPI.");
    expect(stocksText(stocks({ ks: null, kq: null }))!.text).toBe("The equal-weight line of 14 K-beauty names rose 23.6% this year to 30 Sep 2026.");
    expect(stocksText(stocks({ all: null }))).toBeNull();
    expect(stocksText(stocks({ all: 0 }))!.text).toContain("names was unchanged this year");
  });

  it("phrases each period, and has no sentence for a period without a figure", () => {
    const s = stocks();
    s.rows[0].returns["1y"] = 0.001;
    s.rows[0].returns["3m"] = 0.05;
    expect(stocksText(s, "1y")!.text).toContain("rose 0.1% over the last year");
    expect(stocksText(s, "3m")!.text).toContain("rose 5.0% over the last three months");
    expect(stocksText(s, "1m")).toBeNull();
  });
});

// ─── Companies ──────────────────────────────────────────────────────────────

describe("the Companies tile's sentence", () => {
  it("counts the compared names above and below their markets, over the compared set only, and states the periods", () => {
    const r = companiesText(companies())!;
    expect(r.text).toBe("Of the 5 companies compared with their markets, 2 had compared revenue growth above their market's growth, 3 below.");
    expect(r.limit).toBe(
      "Latest filing, USD: H1 2026 vs H1 2025. Growth is of each company's compared revenue lines, not its total revenue. " +
        "ODMs are read by their Korea entities against total cosmetics exports to the World (Cosmecca Korea's Englewood Lab Korea against exports to the United States). " +
        "Outgrowth = compared revenue growth − market growth, in pp, split at 0.0pp as printed; not a forecast or a score.",
    );
    // Which names are not compared, and why, is the Reference's.
    expect(`${r.text} ${r.limit}`).not.toMatch(/iFamily|APR Corp|withheld|not compared/);
  });

  it("names a compared company's own filing period beside the main one", () => {
    const r = companiesText(companies({ faster: [co("apr", "APR Corp", 3, "brand", "2Q26 vs 2Q25"), co("genic", "Genic", 51)] }))!;
    expect(r.limit).toMatch(/^Latest filing, USD: H1 2026 vs H1 2025 \(APR Corp: 2Q26 vs 2Q25\)\./);
  });

  it("counts a level company", () => {
    const r = companiesText(companies({ level: [co("x", "Level Co", 0.02, "brand")] }))!;
    expect(r.text).toBe("Of the 6 companies compared with their markets, 2 had compared revenue growth above their market's growth, 3 below, 1 level to one decimal.");
  });

  it("has no sentence when no company is compared, and names a single ODM in the singular", () => {
    expect(companiesText(companies({ faster: [], slower: [] }))).toBeNull();
    expect(companiesText({ faster: [], slower: [], level: [], notCompared: [], total: 0, periods: [] })).toBeNull();
    const one = companiesText(companies({ faster: [co("g", "Genic", 51)], slower: [] }))!;
    expect(one.limit).toContain(" The ODM is read by its Korea entity against total cosmetics exports to the World. ");
    const brandOnly = companiesText(companies({ faster: [co("a", "A", 1, "brand", undefined, [{ line: "Japan", regions: "Japan" }])], slower: [] }))!;
    expect(brandOnly.limit).not.toContain("ODM");
  });

  it("names an ODM's off-World comparison from its lines, never calling every ODM World-only", () => {
    const one = companiesText(companies({ faster: [co("x", "X Co", 1, "odm", undefined, [{ line: "Tokyo plant", regions: "Japan" }])], slower: [] }))!;
    expect(one.limit).toContain(" The ODM is read by its Korea entity against total cosmetics exports to the World (X Co's Tokyo plant against exports to Japan). ");
    const two = companiesText(
      companies({ faster: [co("x", "X Co", 1, "odm", undefined, [{ line: "Tokyo plant", regions: "Japan" }]), co("y", "Y Co", 2, "odm", undefined, COSMECCA_US)], slower: [] }),
    )!;
    expect(two.limit).toContain("(X Co's Tokyo plant against exports to Japan and Y Co's Englewood Lab Korea against exports to the United States)");
  });
});

// ─── Exports and the Amazon shelf, by market ────────────────────────────────

describe("the exports-and-shelf rows' words", () => {
  const cell = (market: string, label: string, delta: number, date: string) =>
    ({ market, label, delta, direction: delta >= 1 ? "up" : delta <= -1 ? "down" : "flat", date }) as CrossRow["shelf"][number];
  const row = (over: Partial<CrossRow>): CrossRow =>
    ({
      def: { key: "US", label: "United States", region: "US", amazon: ["US"] },
      exports: { key: "US", pct: 0.49, why: null, period: "2026-08", direction: "up" },
      shelf: [cell("US", "US", -1.3, "2026-10-09")],
      ...over,
    }) as CrossRow;

  it("states the export fact with its own months", () => {
    expect(crossExportsFact(row({}))).toEqual({ label: "Exports, Jun–Aug 2026 vs a year earlier", value: "+49.0%", direction: "up" });
    const jan = row({ exports: { key: "US", pct: -0.031, why: null, period: "2027-01", direction: "down" } as CrossRow["exports"] });
    expect(crossExportsFact(jan)).toEqual({ label: "Exports, Nov 2026–Jan 2027 vs a year earlier", value: "−3.1%", direction: "down" });
  });

  it("states an Amazon fact with its own 7 days", () => {
    expect(crossShelfFacts(row({}))).toEqual([{ label: "Amazon US K-brand slots a day, 7-day mean to 9 Oct vs 30 days earlier", values: [{ market: "US", name: null, value: "−1.3", direction: "down" }] }]);
  });

  it("names each market of a several-market row, and splits it where the markets' days differ", () => {
    const eu = row({
      def: { key: "EU27", label: "EU-27", region: "EU27", amazon: ["DE", "FR", "ES"] },
      // Deltas as the board computes them: differences of printed floors, on their one-decimal grid (amazonTerms.floorChange).
      shelf: [cell("DE", "Germany", 1.1, "2026-10-08"), cell("FR", "France", 0.7, "2026-10-08"), cell("ES", "Spain", 0.5, "2026-10-09")],
    });
    expect(crossShelfFacts(eu)).toEqual([
      {
        label: "Amazon K-brand slots a day, 7-day mean to 8 Oct vs 30 days earlier",
        values: [
          { market: "DE", name: "Germany", value: "+1.1", direction: "up" },
          { market: "FR", name: "France", value: "flat (+0.7)", direction: "flat" },
        ],
      },
      { label: "Amazon K-brand slots a day, 7-day mean to 9 Oct vs 30 days earlier", values: [{ market: "ES", name: "Spain", value: "flat (+0.5)", direction: "flat" }] },
    ]);
  });

  it("says what the two facts are, and joins them with no verdict", () => {
    expect(EXPORTS_SHELF_LEDE).toContain("neither is read against the other");
    // Why neither is sales: shipments, and listings in a ranking; why a change does not show K-brands sold more: other listings can slow.
    expect(EXPORTS_SHELF_LEDE).toContain(
      "exports are shipments and slots are listings in Amazon's ranking, so neither is K-brand sales. A change in K-brand slots can come from K listings gaining or from other listings slowing; it does not show that K-brands sold more.",
    );
    for (const t of [EXPORTS_SHELF_LEDE, ...crossShelfFacts(row({})).map((f) => f.label), crossExportsFact(row({})).label]) {
      expect(t).not.toMatch(/\bagree|diverge|mixed|confirm|consistent|link\b/i);
    }
    expect(Object.keys(overviewText)).not.toContain("AGREEMENT_RULE");
  });
});

// ─── What changed ───────────────────────────────────────────────────────────

describe("what changed since you last looked", () => {
  // 30 Sep 2026 00:56 KST.
  const SINCE = "2026-09-29T15:56:00Z";

  it("heads the list with its window, saying why when it is a default", () => {
    expect(sinceText({ since: SINCE, kind: "last_visit", prevSnap: null })).toBe("Since your last visit, 30 Sep 00:56 KST");
    expect(sinceText({ since: SINCE, kind: "default", prevSnap: null })).toBe("First visit in this browser — the last 7 days (since 30 Sep)");
    expect(sinceText({ since: SINCE, kind: "no_storage", prevSnap: null })).toBe("This browser keeps no last-visit date, so this covers the last 7 days (since 30 Sep)");
    expect(CHANGES_FOOTER).toMatch(/Stored in this browser only, never sent anywhere\.$/);
  });

  describe("exports", () => {
    it("says nothing without the export read, and when the next month is due when nothing is new", () => {
      expect(exportsChangeLines(null, null, null, SINCE)).toEqual([]);
      expect(exportsChangeLines(demand(), status("current"), null, SINCE)).toEqual([{ source: "exports", text: "Korea Customs: no new month; Sep 2026 is due ≈ 15 Oct." }]);
      expect(exportsChangeLines(demand(), status("stale", { period: "2026-09", approxDate: "2026-10-15", overdue: true }), null, SINCE)).toEqual([
        { source: "exports", text: "Korea Customs: no new month; Sep 2026 was due ≈ 15 Oct." },
      ]);
      expect(exportsChangeLines(demand(), null, null, SINCE)[0].text).toBe("Korea Customs: no new month.");
    });

    it("on a first visit, calls a month new when its release fell inside the window — with the rates it has", () => {
      expect(exportsChangeLines(demand(), status("partial"), null, "2026-09-10T00:00:00Z")).toEqual([
        { source: "exports", text: "Korea Customs: Aug 2026 is in — $1.31bn, +52.0% YoY, +43.3% on the 3-month measure." },
      ]);
      expect(exportsChangeLines(demand({ yoy: null, y3: null }), null, null, "2026-09-10T00:00:00Z")[0].text).toBe("Korea Customs: Aug 2026 is in — $1.31bn.");
    });

    it("against the last snapshot: a new month, or none", () => {
      const newMonth = exportsChangeLines(demand(), null, { exports: { latest: "2026-07", withheld: [] } }, SINCE);
      expect(newMonth.map((l) => l.text)).toEqual(["Korea Customs: Aug 2026 is in — $1.31bn, +52.0% YoY, +43.3% on the 3-month measure."]);
      // An old record that listed withheld destinations reads the same: nothing withheld is named.
      const same = exportsChangeLines(demand(), status("current"), { exports: { latest: "2026-08", withheld: ["EU27", "UK"] } }, SINCE);
      expect(same).toEqual([{ source: "exports", text: "Korea Customs: no new month; Sep 2026 is due ≈ 15 Oct." }]);
    });
  });

  describe("shelf and brands", () => {
    const h = ledger("2026-09-25", "2026-10-01", {
      US: { days: days("2026-09-25", "2026-10-01", () => 15) },
      DE: { days: days("2026-09-25", "2026-10-01", () => 15, () => 0, (d) => d === "2026-10-01") },
      JP: { days: days("2026-09-25", "2026-09-29", () => 10) },
    });

    it("counts the captures banked after the reader looked — the morning's included — 'up to' when the markets differ", () => {
      expect(shelfChangeLines(null, SINCE)).toEqual([]);
      // 30 Sep 00:56 KST: the 30 Sep capture (07:00) is new. Germany has one of the two, Japan none: the
      // largest count is not every market's, so it reads "up to" — never "2" as if every market had two.
      expect(shelfChangeLines(h, SINCE)).toEqual([{ source: "shelf", text: "Amazon: up to 2 new daily reads through 1 Oct." }]);
      expect(shelfChangeLines(h, "2026-09-30T23:30:00Z")).toEqual([{ source: "shelf", text: "Amazon: no new daily read (latest 1 Oct)." }]);
      const all = ledger("2026-09-25", "2026-10-01", { US: { days: days("2026-09-25", "2026-10-01", () => 1) } });
      expect(shelfChangeLines(all, "2026-09-30T00:00:00Z")[0].text).toBe("Amazon: 1 new daily read through 1 Oct.");
    });

    it("repeats the latest pair's lede only when the pair is newer than the last look", () => {
      expect(brandsChangeLines(null, SINCE)).toEqual([]);
      expect(brandsChangeLines(brands({ baseline: true }), SINCE)).toEqual([]);
      expect(brandsChangeLines(brands(), "2026-10-01T00:00:00Z")).toEqual([]);
      expect(brandsChangeLines(brands(), SINCE)).toEqual([{ source: "brands", text: "Latest pair (30 Sep → 1 Oct): medicube moved most — +1 listing · 2 climbing · 1 falling across 2 markets." }]);
      expect(brandsChangeLines(brands({ lede: null }), SINCE)).toEqual([{ source: "brands", text: "Latest pair (30 Sep → 1 Oct): no K-brand moved." }]);
    });
  });

  describe("stocks", () => {
    const eq = (levels: (number | null)[], asOf = "2026-09-30") =>
      ({
        asOf,
        dates: ["2026-09-23", "2026-09-29", "2026-09-30"],
        lines: [{ id: "all", levels }],
        benchmarks: [
          { symbol: "^KS11", levels: [100, 98, 99] },
          { symbol: "^KQ11", levels: null },
        ],
      }) as unknown as EquityIndexResult;

    it("measures from the last close the reader could have seen, with each index that has one", () => {
      expect(stocksChangeLines(null, SINCE)).toEqual([]);
      // 30 Sep 00:56 KST: the 29 Sep close was the latest seen. KOSDAQ has no levels: left out.
      expect(stocksChangeLines(eq([100, 100, 102]), SINCE)).toEqual([{ source: "stocks", text: "K-beauty equal-weight line +2.0% from the 29 Sep 2026 close to 30 Sep 2026 (1 session); KOSPI +1.0%." }]);
      // 30 Sep 18:00 KST: the 30 Sep close was already in.
      expect(stocksChangeLines(eq([100, 100, 102]), "2026-09-30T09:00:00Z")).toEqual([{ source: "stocks", text: "KRX: no new close (latest 30 Sep 2026)." }]);
    });

    it("says nothing when sessions closed but the line has no level to compare", () => {
      expect(stocksChangeLines(eq([100, null, 102]), SINCE)).toEqual([]);
    });
  });

  describe("companies", () => {
    const FULL = companiesPayload();
    const full = snapshotOf({ companies: FULL }).companies!;
    const PARTIAL = companiesPayload({ skip: GERMANY_UNREAD });

    it("says nothing without a previous snapshot to diff against", () => {
      expect(companiesChangeLines(FULL, null)).toEqual([]);
      expect(companiesChangeLines(FULL, {})).toEqual([]);
      expect(companiesChangeLines(null, { companies: full })).toEqual([]);
    });

    it("names a company newly compared, with its outgrowth", () => {
      const genic = companiesRead(FULL).faster.concat(companiesRead(FULL).slower).find((c) => c.companyId === "genic")!;
      const lines = companiesChangeLines(FULL, { companies: { ...full, compared: full.compared.filter((id) => id !== "genic") } });
      // The name carries its filed period, as on the tile.
      expect(lines).toEqual([{ source: "companies", text: `Now compared with their markets: Genic H1 2026 (${formatPp(genic.pp)}).` }]);
    });

    it("never names a company that is no longer compared", () => {
      const now = snapshotOf({ companies: PARTIAL }).companies!;
      expect(full.compared.filter((id) => !now.compared.includes(id)).length).toBeGreaterThan(0);
      expect(companiesChangeLines(PARTIAL, { companies: full })).toEqual([]);
    });

    it("states a new filing as its one results-day line, and says nothing when nothing changed", () => {
      const lines = companiesChangeLines(FULL, { companies: { ...full, periods: { ...full.periods, apr: "1Q26" } } });
      expect(lines).toHaveLength(1);
      expect(lines[0].text).toMatch(
        /^APR Corp filed 2Q26: compared revenue \(77% of 2Q25 revenue\) [+−]\d+\.\d% in USD, KRW [+−]\d+\.\d%; total revenue KRW [+−]\d+\.\d%; market growth at its mix [+−]\d+\.\d%; outgrowth [+−]\d+\.\dpp\.$/,
      );
      const apr = FULL.companies.find((c) => c.companyId === "apr")!;
      expect(lines[0].text).toContain(`market growth at its mix ${formatPct(apr.fold.mix!.marketGrowth)}; outgrowth ${formatPp(apr.fold.mix!.outgrowthPp)}.`);
      expect(companiesChangeLines(FULL, { companies: full })).toEqual([]);
    });

    it("keeps only the complete clauses of a filing line, and names a one-line ODM's market for what it is", () => {
      const cosmax = (p: ReturnType<typeof companiesPayload>) => p.companies.find((c) => c.companyId === "cosmax")!;
      expect(overviewText.filingLine(cosmax(FULL))).toMatch(
        /^Cosmax filed H1 2026: Korea-entity revenue \(\d+% of H1 2025 revenue\) [+−]\d+\.\d% in USD, KRW [+−]\d+\.\d%; total revenue KRW [+−]\d+\.\d%; World cosmetics exports [+−]\d+\.\d%; outgrowth [+−]\d+\.\dpp\.$/,
      );
      // No USD/KRW: no USD clause, no outgrowth — the KRW total stays.
      expect(overviewText.filingLine(cosmax(companiesPayload({ fxRate: null })))).toMatch(/^Cosmax filed H1 2026: total revenue KRW [+−]\d+\.\d%\.$/);
    });

    it("states the quarter-not-yet-filed method change once — to a reader whose last snapshot predates it", () => {
      const before = { ...full };
      delete before.method;
      const lines = companiesChangeLines(FULL, { companies: before });
      expect(lines).toHaveLength(1);
      // The method alone: APR's, d'Alba's, VT's and Amorepacific's compared lines name Australia, a destination since 16 Oct, so
      // their old-rule figures are not ones any reader saw (the figures, on the day's own destinations: quarterNotYetFiled.test).
      expect(lines[0].text).toBe(
        "Method (from 7 Oct 2026): “Quarter so far” is now “Quarter not yet filed”, and weighs each line by the company's filed base period, as the filed comparison does, not by the latest disclosed mix.",
      );
      // The snapshot this visit stores carries the key: the next visit has no such line.
      expect(full.method).toBe("2026-10-07");
      expect(companiesChangeLines(FULL, { companies: full })).toEqual([]);
      // A reader new to the board has no snapshot, so no change to state.
      expect(companiesChangeLines(FULL, null)).toEqual([]);
    });

    it("reads a real payload into a sentence with no verdict in it", () => {
      const r = companiesText(companiesRead(PARTIAL))!;
      expect(r.text).toMatch(/^Of the \d+ companies compared with their markets, \d+ had compared revenue growth above their market's growth, \d+ below\.$/);
      expect(r.text).not.toMatch(/grew faster|grew fastest/);
      // Built from the real lines: Cosmecca's Englewood Lab Korea is named with its US comparison.
      const cm = [...companiesRead(FULL).faster, ...companiesRead(FULL).slower, ...companiesRead(FULL).level].find((c) => c.companyId === "cosmecca")!;
      expect(cm.offWorld).toEqual([{ line: "Englewood Lab Korea", regions: "the United States" }]);
      expect(companiesText(companiesRead(FULL))!.limit).toContain("against total cosmetics exports to the World (Cosmecca Korea's Englewood Lab Korea against exports to the United States).");
      expect(`${r.text} ${r.limit}`).not.toMatch(VERDICT);
    });
  });
});

describe("the templates' words", () => {
  it("never pass judgement, and never name something incomplete", () => {
    const texts = [
      demandText(demand()),
      demandText(demand({ fastest: null, weakest: null, yoy: null })),
      shelfText([shelfRead("US", "US", 15, -2), shelfRead("UK", "UK", 9, null)])!,
      brandsText(brands())!,
      stocksText(stocks())!,
      stocksText(stocks({ ks: null }))!,
      companiesText(companies())!,
    ].flatMap((r) => [r.text, r.limit]);
    for (const t of [...texts, EXPORTS_SHELF_LEDE, SHELF_RULE]) {
      expect(t, t).not.toMatch(VERDICT);
      expect(t, t).not.toMatch(INCOMPLETE);
    }
  });

  it("are English with USD values — no Korean-only labels in a sentence", () => {
    for (const t of [demandText(demand()).text, companiesText(companies())!.limit]) {
      expect(t).not.toMatch(/[가-힣]/);
      expect(t).not.toMatch(/₩/);
    }
  });
});

// ─── Release 2 ──────────────────────────────────────────────────────────────

/** The real fold, every destination read unless `skip` says otherwise. */
function realDemand(region: Record<string, number>, skip?: (partner: string, hs10: string, period: string) => boolean): DemandRead {
  const cells = syntheticCells("2025-01", "2026-08", { region: region as never }, skip);
  const p = buildTradePayload({ cells, runs: [], now: new Date("2026-09-20T00:00:00Z"), keyConfigured: true, source: "banked", windowMonths: 132, since: "2025-01" });
  return demandRead(p.bases.all, p.periods, p.destinations)!;
}
const ALL_UP = { US: 3.0, CN: 1.1, JP: 1.2, HK: 1.05, TW: 0.93, ASEAN: 1.3, EU27: 1.6, UK: 2.2, ROW: 1.3 };

describe("Release 2: the Exports tile's breadth line", () => {
  it("reads 'Rose in n of m destinations compared (3-month YoY)' — the Exports tab's own count — and the named destination contributing most", () => {
    expect(breadthLine(realDemand(ALL_UP))).toMatch(/^Rose in 8 of 12 destinations compared \(3-month YoY\); the named destination contributing most: the EU-27, \+\d+\.\dpp of World's \+\d+\.\d%\.$/);
  });

  it("adds the named destination contributing most only when World rose more than 1% and every bloc is drawn", () => {
    expect(breadthLine(realDemand({ US: 3.0, UK: 1.2 }))).toMatch(/^Rose in 2 of 12 destinations compared \(3-month YoY\); the named destination contributing most: the United States, \+\d+\.\dpp of World's \+\d+\.\d%\.$/);
    expect(breadthLine(realDemand({ US: 0.5 }))).toBe("Rose in 0 of 12 destinations compared (3-month YoY).");
  });

  it("gives Rest of world's pp in brackets when it added at least as much as the named bloc (to 0.1pp) — still naming the bloc", () => {
    expect(breadthLine(realDemand({ US: 1.2, ROW: 3.0 }))).toMatch(
      /^Rose in 2 of 12 destinations compared \(3-month YoY\); the named destination contributing most: the United States, \+\d+\.\dpp of World's \+\d+\.\d% \(Rest of world, a residual of many countries, \+\d+\.\dpp\)\.$/,
    );
  });

  it("has no line without a complete reading — thin, World not read, or a bloc not read", () => {
    const d = realDemand({ US: 1.4 });
    expect(breadthLine({ ...d, breadth: { ...d.breadth!, thin: true } })).toBeNull();
    expect(breadthLine({ ...d, breadth: undefined })).toBeNull();
    expect(breadthLine({ ...d, breadth: { ...d.breadth!, state: "world_unread" } })).toBeNull();
    expect(breadthLine({ ...d, breadth: { ...d.breadth!, unread: ["RUCA"] } })).toBeNull();
    expect(breadthLine(null)).toBeNull();
  });

  it("reads at the board month: a named partner unread from Jul 2026 ends the reading at Jun 2026", () => {
    const d = realDemand({ US: 1.4 }, (partner, _hs, period) => partner === "RU" && period >= "2026-07");
    expect(d.breadth!.period).toBe("2026-06");
    expect(breadthLine(d)).toMatch(/^Rose in \d+ of 12 destinations compared \(3-month YoY\)/);
  });

  it("puts the bloc sentence in the tile's limit", () => {
    expect(demandText(realDemand({ US: 1.4 })).limit.endsWith(BLOCS_LIMIT)).toBe(true);
  });
});

describe("Release 2: what changed — destinations rising", () => {
  const d = realDemand(ALL_UP);

  it("prints only when the month or the count moved", () => {
    expect(d.breadth!.up).toBe(8);
    expect(breadthChangeLines(d, { breadth: { period: "2026-08", n: 8, m: 12, u: 0, k: BLOCK_SLOTS_KEY } })).toEqual([]);
    expect(breadthChangeLines(d, { breadth: { period: "2026-08", n: 6, m: 12, u: 0, k: BLOCK_SLOTS_KEY } })).toEqual([
      { source: "exports", text: "Destinations rising (3-month YoY): 6 of 12 → 8 of 12 compared, since your last visit (Aug 2026)." },
    ]);
    expect(breadthChangeLines(d, { breadth: { period: "2026-07", n: 8, m: 12, u: 0, k: BLOCK_SLOTS_KEY } })[0].text).toContain("(Jul 2026 → Aug 2026)");
  });

  it("never compares a count stored over other slots: a record from before Australia joined says nothing, and does not throw", () => {
    // As stored before Australia joined the destinations: no `k`, eleven slots, Australia inside Rest of world.
    expect(breadthChangeLines(d, { breadth: { period: "2026-07", n: 6, m: 11, u: 0 } })).toEqual([]);
    expect(breadthChangeLines(d, { breadth: { period: "2026-08", n: 8, m: 11, u: 0 } })).toEqual([]);
    // Slots that differ from today's, however written, say nothing either.
    expect(breadthChangeLines(d, { breadth: { period: "2026-07", n: 6, m: 11, u: 0, k: BLOCK_SLOTS.filter((x) => x !== "AU").join(",") } })).toEqual([]);
    expect(BLOCK_SLOTS_KEY).toContain("AU");
  });

  it("compares only two complete readings: a remembered reading with unread blocs, or none, says nothing", () => {
    expect(breadthChangeLines(d, { breadth: { period: "2026-08", n: 7, m: 8, u: 3 } })).toEqual([]);
    expect(breadthChangeLines(d, { breadth: { period: "2026-08", n: 7, m: 8 } })).toEqual([]);
    expect(breadthChangeLines(d, { exports: { latest: "2026-07", withheld: [] } })).toEqual([]);
    expect(breadthChangeLines(d, null)).toEqual([]);
  });
});

describe("Release 2: who holds the most K-brand slots", () => {
  const read = (label: string, name: string | null, tied: string[] = []): TopOwnerRead =>
    ({
      market: label,
      label,
      now: name ? { id: name, name } : null,
      tiedWith: tied.map((n) => ({ id: n, name: n })),
      then: null,
      change: { delta: null, direction: null, why: null, detail: null, caution: false },
    }) as unknown as TopOwnerRead;

  it("groups markets by the owner that holds the most, most markets first, over the markets with a named owner", () => {
    const r = [read("US", "APR Corp"), read("UK", "APR Corp"), read("Germany", "APR Corp"), read("France", "APR Corp"), read("Spain", "APR Corp"), read("Japan", "The Founders")];
    expect(topOwnerClause(r)).toBe("APR Corp holds the most K-brand slots in 5 of the 6 markets with a named owner; The Founders in Japan (7-day means)");
    expect(topOwnerClause(r.slice(0, 5))).toBe("APR Corp holds the most K-brand slots in each of the 5 markets with a named owner (7-day means)");
    expect(topOwnerClause([read("US", "APR Corp")])).toBe("APR Corp holds the most K-brand slots in US (7-day means)");
    expect(topOwnerClause([read("US", null)])).toBeNull();
  });

  it("says a tie as a tie — no owner 'holds the most' where another holds as many", () => {
    const r = [read("US", "APR Corp"), read("UK", "APR Corp"), read("Spain", "APR Corp", ["The Founders"])];
    expect(topOwnerClause(r)).toBe("APR Corp holds the most K-brand slots in 2 of the 3 markets with a named owner; APR Corp and The Founders tie for the most in Spain (7-day means)");
    expect(topOwnerClause([read("Spain", "APR Corp", ["The Founders"])])).toBe("APR Corp and The Founders tie for the most K-brand slots in Spain (7-day means)");
  });

  it("reads a tie across the two windows by the owner both share, and prints no change of owner out of one", () => {
    // US: The Founders (Anua) holds two slots a day; APR (medicube) one, then two from 1 Sep — a tie, APR first by name.
    const day = (d: string): { place: Record<number, Place> } => ({
      place: d < "2026-09-01" ? { 5: L("MC1", "medicube cream"), 3: L("AN1", "Anua toner"), 9: L("AN2", "Anua oil") } : { 5: L("MC1", "medicube cream"), 20: L("MC2", "medicube pad"), 3: L("AN1", "Anua toner"), 9: L("AN2", "Anua oil") },
    });
    const h = ledgerOf("2026-08-01", "2026-09-29", { US: day });
    const us = largestOwner(h).find((r) => r.market === "US")!;
    expect(us.now!.name).toBe("The Founders");
    expect(us.tiedWith).toEqual([{ id: "apr", name: "APR Corp" }]);
    expect(us.change.why).toBeNull();
    expect(us.change.delta).toBe(0);
    // Seen before the tie (APR one slot), and now: the column showed The Founders alone, now a tie — no "changed" line.
    expect(ownerChangeLines(h, "2026-08-30T00:00:00Z")).toEqual([]);
    expect(topOwnerClause([us])).toBe("The Founders and APR Corp tie for the most K-brand slots in US (7-day means, reads in the 7 days to 29 Sep)");
  });

  it("never names 'Parent not established' as an owner — the map's own bucket, not only the ledger's fallback id", () => {
    const day = (): { place: Record<number, Place> } => ({ place: { 5: L("MC1", "medicube cream"), 3: L("LK1", "LAKA tint"), 4: L("LK2", "LAKA balm"), 6: L("LK3", "LAKA oil") } });
    const h = ledgerOf("2026-08-01", "2026-09-29", { US: day });
    expect(h.owners.find((o) => o.id === "unresolved-indie")!.expression).toBe("unresolved");
    const us = largestOwner(h).find((r) => r.market === "US")!;
    expect(us.now!.name).toBe("APR Corp");
    expect(us.now!.share).toBeCloseTo(1 / 4, 12);
    expect(us.tiedWith).toEqual([]);
  });

  it("leaves out a market whose current window has under 4 read days", () => {
    const day = (): { place: Record<number, Place> } => ({ place: { 5: L("MC1", "medicube cream"), 3: L("AN1", "Anua toner"), 9: L("AN2", "Anua oil") } });
    const apr = (): { place: Record<number, Place> } => ({ place: { 5: L("MC1", "medicube cream"), 6: L("MC2", "medicube pad"), 3: L("AN1", "Anua toner") } });
    // JP collected from 20 Sep, nothing read 23–26 Sep: 3 read days in the 7 to 29 Sep.
    const h = ledgerOf("2026-08-01", "2026-09-29", { US: apr, UK: apr, JP: (d) => (d >= "2026-09-20" && !(d >= "2026-09-23" && d <= "2026-09-26") ? day() : null) });
    const reads = largestOwner(h);
    expect(reads.find((r) => r.market === "JP")!.now).toBeNull();
    expect(topOwnerClause(reads)).toBe("APR Corp holds the most K-brand slots in each of the 2 markets with a named owner (7-day means, reads in the 7 days to 29 Sep)");
  });

  it("joins the Shelf tile's sentence when the owners are passed, and leaves it unchanged when not", () => {
    const m = [shelfRead("US", "US", 15, -2)];
    expect(shelfText(m, [read("US", "APR Corp")])!.text).toBe(`${shelfText(m)!.text} APR Corp holds the most K-brand slots in US (7-day means).`);
  });

  it("lists a change of top owner since the last visit, read from the dated bank", () => {
    const day = (d: string): { place: Record<number, Place> } => ({
      place: d < "2026-09-01" ? { 5: L("MC1", "medicube cream"), 20: L("MC2", "medicube pad"), 3: L("AN1", "Anua toner") } : { 5: L("MC1", "medicube cream"), 3: L("AN1", "Anua toner"), 9: L("AN2", "Anua oil") },
    });
    const h = ledgerOf("2026-08-01", "2026-09-29", { US: day, UK: () => ({ place: { 5: L("MC1", "medicube cream") } }) });
    // Last looked 30 Aug 09:00 KST: APR held the most in the US then.
    expect(ownerChangeLines(h, "2026-08-30T00:00:00Z")).toEqual([{ source: "shelf", text: "US: the owner with the most K-brand slots (7-day mean) changed from APR Corp to The Founders." }]);
    expect(ownerChangeLines(h, "2026-09-28T00:00:00Z")).toEqual([]);
    expect(largestOwner(h).find((r) => r.market === "US")!.change.why).toBe("owner_changed");
  });

  it("ends the change line with one full stop when the new owner's legal name carries its own", () => {
    // Germany, 2 Oct 2026: APR Corp → GOODAI GLOBAL INC. (Beauty of Joseon) printed "INC.." before.
    const day = (d: string): { place: Record<number, Place> } => ({
      place: d < "2026-09-01" ? { 5: L("MC1", "medicube cream"), 20: L("MC2", "medicube pad"), 3: L("BJ1", "Joseon sunscreen") } : { 5: L("MC1", "medicube cream"), 3: L("BJ1", "Joseon sunscreen"), 9: L("BJ2", "Joseon serum") },
    });
    const h = ledgerOf("2026-08-01", "2026-09-29", { US: day });
    expect(ownerChangeLines(h, "2026-08-30T00:00:00Z")).toEqual([{ source: "shelf", text: "US: the owner with the most K-brand slots (7-day mean) changed from APR Corp to GOODAI GLOBAL INC." }]);
  });

  it("ends the line once when the new owner's registered name ends in a full stop", () => {
    // Live, 3 Oct 2026: "Germany: the owner with the most K-brand slots (7-day mean) changed from APR Corp to GOODAI GLOBAL INC.." — two stops.
    const day = (d: string): { place: Record<number, Place> } => ({
      place: d < "2026-09-01" ? { 5: L("MC1", "medicube cream"), 20: L("MC2", "medicube pad"), 3: L("AN1", "Anua toner") } : { 5: L("MC1", "medicube cream"), 3: L("AN1", "Anua toner"), 9: L("AN2", "Anua oil") },
    });
    const h = ledgerOf("2026-08-01", "2026-09-29", { US: day });
    const dotted = { ...h, owners: h.owners.map((o) => (o.name === "The Founders" ? { ...o, name: "The Founders Inc." } : o)) };
    expect(ownerChangeLines(dotted, "2026-08-30T00:00:00Z").map((l) => l.text)).toEqual(["US: the owner with the most K-brand slots (7-day mean) changed from APR Corp to The Founders Inc."]);
  });
});

describe("Release 2: the new Overview sentences use no banned word", () => {
  it("passes BANNED_WORDS", () => {
    const d = realDemand({ US: 3.0, UK: 1.2 });
    const texts = [breadthLine(d)!, demandText(d).limit, ...breadthChangeLines(d, { breadth: { period: "2026-07", n: 1, m: 12, u: 0, k: BLOCK_SLOTS_KEY } }).map((l) => l.text)];
    expect(texts.length).toBe(3);
    for (const t of texts) expect(bannedIn(t), t).toEqual([]);
  });
});
