import { describe, expect, it } from "vitest";
import { buildTradePayload, indexCells, residualEntries } from "../trade";
import { ENTRY_PRIOR_MONTHS, ENTRY_SIGNATURE, MARK_SPLIT, RESIDUAL_ENTRIES, entriesOn, entryLands, lettersBeyond, markText, windowLetters } from "../tradeNotes";
import { chartPoints, headline, headlineMarks, pointMarks } from "../tradeView";
import { breadthAt, contributionMarks, contributions } from "../tradeBreadth";
import { breadthText, contributionsFooter, unitValueText } from "../signalsText";
import { unitValueSplit } from "../tradeBreadth";
import { demandRead } from "../overview";
import { breadthLine, demandText, exportsChangeLines } from "../overviewText";
import { growthClause, levelClause, recordMarks } from "../tradeRecords";
import { WORLD } from "../tradeRegions";
import type { TradeCell } from "../tradeTypes";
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
function cellsWith(extra: number, kg: number): TradeCell[] {
  return syntheticCells("2024-01", "2026-08", { region: { US: 3.0 } as never }).map((c) =>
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
    expect(C.source).toMatch(/found in a read-only read of 11 Oct 2026/);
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
    expect(m).toEqual({ value: ["c"], mom: ["c"], yoy: ["c"], yoy3: ["c"], qtd: ["c"], ytdValue: ["c"], ytd: ["c"], t12mValue: ["c"], t12m: ["c"] });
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

  it("on the record line: the World 12-month total and 3-month YoY that hold it — no window skipped for it", () => {
    const r = { end: "2026-08" };
    expect(recordMarks(r, p.entries, "WORLD")).toEqual({ level: ["c"], growth: ["c"] });
    expect(recordMarks(r, p.entries, "ROW")).toEqual({ level: ["c"], growth: ["c"] });
    expect(recordMarks(r, p.entries, "US")).toEqual({ level: [], growth: [] });
    // A year on: the 12 months to Jul 2027 still hold it; the 3-month YoYs to Aug–Oct 2027 hold it in their year-earlier window.
    expect(recordMarks({ end: "2027-07" }, p.entries, "WORLD")).toEqual({ level: ["c"], growth: [] });
    expect(recordMarks({ end: "2027-08" }, p.entries, "WORLD")).toEqual({ level: [], growth: ["c"] });
    expect(recordMarks({ end: "2027-10" }, p.entries, "WORLD")).toEqual({ level: [], growth: ["c"] });
    expect(recordMarks({ end: "2027-11" }, p.entries, "WORLD")).toEqual({ level: [], growth: [] });
    expect(levelClause({ value: 13.71e9, record: true, rankedFrom: null, since: null, peak: null }, ["c"])).toBe("12-month total $13.71bn[c], a record");
    expect(growthClause({ pct: 0.433, rank: null } as never, { months: 39, from: "2023-06" }, ["c"])).toBe("3-month YoY[c] above zero for 39 months in a row");
  });

  it("the payload's figures are the stored ones: the entry stays in every sum", () => {
    const i = periods.indexOf("2026-08");
    const restated = plain.bases.all.series.ROW.skincare!.value[i]!;
    expect(cube.series.ROW.skincare!.value[i]! - restated).toBe(19_000_000);
    expect(cube.series.WORLD.total!.value[i]! - plain.bases.all.series.WORLD.total!.value[i]!).toBe(19_000_000);
    expect(ROW_BASE).toBe(5_000_000);
  });
});
