import { describe, expect, it } from "vitest";
import {
  computeEquityIndex,
  krxCalendar,
  krxClosedThrough,
  monthComplete,
  PERIOD_IDS,
  rebaseAt,
  type BenchmarkIn,
  type DailyBar,
  type IndexInput,
  type KrxHolidays,
  type LineDef,
  type MemberIn,
} from "../equityIndex";
import type { SubBasket } from "../equityBasket";

/**
 * The index arithmetic, pinned on hand-built bars where every level can be
 * worked out on paper. Each block names the rule it guards; the method note
 * on screen makes the same claims, so a failure here is a false statement
 * there.
 */

const NONE: KrxHolidays = { dates: new Set(), horizon: { start: 2026, end: 2027 } };
// The real published 2026 KRX list, as lib/marketHolidays.generated.ts carries it.
const KR2026: KrxHolidays = {
  dates: new Set([
    "2026-01-01", "2026-02-16", "2026-02-17", "2026-02-18", "2026-03-02", "2026-05-01", "2026-05-05", "2026-05-25",
    "2026-06-03", "2026-07-17", "2026-08-17", "2026-09-24", "2026-09-25", "2026-10-05", "2026-10-09", "2026-12-25", "2026-12-31",
  ]),
  horizon: { start: 2026, end: 2027 },
};

function addDays(d: string, n: number) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
/** Weekdays from..to, minus `skip`. */
function weekdays(from: string, to: string, skip: Iterable<string> = []): string[] {
  const out: string[] = [];
  const s = new Set(skip);
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const w = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (w !== 0 && w !== 6 && !s.has(d)) out.push(d);
  }
  return out;
}
const bars = (dates: string[], close: (d: string, i: number) => number): DailyBar[] => dates.map((d, i) => ({ date: d, close: close(d, i) }));
const flat = (dates: string[], c = 100) => bars(dates, () => c);
const bench = (dates: string[], symbol = "^KS11"): BenchmarkIn => ({ symbol, label: symbol, bars: flat(dates, 1000) });
const member = (symbol: string, listedOn: string, b: DailyBar[] | null, extra: Partial<MemberIn> = {}): MemberIn => ({
  symbol,
  companyId: symbol.toLowerCase(),
  name: symbol,
  basket: "new_wave" as SubBasket,
  listedOn,
  bars: b,
  ...extra,
});
const LINES: LineDef[] = [
  { id: "new_wave", label: "NW", basket: "new_wave", minMembersAtBase: 1, benchmark: "^KS11" },
  { id: "all", label: "All", basket: null, minMembersAtBase: 1, benchmark: "^KS11" },
];
function run(p: Partial<IndexInput> & { sessions: string[]; members: MemberIn[] }) {
  return computeEquityIndex({
    baseDate: p.baseDate ?? p.sessions[0],
    closedThrough: p.closedThrough ?? p.sessions[p.sessions.length - 1],
    holidays: p.holidays ?? NONE,
    benchmarks: p.benchmarks ?? [bench(p.sessions)],
    members: p.members,
    lines: p.lines ?? LINES,
    memberSeries: p.memberSeries,
  });
}
const levelOn = (r: ReturnType<typeof run>, id: string, d: string) => r.lines.find((l) => l.id === id)!.levels[r.dates.indexOf(d)];

// Jan 2 – Mar 5 2024: month-ends Jan 31 (Wed) and Feb 29 (Thu); March open.
const Q1 = weekdays("2024-01-02", "2024-03-05");

describe("equal weight, rebalanced monthly", () => {
  // A +20% in January, flat after; B flat in January, +20% in February.
  const A = bars(Q1, (d) => (d >= "2024-01-31" ? 120 : 100));
  const B = bars(Q1, (d) => (d >= "2024-02-29" ? 120 : d >= "2024-02-15" ? 110 : 100));
  const r = run({ sessions: Q1, members: [member("A", "2000-01-01", A), member("B", "2000-01-01", B)] });

  it("starts at 100 on the base close and rebalances at each month's last session", () => {
    expect(r.dates[0]).toBe("2024-01-02");
    expect(levelOn(r, "new_wave", "2024-01-02")).toBe(100);
    expect(r.rebalances).toEqual(["2024-01-02", "2024-01-31", "2024-02-29"]);
    expect(r.lastRebalance).toBe("2024-02-29");
  });

  it("compounds from the rebalance, not from the base — 121, where buy-and-hold would give 120", () => {
    expect(levelOn(r, "new_wave", "2024-01-31")).toBe(110); // 100 × (1.2 + 1.0) / 2
    expect(levelOn(r, "new_wave", "2024-02-29")).toBe(121); // 110 × (1.0 + 1.2) / 2
  });

  it("lets weights drift between rebalances", () => {
    expect(levelOn(r, "new_wave", "2024-02-15")).toBe(115.5); // 110 × (1.0 + 1.1) / 2
    const a = r.members.find((m) => m.symbol === "A")!;
    expect(a.weightSet).toBeCloseTo(0.5, 12);
    // After the Feb 29 reset nothing moved, so the drifted weight is still 1/2.
    expect(a.weightNow).toBeCloseTo(0.5, 12);
  });

  it("reports the drifted weight mid-interval, not the one set at the rebalance", () => {
    // Read on Feb 15: reset Jan 31 at A 120, B 100 (line 110); since then A is
    // flat and B is +10%, so A's half has drifted to 110 / (2 × 115.5) = 110/231.
    const mid = run({ sessions: Q1, closedThrough: "2024-02-15", members: [member("A", "2000-01-01", A), member("B", "2000-01-01", B)] });
    const a = mid.members.find((m) => m.symbol === "A")!;
    expect(mid.lastRebalance).toBe("2024-01-31");
    expect(a.weightSet).toBeCloseTo(0.5, 12);
    expect(a.weightNow).toBeCloseTo(110 / 231, 12);
  });
});

describe("contributions add up to the sub-basket's return", () => {
  // Four members on a deterministic ±3% walk, one listing late, one with gaps.
  const days = weekdays("2024-01-02", "2024-09-30");
  const walk = (seed: number) => {
    let p = 100;
    let s = seed;
    return bars(days, () => {
      s = (s * 9301 + 49297) % 233280;
      p *= 1 + ((s / 233280) * 0.06 - 0.03);
      return p;
    });
  };
  const gappy = walk(7).filter((_, i) => i % 11 !== 5);
  const late = walk(3).filter((b) => b.date >= "2024-03-12");
  const r = run({
    sessions: days,
    members: [member("W1", "2000-01-01", walk(1)), member("W2", "2000-01-01", walk(2)), member("GAP", "2000-01-01", gappy), member("LATE", "2024-03-12", late)],
  });

  it("for every period, exactly", () => {
    const line = r.lines.find((l) => l.id === "new_wave")!;
    let checked = 0;
    for (const p of PERIOD_IDS) {
      const want = line.returns[p];
      if (want == null) continue;
      const sum = r.members.reduce((a, m) => a + (m.contribution[p] ?? 0), 0);
      expect(sum, p).toBeCloseTo(want, 12);
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(5);
  });

  it("gives no contribution for a period the member was never held", () => {
    const lateRow = r.members.find((m) => m.symbol === "LATE")!;
    expect(lateRow.joined).toBe("2024-03-29");
    expect(lateRow.contribution["6m"]).not.toBeNull(); // held for part of it
    expect(lateRow.returns["1y"]).toBeNull(); // not listed at the start
  });
});

describe("entry from the listing date", () => {
  // C lists mid-February at 50 and pops to 60 the next day, then +10% in March.
  const C = bars(Q1.filter((d) => d >= "2024-02-12"), (d, i) => (d >= "2024-03-01" ? 66 : i === 0 ? 50 : 60));
  const r = run({ sessions: Q1, members: [member("A", "2000-01-01", flat(Q1)), member("B", "2000-01-01", flat(Q1)), member("C", "2024-02-12", C)] });

  it("joins at the first month-end after it lists, so the IPO pop is never in the index", () => {
    const c = r.members.find((m) => m.symbol === "C")!;
    expect(c.joined).toBe("2024-02-29");
    expect(levelOn(r, "new_wave", "2024-02-28")).toBe(100);
    expect(levelOn(r, "new_wave", "2024-02-29")).toBe(100);
    expect(levelOn(r, "new_wave", "2024-03-05")).toBeCloseTo((100 * (1 + 1 + 1.1)) / 3, 2);
    expect(r.lines.find((l) => l.id === "new_wave")!.counts).toEqual([
      { from: "2024-01-02", n: 2 },
      { from: "2024-02-29", n: 3 },
    ]);
  });

  it("ignores provider bars dated before the declared listing", () => {
    const pre = bars(Q1, (d) => (d < "2024-02-12" ? 999 : d >= "2024-03-01" ? 66 : 60));
    const r2 = run({ sessions: Q1, members: [member("A", "2000-01-01", flat(Q1)), member("C", "2024-02-12", pre)] });
    const c = r2.members.find((m) => m.symbol === "C")!;
    expect(c.providerFrom).toBe("2024-02-12");
    expect(c.flags.some((f) => f.kind === "pre_listing_bars" && !f.caution)).toBe(true);
    expect(levelOn(r2, "new_wave", "2024-02-28")).toBe(100);
  });

  it("names a late join when the provider has no close on the first eligible month-end", () => {
    // Listed Jan 30; the provider starts Feb 1, so the Jan 31 rebalance had no price.
    const D = flat(Q1.filter((d) => d >= "2024-02-01"), 40);
    const r3 = run({ sessions: Q1, members: [member("A", "2000-01-01", flat(Q1)), member("D", "2024-01-30", D)] });
    const d = r3.members.find((m) => m.symbol === "D")!;
    expect(d.joined).toBe("2024-02-29");
    const f = d.flags.find((x) => x.kind === "join_delayed")!;
    expect(f.caution).toBe(true);
    expect(f.text).toMatch(/31 Jan 2024/);
  });

  it("says nothing about a provider start for a member listed before the fetched window", () => {
    // Base Jan 8, bars fetched from Jan 2; listed in 2000, provider from Jan 3.
    // "1 session after the 1 Jan 2000 listing" would be a false count — and
    // the member is in at the base either way.
    const V = flat(Q1.filter((d) => d >= "2024-01-03"));
    const r5 = run({ sessions: Q1, baseDate: "2024-01-08", members: [member("A", "2000-01-01", flat(Q1)), member("V", "2000-01-01", V)] });
    const v = r5.members.find((m) => m.symbol === "V")!;
    expect(v.flags.filter((f) => f.kind === "late_provider" || f.kind === "join_delayed")).toEqual([]);
    expect(v.joined).toBe("2024-01-08");
  });

  it("names a member listed before the window that has no close at the base", () => {
    const V = flat(Q1.filter((d) => d >= "2024-01-10"));
    const r6 = run({ sessions: Q1, baseDate: "2024-01-08", members: [member("A", "2000-01-01", flat(Q1)), member("V", "2000-01-01", V)] });
    const v = r6.members.find((m) => m.symbol === "V")!;
    const f = v.flags.find((x) => x.kind === "join_delayed")!;
    expect(f.caution).toBe(true);
    expect(f.text).toMatch(/no close until 10 Jan 2024.*missed the 8 Jan 2024 rebalance/);
    expect(v.joined).toBe("2024-01-31");
  });

  it("keeps a provider start that changes nothing neutral", () => {
    // Listed Feb 12, provider from Feb 13; first month-end is Feb 29 either way.
    const E = flat(Q1.filter((d) => d >= "2024-02-13"), 40);
    const r4 = run({ sessions: Q1, members: [member("A", "2000-01-01", flat(Q1)), member("E", "2024-02-12", E)] });
    const f = r4.members.find((m) => m.symbol === "E")!.flags.find((x) => x.kind === "late_provider")!;
    expect(f.caution).toBe(false);
    expect(f.text).toMatch(/1 session after/);
  });
});

describe("the base date", () => {
  it("is the first session on or after the declared date", () => {
    const r = run({ sessions: Q1, baseDate: "2024-01-06", members: [member("A", "2000-01-01", flat(Q1))] });
    expect(r.baseDate).toBe("2024-01-08");
    expect(r.dates[0]).toBe("2024-01-08");
    expect(levelOn(r, "new_wave", "2024-01-08")).toBe(100);
  });

  it("starts a line at its first rebalance with enough members, and a thinner line at its own first member", () => {
    const lines: LineDef[] = [
      { id: "odm", label: "ODM", basket: "odm", minMembersAtBase: 1, benchmark: "^KS11" },
      { id: "all", label: "All", basket: null, minMembersAtBase: 3, benchmark: "^KS11" },
    ];
    const r = run({
      sessions: Q1,
      lines,
      members: [
        member("A", "2000-01-01", flat(Q1), { basket: "new_wave" }),
        member("B", "2000-01-01", flat(Q1), { basket: "new_wave" }),
        member("O", "2024-01-15", flat(Q1.filter((d) => d >= "2024-01-15")), { basket: "odm" }),
      ],
    });
    const odm = r.lines.find((l) => l.id === "odm")!;
    const all = r.lines.find((l) => l.id === "all")!;
    expect(odm.base).toBe("2024-01-31");
    expect(odm.levels[0]).toBeNull();
    expect(all.base).toBe("2024-01-31"); // 2 members on Jan 2 < 3
    expect(all.membersAtBase).toBe(3);
  });
});

describe("missing bars", () => {
  const A = bars(Q1, (d) => (d >= "2024-01-11" ? 110 : 100)).filter((b) => b.date !== "2024-01-10" && b.date !== "2024-01-12");
  const B = bars(Q1, (d) => (d >= "2024-01-10" ? 104 : 100)).filter((b) => b.date !== "2024-01-12");
  const r = run({ sessions: Q1, members: [member("A", "2000-01-01", A), member("B", "2000-01-01", B)] });

  it("carry the last close — a zero return that day", () => {
    expect(levelOn(r, "new_wave", "2024-01-10")).toBe(102); // A carried at 100, B 104
    expect(levelOn(r, "new_wave", "2024-01-11")).toBe(107);
  });

  it("report a gap every member shares once, as a calendar note, not on each row", () => {
    expect(r.calendar.commonGaps).toEqual([{ date: "2024-01-12", missing: 2, of: 2 }]);
    expect(levelOn(r, "new_wave", "2024-01-12")).toBe(107);
    expect(r.members.find((m) => m.symbol === "A")!.carried).toBe(1); // Jan 10 only
    expect(r.members.find((m) => m.symbol === "B")!.carried).toBe(0);
  });

  it("flag a member with no bar for more than five sessions", () => {
    const stale = flat(Q1).filter((b) => b.date <= "2024-02-20");
    const r2 = run({ sessions: Q1, members: [member("A", "2000-01-01", flat(Q1)), member("S", "2000-01-01", stale)] });
    const f = r2.members.find((m) => m.symbol === "S")!.flags.find((x) => x.kind === "stale")!;
    expect(f.caution).toBe(true);
    expect(f.text).toMatch(/20 Feb 2024/);
  });
});

describe("a member with no data is excluded and named", () => {
  it("when the read failed", () => {
    const r = run({ sessions: Q1, members: [member("A", "2000-01-01", flat(Q1)), member("X", "2000-01-01", null, { error: "HTTP 404" })] });
    expect(r.excluded).toEqual([expect.objectContaining({ symbol: "X", reason: expect.stringContaining("HTTP 404") })]);
    expect(r.members.map((m) => m.symbol)).toEqual(["A"]);
    expect(r.lines.find((l) => l.id === "new_wave")!.membersNow).toBe(1);
  });

  it("when the provider answered with nothing", () => {
    const r = run({ sessions: Q1, members: [member("A", "2000-01-01", flat(Q1)), member("Y", "2000-01-01", [])] });
    expect(r.excluded[0].reason).toMatch(/no daily close/);
  });

  it("and the whole read fails loudly when no member has data, or no calendar exists", () => {
    expect(() => run({ sessions: Q1, members: [member("X", "2000-01-01", null)] })).toThrow(/no member/);
    expect(() => run({ sessions: Q1, benchmarks: [{ symbol: "^KS11", label: "KOSPI", bars: null }], members: [member("A", "2000-01-01", flat(Q1))] })).toThrow(/calendar/);
  });
});

describe("KRX holidays", () => {
  // Chuseok 2026: Sep 24–25 are published holidays; Sep 26 is a Saturday.
  const sept = weekdays("2026-09-01", "2026-09-30", KR2026.dates);

  it("drop a benchmark bar dated on a published holiday or weekend", () => {
    const printed = [...sept, "2026-09-24", "2026-09-26"].sort();
    const cal = krxCalendar([{ symbol: "^KS11", label: "KOSPI", bars: flat(printed) }], KR2026, "2026-09-30");
    expect(cal.offSessionBars).toEqual(["2026-09-24", "2026-09-26"]);
    expect(cal.sessions).not.toContain("2026-09-24");
    expect(cal.sessions).toEqual(sept);
  });

  it("name a published session no benchmark printed, and do not invent it", () => {
    const printed = sept.filter((d) => d !== "2026-09-23");
    const cal = krxCalendar([{ symbol: "^KS11", label: "KOSPI", bars: flat(printed) }], KR2026, "2026-09-30");
    expect(cal.unprintedSessions).toEqual(["2026-09-23"]);
    expect(cal.sessions).not.toContain("2026-09-23");
  });

  it("ignore a member bar on a holiday", () => {
    const A = [...bars(sept, () => 100), { date: "2026-09-25", close: 500 }].sort((a, b) => a.date.localeCompare(b.date));
    const r = run({ sessions: sept, holidays: KR2026, members: [member("A", "2000-01-01", A)] });
    expect(r.dates).not.toContain("2026-09-25");
    expect(r.lines[0].levels.every((v) => v === 100)).toBe(true);
    expect(r.members[0].flags.some((f) => f.kind === "break")).toBe(false);
  });

  it("decide whether the month is over", () => {
    expect(monthComplete("2026-09-29", KR2026)).toBe(false); // the 30th is a session
    expect(monthComplete("2026-09-30", KR2026)).toBe(true);
    expect(monthComplete("2026-12-30", KR2026)).toBe(true); // Dec 31 is the year-end closure
    expect(monthComplete("2024-05-30", NONE)).toBe(false); // outside the list: weekdays only
  });
});

describe("the ±30% rule", () => {
  // A's provider close halves on Feb 14 — an unadjusted 2:1 — and stays there.
  const A = bars(Q1, (d) => (d >= "2024-02-14" ? 50 : 100));
  const B = bars(Q1, (d) => (d >= "2024-02-20" ? 110 : 100));
  const r = run({ sessions: Q1, members: [member("A", "2000-01-01", A, { splits: [{ date: "2024-02-22", ratio: "2:1" }] }), member("B", "2000-01-01", B)] });

  it("takes the member out of the one interval containing the break, and back in after", () => {
    const a = r.members.find((m) => m.symbol === "A")!;
    expect(a.breaks).toEqual([{ date: "2024-02-14", sessions: 1, move: -0.5, outFrom: "2024-01-31", outTo: "2024-02-29" }]);
    expect(r.lines[0].counts).toEqual([
      { from: "2024-01-02", n: 2 },
      { from: "2024-01-31", n: 1 },
      { from: "2024-02-29", n: 2 },
    ]);
    // February is B alone: +10%, never the fake −50% half-loss.
    expect(levelOn(r, "new_wave", "2024-02-29")).toBe(110);
    expect(a.inIndexNow).toBe(true);
  });

  it("explains the break with the provider's own split record, in amber", () => {
    const f = r.members.find((m) => m.symbol === "A")!.flags.find((x) => x.kind === "break")!;
    expect(f.caution).toBe(true);
    expect(f.text).toMatch(/−?-?50\.0%.*14 Feb 2024.*2:1 split on 22 Feb 2024/);
  });

  it("withholds the member's own return across the break", () => {
    const a = r.members.find((m) => m.symbol === "A")!;
    expect(a.returns["1m"]).toBeNull(); // Feb 5 → Mar 5 spans Feb 14
  });

  it("does not treat an exact limit-up day as a break", () => {
    const up = bars(Q1, (d) => (d >= "2024-02-14" ? 130 : 100));
    const r2 = run({ sessions: Q1, members: [member("U", "2000-01-01", up)] });
    expect(r2.members[0].breaks).toEqual([]);
    expect(levelOn(r2, "new_wave", "2024-03-05")).toBe(130);
  });

  /**
   * Two real closes are not always two consecutive sessions: the provider
   * misses bars (every member lacks 2025-09-19). Over k sessions a real price
   * can move up to 1.3^k − 1 or down to 0.7^k − 1, so the limit compounds over
   * the sessions between the bars — a real two-day gain is not a corporate
   * action because the provider skipped the day in between.
   */
  it("compounds the limit over a session the provider has no bar for — a real two-day +40% is a price", () => {
    // The provider skips Feb 13 for G alone; the real closes go 100 → 118 → 140.
    const G = bars(Q1, (d) => (d >= "2024-02-14" ? 140 : d >= "2024-02-13" ? 118 : 100)).filter((b) => b.date !== "2024-02-13");
    const r5 = run({ sessions: Q1, members: [member("G", "2000-01-01", G), member("B", "2000-01-01", flat(Q1))] });
    const g = r5.members.find((m) => m.symbol === "G")!;
    expect(g.breaks).toEqual([]);
    expect(g.flags.some((f) => f.kind === "break")).toBe(false);
    expect(levelOn(r5, "new_wave", "2024-02-29")).toBe(120); // 100 × (1.4 + 1.0) / 2 — the gain is booked
    expect(g.returns.mom).toBeCloseTo(0.4, 12); // Jan 31 → Feb 29, not withheld
    // Kept as a price, and said so — neutrally, since the index holds it as usual.
    const f = g.flags.find((x) => x.kind === "gap_move")!;
    expect(f.caution).toBe(false);
    expect(f.text).toMatch(/\+40\.0% over 2 sessions to 14 Feb 2024 \(no provider bar on 13 Feb 2024\)/);
  });

  it("still breaks a move beyond the compounded limit, and says over how many sessions", () => {
    // −60% across one missing session: two limit-down days reach only −51%.
    const D = bars(Q1, (d) => (d >= "2024-02-14" ? 40 : 100)).filter((b) => b.date !== "2024-02-13");
    const r6 = run({ sessions: Q1, members: [member("D", "2000-01-01", D), member("B", "2000-01-01", flat(Q1))] });
    const d = r6.members.find((m) => m.symbol === "D")!;
    expect(d.breaks).toHaveLength(1);
    expect(d.breaks[0]).toMatchObject({ date: "2024-02-14", sessions: 2, outFrom: "2024-01-31", outTo: "2024-02-29" });
    expect(d.breaks[0].move).toBeCloseTo(-0.6, 12);
    const f = d.flags.find((x) => x.kind === "break")!;
    expect(f.caution).toBe(true);
    expect(f.text).toMatch(/−60\.0% over 2 sessions to 14 Feb 2024 \(no provider bar on 13 Feb 2024\), beyond KRX's ±30% daily limit compounded over 2 sessions/);
  });

  it("puts the compounded limit exactly at two limit days in a row", () => {
    const across = (close: number) => {
      const X = bars(Q1, (d) => (d >= "2024-02-14" ? close : 100)).filter((b) => b.date !== "2024-02-13");
      return run({ sessions: Q1, members: [member("X", "2000-01-01", X)] }).members[0].breaks.length;
    };
    expect(across(169)).toBe(0); // 1.3² − 1 = +69%: two limit-up days
    expect(across(49)).toBe(0); // 0.7² − 1 = −51%: two limit-down days
    expect(across(171)).toBe(1);
    expect(across(48)).toBe(1);
  });

  it("keeps a break the member was never held across neutral, and costs it nothing", () => {
    // Listed Jan 15, halves Jan 22 — inside (Jan 2, Jan 31], an interval that
    // began before it listed. It first joins at Jan 31, after the break.
    const L = bars(Q1.filter((d) => d >= "2024-01-15"), (d) => (d >= "2024-01-22" ? 50 : 100));
    const r4 = run({ sessions: Q1, members: [member("A", "2000-01-01", flat(Q1)), member("L", "2024-01-15", L)] });
    const l = r4.members.find((m) => m.symbol === "L")!;
    const f = l.flags.find((x) => x.kind === "break")!;
    expect(f.caution).toBe(false);
    expect(f.text).toMatch(/before the member was first held/);
    expect(l.breaks).toEqual([]);
    expect(l.joined).toBe("2024-01-31");
    expect(r4.lines[0].counts.at(-1)).toEqual({ from: "2024-01-31", n: 2 });
  });

  it("words a break in the month still running as out 'to date', not to a rebalance that has not happened", () => {
    const open = run({ sessions: Q1, closedThrough: "2024-02-20", members: [member("A", "2000-01-01", A), member("B", "2000-01-01", B)] });
    expect(open.monthComplete).toBe(false);
    const f = open.members.find((m) => m.symbol === "A")!.flags.find((x) => x.kind === "break")!;
    expect(f.caution).toBe(true);
    expect(f.text).toMatch(/from the 31 Jan 2024 rebalance to date \(the month is still open\)/);
    expect(f.text).not.toMatch(/20 Feb 2024 one/);
    // …and the completed month keeps naming its closing rebalance.
    expect(r.members.find((m) => m.symbol === "A")!.flags.find((x) => x.kind === "break")!.text).toMatch(/to the 29 Feb 2024 one/);
  });

  it("holds a line flat, and says so, when its only member sits an interval out", () => {
    const r3 = run({ sessions: Q1, members: [member("A", "2000-01-01", A)] });
    expect(r3.lines[0].flat).toEqual([{ from: "2024-01-31", to: "2024-02-29" }]);
    expect(levelOn(r3, "new_wave", "2024-02-29")).toBe(100);
  });
});

/**
 * The Companies tab draws each stock against its own index, so it asks the
 * fold for each member's closes. Opt-in: the equity-index route would ship
 * five years of every member's closes for nothing.
 */
describe("member series, on request", () => {
  // H halves on Jan 22, before it is first held (it lists Jan 15 and joins
  // Jan 31): `breaks` leaves that out because it costs the index nothing, but
  // a chart rebased across it would draw a crash.
  const H = bars(Q1.filter((d) => d >= "2024-01-15"), (d) => (d >= "2024-01-22" ? 50 : 100));
  const A = bars(Q1, (d, i) => 100 + i);
  const members = [member("A", "2000-01-01", A), member("H", "2024-01-15", H)];

  it("is absent unless asked for", () => {
    const r = run({ sessions: Q1, members });
    expect(r.members.every((m) => m.series === undefined)).toBe(true);
  });

  it("carries each member's close on every session of `dates`, null before its first close", () => {
    const r = run({ sessions: Q1, members, memberSeries: true });
    const a = r.members.find((m) => m.symbol === "A")!;
    const h = r.members.find((m) => m.symbol === "H")!;
    expect(a.series!.closes).toHaveLength(r.dates.length);
    expect(a.series!.closes[0]).toBe(100);
    expect(a.series!.closes.at(-1)).toBe(100 + Q1.length - 1);
    expect(h.series!.closes[r.dates.indexOf("2024-01-12")]).toBeNull();
    expect(h.series!.closes[r.dates.indexOf("2024-01-15")]).toBe(100);
  });

  it("names every break, including one before the member was first held", () => {
    const r = run({ sessions: Q1, members, memberSeries: true });
    const h = r.members.find((m) => m.symbol === "H")!;
    expect(h.breaks).toEqual([]);
    expect(h.series!.breakDates).toEqual(["2024-01-22"]);
  });

  it("changes nothing else", () => {
    const off = run({ sessions: Q1, members });
    const on = run({ sessions: Q1, members, memberSeries: true });
    expect(on.lines).toEqual(off.lines);
    expect(on.members.map(({ series: _s, ...m }) => m)).toEqual(off.members);
  });
});

describe("a delisting", () => {
  const C = bars(Q1, (d) => (d >= "2024-02-05" ? 90 : 100)).filter((b) => b.date <= "2024-02-14");
  const base = [member("A", "2000-01-01", flat(Q1)), member("B", "2000-01-01", flat(Q1))];
  const declared = run({ sessions: Q1, members: [...base, member("C", "2000-01-01", C, { delistedAfter: "2024-02-14" })] });
  const undeclared = run({ sessions: Q1, members: [...base, member("C", "2000-01-01", C)] });

  it("carries the last close to the next month-end, then drops the member", () => {
    // Levels ship rounded to 2 dp; the arithmetic behind them is exact.
    expect(levelOn(declared, "new_wave", "2024-02-29")).toBeCloseTo((100 * (1 + 1 + 0.9)) / 3, 2);
    expect(declared.lines[0].counts.at(-1)).toEqual({ from: "2024-02-29", n: 2 });
    expect(declared.members.find((m) => m.symbol === "C")!.inIndexNow).toBe(false);
  });

  it("never rewrites the past — every level before the drop matches a run that kept it", () => {
    const i = declared.dates.indexOf("2024-02-29");
    expect(declared.lines[0].levels.slice(0, i + 1)).toEqual(undeclared.lines[0].levels.slice(0, i + 1));
    expect(declared.members.find((m) => m.symbol === "C")!.joined).toBe("2024-01-02");
  });

  it("is stated, not flagged as stale", () => {
    const flags = declared.members.find((m) => m.symbol === "C")!.flags;
    expect(flags.some((f) => f.kind === "stale")).toBe(false);
    expect(flags.find((f) => f.kind === "delisted")?.caution).toBe(false);
    expect(undeclared.members.find((m) => m.symbol === "C")!.flags.some((f) => f.kind === "stale" && f.caution)).toBe(true);
  });

  /**
   * What actually happens with this provider. Yahoo drops a delisted KRX
   * ticker (091990.KQ answers HTTP 404 "No data found, symbol may be
   * delisted"), and a member with no data can only be excluded — so it falls
   * out of every past level. That is survivorship bias; the fold must name it
   * as such, not pass it off as an ordinary failed read.
   */
  it("loses a member from every past level once the provider drops its history — and names it survivorship bias", () => {
    const gone = run({ sessions: Q1, members: [...base, member("C", "2000-01-01", null, { delistedAfter: "2024-02-14", error: "HTTP 404", gone: true })] });
    expect(gone.excluded).toEqual([
      expect.objectContaining({
        symbol: "C",
        gone: true,
        reason: expect.stringMatching(/delisted after 14 Feb 2024.*no longer serves its history \(HTTP 404\).*every past level.*survivorship/),
      }),
    ]);
    // Every level is now a run that never held C…
    expect(gone.lines[0].levels).toEqual(run({ sessions: Q1, members: base }).lines[0].levels);
    // …where the read that still had C's bars kept its −10% in the past.
    expect(gone.lines[0].levels).not.toEqual(declared.lines[0].levels);
  });

  it("does not call a transient failure of a delisted member's read permanent", () => {
    const blip = run({ sessions: Q1, members: [...base, member("C", "2000-01-01", null, { delistedAfter: "2024-02-14", error: "HTTP 429" })] });
    expect(blip.excluded[0].gone).toBeUndefined();
    expect(blip.excluded[0].reason).toMatch(/read failed \(HTTP 429\)/);
  });

  /**
   * KRX lifts the price limit in the liquidation-trading window before a
   * delisting (정리매매, seven sessions). The collapse there is the loss a
   * holder took; read as a "break", it would sit the member out of that month
   * and erase the loss from the index.
   */
  it("books the liquidation-window collapse as a loss, not a break", () => {
    // Last trading day Thu 22 Feb; the window is its last seven sessions, 14–22 Feb.
    const L = bars(Q1, (d) => (d >= "2024-02-20" ? 10 : d >= "2024-02-14" ? 40 : 100)).filter((b) => b.date <= "2024-02-22");
    const liq = run({ sessions: Q1, members: [...base, member("L", "2000-01-01", L, { delistedAfter: "2024-02-22" })] });
    const l = liq.members.find((m) => m.symbol === "L")!;
    expect(l.breaks).toEqual([]);
    expect(l.flags.some((f) => f.kind === "break")).toBe(false);
    // Held through February, carried at its last close of 10 to the month-end, then dropped.
    expect(levelOn(liq, "new_wave", "2024-02-29")).toBe(70); // 100 × (1 + 1 + 0.1) / 3
    expect(liq.lines[0].counts.at(-1)).toEqual({ from: "2024-02-29", n: 2 });
    // Undeclared, the same bars read as two corporate actions.
    const undeclaredL = run({ sessions: Q1, members: [...base, member("L", "2000-01-01", L)] });
    expect(undeclaredL.members.find((m) => m.symbol === "L")!.breaks.map((b) => b.date)).toEqual(["2024-02-14", "2024-02-20"]);
  });

  it("applies the limit again before the window opens", () => {
    // The same −60% one session earlier (13 Feb) is outside the seven sessions.
    const E = bars(Q1, (d) => (d >= "2024-02-13" ? 40 : 100)).filter((b) => b.date <= "2024-02-22");
    const early = run({ sessions: Q1, members: [...base, member("E", "2000-01-01", E, { delistedAfter: "2024-02-22" })] });
    expect(early.members.find((m) => m.symbol === "E")!.breaks.map((b) => b.date)).toEqual(["2024-02-13"]);
  });
});

describe("benchmarks", () => {
  // A moving benchmark with four lead-in sessions before the base.
  const K = bars(Q1, (_, i) => 1000 + 10 * i);
  const close = (d: string) => K.find((x) => x.date === d)!.close;
  const r = run({ sessions: Q1, baseDate: "2024-01-08", benchmarks: [{ symbol: "^KS11", label: "KOSPI", bars: K }], members: [member("A", "2000-01-01", flat(Q1))] });
  const b = r.benchmarks[0];

  it("re-base to 100 on the base date, not on the first bar fetched", () => {
    expect(r.dates[0]).toBe("2024-01-08");
    expect(b.levels![0]).toBe(100);
    const i = r.dates.indexOf("2024-02-29");
    expect(b.levels![i]).toBeCloseTo((close("2024-02-29") / close("2024-01-08")) * 100, 2);
  });

  it("return what their closes say", () => {
    for (const p of r.periods) {
      if (p.from == null || p.to == null) continue;
      expect(b.returns[p.id], p.id).toBeCloseTo(close(p.to) / close(p.from) - 1, 12);
    }
  });
});

describe("rebaseAt — a benchmark re-based at a line's own, later base", () => {
  it("reads 100 at that base, and nothing before it", () => {
    expect(rebaseAt([50, 200, null, 300], 1)).toEqual([null, 100, null, 150]);
  });

  it("draws no comparison when the benchmark has no level at that base", () => {
    expect(rebaseAt([100, null, 121], 1)).toBeNull();
  });
});

describe("periods", () => {
  // Jul 2025 → 29 Sep 2026, with KRX's own year-end closure on 2025-12-31.
  const days = weekdays("2025-07-01", "2026-09-29", [...KR2026.dates, "2025-12-31"]);
  const r = run({ sessions: days, holidays: KR2026, members: [member("A", "2000-01-01", bars(days, (_, i) => 100 + i * 0.1))] });
  const by = Object.fromEntries(r.periods.map((p) => [p.id, p]));

  it("end MoM, QoQ and YoY at the last complete month", () => {
    expect(r.monthComplete).toBe(false);
    expect(by.mom).toMatchObject({ from: "2026-07-31", to: "2026-08-31", detail: "Aug 2026" });
    expect(by.qoq).toMatchObject({ from: "2026-03-31", to: "2026-06-30", detail: "2Q26" });
    expect(by.yoy).toMatchObject({ from: "2025-08-29", to: "2026-08-31" });
  });

  it("run YTD and the trailing windows to the latest close", () => {
    expect(by.ytd).toMatchObject({ from: "2025-12-30", to: "2026-09-29" });
    expect(by["1m"]).toMatchObject({ from: "2026-08-28", to: "2026-09-29" }); // Aug 29 is a Saturday
    expect(by["1y"].from).toBe("2025-09-29");
  });

  it("returns null for a line that had not started", () => {
    const late = run({ sessions: days, holidays: KR2026, members: [member("A", "2026-05-04", flat(days.filter((d) => d >= "2026-05-04")))] });
    const line = late.lines[0];
    expect(line.returns.yoy).toBeNull();
    expect(line.returns["1m"]).toBeCloseTo(0, 12);
  });
});

describe("the session clock", () => {
  it("counts today's close only from 17:00 KST", () => {
    expect(krxClosedThrough(Date.UTC(2026, 8, 29, 7, 59))).toBe("2026-09-28"); // 16:59 KST
    expect(krxClosedThrough(Date.UTC(2026, 8, 29, 8, 0))).toBe("2026-09-29"); // 17:00 KST
    expect(krxClosedThrough(Date.UTC(2026, 8, 28, 20, 0))).toBe("2026-09-28"); // 05:00 KST on the 29th
  });

  it("does not take a college-entrance-exam day's 16:00 price as its close", () => {
    // CSAT day (2025-11-13): KRX opened at 10:00 and closed at 16:30, so at
    // 16:15 the day's bar was still live. The old 16:00 cutoff read it as final.
    expect(krxClosedThrough(Date.UTC(2025, 10, 13, 7, 15))).toBe("2025-11-12"); // 16:15 KST
    expect(krxClosedThrough(Date.UTC(2025, 10, 13, 7, 45))).toBe("2025-11-12"); // 16:45 KST, just closed
    expect(krxClosedThrough(Date.UTC(2025, 10, 13, 8, 0))).toBe("2025-11-13"); // 17:00 KST
  });

  it("drops a bar after the closed-through date", () => {
    const r = run({ sessions: Q1, closedThrough: "2024-03-04", members: [member("A", "2000-01-01", flat(Q1))] });
    expect(r.asOf).toBe("2024-03-04");
  });
});
