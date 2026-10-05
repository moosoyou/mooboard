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
import {
  AGREEMENT_RULE,
  SHELF_RULE,
  brandsChangeLines,
  brandsChips,
  brandsText,
  clocksText,
  companiesChangeLines,
  companiesChips,
  companiesText,
  crossReadText,
  demandChips,
  demandText,
  exportsCellText,
  exportsChangeLines,
  moved,
  shelfChangeLines,
  shelfChips,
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
import { bannedIn } from "../signalsText";
import { syntheticCells } from "./companyFixtures";
import { L, ledgerOf, type Place } from "./shelfFixtures";
import type { BrandMovement } from "../shelfLede";
import type { TradeStatus } from "../trade";
import { formatPp } from "../tradeFormat";
import { GERMANY_UNREAD, companiesPayload, cube, days, ledger, shelfRead } from "./overviewFixtures";

/**
 * Every template, every branch. The sentences are the Overview's whole
 * content for a reader with a minute, so each is pinned word for word where
 * the wording carries a rule (a threshold, a withheld name, a limit), and by
 * the words it must and must not use everywhere else.
 */

/** Words that pass judgement — never in a template. */
const VERDICT = /outperform|underperform|\bbeats?\b|\bstrong(er)?\b|\bweak(er)?\b|\bgood\b|\bbad\b|\bwinners?\b|\blosers?\b|\bhealthy\b|\bbullish\b|\bbearish\b|\bmomentum\b/i;

// ─── Fixtures ───────────────────────────────────────────────────────────────

type DemandOver = {
  yoy?: number | null;
  yoyWhy?: string | null;
  y3?: number | null;
  y3Why?: string | null;
  shift?: { festival: string; pair: [string, string] } | null;
  shift3?: { festival: string; pair: [string, string] } | null;
  pair?: number | null;
  fastest?: [string, number] | null;
  weakest?: [string, number] | null;
  withheld?: { key: string; label: string; missing?: [number, number]; note?: string }[];
  withheldAfter?: { period: string; missing?: [number, number] };
};
function demand(o: DemandOver = {}): DemandRead {
  return {
    destinations: 11,
    lede: {
      period: "2026-08",
      world: {
        usd: 1_310_000_000,
        index: 19,
        yoy: { delta: { pct: o.yoy === undefined ? 0.52 : o.yoy, why: o.yoyWhy ?? null } },
        yoy3mma: { pct: o.y3 === undefined ? 0.433 : o.y3, why: o.y3Why ?? null },
        shift: o.shift ?? null,
        shift3: o.shift3 ?? null,
        pair: o.pair == null ? null : { pct: o.pair, why: null },
        withheldAfter: o.withheldAfter,
      },
      fastest: o.fastest === undefined ? { key: "US", label: "United States", pct: 0.49 } : o.fastest && { key: "X", label: o.fastest[0], pct: o.fastest[1] },
      weakest: o.weakest === undefined ? { key: "TW", label: "Taiwan", pct: -0.071 } : o.weakest && { key: "Y", label: o.weakest[0], pct: o.weakest[1] },
      withheld: o.withheld ?? [],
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
    unread: [],
    noPrior: [],
    latestDate: "2026-10-01",
    priorDate: "2026-09-30",
    ...over,
  };
}

function stocks(over: { all?: number | null; ks?: number | null; kq?: number | null; vk?: number | null; vq?: number | null } = {}): StocksRead {
  const r = (x: number | null) => ({ "1m": null, "3m": null, ytd: x, "1y": null });
  return {
    asOf: "2026-09-30",
    members: { n: 14, kospi: 6, kosdaq: 8 },
    rows: [
      { id: "all", label: "K-beauty, all members", returns: r(over.all === undefined ? 0.236 : over.all) },
      { id: "^KS11", label: "KOSPI", returns: r(over.ks === undefined ? 0.623 : over.ks) },
      { id: "^KQ11", label: "KOSDAQ", returns: r(over.kq === undefined ? -0.075 : over.kq) },
    ],
    periods: [],
    vs: { kospi: r(over.vk === undefined ? -38.7 : over.vk), kosdaq: r(over.vq === undefined ? 31.1 : over.vq) },
    cautions: [],
    spark: null,
  };
}

const co = (id: string, name: string, pp: number | null, kind = "odm", period = "H1 2026 vs H1 2025", offWorld: CompanyGroupEntry["offWorld"] = []): CompanyGroupEntry => ({ companyId: id, name, kind, pp, period, offWorld });
/** Cosmecca as the live payload has it: its Incheon plant is compared with US exports, not the World. */
const COSMECCA_US = [{ line: "Englewood Lab Korea", regions: "the United States" }];
function companies(over: Partial<CompaniesRead> = {}): CompaniesRead {
  return {
    faster: [co("cosmecca", "Cosmecca Korea", 27.2, "odm", undefined, COSMECCA_US), co("genic", "Genic", 51)],
    slower: [co("cosmax", "Cosmax", -11.2), co("kolmar", "Kolmar Korea", -3.4), co("cnc", "C&C International", -28.1)],
    level: [],
    withheld: ["APR Corp", "d'Alba Global", "VT Co.", "CLIO Cosmetics", "Manyo Factory", "Silicon2", "Amorepacific Corp", "LG H&H"].map((n, i) => ({ ...co(`w${i}`, n, null, "brand"), why: "unread" as const })),
    notCompared: [{ ...co("ifamily-sc", "iFamily SC", null, "brand"), why: "not_disclosed" }],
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
    expect(slots(2.44)).toBe("+2.4");
    expect(slots(-5.62)).toBe("−5.6");
    expect(slots(-0.04)).toBe("0.0");
    expect(slots(0)).toBe("0.0");
  });
});

// ─── Demand ─────────────────────────────────────────────────────────────────

describe("the Demand tile's sentence", () => {
  it("states the month, both YoYs and the two ends of the destinations read in full", () => {
    const r = demandText(demand());
    expect(r.text).toBe(
      "Korean cosmetics exports were $1.31bn in Aug 2026, +52.0% YoY; Jun–Aug +43.3% on a year earlier. Of 11 destinations read in full, United States had the highest 3-month YoY (+49.0%), Taiwan the lowest (−7.1%).",
    );
    expect(r.limit).toBe("FOB shipments leaving Korea, not sell-through or K-brand sales — they include ODM output for foreign brands. Destinations are blocs; Rest of world is a residual.");
  });

  it("counts withheld destinations out of the ranking and says so in the limit", () => {
    const w = [
      { key: "EU27", label: "EU-27", missing: [10, 27] as [number, number] },
      { key: "UK", label: "United Kingdom", missing: [0, 1] as [number, number] },
    ];
    const r = demandText(demand({ withheld: w }));
    expect(r.text).toContain("Of 9 destinations read in full");
    expect(r.limit).toContain("2 destinations not read in full for Aug are not ranked.");
    expect(demandText(demand({ withheld: w.slice(0, 1) })).limit).toContain("1 destination not read in full for Aug is not ranked.");
  });

  it("names why a YoY is missing instead of printing a dash", () => {
    const r = demandText(demand({ yoy: null, yoyWhy: "small_base", y3: null, y3Why: "unread" }));
    expect(r.text).toContain("in Aug 2026 (no YoY: small base — the prior period averages under $1mn a month, so no % is shown)");
    expect(r.text).toContain("; no 3-month YoY (not every member was read for one of the two periods).");
    expect(demandText(demand({ yoy: null, y3: null })).text).toContain("(no YoY: no prior-year figure on the axis)");
  });

  it("flags a calendar shift, with the festival pair's combined YoY once both months are out", () => {
    const pair = demandText(demand({ shift: { festival: "Chuseok", pair: ["2026-09", "2026-10"] }, pair: 0.31 })).text;
    expect(pair).toContain(" Calendar-shifted by Chuseok; Sep–Oct combined +31.0%.");
    const open = demandText(demand({ shift3: { festival: "Chuseok", pair: ["2026-09", "2026-10"] } })).text;
    expect(open).toContain(" Calendar-shifted by Chuseok.");
  });

  it("names no fastest destination with fewer than two ranked", () => {
    expect(demandText(demand({ fastest: null, weakest: null })).text).toContain("Fewer than two destinations have a 3-month YoY for Aug, so none is named fastest.");
  });

  it("reads a real cube end to end, and a real Chuseok shift", () => {
    const c = cube({ WORLD: 1.3, US: 1.2, JP: 0.9 }, { unread: { UK: { from: "2026-08", missing: [0, 1] } } });
    expect(demandText(demandRead(c.cube, c.periods, c.destinations)!).text).toBe(
      "Korean cosmetics exports were $130mn in Aug 2026, +30.0% YoY; Jun–Aug +30.0% on a year earlier. Of 10 destinations read in full, United States had the highest 3-month YoY (+20.0%), Japan the lowest (−10.0%).",
    );
    const oct = cube({ WORLD: 1.3 }, { to: "2026-10" });
    expect(demandText(demandRead(oct.cube, oct.periods, oct.destinations)!).text).toContain("Calendar-shifted by Chuseok; Sep–Oct combined +30.0%.");
    const sep = cube({ WORLD: 1.3 }, { to: "2026-09" });
    expect(demandText(demandRead(sep.cube, sep.periods, sep.destinations)!).text).toContain("Calendar-shifted by Chuseok.");
  });
});

describe("the Demand tile's chips", () => {
  it("chips the feed states that are a caution, and none for a current or awaited feed", () => {
    expect(demandChips(null, status("partial")).map((c) => c.label)).toEqual(["Not fully banked"]);
    expect(demandChips(null, status("stale"))[0]).toEqual({ label: "Not checked since due", title: "state stale" });
    expect(demandChips(null, status("fetch_failed"))[0].label).toBe("Last check failed");
    expect(demandChips(null, status("not_connected"))[0].label).toBe("Feed not connected");
    for (const s of ["current", "awaiting_release", "empty", "fixture"] as const) expect(demandChips(null, status(s))).toEqual([]);
    expect(demandChips(null, null)).toEqual([]);
  });

  it("chips withheld destinations with their coverage, and a newest month not complete", () => {
    const chips = demandChips(
      demand({
        withheld: [
          { key: "EU27", label: "EU-27", missing: [10, 27] },
          { key: "UK", label: "United Kingdom", missing: [0, 1] },
          { key: "ROW", label: "Rest of world", note: "disagree" },
          { key: "ME", label: "Middle East" },
        ],
        withheldAfter: { period: "2026-09", missing: [0, 1] },
      }),
      status("current"),
    );
    expect(chips.map((c) => c.label)).toEqual(["4 of 11 destinations withheld", "Sep 2026 incomplete"]);
    expect(chips[0].title).toContain("EU-27 (10 of 27 read), United Kingdom (not read), Rest of world (datasets disagree), Middle East.");
    expect(chips[1].title).toBe("Sep 2026 is on the axis but World is not complete for it (not read), so the latest month shown is Aug 2026.");
    expect(demandChips(demand({ withheldAfter: { period: "2026-09" } }), null)[0].title).toBe("Sep 2026 is on the axis but World is not complete for it, so the latest month shown is Aug 2026.");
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

  it("gives the range across markets, then which way each moved over 30 days, and who is not compared", () => {
    const r = shelfText(six);
    expect(r.text).toBe(
      "Mapped Korean brands held 9 (UK) to 20 (Spain) of the top 100 Beauty ranks on the latest ladders. Over 30 days (7-day means) the count rose in Spain, fell in UK and Germany and moved less than 1 slot in France; US and Japan are not compared.",
    );
    expect(r.limit).toBe("A floor: untitled slots (up to 2 on a latest ladder) and brands the map does not know are not counted. Rank orders listings by recent unit sales on one Amazon node; it is not revenue or market share.");
  });

  it("names every market at a tied end, and a single uncompared market in the singular", () => {
    const r = shelfText([shelfRead("US", "US", 9, 1), shelfRead("UK", "UK", 9, 2), shelfRead("DE", "Germany", 12, null)]);
    expect(r.text).toBe("Mapped Korean brands held 9 (US and UK) to 12 (Germany) of the top 100 Beauty ranks on the latest ladders. Over 30 days (7-day means) the count rose in US and UK; Germany is not compared.");
  });

  it("handles one market, equal markets, no comparable change and no market read", () => {
    expect(shelfText([shelfRead("US", "US", 15, 3)]).text).toBe("Mapped Korean brands held 15 of the top 100 Beauty ranks in US on the latest ladder. Over 30 days (7-day means) the count rose in US.");
    expect(shelfText([shelfRead("US", "US", 15, null), shelfRead("UK", "UK", 15, null)]).text).toBe(
      "Mapped Korean brands held 15 of the top 100 Beauty ranks in each of 2 marketplaces on the latest ladders. No marketplace has a comparable 30-day change yet.",
    );
    const none = shelfText([shelfRead("US", "US", null, null)]);
    expect(none.text).toBe("No Amazon ladder has been read on this node yet.");
    expect(none.limit).toContain("up to 0 on a latest ladder");
  });

  it("states its rule with the thresholds that decide it", () => {
    expect(SHELF_RULE).toContain("7 days to the newest read day");
    expect(SHELF_RULE).toContain("30 days earlier");
    // The band as the code draws it: a change of exactly 1 slot is "up" (shelfDirection).
    expect(SHELF_RULE).toContain("Flat when the change is under 1 slot either way");
    expect(SHELF_RULE).not.toContain("±1 slot");
    // Read from the constants that decide them, so the text cannot drift.
    expect(WINDOW_OK_DAYS).toBe(4);
    expect(BARE_TOLERANCE).toBe(2.5);
    expect(SHELF_RULE).toContain(`fewer than ${WINDOW_OK_DAYS} days read`);
    expect(SHELF_RULE).toContain(`differ by ${BARE_TOLERANCE} or more`);
  });
});

describe("the Shelf tile's chips", () => {
  it("chips a market never read, thin coverage and a stale market — nothing for a healthy one", () => {
    const chips = shelfChips([
      shelfRead("US", "US", 15, 1),
      shelfRead("UK", "UK", null, null),
      shelfRead("JP", "Japan", 10, null, { coverage: { read: 6, span: 12, since: "2026-09-20", low: true }, lagDays: 3, latest: { date: "2026-09-28", k: 10, kt: 6, bare: 15 } }),
      shelfRead("DE", "Germany", 14, 1, { coverage: { read: 52, span: 68, low: true }, lagDays: 2 }),
    ]);
    expect(chips.map((c) => c.label)).toEqual(["UK: not read", "Japan: 6 of 12 days read", "Japan: last read 28 Sep", "Germany: 52 of 68 days read"]);
    expect(chips[0].title).toContain("absent from every count, not zero");
    expect(chips[1].title).toBe("50% of days read since 20 Sep — below 80%. Failed captures are gaps, never interpolated.");
    expect(chips[2].title).toBe("The newest Japan ladder read is 3 days older than the other markets'.");
    expect(chips[3].title).toBe("76% of days read — below 80%. Failed captures are gaps, never interpolated.");
  });
});

// ─── Brands ─────────────────────────────────────────────────────────────────

describe("the Brands tile's sentence", () => {
  it("names who moved most, who entered and the largest climb", () => {
    const r = brandsText(brands());
    expect(r.text).toBe("medicube moved most between the last two captures: +1 SKU · 2 climbing · 1 falling across 2 markets. New or returning SKUs: Biodance (2). Largest single climb: medicube, up 55 ranks.");
    expect(r.limit).toContain('"Moved most" is the Shelf lede\'s order — rank moves plus 12 per SKU in or out — a sort, not a score.');
  });

  it("lists at most three entrants and counts the rest", () => {
    const e = ["A", "B", "C", "D", "E"].map((b) => ({ brand: b, entries: 1, markets: ["US"] }));
    expect(brandsText(brands({ entrants: e })).text).toContain("New or returning SKUs: A (1), B (1), C (1) and 2 more brands.");
    expect(brandsText(brands({ entrants: e.slice(0, 4) })).text).toContain("C (1) and 1 more brand.");
  });

  it("says when no brand added a SKU and there was no climb", () => {
    const r = brandsText(brands({ entrants: [], climb: { brand: "Anua", ranks: 1 } }));
    expect(r.text).toContain(" No mapped brand added a SKU. Largest single climb: Anua, up 1 rank.");
    expect(brandsText(brands({ climb: null })).text).not.toContain("Largest single climb");
  });

  it("keeps a quiet day quiet, and a baseline a baseline", () => {
    expect(brandsText(brands({ lede: null })).text).toBe("No mapped brand moved between the last two captures.");
    expect(brandsText(brands({ baseline: true, lede: null })).text).toBe("No marketplace has two usable captures in a row, so there is no movement to read yet.");
  });

  it("names the markets left out of the pair in the limit, and chips them", () => {
    const b = brands({ unread: ["JP"], noPrior: ["UK", "DE"] });
    expect(brandsText(b).limit).toContain(" JP, UK and DE left out of this pair.");
    expect(brandsChips(b).map((c) => c.label)).toEqual(["JP unread", "UK and DE: no prior"]);
    expect(brandsChips(brands())).toEqual([]);
  });
});

// ─── Stocks ─────────────────────────────────────────────────────────────────

describe("the Stocks tile's sentence", () => {
  it("sets the line against both indices over the same sessions, as differences in pp", () => {
    const r = stocksText(stocks());
    expect(r.text).toBe("The equal-weight line of 14 K-beauty names rose 23.6% this year to 30 Sep 2026; KOSPI rose 62.3% and KOSDAQ fell 7.5%. That is −38.7pp against KOSPI and +31.1pp against KOSDAQ.");
    expect(r.limit).toBe("Prices only (split-adjusted, no dividends), equal weight, rebalanced each month-end. 6 names list on KOSPI and 8 on KOSDAQ, so both are shown. A line, not a score or a portfolio.");
  });

  it("says which side has no figure, and keeps whichever difference it has", () => {
    expect(stocksText(stocks({ ks: null, vk: null })).text).toBe("The equal-weight line of 14 K-beauty names rose 23.6% this year to 30 Sep 2026; KOSPI has no figure and KOSDAQ fell 7.5%. That is +31.1pp against KOSDAQ.");
    expect(stocksText(stocks({ kq: null, vq: null })).text).toContain("That is −38.7pp against KOSPI.");
    expect(stocksText(stocks({ all: null, vk: null, vq: null })).text).toBe("The equal-weight line of 14 K-beauty names has no figure this year to 30 Sep 2026.");
    expect(stocksText(stocks({ all: 0 })).text).toContain("names was unchanged this year");
  });

  it("phrases each period", () => {
    const s = stocks();
    s.rows[0].returns["1y"] = 0.001;
    expect(stocksText(s, "1y").text).toContain("rose 0.1% over the last year");
    expect(stocksText(s, "1m").text).toContain("has no figure over the last month");
    expect(stocksText(s, "3m").text).toContain("over the last three months");
  });
});

// ─── Companies ──────────────────────────────────────────────────────────────

describe("the Companies tile's sentence", () => {
  it("counts the compared, the faster and the slower, names what is withheld and why, and states the periods", () => {
    const r = companiesText(companies());
    expect(r.text).toBe(
      "5 of 14 companies can be compared with their markets today: 2 with compared revenue growth above market growth at their mix (positive outgrowth), 3 below. 8 are withheld until every destination behind them is read — nothing is estimated. iFamily SC discloses no regional split.",
    );
    expect(r.limit).toBe(
      "Latest filing, USD: H1 2026 vs H1 2025 (APR Corp and CLIO Cosmetics: 2Q26 vs 2Q25). Growth is of each company's compared revenue lines, not its total revenue. " +
        "All 5 compared are ODMs, read by their Korea entities only and set against total cosmetics exports to the World (Cosmecca Korea's Englewood Lab Korea against exports to the United States). " +
        "Outgrowth = compared revenue growth − market growth, in pp, split at 0.0pp as printed; not a forecast or a score.",
    );
  });

  it("counts a level company, and states each withholding reason in its own words", () => {
    const w = (name: string, why: "unread" | "fx" | "unavailable" | "not_comparable" | "no_rate") => ({ ...co(name, name, null, "brand"), why });
    const r = companiesText(
      companies({
        level: [co("x", "Level Co", 0.02, "brand")],
        withheld: [w("A", "unread"), w("B", "fx"), w("C", "fx"), w("D", "unavailable"), w("E", "not_comparable"), w("F", "no_rate")],
        notCompared: [
          { ...co("n1", "N1", null, "brand"), why: "not_disclosed" },
          { ...co("n2", "N2", null, "brand"), why: "not_disclosed" },
          { ...co("n3", "N3", null, "brand"), why: "no_lines" },
        ],
      }),
    );
    expect(r.text).toContain("6 of 14 companies can be compared with their markets today: 2 with compared revenue growth above market growth at their mix (positive outgrowth), 3 below, 1 level to one decimal.");
    expect(r.text).toContain(" One is withheld until every destination behind it is read — nothing is estimated.");
    expect(r.text).toContain(" B and C have no USD growth (the USD/KRW average is not available).");
    expect(r.text).toContain(" For one, Korea Customs exports could not be read.");
    expect(r.text).toContain(" For E, a customs code change makes the market comparison not comparable.");
    expect(r.text).toContain(" For F, a market line has no growth rate (small base).");
    expect(r.text).toContain(" N1 and N2 disclose no regional split. N3 has no export comparator.");
    expect(r.limit).toContain(
      "The 5 ODMs among them are read by their Korea entities only and set against total cosmetics exports to the World (Cosmecca Korea's Englewood Lab Korea against exports to the United States).",
    );
  });

  it("handles the singular cases and the empty ones", () => {
    const fx1 = companiesText(companies({ withheld: [{ ...co("b", "B", null), why: "fx" }], notCompared: [{ ...co("n", "N", null), why: "no_lines" }, { ...co("m", "M", null), why: "no_lines" }] })).text;
    expect(fx1).toContain(" B has no USD growth");
    expect(fx1).toContain(" N and M have no export comparator.");
    expect(companiesText(companies({ withheld: [w2("unavailable", "u1"), w2("unavailable", "u2")] })).text).toContain(" For 2, Korea Customs exports could not be read.");
    const one = companiesText(companies({ faster: [co("g", "Genic", 51)], slower: [], periods: [{ label: "H1 2026 vs H1 2025", names: ["Genic"] }] }));
    expect(one.limit).toBe(
      "Latest filing, USD: H1 2026 vs H1 2025. Growth is of each company's compared revenue lines, not its total revenue. The compared name is an ODM, read by its Korea entity only and set against total cosmetics exports to the World. Outgrowth = compared revenue growth − market growth, in pp, split at 0.0pp as printed; not a forecast or a score.",
    );
    const brandOnly = companiesText(companies({ faster: [co("a", "A", 1, "brand", undefined, [{ line: "Japan", regions: "Japan" }])], slower: [co("o", "O", -1, "odm")] }));
    expect(brandOnly.limit).toContain(" The ODM among them is read by its Korea entity only and set against total cosmetics exports to the World. ");
    expect(companiesText(companies({ faster: [], slower: [] })).text).toMatch(/^None of the 14 companies can be compared with their markets today\./);
    expect(companiesText(companies({ faster: [], slower: [] })).limit).not.toContain("ODM");
    expect(companiesText({ faster: [], slower: [], level: [], withheld: [], notCompared: [], total: 0, periods: [] })).toEqual({
      text: "No company records are loaded.",
      limit: "Outgrowth = compared revenue growth − market growth, in pp, split at 0.0pp as printed; not a forecast or a score.",
    });
  });

  it("names an ODM's off-World comparison from its lines, never calling every ODM World-only", () => {
    const one = companiesText(companies({ faster: [co("x", "X Co", 1, "odm", undefined, [{ line: "Tokyo plant", regions: "Japan" }])], slower: [] }));
    expect(one.limit).toContain(" The compared name is an ODM, read by its Korea entities only and set against total cosmetics exports to the World (X Co's Tokyo plant against exports to Japan). ");
    const two = companiesText(
      companies({ faster: [co("x", "X Co", 1, "odm", undefined, [{ line: "Tokyo plant", regions: "Japan" }]), co("y", "Y Co", 2, "odm", undefined, COSMECCA_US)], slower: [] }),
    );
    expect(two.limit).toContain("(X Co's Tokyo plant against exports to Japan and Y Co's Englewood Lab Korea against exports to the United States)");
  });

  it("chips the withheld count with every name and reason", () => {
    const [chip] = companiesChips(companies());
    expect(chip.label).toBe("8 of 14 withheld");
    expect(chip.title).toBe(
      "APR Corp, d'Alba Global, VT Co., CLIO Cosmetics, Manyo Factory, Silicon2, Amorepacific Corp and LG H&H: market growth at their mix is withheld (markets not fully read). Nothing is estimated in the meantime.",
    );
    expect(companiesChips(companies({ withheld: [] }))).toEqual([]);
  });
});
const w2 = (why: "unavailable", id = "u") => ({ ...co(id, "U", null), why });

// ─── The cross-check ────────────────────────────────────────────────────────

describe("the cross-check's words", () => {
  const row = (over: Partial<CrossRow>): CrossRow =>
    ({ def: { key: "US", label: "United States", region: "US", amazon: ["US"] }, exports: null, shelf: [], shelfDirection: null, read: "na", naReason: null, ...over }) as CrossRow;

  it("reads agree, diverge, or n/a with its reason — and nothing else", () => {
    expect(crossReadText(row({ read: "agree" }))).toEqual({ label: "agree", reason: null });
    expect(crossReadText(row({ read: "diverge" }))).toEqual({ label: "diverge", reason: null });
    const reasons = {
      exports_unavailable: "exports not loaded",
      exports_withheld: "no export rate",
      no_amazon: "no Amazon marketplace read",
      shelf_unavailable: "shelf not loaded",
      shelf_withheld: "shelf change withheld",
      shelf_mixed: "Amazon markets point different ways",
    } as const;
    for (const [k, v] of Object.entries(reasons)) expect(crossReadText(row({ naReason: k as keyof typeof reasons }))).toEqual({ label: "n/a", reason: v });
    expect(crossReadText(row({}))).toEqual({ label: "n/a", reason: null });
  });

  it("prints the export cell's rate, or its reason — unread and breaks in amber", () => {
    const ex = (pct: number | null, why: CrossRow["exports"] extends infer E ? (E extends { why: infer W } ? W : never) : never, missing?: [number, number]) =>
      row({ exports: { key: "US", pct, why, period: "2026-08", direction: null, ...(missing ? { missing } : {}) } });
    expect(exportsCellText(ex(0.49, null))).toEqual({ text: "+49.0%", title: "Three months to Aug 2026 against the same months a year earlier.", caution: false });
    expect(exportsCellText(ex(null, "unread", [10, 27]))).toMatchObject({ text: "10 of 27 read", caution: true });
    expect(exportsCellText(ex(null, "unread", [0, 1]))).toMatchObject({ text: "not read", caution: true });
    expect(exportsCellText(ex(null, "unread"))).toMatchObject({ text: "unread", caution: true });
    expect(exportsCellText(ex(null, "break"))).toMatchObject({ text: "not comparable", caution: true });
    expect(exportsCellText(ex(null, "small_base"))).toMatchObject({ text: "small base", caution: false });
    expect(exportsCellText(ex(null, "no_prior"))).toMatchObject({ text: "—", caution: false });
    expect(exportsCellText(ex(null, null))).toEqual({ text: "—", title: "", caution: false });
    expect(exportsCellText(row({}))).toEqual({ text: "not loaded", title: "The export payload is not available.", caution: true });
  });

  it("states the two clocks, with or without the dates", () => {
    expect(clocksText("2026-08", "2026-10-01")).toBe(
      'Exports are monthly: the three months to Aug 2026 against the same three a year earlier, published about 15 days after each month ends. The shelf is daily: the 7 days to 1 Oct against the 7 days to 1 Sep. The two windows differ in length and timing, so "agree" is a match of directions, not a measured link between the two.',
    );
    expect(clocksText(null, null)).toBe(
      'Exports are monthly, published about 15 days after each month ends. The shelf is daily, read as 7-day means 30 days apart. The two windows differ in length and timing, so "agree" is a match of directions, not a measured link between the two.',
    );
  });

  it("states the agreement rule with its flat bands, and refuses a score", () => {
    expect(AGREEMENT_RULE).toContain("exports flat within ±1%, the shelf flat when it moved less than 1 slot either way");
    expect(AGREEMENT_RULE).toContain('"agree"');
    expect(AGREEMENT_RULE).toContain('"diverge"');
    expect(AGREEMENT_RULE).toContain('"n/a"');
    expect(AGREEMENT_RULE).toContain("Nothing is weighed, netted or summed into a score.");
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
  });

  describe("exports", () => {
    it("says nothing without the export read, and when the next month is due when nothing is new", () => {
      expect(exportsChangeLines(null, null, null, SINCE)).toEqual([]);
      expect(exportsChangeLines(demand(), status("current"), null, SINCE)).toEqual([{ source: "exports", text: "Korea Customs: no new month; Sep 2026 is due ≈ 15 Oct.", caution: false }]);
      expect(exportsChangeLines(demand(), status("stale", { period: "2026-09", approxDate: "2026-10-15", overdue: true }), null, SINCE)).toEqual([
        { source: "exports", text: "Korea Customs: no new month; Sep 2026 was due ≈ 15 Oct.", caution: true },
      ]);
      expect(exportsChangeLines(demand(), null, null, SINCE)[0].text).toBe("Korea Customs: no new month.");
    });

    it("on a first visit, calls a month new when its release fell inside the window", () => {
      const lines = exportsChangeLines(demand({ withheld: [{ key: "UK", label: "United Kingdom" }] }), status("partial"), null, "2026-09-10T00:00:00Z");
      expect(lines).toEqual([
        { source: "exports", text: "Korea Customs: Aug 2026 is in — $1.31bn, +52.0% YoY, +43.3% on the 3-month measure.", caution: false },
        { source: "exports", text: "For Aug, 1 destination is not read in full yet and is withheld.", caution: true },
      ]);
      expect(exportsChangeLines(demand({ yoy: null, y3: null }), null, null, "2026-09-10T00:00:00Z")[0].text).toBe("Korea Customs: Aug 2026 is in — $1.31bn, no YoY.");
    });

    it("against the last snapshot: a new month, destinations now read, destinations now withheld", () => {
      const newMonth = exportsChangeLines(demand({ withheld: [{ key: "UK", label: "United Kingdom" }, { key: "ME", label: "Middle East" }] }), null, { exports: { latest: "2026-07", withheld: [] } }, SINCE);
      expect(newMonth.map((l) => l.text)).toEqual(["Korea Customs: Aug 2026 is in — $1.31bn, +52.0% YoY, +43.3% on the 3-month measure.", "For Aug, 2 destinations are not read in full yet and are withheld."]);
      const filled = exportsChangeLines(demand({ withheld: [{ key: "ME", label: "Middle East" }] }), null, { exports: { latest: "2026-08", withheld: ["EU27", "UK"] } }, SINCE);
      expect(filled).toEqual([{ source: "exports", text: "Now read in full for Aug: EU-27 and United Kingdom.", caution: false }, { source: "exports", text: "Withheld for Aug since your last visit: Middle East (not every member read).", caution: true }]);
      const same = exportsChangeLines(demand(), status("current"), { exports: { latest: "2026-08", withheld: [] } }, SINCE);
      expect(same[0].text).toBe("Korea Customs: no new month; Sep 2026 is due ≈ 15 Oct.");
    });
  });

  describe("shelf and brands", () => {
    const h = ledger("2026-09-25", "2026-10-01", {
      US: { days: days("2026-09-25", "2026-10-01", () => 15) },
      DE: { days: days("2026-09-25", "2026-10-01", () => 15, () => 0, (d) => d === "2026-10-01") },
      JP: { days: days("2026-09-25", "2026-09-29", () => 10) },
    });

    it("counts the captures banked after the reader looked — the morning's included — and who has fewer", () => {
      expect(shelfChangeLines(null, SINCE)).toEqual([]);
      // 30 Sep 00:56 KST: the 30 Sep capture (07:00) is new.
      expect(shelfChangeLines(h, SINCE)).toEqual([{ source: "shelf", text: "Amazon: 2 new daily captures through 1 Oct; fewer for Germany (1) and Japan (0).", caution: true }]);
      expect(shelfChangeLines(h, "2026-09-30T23:30:00Z")).toEqual([{ source: "shelf", text: "Amazon: no new daily capture (latest 1 Oct).", caution: false }]);
      const all = ledger("2026-09-25", "2026-10-01", { US: { days: days("2026-09-25", "2026-10-01", () => 1) } });
      expect(shelfChangeLines(all, SINCE)[0]).toEqual({ source: "shelf", text: "Amazon: 2 new daily captures through 1 Oct.", caution: false });
      expect(shelfChangeLines(all, "2026-09-30T00:00:00Z")[0].text).toBe("Amazon: 1 new daily capture through 1 Oct.");
    });

    it("repeats the latest pair's lede only when the pair is newer than the last look", () => {
      expect(brandsChangeLines(null, SINCE)).toEqual([]);
      expect(brandsChangeLines(brands({ baseline: true }), SINCE)).toEqual([]);
      expect(brandsChangeLines(brands(), "2026-10-01T00:00:00Z")).toEqual([]);
      expect(brandsChangeLines(brands(), SINCE)).toEqual([{ source: "brands", text: "Latest pair (30 Sep → 1 Oct): medicube moved most — +1 SKU · 2 climbing · 1 falling across 2 markets.", caution: false }]);
      expect(brandsChangeLines(brands({ lede: null, priorDate: null }), SINCE)).toEqual([{ source: "brands", text: "Latest pair (1 Oct): no mapped brand moved.", caution: false }]);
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

    it("measures from the last close the reader could have seen", () => {
      expect(stocksChangeLines(null, SINCE)).toEqual([]);
      // 30 Sep 00:56 KST: the 29 Sep close was the latest seen.
      expect(stocksChangeLines(eq([100, 100, 102]), SINCE)).toEqual([
        { source: "stocks", text: "K-beauty equal-weight line +2.0% from the 29 Sep 2026 close to 30 Sep 2026 (1 session); KOSPI +1.0%, KOSDAQ not available.", caution: false },
      ]);
      // 30 Sep 18:00 KST: the 30 Sep close was already in.
      expect(stocksChangeLines(eq([100, 100, 102]), "2026-09-30T09:00:00Z")).toEqual([{ source: "stocks", text: "KRX: no new close (latest 30 Sep 2026).", caution: false }]);
    });

    it("says so in amber when sessions closed but the line has no level to compare", () => {
      expect(stocksChangeLines(eq([100, null, 102]), SINCE)).toEqual([{ source: "stocks", text: "KRX: the K-beauty line has no level to compare across your window.", caution: true }]);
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
      expect(lines).toEqual([{ source: "companies", text: `Now compared with their markets: Genic (${formatPp(genic.pp)}).`, caution: false }]);
    });

    it("names companies no longer compared, in amber", () => {
      const lines = companiesChangeLines(PARTIAL, { companies: full });
      const now = snapshotOf({ companies: PARTIAL }).companies!;
      const gone = full.compared.filter((id) => !now.compared.includes(id));
      expect(gone.length).toBeGreaterThan(0);
      expect(lines).toHaveLength(1);
      expect(lines[0].caution).toBe(true);
      expect(lines[0].text).toMatch(/^No longer compared: .+ — now withheld\.$/);
    });

    it("names a new filing period, and says plainly when nothing changed", () => {
      expect(companiesChangeLines(FULL, { companies: { ...full, periods: { ...full.periods, apr: "1Q26" } } })).toEqual([
        { source: "companies", text: "New filing period: APR Corp (2Q26).", caution: false },
      ]);
      expect(companiesChangeLines(FULL, { companies: full })).toEqual([{ source: "companies", text: "Companies: no change in which names can be compared.", caution: false }]);
    });

    it("reads a real payload into a sentence with no verdict in it", () => {
      const r = companiesText(companiesRead(PARTIAL));
      expect(r.text).toMatch(/^\d+ of 14 companies can be compared with their markets today: \d+ with compared revenue growth above market growth at their mix \(positive outgrowth\), \d+ below\./);
      expect(r.text).not.toMatch(/grew faster|grew fastest/);
      // Built from the real lines: Cosmecca's Englewood Lab Korea is named with its US comparison.
      const cm = [...companiesRead(FULL).faster, ...companiesRead(FULL).slower, ...companiesRead(FULL).level].find((c) => c.companyId === "cosmecca")!;
      expect(cm.offWorld).toEqual([{ line: "Englewood Lab Korea", regions: "the United States" }]);
      expect(companiesText(companiesRead(FULL)).limit).toContain("set against total cosmetics exports to the World (Cosmecca Korea's Englewood Lab Korea against exports to the United States).");
      expect(r.text).toContain("iFamily SC discloses no regional split.");
      expect(`${r.text} ${r.limit}`).not.toMatch(VERDICT);
    });
  });
});

describe("the templates' words", () => {
  it("never pass judgement", () => {
    const texts = [
      demandText(demand()),
      demandText(demand({ withheld: [{ key: "UK", label: "United Kingdom" }] })),
      shelfText([shelfRead("US", "US", 15, -2), shelfRead("UK", "UK", 9, null)]),
      brandsText(brands()),
      stocksText(stocks()),
      companiesText(companies()),
    ].flatMap((r) => [r.text, r.limit]);
    for (const t of [...texts, AGREEMENT_RULE, SHELF_RULE, clocksText("2026-08", "2026-10-01")]) expect(t, t).not.toMatch(VERDICT);
  });

  it("are English with USD values — no Korean-only labels in a sentence", () => {
    for (const t of [demandText(demand()).text, companiesText(companies()).limit]) {
      expect(t).not.toMatch(/[가-힣]/);
      expect(t).not.toMatch(/₩/);
    }
  });
});

// ─── Release 2 ──────────────────────────────────────────────────────────────

/** The real fold: Russia and Israel's hair lines unread from Jun 2025 (backfill day 3 pending) unless `allRead`. */
function realDemand(region: Record<string, number>, opts: { allRead?: boolean } = {}): DemandRead {
  const skip = opts.allRead ? undefined : (partner: string, hs10: string, period: string) => period >= "2025-06" && (partner === "RU" || (partner === "IL" && hs10.startsWith("3305")));
  const cells = syntheticCells("2025-01", "2026-08", { region: region as never }, skip);
  const p = buildTradePayload({ cells, runs: [], now: new Date("2026-09-20T00:00:00Z"), keyConfigured: true, source: "banked", windowMonths: 132, since: "2025-01" });
  return demandRead(p.bases.all, p.periods, p.destinations)!;
}

describe("Release 2: the Exports tile's breadth line", () => {
  it("reads 'Rose in n of m read destinations (3-month YoY)', with an amber chip while blocs are unread, and no contributor", () => {
    const r = breadthLine(realDemand({ US: 3.0, CN: 1.1, JP: 1.2, HK: 1.05, TW: 0.93, ASEAN: 1.3, EU27: 1.6, UK: 2.2, ROW: 1.3 }))!;
    expect(r.text).toBe("Rose in 7 of 8 read destinations (3-month YoY)");
    expect(r.chip!.label).toBe("3 not read");
    expect(r.chip!.title).toContain("Middle East, Russia & Central Asia and Rest of world");
  });

  it("adds the largest contributor only when World rose more than 1% and every bloc is read", () => {
    const r = breadthLine(realDemand({ US: 3.0, UK: 1.2 }, { allRead: true }))!;
    expect(r.text).toMatch(/^Rose in 2 of 11 read destinations \(3-month YoY\); largest contributing bloc: United States, \+\d+\.\dpp of World's \+\d+\.\d%$/);
    expect(r.chip).toBeNull();
    const down = breadthLine(realDemand({ US: 0.5 }, { allRead: true }))!;
    expect(down.text).toBe("Rose in 0 of 11 read destinations (3-month YoY)");
  });

  it("gives Rest of world's pp in brackets when its bar is at least as long as the named bloc's — still naming the bloc", () => {
    const r = breadthLine(realDemand({ US: 1.2, ROW: 3.0 }, { allRead: true }))!;
    expect(r.text).toMatch(
      /^Rose in 2 of 11 read destinations \(3-month YoY\); largest contributing bloc: United States, \+\d+\.\dpp of World's \+\d+\.\d% \(Rest of world, a residual of many countries, \+\d+\.\dpp\)$/,
    );
  });

  it("says when too few destinations are read", () => {
    const d = realDemand({ US: 1.4 }, { allRead: true });
    const thin = { ...d, breadth: { ...d.breadth!, thin: true } };
    expect(breadthLine(thin)!.text).toBe("Too few destinations read for a breadth reading in Aug 2026.");
    expect(breadthLine({ ...d, breadth: undefined })).toBeNull();
    expect(breadthLine({ ...d, breadth: { ...d.breadth!, state: "world_unread" } })!.text).toBe(
      "World is not read in full for the 3 months to Aug 2026 or the same months a year earlier, so there is no breadth reading.",
    );
  });

  it("puts the bloc sentence in the tile's limit", () => {
    expect(demandText(realDemand({ US: 1.4 })).limit.endsWith(BLOCS_LIMIT)).toBe(true);
  });
});

describe("Release 2: what changed — destinations rising", () => {
  const d = realDemand({ US: 3.0, CN: 1.1, JP: 1.2, HK: 1.05, TW: 0.93, ASEAN: 1.3, EU27: 1.6, UK: 2.2, ROW: 1.3 });

  it("prints only when the month or the count moved", () => {
    expect(breadthChangeLines(d, { breadth: { period: "2026-08", n: 7, m: 8, u: 3 } })).toEqual([]);
    expect(breadthChangeLines(d, { breadth: { period: "2026-08", n: 6, m: 8, u: 3 } })).toEqual([
      { source: "exports", text: "Destinations rising (3-month YoY): 6 of 8 → 7 of 8 since your last visit (Aug 2026).", caution: false },
    ]);
    expect(breadthChangeLines(d, { breadth: { period: "2026-07", n: 7, m: 8, u: 3 } })[0].text).toContain("(Jul 2026 → Aug 2026)");
  });

  it("is amber only when the denominator moved because unread blocs did", () => {
    const read = realDemand({ US: 3.0, CN: 1.1, JP: 1.2, HK: 1.05, TW: 0.93, ASEAN: 1.3, EU27: 1.6, UK: 2.2, ROW: 1.3, ME: 1.2, RUCA: 1.2 }, { allRead: true });
    const [line] = breadthChangeLines(read, { breadth: { period: "2026-08", n: 7, m: 8, u: 3 } });
    expect(line.text).toBe("Destinations rising (3-month YoY): 7 of 8 → 10 of 11 since your last visit (Aug 2026).");
    expect(line.caution).toBe(true);
  });

  it("says nothing against an old record without breadth", () => {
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

  it("groups markets by the owner that holds the most, most markets first", () => {
    const r = [read("US", "APR Corp"), read("UK", "APR Corp"), read("Germany", "APR Corp"), read("France", "APR Corp"), read("Spain", "APR Corp"), read("Japan", "The Founders")];
    expect(topOwnerClause(r)).toBe("APR Corp holds the most K-brand slots in 5 of 6 markets; The Founders in Japan (7-day means)");
    expect(topOwnerClause(r.slice(0, 5))).toBe("APR Corp holds the most K-brand slots in each of 5 markets (7-day means)");
    expect(topOwnerClause([read("US", "APR Corp")])).toBe("APR Corp holds the most K-brand slots in US (7-day means)");
    expect(topOwnerClause([read("US", null)])).toBeNull();
  });

  it("says a tie as a tie — no owner 'holds the most' where another holds as many", () => {
    const r = [read("US", "APR Corp"), read("UK", "APR Corp"), read("Spain", "APR Corp", ["The Founders"])];
    expect(topOwnerClause(r)).toBe("APR Corp holds the most K-brand slots in 2 of 3 markets; APR Corp and The Founders tie for the most in Spain (7-day means)");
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
    expect(topOwnerClause([us])).toBe("The Founders and APR Corp tie for the most K-brand slots in US (7-day means)");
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

  it("leaves out a market whose current window has under 4 read days, though its change reads 'not collected'", () => {
    const day = (d: string): { place: Record<number, Place> } => ({ place: { 5: L("MC1", "medicube cream"), 3: L("AN1", "Anua toner"), 9: L("AN2", "Anua oil") } });
    const apr = (d: string): { place: Record<number, Place> } => ({ place: { 5: L("MC1", "medicube cream"), 6: L("MC2", "medicube pad"), 3: L("AN1", "Anua toner") } });
    // JP collected from 20 Sep, nothing read 23–26 Sep: 3 read days in the 7 to 29 Sep.
    const h = ledgerOf("2026-08-01", "2026-09-29", { US: apr, UK: apr, JP: (d) => (d >= "2026-09-20" && !(d >= "2026-09-23" && d <= "2026-09-26") ? day(d) : null) });
    const reads = largestOwner(h);
    expect(reads.find((r) => r.market === "JP")!.change.why).toBe("not_collected");
    expect(topOwnerClause(reads)).toBe("APR Corp holds the most K-brand slots in each of 2 markets (7-day means)");
  });

  it("joins the Shelf tile's sentence when the owners are passed, and leaves it unchanged when not", () => {
    const m = [shelfRead("US", "US", 15, -2)];
    expect(shelfText(m, [read("US", "APR Corp")]).text).toBe(`${shelfText(m).text} APR Corp holds the most K-brand slots in US (7-day means).`);
  });

  it("lists a change of top owner since the last visit, read from the dated bank", () => {
    const day = (d: string): { place: Record<number, Place> } => ({
      place: d < "2026-09-01" ? { 5: L("MC1", "medicube cream"), 20: L("MC2", "medicube pad"), 3: L("AN1", "Anua toner") } : { 5: L("MC1", "medicube cream"), 3: L("AN1", "Anua toner"), 9: L("AN2", "Anua oil") },
    });
    const h = ledgerOf("2026-08-01", "2026-09-29", { US: day, UK: (d) => ({ place: { 5: L("MC1", "medicube cream") } }) });
    // Last looked 30 Aug 09:00 KST: APR held the most in the US then.
    expect(ownerChangeLines(h, "2026-08-30T00:00:00Z")).toEqual([{ source: "shelf", text: "US: top K-brand owner changed from APR Corp to The Founders.", caution: false }]);
    expect(ownerChangeLines(h, "2026-09-28T00:00:00Z")).toEqual([]);
    expect(largestOwner(h).find((r) => r.market === "US")!.change.why).toBe("owner_changed");
  });

  it("ends the change line with one full stop when the new owner's legal name carries its own", () => {
    // Germany, 2 Oct 2026: APR Corp → GOODAI GLOBAL INC. (Beauty of Joseon) printed "INC.." before.
    const day = (d: string): { place: Record<number, Place> } => ({
      place: d < "2026-09-01" ? { 5: L("MC1", "medicube cream"), 20: L("MC2", "medicube pad"), 3: L("BJ1", "Joseon sunscreen") } : { 5: L("MC1", "medicube cream"), 3: L("BJ1", "Joseon sunscreen"), 9: L("BJ2", "Joseon serum") },
    });
    const h = ledgerOf("2026-08-01", "2026-09-29", { US: day });
    expect(ownerChangeLines(h, "2026-08-30T00:00:00Z")).toEqual([{ source: "shelf", text: "US: top K-brand owner changed from APR Corp to GOODAI GLOBAL INC.", caution: false }]);
  });

  it("ends the line once when the new owner's registered name ends in a full stop", () => {
    // Live, 3 Oct 2026: "Germany: top K-brand owner changed from APR Corp to GOODAI GLOBAL INC.." — two stops.
    const day = (d: string): { place: Record<number, Place> } => ({
      place: d < "2026-09-01" ? { 5: L("MC1", "medicube cream"), 20: L("MC2", "medicube pad"), 3: L("AN1", "Anua toner") } : { 5: L("MC1", "medicube cream"), 3: L("AN1", "Anua toner"), 9: L("AN2", "Anua oil") },
    });
    const h = ledgerOf("2026-08-01", "2026-09-29", { US: day });
    const dotted = { ...h, owners: h.owners.map((o) => (o.name === "The Founders" ? { ...o, name: "The Founders Inc." } : o)) };
    expect(ownerChangeLines(dotted, "2026-08-30T00:00:00Z").map((l) => l.text)).toEqual(["US: top K-brand owner changed from APR Corp to The Founders Inc."]);
  });
});

describe("Release 2: the new Overview sentences use no banned word", () => {
  it("passes BANNED_WORDS", () => {
    const d = realDemand({ US: 3.0, UK: 1.2 }, { allRead: true });
    const texts = [breadthLine(d)!.text, breadthLine(realDemand({ US: 1.4 }))!.chip!.title, demandText(d).limit, ...breadthChangeLines(d, { breadth: { period: "2026-07", n: 1, m: 8, u: 3 } }).map((l) => l.text)];
    for (const t of texts) expect(bannedIn(t), t).toEqual([]);
  });
});
