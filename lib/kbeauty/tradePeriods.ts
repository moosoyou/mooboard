/**
 * Month arithmetic and the Korea Customs release calendar for the Exports tab.
 * Client-safe and pure.
 *
 * A period is a calendar month written "YYYY-MM". Every monthly series, every
 * stored row and every window is keyed on it, and it sorts as a string, so a
 * comparison of two periods is a comparison of two strings.
 */

export type Period = string;

const PERIOD_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isPeriod(s: unknown): s is Period {
  return typeof s === "string" && PERIOD_RE.test(s);
}

function parts(p: Period): [number, number] {
  const m = PERIOD_RE.exec(p);
  if (!m) throw new Error(`not a period: ${p}`);
  return [Number(m[1]), Number(m[2])];
}

export function periodYear(p: Period): number {
  return parts(p)[0];
}

/** 1-12. */
export function periodMonth(p: Period): number {
  return parts(p)[1];
}

export function makePeriod(year: number, month: number): Period {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function addMonths(p: Period, n: number): Period {
  const [y, m] = parts(p);
  const idx = y * 12 + (m - 1) + n;
  return makePeriod(Math.floor(idx / 12), (idx % 12) + 1);
}

/** Whole months from `a` to `b` (positive when b is later). */
export function monthsBetween(a: Period, b: Period): number {
  const [ya, ma] = parts(a);
  const [yb, mb] = parts(b);
  return yb * 12 + mb - (ya * 12 + ma);
}

/** Every period from `from` to `to`, inclusive, oldest first. Empty when to < from. */
export function periodRange(from: Period, to: Period): Period[] {
  const n = monthsBetween(from, to);
  const out: Period[] = [];
  for (let i = 0; i <= n; i++) out.push(addMonths(from, i));
  return out;
}

/** "2026-Q3". */
export function quarterKey(p: Period): string {
  return `${periodYear(p)}-Q${Math.ceil(periodMonth(p) / 3)}`;
}

/** True for Mar, Jun, Sep and Dec — the months that close a calendar quarter. */
export function endsQuarter(p: Period): boolean {
  return periodMonth(p) % 3 === 0;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Aug 2026". */
export function monthLabel(p: Period): string {
  return `${MONTHS[periodMonth(p) - 1]} ${periodYear(p)}`;
}

/** "Aug". */
export function shortMonth(p: Period): string {
  return MONTHS[periodMonth(p) - 1];
}

/** "2026-Q3" → "3Q26": the board's ONE quarter notation (the filings' own, and the 10-year view's). */
export function quarterShort(q: string): string {
  const m = /^(\d{4})-Q([1-4])$/.exec(q);
  if (!m) throw new Error(`not a quarter: ${q}`);
  return `${m[2]}Q${m[1].slice(2)}`;
}

/**
 * A quarter so far, for the months published — ONE wording on every surface
 * that shows one (the Exports quarter-to-date tile, the Companies quarter not
 * yet filed, the 10-year running point): "Jul–Aug 2026 · 2 of 3 months of
 * 3Q26", and once the quarter is read in full "Jul–Sep 2026 · all 3 months of
 * 3Q26". It names the months first because they are the fact; it is never a
 * projection of the quarter. Month ranges always carry the year. `of` is the
 * count alone ("2 of 3 months", "all 3 months"), for a cell that names the
 * quarter itself; a year earlier is `range` of the same months, a year back.
 */
export function monthsSoFarLabel(
  to: Period,
  quarterName?: string,
): { from: Period; months: number; complete: boolean; range: string; priorRange: string; of: string; count: string; text: string } {
  const months = ((periodMonth(to) - 1) % 3) + 1;
  const from = addMonths(to, -(months - 1));
  const span = (a: Period, b: Period) => (a === b ? monthLabel(b) : `${shortMonth(a)}–${shortMonth(b)} ${periodYear(b)}`);
  const q = quarterName ?? quarterShort(quarterKey(to));
  const range = span(from, to);
  const complete = months === 3;
  const of = complete ? "all 3 months" : `${months} of 3 months`;
  const count = `${of} of ${q}`;
  return { from, months, complete, range, priorRange: span(addMonths(from, -12), addMonths(to, -12)), of, count, text: `${range} · ${count}` };
}

/** The API's query form, "202608". */
export function toYymm(p: Period): string {
  return p.replace("-", "");
}

/**
 * The API's `year` field as a period, or null for anything that is not ONE
 * calendar month.
 *
 * The docs sample is "2016.01". The other spellings are accepted because the
 * format is documented by one sample, not a specification — and a row that is
 * not a single month (a "총계" total line, a bare "2026" annual line) must be
 * recognised as such and dropped, never parsed into a month it does not
 * describe.
 */
export function periodFromApi(raw: string): Period | null {
  const s = raw.trim();
  const m = /^(\d{4})[.\-/]?(\d{1,2})$/.exec(s);
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  // "2026.1" is January; "20261" is ambiguous with nothing else, so allow it
  // only with a separator.
  if (m[2].length === 1 && !/[.\-/]/.test(s)) return null;
  return makePeriod(Number(m[1]), month);
}

/** The calendar date in Seoul. KCS publishes on Korean days, so the release
 *  clock runs in KST whatever the server's zone. */
export function kstDate(now: Date): { year: number; month: number; day: number; iso: string } {
  const k = new Date(now.getTime() + 9 * 3_600_000);
  const year = k.getUTCFullYear();
  const month = k.getUTCMonth() + 1;
  const day = k.getUTCDate();
  return { year, month, day, iso: `${makePeriod(year, month)}-${String(day).padStart(2, "0")}` };
}

/**
 * The day of the month KCS publishes the previous month's confirmed figures.
 * The dataset description on data.go.kr says "매월 15일경" (around the 15th of
 * every month), and August 2026 was released on 15 Sep 2026 per the trade
 * press. The day the API itself serves a month is UNVERIFIED — which is why the
 * cron polls daily from the 15th to the 28th and the board distinguishes "not
 * yet published" from "fetch failed" rather than assuming the 15th.
 *
 * (The schedule used to start on the 14th, "to catch an early release". It
 * could not: on the 14th `expectedLatest` still names the month before, and
 * the run only ever probes the expected month, so the 14th's run re-checked a
 * month already banked.)
 */
export const RELEASE_DAY = 15;

/**
 * The scheduled run's time of day, KST — vercel.json's "10 1 15-28 * *"
 * (01:10 UTC). Off the hour and the half hour on purpose, like the other
 * crons. Kept here because the status line needs it: see `firstCheckDue`.
 */
export const CHECK_TIME_KST = "10:10";

/** How long after CHECK_TIME_KST a run is given to have started and written
 *  its run row (Vercel may start a cron some minutes late; a run lasts up to
 *  five). */
export const CHECK_GRACE_MS = 60 * 60_000;

/**
 * The moment by which the first scheduled check of `period` should have
 * happened: its release day at CHECK_TIME_KST, plus CHECK_GRACE_MS. Before it,
 * "not checked yet" is simply the release morning, not a stale feed.
 */
export function firstCheckDue(period: Period): number {
  return Date.parse(`${releaseDateOf(period)}T${CHECK_TIME_KST}:00+09:00`) + CHECK_GRACE_MS;
}

/**
 * The newest month that SHOULD be published as of `now`: last month once the
 * 15th has come in Seoul, the month before that until then.
 */
export function expectedLatest(now: Date): Period {
  const k = kstDate(now);
  const thisMonth = makePeriod(k.year, k.month);
  return addMonths(thisMonth, k.day >= RELEASE_DAY ? -1 : -2);
}

/** When `period` is expected to be published: ≈ the 15th of the month after it. */
export function releaseDateOf(period: Period): string {
  return `${addMonths(period, 1)}-${RELEASE_DAY}`;
}

/**
 * The next month due after `latestBanked`, when it is due, and whether that
 * date has already passed — "next ≈ 15 Oct", or, when the month is late,
 * "Aug overdue since ≈ 15 Sep" rather than a date in the past that reads as a
 * promise.
 */
export function nextRelease(latestBanked: Period, now: Date): { period: Period; approxDate: string; overdue: boolean } {
  const period = addMonths(latestBanked, 1);
  const approxDate = releaseDateOf(period);
  return { period, approxDate, overdue: kstDate(now).iso >= approxDate };
}

/** "15 Oct" from "2026-10-15". */
export function dayMonthLabel(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}
