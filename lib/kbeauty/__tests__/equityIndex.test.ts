import { describe, expect, it } from "vitest";
import {
  computeEquityIndex,
  krxCalendar,
  krxClosedThrough,
  monthComplete,
  PERIOD_IDS,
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
    expect(a.breaks).toEqual([{ date: "2024-02-14", move: -0.5, outFrom: "2024-01-31", outTo: "2024-02-29" }]);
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
