import { describe, expect, it } from "vitest";
import { companyShelf } from "../companyShelf";
import { calendarDates, sevenSevenWindows, spansTurnover, type MarketEvent, type ShelfHistory } from "../history";
import { ownerRead, TURNOVER_RULE, turnoverCards, turnoverText } from "../historyText";
import { brandsTurnovers, crossCheck, largestOwner, shelfMarkets, type BrandsRead, type CrossRow } from "../overview";
import { brandsText, crossShelfFacts, ownerChangeLines, shelfText } from "../overviewText";
import { shelfConcentration } from "../shelfConcentration";
import { cube } from "./overviewFixtures";
import { L, ledgerOf, type Place } from "./shelfFixtures";

/**
 * "Flag, don't exclude": a market-wide turnover (history.ts rule 2) changes no
 * number on the board. Every reading that compares windows of Amazon reads
 * carries ONE clause when a window covers a turnover's date — by date alone,
 * in any Western market of the ladder, never in Japan — and each turnover is
 * dated on its own History card. The ledgers here are real `buildHistory`
 * folds (shelfFixtures.ts), so the events are the fold's own.
 */

const FROM = "2026-08-01";
const TO = "2026-10-11";
const APR = { companyId: "apr", ticker: "278470.KS" };

/** medicube (APR) at ranks 3 and 9, The Founders' Anua at 5 and 12: the same K-shelf every day. */
const shelf: Record<number, Place> = { 3: L("MC1", "medicube cream"), 5: L("AN1", "Anua toner"), 9: L("MC2", "medicube pad"), 12: L("AN2", "Anua serum") };

/**
 * A market read every day of [FROM, TO] except `skip`, its filler renamed by
 * 40 from each `in` date and back from each `back` date — a 40% turnover on
 * each of those reads, and nothing else moving.
 */
function market(opts: { in?: string[]; back?: string[]; skip?: (d: string) => boolean } = {}) {
  return (d: string) => {
    if (opts.skip?.(d)) return null;
    const ins = (opts.in ?? []).filter((x) => x <= d).length;
    const backs = (opts.back ?? []).filter((x) => x <= d).length;
    return { place: shelf, shift: 40 * (ins - backs) };
  };
}

const WEST = ["US", "UK", "DE", "FR", "ES"] as const;
const all = (m: ReturnType<typeof market>, extra: Record<string, ReturnType<typeof market>> = {}, to = TO) =>
  ledgerOf(FROM, to, { ...Object.fromEntries(WEST.map((w) => [w, m])), JP: market(), ...extra });

/** Every label the board would print for a ledger, by surface. */
function labels(h: ShelfHistory) {
  const ms = shelfMarkets(h);
  return {
    thirtyDay: Object.fromEntries(ms.filter((m) => m.change.delta != null).map((m) => [m.market, m.turnovers])),
    topOwner: Object.fromEntries(largestOwner(h).filter((r) => r.change.delta != null).map((r) => [r.market, r.turnovers])),
    whoHolds: Object.fromEntries(shelfConcentration(h).filter((l) => l.change.delta != null).map((l) => [l.market, l.turnovers])),
    onAmazon: Object.fromEntries(companyShelf({ beauty: h }, APR).lanes.filter((l) => l.change.delta != null).map((l) => [l.market, l.turnovers])),
    sevenSeven: Object.fromEntries(h.markets.map((m) => [m, spansTurnover(sevenSevenWindows(h.calendar[m].observed), h.marketEvents, m)])),
    reads: shelfText(ms, largestOwner(h))?.text ?? "",
    cards: turnoverCards(h).map((c) => c.title),
  };
}

describe("spansTurnover — the one test, by date alone", () => {
  const ev = (date: string, markets: string[] = ["US", "UK", "DE"]): MarketEvent => ({ kind: "market_event", date, from: "2026-10-07", markets, churn: Object.fromEntries(markets.map((m) => [m, 0.4])) });
  const events = [ev("2026-10-08"), ev("2026-10-10")];

  it("labels a window that covers the date, both ends counted, and no window that misses it", () => {
    expect(spansTurnover([{ from: "2026-10-08", to: "2026-10-14" }], events, "US")).toEqual(["2026-10-08", "2026-10-10"]);
    expect(spansTurnover([{ from: "2026-10-01", to: "2026-10-08" }], events, "US")).toEqual(["2026-10-08"]);
    expect(spansTurnover([{ from: "2026-10-01", to: "2026-10-07" }, { from: "2026-10-11", to: "2026-10-17" }], events, "US")).toEqual([]);
  });

  it("labels every Western market by the date — one that did not turn over, or was not read, too — and never Japan", () => {
    const w = [{ from: "2026-10-05", to: "2026-10-11" }];
    for (const m of ["US", "UK", "DE", "FR", "ES"]) expect(spansTurnover(w, events, m), m).toEqual(["2026-10-08", "2026-10-10"]);
    expect(spansTurnover(w, events, "JP")).toEqual([]);
  });

  it("labels nothing for a payload cached before events existed, or an empty window", () => {
    expect(spansTurnover([{ from: "2026-10-05", to: "2026-10-11" }], undefined, "US")).toEqual([]);
    expect(spansTurnover([{ from: "2026-10-05", to: "2026-10-11" }], null, "US")).toEqual([]);
    expect(spansTurnover([{ from: "", to: "" }], events, "US")).toEqual([]);
  });

  it("reads the 7-vs-7 windows from the observed days: the 7 before the last 7, and the last 7", () => {
    const obs = calendarDates("2026-09-28", "2026-10-11");
    expect(sevenSevenWindows(obs)).toEqual([
      { from: "2026-09-28", to: "2026-10-04" },
      { from: "2026-10-05", to: "2026-10-11" },
    ]);
    expect(sevenSevenWindows(obs.slice(1))).toEqual([]);
  });
});

describe("turnoverText — the one wording", () => {
  it("names the date once, and the dates of several turnovers in order", () => {
    expect(turnoverText([{ who: "US", dates: ["2026-10-08"] }])).toBe("the windows span the market-wide turnover of 8 Oct");
    expect(turnoverText([{ who: "US", dates: ["2026-10-10", "2026-10-08"] }])).toBe("the windows span the market-wide turnovers of 8 Oct and 10 Oct");
    expect(turnoverText([{ who: "", dates: ["2026-10-08"] }], 1, "the pair")).toBe("the pair spans the market-wide turnover of 8 Oct");
  });

  it("gives several readings one clause: no names when every reading shown spans the same turnovers", () => {
    const d = ["2026-10-08"];
    expect(turnoverText([{ who: "US", dates: d }, { who: "UK", dates: d }])).toBe("the windows span the market-wide turnover of 8 Oct");
    expect(turnoverText([{ who: "US", dates: d }, { who: "UK", dates: [] }])).toBe("in US the windows span the market-wide turnover of 8 Oct");
    expect(turnoverText([{ who: "US", dates: d }, { who: "UK", dates: d }], 3)).toBe("in US and UK the windows span the market-wide turnover of 8 Oct");
    expect(turnoverText([{ who: "US", dates: d }, { who: "UK", dates: ["2026-10-08", "2026-10-10"] }])).toBe(
      "in US the windows span the market-wide turnover of 8 Oct; in UK the windows span the market-wide turnovers of 8 Oct and 10 Oct",
    );
  });

  it("says nothing when no reading spans one", () => {
    expect(turnoverText([])).toBeNull();
    expect(turnoverText([{ who: "US", dates: [] }])).toBeNull();
  });

  it("states the card's rule in plain words, from the constants", () => {
    expect(TURNOVER_RULE).toBe("3 or more of the 5 Western markets had more than a quarter of their ladder change since the previous read, as during a store-wide sale.");
  });
});

describe("one market-wide turnover — every reading labelled, no number changed", () => {
  const sale = all(market({ in: ["2026-10-08"] }));
  const quiet = all(market());

  it("is one event and one card", () => {
    expect(sale.marketEvents.map((e) => [e.date, e.markets])).toEqual([["2026-10-08", ["US", "UK", "DE", "FR", "ES"]]]);
    expect(turnoverCards(sale)).toEqual([
      {
        date: "2026-10-08",
        from: "2026-10-07",
        title: "Market-wide turnover · 8 Oct 2026",
        rows: WEST.map((m) => ({ market: m, churn: 0.4, before: { k: 4, floor: false }, on: { k: 4, floor: false } })),
      },
    ]);
  });

  it("labels each Western reading whose window covers 8 Oct, and never Japan's", () => {
    const l = labels(sale);
    const d = ["2026-10-08"];
    const west = Object.fromEntries(WEST.map((m) => [m, d]));
    expect(l.thirtyDay).toEqual(west);
    expect(l.topOwner).toEqual(west);
    expect(l.whoHolds).toEqual({ ...west, JP: [] });
    expect(l.onAmazon).toEqual(west);
    expect(l.sevenSeven).toEqual({ ...west, JP: [] });
    expect(l.reads).toContain("; the windows span the market-wide turnover of 8 Oct.");
  });

  it("changes no number: every change reads exactly as on a ledger with no turnover", () => {
    const strip = (h: ShelfHistory) => ({
      changes: shelfMarkets(h).map((m) => [m.market, m.change.delta, m.change.why]),
      owners: largestOwner(h).map((r) => [r.market, r.change.delta, r.change.why]),
      holds: shelfConcentration(h).map((l) => [l.market, l.change.delta, l.change.why]),
      lanes: companyShelf({ beauty: h }, APR).lanes.map((l) => [l.market, l.change.delta, l.change.why]),
    });
    expect(strip(sale)).toEqual(strip(quiet));
    expect(labels(quiet).reads).not.toMatch(/turnover/);
  });

  it("labels the exports-and-shelf rows' Amazon facts", () => {
    const c = cube({ US: 1.2, EU27: 1.1, JP: 1.1, UK: 1.1 });
    const rows: CrossRow[] = crossCheck({ cube: c.cube, periods: c.periods, end: c.periods.length - 1 }, shelfMarkets(sale));
    expect(rows.flatMap(crossShelfFacts).map((f) => f.note)).toEqual(rows.flatMap(crossShelfFacts).map(() => "the windows span the market-wide turnover of 8 Oct"));
    expect(rows.map((r) => r.def.key)).toContain("EU27");
  });

  it("labels the owner card's watch line where its 7-vs-7 is shown", () => {
    const apr = sale.owners.find((o) => o.id === "apr")!;
    expect(ownerRead(apr, "Beauty", "07:00 KST", sale.marketEvents).watch).toMatch(/last 7 against prior 7 observed days, median best rank #3 → #3; the windows span the market-wide turnover of 8 Oct\./);
    expect(ownerRead(apr, "Beauty").watch).not.toMatch(/turnover/);
  });

  it("labels a top-owner change in What changed when either window covers the date", () => {
    // APR holds the most (3 to 2) until The Founders add three listings on 9 Oct; the reader last looked on 2 Oct.
    const apr3 = { ...shelf, 30: L("MC3", "medicube toner") };
    const swap = (d: string) => ({
      place: d >= "2026-10-09" ? { ...apr3, 20: L("AN3", "Anua pad"), 21: L("AN4", "Anua cream"), 22: L("AN5", "Anua mask") } : apr3,
      shift: d >= "2026-10-08" ? 40 : 0,
    });
    const h = all(swap);
    expect(ownerChangeLines(h, "2026-10-02T00:00:00Z").map((l) => l.text)).toContain(
      "US: top K-brand owner changed from APR Corp to The Founders (the windows span the market-wide turnover of 8 Oct).",
    );
  });
});

describe("the edge cases", () => {
  it("a single-market spike is no event: no card, no label (it stays a reshuffle, as before)", () => {
    const h = all(market(), { US: market({ in: ["2026-10-08"] }) });
    expect(h.marketEvents).toEqual([]);
    const l = labels(h);
    expect(l.cards).toEqual([]);
    expect(Object.values(l.thirtyDay).flat()).toEqual([]);
    expect(Object.values(l.sevenSeven).flat()).toEqual([]);
    expect(l.reads).not.toMatch(/turnover/);
    expect(shelfMarkets(h).find((m) => m.market === "US")!.change.why).toBe("break");
  });

  it("a sale whose ladders change back is two dated turnovers — two cards, and each window names the ones it covers", () => {
    const h = all(market({ in: ["2026-10-08"], back: ["2026-10-10"] }));
    expect(h.marketEvents.map((e) => e.date)).toEqual(["2026-10-08", "2026-10-10"]);
    expect(turnoverCards(h).map((c) => c.title)).toEqual(["Market-wide turnover · 10 Oct 2026", "Market-wide turnover · 8 Oct 2026"]);
    expect(labels(h).reads).toContain("; the windows span the market-wide turnovers of 8 Oct and 10 Oct.");
    // Nine days on, the 30-day change's windows (14–20 Oct, 14–20 Sep) cover neither; Who holds' earlier 7 days (7–13 Oct) cover both.
    const later = all(market({ in: ["2026-10-08"], back: ["2026-10-10"] }), {}, "2026-10-20");
    const l = labels(later);
    expect(Object.values(l.thirtyDay).flat()).toEqual([]);
    expect(l.whoHolds.US).toEqual(["2026-10-08", "2026-10-10"]);
    expect(l.reads).not.toMatch(/turnover/);
  });

  it("back-to-back sales are four dated turnovers: no duration is inferred, a window names only the dates it covers", () => {
    const h = all(market({ in: ["2026-10-02", "2026-10-07"], back: ["2026-10-04", "2026-10-09"] }));
    expect(h.marketEvents.map((e) => e.date)).toEqual(["2026-10-02", "2026-10-04", "2026-10-07", "2026-10-09"]);
    expect(turnoverCards(h)).toHaveLength(4);
    const l = labels(h);
    // The 30-day change: 5–11 Oct, and 29 Aug–4 Sep. Who holds: 5–11 Oct and 28 Sep–4 Oct.
    expect(l.thirtyDay.US).toEqual(["2026-10-07", "2026-10-09"]);
    expect(l.whoHolds.US).toEqual(["2026-10-02", "2026-10-04", "2026-10-07", "2026-10-09"]);
    expect(l.reads).toContain("; the windows span the market-wide turnovers of 7 Oct and 9 Oct.");
  });

  it("a Western market not read on the turnover day is labelled where its window covers the date; one whose window does not is not", () => {
    const h = all(market({ in: ["2026-10-08"] }), {
      // France unread on 7–8 Oct, read again from 9 Oct with no turnover of its own: no break, so its change stands.
      FR: market({ skip: (d) => d === "2026-10-07" || d === "2026-10-08" }),
      // Spain last read on 7 Oct: its 7 days (1–7 Oct) end before the turnover.
      ES: market({ skip: (d) => d >= "2026-10-08" }),
    });
    expect(h.marketEvents.map((e) => e.markets)).toEqual([["US", "UK", "DE"]]);
    const l = labels(h);
    expect(l.thirtyDay.FR).toEqual(["2026-10-08"]);
    expect(l.thirtyDay.ES).toEqual([]);
    expect(l.reads).toContain("; in US, UK, Germany and France the windows span the market-wide turnover of 8 Oct.");
    // The card names only the markets that turned over.
    expect(turnoverCards(h)[0].rows.map((r) => r.market)).toEqual(["US", "UK", "DE"]);
  });

  it("an old cached payload without marketEvents reads as before: no crash, no card, no label", () => {
    const { marketEvents: _drop, ...rest } = all(market({ in: ["2026-10-08"] }));
    const old = rest as ShelfHistory;
    const l = labels(old);
    expect(l.cards).toEqual([]);
    for (const surface of [l.thirtyDay, l.topOwner, l.whoHolds, l.onAmazon, l.sevenSeven]) expect(Object.values(surface).flat()).toEqual([]);
    expect(l.reads).not.toMatch(/turnover/);
    expect(ownerRead(old.owners[0], "Beauty", "07:00 KST", old.marketEvents).watch ?? "").not.toMatch(/turnover/);
    expect(ownerChangeLines(old, "2026-10-02T00:00:00Z").map((x) => x.text).join(" ")).not.toMatch(/turnover/);
  });
});

describe("the Brands tile's pair", () => {
  const events: MarketEvent[] = [{ kind: "market_event", date: "2026-10-08", from: "2026-10-07", markets: ["US", "UK", "DE"], churn: { US: 0.4, UK: 0.4, DE: 0.4 } }];
  const pair = (priorDate: string | null, latestDate: string, markets = ["US", "UK", "DE", "ES"]) => ({ priorDate, latestDate, markets });

  it("spans a turnover dated after its first day and by its second, in a Western market it pools", () => {
    expect(brandsTurnovers(pair("2026-10-07", "2026-10-08"), events)).toEqual(["2026-10-08"]);
    expect(brandsTurnovers(pair("2026-10-06", "2026-10-09"), events)).toEqual(["2026-10-08"]);
    // A pair that starts on the turnover read does not span it.
    expect(brandsTurnovers(pair("2026-10-08", "2026-10-09"), events)).toEqual([]);
    expect(brandsTurnovers(pair("2026-10-07", "2026-10-08", ["JP"]), events)).toEqual([]);
    expect(brandsTurnovers(pair(null, "2026-10-08"), events)).toEqual([]);
    expect(brandsTurnovers(pair("2026-10-07", "2026-10-08"), undefined)).toEqual([]);
  });

  it("says so in one closing sentence", () => {
    const b: BrandsRead = { lede: null, baseline: false, entrants: [], climb: null, latestDate: "2026-10-08", priorDate: "2026-10-07", markets: ["US"] };
    expect(brandsText(b, ["2026-10-08"])!.text).toBe("No mapped brand moved between 7 Oct and 8 Oct. The pair spans the market-wide turnover of 8 Oct.");
    expect(brandsText(b)!.text).toBe("No mapped brand moved between 7 Oct and 8 Oct.");
  });
});
