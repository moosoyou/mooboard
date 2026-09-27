// Exchange-published full-closure calendars, transcribed by hand from each
// exchange's OWN notice. Read by scripts/gen-holidays.mjs at build time.
//
// Why this file exists: the rule-derived sets (date-holidays + fixed deltas)
// were wrong for KRX and SSE in exactly the weeks that matter. Measured against
// the official 2026 lists (2026-09-27), the old generator missed 9 of KRX's 17
// weekday closures (all 4 substitute holidays incl. Mon 5 Oct, Labour Day, the
// 3 Jun local-election day, 3 days inside the Seollal/Chuseok spans) and 9 of
// SSE's 19 (incl. 5–7 Oct of Golden Week) — plus one FALSE SSE closure on 1 Jun
// (Children's Day, a partial observance SSE trades through). KRX 2027: 10 of 16
// missed.
// Korea's substitute-holiday law and China's yearly State-Council arrangement
// (bridge days + weekend swaps) are not computable in advance, so the exchange's
// published list is the only honest source.
//
// Semantics:
//   - Keyed MarketId → year → list of WEEKDAY closures (market-local
//     "YYYY-MM-DD"). Weekends are closed by the session's weekend gate and are
//     deliberately not listed — both exchanges publish weekday lists this way.
//   - A (market, year) present here REPLACES the rule-derived set for that year
//     wholesale (not a union): the rules produce false closures (CN 1 Jun) that
//     only replacement removes.
//   - Years absent here fall back to the rules and are flagged APPROXIMATE for
//     cn/kr, so the session badge says "holidays approx" instead of pretending.
//
// Yearly maintenance: KRX and SSE publish the next year's calendar in December.
// Add the new year's list below (with its source URL) — the build prints a
// warning while the current or next year for cn/kr is still rule-derived.

/** @type {Record<string, Record<number, string[]>>} */
export const EXCHANGE_CLOSURES = {
  // KRX (KOSPI / KOSDAQ / KONEX) — "[01023] Market Closing (Holiday)":
  //   https://global.krx.co.kr/contents/GLB/05/0501/0501110000/GLB0501110000.jsp
  // (the page loads its table from GLB99000001.jspx, bld
  // GLB/05/0501/0501110000/glb0501110000_01, search_bas_yy=<year>, gridTp=KRX;
  // fetched 2026-09-27 for both years below).
  kr: {
    2026: [
      "2026-01-01", // New Year's Day
      "2026-02-16", // Seollal (eve)
      "2026-02-17", // Seollal
      "2026-02-18", // Seollal (day after)
      "2026-03-02", // substitute — Independence Movement Day fell on Sun 1 Mar
      "2026-05-01", // Labour Day
      "2026-05-05", // Children's Day
      "2026-05-25", // substitute — Buddha's Birthday fell on Sun 24 May
      "2026-06-03", // temporary holiday — local elections
      "2026-07-17", // Constitution Day (a public holiday again from 2026)
      "2026-08-17", // substitute — Liberation Day fell on Sat 15 Aug
      "2026-09-24", // Chuseok (eve)
      "2026-09-25", // Chuseok (Sat 26 Sep is the day after)
      "2026-10-05", // substitute — National Foundation Day fell on Sat 3 Oct
      "2026-10-09", // Hangeul Day
      "2026-12-25", // Christmas
      "2026-12-31", // year-end market closing day
    ],
    2027: [
      "2027-01-01", // New Year's Day
      "2027-02-08", // Seollal (day after; Seollal is Sun 7 Feb)
      "2027-02-09", // substitute — Seollal span overlapped a Sunday
      "2027-03-01", // Independence Movement Day
      "2027-05-03", // substitute — Labour Day fell on Sat 1 May
      "2027-05-05", // Children's Day
      "2027-05-13", // Buddha's Birthday
      "2027-07-19", // substitute — Constitution Day fell on Sat 17 Jul
      "2027-08-16", // substitute — Liberation Day fell on Sun 15 Aug
      "2027-09-14", // Chuseok (eve)
      "2027-09-15", // Chuseok
      "2027-09-16", // Chuseok (day after)
      "2027-10-04", // substitute — National Foundation Day fell on Sun 3 Oct
      "2027-10-11", // substitute — Hangeul Day fell on Sat 9 Oct
      "2027-12-27", // substitute — Christmas fell on Sat 25 Dec
      "2027-12-31", // year-end market closing day
    ],
  },

  // SSE (and SZSE, which follows the same CSRC arrangement):
  //   上证公告〔2025〕45号 "关于上海证券交易所2026年部分节假日休市安排的通知" (2025-12-22)
  //   https://www.sse.com.cn/disclosure/announcement/general/c/c_20251222_10802507.shtml
  // Mid-Autumn / National Day reconfirmed by 上证公告〔2026〕22号 (2026-09-17):
  //   https://www.sse.com.cn/disclosure/announcement/general/c/c_20260915_10832273.shtml
  // SSE never trades on weekends — the notices' makeup working Saturdays/Sundays
  // are "周末休市" — so only the weekday closures of each range are listed.
  // The 2027 notice is published in December 2026.
  cn: {
    2026: [
      "2026-01-01", // 元旦: 1 Jan (Thu) – 3 Jan (Sat)
      "2026-01-02",
      "2026-02-16", // 春节: 15 Feb (Sun) – 23 Feb (Mon)
      "2026-02-17",
      "2026-02-18",
      "2026-02-19",
      "2026-02-20",
      "2026-02-23",
      "2026-04-06", // 清明节: 4 Apr (Sat) – 6 Apr (Mon)
      "2026-05-01", // 劳动节: 1 May (Fri) – 5 May (Tue)
      "2026-05-04",
      "2026-05-05",
      "2026-06-19", // 端午节: 19 Jun (Fri) – 21 Jun (Sun)
      "2026-09-25", // 中秋节: 25 Sep (Fri) – 27 Sep (Sun)
      "2026-10-01", // 国庆节: 1 Oct (Thu) – 7 Oct (Wed), reopens Thu 8 Oct
      "2026-10-02",
      "2026-10-05",
      "2026-10-06",
      "2026-10-07",
    ],
  },
};

// HK, JP and US are NOT listed because their rule-derived sets match the
// exchanges exactly — verified 2026-09-27 for 2026 AND 2027 against
//   HKEX  https://www.hkex.com.hk/Services/Trading/Derivatives/Overview/Trading-Calendar-and-Holiday-Schedule?sc_lang=en
//   JPX   https://www.jpx.co.jp/english/corporate/about-jpx/calendar/index.html
//   NYSE  https://www.nyse.com/trade/hours-calendars
// and pinned by lib/__tests__/marketHolidays.test.ts. If one ever diverges,
// transcribe that exchange's list here the same way.
