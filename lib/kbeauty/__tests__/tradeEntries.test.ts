import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { buildTradePayload, indexCells, residualEntries } from "../trade";
import { ENTRY_PRIOR_MONTHS, ENTRY_SIGNATURE, MARK_SPLIT, RESIDUAL_ENTRIES, entriesOn, entryLands, lettersBeyond, markText, windowLetters } from "../tradeNotes";
import { chartPoints, headline, headlineMarks, pointMarks } from "../tradeView";
import { breadthAt, contributionMarks, contributions } from "../tradeBreadth";
import { breadthText, contributionsFooter, slotTooltip, unitIdentityText, unitValueText } from "../signalsText";
import { unitValueSplit } from "../tradeBreadth";
import { DEMAND_MONTHS, demandEntries, demandRead, demandRecordLine, lettersIn, recentMonths } from "../overview";
import { breadthLine, demandText, exportsChangeLines } from "../overviewText";
import { growthClause, levelClause, recordMarks, type TradeRecords } from "../tradeRecords";
import { WORLD } from "../tradeRegions";
import type { TradeCell } from "../tradeTypes";
import { addMonths, type Period } from "../tradePeriods";
import { buildLongRunPayload, growthTable, ledeEntries, longRunNotes, longRunView, mixEntriesLine, notesFor, yearLetters, yearValue } from "../tradeLongRun";
import { ytdTable, ytdWorldReads } from "../tradeCountries";
import { lastShown } from "../trade";
import { ROW_BASE, syntheticCells } from "./companyFixtures";

/**
 * The single-month entry inside Rest of world (tradeNotes.RESIDUAL_ENTRIES,
 * letter c): shown as published, lettered wherever a figure holds it, and only
 * while the stored month still carries it. Every cell of the fixture is $10 a
 * kilogram; Rest of world is $5mn a line a month.
 */

const C = RESIDUAL_ENTRIES[0];
const NOW = new Date("2026-09-20T00:00:00Z");

/** The fixture with `extra` dollars at `kg` kilograms added to World's 3304991000 in Aug 2026 — inside Rest of world, as an entry to an unnamed partner is. */
function cellsWith(extra: number, kg: number, to: Period = "2026-08"): TradeCell[] {
  return syntheticCells("2024-01", to, { region: { US: 3.0 } as never }).map((c) =>
    c.partner === WORLD && c.period === C.period && c.hs10 === "3304991000" ? { ...c, value: c.value + extra, qty: c.qty + kg, first: c.first + extra } : c,
  );
}
const payloadOf = (cells: TradeCell[]) => buildTradePayload({ cells, runs: [], now: NOW, keyConfigured: true, source: "banked", windowMonths: 132, since: "2024-01" });

// $20mn at 50,000 kg: Rest of world's 3304991000 at $45.5/kg against $10/kg in the 11 months before.
const ENTERED = cellsWith(20_000_000, 50_000);
// Restated to $1mn at 100,000 kg: $10/kg, no signature left.
const RESTATED = cellsWith(1_000_000, 100_000);
const p = payloadOf(ENTERED);
const plain = payloadOf(RESTATED);
const strip = (s: string | null) => (s == null ? s : s.replace(new RegExp(MARK_SPLIT.source, "g"), ""));

describe("the entry inside Rest of world is declared, never a number", () => {
  it("names the month, the partner, the lines and a letter after a and b", () => {
    expect(C).toMatchObject({ letter: "c", period: "2026-08", partner: "CA", partnerName: "Canada", lines: ["3304991000", "3304999000"] });
    expect(C.source).toMatch(/found in a check of 11 Oct 2026, figures as the board stores them$/);
    expect(ENTRY_SIGNATURE).toBe(2);
    expect(ENTRY_PRIOR_MONTHS).toBe(11);
  });

  it("lands on World and Rest of world, in a bucket or total holding one of its lines, on every basis — never on a named destination", () => {
    for (const basis of ["all", "hs3304", "mfds"] as const) {
      expect(entryLands(C, basis, "total", "WORLD")).toBe(true);
      expect(entryLands(C, basis, "total", "ROW")).toBe(true);
      expect(entryLands(C, basis, "total", "US")).toBe(false);
    }
    expect(entryLands(C, "all", "skincare", "ROW")).toBe(true);
    expect(entryLands(C, "all", "functional", "WORLD")).toBe(true);
    expect(entryLands(C, "all", "makeup", "WORLD")).toBe(false);
    expect(entryLands(C, "all", "sheet_masks", "ROW")).toBe(false);
    expect(entryLands(C, "mfds", "skincare", "WORLD")).toBe(true);
    expect(entryLands(C, "mfds", "other", "WORLD")).toBe(false);
  });
});

describe("it is lettered only while the stored month carries it", () => {
  it("is returned, worded from the board's own cells, while Rest of world's $/kg under a line is at least twice its median", () => {
    const e = residualEntries(indexCells(ENTERED));
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ letter: "c", period: "2026-08", partner: "CA", lines: ["3304991000", "3304999000"] });
    // Rest of world's figures — never Canada's, which the board does not store.
    expect(e[0].text).toBe(
      "Aug 2026: Skin-care preparations (3304991000) and Functional & sun care (3304999000) to Canada, inside Rest of world. " +
        "Rest of world under those lines: $25.0mn at $45.5/kg and $5.0mn at $10.0/kg, against $10.0/kg and $10.0/kg in the 11 months before.",
    );
    expect(p.entries.map((x) => x.letter)).toEqual(["c"]);
  });

  it("goes by itself when Korea Customs restates the month — letter and words", () => {
    expect(residualEntries(indexCells(RESTATED))).toEqual([]);
    expect(plain.entries).toEqual([]);
  });

  it("is not worded on a line with a month of the year before not read, and goes when no line left carries the signature", () => {
    // 3304991000's Rest of world not read in Mar 2026 (a named partner missing): only 3304999000 is worded, and it has no signature.
    const unread = ENTERED.filter((c) => !(c.partner === "US" && c.hs10 === "3304991000" && c.period === "2026-03"));
    expect(residualEntries(indexCells(unread))).toEqual([]);
    // A bank that does not hold the month: nothing.
    expect(residualEntries(indexCells(ENTERED.filter((c) => c.period < "2026-08")))).toEqual([]);
  });
});

describe("where the letter goes", () => {
  const cube = p.bases.all;
  const periods = p.periods;
  const end = periods.length - 1;
  const world = entriesOn(p.entries, "all", "total", "WORLD");

  it("windowLetters: the window, and for a change its earlier window too", () => {
    expect(windowLetters(world, "2026-08", 1)).toEqual(["c"]);
    expect(windowLetters(world, "2026-07", 1)).toEqual([]);
    expect(windowLetters(world, "2026-09", 1, 1)).toEqual(["c"]);
    expect(windowLetters(world, "2026-10", 3)).toEqual(["c"]);
    expect(windowLetters(world, "2026-11", 3)).toEqual([]);
    expect(windowLetters(world, "2027-08", 1, 12)).toEqual(["c"]);
    expect(windowLetters(world, "2027-07", 12)).toEqual(["c"]);
    expect(lettersBeyond(["c"], ["c"])).toEqual([]);
    expect(markText(["c"])).toBe("[c]");
    expect(markText([])).toBe("");
  });

  it("on the headline: every figure whose window holds Aug 2026", () => {
    const h = headline(cube.series.WORLD.total!, periods, "usd")!;
    const m = headlineMarks(h, world);
    // The quarter so far (Jul–Aug 2026) holds it; Aug 2025 and Jul–Aug 2025, the priors the tiles print, do not.
    expect(m).toEqual({ value: ["c"], mom: ["c"], yoy: ["c"], yoyPrior: [], yoy3: ["c"], qtd: ["c"], qtdValue: ["c"], qtdPrior: [], ytdValue: ["c"], ytd: ["c"], t12mValue: ["c"], t12m: ["c"], bandMin: [], bandMax: [] });
    // Not on the US, which does not hold it.
    expect(headlineMarks(h, entriesOn(p.entries, "all", "total", "US")).value).toEqual([]);
  });

  it("in a chart readout: the month's value and every change of it; a year on, the YoYs whose earlier window holds it", () => {
    const pts = chartPoints(cube.series.WORLD.total!, periods, "monthly", "usd");
    const aug = pts.find((x) => x.key === "2026-08")!;
    const jul = pts.find((x) => x.key === "2026-07")!;
    // Its MoM and YoY too: a change moved by the entry never reads as clean beside a lettered value.
    expect(pointMarks(aug, periods, world)).toEqual({ value: ["c"], pop: ["c"], yoy: ["c"], yoy3: ["c"] });
    expect(pointMarks(jul, periods, world)).toEqual({ value: [], pop: [], yoy: [], yoy3: [] });
    // The month after: its MoM's earlier month holds it.
    expect(pointMarks({ end: periods.length, len: 1 }, [...periods, "2026-09"], world)).toEqual({ value: [], pop: ["c"], yoy: [], yoy3: ["c"] });
    // As the long run's a and b: the month a year after the entry's carries it on its YoY alone.
    const p27 = [...periods, ...["2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06", "2027-07", "2027-08"]];
    expect(pointMarks({ end: p27.length - 1, len: 1 }, p27, world)).toEqual({ value: [], pop: [], yoy: ["c"], yoy3: ["c"] });
  });

  it("in the contributions: World's change and Rest of world's pp, never a named destination's", () => {
    const c = contributions(cube, periods, end, 3);
    const m = contributionMarks(c, p.entries, "all", "total");
    expect(m.world).toEqual(["c"]);
    expect(m.residual).toEqual(["c"]);
    expect(m.largest).toEqual([]);
    const b = breadthAt(cube, periods, end);
    const t = breadthText(b, c, m)!;
    expect(t.text).toMatch(/of World's \+\d+\.\d%\[c\]/);
    // Numbers unchanged: without its marks the sentence is the unlettered one.
    expect(strip(t.text)).toBe(breadthText(b, c)!.text);
    expect(contributionsFooter(c, m.world)).toMatch(/^World \+\d+\.\d%\[c\] = the sum of the bars$/);
    // A bucket not holding its lines: no letter.
    expect(contributionMarks(contributions(cube, periods, end, 3, "makeup"), p.entries, "all", "makeup").world).toEqual([]);
  });

  it("in the matrix and the tooltips: after Rest of world's name, the numbers as without", () => {
    const b = breadthAt(cube, periods, end);
    const row = b.slots.find((s) => s.key === "ROW")!;
    const us = b.slots.find((s) => s.key === "US")!;
    const lettersOf = (key: typeof row.key) => windowLetters(entriesOn(p.entries, "all", "total", key), b.period, 3, 12);
    expect(lettersOf("ROW")).toEqual(["c"]);
    expect(lettersOf("US")).toEqual([]);
    const tip = slotTooltip(row, b.period, lettersOf("ROW"))!;
    expect(tip).toMatch(/^Rest of world\[c\] Aug 2026: 3-month YoY \+\d+\.\d% \(\$[\d.]+(mn|bn) vs \$[\d.]+(mn|bn)\)$/);
    expect(strip(tip)).toBe(slotTooltip(row, b.period));
    expect(slotTooltip(us, b.period, lettersOf("US"))).toBe(slotTooltip(us, b.period));
    const u = unitValueSplit(cube, periods, end, 12, "skincare");
    const r = u.rows.find((x) => x.key === "ROW")!;
    const id = unitIdentityText(r, ["c"]);
    expect(id).toMatch(/^Rest of world\[c\]: [+−]\d+\.\d% = kg /);
    expect(strip(id)).toBe(unitIdentityText(r));
  });

  it("in Volume and unit value: World's sentence and Rest of world's row, in the bucket holding the line", () => {
    const u = unitValueSplit(cube, periods, end, 12, "skincare");
    const lw = windowLetters(entriesOn(p.entries, "all", "skincare", "WORLD"), u.period, 12, 12);
    expect(lw).toEqual(["c"]);
    expect(unitValueText(u, "Skincare", lw)!.text).toMatch(/^World Skincare\[c\], 12 months to Aug 2026/);
    expect(strip(unitValueText(u, "Skincare", lw)!.text)).toBe(unitValueText(u, "Skincare")!.text);
    expect(windowLetters(entriesOn(p.entries, "all", "sheet_masks", "ROW"), u.period, 12, 12)).toEqual([]);
  });

  it("on the Overview's Exports tile: the same letters, listed once, and every number as without them", () => {
    const d = demandRead(cube, periods, p.destinations, p.entries)!;
    const bare = demandRead(cube, periods, p.destinations)!;
    expect(bare.marks).toBeUndefined();
    expect(d.marks!.entries.map((e) => e.letter)).toEqual(["c"]);
    const text = demandText(d).text;
    expect(text).toMatch(/^Korean cosmetics exports were \$[\d.]+(bn|mn)\[c\] in Aug 2026, [+−][\d.]+%\[c\] YoY; Jun–Aug [+−][\d.]+%\[c\] on a year earlier\./);
    expect(strip(text)).toBe(demandText(bare).text);
    expect(strip(breadthLine(d))).toBe(breadthLine(bare));
    const lines = exportsChangeLines(d, null, null, "2026-09-01T00:00:00Z");
    expect(lines[0].text).toMatch(/^Korea Customs: Aug 2026 is in — \$[\d.]+(bn|mn)\[c\], [+−][\d.]+%\[c\] YoY, [+−][\d.]+%\[c\] on the 3-month measure\.$/);
    expect(lines.map((l) => strip(l.text))).toEqual(exportsChangeLines(bare, null, null, "2026-09-01T00:00:00Z").map((l) => l.text));
    // Restated: no marks at all.
    expect(demandRead(plain.bases.all, plain.periods, plain.destinations, plain.entries)!.marks).toBeUndefined();
  });

  it("on the Overview's tile: an entry its 24 bars or their YoYs reach is listed, and its bar's tooltip lettered", () => {
    expect(DEMAND_MONTHS).toBe(24);
    // The same entry 23 months before the tile's month: past a 3-month YoY's year-earlier window, inside the bars.
    const older = p.entries.map((e) => ({ ...e, period: "2024-09" }));
    const d = demandRead(cube, periods, p.destinations, older)!;
    expect(d.marks!.entries.map((e) => e.letter)).toEqual(["c"]);
    expect(recentMonths(cube, periods, end).map((m) => m.period)).toContain("2024-09");
    expect(d.marks!.world.yoy3).toEqual([]);
    // 24 months back is past the bars: nothing to list.
    expect(demandRead(cube, periods, p.destinations, p.entries.map((e) => ({ ...e, period: "2024-08" })))!.marks!.entries).toEqual([]);
  });

  it("on the record line: the World 12-month total and 3-month YoY that hold it — no window skipped for it", () => {
    const r = { end: "2026-08" };
    const on = [{ letter: "c", period: "2026-08" }];
    expect(recordMarks(r, p.entries, "WORLD")).toEqual({ level: ["c"], growth: ["c"], on });
    expect(recordMarks(r, p.entries, "ROW")).toEqual({ level: ["c"], growth: ["c"], on });
    expect(recordMarks(r, p.entries, "US")).toEqual({ level: [], growth: [], on: [] });
    // A year on: the 12 months to Jul 2027 still hold it; the 3-month YoYs to Aug–Oct 2027 hold it in their year-earlier window.
    expect(recordMarks({ end: "2027-07" }, p.entries, "WORLD")).toEqual({ level: ["c"], growth: [], on });
    expect(recordMarks({ end: "2027-08" }, p.entries, "WORLD")).toEqual({ level: [], growth: ["c"], on });
    expect(recordMarks({ end: "2027-10" }, p.entries, "WORLD")).toEqual({ level: [], growth: ["c"], on });
    expect(recordMarks({ end: "2027-11" }, p.entries, "WORLD")).toEqual({ level: [], growth: [], on });
    expect(levelClause({ value: 13.71e9, record: true, rankedFrom: null, since: null, peak: null }, ["c"])).toBe("12-month total $13.71bn[c], a record");
    expect(growthClause({ pct: 0.433, rank: null } as never, { months: 39, from: "2023-06" }, ["c"])).toBe("3-month YoY[c] above zero for 39 months in a row");
  });

  it("on the record line a year on: a window it names as a benchmark carries the letter when it holds the entry", () => {
    // Readings to Sep 2027 and later: the reading's own windows are past the entry, a named one is not.
    const on = recordMarks({ end: "2027-12" }, p.entries, "WORLD").on;
    const level = (since: string | null, peak: string | null, rankedFrom: string | null = null) =>
      levelClause({ value: 1.5e9, record: rankedFrom != null, rankedFrom, since, peak: peak ? { period: peak, value: 2e9, below: 0.25 } : null }, [], on);
    expect(level("2026-08", null)).toBe("12-month total $1.50bn, last this high in Aug 2026[c]");
    expect(level("2027-07", null)).toBe("12-month total $1.50bn, last this high in Jul 2027[c]");
    expect(level("2027-08", null)).toBe("12-month total $1.50bn, last this high in Aug 2027");
    expect(level("2026-07", null)).toBe("12-month total $1.50bn, last this high in Jul 2026");
    expect(level(null, "2027-07")).toBe("12-month total $1.50bn, 25% below its Jul 2027 peak[c]");
    expect(level(null, "2025-11")).toBe("12-month total $1.50bn, 25% below its Nov 2025 peak");
    expect(level(null, null, "2026-12")).toBe("12-month total $1.50bn, a record back to Dec 2026[c]");
    // A 3-month YoY names a window holding it in either of its windows: Jun–Aug 2026, or Aug–Oct 2027 against a year earlier.
    const growth = (since: string) => growthClause({ pct: 0.2, rank: { kind: "high", since, rankedFrom: null } }, null, [], on);
    expect(growth("2026-08")).toBe("3-month YoY +20.0%, last this high in Aug 2026[c]");
    expect(growth("2027-10")).toBe("3-month YoY +20.0%, last this high in Oct 2027[c]");
    expect(growth("2026-11")).toBe("3-month YoY +20.0%, last this high in Nov 2026");
    // Restated, or a destination it does not land on: the same words, no letter.
    expect(levelClause({ value: 1.5e9, record: false, rankedFrom: null, since: "2026-08", peak: null }, [], recordMarks({ end: "2027-12" }, p.entries, "US").on)).toBe(
      "12-month total $1.50bn, last this high in Aug 2026",
    );
    expect(levelClause({ value: 1.5e9, record: false, rankedFrom: null, since: "2026-08", peak: null })).toBe("12-month total $1.50bn, last this high in Aug 2026");
  });

  it("the payload's figures are the stored ones: the entry stays in every sum", () => {
    const i = periods.indexOf("2026-08");
    const restated = plain.bases.all.series.ROW.skincare!.value[i]!;
    expect(cube.series.ROW.skincare!.value[i]! - restated).toBe(19_000_000);
    expect(cube.series.WORLD.total!.value[i]! - plain.bases.all.series.WORLD.total!.value[i]!).toBe(19_000_000);
    expect(ROW_BASE).toBe(5_000_000);
  });
});

describe("on the chapters main added: the year to date, what each market buys, the market map, the running total", () => {
  const cube = p.bases.all;
  const periods = p.periods;
  const world = entriesOn(p.entries, "all", "total", "WORLD");
  const read = (f: string) => fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty", f), "utf8");

  it("the year-to-date table: World's and Rest of world's rows hold it — the value and every change — never a named destination's", () => {
    const t = ytdTable(cube, periods, p.destinations)!;
    const end = periods[t.window.end];
    expect(windowLetters(world, end, t.window.len)).toEqual(["c"]);
    expect(windowLetters(world, end, t.window.len, 12)).toEqual(["c"]);
    expect(windowLetters(entriesOn(p.entries, "all", "total", "ROW"), end, t.window.len)).toEqual(["c"]);
    for (const r of t.rows.filter((x) => x.key !== "ROW")) expect(windowLetters(entriesOn(p.entries, "all", "total", r.key), end, t.window.len, 12), r.key).toEqual([]);
    // Shown as published: the year to date sums the stored months, the entry with them.
    expect(t.world.ytd.value! - ytdTable(plain.bases.all, plain.periods, plain.destinations)!.world.ytd.value!).toBe(19_000_000);
  });

  it("the running total: a year's Jan-to-month value holds it from its month on; a month by month value only in its month", () => {
    expect(windowLetters(world, "2026-08", 8)).toEqual(["c"]);
    expect(windowLetters(world, "2026-07", 7)).toEqual([]);
    // The running-total YoY a year on: last year's months hold it.
    expect(windowLetters(world, "2027-09", 9, 12)).toEqual(["c"]);
    expect(windowLetters(world, "2026-09", 1)).toEqual([]);
  });

  it("each view that holds it is handed the entries, and a mix view says once that its shares are of a World that holds it", () => {
    const panel = read("ExportsPanel.tsx");
    for (const v of ["ExportsSeasonal", "ExportsYtd", "ExportsMix", "ExportsMarketMap"]) expect(panel, v).toMatch(new RegExp(`<${v} [^>]*entries=\\{(entries|worldEntries)\\}`));
    expect(read("ExportsMix.tsx")).toMatch(/is against a World mix that holds <b[^>]*>\{e\.letter\}<\/b>, listed at the top of the tab\./);
    // Mix shift's cards print a share and its change against the 12 months a year earlier: the line names both, as the year-to-date one does.
    expect(read("ExportsMixShift.tsx")).toMatch(/Every share, and every change in share, over 12 months that include \{monthLabel\(e\.period\)\} is of a World total that holds <b[^>]*>\{e\.letter\}<\/b>, listed at the top of the tab\./);
    // The year-to-date line names which figures read a World total holding it (ytdWorldReads), from both windows.
    expect(read("ExportsYtd.tsx")).toMatch(/const inWorld = ytdWorldReads\(entries, cube\.key, end, t\.window\.len\);/);
    expect(read("ExportsYtd.tsx")).toMatch(/here is read against a World total that holds <b[^>]*>\{e\.letter\}<\/b>, listed at the top of the tab\./);
    // World mix shows only its own 12 months (no arrow): lettered on them alone; the once-line reads both windows.
    expect(read("ExportsMix.tsx")).toMatch(/const worldLetters = windowLetters\(entriesOn\(entries, cube\.key, "total", "WORLD"\), periods\[end\], 12\);/);
    expect(read("ExportsMix.tsx")).toMatch(/const inWorld = entries\.filter\(\(e\) => lettersOf\("WORLD"\)\.includes\(e\.letter\)\);/);
  });

  it("the year-to-date line today: World's Jan–Aug 2026 holds it, Jan–Aug 2025 does not — shares and share changes, not contributions", () => {
    const t = ytdTable(cube, periods, p.destinations)!;
    expect(ytdWorldReads(p.entries, "all", periods[t.window.end], t.window.len).map((x) => [x.e.letter, x.read])).toEqual([["c", ["share of World", "share change"]]]);
    expect(ytdWorldReads(plain.entries, "all", periods[t.window.end], t.window.len)).toEqual([]);
  });
});

describe("a year on: only the earlier window holds it", () => {
  const at = (to: Period, now: string) => {
    const q = buildTradePayload({ cells: cellsWith(20_000_000, 50_000, to), runs: [], now: new Date(now), keyConfigured: true, source: "banked", windowMonths: 132, since: "2024-01" });
    return { q, world: entriesOn(q.entries, "all", "total", "WORLD"), row: entriesOn(q.entries, "all", "total", "ROW") };
  };
  const read = (f: string) => fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty", f), "utf8");

  it("the headline tiles at Aug 2027: the month a year earlier and last year's quarter so far, which the tiles print, carry c", () => {
    const { q, world } = at("2027-08", "2027-09-20T00:00:00Z");
    const h = headline(q.bases.all.series.WORLD.total!, q.periods, "usd")!;
    expect([h.period, h.qtd.months]).toEqual(["2027-08", 2]);
    // "against $X in Aug 2026" and "vs $Y in Jul–Aug 2026" hold it; Aug 2027 and Jul–Aug 2027 do not.
    expect(headlineMarks(h, world)).toMatchObject({ value: [], yoy: ["c"], yoyPrior: ["c"], qtd: ["c"], qtdValue: [], qtdPrior: ["c"] });
    const panel = read("ExportsPanel.tsx");
    expect(panel).toMatch(/against \{formatMeasure\(h\.yoy\.prior, measure\)\}\n\s+\{mk\(m\.yoyPrior\)\} in \{priorYear\}/);
    expect(panel).toMatch(/\{mk\(m\.qtdValue\)\} vs \{formatMeasure\(h\.qtd\.prior, measure\)\}\n\s+\{mk\(m\.qtdPrior\)\} in \{qtd\.priorRange\}/);
  });

  it("the MoM band a year on: an end that is Aug 2026's MoM, or Sep 2026's (on Aug 2026), carries c — each end by its own months", () => {
    // Aug 2027: Aug's MoM in 2024–2026; Aug 2026's, lifted by the entry, is the top end.
    const aug = at("2027-08", "2027-09-20T00:00:00Z");
    const ha = headline(aug.q.bases.all.series.WORLD.total!, aug.q.periods, "usd")!;
    expect(ha.momBand).toMatchObject({ n: 3, maxAt: "2026-08" });
    expect(headlineMarks(ha, aug.world)).toMatchObject({ bandMax: ["c"], bandMin: [] });
    // Sep 2027: Sep 2026's MoM is on the lifted Aug 2026, so it is the bottom end.
    const sep = at("2027-09", "2027-10-20T00:00:00Z");
    const hs = headline(sep.q.bases.all.series.WORLD.total!, sep.q.periods, "usd")!;
    expect(hs.momBand).toMatchObject({ n: 3, minAt: "2026-09" });
    expect(headlineMarks(hs, sep.world)).toMatchObject({ bandMin: ["c"], bandMax: [] });
    // Every number as without it: the band is the same figures either way, only lettered.
    const panel = read("ExportsPanel.tsx");
    expect(panel).toMatch(/<MomBand band=\{h\.momBand\} period=\{h\.period\} marks=\{\{ min: m\.bandMin, max: m\.bandMax \}\} entries=\{entries\} \/>/);
  });

  it("the Overview's year to date: Rest of world's pp beside the named three carries its own letters, as the table's row does", () => {
    const { q, row } = at("2027-09", "2027-10-20T00:00:00Z");
    const t = ytdTable(q.bases.all, q.periods, q.destinations)!;
    const end = q.periods[t.window.end];
    // Its Jan–Sep 2026 holds Aug 2026: the same letter the table's Rest of world contribution carries.
    expect(windowLetters(row, end, t.window.len, 12)).toEqual(["c"]);
    expect(windowLetters(row, "2026-09", 9, 12)).toEqual(["c"]);
    const panel = read("OverviewPanel.tsx");
    expect(panel).toMatch(/const \{ top, residual \} = ytdAddedMost\(t\);/);
    expect(panel).toMatch(/const residualMarks = \[\.\.\.new Set\(\[\.\.\.windowLetters\(entriesOn\(data\.entries, "all", "total", "ROW"\), wEnd, t\.window\.len, 12\), \.\.\.contribution\]\)\]\.sort\(\);/);
    // Its gloss is given once on the tile (the breadth line, the Limit): here it is "(Rest of world +6.5pp)".
    expect(panel).toMatch(/\(Rest of world <span className="num">\{formatPp\(residual\.contribution\)\}<\/span>\n\s+<Mark letters=\{residualMarks\} entries=\{entries\} \/>\)/);
    expect(panel).not.toMatch(/\(Rest of world, a residual of many countries, <span/);
    expect(panel).toMatch(/· named destinations that added most:\{" "\}/);
    // The tile lists what the bracket letters.
    expect(panel).toMatch(/\.\.\.\(ytd\?\.residual \? ytd\.residualMarks : \[\]\)/);
  });

  it("what each market buys at Aug 2027: World mix carries no c, Rest of world's row and the once-line still do", () => {
    const { q, world, row } = at("2027-08", "2027-09-20T00:00:00Z");
    expect(q.entries.map((e) => e.letter)).toEqual(["c"]);
    const end = q.periods[lastShown(q.bases.all.series.WORLD.total!)];
    expect(end).toBe("2027-08");
    // World mix: its 12 months to Aug 2027 (Sep 2026 on) do not hold Aug 2026.
    expect(windowLetters(world, end, 12)).toEqual([]);
    // The once-line and Rest of world's row: their arrows read the 12 months to Aug 2026, which do.
    expect(windowLetters(world, end, 12, 12)).toEqual(["c"]);
    expect(windowLetters(row, end, 12, 12)).toEqual(["c"]);
  });

  it("the year to date at Sep 2027: World's value carries no c, its YoY does, and the line names share changes and contributions", () => {
    const { q, world } = at("2027-09", "2027-10-20T00:00:00Z");
    const t = ytdTable(q.bases.all, q.periods, q.destinations)!;
    const end = q.periods[t.window.end];
    expect([end, t.window.len]).toEqual(["2027-09", 9]);
    expect(windowLetters(world, end, t.window.len)).toEqual([]);
    expect(windowLetters(world, end, t.window.len, 12)).toEqual(["c"]);
    expect(ytdWorldReads(q.entries, "all", end, t.window.len).map((x) => [x.e.letter, x.read])).toEqual([["c", ["share change", "contribution"]]]);
  });

  it("the year to date at Sep 2027: last year's value — its column and the lede's 'against' — carries c on World and Rest of world only", () => {
    const { q, world, row } = at("2027-09", "2027-10-20T00:00:00Z");
    const t = ytdTable(q.bases.all, q.periods, q.destinations)!;
    const prior = addMonths(q.periods[t.window.end], -12);
    expect(prior).toBe("2026-09");
    expect(windowLetters(world, prior, t.window.len)).toEqual(["c"]);
    expect(windowLetters(row, prior, t.window.len)).toEqual(["c"]);
    for (const r of t.rows.filter((x) => x.key !== "ROW")) expect(windowLetters(entriesOn(q.entries, "all", "total", r.key), prior, t.window.len), r.key).toEqual([]);
    const ytd = read("ExportsYtd.tsx");
    expect(ytd).toMatch(/prior: windowLetters\(on, priorEnd, t\.window\.len\)/);
    expect(ytd).toMatch(/<Mark letters=\{worldMarks\.prior\} entries=\{entries\} \/> in \{span\}/);
    expect(ytd).toMatch(/<Mark letters=\{marks\.prior\} entries=\{entries\} \/>/);
  });

  it("the Overview's YTD 'added most' at Sep 2027: each pp is of World's Jan–Sep 2026, which holds c, so each carries it", () => {
    const panel = read("OverviewPanel.tsx");
    // The same rule as the table's once-line (ytdWorldReads); the tile lists what its lines letter.
    expect(panel).toMatch(/const contribution = ytdWorldReads\(data\.entries, "all", wEnd, t\.window\.len\)\n\s+\.filter\(\(x\) => x\.read\.includes\("contribution"\)\)/);
    expect(panel).toMatch(/\{formatPp\(r\.contribution\)\}<\/span>\n\s+<Mark letters=\{contribution\} entries=\{entries\} \/>/);
    expect(panel).toMatch(/<YtdLines read=\{ytd\} entries=\{tileEntries\} \/>/);
  });

  it("Who added it at Aug 2027: every pp is of World's Jun–Aug 2026, which holds c — the named destination's carries it in the sentences, the card says so once", () => {
    // Every destination up a fifth in Jun–Aug 2027, so World rose and a destination is named.
    const grown = syntheticCells("2024-01", "2027-08", { region: { US: 3.0 } as never, month: { "2027-06": 1.2, "2027-07": 1.2, "2027-08": 1.2 } }).map((x) =>
      x.partner === WORLD && x.period === C.period && x.hs10 === "3304991000" ? { ...x, value: x.value + 20_000_000, qty: x.qty + 50_000, first: x.first + 20_000_000 } : x,
    );
    const q = buildTradePayload({ cells: grown, runs: [], now: new Date("2027-09-20T00:00:00Z"), keyConfigured: true, source: "banked", windowMonths: 132, since: "2024-01" });
    const cube = q.bases.all;
    const end = q.periods.indexOf("2027-08");
    const c = contributions(cube, q.periods, end, 3);
    expect(c.largest?.key).toBe("EU27");
    const m = contributionMarks(c, q.entries, "all", "total");
    // The ticks (Jun–Aug 2026 against Jun–Aug 2025): Rest of world's holds c, which its row already carries; World's Jun–Aug 2025 does not.
    expect(m).toEqual({ world: ["c"], residual: ["c"], largest: ["c"], base: ["c"], ghostResidual: ["c"], ghostBase: [] });
    expect(lettersBeyond(m.ghostResidual, m.residual)).toEqual([]);
    const b = breadthAt(cube, q.periods, end);
    const t = breadthText(b, c, m)!;
    expect(t.text).toMatch(/The named destination contributing most was the EU-27, \+\d+\.\dpp\[c\] of World's [+−]\d+\.\d%\[c\]\.$/);
    expect(strip(t.text)).toBe(breadthText(b, c)!.text);
    // Over 12 months the year-earlier window (Sep 2025–Aug 2026) holds it too; over 3 months to Nov 2027 it would not.
    expect(contributionMarks(contributions(cube, q.periods, end, 12), q.entries, "all", "total").base).toEqual(["c"]);
    expect(windowLetters(entriesOn(q.entries, "all", "total", "WORLD"), addMonths("2027-11", -12), 3)).toEqual([]);
    // The card: the named bar keeps only its own series' letters (none); one line under the bars says what their base holds.
    expect(lettersBeyond(m.largest, m.base)).toEqual([]);
    const card = read("ExportsBreadth.tsx");
    expect(card).toMatch(/key === c\.largest\?\.key && marks \? lettersBeyond\(marks\.largest, marks\.base\)/);
    expect(card).toMatch(/Every bar here is pp of a World year-earlier window that holds <b[^>]*>\{e\.letter\}<\/b>, listed at the top of the tab\./);
    // The Overview's breadth line: the same letter on the same figure; every number as without it.
    const d = demandRead(cube, q.periods, q.destinations, q.entries)!;
    expect(breadthLine(d)).toMatch(/; the named destination contributing most: the EU-27, \+\d+\.\dpp\[c\] of World's [+−]\d+\.\d%\[c\]/);
    expect(strip(breadthLine(d))).toBe(breadthLine(demandRead(cube, q.periods, q.destinations)!));
    expect(d.marks!.entries.map((e) => e.letter)).toEqual(["c"]);
  });

  it("Who added it at Aug 2028: no bar holds c, the ticks do — Rest of world's tick cell and tooltip carry it, and one line says every tick is pp of a World holding it", () => {
    const { q } = at("2028-08", "2028-09-20T00:00:00Z");
    expect(q.entries.map((e) => e.letter)).toEqual(["c"]);
    const cube = q.bases.all;
    const end = q.periods.indexOf("2028-08");
    for (const len of [3, 12] as const) {
      const c = contributions(cube, q.periods, end, len);
      // The tick is drawn: the same reading a year earlier exists.
      expect(c.ghost.RESIDUAL, `${len}`).not.toBeNull();
      const m = contributionMarks(c, q.entries, "all", "total");
      // The bars read the windows to Aug 2028 and Aug 2027 (World's year-earlier one): none holds Aug 2026.
      expect([m.world, m.residual, m.base], `${len}`).toEqual([[], [], []]);
      // The ticks read the windows to Aug 2027 and Aug 2026 (World's two years earlier): both hold it.
      expect([m.ghostResidual, m.ghostBase], `${len}`).toEqual([["c"], ["c"]]);
      expect(lettersBeyond(m.ghostResidual, m.residual)).toEqual(["c"]);
    }
    // Over 3 months to Nov 2028 the ticks' windows (Sep–Nov 2027 and 2026) are past it.
    const nov = contributionMarks({ period: "2028-11", len: 3, largest: null }, q.entries, "all", "total");
    expect([nov.ghostResidual, nov.ghostBase]).toEqual([[], []]);
    const card = read("ExportsBreadth.tsx");
    expect(card).toMatch(/return key === RESIDUAL && marks \? lettersBeyond\(marks\.ghostResidual, marks\.residual\) : undefined;/);
    expect(card).toMatch(/\{formatPp\(c\.ghost\[s\.key\] \?\? null, 2\)\}\n\s+\{c\.ghost\[s\.key\] != null && <Mark letters=\{ghostLetters\(marks, s\.key\)\} entries=\{entries\} \/>\}/);
    expect(card).toMatch(/; the same months a year earlier \$\{formatPp\(ghost, 2\)\}\$\{plainMarks\(markText\(ghostLetters\)\)\}/);
    expect(card).toMatch(/const inGhostBase = entries\.filter\(\(e\) => marks\?\.ghostBase\.includes\(e\.letter\) && !marks\.base\.includes\(e\.letter\)\);/);
    expect(card).toMatch(/Every tick for the same months a year earlier is pp of a World window two years earlier that holds <b[^>]*>\{e\.letter\}<\/b>, listed at the top of the tab\./);
  });

  it("the Overview's record line two years on letters a benchmark month it names, as the Exports lede does, and the tile lists it", () => {
    // Readings to Aug 2028 naming Aug 2026: 24 months back, past the tile's own list (DEMAND_MONTHS).
    const records: TradeRecords = {
      from: "2002-01",
      firstYear: 2002,
      end: "2028-08",
      world: { key: "WORLD", label: "World", level: { value: 1e10, record: false, rankedFrom: null, since: "2026-08", peak: null }, growth: null, run: null },
      destinations: [],
      atRecord: null,
      largest: null,
    } as TradeRecords;
    const own = p.entries.filter((e) => windowLetters([e], "2028-08", DEMAND_MONTHS).length > 0);
    expect(own).toEqual([]);
    const line = demandRecordLine(records, { lede: { period: "2028-08" } } as never, p.entries)!;
    expect(line).toBe("Since 2002, to Aug 2028: World 12-month total $10.00bn, last this high in Aug 2026[c].");
    expect(lettersIn(line)).toEqual(["c"]);
    expect(demandEntries(p.entries, own, lettersIn(line)).map((e) => e.letter)).toEqual(["c"]);
    // Restated, no letter and nothing listed; a reading to another month than the tile's, no line.
    expect(demandRecordLine(records, { lede: { period: "2028-08" } } as never, plain.entries)).toBe("Since 2002, to Aug 2028: World 12-month total $10.00bn, last this high in Aug 2026.");
    expect(demandEntries(plain.entries, [], lettersIn(null))).toEqual([]);
    expect(demandRecordLine(records, { lede: { period: "2028-07" } } as never, p.entries)).toBeNull();
    const panel = read("OverviewPanel.tsx");
    expect(panel).toMatch(/demandRecordLine\(records\.data \?\? null, demand, tradeData\.entries\)/);
    expect(panel).toMatch(/<EntryList entries=\{tileEntries\}/);
  });

  it("what each market buys: a Rest of world cell's tooltip carries the row's letters after its name, as a bar's does", () => {
    expect(read("ExportsMix.tsx")).toMatch(/title=\{`\$\{r\.label\}\$\{plainMarks\(markText\(lettersOf\(r\.key\)\)\)\} · \$\{label\(c\.bucket\)\}`\}/);
  });
});

describe("in the long run: the lede while its year is in progress, then where a and b are", () => {
  const longRun = (cells: TradeCell[]) => buildLongRunPayload({ cells, runs: [], now: new Date("2027-10-05T00:00:00Z"), keyConfigured: true, source: "banked" });
  const at = (to: Period, restated = false) => {
    const lr = longRun(restated ? cellsWith(1_000_000, 100_000, to) : cellsWith(20_000_000, 50_000, to));
    const view = longRunView(lr, "all")!;
    return { lr, view, notes: longRunNotes(lr, view.periods) };
  };

  it("while 2026 is in progress, no chart reaches it: the lede letters it (ExportsLongRun ytdMarks), no note is on the axis", () => {
    const { lr, view, notes } = at("2026-08");
    expect(lr.entries.map((e) => e.letter)).toEqual(["c"]);
    expect(view.periods.at(-1)).toBe("2026-08");
    expect(notes).toEqual([]);
    expect(windowLetters(entriesOn(lr.entries, "all", "total", "WORLD"), "2026-08", 8)).toEqual(["c"]);
  });

  it("once 2026 is complete: over 2026 and on its YoY in the World chart, once on each series holding it — never on a named destination", () => {
    const { view, notes } = at("2026-12");
    expect(view.periods.at(-1)).toBe("2026-12");
    // One note per line, each letter once on a series: the World total holds both lines.
    expect(notes.map((n) => n.hs10)).toEqual(["3304991000", "3304999000"]);
    expect(notesFor(notes, "all", "total", "WORLD").map((n) => n.letter)).toEqual(["c"]);
    expect(notesFor(notes, "all", "skincare", "WORLD").map((n) => n.letter)).toEqual(["c"]);
    expect(notesFor(notes, "all", "functional", "WORLD").map((n) => n.letter)).toEqual(["c"]);
    expect(notesFor(notes, "all", "makeup", "WORLD")).toEqual([]);
    expect(notesFor(notes, "all", "total", "ROW").map((n) => n.letter)).toEqual(["c"]);
    expect(notesFor(notes, "all", "total", "US")).toEqual([]);
    expect(notesFor(notes, "hs3304", "total", "WORLD").map((n) => n.letter)).toEqual(["c"]);
    // Its words are the Monthly view's: Rest of world's own figures, naming Canada.
    expect(notesFor(notes, "all", "total", "WORLD")[0].text).toMatch(/^Aug 2026: Skin-care preparations \(3304991000\) and Functional & sun care \(3304999000\) to Canada, inside Rest of world\./);
    const landed = notesFor(notes, "all", "total", "WORLD");
    const pts = chartPoints(view.basis.world.total!, view.periods, "annual", "usd");
    expect(pts.map((x) => x.key)).toEqual(["2024", "2025", "2026"]);
    expect(pointMarks(pts[2], view.periods, landed)).toMatchObject({ value: ["c"], yoy: ["c"] });
    expect(pointMarks(pts[1], view.periods, landed)).toMatchObject({ value: [], yoy: [] });
    // Every card is a share of a World that holds it: said once under each mix header.
    expect(mixEntriesLine(landed)).toBe("Shares in 2026 (c) are of a World total that holds a single-month entry, listed under World exports by year.");
  });

  it("in the growth table: a cell whose start or end year holds it, and the latest year's value and share", () => {
    const { view, notes, lr } = at("2026-12");
    const t = growthTable(view.basis, view.periods, lr.destinations)!;
    expect(t.latest).toBe(2026);
    expect(t.spans).toEqual([[2024, 2026]]);
    for (const r of t.rows) {
      const on = notesFor(notes, "all", r.bucket, r.dest);
      const holds = (r.dest === "WORLD" && ["total", "skincare", "functional"].includes(r.bucket)) || r.dest === "ROW";
      expect(yearLetters(on, [2024, 2026])).toEqual(holds ? ["c"] : []);
      expect(yearLetters(on, [t.latest])).toEqual(holds ? ["c"] : []);
    }
    // A span between two other years holds nothing.
    expect(yearLetters(notesFor(notes, "all", "total", "WORLD"), [2024, 2025])).toEqual([]);
  });

  it("a year on, World exports by year lists it and the lede's change carries it without listing it twice", () => {
    const { view, notes, lr } = at("2027-08");
    const landed = notesFor(notes, "all", "total", "WORLD");
    expect(landed.map((n) => n.letter)).toEqual(["c"]);
    const inWorld = entriesOn(lr.entries, "all", "total", "WORLD");
    // Jan–Aug 2027 against Jan–Aug 2026: the change's earlier months hold it.
    expect(windowLetters(inWorld, "2027-08", 8)).toEqual([]);
    expect(windowLetters(inWorld, "2027-08", 8, 12)).toEqual(["c"]);
    expect(ledeEntries(inWorld, landed)).toEqual([]);
    expect(ledeEntries(inWorld, [])).toHaveLength(1);
    const pts = chartPoints(view.basis.world.total!, view.periods, "annual", "usd");
    expect(pts.at(-1)!.key).toBe("2026");
  });

  it("restated, it goes from the long run too; and the stored figures stay in every year", () => {
    const entered = at("2026-12");
    const restated = at("2026-12", true);
    expect(restated.lr.entries).toEqual([]);
    expect(restated.notes).toEqual([]);
    const y = (x: typeof entered) => yearValue(x.view.basis.world.total!, x.view.periods, 2026).value!;
    expect(y(entered) - y(restated)).toBe(19_000_000);
  });
});

describe("what a letter says it is", () => {
  const read = (f: string) => fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty", f), "utf8");

  it("the list names the kind before the words; a screen reader hears the letter as an entry", () => {
    const marks = read("EntryMarks.tsx");
    // In the dim ink throughout: the faint ink is under 4.5:1 on the panel.
    expect(marks).toMatch(/<\/b>\n\s+Single-month entry\. \{e\.text\} Shown as published\.\n/);
    expect(marks.slice(marks.indexOf("export function EntryList"))).not.toMatch(/text-text-faint/);
    expect(marks).toMatch(/<span aria-hidden>\{letters\.join\(","\)\}<\/span>/);
    expect(marks).toMatch(/<span className="sr-only">\{` \(single-month entr\$\{letters\.length === 1 \? "y" : "ies"\} \$\{letters\.join\(", "\)\}\)`\}<\/span>/);
  });

  it("the Monthly legends say the letter is lower case — the view's charts flag a calendar shift with an amber capital C", () => {
    expect(read("ExportsSeriesChart.tsx")).toMatch(/\{lettered\.join\(", "\)\} \(lower case\) after a figure: a single-month entr/);
    expect(read("ExportsGrid.tsx")).toMatch(/\{gridLetters\.join\(", "\)\} \(lower case\) in a cell: a single-month entry its value or YoY holds, listed at the top of the tab/);
  });
});
