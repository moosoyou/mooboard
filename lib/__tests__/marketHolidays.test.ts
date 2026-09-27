import { describe, it, expect } from "vitest";
import { buildHolidayData, findProblems, ruleClosures } from "../../scripts/gen-holidays.mjs";
import { EXCHANGE_HOLIDAYS, APPROXIMATE_YEARS, HOLIDAY_HORIZON } from "../marketHolidays.generated";

// Official weekday closures, transcribed INDEPENDENTLY of
// scripts/exchange-closures.mjs so a typo there (or a merge bug in the
// generator) fails here instead of shipping. Fetched 2026-09-27.
const OFFICIAL: Record<string, Record<number, string[]>> = {
  // KRX "[01023] Market Closing (Holiday)":
  // https://global.krx.co.kr/contents/GLB/05/0501/0501110000/GLB0501110000.jsp
  kr: {
    2026: [
      "2026-01-01", "2026-02-16", "2026-02-17", "2026-02-18", "2026-03-02", "2026-05-01",
      "2026-05-05", "2026-05-25", "2026-06-03", "2026-07-17", "2026-08-17", "2026-09-24",
      "2026-09-25", "2026-10-05", "2026-10-09", "2026-12-25", "2026-12-31",
    ],
    2027: [
      "2027-01-01", "2027-02-08", "2027-02-09", "2027-03-01", "2027-05-03", "2027-05-05",
      "2027-05-13", "2027-07-19", "2027-08-16", "2027-09-14", "2027-09-15", "2027-09-16",
      "2027-10-04", "2027-10-11", "2027-12-27", "2027-12-31",
    ],
  },
  // SSE 上证公告〔2025〕45号 (+〔2026〕22号 for Mid-Autumn / National Day):
  // https://www.sse.com.cn/disclosure/announcement/general/c/c_20251222_10802507.shtml
  cn: {
    2026: [
      "2026-01-01", "2026-01-02", "2026-02-16", "2026-02-17", "2026-02-18", "2026-02-19",
      "2026-02-20", "2026-02-23", "2026-04-06", "2026-05-01", "2026-05-04", "2026-05-05",
      "2026-06-19", "2026-09-25", "2026-10-01", "2026-10-02", "2026-10-05", "2026-10-06",
      "2026-10-07",
    ],
  },
  // JPX https://www.jpx.co.jp/english/corporate/about-jpx/calendar/index.html
  jp: {
    2026: [
      "2026-01-01", "2026-01-02", "2026-01-12", "2026-02-11", "2026-02-23", "2026-03-20",
      "2026-04-29", "2026-05-04", "2026-05-05", "2026-05-06", "2026-07-20", "2026-08-11",
      "2026-09-21", "2026-09-22", "2026-09-23", "2026-10-12", "2026-11-03", "2026-11-23",
      "2026-12-31",
    ],
    2027: [
      "2027-01-01", "2027-01-11", "2027-02-11", "2027-02-23", "2027-03-22", "2027-04-29",
      "2027-05-03", "2027-05-04", "2027-05-05", "2027-07-19", "2027-08-11", "2027-09-20",
      "2027-09-23", "2027-10-11", "2027-11-03", "2027-11-23", "2027-12-31",
    ],
  },
  // HKEX https://www.hkex.com.hk/Services/Trading/Derivatives/Overview/Trading-Calendar-and-Holiday-Schedule?sc_lang=en
  hk: {
    2026: [
      "2026-01-01", "2026-02-17", "2026-02-18", "2026-02-19", "2026-04-03", "2026-04-06",
      "2026-04-07", "2026-05-01", "2026-05-25", "2026-06-19", "2026-07-01", "2026-10-01",
      "2026-10-19", "2026-12-25",
    ],
    2027: [
      "2027-01-01", "2027-02-08", "2027-02-09", "2027-03-26", "2027-03-29", "2027-04-05",
      "2027-05-13", "2027-06-09", "2027-07-01", "2027-09-16", "2027-10-01", "2027-10-08",
      "2027-12-27",
    ],
  },
  // NYSE https://www.nyse.com/trade/hours-calendars
  us: {
    2026: [
      "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19",
      "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
    ],
    2027: [
      "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18",
      "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
    ],
  },
};

const inYear = (dates: readonly string[], year: number) => dates.filter((d) => d.startsWith(`${year}-`));

// Deterministic: built for a FIXED 2026 start, so these keep passing after the
// committed file rolls its horizon past 2026.
const built = buildHolidayData(2026);

describe("generator output equals the exchanges' published calendars", () => {
  for (const [market, byYear] of Object.entries(OFFICIAL)) {
    for (const [year, official] of Object.entries(byYear)) {
      it(`${market} ${year}: ${official.length} weekday closures`, () => {
        expect(inYear(built.holidays[market], Number(year))).toEqual(official);
      });
    }
  }

  it("CN trades on Children's Day (1 Jun) and the other partial observances", () => {
    expect(built.holidays.cn).not.toContain("2026-06-01");
    for (let y = 2026; y <= 2031; y++) expect(ruleClosures("cn", y)).not.toContain(`${y}-06-01`);
  });
});

describe("rules (used for years without a published list)", () => {
  it("match NYSE / JPX / HKEX exactly — which is why those markets need no list", () => {
    for (const market of ["us", "jp", "hk"]) {
      for (const [year, official] of Object.entries(OFFICIAL[market])) {
        expect(ruleClosures(market, Number(year)), `${market} ${year}`).toEqual(official);
      }
    }
  });

  it("never invent a KR/CN closure the exchange did not publish (only miss substitutes/bridges)", () => {
    for (const market of ["kr", "cn"]) {
      for (const [year, official] of Object.entries(OFFICIAL[market])) {
        const extra = ruleClosures(market, Number(year)).filter((d) => !official.includes(d));
        expect(extra, `${market} ${year}`).toEqual([]);
      }
    }
  });

  it("expand multi-day spans to every day (Seollal eve/day/after, Chuseok)", () => {
    const kr2026 = ruleClosures("kr", 2026);
    expect(kr2026).toEqual(expect.arrayContaining(["2026-02-16", "2026-02-17", "2026-02-18", "2026-09-24", "2026-09-25"]));
    expect(kr2026).not.toContain("2026-02-19"); // date-holidays' span starts a day late
    // 2028: Seollal Thu 27 Jan → Wed 26 – Fri 28; Chuseok Tue 3 Oct → Mon 2 – Wed 4.
    expect(ruleClosures("kr", 2028)).toEqual(
      expect.arrayContaining(["2028-01-26", "2028-01-27", "2028-01-28", "2028-10-02", "2028-10-03", "2028-10-04"]),
    );
  });

  it("flag rule-derived CN/KR years approximate, published years exact", () => {
    expect(built.approximate.cn).toEqual([2027, 2028, 2029, 2030, 2031]);
    expect(built.approximate.kr).toEqual([2028, 2029, 2030, 2031]);
    for (const m of ["us", "hk", "jp"]) expect(built.approximate[m]).toEqual([]);
  });
});

describe("generator sanity checks (fail the build loudly)", () => {
  it("pass on the real data", () => {
    expect(findProblems(built)).toEqual([]);
  });

  it("reject a market-year with no closures", () => {
    const broken = { ...built, holidays: { ...built.holidays, jp: built.holidays.jp.filter((d: string) => !d.startsWith("2029-")) } };
    expect(findProblems(broken)).toEqual(["jp 2029: no closures at all — a holiday source broke"]);
  });

  it("reject transcription typos in an exchange list", () => {
    const problems = findProblems(built, {
      kr: { 2026: ["2026-10-05", "2026-10-03", "2026-10-03", "2027-01-04", "2026-02-30"] },
    });
    expect(problems).toEqual([
      'kr 2026 "2026-10-03": falls on a weekend (lists hold weekday closures only)',
      'kr 2026 "2026-10-03": not strictly after "2026-10-05" (unsorted or duplicate)',
      'kr 2026 "2026-10-03": falls on a weekend (lists hold weekday closures only)',
      'kr 2026 "2026-10-03": not strictly after "2026-10-03" (unsorted or duplicate)',
      'kr 2026 "2027-01-04": filed under the wrong year',
      'kr 2026 "2026-02-30": not a real YYYY-MM-DD date',
    ]);
  });
});

describe("committed lib/marketHolidays.generated.ts", () => {
  it("is in sync with the generator (run `npm run gen:holidays` after changing it)", () => {
    const fresh = buildHolidayData(HOLIDAY_HORIZON.start);
    expect(EXCHANGE_HOLIDAYS).toEqual(fresh.holidays);
    expect(APPROXIMATE_YEARS).toEqual(fresh.approximate);
    expect(HOLIDAY_HORIZON).toEqual(fresh.horizon);
  });

  it.skipIf(HOLIDAY_HORIZON.start > 2026)("KR and CN 2026 equal KRX's and SSE's lists", () => {
    expect(inYear(EXCHANGE_HOLIDAYS.kr, 2026)).toEqual(OFFICIAL.kr[2026]);
    expect(inYear(EXCHANGE_HOLIDAYS.cn, 2026)).toEqual(OFFICIAL.cn[2026]);
  });
});
