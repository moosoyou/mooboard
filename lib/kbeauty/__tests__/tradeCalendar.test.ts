/// <reference path="../../../node_modules/date-chinese/types/index.d.ts" />
import { describe, expect, it } from "vitest";
import { CalendarChinese, CalendarKorean } from "date-chinese";
import { EXCHANGE_CLOSURES } from "../../../scripts/exchange-closures.mjs";
import { CALENDAR_YEARS, FESTIVALS, calendarDeclared, calendarShift, festivalDaysOff, festivalWorkdays, festivalWorkdaysOff, splitsFestivalPair } from "../tradeCalendar";
import {
  addMonths,
  expectedLatest,
  monthsBetween,
  nextRelease,
  periodFromApi,
  periodRange,
  quarterKey,
  releaseDateOf,
} from "../tradePeriods";

const dow = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

describe("the declared Seollal / Chuseok table", () => {
  it("covers the current year in Seoul — past its last year the flag would vanish without a word", () => {
    // Outside CALENDAR_YEARS calendarShift() returns null, which reads exactly
    // like "no shift": a Sep 2028 month moved by Chuseok would go unflagged.
    // This fails from 1 January of the first undeclared year — the reminder
    // to add next year's row each December, alongside the KRX closure list.
    const seoulYear = new Date(Date.now() + 9 * 3_600_000).getUTCFullYear();
    expect(CALENDAR_YEARS.to, `add ${seoulYear}'s Seollal and Chuseok to FESTIVALS in lib/kbeauty/tradeCalendar.ts`).toBeGreaterThanOrEqual(seoulYear);
  });

  it("has one of each festival for every year it claims", () => {
    for (let y = CALENDAR_YEARS.from; y <= CALENDAR_YEARS.to; y++) {
      const rows = FESTIVALS.filter((f) => f.day.startsWith(String(y)));
      expect(rows.map((r) => r.festival).sort(), String(y)).toEqual(["Chuseok", "Seollal"]);
    }
  });

  it("puts Seollal in January or February and Chuseok in September or October", () => {
    for (const f of FESTIVALS) {
      const m = Number(f.day.slice(5, 7));
      expect(f.festival === "Seollal" ? [1, 2] : [9, 10], f.day).toContain(m);
    }
  });

  /**
   * The substitute-holiday rule (관공서의 공휴일에 관한 규정 art. 3, for these
   * festivals from Chuseok 2014): a span overlapping a Sunday or another public
   * holiday adds exactly one substitute day; otherwise none. Saturday does not
   * count for these two festivals. Recomputed here so a mistyped row fails.
   */
  it("carries a substitute exactly when the span overlaps a Sunday or National Foundation Day", () => {
    for (const f of FESTIVALS) {
      if (f.day < "2014-09-01") continue; // the rule began with Chuseok 2014
      const span = festivalDaysOff({ ...f, substitute: [], temporary: [] });
      const owes = span.some((d) => dow(d) === 0 || d.slice(5) === "10-03");
      expect((f.substitute ?? []).length, f.day).toBe(owes ? 1 : 0);
      for (const s of f.substitute ?? []) {
        expect(s > span[span.length - 1], f.day).toBe(true);
        expect([0, 6], `${s} is a weekend`).not.toContain(dow(s));
      }
    }
  });

  it("matches KRX's published 2026 and 2027 closures day for day", () => {
    const krx = EXCHANGE_CLOSURES.kr as Record<number, string[]>;
    for (const f of FESTIVALS.filter((x) => x.day >= "2026")) {
      for (const d of festivalWorkdaysOff(f)) expect(krx[Number(d.slice(0, 4))], d).toContain(d);
      // …and KRX closes no other weekday inside the festival's months that the
      // table would have to explain.
      const span = festivalDaysOff(f);
      for (const d of krx[Number(f.day.slice(0, 4))].filter((x) => x >= span[0] && x <= span[span.length - 1])) {
        expect(festivalWorkdaysOff(f), d).toContain(d);
      }
    }
  });

  it("reaches back to 2002, the long run's first year, with no substitute or temporary day before Chuseok 2014", () => {
    // From 1991 to the rule of 5 Nov 2013 there were no substitute holidays, and
    // the one temporary holiday of 2002-2013 (1 Jul 2002) was next to no festival.
    expect(CALENDAR_YEARS.from).toBe(2002);
    const early = FESTIVALS.filter((f) => f.day < "2014-09-01");
    expect(early).toHaveLength(25); // 2002-2013, and Seollal 2014
    for (const f of early) expect([f.substitute, f.temporary], f.day).toEqual([undefined, undefined]);
    // Chuseok 2009 fell on National Foundation Day (Sat 3 Oct): Fri 2 Oct was the one working day it took.
    expect(festivalWorkdaysOff(FESTIVALS.find((f) => f.day === "2009-10-03")!)).toEqual(["2009-10-02"]);
  });

  it("agrees, all 52 dates 2002-2027, with the Korean lunar calendar recomputed from the sky (date-chinese, KST) — the second source, re-run here", () => {
    // date-chinese is a devDependency of its own (date-holidays reads it too). Its Korean calendar is the lunar
    // calendar on Seoul's meridian: month 1 opens at the new moon before the sun's 330° term,
    // month 8 holds the autumn equinox; lunar 1/1 is Seollal and 8/15 Chuseok.
    const pad = (n: number) => String(n).padStart(2, "0");
    const solar = (cal: CalendarChinese, y: number, month: number, day: number) => {
      const g = cal.set(0, 0, month, 0, day).toGregorian(y);
      return `${g.year}-${pad(g.month)}-${pad(g.day)}`;
    };
    for (const f of FESTIVALS) {
      const y = Number(f.day.slice(0, 4));
      expect(solar(new CalendarKorean(), y, f.festival === "Seollal" ? 1 : 8, f.festival === "Seollal" ? 1 : 15), `${f.festival} ${y}`).toBe(f.day);
    }
    expect(FESTIVALS).toHaveLength(52);
    // The Chinese calendar (Beijing time) is no check: Seollal 2027's new moon falls at 23:56 in
    // Beijing and 00:56 in Seoul, so it says 6 Feb.
    expect(solar(new CalendarChinese(), 2027, 1, 1)).toBe("2027-02-06");
  });

  it("counts Hangul Day (9 Oct) as a day off anyway only from 2013 — it was a working day from 1991 to 2012", () => {
    // No span of 2002-2012 reached 9 Oct; the rule is checked on spans placed there.
    expect(festivalWorkdaysOff({ festival: "Chuseok", day: "2012-10-09" })).toEqual(["2012-10-08", "2012-10-09", "2012-10-10"]);
    expect(festivalWorkdaysOff({ festival: "Chuseok", day: "2013-10-09" })).toEqual(["2013-10-08", "2013-10-10"]);
    expect(FESTIVALS.filter((f) => f.day < "2013").flatMap(festivalDaysOff).some((d) => d.endsWith("-10-09"))).toBe(false);
  });

  it("does not count a day that was a holiday anyway (Chuseok eve 2017 was National Foundation Day)", () => {
    const c2017 = FESTIVALS.find((f) => f.day === "2017-10-04")!;
    expect(festivalDaysOff(c2017)).toContain("2017-10-03");
    expect(festivalWorkdaysOff(c2017)).not.toContain("2017-10-03");
    expect(festivalWorkdaysOff(c2017)).toEqual(["2017-10-02", "2017-10-04", "2017-10-05", "2017-10-06"]);
  });
});

describe("calendar-shift flags", () => {
  it("counts working days per month", () => {
    expect(festivalWorkdays("2026-09")).toEqual({ Seollal: 0, Chuseok: 2 }); // Thu 24, Fri 25
    expect(festivalWorkdays("2025-10")).toEqual({ Seollal: 0, Chuseok: 3 }); // Mon 6 - Wed 8
    expect(festivalWorkdays("2025-01")).toEqual({ Seollal: 4, Chuseok: 0 }); // 27 (temporary) - 30
    expect(festivalWorkdays("2013-09")).toEqual({ Seollal: 0, Chuseok: 3 }); // Wed 18 - Fri 20
    expect(festivalWorkdays("2001-09")).toBeNull();
  });

  it("flags both months when a festival changes month, with the direction", () => {
    expect(calendarShift("2026-09")).toMatchObject({ festival: "Chuseok", workdays: 2, priorWorkdays: 0, pair: ["2026-09", "2026-10"] });
    expect(calendarShift("2026-10")).toMatchObject({ festival: "Chuseok", workdays: 0, priorWorkdays: 3 });
    expect(calendarShift("2026-01")).toMatchObject({ festival: "Seollal", workdays: 0, priorWorkdays: 4, pair: ["2026-01", "2026-02"] });
    expect(calendarShift("2026-02")).toMatchObject({ festival: "Seollal", workdays: 3, priorWorkdays: 0 });
  });

  it("does not flag a one-day slide across a weekend", () => {
    // Chuseok took Mon-Wed in Sep 2021 and Fri + substitute Mon in Sep 2022.
    expect(festivalWorkdays("2021-09")!.Chuseok).toBe(3);
    expect(festivalWorkdays("2022-09")!.Chuseok).toBe(2);
    expect(calendarShift("2022-09")).toBeNull();
  });

  it("names the pair to read with an en dash, as every month range on the board is written", () => {
    // The chart readout folds the pair's figure into this clause ("… combined YoY: +23.7%.", ExportsBits.ShiftNote).
    expect(calendarShift("2026-09")!.note).toMatch(/; read the Sep–Oct combined YoY\.$/);
    expect(calendarShift("2026-09")!.note).not.toMatch(/Sep-Oct/);
  });

  it("never flags a window holding both months of the pair — the festival moved inside it", () => {
    expect(calendarShift("2026-10", 2)).toBeNull(); // Sep + Oct 2026 vs Sep + Oct 2025: 2 vs 3
    expect(calendarShift("2026-12", 12)).toBeNull();
  });

  it("never flags it either when the festival took a different number of working days inside the window", () => {
    // Seollal took 4 working days in 2025 (27 temporary - 30 Jan) and 2 in 2024
    // (Fri 9 + substitute Mon 12 Feb). That is weekend arithmetic, not a move:
    // a window holding January AND February compares like with like, so a
    // year, Q1, a Jan-Aug YTD or twelve months to Aug is not "shifted", and
    // "read the Jan-Feb combined YoY" would be advice it already follows.
    expect(festivalWorkdays("2025-01")!.Seollal + festivalWorkdays("2025-02")!.Seollal).toBe(4);
    expect(festivalWorkdays("2024-01")!.Seollal + festivalWorkdays("2024-02")!.Seollal).toBe(2);
    expect(calendarShift("2025-12", 12)).toBeNull(); // 2025
    expect(calendarShift("2025-03", 3)).toBeNull(); // Q1 2025
    expect(calendarShift("2025-08", 8)).toBeNull(); // YTD Jan-Aug 2025
    expect(calendarShift("2025-08", 12)).toBeNull(); // Sep 2024 - Aug 2025
  });

  it("still flags a window holding only one month of a pair it also holds whole", () => {
    // Jan-Sep 2026 holds Seollal's pair whole (not shifted) and only September
    // of Chuseok's, which moved into it from October 2025.
    expect(calendarShift("2026-09", 9)).toMatchObject({ festival: "Chuseok", workdays: 2, priorWorkdays: 0 });
  });

  it("flags only twelve months ending in January or September — the only ones that split a festival's two months", () => {
    // Oct 2025 - Sep 2026 holds Chuseok 2025 (Mon 6 - Wed 8 Oct) and 2026 (Thu 24, Fri 25 Sep); Oct 2024 - Sep 2025 neither.
    expect(calendarShift("2026-09", 12)).toMatchObject({ festival: "Chuseok", workdays: 5, priorWorkdays: 0 });
    expect(calendarShift("2025-09", 12)).toMatchObject({ festival: "Chuseok", workdays: 0, priorWorkdays: 4 });
    // Feb 2024 - Jan 2025 holds Seollal 2024 and 2025; Feb 2025 - Jan 2026 neither.
    expect(calendarShift("2025-01", 12)).toMatchObject({ festival: "Seollal", workdays: 6, priorWorkdays: 0 });
    expect(calendarShift("2026-01", 12)).toMatchObject({ festival: "Seollal", workdays: 0, priorWorkdays: 6 });
    // Not only twice or not at all: Oct 2021 - Sep 2022 holds Chuseok once (2022's, Fri 9 + substitute Mon 12 Sep)
    // against twice a year earlier (Thu 1 - Fri 2 Oct 2020, Mon 20 - Wed 22 Sep 2021) — shifted.
    expect(calendarShift("2022-09", 12)).toMatchObject({ festival: "Chuseok", workdays: 2, priorWorkdays: 5 });
    // And not at all is not always shifted: Oct 2005 - Sep 2006 holds no Chuseok against one working day (Mon 19 Sep 2005).
    expect(calendarShift("2006-09", 12)).toBeNull();
    for (const p of periodRange("2003-01", "2027-12")) {
      const m = Number(p.slice(5));
      expect(splitsFestivalPair(null, p, 12), p).toBe(m === 1 || m === 9);
      if (m !== 1 && m !== 9) expect(calendarShift(p, 12), p).toBeNull();
    }
    expect(splitsFestivalPair("Seollal", "2026-01", 12)).toBe(true);
    expect(splitsFestivalPair("Chuseok", "2026-01", 12)).toBe(false);
    expect(splitsFestivalPair(null, "2026-10", 2)).toBe(false); // Sep + Oct: the pair whole
  });

  it("flags a quarter that the move crosses", () => {
    expect(calendarShift("2026-09", 3)?.festival).toBe("Chuseok"); // Q3 2026 gained Chuseok
  });

  it("says nothing outside the declared years rather than guessing", () => {
    expect(calendarShift("2028-09")).toBeNull();
    expect(calendarShift("2002-09")).toBeNull(); // its comparator, 2001, is not declared
  });

  it("says when its null means 'not known' rather than 'not shifted'", () => {
    expect(calendarDeclared("2003-03", 3)).toBe(true); // Jan-Mar 2003 against Jan-Mar 2002
    expect(calendarDeclared("2002-12", 3)).toBe(false); // the comparator is 2001
    expect(calendarDeclared("2027-12", 3)).toBe(true);
    expect(calendarDeclared("2028-01", 3)).toBe(false);
    // Seollal 2004 took Wed 21 - Fri 23 Jan; 2003's took Fri 31 Jan and a weekend: January gained two working days.
    expect(calendarShift("2004-01")).toMatchObject({ festival: "Seollal", workdays: 3, priorWorkdays: 1 });
  });
});

describe("periods and the release calendar", () => {
  it("does month arithmetic across years", () => {
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2025-12", 13)).toBe("2027-01");
    expect(monthsBetween("2025-09", "2026-08")).toBe(11);
    expect(periodRange("2025-11", "2026-02")).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
    expect(periodRange("2026-02", "2026-01")).toEqual([]);
    expect(quarterKey("2026-08")).toBe("2026-Q3");
  });

  it("reads the API's month spellings and refuses anything that is not one month", () => {
    expect(periodFromApi("2016.01")).toBe("2016-01");
    expect(periodFromApi("201601")).toBe("2016-01");
    expect(periodFromApi("2016-1")).toBe("2016-01");
    expect(periodFromApi("총계")).toBeNull();
    expect(periodFromApi("2016")).toBeNull();
    expect(periodFromApi("2016.13")).toBeNull();
    expect(periodFromApi("20161")).toBeNull();
  });

  it("expects last month from the 15th in Seoul, the month before until then", () => {
    expect(expectedLatest(new Date("2026-09-29T03:00:00Z"))).toBe("2026-08");
    expect(expectedLatest(new Date("2026-09-14T14:59:00Z"))).toBe("2026-07"); // 23:59 KST on the 14th
    expect(expectedLatest(new Date("2026-09-14T15:00:00Z"))).toBe("2026-08"); // 00:00 KST on the 15th
    expect(expectedLatest(new Date("2026-01-20T00:00:00Z"))).toBe("2025-12");
  });

  it("dates the next release and knows when it is overdue", () => {
    expect(releaseDateOf("2026-09")).toBe("2026-10-15");
    expect(nextRelease("2026-08", new Date("2026-09-29T03:00:00Z"))).toEqual({ period: "2026-09", approxDate: "2026-10-15", overdue: false });
    expect(nextRelease("2026-07", new Date("2026-09-29T03:00:00Z")).overdue).toBe(true);
  });
});
