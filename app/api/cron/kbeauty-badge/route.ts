import { NextRequest, NextResponse } from "next/server";
import { isBadgeMarket } from "@/lib/kbeauty/badge";
import { fetchProductPage } from "@/lib/kbeauty/badgeFetch";
import { badgeGate, HEALTH_READS, pilotDays, slotClock, type GateReading, type Read } from "@/lib/kbeauty/badgeGate";
import { BADGE_TIME_BUDGET_MS, endRow, isDatabaseAnswer, runSlot, startRow, type EndFields, type RunDeps, type SlotKey } from "@/lib/kbeauty/badgeRun";
import { badgeSelection, type Selection } from "@/lib/kbeauty/badgeSelect";
import {
  claimRun,
  endRun,
  getHistory,
  insertAttempt,
  laneRunsSince,
  putBadgeEvidence,
  putBadgeObs,
  readAttempts,
  readControl,
  readHaltInputs,
  readLaneDays,
  readPilotRuns,
  refusedMarkets,
} from "@/lib/kbeauty/badgeStore.supabase";
import { FETCH_TIMEOUT_MS, MARKETS } from "@/lib/kbeauty/collector";
import { NODES, ROOT_NODE_KEY } from "@/lib/kbeauty/nodes";
import { makeShelfResolvers } from "@/lib/kbeauty/shelfResolve";
import { TRACK_READ_DAYS } from "@/lib/kbeauty/trackRecord";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * "Bought in past month" badge pilot (PRIVATE) — the weekly slot, one market
 * per invocation: `?market=US` at 10:00 UTC (19:00 KST) and `?market=JP` at
 * 10:30 UTC (19:30 KST), Wednesdays and Saturdays (vercel.json). Built to the
 * pilot's build spec v3 (kept with the owner, not in the repo; its § numbers
 * are cited in lib/kbeauty/badge*.ts); owner answers of 23 Oct: health gate
 * (B, each market on its own 7-day record), Japan from 10 reads, the Saturday
 * slot only after a stood-down Wednesday, the ramp 5 / 10 / 20 / 20.
 *
 * NOTHING HERE IS PUBLIC. The tables it writes (owner SQL
 * scripts/kbeauty-badge-pilot.sql) are read by no public route and no
 * component; the results go to a private maintainer report
 * (scripts/kbeauty-badge-report.mjs). This response holds counts, states and
 * the stop or halt reason — never a badge value — and needs CRON_SECRET.
 * Every invocation also writes that same body as ONE log line,
 * `[kbeauty-badge] {…}`, so the Vercel function log tells the stand-downs apart
 * (a log shows the request and its status, never a response body).
 *
 * THE GATES, in order; the first that fails stands the market down, and no
 * Amazon request is made before every one has passed:
 *   1 auth (CRON_SECRET), else 401 and nothing else read;
 *   2 production only: VERCEL = "1", VERCEL_ENV = "production", and a
 *     VERCEL_REGION that is a real region — Vercel sets it at runtime; `vercel
 *     env pull` does not write it to a local file, and `vercel dev` sets it to
 *     "dev1" (localhost), which stands down too. A test or a preview
 *     deployment never gets past this; a local server gets past it only with
 *     a production environment copied by hand, which the owner's rule (never
 *     pull the Production environment) is there to prevent;
 *   3 the master switch: KB_BADGE_PILOT = "on" (Production only);
 *   4 the slot clock (no I/O): not the Black Friday blackout, not after the
 *     pilot's last day, a Wednesday or Saturday in Seoul, a start at
 *     10:00–11:19 UTC (the database refuses a request from 11:30);
 *   5 the claim: the slot's start row — a second invocation the same day
 *     meets its key and asks nothing. A claim whose answer was lost (no
 *     database code: a timeout, a dropped connection, or an answer that is
 *     not PostgREST's 201 — badgeStore.supabase.ts) may still have written
 *     its start row, so the slot is closed with a stood-down end row at once
 *     ("the claim could not be confirmed"): a start row left without one would
 *     halt the pilot and stop its ISO week (review round 5). A later
 *     invocation that finds this slot's end row already there asks nothing
 *     (it has written only its own start row, which that end row closes).
 *     Should that end row land while another invocation of the slot is
 *     already asking, the asking run's own end row is refused (the key is
 *     taken), with any stop only it would have recorded; the gates then read
 *     the slot's attempt rows outnumbering that end row's count as a halt and
 *     a week stop (h2 vi, badgeGate.ts, final round 1);
 *   6–12 the switch, the halt (and another slot still running), the pilot's
 *     weeks and cap, the week, health, today, and any read that failed
 *     (badgeGate.ts);
 *  13 the selection: stayers on today's read (badgeSelect.ts).
 * Every read for 6–13 must come back within the run's time budget (180 s from
 * the invocation's start): a read still out then (a database outage, the
 * client's own retries) counts as failed and stands the slot down, so the end
 * row is always written inside maxDuration.
 * Past the claim every outcome writes the slot's end row. Then the run loop
 * (badgeRun.ts): an attempt row before each request, one request per ASIN,
 * a fixed pause between them, and a stop — which halts the pilot until the
 * owner reviews it, and asks nothing more that ISO week in either market — at
 * the first answer that is not a product page, or the first failed write.
 *
 * Nothing in the request can change the clock, the market list, the request
 * or the store: the market is the only parameter.
 */
export async function GET(req: NextRequest) {
  const startedAt = Date.now();

  // 1 — auth. Nothing else is read or said without it.
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return reply({ error: "unauthorized" }, 401);
  }
  const market = req.nextUrl.searchParams.get("market");
  if (!isBadgeMarket(market)) return reply({ error: `unknown market: ${market}` }, 400);

  // 2 — production only. VERCEL_REGION is set at runtime (a pulled env file lacks it); `vercel dev` sets it to "dev1".
  if (process.env.VERCEL !== "1" || process.env.VERCEL_ENV !== "production" || !process.env.VERCEL_REGION || process.env.VERCEL_REGION === "dev1")
    return reply({ pilot: "not production" });
  // 3 — the master switch.
  if (process.env.KB_BADGE_PILOT !== "on") return reply({ pilot: "disabled" });

  // 4 — the slot clock, from the request time alone.
  const clock = slotClock(new Date(startedAt));
  if (!clock.ok) return reply({ pilot: "stood down", market, reason: clock.reason });
  const key: SlotKey = { market, date: clock.date, isoWeek: clock.isoWeek, slot: clock.slot };
  const region = process.env.VERCEL_REGION ?? null;

  /** The end row, then the answer: a slot that got past its claim (or may have) always ends with one. */
  const finish = async (f: EndFields, extra: Record<string, unknown> = {}) => {
    const written = await endRun({ ...endRow(key, region, f) });
    return reply(
      {
        pilot: f.status === "stood_down" ? "stood down" : f.status,
        market,
        date: key.date,
        ...(f.pilotWeek != null ? { pilotWeek: f.pilotWeek, cap: f.cap } : {}),
        ...(f.stop_state ? { stopState: f.stop_state } : {}),
        reason: f.reason ?? null,
        selected: f.selected ?? 0,
        requested: f.requested ?? 0,
        pagesOk: f.pages_ok ?? 0,
        evidenceMissing: f.evidence_missing ?? 0,
        ...extra,
        // No code: the write's answer was lost or was not PostgREST's 201 — the row may have landed (the report says whether it did).
        ...(written.ok ? {} : { endRowError: written.code || "not confirmed" }),
        elapsedMs: Date.now() - startedAt,
      },
      // A slot whose end row could not be confirmed is a failure in the logs (if it was not written, the unfinished start row halts the pilot).
      written.ok ? 200 : 500,
    );
  };

  // 5 — the claim.
  const claim = await claimRun({ ...startRow(key, region) });
  if (!claim.ok) {
    if (claim.code === "23505") return reply({ pilot: "already claimed", market, date: key.date });
    if (claim.code === "42P01" || claim.code === "PGRST205") return reply({ pilot: "stood down", market, date: key.date, reason: "not provisioned" });
    if (isDatabaseAnswer(claim.code)) return reply({ pilot: "stood down", market, date: key.date, reason: `could not claim: ${claim.code}` });
    // No answer (or not PostgREST's 201): the start row may exist. Close the slot so it is never left unfinished; nothing was asked.
    return finish({ status: "stood_down", reason: "the claim could not be confirmed (its start row may exist); nothing was asked" });
  }

  let reading: GateReading | undefined;
  let verdict: ReturnType<typeof badgeGate>;
  let selection: Selection;
  // No read for the gates or the selection may outlast the run's time budget (see the header).
  const due = startedAt + BADGE_TIME_BUDGET_MS;
  const settle = <T>(p: Promise<T>) => settled(within(p, due));
  try {
    // 6–12 — the gates' reads, then the gates.
    const [control, attempts, runs] = await Promise.all([settle(readControl()), settle(readAttempts()), settle(readPilotRuns())]);
    // This slot already has an end row: an earlier invocation's claim was lost and it closed the slot. Ask nothing, write nothing more.
    if (runs.ok && runs.value.some((r) => r.phase === "end" && r.marketplace === market && r.run_date === key.date))
      return reply({ pilot: "stood down", market, date: key.date, reason: "this slot already ended (an earlier claim could not be confirmed); nothing was asked" });
    const halt: Read<Awaited<ReturnType<typeof readHaltInputs>>> = attempts.ok
      ? await settle(readHaltInputs(pilotDays(attempts.value, key.date)))
      : { ok: false, error: "the attempts could not be read" };
    const from = HEALTH_READS.from(key.date);
    const [westernRuns, marketRuns, refusedToday] = await Promise.all([
      settle(laneRunsSince(HEALTH_READS.westernNodes(), HEALTH_READS.westernMarkets(), from)),
      settle(laneRunsSince(HEALTH_READS.marketNodes(), [market], from)),
      settle(refusedMarkets(key.date, HEALTH_READS.boardNodes(market))),
    ]);
    verdict = badgeGate({
      market,
      now: new Date(startedAt),
      clock: { date: key.date, slot: key.slot, isoWeek: key.isoWeek },
      control,
      attempts,
      runs,
      obs: halt.ok ? { ok: true, value: halt.value.obs } : halt,
      mornings: halt.ok ? { ok: true, value: halt.value.mornings } : halt,
      westernRuns,
      marketRuns,
      refusedToday,
    });
    reading = verdict.reading;
    if (!verdict.run) return await finish({ status: "stood_down", reason: verdict.reason, gate: reading, pilotWeek: verdict.pilotWeek, cap: verdict.cap });

    // 13 — the selection: the Track record's own fold of the Beauty list.
    try {
      const [read, laneDays] = await within(Promise.all([getHistory(ROOT_NODE_KEY, TRACK_READ_DAYS), readLaneDays(NODES.map((n) => n.key))]), due);
      const { attribute, resolve } = makeShelfResolvers();
      selection = badgeSelection({ market, cap: verdict.cap, today: key.date, captures: read.captures, runs: read.runs, laneDays, attribute, resolve });
    } catch (e) {
      return await finish({ status: "stood_down", reason: `could not read the Beauty list: ${message(e)}`, gate: reading, pilotWeek: verdict.pilotWeek, cap: verdict.cap });
    }
    if (!selection.ok) {
      return await finish({ status: "stood_down", reason: selection.reason, gate: reading, pilotWeek: verdict.pilotWeek, cap: verdict.cap, selection: selection.basis ?? null });
    }
  } catch (e) {
    // Never expected: every read is settled and every gate is pure. No request has been made.
    return await finish({ status: "stood_down", reason: `could not evaluate the gates: ${e instanceof Error ? e.name : "error"}`, gate: reading ?? null });
  }

  // The run loop.
  const cfg = MARKETS.find((m) => m.marketplace === market)!;
  const deps: RunDeps = {
    insertAttempt: (row) => insertAttempt({ ...row }),
    fetchPage: (_m, asin) => fetchProductPage(cfg, asin, FETCH_TIMEOUT_MS),
    putObs: (row) => putBadgeObs({ ...row }),
    putEvidence: (path, html) => putBadgeEvidence(path, html),
    now: () => Date.now(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  };
  // runSlot answers every failure as a value, with its counts; this catch is a backstop only.
  const out = await runSlot(key, selection.selected, startedAt, deps).catch(() => null);
  if (!out) {
    return finish({
      status: "stopped", stop_state: "error", reason: "the run loop failed unexpectedly (its counts are not known: the attempt rows hold every request made)", selected: selection.selected.length,
      gate: reading, pilotWeek: verdict.pilotWeek, cap: verdict.cap, selection: selection.basis,
    });
  }
  return finish(
    {
      status: out.status, stop_state: out.stop_state, reason: out.reason,
      selected: selection.selected.length, requested: out.requested, pages_ok: out.pages_ok, badges_shown: out.badges_shown, evidence_missing: out.evidence_missing,
      gate: reading, pilotWeek: verdict.pilotWeek, cap: verdict.cap, selection: selection.basis,
    },
    { states: out.states },
  );
}

/** The log line's prefix: the owner looks for `[kbeauty-badge]` in the function log. (Not exported: a route file exports its handlers and config only.) */
const BADGE_LOG_PREFIX = "[kbeauty-badge] ";

/**
 * The answer, and the same body as one log line. The body holds counts,
 * states and reasons only — never a badge's text or minimum, never a key.
 */
function reply(body: Record<string, unknown>, status = 200) {
  console.log(BADGE_LOG_PREFIX + JSON.stringify(body));
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** A read as a value: its rows, or why it could not be made. */
async function settled<T>(p: Promise<T>): Promise<Read<T>> {
  return p.then(
    (value) => ({ ok: true as const, value }),
    (e: unknown) => ({ ok: false as const, error: message(e) }),
  );
}

/** `p`, or a failure once the instant `due` passes; the read is then abandoned (its answer, if one ever comes, is ignored). */
function within<T>(p: Promise<T>, due: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("the read took too long (past the run's 180 s time budget)")), Math.max(0, due - Date.now()));
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}
