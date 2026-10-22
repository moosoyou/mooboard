import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NO_TURNOVER, WINDOW_OK_DAYS, type MarketEvent } from "../history";
import { IMPORT_AMAZON_STORES } from "../importRules";
import { IMPORT_MARKETS } from "../importShare";
import { AMAZON_CHANGE_SUBJECT, AMAZON_LEVEL_SUBJECT, AMAZON_ROW_LABEL, amazonChange, amazonLevel, amazonLevelParts, amazonLines, amazonTurnoverSentence, daySpan } from "../importShelf";
import { SHELF_STALE_DAYS, shelfMarkets, type ShelfMarketRead, type ShelfWindow } from "../overview";
import { L, ledgerOf, type Place } from "./shelfFixtures";

/**
 * Korea's share · row D — Amazon top 100. The lines are the Overview's own shelf
 * read (`shelfMarkets`), store by store for each import block's market:
 * nothing new is computed, and nothing is set against an import figure. The
 * ledgers in the second half are real `buildHistory` folds (shelfFixtures.ts),
 * so the windows, gates and sale days are the fold's own.
 */

const win = (from: string, to: string, k: number | null, days = 7, bare = 0): ShelfWindow => ({ from, to, days, k, bare });

/** One store's read as `shelfMarkets` returns it: a 30-day change that passed its gates unless `why` is given. */
function read(market: string, o: { k?: number; then?: number; why?: ShelfMarketRead["change"]["why"]; lag?: number; days?: number; bare?: number; latest?: boolean } = {}): ShelfMarketRead {
  const k = o.k ?? 17.3;
  const then = o.then ?? 15.2;
  const now = win("2026-10-10", "2026-10-16", k, o.days ?? 7, o.bare ?? 0);
  return {
    market,
    label: market,
    latest: o.latest === false ? null : { date: "2026-10-16", k: Math.round(k), kt: 10, bare: o.bare ?? 0 },
    coverage: { read: 70, span: 70, low: false },
    lagDays: o.lag ?? 0,
    change: { delta: o.why ? null : k - then, why: o.why ?? null, detail: null, caution: false, now, then: win("2026-09-10", "2026-09-16", then) },
    turnovers: { dates: ["2026-10-08"], after: null },
    brands: [],
  };
}

const ev = (date: string): MarketEvent => ({ kind: "market_event", date, from: "2026-10-07", markets: ["US", "UK", "DE", "FR", "ES"], churn: { US: 0.4, UK: 0.4, DE: 0.4, FR: 0.4, ES: 0.4 } });
const ALL = ["US", "UK", "DE", "FR", "ES", "JP"].map((m) => read(m));

describe("which stores each import block reads", () => {
  it("Japan's for Japan; Germany's, France's and Spain's for the EU-27, one line each; the US's for the US; none for Australia — never the UK's", () => {
    // Australia: the board reads no Amazon Australia store, so its block has no row D (the Reference says so).
    expect(IMPORT_AMAZON_STORES).toEqual({ JP: ["JP"], EU27: ["DE", "FR", "ES"], US: ["US"], AU: [] });
    expect(amazonLines("AU", ALL, [])).toEqual([]);
    // One entry per import block, and a block for every entry.
    expect(Object.keys(IMPORT_AMAZON_STORES).sort()).toEqual(IMPORT_MARKETS.map((m) => m.reporter).sort());
    expect(Object.values(IMPORT_AMAZON_STORES).flat()).not.toContain("UK");
    expect(amazonLines("EU27", ALL, []).map((l) => l.store)).toEqual(["Amazon Germany", "Amazon France", "Amazon Spain"]);
    expect(amazonLines("JP", ALL, []).map((l) => l.store)).toEqual(["Amazon Japan"]);
    expect(amazonLines("US", ALL, []).map((l) => l.store)).toEqual(["Amazon US"]);
  });

  it("labels the row by its basis: K-brands, wherever made, from the board's own read — never \"On Amazon\", Companies' block with rules of its own", () => {
    expect(AMAZON_ROW_LABEL).toBe("Amazon top 100 · K-brands, wherever made (the board's own daily read)");
    // The Reference's bare "On Amazon" is Companies' On Amazon · last 30 days (its 14-days-in-30 lane rule): not this row.
    expect(AMAZON_ROW_LABEL).not.toMatch(/^On Amazon/);
  });
});

describe("a store's line", () => {
  it("is the 7-day mean of K-brand slots, a floor while slots are untitled, and the Overview's 30-day change in its own words", () => {
    const [de] = amazonLines("EU27", [read("DE", { k: 17.3, then: 15.2, bare: 1.4 })], []);
    expect(amazonLevel(de)).toBe("Amazon Germany, Beauty top 100: ≥17.3 K-brand slots a day (7-day mean, 10–16 Oct)");
    expect(amazonChange(de)).toEqual({ value: "+2.1", words: "vs 30 days earlier" });
    expect(de.direction).toBe("up");
    const [us] = amazonLines("US", [read("US", { k: 20, then: 20.4 })], []);
    // No untitled slot: no floor mark. A move under one slot is flat.
    expect(amazonLevel(us)).toBe("Amazon US, Beauty top 100: ≥20.0 K-brand slots a day (7-day mean, 10–16 Oct)");
    expect(amazonChange(us)).toEqual({ value: "flat (−0.4)", words: "vs 30 days earlier" });
    expect(us.direction).toBe("flat");
    // Never a percent of the shelf, never a sum across stores.
    const eu = amazonLines("EU27", ALL, []);
    expect(eu).toHaveLength(3);
    for (const l of eu) expect(amazonLevel(l)).not.toMatch(/%|total|combined|EU-27/);
  });

  it("keeps the level and leaves the change out wherever the Overview leaves it blank — no reason printed", () => {
    for (const why of ["not_collected", "thin", "break", "bare"] as const) {
      const [l] = amazonLines("US", [read("US", { why })], []);
      expect(l.delta, why).toBeNull();
      expect(amazonChange(l), why).toBeNull();
      expect(amazonLevel(l), why).toBe("Amazon US, Beauty top 100: ≥17.3 K-brand slots a day (7-day mean, 10–16 Oct)");
    }
  });

  it("is left out only for a store with no read, or one whose newest read is 3 days or more behind", () => {
    expect(SHELF_STALE_DAYS).toBe(3);
    expect(amazonLines("US", [read("US", { latest: false })], [])).toEqual([]);
    expect(amazonLines("US", [read("US", { lag: SHELF_STALE_DAYS })], [])).toEqual([]);
    expect(amazonLines("US", [read("US", { lag: SHELF_STALE_DAYS - 1 })], [])).toHaveLength(1);
    // A market missing from the read altogether: no line, and the block's other stores stand.
    expect(amazonLines("EU27", [read("DE"), read("ES")], []).map((l) => l.market)).toEqual(["DE", "ES"]);
    // A market the page code maps to no store (one a newer answer adds): no line, never a throw.
    expect(amazonLines("AU" as never, ALL, [])).toEqual([]);
  });

  it("keeps a thin week's level — the mean over the days read, their number named — and leaves out only its change, as the Overview does", () => {
    // Japan on 16 Oct: read on 9, 10 and 15 Oct of 9–15 Oct — the Overview withholds the change ("thin"); the level stands.
    const thin = read("JP", { k: 12.7, days: WINDOW_OK_DAYS - 1, bare: 13, why: "thin" });
    const [jp] = amazonLines("JP", [{ ...thin, change: { ...thin.change, now: win("2026-10-09", "2026-10-15", 12.7, 3, 13) } }], []);
    expect(amazonLevel(jp)).toBe("Amazon Japan, Beauty top 100: ≥12.7 K-brand slots a day (7-day mean, 9–15 Oct, 3 of 7 days read)");
    expect(amazonLevelParts(jp)).toEqual({ lead: "Amazon Japan, Beauty top 100: ≥12.7 K-brand slots a day", mean: "7-day mean", when: "9–15 Oct", read: "3 of 7 days read" });
    expect(amazonChange(jp)).toBeNull();
    // One day read is still a reading of that day, and says so; every day read names no count.
    expect(amazonLevel(amazonLines("US", [read("US", { days: 1, why: "thin" })], [])[0])).toBe("Amazon US, Beauty top 100: ≥17.3 K-brand slots a day (7-day mean, 10–16 Oct, 1 of 7 days read)");
    expect(amazonLevelParts(amazonLines("US", [read("US")], [])[0]).read).toBeNull();
    // Four days or more: the change may show; the count is still named under seven.
    const [four] = amazonLines("US", [read("US", { days: WINDOW_OK_DAYS })], []);
    expect(amazonLevel(four)).toBe("Amazon US, Beauty top 100: ≥17.3 K-brand slots a day (7-day mean, 10–16 Oct, 4 of 7 days read)");
    expect(amazonChange(four)).toEqual({ value: "+2.1", words: "vs 30 days earlier" });
  });

  it("writes its window in the board's date style", () => {
    expect(daySpan({ from: "2026-10-10", to: "2026-10-16" })).toBe("10–16 Oct");
    expect(daySpan({ from: "2026-09-29", to: "2026-10-05" })).toBe("29 Sep – 5 Oct");
  });
});

describe("the sale label", () => {
  it("labels the level by its own window, and the change, where shown, by both of its windows — each by its own days", () => {
    // The change spans 8 Oct (its windows run 10 Sep – 16 Oct): the Overview's own label for it. Its level, 10–16 Oct,
    // falls wholly after 8 Oct: within 5 weeks after it — a label of its own, never the change's.
    const [withChange] = amazonLines("US", [read("US")], [ev("2026-10-08")]);
    expect(withChange.changeTurnovers).toEqual({ dates: ["2026-10-08"], after: null });
    expect(withChange.levelTurnovers).toEqual({ dates: [], after: "2026-10-08" });
    // A level alone: its own window's label, and no change to label.
    const [level] = amazonLines("US", [read("US", { why: "thin" })], [ev("2026-10-08")]);
    expect(level.levelTurnovers).toEqual({ dates: [], after: "2026-10-08" });
    expect(level.changeTurnovers).toBeNull();
    // A turnover inside the level's own window: the level spans it.
    expect(amazonLines("US", [read("US", { why: "thin" })], [ev("2026-10-12")])[0].levelTurnovers).toEqual({ dates: ["2026-10-12"], after: null });
    // Japan is outside the market-wide rule: never labelled.
    const [jp] = amazonLines("JP", [read("JP", { why: "not_collected" })], [ev("2026-10-08")]);
    expect(jp.levelTurnovers).toEqual(NO_TURNOVER);
    expect(jp.changeTurnovers).toBeNull();
  });

  it("says it once under the row: the changes by their name, then the levels by theirs, so no label is worded as another reading's", () => {
    expect(AMAZON_CHANGE_SUBJECT).toEqual(["the 30-day change", "the 30-day changes"]);
    expect(AMAZON_LEVEL_SUBJECT).toEqual(["the 7-day mean", "the 7-day means"]);
    const events = [ev("2026-10-08")];
    // Every store with a change: one clause each, the later pointing back to the first's term.
    expect(amazonTurnoverSentence(amazonLines("EU27", ALL, events))).toBe(
      "The 30-day changes span the market-wide turnover of 8 Oct; the 7-day means include days within 5 weeks after the 8 Oct turnover.",
    );
    // The EU-27 on 16 Oct: Germany's change shown, France's and Spain's withheld. The change names its store, and
    // Germany's own level keeps its label beside France's and Spain's — never "the Amazon reading in Germany spans 8 Oct"
    // under a 9–15 Oct level that falls wholly after it.
    const de16 = [read("DE"), read("FR", { why: "thin" }), read("ES", { why: "thin" })];
    expect(amazonTurnoverSentence(amazonLines("EU27", de16, events))).toBe(
      "The 30-day change in Germany spans the market-wide turnover of 8 Oct; the 7-day means include days within 5 weeks after the 8 Oct turnover.",
    );
    // One store: no name needed.
    expect(amazonTurnoverSentence(amazonLines("US", [read("US")], events))).toBe(
      "The 30-day change spans the market-wide turnover of 8 Oct; the 7-day mean includes days within 5 weeks after the 8 Oct turnover.",
    );
    expect(amazonTurnoverSentence(amazonLines("US", [read("US", { why: "thin" })], events))).toBe("The 7-day mean includes days within 5 weeks after the market-wide turnover of 8 Oct.");
    expect(amazonTurnoverSentence(amazonLines("US", [read("US", { why: "thin" })], [ev("2026-10-12")]))).toBe("The 7-day mean spans the market-wide turnover of 12 Oct.");
    expect(amazonTurnoverSentence(amazonLines("JP", [read("JP", { why: "not_collected" })], events))).toBeNull();
    // Japan with a change: the Overview never labels its change (it is outside the market-wide rule), nor is its level labelled.
    expect(amazonTurnoverSentence(amazonLines("JP", [{ ...read("JP"), turnovers: NO_TURNOVER }], events))).toBeNull();
    expect(amazonTurnoverSentence([])).toBeNull();
  });
});

/* ── On real folds ───────────────────────────────────────────────────── */

const FROM = "2026-08-01";
/** Four K-brand listings at ranks 3, 5, 9 and 12 every day; filler elsewhere. */
const shelf: Record<number, Place> = { 3: L("MC1", "medicube cream"), 5: L("AN1", "Anua toner"), 9: L("MC2", "medicube pad"), 12: L("AN2", "Anua serum") };
const WEST = ["US", "UK", "DE", "FR", "ES"] as const;
/** Every market read every day to `to`; the Western filler turns over by 40 on `sale` (a market-wide turnover); JP from its declared first day. */
function ledger(to: string, o: { sale?: string; skip?: Record<string, (d: string) => boolean> } = {}) {
  const day = (m: string) => (d: string) => (o.skip?.[m]?.(d) ? null : { place: shelf, shift: o.sale && d >= o.sale ? 40 : 0 });
  return ledgerOf(FROM, to, { ...Object.fromEntries(WEST.map((m) => [m, day(m)])), JP: (d: string) => (d >= "2026-09-20" ? { place: shelf } : null) });
}

describe("on the Overview's own read of a real ledger", () => {
  it("reads 16 Oct as the Overview does: four slots a day in each store; Japan's change not yet open (collected from 20 Sep)", () => {
    const h = ledger("2026-10-16", { sale: "2026-10-08" });
    expect(h.marketEvents.map((e) => e.date)).toEqual(["2026-10-08"]);
    const ms = shelfMarkets(h);
    const eu = amazonLines("EU27", ms, h.marketEvents);
    expect(eu.map((l) => `${amazonLevel(l)}${amazonChange(l) ? ` · ${amazonChange(l)!.value} ${amazonChange(l)!.words}` : ""}`)).toEqual([
      "Amazon Germany, Beauty top 100: ≥4.0 K-brand slots a day (7-day mean, 10–16 Oct) · flat (0.0) vs 30 days earlier",
      "Amazon France, Beauty top 100: ≥4.0 K-brand slots a day (7-day mean, 10–16 Oct) · flat (0.0) vs 30 days earlier",
      "Amazon Spain, Beauty top 100: ≥4.0 K-brand slots a day (7-day mean, 10–16 Oct) · flat (0.0) vs 30 days earlier",
    ]);
    expect(amazonTurnoverSentence(eu)).toBe("The 30-day changes span the market-wide turnover of 8 Oct; the 7-day means include days within 5 weeks after the 8 Oct turnover.");
    // Each label is the fold's own: the change's the Overview's, the level's from its own window.
    for (const l of eu) {
      expect(l.changeTurnovers).toEqual(ms.find((x) => x.market === l.market)!.turnovers);
      expect(l.levelTurnovers).toEqual({ dates: [], after: "2026-10-08" });
    }
    const [jp] = amazonLines("JP", ms, h.marketEvents);
    expect(amazonLevel(jp)).toBe("Amazon Japan, Beauty top 100: ≥4.0 K-brand slots a day (7-day mean, 10–16 Oct)");
    expect(amazonChange(jp)).toBeNull();
    // Every number is the Overview's: the level its window's mean, the change its 30-day change.
    for (const l of [...eu, jp]) {
      const m = ms.find((x) => x.market === l.market)!;
      expect(l.k).toBe(m.change.now.k);
      expect(l.delta).toBe(m.change.delta);
    }
  });

  it("opens Japan's change with the read of 26 Oct, whose earlier window starts on 20 Sep", () => {
    expect(amazonChange(amazonLines("JP", shelfMarkets(ledger("2026-10-25")), [])[0])).toBeNull();
    expect(amazonChange(amazonLines("JP", shelfMarkets(ledger("2026-10-26")), [])[0])).toEqual({ value: "flat (0.0)", words: "vs 30 days earlier" });
  });

  it("leaves out a store whose newest read is 3 days behind the ladder's newest day, and keeps the others", () => {
    const h = ledger("2026-10-16", { skip: { FR: (d) => d >= "2026-10-14" } });
    const ms = shelfMarkets(h);
    expect(ms.find((m) => m.market === "FR")!.lagDays).toBe(3);
    expect(amazonLines("EU27", ms, h.marketEvents).map((l) => l.market)).toEqual(["DE", "ES"]);
  });
});

describe("the view", () => {
  const panel = fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty/ImportSharePanel.tsx"), "utf8");

  it("reads the Overview's node through the Overview's own cached request, and prints a failed read as such", () => {
    expect(panel).toMatch(/const history = useShelfHistory\(SHELF_NODE\);/);
    expect(panel).toMatch(/history\.data \? shelfMarkets\(history\.data\) : null/);
    // A failed read is said once, under the header, never once per block.
    expect(panel).toContain("Amazon reads could not be loaded, so no block shows its Amazon top 100 row.");
    expect(panel.match(/could not be loaded, so no block/g)).toHaveLength(1);
    expect(panel.slice(panel.indexOf("function BlockRows("), panel.indexOf("function ShareChart("))).not.toMatch(/could not be loaded|failed/);
    // Its change in the Overview's movement tones, in the line's own face (as row A's change: no monospace figure beside a
    // proportional level); the turnover label in its usual dim line, its term linked.
    expect(panel).toMatch(/<span className=\{MOVEMENT_TONE\[l\.direction!\]\.text\}>\{c\.value\}<\/span>/);
    expect(panel).not.toMatch(/`num \$\{MOVEMENT_TONE/);
    expect(panel).toMatch(/<TurnoverTerm text=\{amazon\.turnover\} \/>/);
    // Rows B and D: no blue and no amber (only the dev fixture's banner, above the view, is amber); row B neutral.
    const rows = panel.slice(panel.indexOf("function BlockRows("), panel.indexOf("function ShareChart("));
    expect(rows.length).toBeGreaterThan(500);
    expect(rows).not.toMatch(/tradable|caution|accent|text-up|text-down/);
    expect(rows.match(/MOVEMENT_TONE/g)).toHaveLength(1);
  });

  it("asks for the shelf read beside the import shares, at mount — the On Amazon rows never wait a round trip behind them", () => {
    // Asked inside Board, the request left only once the import shares had answered, and row D pushed the blocks down
    // 0.7–0.9s after they had drawn (a cold load at 390px: 268px). Both requests start together now.
    const top = panel.slice(panel.indexOf("export function ImportSharePanel("), panel.indexOf("function Board("));
    expect(top).toMatch(/const q = useImports\(\);\n(\s*\/\/[^\n]*\n)*\s*const history = useShelfHistory\(SHELF_NODE\);/);
    expect(top).toMatch(/<Board data=\{q\.data\} history=\{history\} \/>/);
    expect(panel.slice(panel.indexOf("function Board("))).not.toMatch(/useShelfHistory\(/);
  });

  it("names the measure beside each level — a 7-day mean, never read as the Overview's latest-day count", () => {
    expect(panel).toMatch(/\{level\.lead\} \(<span className="whitespace-nowrap">\{level\.mean\}<\/span>, <span className="whitespace-nowrap">\{level\.when\}<\/span>/);
  });
});
