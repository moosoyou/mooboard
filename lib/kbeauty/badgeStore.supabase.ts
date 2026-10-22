import "server-only";

import { gzipSync, gunzipSync } from "node:zlib";
import { getSupabaseAdmin } from "@/lib/biopharma/supabaseClient";
import type { AttemptRow, MorningRun, ObsState, RunRow } from "./badgeGate";
import { RAW_BUCKET } from "./rawStore.supabase";
import { PAGE_SIZE, pageAll, type PageAnswer, type PageRun } from "./storePaging";

/**
 * "Bought in past month" badge pilot (PRIVATE) — its store: the four tables of
 * the owner SQL (scripts/kbeauty-badge-pilot.sql) and its evidence pages in
 * the private kb-raw bucket under badge/…. Server-only, and the ONLY module
 * that names those tables (pinned by badgePins.test.ts).
 *
 * WHAT THE APP MAY DO, and the database holds it to it: SELECT the switch
 * (kb_badge_control) and INSERT and SELECT the other three — no UPDATE,
 * DELETE or TRUNCATE anywhere. An attempt row is inserted BEFORE each request
 * and a trigger refuses it unless the switch is on, it is the Seoul date and
 * the slot hour, the week's cap holds, no stop (a request left unanswered or a
 * slot left unfinished included) is newer than the switch's last change and
 * the ISO week holds no stop; a request is made only once that insert has
 * succeeded. The switch's note is read-only, so only the owner's on/off
 * statements move that change. Evidence is uploaded with `upsert: false`, so the
 * record of a stop can never be overwritten. The rows' written_at is stamped
 * by the database, never sent from here.
 *
 * Writes report their failure as a value (the run loop decides: a refused
 * attempt, a refused observation and an evidence upload that fails each stop
 * the run); reads throw, and the route answers a read it
 * could not make by standing the market down ("could not read …").
 *
 * AN ANSWER IS TAKEN ONLY IN POSTGREST'S OWN SHAPE (final review round 1).
 * supabase-js reports NO error for a 404 with an empty body (it becomes a
 * 204), a 404 whose body is a JSON array (it becomes a 200 with no rows) or
 * any 2xx with an empty body — answers PostgREST itself never gives to an
 * insert, but something in front of it could (lib/kbeauty/importStore.supabase.ts
 * met the same quirk). So an insert counts as written only on PostgREST's
 * answer to it, HTTP 201; anything else is "not confirmed" (no database code:
 * the row may or may not exist), which the run loop answers as it answers a
 * lost connection — no request, a stop, then a halt. And a read of the pilot's
 * own tables is taken only with its exact row count, which PostgREST always
 * sends when asked: an answer without one is thrown, never read as "no rows".
 *
 * The board's own readers the pilot uses are re-exported here so the route has
 * one store module: the shelf's history, run rows and refusals, and the
 * shared kb_lane_day reader.
 */
export { getHistory, laneRunsSince, refusedMarkets } from "./shelfStore.supabase";
export { readLaneDays } from "./passportStore.supabase";

const T = {
  control: "kb_badge_control",
  run: "kb_badge_run",
  attempt: "kb_badge_attempt",
  obs: "kb_badge_obs",
} as const;

function db() {
  const client = getSupabaseAdmin();
  if (!client) throw new Error("Supabase is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)");
  return client;
}

/** A write's outcome: done, or the database's code and message. */
export type WriteResult = { ok: true } | { ok: false; code: string; message: string };

type PgError = { code?: string; message: string } | null;
/** PostgREST's answer to an insert (return=minimal): 201 Created, no body. */
const INSERTED = 201;
/** An insert's outcome: the database's refusal with its code, written only on a 201, and anything else not confirmed (no code). */
const inserted = ({ error, status }: { error: PgError; status: number }): WriteResult =>
  error
    ? { ok: false, code: error.code ?? "", message: error.message }
    : status === INSERTED
      ? { ok: true }
      : { ok: false, code: "", message: `unexpected answer (HTTP ${status}): the write was not confirmed` };
const fail = (e: unknown): WriteResult => ({ ok: false, code: "", message: e instanceof Error ? e.message : String(e) });

/**
 * pageAll over one of the pilot's tables, taking a page only with its exact
 * count. Every caller asks for `count: "exact"`, and PostgREST always answers
 * it (Content-Range); a page without one is not PostgREST's answer (a 404
 * with an empty or a JSON-array body, an empty 2xx — see the header), and is
 * thrown rather than read as the end of the rows.
 */
function pageCounted<T>(label: string, run: (from: number, to: number) => PromiseLike<PageAnswer<T> & { status?: number }>): Promise<T[]> {
  const counted: PageRun<T> = async (from, to) => {
    const answer = await run(from, to);
    if (!answer.error && answer.count == null) throw new Error(`${label} failed: unexpected answer (HTTP ${answer.status ?? "unknown"}, no row count)`);
    return answer;
  };
  return pageAll<T>(label, counted);
}

/** The switch: on or off, and when its row last changed (the trigger's stamp, on every update). */
export async function readControl(): Promise<{ enabled: boolean; updated_at: string }> {
  const { data, error } = await db().from(T.control).select("enabled,updated_at").eq("id", 1).limit(1);
  if (error) throw new Error(`${T.control} read failed: ${error.message}`);
  const row = (data ?? [])[0] as { enabled: boolean; updated_at: string } | undefined;
  if (!row) throw new Error(`${T.control} has no row 1`);
  return { enabled: row.enabled === true, updated_at: row.updated_at };
}

/** Every run row (start and end, both markets): a few dozen over the whole pilot. */
export async function readPilotRuns(): Promise<RunRow[]> {
  return pageCounted<RunRow>(`${T.run} read`, (from, to) =>
    db()
      .from(T.run)
      .select("marketplace,run_date,phase,iso_week,slot,status,stop_state,reason,evidence_missing,requested,written_at", { count: "exact" })
      .order("marketplace", { ascending: true })
      .order("run_date", { ascending: true })
      .order("phase", { ascending: true })
      .range(from, to),
  );
}

/** Every attempt (both markets): at most 110 over the whole pilot. */
export async function readAttempts(): Promise<AttemptRow[]> {
  return pageCounted<AttemptRow>(`${T.attempt} read`, (from, to) =>
    db()
      .from(T.attempt)
      .select("marketplace,run_date,iso_week,seq,asin,attempted_at", { count: "exact" })
      .order("marketplace", { ascending: true })
      .order("run_date", { ascending: true })
      .order("seq", { ascending: true })
      .range(from, to),
  );
}

/**
 * What the halt reads besides the run rows and the attempts: every
 * observation's state, and the US kb_run rows (any list) of the morning after
 * each pilot day.
 */
export async function readHaltInputs(pilotDays: readonly string[]): Promise<{ obs: ObsState[]; mornings: MorningRun[] }> {
  const obs = await pageCounted<ObsState>(`${T.obs} read`, (from, to) =>
    db()
      .from(T.obs)
      .select("marketplace,run_date,seq,asin,page_state,requested_at", { count: "exact" })
      .order("marketplace", { ascending: true })
      .order("run_date", { ascending: true })
      .order("seq", { ascending: true })
      .range(from, to),
  );
  const mornings = pilotDays.length ? await readMornings(pilotDays.map((d) => plusDay(d))) : [];
  return { obs, mornings };
}

const plusDay = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

async function readMornings(dates: string[]): Promise<MorningRun[]> {
  const { data, error, count, status } = await db()
    .from("kb_run")
    .select("capture_date,node,marketplace,status,error,captured_at", { count: "exact" })
    .eq("marketplace", "US")
    .in("capture_date", dates)
    .order("capture_date", { ascending: true })
    .limit(PAGE_SIZE);
  if (error) throw new Error(`kb_run morning read failed: ${error.message}`);
  if (count == null) throw new Error(`kb_run morning read failed: unexpected answer (HTTP ${status}, no row count)`);
  const rows = (data ?? []) as MorningRun[];
  if (count > rows.length) throw new Error(`kb_run morning read came back short: ${rows.length} of ${count} rows`);
  return rows;
}

/** The claim: the slot's start row. A second invocation the same day meets the key and asks Amazon nothing. Written only on a 201. */
export async function claimRun(row: Record<string, unknown>): Promise<WriteResult> {
  try {
    return inserted(await db().from(T.run).insert(row));
  } catch (e) {
    return fail(e);
  }
}

/** The attempt row, written BEFORE its request; the request is made only if this succeeds — PostgREST's 201, nothing less. */
export async function insertAttempt(row: Record<string, unknown>): Promise<WriteResult> {
  try {
    return inserted(await db().from(T.attempt).insert(row));
  } catch (e) {
    return fail(e);
  }
}

/** One observation: what came back for one request. */
export async function putBadgeObs(row: Record<string, unknown>): Promise<WriteResult> {
  try {
    return inserted(await db().from(T.obs).insert(row));
  } catch (e) {
    return fail(e);
  }
}

/** The slot's end row. */
export async function endRun(row: Record<string, unknown>): Promise<WriteResult> {
  try {
    return inserted(await db().from(T.run).insert(row));
  } catch (e) {
    return fail(e);
  }
}

/** One answer's evidence, gzipped, to kb-raw at `path` (badge/…), never overwriting. */
export async function putBadgeEvidence(path: string, html: string): Promise<WriteResult> {
  if (!path.startsWith("badge/")) return { ok: false, code: "", message: `not a badge evidence path: ${path}` };
  try {
    const { data, error } = await db()
      .storage.from(RAW_BUCKET)
      .upload(path, gzipSync(Buffer.from(html, "utf8")), { contentType: "application/gzip", upsert: false });
    if (error) return { ok: false, code: "", message: error.message };
    // Storage answers an upload with the key it stored; a 2xx without one is not its answer (not confirmed).
    return typeof data?.fullPath === "string" && data.fullPath !== "" ? { ok: true } : { ok: false, code: "", message: "unexpected answer (no stored key): the upload was not confirmed" };
  } catch (e) {
    return fail(e);
  }
}

/* ── The maintainer report's reads (read-only) ───────────────────────── */

/** Every observation, every column — for the private report. */
export async function readAllObs(): Promise<Record<string, unknown>[]> {
  return pageCounted<Record<string, unknown>>(`${T.obs} read`, (from, to) =>
    db()
      .from(T.obs)
      .select("*", { count: "exact" })
      .order("marketplace", { ascending: true })
      .order("run_date", { ascending: true })
      .order("seq", { ascending: true })
      .range(from, to),
  );
}

/** Every run row, every column — for the private report. */
export async function readAllRuns(): Promise<Record<string, unknown>[]> {
  return pageCounted<Record<string, unknown>>(`${T.run} read`, (from, to) =>
    db()
      .from(T.run)
      .select("*", { count: "exact" })
      .order("marketplace", { ascending: true })
      .order("run_date", { ascending: true })
      .order("phase", { ascending: true })
      .range(from, to),
  );
}

/** One evidence page, unzipped; null when it is not there. */
export async function readBadgeEvidence(path: string): Promise<string | null> {
  if (!path.startsWith("badge/")) return null;
  const { data, error } = await db().storage.from(RAW_BUCKET).download(path);
  if (error || !data) return null;
  return gunzipSync(Buffer.from(await data.arrayBuffer())).toString("utf8");
}

/** kb_run rows of a market (any list) on the given dates — the report's safety section. */
export async function readRunsOn(markets: readonly string[], dates: readonly string[]): Promise<MorningRun[]> {
  if (!dates.length) return [];
  const { data, error, count, status } = await db()
    .from("kb_run")
    .select("capture_date,node,marketplace,status,error,captured_at", { count: "exact" })
    .in("marketplace", [...markets])
    .in("capture_date", [...dates])
    .order("capture_date", { ascending: true })
    .limit(PAGE_SIZE);
  if (error) throw new Error(`kb_run read failed: ${error.message}`);
  if (count == null) throw new Error(`kb_run read failed: unexpected answer (HTTP ${status}, no row count)`);
  const rows = (data ?? []) as MorningRun[];
  if (count > rows.length) throw new Error(`kb_run read came back short: ${rows.length} of ${count} rows`);
  return rows;
}
