import "server-only";

import { ALL_TRADE_CODES, LONG_RUN_FROM } from "./tradeCodes";
import { NAMED_PARTNERS, WORLD } from "./tradeRegions";
import { addMonths, expectedLatest, kstDate, monthLabel, type Period } from "./tradePeriods";
import { KCS_API, TradeApiError, fetchTrade, type TradeErrorKind } from "./tradeSource";
import { bankAnswer, cellKey, planQueries, queryKey, showsMonth, type LatestMap, type ObsRow, type PlannedQuery } from "./tradePlan";
import type { TradeCell, TradeRunRow, TradeRunStatus } from "./tradeTypes";

/**
 * One refresh of the trade store — the monthly cycle the cron runs, or the
 * backfill. Both go through here, so the rules for what is banked live in one
 * place (tradePlan.ts) and the only differences are the window and the plan
 * strategy.
 *
 * THE SEQUENCE
 *  1. Publication probe. World and US exports of 3304991000 (skincare — never
 *     zero in a published month) for the month that SHOULD be out. Both must
 *     show it: the two datasets are separate services and nothing says they
 *     publish on the same day. If it is not out, the month before is probed,
 *     and that is the cycle's target. Zeros are only ever banked up to the
 *     month the probe proved published.
 *  2. Read what the store already holds for the window.
 *  3. Plan (tradePlan.planQueries): World first, then partners in region
 *     order — so a run cut short has banked the headline. A backfill takes
 *     each line's newest window first, for the recent end; the monthly
 *     refresh takes each line's OLDEST first, so a cut never leaves a line's
 *     new month banked over an unread oldest month (planQueries, ORDER).
 *  4. Call with bounded concurrency behind an ADMISSION budget: a call is
 *     started only while the budget lasts, and one started is allowed to
 *     finish and bank.
 *  5. Bank incrementally: answers are flushed to the store every FLUSH_AT
 *     rows, serialised, so a run that dies late has still banked what it read.
 *  6. One run row naming every failed call.
 *
 * STOPPING EARLY. A daily-limit (22), refused key (20/30/31) or blocked IP (29)
 * stops admission at once — every further call would fail the same way, and
 * hammering a blocked IP is never the answer. A per-second limit (23), a
 * gateway error or a timeout is retried twice with backoff, inside the budget.
 */

export interface TradeStorePort {
  readCells(q: { since: Period; until?: Period; partners?: string[] }): Promise<TradeCell[]>;
  putObs(rows: ObsRow[]): Promise<void>;
  putRun(run: Omit<TradeRunRow, "ranAt">): Promise<void>;
}

export interface RefreshOptions {
  key: string;
  store: TradeStorePort;
  strategy: "refresh" | "fill";
  now?: Date;
  /** fill only: the oldest month to ask for (default LONG_RUN_FROM, 2002-01;
   *  never earlier than KCS_API.historyFloor, 1995-01, which clamps it). */
  from?: Period;
  /**
   * fill only: the newest month to ask for (default: the newest published).
   * The windows align on it (so a 2002-01..2012-12 fill asks for eleven
   * calendar years, not years ending in the latest month), and a zero is
   * proven only up to the earlier of it and the newest published month.
   * Whether its run row names this month's cycle is decided by what the
   * fill's plan touches, not by this option (`history` in runTradeRefresh).
   */
  until?: Period;
  /** Stop STARTING calls this long after the run began. */
  budgetMs?: number;
  /** Stop after this many calls, probes included (the backfill's daily quota guard). */
  maxCalls?: number;
  concurrency?: number;
  /** Read and plan, call the API, bank nothing, write no run row. */
  dry?: boolean;
  /** Restrict to these partners ("WORLD" and/or ISO-2). */
  partners?: string[];
  /** Written into the run row's note ("backfill"). */
  label?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
  clock?: () => number;
  log?: (line: string) => void;
}

export interface RefreshSummary {
  status: TradeRunStatus;
  expected: Period;
  /** The cycle's target: the newest month the probe proved published. */
  publishedThrough: Period | null;
  expectedPublished: boolean;
  requested: number;
  /** API calls made, probes included — what the quota counts. */
  calls: number;
  ok: number;
  failed: number;
  /** Planned queries never started (budget, call cap, a stop). */
  skipped: number;
  failedKeys: string[];
  inserted: number;
  unchanged: number;
  zeroFilled: number;
  droppedNonMonth: number;
  stoppedBy: null | "budget" | "max_calls" | "store" | TradeErrorKind;
  storeError?: string;
  runError?: string;
  note: string;
  elapsedMs: number;
}

/** Rows buffered before a write. */
export const FLUSH_AT = 500;
/** Failed queries named in a run row; the rest are counted. */
export const MAX_FAILED_KEYS = 200;
const PROBE_CODE = "3304991000";
const RETRY_BACKOFF_MS = [1_000, 3_000];

export async function runTradeRefresh(o: RefreshOptions): Promise<RefreshSummary> {
  const clock = o.clock ?? Date.now;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const log = o.log ?? (() => {});
  const start = clock();
  const now = o.now ?? new Date();
  const expected = expectedLatest(now);
  const firstSeen = kstDate(now).iso;
  const concurrency = Math.max(1, o.concurrency ?? KCS_API.concurrency);
  const overBudget = () => o.budgetMs != null && clock() - start > o.budgetMs;

  const s: RefreshSummary = {
    status: "error", expected, publishedThrough: null, expectedPublished: false,
    requested: 0, calls: 0, ok: 0, failed: 0, skipped: 0, failedKeys: [],
    inserted: 0, unchanged: 0, zeroFilled: 0, droppedNonMonth: 0, stoppedBy: null, note: "", elapsedMs: 0,
  };
  const notes: string[] = [];
  if (o.label) notes.push(o.label);
  /**
   * WHICH RUNS SPEAK FOR THIS MONTH'S CYCLE. The board's status line reads
   * the newest run row that names an expected month (tradeStatus), and a
   * partial one there says "{month} is published but not fully read yet". The
   * cron's refresh always names it. A fill names it only when its plan holds
   * work on the target month (a query whose window covers it) — a HISTORY
   * fill otherwise, whatever its --until: the documented long-run fill with
   * no --until over a bank that is current plans only months before the
   * bank, and capped by --max-calls it is "partial", which on this month's
   * row would put an amber "not fully read" over a complete month for every
   * day the history takes. Until a fill's plan is known it names no month, so
   * a fill that fails early (the publication probe on a resume day's daily
   * limit) never writes "Sep check failed" over the cron's own check.
   */
  let history = o.strategy === "fill";
  /** A fill's queries whose window covers the target month, and how many of them were answered. */
  let cycle = new Set<PlannedQuery>();
  let cycleOk = 0;

  /** One call, retried on a transient failure while the budget allows. */
  const call = async (q: { partner: string; hsSgn: string; from: Period; to: Period }) => {
    for (let attempt = 0; ; attempt++) {
      s.calls += 1;
      try {
        return await fetchTrade(q, o.key, { fetchImpl: o.fetchImpl, timeoutMs: o.timeoutMs });
      } catch (e) {
        const err = e instanceof TradeApiError ? e : new TradeApiError("transient", String(e));
        const wait = RETRY_BACKOFF_MS[attempt];
        const capped = o.maxCalls != null && s.calls >= o.maxCalls;
        if (!err.retryable || wait == null || capped || (o.budgetMs != null && clock() - start + wait > o.budgetMs)) throw err;
        await sleep(wait);
      }
    }
  };

  /** `rowStatus`: what the run row says, when it differs from the run's own status (a fill that finished the month's cycle work). */
  const finish = async (status: TradeRunStatus, rowStatus: TradeRunStatus = status): Promise<RefreshSummary> => {
    s.status = status;
    s.note = notes.join(" · ");
    s.elapsedMs = clock() - start;
    if (!o.dry) {
      const failedKeys =
        s.failedKeys.length > MAX_FAILED_KEYS
          ? [...s.failedKeys.slice(0, MAX_FAILED_KEYS), `+${s.failedKeys.length - MAX_FAILED_KEYS} more`]
          : s.failedKeys;
      try {
        await o.store.putRun({
          status: rowStatus, expectedPeriod: history ? null : expected, newestPeriod: s.publishedThrough,
          requested: s.requested, ok: s.ok, failed: s.failed, failedKeys, inserted: s.inserted, note: s.note || null,
        });
      } catch (e) {
        s.runError = String(e);
      }
    }
    log(`done: ${status} — ${s.note}`);
    return s;
  };

  // ── 1. Publication probe ────────────────────────────────────────────────
  const probe = async (period: Period): Promise<boolean> => {
    const [world, us] = await Promise.all(
      [WORLD, "US"].map((partner) => call({ partner, hsSgn: PROBE_CODE, from: period, to: period })),
    );
    return showsMonth(world.rows, period) && showsMonth(us.rows, period);
  };
  let target: Period;
  try {
    if (await probe(expected)) {
      target = expected;
      s.expectedPublished = true;
    } else if (await probe(addMonths(expected, -1))) {
      target = addMonths(expected, -1);
      notes.push(`${monthLabel(expected)} not yet published`);
    } else {
      notes.push(
        `neither ${monthLabel(expected)} nor ${monthLabel(addMonths(expected, -1))} shows exports — the API is behind the release calendar or its shape changed; nothing banked`,
      );
      return finish("error");
    }
  } catch (e) {
    const err = e instanceof TradeApiError ? e : new TradeApiError("transient", String(e));
    s.stoppedBy = err.stopsRun ? err.kind : null;
    notes.push(`publication probe failed (${err.kind}): ${err.message}`);
    return finish("error");
  }
  s.publishedThrough = target;

  // ── 2. The window, and what the store already holds ─────────────────────
  let from: Period;
  /** The newest month asked for and the newest a zero is proven for. */
  let top: Period = target;
  let floor: Period = KCS_API.historyFloor;
  if (o.strategy === "fill") {
    from = o.from ?? LONG_RUN_FROM;
    if (from < KCS_API.historyFloor) from = KCS_API.historyFloor;
    if (o.until && o.until < target) top = o.until;
    if (top < from) {
      notes.push(`nothing to fill: the window ${monthLabel(from)}–${monthLabel(top)} is empty`);
      return finish("error");
    }
    if (top < target) notes.push(`history window ${monthLabel(from)}–${monthLabel(top)}`);
    // An empty answer for a month the API does not hold would otherwise be
    // banked as a proven zero, so the oldest window is probed first — on BOTH
    // services, which need not reach equally far back — and the floor moved
    // to the first month both actually show. (KCS_API.historyFloor is the
    // verified floor, 1995-01; this guards a --from that was mistyped, and any
    // service that changes its depth.) A month "shows" when it has a ROW,
    // exports or imports: a row proves the service holds the month, while one
    // month with no skincare exports to the US would prove nothing, and taking
    // the floor past it would leave that month unread for every partner.
    try {
      const yearOn = addMonths(from, KCS_API.maxWindowMonths - 1);
      const to = yearOn < top ? yearOn : top;
      const firsts: Period[] = [];
      for (const partner of [WORLD, "US"]) {
        const oldest = await call({ partner, hsSgn: PROBE_CODE, from, to });
        const shown = oldest.rows.map((r) => r.period).sort();
        if (!shown.length) {
          notes.push(`no ${partner === WORLD ? "World" : "US"} rows shown from ${monthLabel(from)} for a year — the API's history starts later; pass a later --from`);
          return finish("error");
        }
        firsts.push(shown[0]);
      }
      const first = firsts.sort().at(-1)!;
      if (first > from) {
        notes.push(`history floor moved from ${monthLabel(from)} to ${monthLabel(first)} (first month both services show)`);
        from = first;
      }
      floor = from;
    } catch (e) {
      const err = e instanceof TradeApiError ? e : new TradeApiError("transient", String(e));
      s.stoppedBy = err.stopsRun ? err.kind : null;
      notes.push(`history-floor probe failed (${err.kind}): ${err.message}`);
      return finish("error");
    }
  } else {
    from = addMonths(target, -12);
  }

  const partners = o.partners?.length ? o.partners : [WORLD, ...NAMED_PARTNERS];
  const latest: LatestMap = new Map();
  try {
    for (const c of await o.store.readCells({ since: from, until: top, partners })) {
      latest.set(cellKey(c.partner, c.hs10, c.period), { value: c.value, qty: c.qty });
    }
  } catch (e) {
    s.stoppedBy = "store";
    s.storeError = String(e);
    notes.push(`store read failed: ${String(e)}`);
    return finish("error");
  }

  // ── 3. Plan ─────────────────────────────────────────────────────────────
  const plan = planQueries({
    partners, codes: ALL_TRADE_CODES, from, to: top,
    mode: KCS_API.hsQueryMode, maxWindowMonths: KCS_API.maxWindowMonths,
    strategy: o.strategy,
    has: (p, c, per) => latest.has(cellKey(p, c, per)),
  });
  s.requested = plan.length;
  if (o.strategy === "fill") {
    cycle = new Set(plan.filter((q) => q.from <= target && target <= q.to));
    history = cycle.size === 0;
  }
  log(`${o.strategy}: target ${target}, window ${from}..${top}, ${plan.length} queries due${o.strategy === "fill" ? `, ${cycle.size} of them on ${target}` : ""}`);
  if (!plan.length) {
    notes.push(history ? `${monthLabel(from)}–${monthLabel(top)} already banked for every partner and line` : `${monthLabel(target)} already banked for every partner and line`);
    return finish("up_to_date");
  }

  // ── 4-5. Call and bank ──────────────────────────────────────────────────
  let buffer: ObsRow[] = [];
  let writing: Promise<void> = Promise.resolve();
  const flush = (): Promise<void> => {
    const rows = buffer;
    buffer = [];
    if (!rows.length) return writing;
    writing = writing.then(async () => {
      if (o.dry) {
        s.inserted += rows.length;
        return;
      }
      if (s.storeError) return;
      try {
        await o.store.putObs(rows);
        s.inserted += rows.length;
      } catch (e) {
        s.storeError = String(e);
        s.stoppedBy = "store";
      }
    });
    return writing;
  };

  const queue: PlannedQuery[] = plan.slice();
  const worker = async () => {
    while (queue.length) {
      if (s.stoppedBy) return;
      if (overBudget()) {
        s.stoppedBy = "budget";
        return;
      }
      if (o.maxCalls != null && s.calls >= o.maxCalls) {
        s.stoppedBy = "max_calls";
        return;
      }
      const q = queue.shift()!;
      try {
        const res = await call(q);
        const b = bankAnswer({ query: q, rows: res.rows, publishedThrough: top, floor, latest, firstSeen });
        s.ok += 1;
        if (cycle.has(q)) cycleOk += 1;
        s.unchanged += b.unchanged;
        s.zeroFilled += b.zeroFilled;
        s.droppedNonMonth += res.droppedNonMonth;
        buffer.push(...b.insert);
        if (buffer.length >= FLUSH_AT) await flush();
      } catch (e) {
        s.failed += 1;
        const kind = e instanceof TradeApiError ? e.kind : "parse";
        s.failedKeys.push(`${queryKey(q)} (${kind})`);
        if (s.failed <= 3) notes.push(`${queryKey(q)}: ${e instanceof Error ? e.message : String(e)}`);
        if (e instanceof TradeApiError && e.stopsRun) s.stoppedBy = e.kind;
      }
      if ((s.ok + s.failed) % 100 === 0) log(`${s.ok + s.failed}/${plan.length} queries, ${s.calls} calls, ${s.inserted} rows banked`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, plan.length) }, worker));
  await flush();
  s.skipped = queue.length;

  // ── 6. Run row ──────────────────────────────────────────────────────────
  // A fill that did the month's cycle work AND older months reports both:
  // the count line for its whole window, and the cycle's own in brackets.
  const mixed = o.strategy === "fill" && cycle.size > 0 && cycle.size < plan.length;
  const counts = `${s.ok} of ${plan.length} queries ok, ${s.failed} failed, ${s.skipped} left`;
  notes.push(
    o.strategy === "refresh"
      ? `${monthLabel(target)} cycle: ${counts}`
      : mixed
        ? `${monthLabel(from)}–${monthLabel(top)}: ${counts} (${monthLabel(target)}: ${cycleOk} of ${cycle.size} ok)`
        : `${history ? `${monthLabel(from)}–${monthLabel(top)}` : `${monthLabel(target)} cycle`}: ${counts}`,
  );
  if (s.stoppedBy) notes.push(`stopped: ${s.stoppedBy}`);
  if (s.storeError) notes.push(`store write failed: ${s.storeError}`);
  if (s.droppedNonMonth) notes.push(`${s.droppedNonMonth} non-month rows dropped`);
  if (o.dry) notes.push(`dry run: ${s.inserted} rows would be banked`);

  const nothingBanked = s.ok === 0 || (!!s.storeError && s.inserted === 0);
  const status: TradeRunStatus = nothingBanked ? "error" : s.failed || s.skipped || s.storeError ? "partial" : "ok";
  // A fill that names the month speaks for the month's cycle: once every
  // query on the target month is answered and banked, its row says "ok" for
  // that cycle even when older months are left for the next run (the note
  // counts them) — a "partial" there would read as destinations still due.
  const cycleDone = !history && o.strategy === "fill" && cycleOk === cycle.size && !s.storeError;
  return finish(status, cycleDone ? "ok" : status);
}
