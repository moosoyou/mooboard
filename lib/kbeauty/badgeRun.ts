import { classifyResponse, continuesRun, type BadgeMarket, type Classified, type FetchedPage, type PageState, type ReasonCode, type RegionEnd } from "./badge";
import type { GateReading } from "./badgeGate";
import type { SelectedAsin, SelectionBasis } from "./badgeSelect";

/**
 * "Bought in past month" badge pilot (PRIVATE) — the run loop (build spec §6,
 * the run loop and the safety stop)
 * and the rows it writes. Every effect comes in through `RunDeps`, so the loop
 * is tested with the store, the request and the clock all mocked
 * (badgeRoute.test.ts, B8); the cron route wires the real ones.
 *
 *   for each selected ASIN, n = 1 … (≤ cap), in track-record order:
 *     180 s gone since the run began → end "partial"; nothing more is asked
 *     insert the attempt row          → refused, or not confirmed: end "stopped" (attempt_refused), no request
 *     fetch the page                  — exactly one HTTP request
 *     classify it; insert the observation → refused, or not confirmed: end "stopped" (store_write), no further request
 *     not a product page (nor another variation's) → end "stopped" (its state), no further request
 *     wait BADGE_PAUSE_MS
 *   end "completed"
 *
 * THE STOP RULE. A stop records what it can (the observation), makes no
 * further request, and ends the run "stopped" with what stopped it. The route
 * writes that end row; any stopped end row halts the pilot, both markets,
 * until the owner reviews it and switches on again (badgeGate.ts, h2), and no
 * more slots run that ISO week. There is no retry and no other path: nothing
 * is asked of Amazon again because a write failed.
 *
 * NO PAGE IS KEPT (replacing the evidence copy once kept in Storage). The
 * observation row is the whole record of an answer (badge.ts, `Classified`:
 * counts, a hash, the verdict and its reason code; of the page's text only
 * the product title and a shown badge's strict match). Nothing is uploaded
 * anywhere. The rule a failed evidence upload had (review round 2: a failed
 * write stops the run at once) is the observation's: a write that is refused
 * or not confirmed stops the run, so an outage costs at most one request
 * with no record.
 */

/** A fixed pause between two requests: about 8 a minute at most. Never adjusted, never varied. */
export const BADGE_PAUSE_MS = 6_000;
/**
 * No new request once this much of the run has gone. maxDuration is 300 s, and
 * the last iteration can still take the store's two 15 s writes (the attempt
 * and the observation) and the request's 20 s, then the fixed pause before the
 * budget check that ends the loop, then the end row's 15 s: 180 + 30 + 20 + 6
 * + 15 = 251 s (pinned in badgePins.test.ts). The gates' and the selection's
 * reads must come back within the same 180 s (route.ts), so a stand-down's
 * end row lands by 195 s.
 * The budget counts from the slot's start, not its first request: the gates'
 * and the selection's reads are inside it. Twenty requests at the fixed pause
 * take about 2–3 minutes, so a run that reaches it — slow reads before the
 * first request, or slow answers after it — ends "partial", which is not a
 * stop: it neither halts the pilot nor holds the ramp.
 */
export const BADGE_TIME_BUDGET_MS = 180_000;

export type StopState = Exclude<PageState, "product" | "other_asin"> | "store_write" | "attempt_refused";
export type RunStatus = "completed" | "partial" | "stopped" | "stood_down";

export interface WriteOutcome {
  ok: boolean;
  code?: string;
  message?: string;
}

/**
 * Whether a failed write is the database's own answer: a SQLSTATE (five
 * characters — P0001 from the attempt gate, 23505, 42501 …) or a PostgREST
 * code (PGRST…) outside its connection group. Anything else — no code, a
 * timeout, a dropped connection, a gateway's page, an answer that is not
 * PostgREST's 201 to an insert (the store's "unexpected answer"), or PostgREST's own
 * connection errors (PGRST000–PGRST003: PGRST001 can come back after the
 * insert reached the database, review round 5) — leaves the write's fate
 * unknown: the row may exist. So do the server's shutdown codes (57P01–57P03)
 * and the connection class (08…): a SQLSTATE, but one that can reach the
 * client after the commit has landed (final round 1 fixes).
 */
export function isDatabaseAnswer(code: string | undefined | null): boolean {
  if (!code || /^57P0[1-3]$/.test(code) || /^08[0-9A-Z]{3}$/.test(code)) return false;
  return /^[0-9A-Z]{5}$/.test(code) || (/^PGRST\d+$/.test(code) && !/^PGRST0\d\d$/.test(code));
}

export interface RunDeps {
  insertAttempt(row: AttemptInsert): Promise<WriteOutcome>;
  fetchPage(market: BadgeMarket, asin: string): Promise<FetchedPage>;
  putObs(row: ObsInsert): Promise<WriteOutcome>;
  /** Milliseconds since the epoch. */
  now(): number;
  sleep(ms: number): Promise<void>;
}

/* ── Rows ────────────────────────────────────────────────────────────── */

export interface SlotKey {
  market: BadgeMarket;
  /** The Seoul date of the slot. */
  date: string;
  isoWeek: string;
  slot: "wed" | "sat";
}

export interface AttemptInsert {
  marketplace: string;
  run_date: string;
  iso_week: string;
  seq: number;
  asin: string;
}

/**
 * One observation: the whole record of an answer. Every field is a status, a
 * code, a count, a flag, an ASIN, a host and path, a hash or the board's own
 * figures — except two pieces of text: `page_title` (the product title, on a
 * product page or another variation's) and `badge_text` (the strict pattern's
 * match, on a shown badge only). No page text, no HTML, nothing else.
 */
export interface ObsInsert {
  marketplace: string;
  asin: string;
  run_date: string;
  seq: number;
  requested_at: string;
  http_status: number | null;
  page_state: PageState;
  reason_code: ReasonCode;
  final_host: string | null;
  final_path: string | null;
  body_length: number | null;
  body_sha256: string | null;
  served_asin: string | null;
  served_from: string | null;
  canonical_asin: string | null;
  redirect_to: string | null;
  bot_marker: string | null;
  page_title: string | null;
  badge_state: string | null;
  badge_text: string | null;
  badge_floor: number | null;
  region_hits: number | null;
  page_hits: number | null;
  unread_hits: number | null;
  other_locale: boolean | null;
  ratings_anchor: boolean | null;
  region_end: RegionEnd | null;
  record_rank: number;
  latest_rank: number;
  presence: number;
  reads: number;
  top10_days: number;
  window_to: string;
}

export interface RunInsert {
  marketplace: string;
  run_date: string;
  phase: "start" | "end";
  iso_week: string;
  slot: "wed" | "sat";
  status: RunStatus | null;
  stop_state: StopState | null;
  reason: string | null;
  node: "beauty";
  selected: number;
  requested: number;
  pages_ok: number;
  badges_shown: number;
  pilot_week: number | null;
  week_cap: number | null;
  gate: GateReading | null;
  selection: Partial<SelectionBasis> | null;
  region: string | null;
}

export function attemptRow(k: SlotKey, seq: number, asin: string): AttemptInsert {
  return { marketplace: k.market, run_date: k.date, iso_week: k.isoWeek, seq, asin };
}

/** Presence at three decimals, as the column holds it (never rounded below a stayer's 0.8). */
const presence3 = (p: number) => Math.min(1, Math.floor(p * 1000 + 1e-9) / 1000);

/** The observation row, field by field from the classified answer (never its `detail`, which is for the end row's reason). */
export function obsRow(k: SlotKey, seq: number, a: SelectedAsin, requestedAt: string, c: Classified): ObsInsert {
  return {
    marketplace: k.market,
    asin: a.asin,
    run_date: k.date,
    seq,
    requested_at: requestedAt,
    http_status: c.http_status,
    page_state: c.page_state,
    reason_code: c.reason_code,
    final_host: c.final_host,
    final_path: c.final_path,
    body_length: c.body_length,
    body_sha256: c.body_sha256,
    served_asin: c.served_asin,
    served_from: c.served_from,
    canonical_asin: c.canonical_asin,
    redirect_to: c.redirect_to,
    bot_marker: c.bot_marker,
    page_title: c.page_title,
    badge_state: c.badge_state,
    badge_text: c.badge_state === "shown" ? c.badge_text : null,
    badge_floor: c.badge_floor,
    region_hits: c.region_hits,
    page_hits: c.page_hits,
    unread_hits: c.unread_hits,
    other_locale: c.other_locale,
    ratings_anchor: c.ratings_anchor,
    region_end: c.region_end,
    record_rank: a.recordRank,
    latest_rank: a.latestRank,
    presence: presence3(a.presence),
    reads: a.reads,
    top10_days: a.top10Days,
    window_to: a.windowTo,
  };
}

/** The claim: the slot's start row. */
export function startRow(k: SlotKey, region: string | null): RunInsert {
  return {
    marketplace: k.market, run_date: k.date, phase: "start", iso_week: k.isoWeek, slot: k.slot,
    status: null, stop_state: null, reason: null, node: "beauty",
    selected: 0, requested: 0, pages_ok: 0, badges_shown: 0,
    pilot_week: null, week_cap: null, gate: null, selection: null, region,
  };
}

export interface EndFields {
  status: RunStatus;
  stop_state?: StopState | null;
  reason?: string | null;
  selected?: number;
  requested?: number;
  pages_ok?: number;
  badges_shown?: number;
  /** Set once the ramp gate has passed. */
  pilotWeek?: number;
  cap?: number;
  gate?: GateReading | null;
  /** What the selection read: in full once it has selected, in part when it stood the slot down. */
  selection?: Partial<SelectionBasis> | null;
}

/** The slot's end row. A run that never reached the ramp gate records no pilot week or cap. */
export function endRow(k: SlotKey, region: string | null, f: EndFields): RunInsert {
  const ramp = f.pilotWeek != null && f.cap != null ? { pilot_week: f.pilotWeek, week_cap: f.cap } : { pilot_week: null, week_cap: null };
  return {
    marketplace: k.market, run_date: k.date, phase: "end", iso_week: k.isoWeek, slot: k.slot,
    status: f.status,
    stop_state: f.status === "stopped" ? (f.stop_state ?? "error") : null,
    reason: f.reason ?? null,
    node: "beauty",
    selected: f.selected ?? 0,
    requested: f.requested ?? 0,
    pages_ok: f.pages_ok ?? 0,
    badges_shown: f.badges_shown ?? 0,
    ...ramp,
    gate: f.gate ?? null,
    selection: f.selection ?? null,
    region,
  };
}

/* ── The loop ────────────────────────────────────────────────────────── */

export interface RunOutcome {
  status: "completed" | "partial" | "stopped";
  stop_state: StopState | null;
  reason: string | null;
  requested: number;
  pages_ok: number;
  badges_shown: number;
  /** page_state → count, for the cron's response (no badge values). */
  states: Partial<Record<PageState, number>>;
}

/**
 * Ask for each selected ASIN in order, one request each, and stop at the
 * first answer that is not a product page. `startedAt` is when the
 * invocation began (the time budget counts from it).
 */
export async function runSlot(k: SlotKey, selected: readonly SelectedAsin[], startedAt: number, deps: RunDeps): Promise<RunOutcome> {
  const out: RunOutcome = { status: "completed", stop_state: null, reason: null, requested: 0, pages_ok: 0, badges_shown: 0, states: {} };
  const stop = (state: StopState, reason: string): RunOutcome => ({ ...out, status: "stopped", stop_state: state, reason });

  try {
    for (const [i, a] of selected.entries()) {
      const seq = i + 1;
      if (i > 0) await deps.sleep(BADGE_PAUSE_MS);
      if (deps.now() - startedAt >= BADGE_TIME_BUDGET_MS) {
        return { ...out, status: "partial", reason: `time budget: ${seq - 1} of ${selected.length} requested` };
      }
      // The attempt row first: no row, no request. A refusal is the database's answer; with no answer (a timeout, a
      // dropped connection, or an answer that is not PostgREST's 201: badgeStore.supabase.ts) the row may have been
      // written all the same — either way no request is made.
      const attempt = await deps.insertAttempt(attemptRow(k, seq, a.asin)).catch((e: unknown) => ({ ok: false, message: String(e) }) as WriteOutcome);
      if (!attempt.ok)
        return stop(
          "attempt_refused",
          isDatabaseAnswer(attempt.code)
            ? `attempt ${seq} (${a.asin}) refused: ${attempt.message ?? "no message"}`
            : `attempt ${seq} (${a.asin}) could not be confirmed (its row may exist); no request was made: ${attempt.message ?? "no message"}`,
        );
      out.requested++;

      let c: Classified;
      const requestedAt = new Date(deps.now()).toISOString();
      try {
        // The page is read here and dropped: only its classification is recorded.
        c = classifyResponse(await deps.fetchPage(k.market, a.asin), k.market, a.asin);
      } catch (e) {
        // Never expected (the request hands back failures as values): stop, with no observation — the attempt without one halts the pilot.
        return stop("error", `unexpected failure on request ${seq} (${a.asin}): ${e instanceof Error ? e.name : "error"}`);
      }
      out.states[c.page_state] = (out.states[c.page_state] ?? 0) + 1;
      const ok = continuesRun(c.page_state);
      if (ok) out.pages_ok++;
      if (ok && c.badge_state === "shown") out.badges_shown++;

      // The observation is the whole record of the answer (no page is kept). A failed write is a stop like any other:
      // nothing more is asked while an answer cannot be recorded (no request is retried for it).
      const obs = await deps.putObs(obsRow(k, seq, a, requestedAt, c)).catch((e: unknown) => ({ ok: false, message: String(e) }) as WriteOutcome);
      if (!obs.ok) return stop("store_write", `the observation of request ${seq} (${a.asin}, ${c.page_state}) could not be written: ${obs.message ?? "no message"}`);
      if (!ok) return stop(c.page_state as StopState, `${c.detail} on request ${seq} (${a.asin})`);
    }
  } catch (e) {
    // Never expected: every write and the request hand back failures as values. Stop with the counts so far — the
    // end row must say how many requests were made — and make no further request.
    return stop("error", `the run loop failed unexpectedly after ${out.requested} request${out.requested === 1 ? "" : "s"}: ${e instanceof Error ? e.name : "error"}`);
  }
  return out;
}
