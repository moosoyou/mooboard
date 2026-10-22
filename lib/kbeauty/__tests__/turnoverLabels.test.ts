import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { companyShelf } from "../companyShelf";
import { calendarDates, NO_TURNOVER, sevenSevenWindows, spansTurnover, TURNOVER_HORIZON_DAYS, type MarketEvent, type ShelfHistory, type TurnoverLabel } from "../history";
import { churnText, ownerRead, PAIR, TURNOVER_RULE, turnoverCards, turnoverSentence, turnoverText } from "../historyText";
import { brandsTurnovers, crossCheck, largestOwner, shelfMarkets, type BrandsRead, type CrossRow, type ShelfMarketRead, type TopOwnerRead } from "../overview";
import { brandsChangeLines, brandsText, crossShelfTurnoverSentence, ownerChangeLines, ownPairTurnover, shelfText, shelfTurnoverSentence } from "../overviewText";
import type { ShelfCapture } from "../shelf";
import { shelfConcentration } from "../shelfConcentration";
import { cube } from "./overviewFixtures";
import { L, ledgerOf, type Place } from "./shelfFixtures";

/**
 * "Flag, don't exclude": a market-wide turnover (history.ts rule 2) changes no
 * number on the board. Every reading that compares windows of Amazon reads
 * carries ONE clause per section when its date falls within the days it
 * compares — inside a window or between two — or, its days all after the
 * latest turnover, while they include a day within 5 weeks after it; by
 * date alone, in any Western market of the ladder, never in Japan; and each
 * turnover is dated on its own History card. No sale length is inferred. The
 * ledgers here are real `buildHistory` folds (shelfFixtures.ts), so the events
 * are the fold's own.
 */

/** A label that spans these dates; one whose days fall within the horizon after this date. */
const span = (...dates: string[]): TurnoverLabel => ({ dates, after: null });
const after = (date: string): TurnoverLabel => ({ dates: [], after: date });
/** No surface labels anything. */
const none = (surface: Record<string, TurnoverLabel>) => Object.values(surface).every((t) => t.dates.length === 0 && t.after === null);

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

  it("labels a date inside a window, both ends counted", () => {
    expect(spansTurnover([{ from: "2026-10-08", to: "2026-10-14" }], events, "US")).toEqual(span("2026-10-08", "2026-10-10"));
    expect(spansTurnover([{ from: "2026-10-01", to: "2026-10-08" }], events, "US")).toEqual(span("2026-10-08"));
  });

  it("labels a date between two windows — the reading compares days before it with days after it", () => {
    expect(spansTurnover([{ from: "2026-10-01", to: "2026-10-07" }, { from: "2026-10-11", to: "2026-10-17" }], events, "US")).toEqual(span("2026-10-08", "2026-10-10"));
    expect(spansTurnover([{ from: "2026-10-14", to: "2026-10-20" }, { from: "2026-09-14", to: "2026-09-20" }], events, "US")).toEqual(span("2026-10-08", "2026-10-10"));
  });

  it("labels no reading whose days all fall before the date", () => {
    expect(spansTurnover([{ from: "2026-09-01", to: "2026-09-07" }, { from: "2026-10-01", to: "2026-10-07" }], events, "US")).toEqual(NO_TURNOVER);
  });

  it("labels every Western market by the date — one that did not turn over, or was not read, too — and never Japan", () => {
    const w = [{ from: "2026-10-05", to: "2026-10-11" }];
    for (const m of ["US", "UK", "DE", "FR", "ES"]) expect(spansTurnover(w, events, m), m).toEqual(span("2026-10-08", "2026-10-10"));
    expect(spansTurnover(w, events, "JP")).toEqual(NO_TURNOVER);
  });

  it("labels nothing for a payload cached before events existed, or an empty window", () => {
    expect(spansTurnover([{ from: "2026-10-05", to: "2026-10-11" }], undefined, "US")).toEqual(NO_TURNOVER);
    expect(spansTurnover([{ from: "2026-10-05", to: "2026-10-11" }], null, "US")).toEqual(NO_TURNOVER);
    expect(spansTurnover([{ from: "", to: "" }], events, "US")).toEqual(NO_TURNOVER);
    expect(spansTurnover([], events, "US")).toEqual(NO_TURNOVER);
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

describe("spansTurnover — the horizon after the latest turnover, by date alone", () => {
  const ev = (date: string, markets: string[] = ["US", "UK", "DE"]): MarketEvent => ({ kind: "market_event", date, from: "2026-10-07", markets, churn: Object.fromEntries(markets.map((m) => [m, 0.4])) });
  const one = [ev("2026-10-08")];

  it("is 35 days: 5 weeks", () => {
    expect(TURNOVER_HORIZON_DAYS).toBe(35);
  });

  it("labels a reading whose days all fall after the turnover while they include a day within 35 days of it, whether or not the ladders changed back", () => {
    // The 30-day change on 14 Nov: 9–15 Oct against 8–14 Nov.
    expect(spansTurnover([{ from: "2026-11-08", to: "2026-11-14" }, { from: "2026-10-09", to: "2026-10-15" }], one, "US")).toEqual(after("2026-10-08"));
    // The last day inside: a window that starts on 12 Nov, 35 days after 8 Oct.
    expect(spansTurnover([{ from: "2026-11-12", to: "2026-11-18" }], one, "US")).toEqual(after("2026-10-08"));
  });

  it("stops the day after: a reading that starts 36 days after the turnover is not labelled", () => {
    expect(spansTurnover([{ from: "2026-11-13", to: "2026-11-19" }, { from: "2026-12-13", to: "2026-12-19" }], one, "US")).toEqual(NO_TURNOVER);
  });

  it("names only the latest turnover before the reading — after a second one, its horizon runs from that one", () => {
    const two = [ev("2026-10-08"), ev("2026-10-10")];
    // Days all after 10 Oct: labelled after 10 Oct alone.
    expect(spansTurnover([{ from: "2026-10-12", to: "2026-10-18" }], two, "US")).toEqual(after("2026-10-10"));
    // A reading that spans the second spans it, and says nothing of "after" the first.
    expect(spansTurnover([{ from: "2026-10-09", to: "2026-10-15" }], two, "US")).toEqual(span("2026-10-10"));
    // 35 days after 10 Oct is 14 Nov; a window from 15 Nov is past it, though within 35 days of nothing else.
    expect(spansTurnover([{ from: "2026-11-14", to: "2026-11-20" }], two, "US")).toEqual(after("2026-10-10"));
    expect(spansTurnover([{ from: "2026-11-15", to: "2026-11-21" }], two, "US")).toEqual(NO_TURNOVER);
    // A turnover after the reading is not before it: the one before is named.
    expect(spansTurnover([{ from: "2026-11-01", to: "2026-11-07" }], [ev("2026-10-08"), ev("2026-11-20")], "US")).toEqual(after("2026-10-08"));
  });

  it("never labels Japan, and labels nothing without events", () => {
    expect(spansTurnover([{ from: "2026-10-09", to: "2026-10-15" }], one, "JP")).toEqual(NO_TURNOVER);
    expect(spansTurnover([{ from: "2026-10-09", to: "2026-10-15" }], [], "US")).toEqual(NO_TURNOVER);
    expect(spansTurnover([{ from: "2026-10-09", to: "2026-10-15" }], undefined, "US")).toEqual(NO_TURNOVER);
  });

  it("takes the same horizon for a day-over-day pair: two adjacent reads after a turnover are labelled after it, then not", () => {
    expect(brandsTurnovers({ priorDate: "2026-10-10", latestDate: "2026-10-11", markets: ["US", "DE", "ES"] }, one)).toEqual(after("2026-10-08"));
    // The pair's days are after its first read: 12 Nov is 35 days after 8 Oct, 13 Nov is not.
    expect(brandsTurnovers({ priorDate: "2026-11-11", latestDate: "2026-11-12", markets: ["US"] }, one)).toEqual(after("2026-10-08"));
    expect(brandsTurnovers({ priorDate: "2026-11-12", latestDate: "2026-11-13", markets: ["US"] }, one)).toEqual(NO_TURNOVER);
    // Japan alone: never.
    expect(brandsTurnovers({ priorDate: "2026-10-10", latestDate: "2026-10-11", markets: ["JP"] }, one)).toEqual(NO_TURNOVER);
  });
});

describe("turnoverText — the one wording", () => {
  const CHANGES = ["the 30-day change", "the 30-day changes"] as const;

  it("names the reading and the date once, the dates of several turnovers in order", () => {
    expect(turnoverText([{ who: "US", dates: ["2026-10-08"] }])).toBe("the comparison spans the market-wide turnover of 8 Oct");
    expect(turnoverText([{ who: "US", dates: ["2026-10-10", "2026-10-08"] }])).toBe("the comparison spans the market-wide turnovers of 8 Oct and 10 Oct");
    expect(turnoverText([{ who: "", dates: ["2026-10-08"] }], 1, PAIR)).toBe("the pair spans the market-wide turnover of 8 Oct");
    expect(turnoverText([{ who: "", dates: ["2026-10-08"] }], 1, ["", ""])).toBe("spans the market-wide turnover of 8 Oct");
    expect(turnoverText([{ who: "", dates: ["2026-10-08"] }], 1, ["the 7 vs 7", "the 7 vs 7 comparisons"])).toBe("the 7 vs 7 spans the market-wide turnover of 8 Oct");
    expect(turnoverSentence([{ who: "", dates: ["2026-10-08"] }], 1, ["the top owner's change", "the top owners' changes"])).toBe("The top owner's change spans the market-wide turnover of 8 Oct.");
  });

  it("takes the subject's number, and the verb's, from the readings the clause is about", () => {
    const d = ["2026-10-08"];
    // Every reading shown spans it: no names, and the number of the readings shown.
    expect(turnoverText([{ who: "US", dates: d }], 1, CHANGES)).toBe("the 30-day change spans the market-wide turnover of 8 Oct");
    expect(turnoverText([{ who: "US", dates: d }, { who: "UK", dates: d }], 2, CHANGES)).toBe("the 30-day changes span the market-wide turnover of 8 Oct");
    // Some do: the number of the readings named.
    expect(turnoverText([{ who: "US", dates: d }, { who: "UK", dates: [] }], 2, CHANGES)).toBe("the 30-day change in the US spans the market-wide turnover of 8 Oct");
    expect(turnoverText([{ who: "US", dates: d }, { who: "UK", dates: d }], 3, CHANGES)).toBe("the 30-day changes in the US and the UK span the market-wide turnover of 8 Oct");
  });

  it("keeps the names with the readings, never with a date: a reading spans a date by its own days, whether or not its market turned over then", () => {
    const two = ["2026-10-08", "2026-10-10"];
    expect(turnoverText([{ who: "US", dates: ["2026-10-08"] }, { who: "UK", dates: two }])).toBe("the comparisons span the market-wide turnover of 8 Oct; the one in the UK also spans the 10 Oct turnover");
    expect(turnoverText([{ who: "US", dates: ["2026-10-08"] }, { who: "UK", dates: two }, { who: "Japan", dates: [] }])).toBe(
      "the comparisons in the US and the UK span the market-wide turnover of 8 Oct; the one in the UK also spans the 10 Oct turnover",
    );
    expect(turnoverText([{ who: "US", dates: two }, { who: "UK", dates: two }, { who: "Japan", dates: [] }])).toBe("the comparisons in the US and the UK span the market-wide turnovers of 8 Oct and 10 Oct");
    // Readings with no date in common: no "also".
    expect(turnoverText([{ who: "US", dates: ["2026-10-08"] }, { who: "UK", dates: ["2026-10-10"] }])).toBe(
      "the comparison in the US spans the market-wide turnover of 8 Oct; the one in the UK spans the 10 Oct turnover",
    );
    // Every reading's dates first, then each subset's, its dates together.
    const three = ["2026-10-08", "2026-10-10", "2026-10-12"];
    expect(turnoverText([{ who: "US", dates: three }, { who: "UK", dates: three }, { who: "Germany", dates: ["2026-10-12"] }])).toBe(
      "the comparisons span the market-wide turnover of 12 Oct; those in the US and the UK also span the 8 Oct and 10 Oct turnovers",
    );
  });

  it("reads plainly beside the dated cards when two turnovers' markets differ (in on 8 Oct everywhere, back on 10 Oct in three)", () => {
    // The strips shown: US, Germany, France and Spain spanning 8 Oct; France last read before 10 Oct; Japan never labelled.
    const strips = [
      { who: "US", dates: ["2026-10-08", "2026-10-10"] },
      { who: "Germany", dates: ["2026-10-08", "2026-10-10"] },
      { who: "France", dates: ["2026-10-08"] },
      { who: "Spain", dates: ["2026-10-08", "2026-10-10"] },
      { who: "Japan", dates: [] },
    ];
    expect(turnoverSentence(strips, strips.length, ["the 7 vs 7 comparison", "the 7 vs 7 comparisons"])).toBe(
      "The 7 vs 7 comparisons in the US, Germany, France and Spain span the market-wide turnover of 8 Oct; those in the US, Germany and Spain also span the 10 Oct turnover.",
    );
    // No bracket after a date: a bracket there reads as the markets that turned over, which the card lists.
    expect(turnoverText(strips)).not.toMatch(/Oct \(in /);
  });

  it("says a reading after the latest turnover includes days within 5 weeks after it, in the same frame, the names with the readings", () => {
    const CH = ["the 30-day change", "the 30-day changes"] as const;
    expect(turnoverText([{ who: "US", dates: [], after: "2026-10-08" }])).toBe("the comparison includes days within 5 weeks after the market-wide turnover of 8 Oct");
    expect(turnoverSentence([{ who: "US", ...after("2026-10-08") }, { who: "UK", ...after("2026-10-08") }], 2, CH)).toBe(
      "The 30-day changes include days within 5 weeks after the market-wide turnover of 8 Oct.",
    );
    expect(turnoverText([{ who: "US", ...after("2026-10-08") }, { who: "Japan", ...NO_TURNOVER }], 2, CH)).toBe("the 30-day change in the US includes days within 5 weeks after the market-wide turnover of 8 Oct");
    // Some readings span it, others fall after it: each named once, the spans first.
    expect(turnoverText([{ who: "US", ...span("2026-10-08") }, { who: "Spain", ...after("2026-10-08") }], 2, CH)).toBe(
      "the 30-day change in the US spans the market-wide turnover of 8 Oct; the one in Spain includes days within 5 weeks after the 8 Oct turnover",
    );
    expect(turnoverText([{ who: "", ...after("2026-10-08") }], 1, ["", ""])).toBe("includes days within 5 weeks after the market-wide turnover of 8 Oct");
    expect(turnoverText([{ who: "", ...after("2026-10-08") }], 1, PAIR)).toBe("the pair includes days within 5 weeks after the market-wide turnover of 8 Oct");
  });

  it("says a reading whose one turnover is its first day starts on it, with no day before it — never that it spans it", () => {
    const CH = ["the top owner's change", "the top owners' changes"] as const;
    // Who holds on 21 Oct: 8–14 Oct against 15–21 Oct in every market — the earlier window starts on the turnover read, and the
    // label says so: a red "−4.3 vs 8–14 Oct" is measured against the turnover's own days, not an ordinary week before them.
    expect(turnoverSentence([{ who: "US", dates: ["2026-10-08"], starts: "earlier" }, { who: "Spain", dates: ["2026-10-08"], starts: "earlier" }], 2, CH)).toBe(
      "The top owners' changes start on the market-wide turnover of 8 Oct: their earlier windows open on it, with no day before it.",
    );
    expect(turnoverSentence([{ who: "US", dates: ["2026-10-08"], starts: "earlier" }], 1, CH)).toBe(
      "The top owner's change starts on the market-wide turnover of 8 Oct: its earlier window opens on it, with no day before it.",
    );
    // The History strips: UK's read-count windows reach back before 8 Oct, US's and Spain's start on it.
    expect(
      turnoverSentence(
        [{ who: "US", dates: ["2026-10-08"], starts: "earlier" }, { who: "UK", dates: ["2026-10-08"] }, { who: "Spain", dates: ["2026-10-08"], starts: "earlier" }],
        3,
        ["the 7 vs 7 comparison", "the 7 vs 7 comparisons"],
      ),
    ).toBe("The 7 vs 7 comparison in the UK spans the market-wide turnover of 8 Oct; those in the US and Spain start on the 8 Oct turnover: their earlier windows open on it, with no day before it.");
    // A later clause names its turnover by its date — never "that of 8 Oct", which sent the reader back to find what "that" was.
    expect(
      turnoverText([{ who: "US", dates: ["2026-10-08"], starts: "earlier" }, { who: "UK", dates: ["2026-10-08", "2026-10-10"] }, { who: "Spain", dates: [], after: "2026-10-10" }], 3),
    ).not.toMatch(/\bth(?:at|ose) of\b/);
    // A level is read over one window: it starts on the turnover, and has no earlier window to name.
    expect(turnoverText([{ who: "", dates: ["2026-10-08"], starts: "window" }], 1, ["this 7-day level", "these 7-day levels"])).toBe(
      "this 7-day level starts on the market-wide turnover of 8 Oct, with no day before it",
    );
  });

  it("marks a reading that starts on its one turnover, and never a pair, whose first day is the read before it", () => {
    const ev = (date: string): MarketEvent => ({ kind: "market_event", date, from: "2026-10-07", markets: ["US", "UK", "DE"], churn: { US: 0.4, UK: 0.4, DE: 0.4 } });
    const events = [ev("2026-10-08")];
    expect(spansTurnover([{ from: "2026-10-15", to: "2026-10-21" }, { from: "2026-10-08", to: "2026-10-14" }], events, "US")).toEqual({ dates: ["2026-10-08"], after: null, starts: "earlier" });
    expect(spansTurnover([{ from: "2026-10-08", to: "2026-10-14" }], events, "US")).toEqual({ dates: ["2026-10-08"], after: null, starts: "window" });
    expect(spansTurnover([{ from: "2026-10-07", to: "2026-10-13" }], events, "US")).toEqual({ dates: ["2026-10-08"], after: null });
    // A pair 7 → 8 Oct spans it: its days run after the prior read and by the newest, and 8 Oct is the second.
    expect(brandsTurnovers({ latestDate: "2026-10-08", priorDate: "2026-10-07", markets: ["US"] }, events)).toEqual({ dates: ["2026-10-08"], after: null });
  });

  it("says nothing when no reading spans one", () => {
    expect(turnoverText([])).toBeNull();
    expect(turnoverText([{ who: "US", dates: [] }])).toBeNull();
    expect(turnoverSentence([{ who: "US", dates: [] }])).toBeNull();
  });

  it("states the card's rule in plain words, from the constants, in the Reference's own clause: the five markets named, the same two reads", () => {
    expect(TURNOVER_RULE).toBe(
      "At least 3 of the 5 Western markets (the US, the UK, Germany, France and Spain) each lost more than 25% of a list's top 100 since the same previous read. The reads show the turnover, not its cause.",
    );
  });

  it("prints a card's turnover rounded down, never under the rule it passed", () => {
    expect(churnText(0.47)).toBe("47%");
    expect(churnText(0.29)).toBe("29%");
    expect(churnText(0.578)).toBe("57%");
    // Past 25% but not by a whole percent (or stored rounded to 0.25): never "25%" under "more than a quarter".
    expect(churnText(0.2504)).toBe(">25%");
    expect(churnText(0.25)).toBe(">25%");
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
        note: null,
      },
    ]);
  });

  it("labels each Western reading that spans 8 Oct, and never Japan's", () => {
    const l = labels(sale);
    const west = Object.fromEntries(WEST.map((m) => [m, span("2026-10-08")]));
    expect(l.thirtyDay).toEqual(west);
    expect(l.topOwner).toEqual(west);
    expect(l.whoHolds).toEqual({ ...west, JP: NO_TURNOVER });
    expect(l.onAmazon).toEqual(west);
    expect(l.sevenSeven).toEqual({ ...west, JP: NO_TURNOVER });
    // One closing sentence for the count's and the top owner's 30-day changes (the same windows).
    // The top owners' 7-day LEVELS are labelled by their own windows too (framing point 4, 21 Oct 2026).
    expect(l.reads).toMatch(
      /\(7-day means, reads in the 7 days to 11 Oct\)\. The 30-day changes span the market-wide turnover of 8 Oct\. The top owners' 7-day levels in the US, the UK, Germany, France and Spain span the market-wide turnover of 8 Oct\.$/,
    );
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

  it("labels the exports-and-shelf rows once, under them, not once per Amazon fact", () => {
    const c = cube({ US: 1.2, EU27: 1.1, JP: 1.1, UK: 1.1 });
    const rows: CrossRow[] = crossCheck({ cube: c.cube, periods: c.periods, end: c.periods.length - 1 }, shelfMarkets(sale));
    expect(rows.map((r) => r.def.key)).toContain("EU27");
    expect(crossShelfTurnoverSentence(rows)).toBe("The Amazon changes span the market-wide turnover of 8 Oct.");
    expect(crossShelfTurnoverSentence(crossCheck({ cube: c.cube, periods: c.periods, end: c.periods.length - 1 }, shelfMarkets(quiet)))).toBeNull();
  });

  it("leaves the owner cards' Watch line unlabelled: their section says it once, over the same 7 vs 7 windows", () => {
    const apr = sale.owners.find((o) => o.id === "apr")!;
    expect(ownerRead(apr, "Beauty").watch).toMatch(/Amazon Germany: ≥2 → ≥2 slots a day \(medians\), the 7 reads before vs the last 7 \(28 Sep – 4 Oct vs 5–11 Oct\), median best rank #3 → #3\./);
    expect(ownerRead(apr, "Beauty").watch).not.toMatch(/turnover/);
    expect(turnoverText(WEST.map((m) => ({ who: m, ...labels(sale).sevenSeven[m] })), undefined, ["the 7 vs 7 comparison", "the 7 vs 7 comparisons"])).toBe(
      "the 7 vs 7 comparisons span the market-wide turnover of 8 Oct",
    );
  });

  it("labels a top-owner change in What changed when the comparison spans the date", () => {
    // APR holds the most (3 to 2) until The Founders add three listings on 9 Oct; the reader last looked on 2 Oct.
    const apr3 = { ...shelf, 30: L("MC3", "medicube toner") };
    const swap = (d: string) => ({
      place: d >= "2026-10-09" ? { ...apr3, 20: L("AN3", "Anua pad"), 21: L("AN4", "Anua cream"), 22: L("AN5", "Anua mask") } : apr3,
      shift: d >= "2026-10-08" ? 40 : 0,
    });
    const h = all(swap);
    expect(ownerChangeLines(h, "2026-10-02T00:00:00Z").map((l) => l.text)).toContain(
      "US: the owner with the most K-brand slots (7-day mean) changed from APR Corp to The Founders (the comparison spans the market-wide turnover of 8 Oct).",
    );
  });
});

describe("the Shelf tile's one sentence, over every 30-day change shown (shelfTurnoverSentence)", () => {
  // A count change withheld (bare-slot gate), the top owner's cell still a change of owner: one reading shown, by its owner.
  const mk = (label: string, delta: number | null, turnovers: TurnoverLabel) =>
    ({ market: label, label, latest: { date: "2026-10-12", k: 10, kt: 8, bare: 0 }, change: { delta }, turnovers }) as unknown as ShelfMarketRead;
  const owner = (label: string, why: "owner_changed" | null, delta: number | null = null) =>
    ({ market: label, label, now: { id: "apr", name: "APR Corp" }, tiedWith: [], then: null, turnovers: NO_TURNOVER, change: { delta, direction: null, why, detail: null, caution: false } }) as unknown as TopOwnerRead;

  it("names a market whose only change shown is the owner's, when its windows span the turnover", () => {
    const markets = [mk("US", 1.2, span("2026-10-08")), mk("Germany", null, span("2026-10-08")), mk("Japan", -0.4, NO_TURNOVER)];
    expect(shelfTurnoverSentence(markets, [owner("Germany", "owner_changed")])).toBe("The 30-day changes in the US and Germany span the market-wide turnover of 8 Oct.");
    // Without the owner's change, Germany shows no 30-day change: it is not named, and the one change left that spans it is.
    expect(shelfTurnoverSentence(markets, [owner("Germany", null)])).toBe("The 30-day change in the US spans the market-wide turnover of 8 Oct.");
    expect(shelfTurnoverSentence(markets)).toBe("The 30-day change in the US spans the market-wide turnover of 8 Oct.");
  });

  it("says nothing when no change shown spans one", () => {
    const markets = [mk("US", 1.2, NO_TURNOVER), mk("Germany", null, span("2026-10-08"))];
    expect(shelfTurnoverSentence(markets, [owner("Germany", null)])).toBeNull();
    expect(shelfTurnoverSentence([mk("Germany", null, NO_TURNOVER)], [owner("Germany", "owner_changed")])).toBeNull();
  });
});

describe("the edge cases", () => {
  it("a single-market spike is no event: no card, no label (it stays a reshuffle, as before)", () => {
    const h = all(market(), { US: market({ in: ["2026-10-08"] }) });
    expect(h.marketEvents).toEqual([]);
    const l = labels(h);
    expect(l.cards).toEqual([]);
    expect(none(l.thirtyDay)).toBe(true);
    expect(none(l.sevenSeven)).toBe(true);
    expect(l.reads).not.toMatch(/turnover/);
    expect(shelfMarkets(h).find((m) => m.market === "US")!.change.why).toBe("break");
  });

  it("a sale whose ladders change back is two dated turnovers — two cards, and a reading names each one it spans", () => {
    const sale = market({ in: ["2026-10-08"], back: ["2026-10-10"] });
    const h = all(sale);
    expect(h.marketEvents.map((e) => e.date)).toEqual(["2026-10-08", "2026-10-10"]);
    expect(turnoverCards(h).map((c) => c.title)).toEqual(["Market-wide turnover · 10 Oct 2026", "Market-wide turnover · 8 Oct 2026"]);
    expect(labels(h).reads).toMatch(/ The 30-day changes span the market-wide turnovers of 8 Oct and 10 Oct\. The top owners' 7-day levels in the US, the UK, Germany, France and Spain span the market-wide turnovers of 8 Oct and 10 Oct\.$/);
    // On 20 Oct the 30-day change compares 14–20 Sep with 14–20 Oct: both turnovers lie between, so both are named, by date alone.
    const l = labels(all(sale, {}, "2026-10-20"));
    expect(l.thirtyDay.US).toEqual(span("2026-10-08", "2026-10-10"));
    expect(l.whoHolds.US).toEqual(span("2026-10-08", "2026-10-10"));
    // On 20 Nov it compares 15–21 Oct with 14–20 Nov: every day after both, the earlier window within 5 weeks of the later one, 10 Oct.
    const later = labels(all(sale, {}, "2026-11-20"));
    for (const surface of [later.thirtyDay, later.topOwner, later.whoHolds, later.sevenSeven]) {
      expect(surface).toEqual({ ...Object.fromEntries(WEST.map((m) => [m, after("2026-10-10")])), JP: NO_TURNOVER });
    }
    // Japan's change is shown too, and never labelled: the five are named.
    expect(later.reads).toMatch(
      / The 30-day changes in the US, the UK, Germany, France and Spain include days within 5 weeks after the market-wide turnover of 10 Oct\. The top owners' 7-day levels in the US, the UK, Germany, France and Spain include days within 5 weeks after the market-wide turnover of 10 Oct\.$/,
    );
  });

  it("a sale with no turnover back: labelled while a reading spans the date, then while it includes days within 5 weeks after it, then not", () => {
    const sale = market({ in: ["2026-10-08"] });
    // Japan, collected on the root ladder from 20 Sep, has a 30-day change from mid-October on: never labelled.
    const west = (t: TurnoverLabel) => ({ ...Object.fromEntries(WEST.map((m) => [m, t])), JP: NO_TURNOVER });
    // 30-day change on 13 Nov: 8–14 Oct against 7–13 Nov — the earlier window starts on the turnover read, so it "starts on" it.
    expect(labels(all(sale, {}, "2026-11-13")).thirtyDay.US).toEqual({ ...span("2026-10-08"), starts: "earlier" });
    // On 14 Nov: 9–15 Oct against 8–14 Nov — every day after it, though the ladders never changed back: the earlier window is within 5 weeks of it.
    const l = labels(all(sale, {}, "2026-11-14"));
    expect(l.thirtyDay).toEqual(west(after("2026-10-08")));
    expect(l.topOwner).toEqual(west(after("2026-10-08")));
    expect(l.whoHolds).toEqual(west(after("2026-10-08")));
    expect(l.sevenSeven).toEqual(west(after("2026-10-08")));
    expect(l.reads).toMatch(
      /\(7-day means, reads in the 7 days to 14 Nov\)\. The 30-day changes in the US, the UK, Germany, France and Spain include days within 5 weeks after the market-wide turnover of 8 Oct\. The top owners' 7-day levels in the US, the UK, Germany, France and Spain include days within 5 weeks after the market-wide turnover of 8 Oct\.$/,
    );
    // On Amazon still compares 16 Sep–15 Oct with 16 Oct–14 Nov, so it still spans it.
    const { JP: _jp, ...amazon } = west(span("2026-10-08"));
    expect(l.onAmazon).toEqual(amazon);
    // On 26 Nov the 7 vs 7 windows start on 13 Nov, 36 days after: no label there; the 30-day change (21–27 Oct against 20–26 Nov) still includes days within it.
    const nov26 = labels(all(sale, {}, "2026-11-26"));
    expect(none(nov26.whoHolds) && none(nov26.sevenSeven)).toBe(true);
    expect(nov26.thirtyDay).toEqual(west(after("2026-10-08")));
    // On 19 Dec the 30-day change's earlier window starts on 13 Nov: no label, no sentence; On Amazon's earlier 30 days still include days within it.
    const dec19 = labels(all(sale, {}, "2026-12-19"));
    expect(none(dec19.thirtyDay) && none(dec19.topOwner) && none(dec19.whoHolds) && none(dec19.sevenSeven)).toBe(true);
    expect(dec19.reads).not.toMatch(/turnover/);
    expect(dec19.onAmazon).toEqual(west(after("2026-10-08")));
  });

  it("back-to-back sales are four dated turnovers: no duration is inferred, a window names only the dates it covers", () => {
    const h = all(market({ in: ["2026-10-02", "2026-10-07"], back: ["2026-10-04", "2026-10-09"] }));
    expect(h.marketEvents.map((e) => e.date)).toEqual(["2026-10-02", "2026-10-04", "2026-10-07", "2026-10-09"]);
    expect(turnoverCards(h)).toHaveLength(4);
    const l = labels(h);
    // The 30-day change compares 5–11 Sep with 5–11 Oct, Who holds 28 Sep–4 Oct with 5–11 Oct: each spans all four dates.
    expect(l.thirtyDay.US).toEqual(span("2026-10-02", "2026-10-04", "2026-10-07", "2026-10-09"));
    expect(l.whoHolds.US).toEqual(span("2026-10-02", "2026-10-04", "2026-10-07", "2026-10-09"));
    expect(l.reads).toMatch(/ The 30-day changes span the market-wide turnovers of 2 Oct, 4 Oct, 7 Oct and 9 Oct\. The top owners' 7-day levels in the US, the UK, Germany, France and Spain span the market-wide turnovers of 7 Oct and 9 Oct\.$/);
    // The 7 vs 7 on 18 Oct compares 5–11 Oct with 12–18 Oct: only the second sale's two dates.
    expect(labels(all(market({ in: ["2026-10-02", "2026-10-07"], back: ["2026-10-04", "2026-10-09"] }), {}, "2026-10-18")).sevenSeven.US).toEqual(span("2026-10-07", "2026-10-09"));
  });

  it("a Western market not read on the turnover day is labelled where its reading spans the date; one whose reading ends before it is not", () => {
    const h = all(market({ in: ["2026-10-08"] }), {
      // France unread on 7–8 Oct, read again from 9 Oct with no turnover of its own: no break, so its change stands.
      FR: market({ skip: (d) => d === "2026-10-07" || d === "2026-10-08" }),
      // Spain last read on 7 Oct: its reading (1–7 Sep against 1–7 Oct) ends before the turnover.
      ES: market({ skip: (d) => d >= "2026-10-08" }),
    });
    expect(h.marketEvents.map((e) => e.markets)).toEqual([["US", "UK", "DE"]]);
    const l = labels(h);
    expect(l.thirtyDay.FR).toEqual(span("2026-10-08"));
    expect(l.thirtyDay.ES).toEqual(NO_TURNOVER);
    expect(l.reads).toMatch(/ The 30-day changes in the US, the UK, Germany and France span the market-wide turnover of 8 Oct\. The top owners' 7-day levels in the US, the UK, Germany and France span the market-wide turnover of 8 Oct\.$/);
    // The card's rows are the markets that turned over; the others are named, by what was not read, so neither reads as one that held still.
    expect(turnoverCards(h)[0].rows.map((r) => r.market)).toEqual(["US", "UK", "DE"]);
    expect(turnoverCards(h)[0].note).toBe("Not read on 8 Oct: France and Spain.");
  });

  it("an old cached payload without marketEvents reads as before: no crash, no card, no label", () => {
    const { marketEvents: _drop, ...rest } = all(market({ in: ["2026-10-08"] }));
    const old = rest as ShelfHistory;
    const l = labels(old);
    expect(l.cards).toEqual([]);
    for (const surface of [l.thirtyDay, l.topOwner, l.whoHolds, l.onAmazon, l.sevenSeven]) expect(none(surface)).toBe(true);
    expect(l.reads).not.toMatch(/turnover/);
    expect(ownerChangeLines(old, "2026-10-02T00:00:00Z").map((x) => x.text).join(" ")).not.toMatch(/turnover/);
  });
});

describe("the day-over-day pair (the Brands tile, What changed's latest pair, the Shelf lede)", () => {
  const events: MarketEvent[] = [{ kind: "market_event", date: "2026-10-08", from: "2026-10-07", markets: ["US", "UK", "DE"], churn: { US: 0.4, UK: 0.4, DE: 0.4 } }];
  const pair = (priorDate: string | null, latestDate: string, markets = ["US", "UK", "DE", "ES"]) => ({ priorDate, latestDate, markets });

  it("spans a turnover dated after its first day and by its second, in a Western market it pools", () => {
    expect(brandsTurnovers(pair("2026-10-07", "2026-10-08"), events)).toEqual(span("2026-10-08"));
    expect(brandsTurnovers(pair("2026-10-06", "2026-10-09"), events)).toEqual(span("2026-10-08"));
    expect(brandsTurnovers(pair("2026-10-07", "2026-10-08", ["JP"]), events)).toEqual(NO_TURNOVER);
    expect(brandsTurnovers(pair(null, "2026-10-08"), events)).toEqual(NO_TURNOVER);
    expect(brandsTurnovers(pair("2026-10-07", "2026-10-08"), undefined)).toEqual(NO_TURNOVER);
    // Before the turnover: nothing.
    expect(brandsTurnovers(pair("2026-10-06", "2026-10-07"), events)).toEqual(NO_TURNOVER);
  });

  it("is labelled after it while its days are within 5 weeks — a pair that starts on the turnover read too", () => {
    // France read 8 → 12 Oct: its moves are against the sale-day ladder.
    expect(brandsTurnovers(pair("2026-10-08", "2026-10-12", ["FR"]), events)).toEqual(after("2026-10-08"));
    expect(brandsTurnovers(pair("2026-10-08", "2026-10-09"), events)).toEqual(after("2026-10-08"));
    // The header pair the day after: the ladders still raised, the label still on.
    expect(brandsTurnovers(pair("2026-10-11", "2026-10-12", ["US", "DE", "ES"]), events)).toEqual(after("2026-10-08"));
    expect(turnoverText([{ who: "", ...brandsTurnovers(pair("2026-10-11", "2026-10-12", ["US", "DE", "ES"]), events) }], 1, PAIR)).toBe(
      "the pair includes days within 5 weeks after the market-wide turnover of 8 Oct",
    );
    // A second turnover inside the pair: that one is spanned and named alone.
    const two: MarketEvent[] = [...events, { ...events[0], date: "2026-10-20", from: "2026-10-19" }];
    expect(brandsTurnovers(pair("2026-10-19", "2026-10-20"), two)).toEqual(span("2026-10-20"));
  });

  it("labels a market on its own pair (Movement's chip) by the same test: France read 7 → 8 Oct while the header pair is 10 → 11 Oct", () => {
    expect(brandsTurnovers(pair("2026-10-07", "2026-10-08", ["FR"]), events)).toEqual(span("2026-10-08"));
    expect(turnoverText([{ who: "", ...brandsTurnovers(pair("2026-10-07", "2026-10-08", ["FR"]), events) }], 1, PAIR)).toBe("the pair spans the market-wide turnover of 8 Oct");
  });

  it("labels a market's own pair in Today and Movement by the same test (ownPairTurnover)", () => {
    const cap = (m: string, date: string) => ({ marketplace: m, node: "beauty", date, expectedSlots: 100, slots: [] }) as ShelfCapture;
    const captures = { FR: cap("FR", "2026-10-08"), US: cap("US", "2026-10-11"), JP: cap("JP", "2026-10-08"), DE: cap("DE", "2026-12-01") };
    const priors = { FR: cap("FR", "2026-10-07"), US: cap("US", "2026-10-10"), JP: cap("JP", "2026-10-07"), DE: cap("DE", "2026-11-30") };
    expect(ownPairTurnover("FR", captures, priors, events)).toBe("the pair spans the market-wide turnover of 8 Oct");
    expect(ownPairTurnover("US", captures, priors, events)).toBe("the pair includes days within 5 weeks after the market-wide turnover of 8 Oct");
    expect(ownPairTurnover("FR", { ...captures, FR: cap("FR", "2026-10-12") }, { ...priors, FR: cap("FR", "2026-10-08") }, events)).toBe(
      "the pair includes days within 5 weeks after the market-wide turnover of 8 Oct",
    );
    expect(ownPairTurnover("DE", captures, priors, events)).toBeNull();
    expect(ownPairTurnover("JP", captures, priors, events)).toBeNull();
    expect(ownPairTurnover("FR", captures, priors, undefined)).toBeNull();
  });

  it("says so in one closing sentence on the tile, and in the same words on What changed's line for the same pair", () => {
    const b: BrandsRead = { lede: null, baseline: false, entrants: [], climb: null, latestDate: "2026-10-08", priorDate: "2026-10-07", markets: ["US"] };
    expect(brandsText(b, span("2026-10-08"))!.text).toBe("No K-brand moved between 7 Oct and 8 Oct. The pair spans the market-wide turnover of 8 Oct.");
    expect(brandsText(b)!.text).toBe("No K-brand moved between 7 Oct and 8 Oct.");
    expect(brandsChangeLines(b, "2026-10-02T00:00:00Z", span("2026-10-08")).map((l) => l.text)).toEqual(["Latest pair (7 Oct → 8 Oct): no K-brand moved; the pair spans the market-wide turnover of 8 Oct."]);
    expect(brandsChangeLines(b, "2026-10-02T00:00:00Z").map((l) => l.text)).toEqual(["Latest pair (7 Oct → 8 Oct): no K-brand moved."]);
    const later: BrandsRead = { ...b, latestDate: "2026-10-12", priorDate: "2026-10-11" };
    expect(brandsText(later, brandsTurnovers(later, events))!.text).toBe(
      "No K-brand moved between 11 Oct and 12 Oct. The pair includes days within 5 weeks after the market-wide turnover of 8 Oct.",
    );
    expect(brandsChangeLines(later, "2026-10-02T00:00:00Z", brandsTurnovers(later, events)).map((l) => l.text)).toEqual([
      "Latest pair (11 Oct → 12 Oct): no K-brand moved; the pair includes days within 5 weeks after the market-wide turnover of 8 Oct.",
    ]);
  });
});

describe("Today and Movement read the turnovers alone, not the ledger", () => {
  const read = (f: string) => fs.readFileSync(path.join(process.cwd(), f), "utf8");

  it("take the root ladder's events from the events-only view (or the cached ledger), and pass them to the sale-day test", () => {
    for (const f of ["components/kbeauty/ShelfPanel.tsx", "components/kbeauty/RankArrows.tsx", "components/kbeauty/ShelfGallery.tsx"]) {
      const src = read(f);
      expect(src, f).toMatch(/useMarketEvents\(SHELF_NODE\)/);
      expect(src, f).not.toMatch(/useShelfHistory\(/);
    }
    for (const f of ["components/kbeauty/RankArrows.tsx", "components/kbeauty/ShelfGallery.tsx"]) expect(read(f), f).toMatch(/marketWideTurnover\(captures, priors, events\)/);
    const hook = read("lib/kbeauty/useShelfHistory.ts");
    expect(hook).toMatch(/getQueryData<HistoryPayload>\(shelfHistoryQuery\(node\)\.queryKey\)/);
    expect(hook).toMatch(/view=events/);
    expect(read("app/api/kbeauty/history/route.ts")).toMatch(/searchParams\.get\("view"\) === "events"[\s\S]*marketEvents: ledger\.marketEvents/);
  });
});
