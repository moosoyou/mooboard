import { describe, expect, it } from "vitest";
import { bankAnswer, cellKey, planQueries, queryGroups, queryKey, showsMonth, windows, type LatestMap, type PlannedQuery } from "../tradePlan";
import { ALL_TRADE_CODES, DEVICE_LINE, LONG_RUN_FROM } from "../tradeCodes";
import { periodRange } from "../tradePeriods";
import { NAMED_PARTNERS, WORLD } from "../tradeRegions";

describe("windows", () => {
  it("cuts a range into ≤ 12-month windows, newest first", () => {
    expect(windows("2025-08", "2026-08", 12)).toEqual([
      ["2025-09", "2026-08"],
      ["2025-08", "2025-08"],
    ]);
    expect(windows("2026-08", "2026-08", 12)).toEqual([["2026-08", "2026-08"]]);
    expect(windows("2016-09", "2026-08", 12)).toHaveLength(10);
    expect(windows("2016-09", "2026-08", 12).at(-1)).toEqual(["2016-09", "2017-08"]);
  });
});

describe("query groups", () => {
  it("asks for every line at 10 digits in exact mode", () => {
    const g = queryGroups(ALL_TRADE_CODES, "exact");
    expect(g).toHaveLength(34);
    expect(g.every((x) => x.codes.length === 1 && x.hsSgn === x.codes[0])).toBe(true);
  });

  it("asks per heading in heading mode, but never pulls the whole of 8543 for one line", () => {
    const g = queryGroups(ALL_TRADE_CODES, "heading");
    expect(g.map((x) => x.hsSgn).sort()).toEqual(["3303", "3304", "3305", "3307", "3401", "8543702020"]);
    expect(g.find((x) => x.hsSgn === "3304")!.codes).toHaveLength(12);
    expect(g.flatMap((x) => x.codes).sort()).toEqual([...ALL_TRADE_CODES].sort());
  });
});

describe("planning", () => {
  const base = { codes: ["3304991000", "3307904000"], mode: "exact" as const, maxWindowMonths: 12 };

  it("refresh: re-reads the whole trailing window for a partner-line lacking the target month, keeping priority order, each line's oldest window first", () => {
    const have = new Set(periodRange("2025-08", "2026-08").map((per) => cellKey("WORLD", "3304991000", per)));
    const plan = planQueries({
      ...base, partners: ["WORLD", "US"], from: "2025-08", to: "2026-08", strategy: "refresh",
      has: (p, c, per) => have.has(cellKey(p, c, per)),
    });
    expect(plan.map(queryKey)).toEqual([
      "WORLD:3307904000:2025-08..2025-08",
      "WORLD:3307904000:2025-09..2026-08",
      "US:3304991000:2025-08..2025-08",
      "US:3304991000:2025-09..2026-08",
      "US:3307904000:2025-08..2025-08",
      "US:3307904000:2025-09..2026-08",
    ]);
  });

  it("refresh: a run cut anywhere never leaves a line's new month banked over an unread oldest month — the next run re-reads it", () => {
    // Last cycle's store: 2025-07..2026-07 for every partner and line. Aug is out; run 1 takes the
    // first `cut` queries of its plan and stops (the admission budget), run 2 plans from what is banked.
    const partners = ["WORLD", "US", "JP"];
    const codes = base.codes;
    const p = { ...base, partners, codes, from: "2025-08", to: "2026-08", strategy: "refresh" as const };
    const plan1 = planQueries({ ...p, has: (_p, _c, per) => per <= "2026-07" });
    expect(plan1).toHaveLength(partners.length * codes.length * 2);
    for (let cut = 0; cut <= plan1.length; cut++) {
      const read1 = plan1.slice(0, cut);
      const banked = new Set(read1.flatMap((q) => q.codes.flatMap((c) => periodRange(q.from, q.to).map((per) => cellKey(q.partner, c, per)))));
      const plan2 = planQueries({ ...p, has: (pa, c, per) => per <= "2026-07" || banked.has(cellKey(pa, c, per)) });
      const read = [...read1, ...plan2];
      for (const partner of partners) {
        for (const c of codes) {
          const hasNew = read.some((q) => q.partner === partner && q.codes.includes(c) && q.to === "2026-08");
          const oldest = read.some((q) => q.partner === partner && q.codes.includes(c) && q.from === "2025-08");
          expect(hasNew, `${partner} ${c} cut ${cut}`).toBe(true);
          expect(oldest, `${partner} ${c} cut ${cut}`).toBe(true);
        }
      }
      // Only the order changed: run 2 asks for nothing run 1 had already taken in full for a line.
      expect(plan2.length).toBeLessThanOrEqual(plan1.length);
    }
  });

  it("fill: keeps each line's newest window first, for the recent end", () => {
    const plan = planQueries({ ...base, codes: ["3304991000"], partners: ["US"], from: "2024-08", to: "2026-08", strategy: "fill", has: () => false });
    expect(plan.map(queryKey)).toEqual(["US:3304991000:2025-09..2026-08", "US:3304991000:2024-09..2025-08", "US:3304991000:2024-08..2024-08"]);
  });

  it("refresh: a group holding every month but the target re-reads the older window too — the re-statement lands", () => {
    // Everything through Jul is banked; only Aug is new. The one-month window
    // (Aug 2025) has no hole, and is re-read anyway: the refresh re-reads the trailing
    // year so that any restatement KCS has made since lands as a new vintage.
    const have = new Set(periodRange("2025-08", "2026-07").map((per) => cellKey("US", "3304991000", per)));
    const plan = planQueries({
      ...base, codes: ["3304991000"], partners: ["US"], from: "2025-08", to: "2026-08", strategy: "refresh",
      has: (p, c, per) => have.has(cellKey(p, c, per)),
    });
    expect(plan.map(queryKey)).toEqual(["US:3304991000:2025-08..2025-08", "US:3304991000:2025-09..2026-08"]);
    // The backfill's fill rule alone would ask only for the window with the hole.
    const fill = planQueries({
      ...base, codes: ["3304991000"], partners: ["US"], from: "2025-08", to: "2026-08", strategy: "fill",
      has: (p, c, per) => have.has(cellKey(p, c, per)),
    });
    expect(fill.map(queryKey)).toEqual(["US:3304991000:2025-09..2026-08"]);
  });

  it("refresh: re-asks for a window with a hole even after the target month is in", () => {
    // The run that took in Aug banked the newest window but failed the older
    // one; the group is no longer missing Aug, and the hole must still close.
    const have = new Set(periodRange("2025-09", "2026-08").map((per) => cellKey("US", "3304991000", per)));
    const plan = planQueries({
      ...base, codes: ["3304991000"], partners: ["US"], from: "2025-08", to: "2026-08", strategy: "refresh",
      has: (p, c, per) => have.has(cellKey(p, c, per)),
    });
    expect(plan.map(queryKey)).toEqual(["US:3304991000:2025-08..2025-08"]);
  });

  it("refresh: nothing is due once the target month is banked everywhere", () => {
    const plan = planQueries({ ...base, partners: ["WORLD", "US"], from: "2025-08", to: "2026-08", strategy: "refresh", has: () => true });
    expect(plan).toEqual([]);
  });

  it("fill: only windows with a missing cell, and never for a line before it existed", () => {
    const banked = new Set<string>();
    for (const per of periodRange("2018-09", "2019-08")) banked.add(cellKey("US", "3304991000", per));
    const plan = planQueries({
      ...base, partners: ["US"], from: "2018-09", to: "2020-08", strategy: "fill",
      has: (p, c, per) => banked.has(cellKey(p, c, per)),
    });
    // Skincare's 2018-19 window is banked; sheet masks did not exist then.
    expect(plan.map(queryKey)).toEqual([
      "US:3304991000:2019-09..2020-08",
      "US:3307904000:2019-09..2020-08",
    ]);
  });
});

describe("banking an answer", () => {
  const q: PlannedQuery = { partner: "US", hsSgn: "3304991000", codes: ["3304991000"], from: "2026-06", to: "2026-08" };
  const row = (period: string, valueUsd: number, qtyKg = 10) => ({ partner: "US", hs10: "3304991000", period, valueUsd, qtyKg });

  it("inserts new cells, and records them as the latest vintage", () => {
    const latest: LatestMap = new Map();
    const b = bankAnswer({ query: q, rows: [row("2026-06", 5), row("2026-07", 6), row("2026-08", 7)], publishedThrough: "2026-08", latest, firstSeen: "2026-09-29" });
    expect(b.insert.map((r) => [r.period, r.value_usd, r.first_seen])).toEqual([
      ["2026-06", 5, "2026-09-29"],
      ["2026-07", 6, "2026-09-29"],
      ["2026-08", 7, "2026-09-29"],
    ]);
    expect(b.insert[0]).toMatchObject({ source: "kcs", flow: "export", partner: "US", hs10: "3304991000", qty_kg: 10 });
    expect(latest.get(cellKey("US", "3304991000", "2026-08"))).toEqual({ value: 7, qty: 10 });
  });

  it("writes nothing for an unchanged re-read, and a new vintage for a revision", () => {
    const latest: LatestMap = new Map([
      [cellKey("US", "3304991000", "2026-06"), { value: 5, qty: 10 }],
      [cellKey("US", "3304991000", "2026-07"), { value: 6, qty: 10 }],
      [cellKey("US", "3304991000", "2026-08"), { value: 7, qty: 10 }],
    ]);
    const b = bankAnswer({ query: q, rows: [row("2026-06", 5), row("2026-07", 6.5), row("2026-08", 7, 11)], publishedThrough: "2026-08", latest, firstSeen: "2026-10-15" });
    expect(b.unchanged).toBe(1);
    expect(b.insert.map((r) => r.period)).toEqual(["2026-07", "2026-08"]);
    expect(b.insert.every((r) => r.first_seen === "2026-10-15")).toBe(true);
  });

  it("banks a proven zero for a published month the answer left out — and only for a published month", () => {
    const latest: LatestMap = new Map();
    const b = bankAnswer({ query: q, rows: [row("2026-06", 5)], publishedThrough: "2026-07", latest, firstSeen: "2026-08-20" });
    expect(b.insert.map((r) => [r.period, r.value_usd])).toEqual([
      ["2026-06", 5],
      ["2026-07", 0],
    ]);
    expect(b.zeroFilled).toBe(1);
    expect(latest.has(cellKey("US", "3304991000", "2026-08"))).toBe(false);
  });

  it("never banks a month newer than the publication bound, even if the API returns one", () => {
    const b = bankAnswer({ query: q, rows: [row("2026-08", 9)], publishedThrough: "2026-07", latest: new Map(), firstSeen: "x" });
    expect(b.beyondPublished).toBe(1);
    expect(b.insert.some((r) => r.period === "2026-08")).toBe(false);
  });

  it("proves no zero before the API's history floor", () => {
    const b = bankAnswer({ query: q, rows: [], publishedThrough: "2026-08", floor: "2026-08", latest: new Map(), firstSeen: "x" });
    expect(b.insert.map((r) => r.period)).toEqual(["2026-08"]);
  });

  it("proves no zero for sheet masks before the line existed", () => {
    const masks: PlannedQuery = { partner: "US", hsSgn: "3307904000", codes: ["3307904000"], from: "2019-07", to: "2019-12" };
    const b = bankAnswer({ query: masks, rows: [], publishedThrough: "2026-08", latest: new Map(), firstSeen: "x" });
    expect(b.insert.map((r) => r.period)).toEqual(["2019-10", "2019-11", "2019-12"]);
  });

  it("refuses an answer that does not fit the question, rather than misfiling it", () => {
    const run = (rows: ReturnType<typeof row>[], query = q) => () => bankAnswer({ query, rows, publishedThrough: "2026-08", latest: new Map(), firstSeen: "x" });
    expect(run([{ ...row("2026-07", 1), hs10: "3304" }])).toThrow(/may aggregate/);
    expect(run([row("2025-01", 1)])).toThrow(/outside the window/);
    expect(run([{ ...row("2026-07", 1), partner: "JP" }])).toThrow(/partner JP/);
    const heading: PlannedQuery = { partner: "US", hsSgn: "3304", codes: ["3304991000", "3304999000"], from: "2026-08", to: "2026-08" };
    expect(run([{ ...row("2026-08", 1), hs10: "3304" }], heading)).toThrow(/not an expansion/);
  });

  it("ignores a heading's lines outside the basket, and zero-fills the basket lines it did not return", () => {
    const heading: PlannedQuery = { partner: "US", hsSgn: "3304", codes: ["3304991000", "3304999000"], from: "2026-08", to: "2026-08" };
    const b = bankAnswer({
      query: heading,
      rows: [row("2026-08", 4), { ...row("2026-08", 9), hs10: "3304100000" }],
      publishedThrough: "2026-08",
      latest: new Map(),
      firstSeen: "x",
    });
    expect(b.foreignLines).toBe(1);
    expect(b.insert.map((r) => [r.hs10, r.value_usd])).toEqual([
      ["3304991000", 4],
      ["3304999000", 0],
    ]);
  });
});

describe("the publication test", () => {
  it("needs positive exports in the month", () => {
    const r = (period: string, valueUsd: number) => ({ partner: "WORLD", hs10: "3304991000", period, valueUsd, qtyKg: 1 });
    expect(showsMonth([r("2026-08", 5)], "2026-08")).toBe(true);
    expect(showsMonth([r("2026-08", 0)], "2026-08")).toBe(false);
    expect(showsMonth([r("2026-07", 5)], "2026-08")).toBe(false);
  });
});

describe("the long-run backfill plan (exact mode, World + every named partner)", () => {
  const partners = [WORLD, ...NAMED_PARTNERS];
  /** A store holding the first backfill: every partner, line and month from 2016-09. */
  const bankedFrom2016 = (_p: string, _c: string, per: string) => per >= "2016-09";
  const plan = (from: string, to: string) =>
    planQueries({ partners, codes: ALL_TRADE_CODES, from, to, mode: "exact", maxWindowMonths: 12, strategy: "fill", has: bankedFrom2016 });

  it("reads sixty-one partners", () => {
    expect(partners).toHaveLength(61);
  });

  it("phase 1 (2002-01..2012-12) is exactly 21,838 queries: 32 lines × 11 calendar years + 6 device years, per partner", () => {
    const p1 = plan(LONG_RUN_FROM, "2012-12");
    expect(p1).toHaveLength(21_838);
    expect(p1).toHaveLength(61 * (32 * 11 + 6));
    // Windows align on the window's end: calendar years, newest first.
    expect(p1.slice(0, 2).map(queryKey)).toEqual([`WORLD:${ALL_TRADE_CODES[0]}:2012-01..2012-12`, `WORLD:${ALL_TRADE_CODES[0]}:2011-01..2011-12`]);
    expect(p1.map((q) => q.from).sort()[0]).toBe("2002-01");
    expect(p1.every((q) => q.to <= "2012-12")).toBe(true);
  });

  it("phase 2 (2013-01..2016-08) is exactly 8,052 queries, and asks for nothing the store already holds", () => {
    const p2 = plan("2013-01", "2016-08");
    expect(p2).toHaveLength(8_052);
    expect(p2).toHaveLength(61 * (32 * 4 + 4));
    expect(p2.every((q) => q.to <= "2016-08")).toBe(true);
    expect(p2.slice(0, 4).map((q) => `${q.from}..${q.to}`)).toEqual(["2015-09..2016-08", "2014-09..2015-08", "2013-09..2014-08", "2013-01..2013-08"]);
    // The bank from 2016-09 is complete: a fill over it plans nothing.
    expect(plan("2016-09", "2026-08")).toEqual([]);
  });

  it("Australia's share is the 490 queries its history backfill ran on 15 Oct 2026 (kb_trade_run: 490 of 490 ok)", () => {
    const au = [...plan(LONG_RUN_FROM, "2012-12"), ...plan("2013-01", "2016-08")].filter((q) => q.partner === "AU");
    expect(au).toHaveLength(32 * 11 + 6 + 32 * 4 + 4);
    expect(au).toHaveLength(490);
  });

  it("never asks for sheet masks before 2019-10 or the device line before 2007-01", () => {
    const all = [...plan(LONG_RUN_FROM, "2012-12"), ...plan("2013-01", "2016-08")];
    expect(all.some((q) => q.hsSgn === "3307904000")).toBe(false);
    const device = all.filter((q) => q.hsSgn === DEVICE_LINE.hs10);
    expect(device.length).toBe(61 * (6 + 4));
    expect(device.every((q) => q.from >= "2007-01")).toBe(true);
    // A window straddling a line's start is asked for: its later months exist.
    const straddle = planQueries({ partners: ["US"], codes: [DEVICE_LINE.hs10], from: "2006-07", to: "2007-06", mode: "exact", maxWindowMonths: 12, strategy: "fill", has: () => false });
    expect(straddle.map(queryKey)).toEqual([`US:${DEVICE_LINE.hs10}:2006-07..2007-06`]);
  });

  it("the monthly refresh never plans a line before it existed either", () => {
    const r = planQueries({ partners: ["US"], codes: [DEVICE_LINE.hs10, "3307904000"], from: "2005-08", to: "2006-08", mode: "exact", maxWindowMonths: 12, strategy: "refresh", has: () => false });
    expect(r).toEqual([]);
  });

  it("banks zeros for an empty device answer straddling 2007-01 only for the months the line existed", () => {
    const q: PlannedQuery = { partner: "US", hsSgn: DEVICE_LINE.hs10, codes: [DEVICE_LINE.hs10], from: "2006-07", to: "2007-06" };
    const b = bankAnswer({ query: q, rows: [], publishedThrough: "2026-08", latest: new Map(), firstSeen: "x" });
    expect(b.insert.map((r) => r.period)).toEqual(periodRange("2007-01", "2007-06"));
    expect(b.insert.every((r) => r.value_usd === 0)).toBe(true);
  });

  it("banks zeros for the skin-wash line from 2002-01, never before", () => {
    const q: PlannedQuery = { partner: "WORLD", hsSgn: "3401300000", codes: ["3401300000"], from: "2001-07", to: "2002-06" };
    const b = bankAnswer({ query: q, rows: [], publishedThrough: "2026-08", latest: new Map(), firstSeen: "x" });
    expect(b.insert.map((r) => r.period)).toEqual(periodRange("2002-01", "2002-06"));
  });
});
