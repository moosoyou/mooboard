import { addMonths, makePeriod, periodMonth, periodYear, type Period } from "./tradePeriods";

/**
 * Seollal and Chuseok, the two holidays that move between months — declared.
 *
 * WHY THIS MATTERS FOR A MONTHLY EXPORT SERIES. Customs counts shipments
 * cleared in the month. Seollal (lunar new year) falls in January or February
 * and Chuseok (lunar 15 Aug) in September or October, and each takes three
 * working-calendar days — plus a substitute day when the span hits a Sunday or
 * another holiday. When the span moves month versus last year, one month loses
 * two to four working days against its comparator and its neighbour gains
 * them, so both YoY prints are distorted in opposite directions for a reason
 * that has nothing to do with demand. Chuseok 2025 fell on 5-8 Oct; Chuseok
 * 2026 on 24-25 Sep. September 2026 (due ≈ 15 Oct) is therefore understated
 * against September 2025, and October 2026 overstated.
 *
 * The board does not seasonally adjust (an in-house X-13 is a model with its
 * own revisions). It FLAGS the month and offers the combined two-month YoY,
 * which the shift cannot move.
 *
 * SOURCES. Festival days are the lunar-calendar dates (lunar 1/1 and 8/15; the
 * Korea Astronomy and Space Science Institute publishes them each year in its
 * 월력요항). All 52, 2002-2027, were read on 2026-10-09 from KASI's own
 * lunar-to-solar conversion (astro.kasi.re.kr/life/lunc, the 평 — non-leap —
 * month) and recomputed independently from the sky: the KST date of the new
 * moon opening the lunar month that holds the sun's 330° term (month 1) or
 * the autumn equinox (month 8; Chuseok is its 15th day), by Meeus' algorithms
 * on VSOP87. The two agree on every date. That second reading is re-run by the
 * test suite with date-chinese's Korean calendar (the same astronomy on KST, a
 * devDependency of its own), so anyone can redo it: all 52 agree. The Chinese calendar (Beijing time) is no check — it places
 * Seollal 2027 on 6 Feb, because that new moon falls at 23:56 in Beijing and
 * 00:56 in Seoul. The 2014-2027 rows were also checked on 2026-09-29 against
 * the festival-date table in Wikipedia's "Public holidays in South Korea"
 * and agree. The span is the day before,
 * the day and the day after (관공서의 공휴일에 관한 규정 art. 2). Substitute
 * days follow art. 3 (from Chuseok 2014: a span overlapping a Sunday or
 * another public holiday adds the next working day; there were none from 1991
 * until the rule took effect on 5 Nov 2013); temporary holidays (임시공휴일)
 * are the government's own designations — from 2002 to 2013 the only one was
 * 1 Jul 2002, next to no festival (Korean Wikipedia, 대한민국의 공휴일). 2026
 * and 2027 are verified day by day against KRX's published closure list
 * (scripts/exchange-closures.mjs) by the test suite.
 *
 * WORKING DAYS ARE MONDAY TO FRIDAY THROUGHOUT. Before the five-day week
 * (July 2005 for government offices, phased in for firms from 2004 to 2011)
 * a Saturday was also a working morning, so a festival Saturday before then
 * cost a half day that is not counted here.
 *
 * The `date-holidays` package was tried as a source and rejected: it places
 * Seollal's span one day late in several years (2015, 2026) and lists no
 * substitute days.
 *
 * ADD NEXT YEAR'S ROW EACH DECEMBER, alongside the KRX closure list.
 */

export type Festival = "Seollal" | "Chuseok";

export interface FestivalYear {
  festival: Festival;
  /** The festival day itself (lunar 1/1 or 8/15), "YYYY-MM-DD". */
  day: string;
  /** Substitute holidays (대체공휴일) owed to this festival. */
  substitute?: string[];
  /** Temporary holidays (임시공휴일) declared adjacent to this festival. */
  temporary?: string[];
}

export const FESTIVALS: FestivalYear[] = [
  { festival: "Seollal", day: "2002-02-12" },
  { festival: "Chuseok", day: "2002-09-21" },
  { festival: "Seollal", day: "2003-02-01" },
  { festival: "Chuseok", day: "2003-09-11" },
  { festival: "Seollal", day: "2004-01-22" },
  { festival: "Chuseok", day: "2004-09-28" },
  { festival: "Seollal", day: "2005-02-09" },
  { festival: "Chuseok", day: "2005-09-18" },
  { festival: "Seollal", day: "2006-01-29" },
  { festival: "Chuseok", day: "2006-10-06" },
  { festival: "Seollal", day: "2007-02-18" },
  { festival: "Chuseok", day: "2007-09-25" },
  { festival: "Seollal", day: "2008-02-07" },
  { festival: "Chuseok", day: "2008-09-14" },
  { festival: "Seollal", day: "2009-01-26" },
  { festival: "Chuseok", day: "2009-10-03" },
  { festival: "Seollal", day: "2010-02-14" },
  { festival: "Chuseok", day: "2010-09-22" },
  { festival: "Seollal", day: "2011-02-03" },
  { festival: "Chuseok", day: "2011-09-12" },
  { festival: "Seollal", day: "2012-01-23" },
  { festival: "Chuseok", day: "2012-09-30" },
  { festival: "Seollal", day: "2013-02-10" },
  { festival: "Chuseok", day: "2013-09-19" },
  { festival: "Seollal", day: "2014-01-31" },
  { festival: "Chuseok", day: "2014-09-08", substitute: ["2014-09-10"] },
  { festival: "Seollal", day: "2015-02-19" },
  { festival: "Chuseok", day: "2015-09-27", substitute: ["2015-09-29"] },
  { festival: "Seollal", day: "2016-02-08", substitute: ["2016-02-10"] },
  { festival: "Chuseok", day: "2016-09-15" },
  { festival: "Seollal", day: "2017-01-28", substitute: ["2017-01-30"] },
  // Chuseok eve fell on National Foundation Day (3 Oct) — hence the
  // substitute — and 2 Oct was declared a temporary holiday.
  { festival: "Chuseok", day: "2017-10-04", substitute: ["2017-10-06"], temporary: ["2017-10-02"] },
  { festival: "Seollal", day: "2018-02-16" },
  { festival: "Chuseok", day: "2018-09-24", substitute: ["2018-09-26"] },
  { festival: "Seollal", day: "2019-02-05" },
  { festival: "Chuseok", day: "2019-09-13" },
  { festival: "Seollal", day: "2020-01-25", substitute: ["2020-01-27"] },
  { festival: "Chuseok", day: "2020-10-01" },
  { festival: "Seollal", day: "2021-02-12" },
  { festival: "Chuseok", day: "2021-09-21" },
  { festival: "Seollal", day: "2022-02-01" },
  { festival: "Chuseok", day: "2022-09-10", substitute: ["2022-09-12"] },
  { festival: "Seollal", day: "2023-01-22", substitute: ["2023-01-24"] },
  { festival: "Chuseok", day: "2023-09-29", temporary: ["2023-10-02"] },
  { festival: "Seollal", day: "2024-02-10", substitute: ["2024-02-12"] },
  { festival: "Chuseok", day: "2024-09-17" },
  { festival: "Seollal", day: "2025-01-29", temporary: ["2025-01-27"] },
  { festival: "Chuseok", day: "2025-10-06", substitute: ["2025-10-08"] },
  { festival: "Seollal", day: "2026-02-17" },
  { festival: "Chuseok", day: "2026-09-25" },
  { festival: "Seollal", day: "2027-02-07", substitute: ["2027-02-09"] },
  { festival: "Chuseok", day: "2027-09-15" },
];

/** First and last year the table covers. Outside it, no month is flagged —
 *  and the flag says nothing rather than guessing. */
export const CALENDAR_YEARS = { from: 2002, to: 2027 } as const;

/**
 * Fixed-date public holidays that can fall inside a festival span. A day that
 * would have been off anyway is not a working day the festival took, so it is
 * not counted (Chuseok eve 2017 was also National Foundation Day). Hangul Day
 * (9 Oct) was not a public holiday from 1991 to 2012, so it counts from 2013
 * only; no span of 2002-2012 reached it either way.
 */
const FIXED_HOLIDAYS = new Set(["01-01", "03-01", "05-05", "06-06", "08-15", "10-03", "12-25"]);
const HANGUL_DAY_FROM = 2013;

function fixedHoliday(iso: string): boolean {
  const md = iso.slice(5);
  return FIXED_HOLIDAYS.has(md) || (md === "10-09" && Number(iso.slice(0, 4)) >= HANGUL_DAY_FROM);
}

function shiftDay(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function isWeekday(iso: string): boolean {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return dow >= 1 && dow <= 5;
}

/** Every day off the festival accounts for: the three-day span, substitutes, temporaries. */
export function festivalDaysOff(f: FestivalYear): string[] {
  return [shiftDay(f.day, -1), f.day, shiftDay(f.day, 1), ...(f.substitute ?? []), ...(f.temporary ?? [])].sort();
}

/** Working days (Mon-Fri, not already a fixed public holiday) the festival takes. */
export function festivalWorkdaysOff(f: FestivalYear): string[] {
  return festivalDaysOff(f).filter((d) => isWeekday(d) && !fixedHoliday(d));
}

const WORKDAYS_BY_MONTH: Map<Period, Record<Festival, number>> = (() => {
  const m = new Map<Period, Record<Festival, number>>();
  for (const f of FESTIVALS) {
    for (const d of festivalWorkdaysOff(f)) {
      const p = d.slice(0, 7);
      const rec = m.get(p) ?? { Seollal: 0, Chuseok: 0 };
      rec[f.festival] += 1;
      m.set(p, rec);
    }
  }
  return m;
})();

/** Working days each festival takes in `period`; null outside the declared years. */
export function festivalWorkdays(period: Period): Record<Festival, number> | null {
  const y = periodYear(period);
  if (y < CALENDAR_YEARS.from || y > CALENDAR_YEARS.to) return null;
  return WORKDAYS_BY_MONTH.get(period) ?? { Seollal: 0, Chuseok: 0 };
}

/**
 * Below this many working days of difference, a festival is not treated as
 * having moved. One working day in ~21 is within the month-to-month noise of
 * this series and happens every other year as a span slides across a weekend
 * (Chuseok Sep 2021 took three working days, Sep 2022 two); two or more is the
 * festival changing month, which is the effect the flag exists for.
 */
export const MIN_SHIFT_WORKDAYS = 2;

export interface CalendarShift {
  festival: Festival;
  /** Working days the festival takes in the window this year / a year earlier. */
  workdays: number;
  priorWorkdays: number;
  /** The two months the festival moves between — their combined YoY is unaffected. */
  pair: [Period, Period];
  note: string;
}

/** The months each festival alternates between, in the year of `period`. */
function pairFor(festival: Festival, year: number): [Period, Period] {
  return festival === "Seollal" ? [makePeriod(year, 1), makePeriod(year, 2)] : [makePeriod(year, 9), makePeriod(year, 10)];
}

/**
 * Whether a window of `len` months ending at `end` is calendar-shifted against
 * the same window a year earlier: a festival takes at least
 * MIN_SHIFT_WORKDAYS more or fewer working days in it. Works for a month
 * (len 1), a quarter or a year-to-date alike — a window that holds both months
 * of the pair is never shifted, because the festival moved inside it.
 */
export function calendarShift(end: Period, len = 1): CalendarShift | null {
  // WHOLE PAIRS ARE SKIPPED BEFORE ANY COUNTING (splitsFestivalPair). A
  // window holding both January and February (a year, Q1, any YTD past
  // February, twelve months ending in any month but January) still sees
  // Seollal take a different number of WORKING days from year to year — 4 in
  // 2025 (a temporary holiday on the 27th) against 2 in 2024 (Fri 9 +
  // substitute Mon 12 Feb) — but that is weekend arithmetic spread over the
  // whole window, a fraction of a percent of its working days, not the
  // festival changing month. Counting it flagged every 2025 annual, Q1 and
  // T12M figure "calendar-shifted" with advice to read the Jan-Feb combined
  // YoY the window already is. So a festival counts only when the window
  // holds exactly one month of one of its pairs. Twelve months ending in
  // January (Seollal) or September (Chuseok) do — one month of each of two
  // pairs — so against a year earlier they can hold that festival twice, once
  // or not at all: Oct 2025–Sep 2026 holds Chuseok 2025 and 2026 (5 working
  // days, against none in Oct 2024–Sep 2025); Oct 2021–Sep 2022 holds only
  // 2022's (2, against 5). Oct 2005–Sep 2006 holds none against one working
  // day: under MIN_SHIFT_WORKDAYS, not shifted.
  const splitsPair = (festival: Festival) => splitsFestivalPair(festival, end, len);
  const count = (e: Period): Record<Festival, number> | null => {
    const out: Record<Festival, number> = { Seollal: 0, Chuseok: 0 };
    for (let i = 0; i < len; i++) {
      const w = festivalWorkdays(addMonths(e, -i));
      if (!w) return null;
      out.Seollal += w.Seollal;
      out.Chuseok += w.Chuseok;
    }
    return out;
  };
  const now = count(end);
  const prior = count(addMonths(end, -12));
  if (!now || !prior) return null;
  let best: CalendarShift | null = null;
  for (const festival of ["Seollal", "Chuseok"] as Festival[]) {
    if (!splitsPair(festival)) continue;
    const diff = now[festival] - prior[festival];
    if (Math.abs(diff) < MIN_SHIFT_WORKDAYS) continue;
    if (best && Math.abs(diff) <= Math.abs(best.workdays - best.priorWorkdays)) continue;
    const pair = pairFor(festival, periodYear(end));
    best = {
      festival,
      workdays: now[festival],
      priorWorkdays: prior[festival],
      pair,
      note:
        diff < 0
          ? `${festival} took ${prior[festival]} working days in this period last year and ${now[festival]} this year — YoY is flattered; read the ${monthName(pair[0])}-${monthName(pair[1])} combined YoY.`
          : `${festival} took ${now[festival]} working days in this period this year against ${prior[festival]} last year — YoY is understated; read the ${monthName(pair[0])}-${monthName(pair[1])} combined YoY.`,
    };
  }
  return best;
}

/**
 * Whether a window of `len` months ending at `end` holds exactly one month of
 * one of `festival`'s pairs (Jan/Feb, Sep/Oct) — the only windows calendarShift
 * counts that festival in. With no festival given, either.
 */
export function splitsFestivalPair(festival: Festival | null, end: Period, len = 1): boolean {
  if (festival == null) return splitsFestivalPair("Seollal", end, len) || splitsFestivalPair("Chuseok", end, len);
  const months = new Set(Array.from({ length: len }, (_, i) => addMonths(end, -i)));
  for (let y = periodYear(addMonths(end, -(len - 1))); y <= periodYear(end); y++) {
    const [a, b] = pairFor(festival, y);
    if (months.has(a) !== months.has(b)) return true;
  }
  return false;
}

/**
 * Whether calendarShift can answer for a window of `len` months ending at
 * `end`: every month of it and of the same window a year earlier lies in the
 * declared years. Outside them a null from calendarShift means "not known",
 * not "not shifted" — a ranking that must skip shifted windows skips these too.
 */
export function calendarDeclared(end: Period, len = 1): boolean {
  return periodYear(addMonths(end, -(len - 1) - 12)) >= CALENDAR_YEARS.from && periodYear(end) <= CALENDAR_YEARS.to;
}

function monthName(p: Period): string {
  return ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][periodMonth(p) - 1];
}
