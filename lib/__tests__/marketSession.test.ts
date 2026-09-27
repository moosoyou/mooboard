import { describe, it, expect } from "vitest";
import { sessionForMarket } from "../marketSession";
import { EXCHANGE_HOLIDAYS, APPROXIMATE_YEARS, HOLIDAY_HORIZON } from "../marketHolidays.generated";

const YEAR = new Date().getUTCFullYear();
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/** Good Friday (a Friday) for `year` — a US market holiday that is NOT a federal
 * holiday, so it proves the US override without weekend ambiguity. */
function goodFriday(year: number): string {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  const easter = new Date(Date.UTC(year, month - 1, day));
  easter.setUTCDate(easter.getUTCDate() - 2);
  return ymd(easter);
}

function secondMondayOct(year: number): string {
  const d = new Date(Date.UTC(year, 9, 1));
  let mondays = 0;
  while (true) {
    if (d.getUTCDay() === 1) { mondays++; if (mondays === 2) break; }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return ymd(d);
}

describe("US exchange-holiday override (generated set)", () => {
  it("adds Good Friday (NYSE closes, not a federal holiday)", () => {
    expect(EXCHANGE_HOLIDAYS.us).toContain(goodFriday(YEAR));
  });
  it("drops Veterans Day (Nov 11) — NYSE stays open", () => {
    expect(EXCHANGE_HOLIDAYS.us).not.toContain(`${YEAR}-11-11`);
  });
  it("drops Columbus Day (2nd Mon of Oct) — NYSE stays open", () => {
    expect(EXCHANGE_HOLIDAYS.us).not.toContain(secondMondayOct(YEAR));
  });
  it("keeps Christmas", () => {
    expect(EXCHANGE_HOLIDAYS.us).toContain(`${YEAR}-12-25`);
  });
  it("never closes on Dec 31 (New-Year-on-Saturday is not observed by NYSE)", () => {
    expect(EXCHANGE_HOLIDAYS.us.filter((d) => d.endsWith("-12-31"))).toEqual([]);
  });
  it("contains only weekday closures (weekends are handled by the weekend gate)", () => {
    const weekendDates = EXCHANGE_HOLIDAYS.us.filter((d) => {
      const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
      return dow === 0 || dow === 6;
    });
    expect(weekendDates).toEqual([]);
  });
  it("has 9–10 closures per year (10 NYSE holidays; 9 when New Year falls on Sat)", () => {
    const byYear: Record<string, number> = {};
    for (const d of EXCHANGE_HOLIDAYS.us) byYear[d.slice(0, 4)] = (byYear[d.slice(0, 4)] ?? 0) + 1;
    for (const n of Object.values(byYear)) {
      expect(n).toBeGreaterThanOrEqual(9);
      expect(n).toBeLessThanOrEqual(10);
    }
  });
});

describe("holiday-aware session gate", () => {
  it("US is Closed on Good Friday during market hours (holiday, not weekend)", () => {
    // Good Friday is always a Friday; 15:00Z ≈ 11:00 ET (EDT), mid-session.
    const s = sessionForMarket("us", new Date(`${goodFriday(YEAR)}T15:00:00Z`));
    expect(s.state).toBe("closed");
  });

  it("US is Open on a normal trading weekday during market hours", () => {
    // First Mon–Fri in Feb (2nd–13th, before Presidents' Day) not in the set.
    const usSet = new Set(EXCHANGE_HOLIDAYS.us);
    let open: string | null = null;
    for (let day = 2; day <= 13; day++) {
      const d = new Date(Date.UTC(YEAR, 1, day));
      const wd = d.getUTCDay();
      const iso = ymd(d);
      if (wd >= 1 && wd <= 5 && !usSet.has(iso)) { open = iso; break; }
    }
    expect(open).not.toBeNull();
    const s = sessionForMarket("us", new Date(`${open}T15:00:00Z`));
    expect(s.state).toBe("open");
  });
});

describe("CN honesty", () => {
  it("is labelled approximate in a year SSE hasn't published a notice for (rules only)", () => {
    const year = APPROXIMATE_YEARS.cn[0];
    expect(year).toBeDefined();
    const s = sessionForMarket("cn", new Date(`${year}-07-15T02:00:00Z`)); // ~10:00 CST
    expect(s.approx).toBe(true);
    expect(s.label.toLowerCase()).toContain("approx");
  });

  it("is labelled approximate beyond the generated horizon (no holiday data at all)", () => {
    for (const id of ["cn", "us"] as const) {
      const s = sessionForMarket(id, new Date(`${HOLIDAY_HORIZON.end + 1}-07-15T14:00:00Z`));
      expect(s.approx, id).toBe(true);
    }
  });
});

// Next week's real exchange calendar (Mon 2026-09-28 – Fri 2026-10-02 and the
// week after). Pinned against the committed file, so skipped once a rebuild
// rolls the horizon past 2026 (the data tests pin the generator itself).
describe.skipIf(HOLIDAY_HORIZON.start > 2026)("KRX / SSE 2026 closures in the session gate", () => {
  it("KR is Closed on Mon 5 Oct (substitute for National Foundation Day, Sat 3 Oct)", () => {
    const s = sessionForMarket("kr", new Date("2026-10-05T01:00:00Z")); // 10:00 KST
    expect(s.state).toBe("closed");
    expect(s.approx).toBeUndefined(); // KRX-published year → exact
  });

  it("KR is Open the next day (Tue 6 Oct) during hours", () => {
    expect(sessionForMarket("kr", new Date("2026-10-06T01:00:00Z")).state).toBe("open");
  });

  it("CN is Closed Mon 5 – Wed 7 Oct (Golden Week) and Open again Thu 8 Oct", () => {
    for (const day of ["05", "06", "07"]) {
      const s = sessionForMarket("cn", new Date(`2026-10-${day}T02:00:00Z`)); // 10:00 CST
      expect(s.state, `2026-10-${day}`).toBe("closed");
    }
    const reopen = sessionForMarket("cn", new Date("2026-10-08T02:00:00Z"));
    expect(reopen.state).toBe("open");
    expect(reopen.approx).toBeUndefined(); // SSE-published year → no "approx" label
    expect(reopen.label).toBe("China A-shares: Open");
  });

  it("CN is Open on Children's Day (Mon 1 Jun) — a partial observance, not a closure", () => {
    expect(sessionForMarket("cn", new Date("2026-06-01T02:00:00Z")).state).toBe("open");
  });
});

describe("TSE hours (afternoon session to 15:30 since 2024-11-05)", () => {
  // Thu 1 Oct 2026 — an ordinary TSE trading day. JST = UTC+9, no DST.
  it("is Open at 15:15 JST (the old 15:00 close said Closed)", () => {
    expect(sessionForMarket("jp", new Date("2026-10-01T06:15:00Z")).state).toBe("open");
  });
  it("is Closed at 15:30 JST", () => {
    expect(sessionForMarket("jp", new Date("2026-10-01T06:30:00Z")).state).toBe("closed");
  });
});
