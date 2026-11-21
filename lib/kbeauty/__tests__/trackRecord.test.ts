import { describe, expect, it } from "vitest";
import { buildHistory, calendarDates, NO_TURNOVER } from "../history";
import { MIN_HISTORY_DAYS } from "../historyNodes";
import {
  K_BRAND_ROWS,
  kParts,
  laneBanks,
  laneGate,
  newestBoardRead,
  spanRequests,
  SPIKER_NEW_MIN_BANKED,
  splitDates,
  TRACK_READ_DAYS,
  type FoldedLane,
  type TrackRow,
} from "../trackRecord";
import { attribute, resolve } from "./shelfFixtures";
import { bankedDays, fold, K, laneDaysOf, readOf, track, WEST, type DayFn, type Read } from "./trackFixtures";

const plus = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const every: DayFn = () => ({});
const lane = (l: FoldedLane | null): FoldedLane => {
  if (!l) throw new Error("no lane");
  return l;
};

describe("T4 — the window: the 30 calendar days to the latest read, its reads only", () => {
  it("is the 30 days ending at the latest read (L − 29)", () => {
    const l = lane(fold(readOf("2026-08-15", "2026-10-21", { US: every }), "US"));
    expect(l.window).toEqual({ from: "2026-09-22", to: "2026-10-21", calendarDays: 30, reads: 30, missed: { refused: 0, other: 0 } });
    expect(TRACK_READ_DAYS).toBe(72);
  });

  it("is clipped to the lane's first banked read, and to a declared collection start", () => {
    const r = readOf("2026-10-10", "2026-10-21", { US: every });
    expect(lane(fold(r, "US")).window).toMatchObject({ from: "2026-10-10", calendarDays: 12, reads: 12 });
    // A read that holds only the tail of a longer bank: the bank's first read is earlier, so L − 29 stands.
    expect(lane(fold(r, "US", { banked: calendarDates("2026-07-26", "2026-10-21") })).window.from).toBe("2026-09-22");
    expect(lane(fold(readOf("2026-09-01", "2026-10-21", { JP: every }), "JP", { since: "2026-09-25" })).window).toMatchObject({ from: "2026-09-25", calendarDays: 27 });
  });

  it("counts missed days by kind — Amazon refusing the collector, or anything else — and a read that fails validation is a gap", () => {
    const runs = [
      { marketplace: "US", captureDate: "2026-10-03", status: "error", error: "bot_check: automated access" },
      { marketplace: "US", captureDate: "2026-10-05", status: "error", error: "HTTP 503 from amazon.com" },
    ];
    const r = readOf(
      "2026-08-15",
      "2026-10-21",
      {
        US: (d) => (d === "2026-10-03" || d === "2026-10-05" || d === "2026-10-09" ? null : d === "2026-10-07" ? { depth: 60, place: { 3: K("STEADY", "medicube pad") } } : { place: { 3: K("STEADY", "medicube pad") } }),
      },
      runs,
    );
    const l = lane(fold(r, "US"));
    expect(l.window).toEqual({ from: "2026-09-22", to: "2026-10-21", calendarDays: 30, reads: 26, missed: { refused: 2, other: 2 } });
    // Present on every read; the short ladder of 7 Oct is no read at all, so it is no absence either.
    const steady = l.record.find((x) => x.asin === "STEADY")!;
    expect([steady.present, steady.reads, steady.cls]).toEqual([26, 26, "STAYER"]);
  });
});

describe("T5 — the track-record order", () => {
  it("orders by rank points, then presence, then best rank, then ASIN — and counts a repeated ASIN once, at its best rank", () => {
    // Filler is renamed every read (shift), so no filler holds more than one read's points (≤ 99).
    const r = readOf("2026-10-20", "2026-10-21", {
      US: (d, i) =>
        d === "2026-10-20"
          ? { shift: 0, place: { 1: K("TA", "Other A"), 6: K("TC", "Other C"), 7: K("TE", "Other E"), 11: K("TD", "Other D"), 17: K("TF", "Other F"), 51: K("TB", "Other B") } }
          : { shift: 100 * i, place: { 1: K("TG", "Other G"), 7: K("TF", "Other F"), 11: K("TD", "Other D"), 16: K("TC", "Other C"), 17: K("TE", "Other E"), 51: K("TB", "Other B"), 61: K("TD", "Other D") } },
    });
    const l = lane(fold(r, "US"));
    // C and D 180 points (C's best rank 6 beats D's 11); E and F 178 (same presence and best: by ASIN); B, A and G 100 (B on both
    // reads; A and G at #1 on one read each: by ASIN).
    expect(l.record.slice(0, 7).map((x) => x.asin)).toEqual(["TC", "TD", "TE", "TF", "TB", "TA", "TG"]);
    const d = l.record.find((x) => x.asin === "TD")!;
    expect([d.present, d.medianRank, d.latestRank]).toEqual([2, 11, 11]);
    expect(l.latest.filter((x) => x.asin === "TD")).toHaveLength(1);
    expect(l.counts.latestDistinct).toBe(99);
  });
});

/** US Beauty, read daily 10 Sep – 21 Oct (42 reads; the window 22 Sep – 21 Oct holds 30). */
function spikerRead(): Read {
  return readOf("2026-09-10", "2026-10-21", {
    US: (d, i) => {
      const place: Record<number, ReturnType<typeof K>> = {};
      if (d >= "2026-10-19") place[6] = K("XSPK", "Anua toner"); // 3 reads: occasional, and new
      if (d >= "2026-10-17") place[21] = K("YR21", "Anua serum"); // rank 21 on the latest read
      if (i % 2 === 1) place[8] = K("ZREG", "medicube pad"); // every other day: regular
      return { place, extra: d === "2026-10-21" ? [] : [] };
    },
  });
}

describe("T6 — spikers", () => {
  const read = spikerRead();
  const latest20 = (l: FoldedLane) => l.latest.map((x) => x.asin);
  const firstDates = (l: FoldedLane, extra: Record<string, string> = {}) => ({ ...Object.fromEntries(latest20(l).map((a) => [a, "2026-09-10"])), ...extra });

  it("is an occasional listing in the latest top 20; a listing at #21 is not one", () => {
    const base = lane(fold(read, "US"));
    const l = lane(fold(read, "US", { firstDates: firstDates(base, { XSPK: "2026-10-19" }) }));
    const x = l.latest.find((r) => r.asin === "XSPK")!;
    expect([x.latestRank, x.present, x.reads, x.cls, x.spiker, x.newWithin7]).toEqual([6, 3, 30, "OCCASIONAL", true, true]);
    expect(l.latest.find((r) => r.asin === "YR21")).toBeUndefined();
    expect(l.spikers.map((r) => r.asin)).toEqual(["XSPK"]);
    expect(l.counts.spikersTop20).toBe(1);
    const z = l.latest.find((r) => r.asin === "ZREG")!;
    expect([z.cls, z.spiker, z.newWithin7]).toEqual(["REGULAR", false, false]);
    // The brand and owner of a K row; a filler row is no K-brand.
    expect([x.brand, x.owner?.name]).toEqual(["Anua", "The Founders"]);
    expect(l.latest.find((r) => r.asin.startsWith("FUS"))!.brand).toBeNull();
  });

  it("tests newness against the 7th-latest banked read in kb_lane_day, not the read, and only with 21 banked reads", () => {
    // A lane read every other day: 15 reads in the window, 41 banked. W holds a slot on the last 7 reads: regular by presence, a spiker by newness.
    const r = readOf("2026-08-01", "2026-10-21", { ES: (_, i) => (i % 2 === 1 ? { place: i >= 69 ? { 9: K("WNEW", "Joseon sun") } : {} } : null) });
    const banked = r.ledger.calendar.ES.observed;
    expect([banked.length, SPIKER_NEW_MIN_BANKED]).toEqual([41, 21]);
    const cut = banked[banked.length - 7];
    const l = lane(fold(r, "ES", { firstDates: { WNEW: cut } }));
    const w = l.latest.find((x) => x.asin === "WNEW")!;
    expect([w.present, w.reads, w.cls, w.newWithin7, w.spiker]).toEqual([7, 15, "REGULAR", true, true]);
    // A day earlier than the cut is not new.
    const older = lane(fold(r, "ES", { firstDates: { WNEW: plus(cut, -2) } }));
    expect(older.latest.find((x) => x.asin === "WNEW")!.spiker).toBe(false);
    // 20 banked reads: the test does not apply.
    const thin = lane(fold(r, "ES", { banked: banked.slice(-20), firstDates: { WNEW: cut } }));
    expect(thin.latest.find((x) => x.asin === "WNEW")!.newWithin7).toBeNull();
    expect(thin.latest.find((x) => x.asin === "WNEW")!.spiker).toBe(false);
  });

  it("sets newWithin7 on latest-top-20 rows only, never makes a repeated row a spiker, and carries no date", () => {
    const r = readOf("2026-09-10", "2026-10-21", {
      US: (d) => ({ place: d >= "2026-10-19" ? { 6: K("XSPK", "Anua toner"), ...(d === "2026-10-21" ? { 61: K("XSPK", "Anua toner") } : {}) } : {} }),
    });
    const l = lane(fold(r, "US", { firstDates: { XSPK: "2026-10-19" } }));
    expect(l.latest.filter((x) => x.asin === "XSPK")).toHaveLength(1);
    expect(l.spikers.filter((x) => x.asin === "XSPK")).toHaveLength(1);
    for (const row of l.record) if (row.latestRank == null || row.latestRank > 20) expect(row.newWithin7).toBeNull();
    const keys: (keyof TrackRow)[] = ["asin", "title", "brand", "owner", "latestRank", "recordRank", "cls", "spiker", "present", "reads", "top10Days", "medianRank", "newWithin7"];
    for (const row of [...l.latest, ...l.record]) {
      expect(Object.keys(row).sort()).toEqual([...keys].sort());
      expect(JSON.stringify(row)).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    }
  });
});

describe("T7 — which lanes are shown (laneGate)", () => {
  it("holds a lane with 13 reads as thin; one 3 days behind the newest read as stale; 2 days behind is shown", () => {
    const r = readOf("2026-08-01", "2026-10-21", {
      US: every,
      JP: (d) => (d >= "2026-10-09" ? {} : null),
      UK: (d) => (d <= "2026-10-18" ? {} : null),
      ES: (d) => (d <= "2026-10-19" ? {} : null),
    });
    const gate = (m: string) => laneGate(lane(fold(r, m, { newestRead: "2026-10-21" })));
    expect(gate("JP")).toMatchObject({ shown: false, why: "thin" });
    expect(gate("UK")).toMatchObject({ shown: false, why: "stale" });
    expect(gate("ES")).toEqual({ shown: true });
    expect(gate("US")).toEqual({ shown: true });
    expect(MIN_HISTORY_DAYS).toBe(14);
    // The badge pilot's own minimum (Japan from 10 reads) reads the same gate.
    expect(laneGate(lane(fold(r, "JP", { newestRead: "2026-10-21" })), { minReads: 10 })).toEqual({ shown: true });
  });

  it("offers no list with no lane shown, and holds every lane it does not show, with why", () => {
    const r = readOf("2026-10-09", "2026-10-21", { US: every, UK: every });
    const p = track(r);
    // The picker offers a list by its own answer's lanes; no answer speaks for another list (no `lists` field).
    expect(p.lanes).toEqual([]);
    expect("lists" in p).toBe(false);
    expect(p.held.map((h) => [h.market, h.why, h.reads])).toEqual([
      ["US", "thin", 13],
      ["UK", "thin", 13],
    ]);
  });
});

describe("T7b — a continuity break inside the 30 days holds the lane", () => {
  /** Germany read to 15 Oct, not again until 21 Oct, across which 29% of its list changed; the others read daily, calm. */
  const deBreak = () =>
    readOf("2026-08-15", "2026-10-21", {
      US: every,
      UK: every,
      FR: every,
      ES: every,
      DE: (d) => (d <= "2026-10-15" ? {} : d === "2026-10-21" ? { shift: 29 } : null),
    });

  it("holds Germany · Beauty on 21 Oct for its 15 → 21 Oct gap (29%): a break, not a turnover", () => {
    const r = deBreak();
    expect(r.ledger.marketEvents).toEqual([]);
    expect(r.ledger.calendar.DE.breaks).toEqual([{ date: "2026-10-21", kind: "continuity_unobservable", churn: 0.29 }]);
    const p = track(r);
    expect(p.held).toEqual([{ market: "DE", why: "break", reads: 25, latestRead: "2026-10-21", breakDate: "2026-10-21" }]);
    expect(p.lanes.map((l) => l.market)).toEqual(["US", "UK", "FR", "ES"]);
  });

  it("shows the lane once the break falls on the window's first read", () => {
    const r = readOf("2026-07-26", "2026-10-20", { DE: (d) => (d <= "2026-09-15" ? {} : d >= "2026-09-21" ? { shift: 29 } : null) });
    const l = lane(fold(r, "DE"));
    expect(l.window.from).toBe("2026-09-21");
    expect(r.ledger.calendar.DE.breaks.map((b) => b.date)).toEqual(["2026-09-21"]);
    expect(laneGate(l)).toEqual({ shown: true });
  });

  it("holds a reshuffle (adjacent reads, 30%, one market); shows and labels a market-wide turnover", () => {
    const reshuffle = readOf("2026-08-15", "2026-10-21", { US: every, UK: (d) => ({ shift: d >= "2026-10-10" ? 30 : 0 }), ES: every });
    expect(track(reshuffle).held).toEqual([{ market: "UK", why: "break", reads: 30, latestRead: "2026-10-21", breakDate: "2026-10-10" }]);
    const sale = readOf("2026-08-15", "2026-10-21", { US: (d) => ({ shift: d >= "2026-10-08" ? 40 : 0 }), UK: (d) => ({ shift: d >= "2026-10-08" ? 40 : 0 }), ES: (d) => ({ shift: d >= "2026-10-08" ? 40 : 0 }) });
    const p = track(sale);
    expect(p.held).toEqual([]);
    expect(p.marketEvents.map((e) => e.date)).toEqual(["2026-10-08"]);
    for (const l of p.lanes) expect(l.turnover).toEqual({ dates: ["2026-10-08"], after: null });
  });
});

/** Every Western market turns over 40% on 8 Oct; with `back`, again on that date (the lists change back). */
function saleRead(to: string, opts: { back?: string; skip?: (m: string, d: string) => boolean; from?: string; bare?: (m: string, d: string) => number[] } = {}): Read {
  const day = (m: string): DayFn => (d) => {
    if (opts.skip?.(m, d)) return null;
    const shift = (d >= "2026-10-08" ? 40 : 0) - (opts.back && d >= opts.back ? 40 : 0);
    const place: Record<number, ReturnType<typeof K>> = { 2: K(`MC${m}`, "medicube pad"), 4: K(`AN${m}`, "Anua toner") };
    if (d >= "2026-10-08" && (!opts.back || d < opts.back)) place[9] = K(`JS${m}`, "Joseon sun");
    for (const rank of opts.bare?.(m, d) ?? []) place[rank] = { asin: `U${m}${rank}` };
    return { shift, place };
  };
  return readOf(opts.from ?? "2026-08-20", to, { US: day("US"), UK: day("UK"), ES: day("ES"), JP: (d) => (opts.skip?.("JP", d) ? null : { place: { 3: K("MCJP", "medicube pad") } }) });
}

describe("T8 — K-brand parts", () => {
  it("splits the window at one turnover into two parts, and at two into three; every read counts in all", () => {
    const one = lane(fold(saleRead("2026-10-21"), "US"));
    expect(one.k.parts.map((p) => [p.from, p.to, p.reads, p.splitBefore, p.splitFrom])).toEqual([
      ["2026-09-22", "2026-10-07", 16, "2026-10-08", null],
      ["2026-10-08", "2026-10-21", 14, null, "2026-10-08"],
    ]);
    expect(one.k.all.reads).toBe(30);
    // K-brand top-10 slot-days: medicube and Anua every read, Joseon from 8 Oct.
    expect(one.k.parts.map((p) => p.top10)).toEqual([
      { k: 32, all: 160, bare: 0 },
      { k: 42, all: 140, bare: 0 },
    ]);
    expect(one.k.all.top10).toEqual({ k: 74, all: 300, bare: 0 });
    expect(one.k.parts.map((p) => p.kMean)).toEqual([2, 3]);
    expect(one.k.showParts).toEqual({ share: true, mean: true });

    const two = lane(fold(saleRead("2026-10-21", { back: "2026-10-15" }), "US"));
    expect(two.k.parts.map((p) => [p.from, p.to, p.reads])).toEqual([
      ["2026-09-22", "2026-10-07", 16],
      ["2026-10-08", "2026-10-14", 7],
      ["2026-10-15", "2026-10-21", 7],
    ]);
    expect(two.k.parts.reduce((a, p) => a + p.reads, 0)).toBe(two.k.all.reads);
  });

  it("never splits Japan; a turnover before the window gives no parts and labels the days after it", () => {
    const r = saleRead("2026-10-21");
    const jp = lane(fold(r, "JP"));
    expect(jp.k.parts).toEqual([]);
    expect(jp.turnover).toEqual(NO_TURNOVER);
    expect(splitDates(jp.k.all.reads ? calendarDates("2026-09-22", "2026-10-21") : [], r.ledger.marketEvents, "JP")).toEqual([]);
    const later = lane(fold(saleRead("2026-11-21"), "US"));
    expect(later.k.parts).toEqual([]);
    expect(later.turnover).toEqual({ dates: [], after: "2026-10-08" });
  });

  it("3 Nov: the half before 8 Oct holds 3 reads and is left out; the half from it still prints beside the 30 days", () => {
    const r = saleRead("2026-11-03", { skip: (_, d) => d === "2026-10-20" });
    const l = lane(fold(r, "US"));
    expect(l.window.from).toBe("2026-10-05");
    expect(l.k.parts.map((p) => [p.reads, p.shown])).toEqual([
      [3, false],
      [26, true],
    ]);
    expect(l.k.all.reads).toBe(29);
    expect(l.k.showParts).toEqual({ share: true, mean: true });
    // The brand table follows the slots row: the hidden half has no figure, the shown half one.
    expect(l.k.brands[0].parts[0]).toBeNull();
    expect(l.k.brands[0].parts[1]).toBeGreaterThan(0);
  });

  it("6 Nov: the window opens on 8 Oct itself — no parts, and the label says the track record starts on it; 7 Nov: days within 5 weeks after", () => {
    const six = lane(fold(saleRead("2026-11-06"), "US"));
    expect(six.window.from).toBe("2026-10-08");
    expect(six.k.parts).toEqual([]);
    expect(six.turnover).toEqual({ dates: ["2026-10-08"], after: null, starts: "window" });
    const seven = lane(fold(saleRead("2026-11-07"), "US"));
    expect(seven.k.parts).toEqual([]);
    expect(seven.turnover).toEqual({ dates: [], after: "2026-10-08" });
  });

  describe("the bare gate, per row", () => {
    const reads = calendarDates("2026-10-01", "2026-10-08");
    const gate = (bare: (d: string) => number, top10Bare: (d: string) => number = () => 0) =>
      kParts(reads, ["2026-10-05"], (d) => ({ top10: { k: 1, all: 10, bare: top10Bare(d) }, k: 5, bare: bare(d) }));
    const before = (d: string) => d < "2026-10-05";

    it("halves whose untitled slots differ by 2.5 a read print the slots row and the brand table for the 30 days alone; the share row is unaffected", () => {
      const g = gate((d) => (before(d) ? 3 : d < "2026-10-07" ? 0 : 1));
      expect(g.parts.map((p) => p.bareMean)).toEqual([3, 0.5]);
      expect(g.showParts).toEqual({ share: true, mean: false });
    });

    it("prints both halves at 2.49", () => {
      expect(gate((d) => (before(d) ? 3 : 0.51)).showParts).toEqual({ share: true, mean: true });
    });

    it("reads the share row's gate from the top 10's untitled slots", () => {
      const g = gate(() => 1, (d) => (before(d) ? 3 : d < "2026-10-07" ? 0 : 1));
      expect(g.parts.map((p) => p.top10BareMean)).toEqual([3, 0.5]);
      expect(g.showParts).toEqual({ share: false, mean: true });
    });

    it("sets a lone shown half against the 30 days: differing by 2.5 or more, the 30 days stand alone", () => {
      const lone = calendarDates("2026-10-01", "2026-10-07");
      const g = kParts(lone, ["2026-10-04"], (d) => ({ top10: { k: 0, all: 10, bare: 0 }, k: 0, bare: d < "2026-10-04" ? 10 : 0 }));
      expect(g.parts.map((p) => [p.reads, p.shown])).toEqual([
        [3, false],
        [4, true],
      ]);
      expect(g.all.bareMean).toBeCloseTo(30 / 7);
      expect(g.showParts).toEqual({ share: true, mean: false });
    });
  });

  it("gives the glance the dates that split any shown lane: a lane split elsewhere keeps its own parts", () => {
    // 6 Nov: the US window opens on 8 Oct (no split); Spain, whose latest read is 5 Nov, opens on 7 Oct (split at 8 Oct).
    const r = saleRead("2026-11-06", { skip: (m, d) => m === "ES" && d === "2026-11-06" });
    const p = track(r);
    expect(p.splits).toEqual(["2026-10-08"]);
    expect(p.lanes.find((l) => l.market === "US")!.k.parts).toEqual([]);
    expect(p.lanes.find((l) => l.market === "ES")!.k.parts.map((x) => x.reads)).toEqual([1, 29]);
  });

  it("ranks K-brands by share of rank points over the 30 days, at most eight", () => {
    const l = lane(fold(saleRead("2026-10-21"), "US"));
    expect(l.k.brands.map((b) => b.brand)).toEqual(["medicube", "Anua", "Joseon"]);
    expect(l.k.brands[0]).toMatchObject({ cls: "STAYER", owner: { name: "APR Corp", ticker: "278470.KS", expression: "direct" } });
    expect(l.k.brands[0].all).toBeCloseTo(99 / 5050, 9);
    expect(l.k.brands[2].cls).toBe("REGULAR");
    // The class's count, for its glyph's name: reads with any of the brand's listings in the top 100 (Joseon from 8 Oct).
    expect(l.k.brands.map((b) => b.present)).toEqual([30, 30, 14]);
    expect(l.k.brands[2].parts).toEqual([0, expect.any(Number)]);
    expect(K_BRAND_ROWS).toBe(8);
  });
});

describe("T10 — the 72-day read finds the 180-day ledger's turnovers and breaks", () => {
  it("agrees on every turnover and break dated a week or more after the read's first day", () => {
    const shift = (d: string) => (d >= "2026-08-20" ? 40 : 0) + (d >= "2026-10-08" ? 40 : 0);
    const full = readOf("2026-05-01", "2026-10-21", {
      US: (d) => ({ shift: shift(d) }),
      UK: (d) => (d === "2026-10-07" ? null : { shift: shift(d) }),
      ES: (d) => ({ shift: shift(d) }),
      FR: (d) => ({ shift: shift(d) }),
      DE: (d) => (d > "2026-09-25" && d < "2026-10-01" ? null : { shift: shift(d) + (d >= "2026-10-01" ? 30 : 0) }),
      JP: (d) => ({ shift: d >= "2026-09-05" ? 35 : 0 }),
    });
    const first = plus("2026-10-21", -TRACK_READ_DAYS);
    const cut: Read["captures"] = Object.fromEntries(Object.entries(full.captures).map(([m, byDate]) => [m, Object.fromEntries(Object.entries(byDate).filter(([d]) => d >= first))]));
    const short = buildHistory({ node: "beauty", captures: cut, runs: [], attribute, resolve });
    const since = plus(first, 7);
    expect(short.marketEvents.filter((e) => e.date >= since)).toEqual(full.ledger.marketEvents.filter((e) => e.date >= since));
    expect(full.ledger.marketEvents.filter((e) => e.date >= since).map((e) => e.date)).toEqual(["2026-08-20", "2026-10-08"].filter((d) => d >= since));
    for (const m of Object.keys(full.captures)) expect(short.calendar[m].breaks.filter((b) => b.date >= since)).toEqual(full.ledger.calendar[m].breaks.filter((b) => b.date >= since));
    expect(full.ledger.calendar.DE.breaks.map((b) => b.date)).toEqual(["2026-10-01"]);
    expect(full.ledger.calendar.JP.breaks.map((b) => b.date)).toEqual(["2026-09-05"]);
  });
});

describe("T17 — the call-out holds 10 − the overlap rows, in track-record order", () => {
  it("on every lane of every fixture", () => {
    const reads = [spikerRead(), saleRead("2026-10-21"), saleRead("2026-11-03"), readOf("2026-08-15", "2026-10-21", { US: (d, i) => ({ shift: i % 3 === 0 ? 5 : 0 }) })];
    let lanes = 0;
    for (const r of reads)
      for (const m of Object.keys(r.captures)) {
        const l = lane(fold(r, m));
        lanes++;
        expect(l.recordTop10Out).toHaveLength(10 - l.counts.top10Overlap);
        const order = l.recordTop10Out.map((x) => x.recordRank);
        expect(order).toEqual([...order].sort((a, b) => a - b));
        for (const x of l.recordTop10Out) expect(x.latestRank == null || x.latestRank > 10).toBe(true);
      }
    expect(lanes).toBeGreaterThan(5);
  });

  it("names Biodance's shape: in the track-record top 10, out of the latest top 10", () => {
    const r = readOf("2026-08-15", "2026-10-21", { ES: (d) => ({ place: { [d === "2026-10-21" ? 14 : 3]: K("BIOD", "Biodance mask") } }) });
    const l = lane(fold(r, "ES"));
    const b = l.recordTop10Out.find((x) => x.asin === "BIOD")!;
    expect([b.recordRank, b.latestRank, b.top10Days, b.reads]).toEqual([3, 14, 29, 30]);
    expect(l.counts.top10Overlap).toBe(9);
  });
});

describe("the list's answer", () => {
  it("reads the bank: banked reads only, the newest read on any board list, and the spans the newness test needs", () => {
    const rows = [
      { marketplace: "US", node: "beauty", capture_date: "2026-10-20", slots: 100, ranks: 100 },
      { marketplace: "US", node: "beauty", capture_date: "2026-10-21", slots: 94, ranks: 94 },
      { marketplace: "US", node: "beauty/face", capture_date: "2026-10-21", slots: 100, ranks: 99 },
      { marketplace: "JP", node: "beauty/makeup", capture_date: "2026-10-22", slots: 100, ranks: 100 },
      { marketplace: "US", node: "beauty/face-sun", capture_date: "2026-10-23", slots: 50, ranks: 50 },
    ];
    expect([...laneBanks(rows).entries()]).toEqual([
      ["beauty|US", ["2026-10-20"]],
      ["beauty/makeup|JP", ["2026-10-22"]],
      ["beauty/face-sun|US", ["2026-10-23"]],
    ]);
    expect(newestBoardRead(rows)).toBe("2026-10-22");
    const r = spikerRead();
    const thin = spanRequests("beauty", r.ledger, r.captures, laneDaysOf(r).slice(-20));
    expect(thin).toEqual([]);
    const req = spanRequests("beauty", r.ledger, r.captures, laneDaysOf(r));
    expect(req.map((x) => [x.market, x.asins.length, x.asins[5]])).toEqual([["US", 20, "XSPK"]]);
  });

  it("answers the payload's shape: schema 1, splits, shown lanes in market order, held lanes apart — and nothing about another list", () => {
    const r = saleRead("2026-10-21");
    const p = track(r, { laneDays: [...laneDaysOf(r), ...bankedDays("US", "2026-09-22", "2026-10-21", "beauty/face")] });
    expect(p).toMatchObject({ schema: 1, view: "track", version: "test", node: "beauty", nodeLabel: "Beauty", windowDays: 30, newestRead: "2026-10-21", readTime: "07:00 KST", splits: ["2026-10-08"] });
    expect(p.lanes.map((l) => l.market)).toEqual(["US", "UK", "ES", "JP"]);
    expect(Object.keys(p).sort()).toEqual(["held", "lanes", "marketEvents", "newestRead", "node", "nodeLabel", "readTime", "schema", "splits", "version", "view", "windowDays"]);
    expect(JSON.stringify(p).length).toBeLessThan(120_000);
  });

  it("names the owner as the Shelf lede does: a ticker's listed group only when the ticker is not the owner's own", () => {
    const r = readOf("2026-08-15", "2026-10-21", { US: () => ({ place: { 1: K("CX1", "COSRX snail"), 2: K("JS1", "Joseon sun"), 3: K("LK1", "LAKA tint") } }) });
    const l = lane(fold(r, "US"));
    const owner = (a: string) => l.latest.find((x) => x.asin === a)!.owner;
    expect(owner("CX1")).toEqual({ id: "cosrx", name: "COSRX Inc", expression: "direct", ticker: "090430.KS", viaName: "Amorepacific" });
    expect(owner("JS1")).toEqual({ id: "goodai-global", name: "GOODAI GLOBAL INC.", expression: "ipo_pending" });
    expect(owner("LK1")?.expression).toBe("unresolved");
  });
});

describe("the reads behind it: every Western market alike", () => {
  it("labels every Western lane by the list's turnovers, read on the day or not", () => {
    const day = (m: string): DayFn => (d) => (m === "UK" && d === "2026-10-08" ? null : { shift: d >= "2026-10-08" ? 40 : 0 });
    const r = readOf("2026-08-20", "2026-10-21", Object.fromEntries(WEST.map((m) => [m, day(m)])));
    expect(r.ledger.marketEvents.map((e) => [e.date, e.markets])).toEqual([["2026-10-08", ["US", "DE", "FR", "ES"]]]);
    for (const m of WEST) expect(lane(fold(r, m)).turnover.dates).toEqual(["2026-10-08"]);
  });
});
