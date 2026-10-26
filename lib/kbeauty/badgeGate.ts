import { isoWeek, continuesRun, type BadgeMarket, type PageState } from "./badge";
import { refusalOf } from "./collector";
import { NODES, nodesInBatch } from "./nodes";
import { daysBefore, pauseGuard, PAUSE_WINDOW_DAYS, WESTERN_MARKETS } from "./shelfBatch";
import { MIN_HISTORY_DAYS } from "./historyNodes";
import type { LaneRunRow } from "./shelfStore.supabase";

/**
 * "Bought in past month" badge pilot (PRIVATE) — when a slot does NOT run.
 * Pure: every rule of the pilot's build spec (§5, its gates; the spec is
 * kept with the owner, not in the repo) is a branch here, read off rows the
 * route has already fetched, and each has a test (badgeGate.test.ts, B6).
 *
 * No Amazon request is made before every gate passes, and the first gate that
 * fails stands the market down for that slot:
 *   4  the slot clock (`slotClock`, no I/O): the Black Friday blackout, the
 *      pilot's last day, Wednesday or Saturday in Seoul, a start at
 *      10:00–11:19 UTC (the database's own limit is 11:29, so a run that
 *      starts late still ends its requests inside it);
 *   6  the owner's switch (the control row) is on, and its time readable;
 *   7  no halt since the owner last changed the switch (`haltEvents`), and no
 *      other slot still running (a start row with no end row yet);
 *   8  the pilot's 4 weeks are not over, and the week's cap (`weekCap`);
 *   9  the week: this market not read this ISO week, no stop this week in
 *      either market (any h2 event of a slot this week, however it was
 *      recorded), and on Saturday only after this market's Wednesday stood
 *      down;
 *  10  health: each market on its own 7-day record (owner, 23 Oct: Q3 = B);
 *  11  today: no refusal of this market's board lists today, and today's
 *      07:00 rows for its Beauty and Facial skin care lists are there;
 *  12  any read these gates need that failed stands the market down.
 * Gates 1–3 (auth, production, the env switch) and 5 (the claim) are the
 * route's; 13 (the selection) is badgeSelect.ts.
 */

/* ── The pilot's fixed numbers ───────────────────────────────────────── */

/** Requests per market per pilot week: week 1, 2, 3, 4 (owner, 23 Oct: Q6 = the ramp). */
export const BADGE_RAMP = [5, 10, 20, 20] as const;
export const BADGE_PILOT_WEEKS = BADGE_RAMP.length;
/** Q3 — "western_90" (A): the 07:00 run's Western lanes at 90%, both markets; "own_7_days" (B): each market on its own 7-day record. */
export type HealthMode = "western_90" | "own_7_days";
/** The owner's answer (23 Oct, "defaults, proceed"): (B). */
export const BADGE_HEALTH_GATE: HealthMode = "own_7_days";
/** Reads a lane's 30 days must hold for its stayers to be read: the board's 14 in the US; Japan from 10 (owner, 23 Oct: Q4). */
export const BADGE_MIN_READS: Record<BadgeMarket, number> = { US: MIN_HISTORY_DAYS, JP: 10 };
/** The Black Friday blackout (Seoul dates, both counted): ISO week 48 and the Tuesday after Cyber Monday. */
export const BLACKOUT = { from: "2026-11-23", to: "2026-12-01" } as const;
/** The pilot's last possible day (Seoul). */
export const PILOT_LAST_DAY = "2026-12-31";
/** The slot hours, UTC minutes from midnight: 10:00 up to (not including) 11:30 — 19:00–20:29 KST. The database refuses an attempt outside them. */
export const SLOT_FROM_MIN = 10 * 60;
export const SLOT_UNTIL_MIN = 11 * 60 + 30;
/**
 * A slot STARTS only before 11:20 UTC: its last request comes within the run's
 * time budget (180 s), so it always falls inside the database's 11:29 — a late
 * start stands down "not a slot hour" instead of meeting the database's refusal
 * mid-run (which would stop and halt the pilot). Pinned in badgePins.test.ts.
 */
export const SLOT_START_UNTIL_MIN = 11 * 60 + 20;
/** A start row with no end row counts as unfinished this long after it was written: maxDuration (300 s) and a minute. */
export const UNFINISHED_AFTER_MS = 360_000;
/** The board lists whose 07:00 rows the today gate looks for. */
export const TODAY_LISTS = ["beauty", "beauty/face"] as const;

/* ── Rows the gates read ─────────────────────────────────────────────── */

export interface AttemptRow {
  marketplace: string;
  run_date: string;
  iso_week: string;
  seq: number;
  asin: string;
  attempted_at: string;
}

export interface RunRow {
  marketplace: string;
  run_date: string;
  phase: "start" | "end";
  iso_week: string;
  slot: string;
  status: string | null;
  stop_state: string | null;
  reason: string | null;
  /** Evidence pages the run could not store (end rows): any is a halt (h2 v). Since owner SQL v3.8 no page is kept and the app writes none (the column's default, 0); the rule stays. */
  evidence_missing?: number | null;
  /** Requests the run made (end rows): tells an attempt row its run never requested (`unrequestedAttempts`). */
  requested?: number | null;
  written_at: string;
}

/** An observation as the halt reads it: what came back, and when. */
export interface ObsState {
  marketplace: string;
  run_date: string;
  seq: number;
  asin: string;
  page_state: string;
  requested_at: string;
}

/** A kb_run row of a morning after a pilot day (any US list). */
export interface MorningRun {
  capture_date: string;
  node: string;
  marketplace: string;
  status: string;
  error: string | null;
  captured_at: string;
}

/** A read the gates need: its rows, or why it could not be made. */
export type Read<T> = { ok: true; value: T } | { ok: false; error: string };

/* ── Dates ───────────────────────────────────────────────────────────── */

const DAY_MS = 86_400_000;
const isoPlus = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
/** The Seoul calendar date of an instant (Seoul keeps no daylight saving). */
export function seoulDate(at: Date | number | string): string {
  return new Date(new Date(at).getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
}
const ms = (ts: string) => Date.parse(ts);

/* ── Gate 4: the slot clock (no I/O) ─────────────────────────────────── */

export type SlotClock = { ok: true; date: string; slot: "wed" | "sat"; isoWeek: string } | { ok: false; reason: string };

/**
 * Gate 4, from the request time alone: the Seoul date is outside the Black
 * Friday blackout ("Black Friday blackout") and on or before 31 Dec 2026
 * ("pilot over"); it is a Wednesday or Saturday in Seoul ("not a slot day");
 * the UTC time is 10:00–11:19 ("not a slot hour": a start no later than
 * that ends its requests before the database's 11:30). The calendar is read
 * first so a day in the blackout says so whatever its weekday (1 Dec is a
 * Tuesday). The database refuses an attempt outside the same calendar and
 * 10:00–11:29 UTC.
 */
export function slotClock(now: Date): SlotClock {
  const date = seoulDate(now);
  if (date >= BLACKOUT.from && date <= BLACKOUT.to) return { ok: false, reason: "Black Friday blackout" };
  if (date > PILOT_LAST_DAY) return { ok: false, reason: "pilot over" };
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  if (dow !== 3 && dow !== 6) return { ok: false, reason: "not a slot day" };
  const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
  if (minute < SLOT_FROM_MIN || minute >= SLOT_START_UNTIL_MIN) return { ok: false, reason: "not a slot hour" };
  return { ok: true, date, slot: dow === 3 ? "wed" : "sat", isoWeek: isoWeek(date) };
}

/* ── Gate 7: the halt ────────────────────────────────────────────────── */

/** Seoul dates strictly before `today` with at least one attempt, either market. Today is never one. */
export function pilotDays(attempts: readonly AttemptRow[], today: string): string[] {
  return [...new Set(attempts.map((a) => a.run_date).filter((d) => d < today))].sort();
}

export interface HaltEvent {
  kind: "h1" | "h2" | "h3";
  /** When it happened (an instant). */
  at: string;
  /** Its Seoul date. */
  date: string;
  /** What happened, in words. */
  text: string;
  /** h2 only: the slot it happened in (its ISO week is a week with a stop: gate 9). */
  slot?: SlotRef;
  /** h2 only: which of its six kinds (see `haltEvents`), so the report can name each item's own event. */
  part?: "i" | "ii" | "iii" | "iv" | "v" | "vi";
  /** h2 (ii) and (iv): the request's sequence number in its run. */
  seq?: number;
  /** h1 and h3: the pilot day whose next morning it read. */
  pilotDay?: string;
}

export interface SlotRef {
  marketplace: string;
  run_date: string;
}

export interface HaltInputs {
  attempts: readonly AttemptRow[];
  runs: readonly RunRow[];
  obs: readonly ObsState[];
  /** kb_run rows of the US, any list, dated the morning after each pilot day. */
  mornings: readonly MorningRun[];
  /** This invocation's own claim, which never counts against it. */
  own: SlotRef;
  /**
   * Slots still in progress (a start row with no end row, under 360 s old:
   * `slotsInProgress`). Like `own`, their unfinished start row (iii) and their
   * attempts not yet answered (iv) are not events yet. The gate passes them and
   * then stands the market down "another slot is still running"; the report
   * lists them as in progress.
   */
  inProgress?: readonly SlotRef[];
  /** The Seoul date of this slot. */
  today: string;
}

const key = (...xs: (string | number)[]) => xs.join("|");

/**
 * Every halt event dated at or before `now` (gate 7). A later event is not
 * one; an event whose time cannot be read as an instant is dated `now` (it
 * halts: the gate never fails open on a time it cannot read).
 *  h1  a US kb_run row on the morning after a pilot day, on any US list, that
 *      reads as Amazon refusing the collector (`refusalOf`: its bot check, or
 *      HTTP 403 / 429 / 503) — a "skipped:" row is not one; at its captured_at.
 *  h2  (i) an end row that stopped, whatever stopped it, at its written_at;
 *      (ii) an observation that was not a product page (nor another
 *      variation's), at its requested_at; (iii) a start row with no end row
 *      written more than 360 s ago, and (iv) an attempt with no observation —
 *      each dated 360 s after it was written, when it BECAME unfinished, not
 *      when it began (review round 4): a switch change made while the slot was
 *      still running cannot forgive a crash that comes after it; the owner
 *      SQL v3.5 dates them the same way. (iii) and (iv) are never this
 *      invocation's own nor a slot still in progress; (v) an end row that
 *      lost an evidence page (`evidence_missing` > 0: a failed write, which
 *      stops its run), at its written_at; (vi) a slot holding more attempt
 *      rows than its end row (not a stopped one: that is i) says it requested
 *      — another invocation's lost-claim close took the slot's end row while a
 *      run of it was asking, so that run's own end row, and any stop only it
 *      would have recorded, was refused (final round 1) — at the later of the
 *      end row's written_at and the slot's last attempted_at.
 *  h3  a pilot day whose next-morning 07:00 US rows (Beauty, Facial skin
 *      care) were not in kb_run by 09:00 KST that morning, read once 09:00 KST
 *      has passed; at 09:00 KST that morning. Fixed then (review round 5): a
 *      row counts only if it was captured by 09:00 KST, so a later rerun of the
 *      collector (a manual run to fill the morning) writes rows for that date
 *      but never lifts the halt, nor the ramp's freeze — only the switch does,
 *      as for h1 and h2. A row whose time cannot be read counts as missing.
 */
export function haltEvents(input: HaltInputs, now: Date): HaltEvent[] {
  const t = now.getTime();
  const out: HaltEvent[] = [];
  const push = (kind: HaltEvent["kind"], at: string, text: string, more: { slot?: SlotRef; part?: HaltEvent["part"]; seq?: number; pilotDay?: string } = {}) => {
    const read = ms(at);
    const m = Number.isFinite(read) ? read : t;
    if (m > t) return;
    const { slot, part, seq, pilotDay } = more;
    out.push({
      kind, at: new Date(m).toISOString(), date: seoulDate(m), text: Number.isFinite(read) ? text : `${text} (its time could not be read)`,
      ...(slot ? { slot: { marketplace: slot.marketplace, run_date: slot.run_date } } : {}),
      ...(part ? { part } : {}),
      ...(seq != null ? { seq } : {}),
      ...(pilotDay ? { pilotDay } : {}),
    });
  };
  /** When a slot or a request became unfinished: 360 s after it was written (an unreadable time stays unreadable: dated now). */
  const unfinishedAt = (ts: string) => {
    const w = ms(ts);
    return Number.isFinite(w) ? new Date(w + UNFINISHED_AFTER_MS).toISOString() : ts;
  };
  const days = pilotDays(input.attempts, input.today);
  const mine = [input.own, ...(input.inProgress ?? [])];
  const isOwn = (r: SlotRef) => mine.some((o) => r.marketplace === o.marketplace && r.run_date === o.run_date);

  // h1, h3 — the mornings after each pilot day.
  for (const day of days) {
    const morning = isoPlus(day, 1);
    const rows = input.mornings.filter((r) => r.capture_date === morning && r.marketplace === "US");
    for (const r of rows) {
      const kind = refusalOf(r.error);
      if (kind) push("h1", r.captured_at, `Amazon refused the US ${r.node} list (${kind}) the morning after the pilot day of ${day}`, { pilotDay: day });
    }
    // h3 is fixed at 09:00 KST: only a row captured by then counts (an unreadable time counts as missing).
    const nineKst = `${morning}T00:00:00.000Z`;
    const due = ms(nineKst);
    if (due <= t) {
      const byNine = (r: MorningRun) => {
        const c = ms(r.captured_at);
        return Number.isFinite(c) && c <= due;
      };
      const missing = TODAY_LISTS.filter((n) => !rows.some((r) => r.node === n && byNine(r)));
      const late = missing.filter((n) => rows.some((r) => r.node === n));
      if (missing.length)
        push(
          "h3",
          nineKst,
          `the 07:00 KST US ${missing.join(" and ")} rows of ${morning} were missing at 09:00 KST (the morning after the pilot day of ${day}${late.length ? `; the ${late.join(" and ")} row${late.length === 1 ? "" : "s"} came only after 09:00 KST, which does not lift the halt` : ""})`,
          { pilotDay: day },
        );
    }
  }

  // h2 (i) — a stopped run.
  for (const r of input.runs) if (r.phase === "end" && r.status === "stopped") push("h2", r.written_at, `the ${r.marketplace} run of ${r.run_date} stopped (${r.stop_state ?? "no stop state"})`, { slot: r, part: "i" });
  // h2 (v) — a run that lost an evidence page (the upload failed). No page is kept since owner SQL v3.8, so no run records one; the rule stays.
  for (const r of input.runs)
    if (r.phase === "end" && (r.evidence_missing ?? 0) > 0) push("h2", r.written_at, `the ${r.marketplace} run of ${r.run_date} could not store ${r.evidence_missing} evidence page${r.evidence_missing === 1 ? "" : "s"}`, { slot: r, part: "v" });
  // h2 (ii) — an answer that was not a product page.
  for (const o of input.obs) if (!continuesRun(o.page_state as PageState)) push("h2", o.requested_at, `${o.page_state} on ${o.marketplace} request ${o.seq} (${o.asin}) of ${o.run_date}`, { slot: o, part: "ii", seq: o.seq });
  // h2 (iii) — a slot that started and never ended.
  const ended = new Set(input.runs.filter((r) => r.phase === "end").map((r) => key(r.marketplace, r.run_date)));
  for (const r of input.runs) {
    if (r.phase !== "start" || ended.has(key(r.marketplace, r.run_date)) || isOwn(r)) continue;
    // A start time that cannot be read counts as unfinished (dated now by `push`).
    const w = ms(r.written_at);
    if (!Number.isFinite(w) || w + UNFINISHED_AFTER_MS < t) push("h2", unfinishedAt(r.written_at), `the ${r.marketplace} slot of ${r.run_date} started and never finished`, { slot: r, part: "iii" });
  }
  // h2 (iv) — a request allowed and never recorded; or an attempt row its run never requested (still an event: its run stopped).
  const seen = new Set(input.obs.map((o) => key(o.marketplace, o.run_date, o.seq)));
  const unrequested = unrequestedAttempts(input.attempts, input.runs, input.obs);
  for (const a of input.attempts) {
    if (seen.has(key(a.marketplace, a.run_date, a.seq)) || isOwn(a)) continue;
    const text = unrequested.has(key(a.marketplace, a.run_date, a.seq))
      ? `${a.marketplace} attempt ${a.seq} (${a.asin}) of ${a.run_date}: its row was written but never confirmed to the app, which made no request`
      : `${a.marketplace} request ${a.seq} (${a.asin}) of ${a.run_date} has no recorded answer`;
    push("h2", unfinishedAt(a.attempted_at), text, { slot: a, part: "iv", seq: a.seq });
  }
  // h2 (vi) — a slot holding more attempt rows than its end row says it requested. No run writes such an end row:
  // a completed, partial or stood-down end row's `requested` is its attempt rows, and a stopped one is (i) already.
  // It is what another invocation's lost-claim close leaves when it lands while a run of the same slot is asking:
  // that run's own end row is then refused (the slot's key is taken), with any stop or lost evidence page only it
  // would have recorded. Dated when the later of the two rows was written (an unreadable time: now).
  const attemptsOf = new Map<string, AttemptRow[]>();
  for (const a of input.attempts) attemptsOf.set(key(a.marketplace, a.run_date), [...(attemptsOf.get(key(a.marketplace, a.run_date)) ?? []), a]);
  for (const r of input.runs) {
    if (r.phase !== "end" || r.status === "stopped") continue;
    const mine = attemptsOf.get(key(r.marketplace, r.run_date)) ?? [];
    const said = r.requested ?? 0;
    if (mine.length <= said) continue;
    const times = [r.written_at, ...mine.map((a) => a.attempted_at)];
    const at = times.some((x) => !Number.isFinite(ms(x))) ? "unreadable" : times.reduce((x, y) => (ms(y) > ms(x) ? y : x));
    push(
      "h2",
      at,
      `the ${r.marketplace} slot of ${r.run_date} holds ${mine.length} attempt row${mine.length === 1 ? "" : "s"}, but its end row (${r.status ?? "no status"}) says ${said} requested: another invocation closed the slot while its run was asking, so that run's own end row (and any stop it recorded) was not written`,
      { slot: r, part: "vi" },
    );
  }
  return out.sort((a, b) => ms(a.at) - ms(b.at) || a.text.localeCompare(b.text));
}

/**
 * Attempt rows written but never requested (`${market}|${date}|${seq}`): no
 * observation, and the run's end row stopped at that very attempt
 * ("attempt_refused", having requested one fewer). The run loop asks for a
 * page only once its attempt insert is confirmed; when the database's answer
 * was lost (a timeout, a dropped connection), the row may exist though no
 * request was made, and the end row says so. Without an end row nothing is
 * known: such an attempt stays "a request with no recorded answer".
 */
export function unrequestedAttempts(
  attempts: readonly AttemptRow[],
  runs: readonly Pick<RunRow, "marketplace" | "run_date" | "phase" | "status" | "stop_state" | "requested">[],
  obs: readonly { marketplace: string; run_date: string; seq: number }[],
): Set<string> {
  const seen = new Set(obs.map((o) => key(o.marketplace, o.run_date, o.seq)));
  const out = new Set<string>();
  for (const a of attempts) {
    if (seen.has(key(a.marketplace, a.run_date, a.seq))) continue;
    const end = runs.find((r) => r.phase === "end" && r.marketplace === a.marketplace && r.run_date === a.run_date);
    if (end?.status === "stopped" && end.stop_state === "attempt_refused" && end.requested != null && a.seq === end.requested + 1) out.add(key(a.marketplace, a.run_date, a.seq));
  }
  return out;
}

/**
 * The newest of `events` when it is later than the switch's last change
 * (`switchedAt`, the control row's updated_at); else null. A switch time that
 * cannot be read means halted.
 */
export function unresumed(events: readonly HaltEvent[], switchedAt: string): HaltEvent | null {
  const latest = events.at(-1);
  if (!latest) return null;
  const on = ms(switchedAt);
  return !Number.isFinite(on) || ms(latest.at) > on ? latest : null;
}

/** The newest halt event, when it is later than the switch's last change; else null. */
export function haltEvent(input: HaltInputs, now: Date, switchedAt: string): HaltEvent | null {
  return unresumed(haltEvents(input, now), switchedAt);
}

/**
 * Slots still in progress at `now`: a start row with no end row, other than
 * `own`, written no more than 360 s ago (older, it is a halt: h2 iii). One whose
 * time cannot be read is not here — it is a halt.
 */
export function slotsInProgress(runs: readonly RunRow[], now: Date, own?: SlotRef): RunRow[] {
  const t = now.getTime();
  const ended = new Set(runs.filter((r) => r.phase === "end").map((r) => key(r.marketplace, r.run_date)));
  return runs.filter((r) => {
    if (r.phase !== "start" || ended.has(key(r.marketplace, r.run_date))) return false;
    if (own && r.marketplace === own.marketplace && r.run_date === own.run_date) return false;
    const w = ms(r.written_at);
    return Number.isFinite(w) && w + UNFINISHED_AFTER_MS >= t;
  });
}

/* ── Gate 8: the pilot's weeks and the ramp ──────────────────────────── */

/** Pilot week of an ISO week: 1 + the distinct ISO weeks before it with any attempt (either market). A week with none (the blackout) is not counted. */
export function pilotWeek(attempts: readonly AttemptRow[], week: string): number {
  return 1 + new Set(attempts.map((a) => a.iso_week).filter((w) => w < week)).size;
}

/**
 * The week's cap: BADGE_RAMP[k − 1] — unless a halt event (h1–h3) has
 * happened in the pilot, resumed or not: then never above the cap of the
 * pilot week the first one fell in (no step up after a halt). Only events on
 * or after the pilot's first request day count (review round 4) — read as
 * the day of the pilot's first attempt row, a row written without a request
 * included, which can only freeze the cap sooner (final round 2): a slot that
 * stood down before any attempt row was ever written — switched off, say —
 * and lost its end row is still a halt until the owner switches on, but it
 * does not cancel the ramp before the pilot has begun. From that day on,
 * every event counts, a stood-down slot's included.
 *
 * The freeze is the cap of the last week that made a request by the event's
 * ISO week — the week's own when it made one. A halt in a week that made no
 * request freezes at the last week before it that did (final round 1): W45
 * asks 5, W46 stops before asking, W47 asks 5 again, never 10. That holds
 * whether W46 held no attempt row, or only an attempt row whose confirmation
 * was lost, so that its run asked nothing (`unrequestedAttempts`: query f).
 * Such a row still makes W46 a pilot week (`pilotWeek`, as the database
 * counts it: W47 is pilot week 3); it only does not lift the freeze. An
 * attempt with no recorded answer and no end row to say otherwise counts as
 * a request. Counting only the weeks that asked can only lower a cap: the
 * database's own ramp still bounds it.
 */
export function weekCap(
  k: number,
  attempts: readonly AttemptRow[],
  events: readonly HaltEvent[],
  runs: Parameters<typeof unrequestedAttempts>[1],
  obs: Parameters<typeof unrequestedAttempts>[2],
): number {
  const ramp = (n: number) => BADGE_RAMP[Math.min(Math.max(n, 1), BADGE_PILOT_WEEKS) - 1];
  const firstDay = attempts.reduce<string | null>((d, a) => (d == null || a.run_date < d ? a.run_date : d), null);
  const first = firstDay == null ? undefined : events.find((e) => e.date >= firstDay);
  if (!first) return ramp(k);
  const by = isoWeek(first.date);
  const unrequested = unrequestedAttempts(attempts, runs, obs);
  const asked = new Set(attempts.filter((a) => a.iso_week <= by && !unrequested.has(key(a.marketplace, a.run_date, a.seq))).map((a) => a.iso_week)).size;
  return Math.min(ramp(k), ramp(Math.max(1, asked)));
}

/* ── Gate 10: health ─────────────────────────────────────────────────── */

/** The board lists a market is read on (NODES with a path there), from their `since`. */
function boardLists(market: string, day: string): string[] {
  return NODES.filter((n) => n.paths[market] && !(n.since?.[market] && day < n.since[market])).map((n) => n.key);
}

export interface OwnRecord {
  pass: boolean;
  /** Board lists × days banked, of those expected. */
  banked: number;
  expected: number;
  /** The first list-day not banked, and the first refusal, if any. */
  unbanked?: string;
  refused?: string;
  reason: string | null;
}

/**
 * (B) `own_7_days`: on each of the last 7 Seoul days (today's included) every
 * board list of the market was banked (an ok kb_run row), and no row of that
 * market on any list carries a refusal (`refusalOf`).
 */
export function ownRecord(market: string, rows: readonly LaneRunRow[], today: string): OwnRecord {
  const days = Array.from({ length: PAUSE_WINDOW_DAYS }, (_, i) => daysBefore(today, PAUSE_WINDOW_DAYS - 1 - i));
  const first = days[0];
  const mine = rows.filter((r) => r.marketplace === market && r.captureDate >= first && r.captureDate <= today);
  const ok = new Set(mine.filter((r) => r.status === "ok").map((r) => key(r.captureDate, r.node)));
  let banked = 0;
  let expected = 0;
  let unbanked: string | undefined;
  for (const d of days)
    for (const n of boardLists(market, d)) {
      expected++;
      if (ok.has(key(d, n))) banked++;
      else unbanked ??= `${n} on ${d}`;
    }
  const refusal = [...mine].sort((a, b) => a.captureDate.localeCompare(b.captureDate) || a.node.localeCompare(b.node)).find((r) => refusalOf(r.error));
  const refused = refusal ? `${refusalOf(refusal.error)} on ${refusal.node}, ${refusal.captureDate}` : undefined;
  const reason = refused
    ? `Amazon refused ${market} in the last ${PAUSE_WINDOW_DAYS} days (${refused})`
    : unbanked
      ? `${market}'s board lists were not all banked in the last ${PAUSE_WINDOW_DAYS} days (${unbanked} was not)`
      : null;
  return { pass: reason == null, banked, expected, ...(unbanked ? { unbanked } : {}), ...(refused ? { refused } : {}), reason };
}

/** (A) `western_90`: the 07:20 run's own pause guard over the 07:00 run's Western lanes, for both markets. */
export function western90(rows: readonly LaneRunRow[], today: string): { pass: boolean; banked: number; expected: number; reason: string | null } {
  const aNodes = nodesInBatch("a");
  const lanes = aNodes.flatMap((n) => WESTERN_MARKETS.filter((m) => n.paths[m]).map((m) => ({ node: n.key, marketplace: m, since: n.since?.[m] })));
  const g = pauseGuard([...rows], lanes, today);
  return { pass: g.pause == null, banked: g.banked, expected: g.expected, reason: g.pause };
}

/** What the health gate reads: the 07:00 run's Western lanes (A), and every list of this market (B and the today gate). */
export const HEALTH_READS = {
  westernNodes: () => nodesInBatch("a").map((n) => n.key),
  westernMarkets: () => [...WESTERN_MARKETS],
  /** Every list the collector reads (both runs), for refusals only — a refusal on any list counts; nothing of these lists is shown. */
  marketNodes: () => [...nodesInBatch("a"), ...nodesInBatch("b")].map((n) => n.key),
  boardNodes: (market: string) => NODES.filter((n) => n.paths[market]).map((n) => n.key),
  from: (today: string) => daysBefore(today, PAUSE_WINDOW_DAYS - 1),
};

/* ── badgeGate: gates 6–12 in order ──────────────────────────────────── */

export interface GateInputs {
  market: BadgeMarket;
  now: Date;
  clock: { date: string; slot: "wed" | "sat"; isoWeek: string };
  control: Read<{ enabled: boolean; updated_at: string }>;
  attempts: Read<AttemptRow[]>;
  runs: Read<RunRow[]>;
  obs: Read<ObsState[]>;
  mornings: Read<MorningRun[]>;
  /** The 07:00 run's Western lane rows over the 7 days (mode A). */
  westernRuns: Read<LaneRunRow[]>;
  /** This market's rows on every list over the 7 days (mode B, and today's 07:00 rows). */
  marketRuns: Read<LaneRunRow[]>;
  /** Markets Amazon refused on their board lists today (`refusedMarkets`). */
  refusedToday: Read<ReadonlyMap<string, string>>;
  mode?: HealthMode;
}

/** What the gates read, as the end row records it (no keys, nothing personal). */
export interface GateReading {
  mode: HealthMode;
  control?: { enabled: boolean; updated_at: string };
  halt?: HaltEvent | null;
  haltEvents?: number;
  pilotWeek?: number;
  cap?: number;
  western90?: { banked: number; expected: number; pass: boolean };
  own7?: { banked: number; expected: number; pass: boolean; refused?: string; unbanked?: string };
  refusedToday?: Record<string, string>;
}

export type GateVerdict =
  | { run: true; pilotWeek: number; cap: number; reading: GateReading }
  | { run: false; gate: number; reason: string; reading: GateReading; pilotWeek?: number; cap?: number };

/** Gate 7's reading of the halt: every event, the newest one the switch's last change has not lifted, and the other slots still running. */
export interface HaltReading {
  events: HaltEvent[];
  halted: HaltEvent | null;
  running: RunRow[];
}

/**
 * Gate 7's reading, from the rows the gate has read (`market` and `today` are
 * this slot's; its own claim never counts against it). Another slot still
 * running (its start row has no end row yet, and is under 360 s old — older,
 * it is a halt: h2 iii) is read first, so its request in flight (an attempt
 * not yet answered) is not taken for a halt. The gate calls it after the
 * switch; the read-only gate check calls it with the switch off too, so a
 * halt waiting for the next switch-on is named (review round 5). It has no
 * claim of its own, so it passes an `own` slot no row matches: a slot of that
 * market that started today and never finished is then named in that
 * market's own reading as in the other's (final round 2).
 */
export function haltReading(
  rows: { market: string; today: string; now: Date; attempts: readonly AttemptRow[]; runs: readonly RunRow[]; obs: readonly ObsState[]; mornings: readonly MorningRun[] },
  switchedAt: string,
  own: SlotRef = { marketplace: rows.market, run_date: rows.today },
): HaltReading {
  const running = slotsInProgress(rows.runs, rows.now, own);
  const events = haltEvents(
    {
      attempts: rows.attempts,
      runs: rows.runs,
      obs: rows.obs,
      mornings: rows.mornings,
      own,
      inProgress: running.map((r) => ({ marketplace: r.marketplace, run_date: r.run_date })),
      today: rows.today,
    },
    rows.now,
  );
  return { events, halted: unresumed(events, switchedAt), running };
}

/**
 * Gates 6–12, in order; the first that fails is the verdict. A read a gate
 * needs that failed stands the market down at that gate: "could not read …".
 */
export function badgeGate(input: GateInputs): GateVerdict {
  const mode = input.mode ?? BADGE_HEALTH_GATE;
  const reading: GateReading = { mode };
  const no = (gate: number, reason: string, extra: { pilotWeek?: number; cap?: number } = {}): GateVerdict => ({ run: false, gate, reason, reading, ...extra });
  const { market, now, clock } = input;
  const today = clock.date;

  // 6 — the owner's switch, and its time (a halt is measured against it).
  if (!input.control.ok) return no(6, `could not read the switch: ${input.control.error}`);
  reading.control = input.control.value;
  if (!input.control.value.enabled) return no(6, "switched off");
  if (!Number.isFinite(ms(input.control.value.updated_at))) return no(6, `could not read the switch time: ${input.control.value.updated_at || "empty"}`);

  // 7 — halted until reviewed.
  for (const [what, r] of [["attempts", input.attempts], ["run rows", input.runs], ["observations", input.obs], ["the mornings after pilot days", input.mornings]] as const)
    if (!r.ok) return no(7, `could not read ${what}: ${r.error}`);
  const attempts = (input.attempts as { value: AttemptRow[] }).value;
  const runs = (input.runs as { value: RunRow[] }).value;
  // A slot still running stands the market down just after the halt check —
  // never overlap it: a stop it meets after this gate is read could not
  // otherwise reach this run.
  const { events, halted, running } = haltReading(
    { market, today, now, attempts, runs, obs: (input.obs as { value: ObsState[] }).value, mornings: (input.mornings as { value: MorningRun[] }).value },
    input.control.value.updated_at,
  );
  reading.haltEvents = events.length;
  reading.halt = halted;
  if (halted) return no(7, `halted: ${halted.text} on ${halted.date}; review, then switch on again`);
  if (running[0]) return no(7, `another slot is still running (the ${running[0].marketplace} slot of ${running[0].run_date}, started ${running[0].written_at})`);

  // 8 — the pilot's weeks, and the week's cap.
  const k = pilotWeek(attempts, clock.isoWeek);
  if (k > BADGE_PILOT_WEEKS) return no(8, "pilot over");
  const cap = weekCap(k, attempts, events, runs, (input.obs as { value: ObsState[] }).value);
  reading.pilotWeek = k;
  reading.cap = cap;
  const at = { pilotWeek: k, cap };

  // 9 — the week.
  if (attempts.some((a) => a.marketplace === market && a.iso_week === clock.isoWeek)) return no(9, "read this week", at);
  // A stop this week, in either market — whatever recorded it: a stopped end
  // row, an answer that was not a product page, a request with no recorded
  // answer, a slot that never finished, a lost evidence page, a slot whose end
  // row another invocation wrote while it ran (any h2 event of a
  // slot in this ISO week, resumed or not). An end row lost with its run must
  // not let the rest of the week run once the owner has switched on again.
  const weekStop = events.find((e) => e.kind === "h2" && e.slot && isoWeek(e.slot.run_date) === clock.isoWeek);
  const stoppedRow = runs.find((r) => r.phase === "end" && r.status === "stopped" && r.iso_week === clock.isoWeek);
  if (weekStop || stoppedRow)
    return no(9, `stopped this week (${weekStop ? weekStop.text : `the ${stoppedRow!.marketplace} run of ${stoppedRow!.run_date} stopped`})`, at);
  if (clock.slot === "sat") {
    const wednesday = isoPlus(today, -3);
    const wed = runs.find((r) => r.marketplace === market && r.run_date === wednesday && r.phase === "end");
    if (!wed || wed.status !== "stood_down") return no(9, "no stood-down Wednesday this week", at);
  }

  // 10 — health. Both modes are read and recorded; the one in force decides.
  if (input.westernRuns.ok) {
    const a = western90(input.westernRuns.value, today);
    reading.western90 = { banked: a.banked, expected: a.expected, pass: a.pass };
  }
  if (input.marketRuns.ok) {
    const b = ownRecord(market, input.marketRuns.value, today);
    reading.own7 = { banked: b.banked, expected: b.expected, pass: b.pass, ...(b.refused ? { refused: b.refused } : {}), ...(b.unbanked ? { unbanked: b.unbanked } : {}) };
  }
  if (mode === "western_90") {
    if (!input.westernRuns.ok) return no(10, `could not read the 07:00 KST run's Western lane rows: ${input.westernRuns.error}`, at);
    const a = western90(input.westernRuns.value, today);
    if (!a.pass) return no(10, a.reason!, at);
  } else {
    if (!input.marketRuns.ok) return no(10, `could not read ${market}'s run rows: ${input.marketRuns.error}`, at);
    const b = ownRecord(market, input.marketRuns.value, today);
    if (!b.pass) return no(10, b.reason!, at);
  }

  // 11 — today.
  if (!input.refusedToday.ok) return no(11, `could not read today's refusals: ${input.refusedToday.error}`, at);
  reading.refusedToday = Object.fromEntries(input.refusedToday.value);
  const kind = input.refusedToday.value.get(market);
  if (kind) return no(11, `Amazon refused ${market} today (${kind})`, at);
  if (!input.marketRuns.ok) return no(11, `could not read ${market}'s run rows: ${input.marketRuns.error}`, at);
  const todays = input.marketRuns.value.filter((r) => r.marketplace === market && r.captureDate === today);
  const missing = TODAY_LISTS.filter((n) => !todays.some((r) => r.node === n));
  if (missing.length) return no(11, `today's 07:00 KST ${market} ${missing.join(" and ")} rows are missing`, at);

  return { run: true, pilotWeek: k, cap, reading };
}
