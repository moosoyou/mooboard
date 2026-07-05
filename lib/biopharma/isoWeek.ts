/**
 * Pure ISO-8601 week helpers (UTC, no library). Weeks run Monday 00:00 → next
 * Monday 00:00 (half-open). Week 1 is the week containing the year's first
 * Thursday (equivalently, Jan 4). All math is in UTC ms so there's no DST/leap
 * drift. Used by the digest archive to map a permalink ("2026-W27") to a bounded
 * [start, end) window and to enumerate weeks from banking-start to now.
 */

const DAY = 86_400_000;
const WEEK_ID = /^(\d{4})-W(\d{2})$/;

/** Midnight-UTC of a date's calendar day. */
function utcMidnight(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/** Day of week with Monday = 0 … Sunday = 6. */
function isoDow(date: Date): number {
  return (date.getUTCDay() + 6) % 7;
}

/** Monday 00:00 UTC of the ISO week containing `date`. */
export function isoWeekStartOf(date: Date): Date {
  const d = utcMidnight(date);
  d.setUTCDate(d.getUTCDate() - isoDow(d));
  return d;
}

function isoWeekParts(date: Date): { year: number; week: number } {
  // Thursday of this week determines the ISO week-year and number.
  const thursday = utcMidnight(date);
  thursday.setUTCDate(thursday.getUTCDate() - isoDow(thursday) + 3);
  const year = thursday.getUTCFullYear();
  const firstThursday = new Date(Date.UTC(year, 0, 4));
  firstThursday.setUTCDate(firstThursday.getUTCDate() - isoDow(firstThursday) + 3);
  // Both are Thursdays → the gap is an exact multiple of 7 days.
  const week = 1 + Math.round((thursday.getTime() - firstThursday.getTime()) / (7 * DAY));
  return { year, week };
}

/** ISO week id ("YYYY-Www", zero-padded) for a UTC instant. */
export function isoWeekId(date: Date): string {
  const { year, week } = isoWeekParts(date);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/**
 * Parse "YYYY-Www" → its half-open [startIso, endIso) window (Monday 00:00 UTC
 * inclusive .. next Monday 00:00 UTC exclusive), or null if malformed OR not a
 * real ISO week (e.g. W53 in a 52-week year — caught by the round-trip guard).
 */
export function isoWeekRange(id: string): { startIso: string; endIso: string } | null {
  const m = WEEK_ID.exec(id);
  if (!m) return null;
  const year = Number(m[1]);
  const week = Number(m[2]);
  if (week < 1 || week > 53) return null;
  // Monday of ISO week 1 = Monday of the week containing Jan 4.
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const week1Monday = new Date(jan4);
  week1Monday.setUTCDate(jan4.getUTCDate() - isoDow(jan4));
  const start = new Date(week1Monday.getTime() + (week - 1) * 7 * DAY);
  // A non-existent W53 rolls into next year's W01 → reject on the mismatch.
  if (isoWeekId(start) !== id) return null;
  const end = new Date(start.getTime() + 7 * DAY);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

/** Every ISO week id from the week of `fromIso` through the week of `toIso`,
 * inclusive, ascending. Empty when `from` is after `to`. */
export function enumerateWeeks(fromIso: string, toIso: string): string[] {
  const from = isoWeekStartOf(new Date(fromIso)).getTime();
  const to = isoWeekStartOf(new Date(toIso)).getTime();
  if (from > to) return [];
  const out: string[] = [];
  for (let t = from; t <= to; t += 7 * DAY) out.push(isoWeekId(new Date(t)));
  return out;
}

/** "Jun 29 – Jul 5" label for a week id (UTC), or null if the id is invalid. */
export function isoWeekLabel(id: string): string | null {
  const r = isoWeekRange(id);
  if (!r) return null;
  const start = new Date(r.startIso);
  const sunday = new Date(new Date(r.endIso).getTime() - DAY); // inclusive last day
  const fmt = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return `${fmt(start)} – ${fmt(sunday)}`;
}
