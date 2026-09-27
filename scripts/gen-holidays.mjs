// Build-time generator for exchange full-closure dates per MarketId.
//
// Two sources, merged per (market, year):
//   1. EXCHANGE-PUBLISHED lists (scripts/exchange-closures.mjs) — KRX and SSE
//      calendars transcribed from the exchanges' own notices. Where a year is
//      listed it REPLACES the rules for that year: Korea's substitute-holiday
//      law, election days and China's yearly State-Council arrangement are not
//      computable — for 2026 the rules left KR open on the Mon 5 Oct substitute
//      holiday and CN open on 5–7 Oct of Golden Week.
//   2. RULES — `date-holidays` (a devDependency only; it is NEVER imported at
//      runtime) computes PUBLIC holidays for the rolling current+5y horizon,
//      then fixed per-exchange deltas turn that into a TRADING calendar:
//        US (NYSE): + Good Friday, − Columbus Day, − Veterans Day, − Dec 31
//        JP (TSE):  + Dec 31, Jan 2, Jan 3 (year-end/new-year exchange closures)
//        KR (KRX):  + year-end closing day (last weekday of Dec), + Labour Day;
//                   Seollal span corrected to eve/day/day-after (see below)
//        HK (HKEX): public holidays as-is
//        CN (SSE):  public holidays minus the partial observances (below)
//      US/JP/HK rules match NYSE/JPX/HKEX exactly for 2026 and 2027 (pinned in
//      lib/__tests__/marketHolidays.test.ts). CN/KR rules only cover statutory
//      days — no bridge days, substitutes or elections — so their rule-derived
//      years are flagged APPROXIMATE and the session badge says so.
//
// Every holiday is expanded to EACH market-local date its span covers (Seollal
// and Chuseok are 3-day spans; the old generator kept only the start date), and
// only WEEKDAY closures are emitted — weekends are the session's weekend gate.
//
// Output: lib/marketHolidays.generated.ts — a tiny date list (NOT the ~277KB
// library), regenerated on every build (package.json "build") so the horizon
// rolls forward with zero maintenance beyond transcribing each December's
// KRX/SSE notice. Sanity checks run first and FAIL THE BUILD loudly rather
// than ship a silently empty or malformed calendar.

import Holidays from "date-holidays";
import { realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { EXCHANGE_CLOSURES } from "./exchange-closures.mjs";

/** @typedef {Record<string, Record<number, string[]>>} ExchangeClosures MarketId → year → weekday closures */
/**
 * @typedef {object} HolidayData
 * @property {Record<string, string[]>} holidays MarketId → sorted weekday closures across the horizon
 * @property {Record<string, number[]>} approximate MarketId → rule-derived years flagged approximate
 * @property {{ start: number, end: number }} horizon inclusive year range
 * @property {Record<string, Record<number, "exchange" | "rules">>} sources where each market-year came from
 */

const YEARS = 6; // current + 5
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../lib/marketHolidays.generated.ts");

// MarketId → date-holidays ISO country code + the exchange's timezone (the
// same zones lib/marketSession.ts evaluates sessions in).
const MARKETS = {
  us: { country: "US", tz: "America/New_York" },
  hk: { country: "HK", tz: "Asia/Hong_Kong" },
  cn: { country: "CN", tz: "Asia/Shanghai" },
  kr: { country: "KR", tz: "Asia/Seoul" },
  jp: { country: "JP", tz: "Asia/Tokyo" },
};

// Markets whose RULE-derived years are a known approximation (see header).
const RULES_APPROXIMATE = ["cn", "kr"];

// date-holidays types four CN "partial" observances as `public`, but they are
// 部分公民放假的节日 (half a day off for women / youth 14–28, a day for children
// under 14, half a day for active military) — SSE trades straight through them.
// Keeping them produced a FALSE closure on 1 Jun 2026 (六一儿童节, a Monday).
const CN_PARTIAL_OBSERVANCES = /国际妇女节|青年节|儿童节|建军节/;

const pad = (n) => String(n).padStart(2, "0");
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const DAY_MS = 86_400_000;

function isWeekday(iso) {
  const dow = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return dow !== 0 && dow !== 6;
}

/** Market-local YYYY-MM-DD of an instant ("en-CA" formats as ISO date). */
function localDate(instant, tz) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);
}

/** Every market-local date touched by the holiday interval [start, end). */
function spanDates(start, end, tz) {
  const first = localDate(start, tz);
  const last = localDate(new Date(end.getTime() - 1), tz); // `end` is exclusive
  const out = [];
  for (let d = new Date(`${first}T00:00:00Z`); ; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    out.push(iso);
    if (iso >= last) break;
  }
  return out;
}

/** Gregorian Easter Sunday (Meeus/Jones/Butcher). Good Friday = Easter − 2d. */
function goodFriday(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  const easter = new Date(Date.UTC(year, month - 1, day));
  easter.setUTCDate(easter.getUTCDate() - 2);
  return ymd(easter.getUTCFullYear(), easter.getUTCMonth() + 1, easter.getUTCDate());
}

/** Last weekday (Mon–Fri) of December — KRX's year-end market-closing day. */
function yearEndClose(year) {
  const d = new Date(Date.UTC(year, 11, 31));
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1);
  return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/**
 * Rule-derived weekday closures for one market-year (sorted, unique). Used for
 * every year the exchange hasn't published a list for; exported so tests can
 * pin the rules against the official lists independently of the current year.
 * @param {string} marketId
 * @param {number} year
 * @returns {string[]}
 */
export function ruleClosures(marketId, year) {
  const { country, tz } = MARKETS[marketId];
  const hd = new Holidays(country, { timezone: tz });
  const set = new Set();
  for (const h of hd.getHolidays(year) ?? []) {
    if (h.type !== "public") continue;
    if (marketId === "cn" && CN_PARTIAL_OBSERVANCES.test(h.name)) continue;
    // NYSE stays OPEN on Columbus Day and Veterans Day (both US public holidays).
    if (marketId === "us" && /columbus|veterans/i.test(h.name)) continue;
    let { start, end } = h;
    // date-holidays models 설날 as "korean 01-0-01 P3D": a 3-day span STARTING
    // on Seollal. The statutory holiday is the eve, the day and the day after
    // (KRX 2026: Mon 16 – Wed 18 Feb around Seollal on Tue 17), so without this
    // shift the span expansion would drop the eve and invent a closure on the
    // 3rd day after. KST has no DST, so a fixed 24h shift is exact.
    if (marketId === "kr" && h.name === "설날") {
      start = new Date(start.getTime() - DAY_MS);
      end = new Date(end.getTime() - DAY_MS);
    }
    for (const d of spanDates(start, end, tz)) set.add(d);
  }

  if (marketId === "us") set.add(goodFriday(year)); // NYSE closes; not a federal holiday
  if (marketId === "jp") {
    set.add(ymd(year, 12, 31)); // TSE year-end / new-year closures
    set.add(ymd(year, 1, 2));
    set.add(ymd(year, 1, 3));
  }
  if (marketId === "kr") {
    set.add(yearEndClose(year)); // KRX year-end market-closing day
    set.add(ymd(year, 5, 1)); // KRX closes on Labour Day (근로자의 날/노동절) every year
  }

  return [...set]
    .filter((d) => d.startsWith(`${year}-`) && isWeekday(d))
    // NYSE never closes on Dec 31: when New Year's Day falls on a Saturday it is
    // NOT observed on the preceding Friday (the one exception to the federal
    // Saturday→Friday rule), though date-holidays emits that federal makeup.
    .filter((d) => !(marketId === "us" && d.endsWith("-12-31")))
    .sort();
}

/**
 * Merge exchange-published lists over the rules for [start, start+years).
 * Returns the per-market closure dates, which rule-derived years are
 * approximate, and where each market-year came from (for the build log).
 * @param {number} start first year of the horizon
 * @param {number} [years]
 * @param {ExchangeClosures} [closures]
 * @returns {HolidayData}
 */
export function buildHolidayData(start, years = YEARS, closures = EXCHANGE_CLOSURES) {
  const horizon = { start, end: start + years - 1 };
  const holidays = {};
  const approximate = {};
  const sources = {};
  for (const marketId of Object.keys(MARKETS)) {
    holidays[marketId] = [];
    approximate[marketId] = [];
    sources[marketId] = {};
    for (let y = horizon.start; y <= horizon.end; y++) {
      const published = closures[marketId]?.[y];
      if (published) {
        holidays[marketId].push(...published);
        sources[marketId][y] = "exchange";
      } else {
        holidays[marketId].push(...ruleClosures(marketId, y));
        sources[marketId][y] = "rules";
        if (RULES_APPROXIMATE.includes(marketId)) approximate[marketId].push(y);
      }
    }
  }
  return { holidays, approximate, horizon, sources };
}

/**
 * Every reason this data must not ship (empty = sane). A market-year with zero
 * closures means a source silently broke (date-holidays dropped a country, a
 * list was keyed under the wrong market, …) — the session gate would then
 * report "Open" on real holidays with no visible symptom, so the build fails
 * instead. Hand-transcribed lists are checked for typos a reviewer can miss:
 * a weekend date, a date filed under the wrong year, duplicates, bad order.
 * @param {HolidayData} data
 * @param {ExchangeClosures} [closures]
 * @returns {string[]}
 */
export function findProblems(data, closures = EXCHANGE_CLOSURES) {
  const problems = [];
  for (const [marketId, byYear] of Object.entries(closures)) {
    if (!MARKETS[marketId]) problems.push(`exchange list for unknown market "${marketId}"`);
    for (const [year, dates] of Object.entries(byYear)) {
      dates.forEach((d, i) => {
        const where = `${marketId} ${year} "${d}"`;
        const t = new Date(`${d}T00:00:00Z`);
        // Round-trip so "2026-02-30" (which Date would roll to 2 Mar) is rejected too.
        const valid = /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(t.getTime()) && t.toISOString().startsWith(d);
        if (!valid) return void problems.push(`${where}: not a real YYYY-MM-DD date`);
        if (!d.startsWith(`${year}-`)) problems.push(`${where}: filed under the wrong year`);
        if (!isWeekday(d)) problems.push(`${where}: falls on a weekend (lists hold weekday closures only)`);
        if (i > 0 && d <= dates[i - 1]) problems.push(`${where}: not strictly after "${dates[i - 1]}" (unsorted or duplicate)`);
      });
    }
  }
  for (const marketId of Object.keys(MARKETS)) {
    for (let y = data.horizon.start; y <= data.horizon.end; y++) {
      const n = (data.holidays[marketId] ?? []).filter((d) => d.startsWith(`${y}-`)).length;
      if (n === 0) problems.push(`${marketId} ${y}: no closures at all — a holiday source broke`);
    }
  }
  return problems;
}

function render({ holidays, approximate, horizon }) {
  return `// AUTO-GENERATED by scripts/gen-holidays.mjs — DO NOT EDIT BY HAND.
//
// Exchange full-closure WEEKDAYS (market-local "YYYY-MM-DD") per MarketId, over
// a rolling current+5y horizon. Regenerated on every build (see package.json
// "build"). Only this small date list ships to the client — never the
// date-holidays library (a devDependency).
//
// Sources: KRX/SSE years listed in scripts/exchange-closures.mjs come verbatim
// from the exchange's own published calendar; all other years are rule-derived
// (national public holidays + per-exchange deltas; see the generator header).

export const EXCHANGE_HOLIDAYS: Record<string, string[]> = ${JSON.stringify(holidays, null, 2)};

/** Per market, the years whose set is a known APPROXIMATION: rule-derived
 * CN/KR years with no exchange-published list yet (no bridge days, substitute
 * holidays or election days). The session badge labels these honestly rather
 * than implying false precision. */
export const APPROXIMATE_YEARS: Record<string, readonly number[]> = ${JSON.stringify(approximate)};

/** Inclusive year horizon this file covers; beyond it the holiday gate has no
 * data (falls back to weekend+hours, labelled approx) until the next build. */
export const HOLIDAY_HORIZON = { start: ${horizon.start}, end: ${horizon.end} };
`;
}

function main() {
  const data = buildHolidayData(new Date().getUTCFullYear());
  const problems = findProblems(data);
  if (problems.length) {
    console.error(`[gen-holidays] REFUSING to write ${OUT}:\n  - ${problems.join("\n  - ")}`);
    process.exit(1);
  }
  // Nudge the yearly transcription while it can still matter: the current or
  // next year of a CN/KR market is rule-derived (approximate).
  for (const marketId of RULES_APPROXIMATE) {
    for (const y of data.approximate[marketId].filter((yr) => yr <= data.horizon.start + 1)) {
      console.warn(
        `[gen-holidays] WARN ${marketId} ${y}: no exchange-published list in scripts/exchange-closures.mjs — rule-derived and labelled approx`,
      );
    }
  }
  const body = render(data);
  writeFileSync(OUT, body);
  const bytes = Buffer.byteLength(body, "utf8");
  const counts = Object.entries(data.holidays).map(([k, v]) => `${k}:${v.length}`).join(" ");
  const published = Object.entries(data.sources)
    .flatMap(([k, byYear]) => Object.entries(byYear).filter(([, s]) => s === "exchange").map(([y]) => `${k}${y}`))
    .join(",");
  console.log(
    `[gen-holidays] ${data.horizon.start}–${data.horizon.end} · ${counts} · exchange-published: ${published || "none"} · ${OUT} · ${(bytes / 1024).toFixed(1)} KB`,
  );
}

// Run only when executed (`node scripts/gen-holidays.mjs`), not when a test
// imports the functions above.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
