import { describe, expect, it } from "vitest";
import { importFixtureRows, nfdhFixtureQuarters, readImportFixture } from "../fixtures/importFixture";
import { chartLabel, hasImportChart, importChartLayout, othersKey, readout, readouts, windowKey } from "../importChart";
import { UNIT_VALUE_NOT_PRICE, WEIGHT_ROW_LABEL } from "../importRules";
import { blockRows, hasWeightRow, listSep, weightPhrases, type ShelfRead } from "../importRows";
import { buildImportPayload, listJoin, marketDecl, pctText, weightText, type ImportMarketView, type ImportPayload } from "../importShare";
import type { ShelfMarketRead, ShelfWindow } from "../overview";

/**
 * Korea's share · what each block shows below its hairline (importRows.blockRows),
 * and above all that the page never throws on an answer the edge cached before
 * Korea's share: /api/kbeauty/imports is held up to a day and a half
 * (IMPORTS_CACHE_CONTROL), and main's Exports tab blanked once on a cached
 * answer without a field the new code read (640e0f1).
 */

const win = (from: string, to: string, k: number, days = 7): ShelfWindow => ({ from, to, days, k, bare: 0 });
function store(market: string): ShelfMarketRead {
  return {
    market,
    label: market,
    latest: { date: "2026-10-16", k: 17, kt: 10, bare: 0 },
    coverage: { read: 70, span: 70, low: false },
    lagDays: 0,
    change: { delta: 2.1, why: null, detail: null, caution: false, now: win("2026-10-10", "2026-10-16", 17.3), then: win("2026-09-10", "2026-09-16", 15.2) },
    turnovers: { dates: [], after: null },
    brands: [],
  };
}
const READ: ShelfRead = { state: "read", markets: ["US", "UK", "DE", "FR", "ES", "JP"].map(store), events: [] };
const OTHER_STATES: ShelfRead[] = [{ state: "pending" }, { state: "failed" }];

const payload = buildImportPayload({ rows: importFixtureRows(), quarters: nfdhFixtureQuarters(), now: new Date("2026-10-07T00:00:00Z"), source: "fixture", provisioned: false });
/** Today's answer as a release before Australia built it: Japan, the EU-27 and the US — every older answer the edge can hold. */
const beforeAu: ImportPayload = { ...payload, markets: payload.markets.filter((m) => m.reporter !== "AU") };
/** The blocks with rows C and D: every one but Australia's (its files' weight is incomplete, and the board reads no Amazon Australia store). */
const weighed = beforeAu.markets;
const au = payload.markets.find((m) => m.reporter === "AU")!;
/** The same answer as an older release served it: without the fields Korea's share added (step 1's four, and step 2's row C). */
const ADDED = new Set(["fell", "longRun", "fellLabel", "fellReadsAs", "weight"]);
const older = JSON.parse(JSON.stringify(beforeAu, (k, v) => (ADDED.has(k) ? undefined : v))) as ImportPayload;
/** As step 1's release served it: rows A, B and D, without row C's `weight`. */
const step1 = JSON.parse(JSON.stringify(beforeAu, (k, v) => (k === "weight" ? undefined : v))) as ImportPayload;
/** Main 6188b5c's Japan and EU-27 views, as that release built them — written long before Korea's share. */
const main6188 = JSON.parse(readImportFixture("views-jp-eu-6188b5c.json")) as ImportMarketView[];

describe("an answer cached before Korea's share", () => {
  it("has none of the new fields — the case the page must survive", () => {
    for (const m of [...older.markets, ...main6188]) {
      expect("fell" in m || "weight" in m, m.reporter).toBe(false);
      expect("longRun" in m.text || "fellLabel" in m.text || "fellReadsAs" in m.text, m.reporter).toBe(false);
    }
    expect(older.markets.map((m) => m.reporter)).toEqual(["JP", "EU27", "US"]);
  });

  it("leaves rows B and C out and keeps row D — never throws, in any shelf state", () => {
    for (const m of [...older.markets, ...main6188]) {
      const rows = blockRows(m, READ)!;
      expect(rows.fell, m.reporter).toBeNull();
      expect(rows.weight, m.reporter).toBeNull();
      expect(rows.amazon!.lines.length, m.reporter).toBe(m.reporter === "EU27" ? 3 : 1);
      for (const s of OTHER_STATES) expect(blockRows(m, s), `${m.reporter} ${s.state}`).toBeNull();
    }
  });

  it("still draws row A and its chart: the readouts, the layout, the keys", () => {
    for (const m of [...older.markets, ...main6188]) {
      expect(m.text.longRun ?? null).toBeNull();
      expect(hasImportChart(m)).toBe(true);
      expect(readouts(m).length).toBeGreaterThan(m.years.length);
      expect(readout(m, m.latest)).toMatch(/^12 months to /);
      for (const w of [288, 358, 900]) expect(importChartLayout(m, w)!.points.length).toBe(m.years.length + (m.prior ? 2 : 1));
      expect(chartLabel(m)).toMatch(/^Korea's share /);
      expect(windowKey(m)).toBeTruthy();
      expect(othersKey(m)).toBeTruthy();
    }
    // The hover's yearly points need only fields every release has carried.
    expect(readouts(older.markets[0])).toEqual(readouts(payload.markets[0]));
  });
});

describe("an answer cached before row C (Korea's share step 1)", () => {
  it("has rows B and D and no row C — never throws, in any shelf state", () => {
    for (const m of step1.markets) {
      expect("weight" in m, m.reporter).toBe(false);
      const rows = blockRows(m, READ)!;
      expect(rows.weight, m.reporter).toBeNull();
      expect(rows.fell, m.reporter).not.toBeNull();
      expect(rows.amazon, m.reporter).not.toBeNull();
      for (const s of OTHER_STATES) expect(blockRows(m, s)!.weight, `${m.reporter} ${s.state}`).toBeNull();
    }
  });

  it("leaves out a row C it cannot read, rather than throw", () => {
    const odd = { ...payload.markets[0], weight: { span: "12 months to Aug 2026" } } as unknown as ImportMarketView;
    expect(blockRows(odd, READ)!.weight).toBeNull();
  });
});

describe("the rows below the hairline, on today's answer", () => {
  it("sets row B as the fold wrote it — head, then each origin's fall on a line of its own", () => {
    for (const m of payload.markets) {
      const rows = blockRows(m, READ)!;
      expect(rows.fell!.label).toBe(m.text.fellLabel);
      expect(rows.fell!.readsAs).toBe(m.text.fellReadsAs);
      // Item by item, the view's words are the fold's sentence, character for character.
      expect(rows.fell!.spans.map((f) => `${f.head}: ${f.items.map((x, i) => `${listSep(i, f.items.length)}${x}`).join("")}.`)).toEqual(m.fell!.map((f) => f.text));
      for (const f of rows.fell!.spans) expect(`${f.items.map((x, i) => `${listSep(i, f.items.length)}${x}`).join("")}`).toBe(listJoin(f.items));
    }
    expect(blockRows(payload.markets[0], READ)!.fell!.spans[0].items).toEqual(["the US 19.8% → 7.9% (−11.9pp)", "France 33.3% → 23.7% (−9.6pp)", "the UK 6.7% → 2.2% (−4.5pp)"]);
  });

  it("sets row C as the fold wrote it — its label, the growths, the unit-value tail, then the shares — in every block that has one", () => {
    // Australia's has none: the fold leaves it out (its weight is never read), and so does the view.
    expect(au.weight).toBeNull();
    expect(blockRows(au, READ)!.weight).toBeNull();
    for (const m of weighed) {
      const w = blockRows(m, READ)!.weight!;
      expect(w).toMatchObject({ label: WEIGHT_ROW_LABEL, text: m.weight!.text, tail: UNIT_VALUE_NOT_PRICE, shares: m.weight!.shares });
      // Cut into phrases, the sentences are the fold's, character for character.
      expect(w.textPhrases.map((p) => p.text).join("")).toBe(m.weight!.text);
      expect(w.sharesPhrases.map((p) => p.text).join("")).toBe(m.weight!.shares);
      // Row C stands with the shelf loading or failed, as row B does.
      for (const s of OTHER_STATES) expect(blockRows(m, s)!.weight).toEqual(w);
    }
    expect(WEIGHT_ROW_LABEL).toBe("Value and weight");
    expect(UNIT_VALUE_NOT_PRICE).toBe("Value per kg is a unit value, not a price.");
    // A block with row C alone still has its hairline.
    const only = { ...payload.markets[0], fell: [] } as ImportMarketView;
    expect(blockRows(only, { state: "failed" })).toMatchObject({ fell: null, amazon: null, weight: { label: WEIGHT_ROW_LABEL } });
  });

  it("keeps each of row C's figure groups whole — a window, a measure with its growth, a parenthesis, value per kg with the change it is set beside — as rows B and D keep theirs", () => {
    const whole = (m: ImportMarketView) => {
      const w = blockRows(m, READ)!.weight!;
      return [...w.textPhrases, ...w.sharesPhrases].filter((p) => p.whole).map((p) => p.text);
    };
    const [jp, eu, us] = payload.markets;
    expect(whole(jp)).toEqual(["12 months to Aug 2026", "value in yen +9.2%", "weight +15.1%", "value per kg in yen −5.1%", "(all other origins −6.7%)", "(44.6% by value)"]);
    expect(whole(eu)).toEqual(["12 months to Jul 2026", "value in euros +50.4%", "weight +59.4%", "value per kg in euros −5.7%", "(all other non-EU origins −3.2%)", "(25.1% by value)"]);
    expect(whole(us)).toEqual(["12 months to Aug 2026", "value in dollars +10.6%", "weight +37.1%", "value per kg in dollars −19.3%", "(all other origins −12.3%)", "(27.1% by value)"]);
    // Korea's value per kg and the change it is set beside: two groups side by side, wrapping only at the space between them.
    expect(weightPhrases("value per kg in yen +1.0% (all other origins −2.0%).").map((p) => [p.text, p.whole])).toEqual([
      ["value per kg in yen +1.0%", true],
      [" ", false],
      ["(all other origins −2.0%)", true],
      [".", false],
    ]);
    // An answer cached before the currency was named is laid out as written, its groups whole all the same.
    expect(weightPhrases("value +9.2%, value per kg −5.1% (all other origins −6.7%).").filter((p) => p.whole).map((p) => p.text)).toEqual(["value +9.2%", "value per kg −5.1%", "(all other origins −6.7%)"]);
    // Each group fits one line at 320 px with three-digit figures and the longest wording: 288 px of Geist at text-label's
    // ~12 px holds about 52 characters (the old joined EU-27 group, 53 characters, measured ~289 px and overflowed).
    const worst = weightText({ span: "12 months to Aug 2026", valueGrowth: -0.9999, kgGrowth: 9.9999, perKgGrowth: -0.9999, othersPerKgGrowth: 9.9999 }, marketDecl("EU27").otherOrigins, "dollars");
    const groups = weightPhrases(worst).filter((p) => p.whole).map((p) => p.text);
    expect(groups).toContain("(all other non-EU origins +1000.0%)");
    for (const g of groups) expect(g.length, g).toBeLessThanOrEqual(40);
    // The words between are free to wrap: none holds a growth figure, and the one share in them is Korea's by weight, a word of its own.
    for (const m of weighed) {
      const w = blockRows(m, READ)!.weight!;
      const free = [...w.textPhrases, ...w.sharesPhrases].filter((x) => !x.whole).map((x) => x.text);
      for (const t of free) expect(t, m.reporter).not.toMatch(/[+−]\d/);
      expect(free.join("|").match(/\d+\.\d%/g), m.reporter).toEqual([pctText(m.weight!.kgShare)]);
    }
    // A wording the code has never seen is laid out as written — never dropped.
    expect(weightPhrases("Odd text, no figures.")).toEqual([{ text: "Odd text, no figures.", whole: false }]);
  });

  it("tells the Method whether any block has row C — before the weights, none does, and the Method stays as it was", () => {
    expect(hasWeightRow(payload.markets)).toBe(true);
    expect(hasWeightRow(payload.markets.map((m) => ({ ...m, weight: null })))).toBe(false);
    expect(hasWeightRow(step1.markets)).toBe(false);
    expect(hasWeightRow([])).toBe(false);
    expect(hasWeightRow([{ ...payload.markets[0], weight: null }, payload.markets[2]])).toBe(true);
  });

  it("keeps row B while the shelf is loading or failed, and has no row D then — the failed line is the header's, once", () => {
    for (const s of OTHER_STATES) {
      const rows = blockRows(payload.markets[0], s)!;
      expect(rows.fell).not.toBeNull();
      expect(rows.amazon).toBeNull();
    }
  });

  it("gives Australia's block row B alone: no row C, and no row D in any shelf state — the board reads no Amazon Australia store", () => {
    const rows = blockRows(au, READ)!;
    expect(rows.fell).not.toBeNull();
    expect(rows.weight).toBeNull();
    expect(rows.amazon).toBeNull();
    for (const s of OTHER_STATES) expect(blockRows(au, s)).toMatchObject({ weight: null, amazon: null });
  });

  it("gives a market the page code maps to no Amazon store (one a newer answer adds) no row D, and no throw", () => {
    const nz = { ...payload.markets[0], reporter: "NZ" } as unknown as ImportMarketView;
    const rows = blockRows(nz, READ)!;
    expect(rows.amazon).toBeNull();
    expect(rows.fell).not.toBeNull();
  });

  it("joins items as listJoin does", () => {
    expect([0, 1, 2].map((i) => listSep(i, 3))).toEqual(["", ", ", " and "]);
    expect([0, 1].map((i) => listSep(i, 2))).toEqual(["", " and "]);
    expect(listSep(0, 1)).toBe("");
  });
});
