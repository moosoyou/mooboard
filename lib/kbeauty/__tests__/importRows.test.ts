import { describe, expect, it } from "vitest";
import { importFixtureRows, readImportFixture } from "../fixtures/importFixture";
import { chartLabel, hasImportChart, importChartLayout, othersKey, readout, readouts, windowKey } from "../importChart";
import { blockRows, listSep, type ShelfRead } from "../importRows";
import { buildImportPayload, listJoin, type ImportMarketView, type ImportPayload } from "../importShare";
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

const payload = buildImportPayload({ rows: importFixtureRows(), now: new Date("2026-10-07T00:00:00Z"), source: "fixture", provisioned: false });
/** The same answer as an older release served it: without the four fields Korea's share added. */
const ADDED = new Set(["fell", "longRun", "fellLabel", "fellReadsAs"]);
const older = JSON.parse(JSON.stringify(payload, (k, v) => (ADDED.has(k) ? undefined : v))) as ImportPayload;
/** Main 6188b5c's Japan and EU-27 views, as that release built them — written long before Korea's share. */
const main6188 = JSON.parse(readImportFixture("views-jp-eu-6188b5c.json")) as ImportMarketView[];

describe("an answer cached before Korea's share", () => {
  it("has none of the new fields — the case the page must survive", () => {
    for (const m of [...older.markets, ...main6188]) {
      expect("fell" in m, m.reporter).toBe(false);
      expect("longRun" in m.text || "fellLabel" in m.text || "fellReadsAs" in m.text, m.reporter).toBe(false);
    }
    expect(older.markets.map((m) => m.reporter)).toEqual(["JP", "EU27", "US"]);
  });

  it("leaves row B out and keeps row D — never throws, in any shelf state", () => {
    for (const m of [...older.markets, ...main6188]) {
      const rows = blockRows(m, READ)!;
      expect(rows.fell, m.reporter).toBeNull();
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

  it("keeps row B while the shelf is loading or failed, and has no row D then — the failed line is the header's, once", () => {
    for (const s of OTHER_STATES) {
      const rows = blockRows(payload.markets[0], s)!;
      expect(rows.fell).not.toBeNull();
      expect(rows.amazon).toBeNull();
    }
  });

  it("gives a market the page code maps to no Amazon store (one a newer answer adds) no row D, and no throw", () => {
    const au = { ...payload.markets[0], reporter: "AU" } as unknown as ImportMarketView;
    const rows = blockRows(au, READ)!;
    expect(rows.amazon).toBeNull();
    expect(rows.fell).not.toBeNull();
  });

  it("joins items as listJoin does", () => {
    expect([0, 1, 2].map((i) => listSep(i, 3))).toEqual(["", ", ", " and "]);
    expect([0, 1].map((i) => listSep(i, 2))).toEqual(["", " and "]);
    expect(listSep(0, 1)).toBe("");
  });
});
