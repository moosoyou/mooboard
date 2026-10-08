import { describe, expect, it } from "vitest";
import { lineReport, yearRuns } from "../tradeLineReport";
import { ALL_TRADE_LINES, DEVICE_LINE, type HsLine } from "../tradeCodes";
import { periodRange, type Period } from "../tradePeriods";
import type { TradeCell } from "../tradeTypes";

/**
 * The backfill's line report: the guard against a mistyped or not-in-force
 * code, whose empty answers the writer banks exactly like real zeros.
 */
const cell = (hs10: string, period: Period, value: number, partner = "WORLD"): TradeCell => ({ partner, hs10, period, value, qty: value, first: value, vintages: 1 });

describe("the line report", () => {
  it("prints each line's first and last month with World exports, ignoring other partners", () => {
    const line: HsLine = { hs10: "3304991000", titleKo: "x", titleEn: "Skin-care preparations" };
    const cells = [
      ...periodRange("2002-01", "2003-12").map((p) => cell(line.hs10, p, p === "2002-01" || p === "2003-12" ? 0 : 5)),
      cell(line.hs10, "2001-06", 9, "US"),
    ];
    const r = lineReport(cells, [line]);
    expect(r.oldest).toBe("2002-01");
    expect(r.newest).toBe("2003-12");
    expect(r.rows[0]).toMatchObject({ first: "2002-02", last: "2003-11", zeroYears: [], flags: [] });
  });

  it("flags a whole year of banked zeros — the shape of a code that was not in force", () => {
    const line: HsLine = { hs10: "3307909000", titleKo: "x", titleEn: "Other" };
    const cells = periodRange("2002-01", "2006-12").map((p) => cell(line.hs10, p, p < "2004-01" || p.startsWith("2005") ? 0 : 7));
    const r = lineReport(cells, [line]).rows[0];
    expect(r.zeroYears).toEqual([2002, 2003, 2005]);
    expect(r.flags.join(" ")).toMatch(/no World exports in 2002–2003, 2005/);
  });

  it("flags a code with no exports at all", () => {
    const line: HsLine = { hs10: "3304990000", titleKo: "x", titleEn: "Not a code" };
    const r = lineReport(periodRange("2002-01", "2002-12").map((p) => cell(line.hs10, p, 0)), [line]).rows[0];
    expect(r.first).toBeNull();
    expect(r.flags.join(" ")).toMatch(/mistyped or not-in-force/);
  });

  it("does not judge a line on a year it existed for only in part, nor on a year not banked in full", () => {
    const late: HsLine = { hs10: "3307904000", titleKo: "x", titleEn: "Sheet masks", since: "2019-10" };
    const cells = [
      ...periodRange("2019-10", "2020-12").map((p) => cell(late.hs10, p, p < "2020-01" ? 0 : 3)),
      // 2021 banked for eleven months only, all zero.
      ...periodRange("2021-01", "2021-11").map((p) => cell(late.hs10, p, 0)),
    ];
    const r = lineReport(cells, [late]).rows[0];
    expect(r.zeroYears).toEqual([]);
    expect(r.flags).toEqual([]);
  });

  it("covers every declared line, the device line included", () => {
    const r = lineReport([], ALL_TRADE_LINES);
    expect(r.rows.map((x) => x.hs10)).toEqual(ALL_TRADE_LINES.map((l) => l.hs10));
    expect(r.rows.find((x) => x.hs10 === DEVICE_LINE.hs10)!.since).toBe("2007-01");
  });

  it("writes years as runs", () => {
    expect(yearRuns([2002, 2003, 2004, 2009, 2011, 2012])).toBe("2002–2004, 2009, 2011–2012");
    expect(yearRuns([])).toBe("");
  });
});
