import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { isoWeek, type FetchedPage } from "../badge";
import type { MorningRun } from "../badgeGate";
import { BADGE_PAUSE_MS, isDatabaseAnswer, runSlot, type RunDeps } from "../badgeRun";
import type { LaneRunRow } from "../shelfStore.supabase";
import { productPage } from "./badgeFixtures";
import { K, laneDaysOf, readOf, type Read, type Slot } from "./trackFixtures";

/**
 * B6 (the route's gates) and B8 (the run loop) — the cron route
 * (app/api/cron/kbeauty-badge/route.ts) with its one store module mocked as an
 * in-memory store, the request mocked (badgeFetch.ts is replaced: each answer
 * is a stubbed Response, handed over as badgeFetch would hand it), and the
 * clock faked. No test makes a request (test/setup/noNetwork.ts) or writes
 * anywhere. The request itself — one GET, never followed, never re-sent — is
 * tested in badgeFetch.test.ts against a server on this machine.
 */

/* ── The in-memory store ─────────────────────────────────────────────── */

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  control: { enabled: true, updated_at: "2026-10-30T00:00:00.000Z" },
  runs: [] as Row[],
  attempts: [] as Row[],
  obs: [] as Row[],
  evidence: new Map<string, string>(),
  claimError: null as null | { code: string; message: string },
  refuseObs: false,
  refuseEvidence: false,
  /** Called before each attempt is accepted; return a message to refuse it. */
  attemptGate: null as null | ((row: Row) => string | null),
  calls: [] as string[],
  read: null as unknown,
  laneRuns: (_nodes: string[], markets: string[], _from: string): unknown[] => markets.map(() => []),
  refused: new Map<string, string>(),
  failRead: null as null | string,
  /** The US kb_run rows of each morning after a pilot day: by default its 07:00 Beauty and Facial skin care rows, banked. */
  mornings: null as null | ((pilotDays: string[]) => unknown[]),
}));

const store = vi.hoisted(() => {
  const log = (name: string) => db.calls.push(name);
  const now = () => new Date().toISOString();
  return {
    claimRun: vi.fn(async (row: Row) => {
      log("claimRun");
      if (db.claimError) return { ok: false, ...db.claimError };
      if (db.runs.some((r) => r.marketplace === row.marketplace && r.run_date === row.run_date && r.phase === "start")) return { ok: false, code: "23505", message: "duplicate key" };
      db.runs.push({ ...row, written_at: now() });
      return { ok: true };
    }),
    endRun: vi.fn(async (row: Row) => {
      log("endRun");
      db.runs.push({ ...row, written_at: now() });
      return { ok: true };
    }),
    insertAttempt: vi.fn(async (row: Row) => {
      log("insertAttempt");
      if (!db.control.enabled) return { ok: false, code: "P0001", message: "kb_badge: switched off" };
      const refused = db.attemptGate?.(row);
      if (refused) return { ok: false, code: "P0001", message: refused };
      db.attempts.push({ ...row, attempted_at: now() });
      return { ok: true };
    }),
    putBadgeObs: vi.fn(async (row: Row) => {
      log("putBadgeObs");
      if (db.refuseObs) return { ok: false, code: "23514", message: "violates check constraint" };
      db.obs.push(row);
      return { ok: true };
    }),
    putBadgeEvidence: vi.fn(async (path: string, html: string) => {
      log("putBadgeEvidence");
      if (db.refuseEvidence) return { ok: false, code: "", message: "storage down" };
      if (db.evidence.has(path)) return { ok: false, code: "", message: "The resource already exists" };
      db.evidence.set(path, html);
      return { ok: true };
    }),
    readControl: vi.fn(async () => {
      log("readControl");
      return { ...db.control };
    }),
    readAttempts: vi.fn(async () => {
      log("readAttempts");
      return db.attempts.map((a) => ({ ...a }));
    }),
    readPilotRuns: vi.fn(async () => {
      log("readPilotRuns");
      return db.runs.map((r) => ({ ...r }));
    }),
    readHaltInputs: vi.fn(async (pilotDays: string[]) => {
      log("readHaltInputs");
      if (db.failRead === "halt") throw new Error("kb_badge_obs read failed: timeout");
      return { obs: db.obs.map((o) => ({ ...o })), mornings: db.mornings?.(pilotDays) ?? [] };
    }),
    laneRunsSince: vi.fn(async (nodes: string[], markets: string[], from: string) => {
      log("laneRunsSince");
      return db.laneRuns(nodes, markets, from);
    }),
    refusedMarkets: vi.fn(async () => {
      log("refusedMarkets");
      return new Map(db.refused);
    }),
    getHistory: vi.fn(async () => {
      log("getHistory");
      if (db.failRead === "history") throw new Error("kb_slot history read (US) failed: timeout");
      const r = db.read as Read;
      return { captures: r.captures, runs: r.runs, runsTruncated: false, windowDays: 72 };
    }),
    readLaneDays: vi.fn(async () => {
      log("readLaneDays");
      return laneDaysOf(db.read as Read);
    }),
  };
});
vi.mock("@/lib/kbeauty/badgeStore.supabase", () => store);

/* ── The request, mocked: the stubbed fetch's Response, as badgeFetch hands an answer over ── */

vi.mock("@/lib/kbeauty/badgeFetch", () => ({
  fetchProductPage: async (cfg: { domain: string }, asin: string): Promise<FetchedPage> => {
    const url = `https://www.${cfg.domain}/dp/${asin}`;
    let res: Response;
    try {
      // The test's own answer (stubFetch below). Unstubbed, the fence refuses it: a failure, never a request.
      res = await globalThis.fetch(url);
    } catch (e) {
      const name = e instanceof Error ? e.name : "error";
      return { requestUrl: url, failed: name === "TimeoutError" ? "timeout" : "error", failedDetail: name === "TimeoutError" ? "TimeoutError" : name };
    }
    const headers: Record<string, string> = {};
    res.headers.forEach((value, name) => {
      if (name.toLowerCase() !== "set-cookie") headers[name.toLowerCase()] = value;
    });
    const page: FetchedPage = { requestUrl: url, status: res.status, headers, url };
    if (res.status >= 300 && res.status < 400) return page;
    try {
      page.body = await res.text();
    } catch {
      page.bodyFailed = "error";
    }
    return page;
  },
}));

/* ── The board's reads: a US and a Japanese Beauty list, 20 stayers each, read daily to the slot ── */

const asinOf = (m: string, rank: number) => `B0${m}${String(rank).padStart(6, "0")}`;
function boardRead(to: string): Read {
  const place = (m: string): Partial<Record<number, Slot>> => Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, K(asinOf(m, i + 1), `Listing ${m} ${i + 1}`)]));
  return readOf("2026-08-01", to, { US: () => ({ place: place("US") }), JP: () => ({ place: place("JP") }) });
}
const plus = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Healthy kb_run rows: every list of each market asked, banked on each of the 7 days. */
function healthy(_nodes: string[], markets: string[], from: string): LaneRunRow[] {
  const out: LaneRunRow[] = [];
  for (let i = 0; i < 7; i++)
    for (const m of markets)
      for (const node of m === "JP" ? ["beauty", "beauty/face", "beauty/makeup"] : ["beauty", "beauty/face"])
        out.push({ captureDate: plus(from, i), node, marketplace: m, status: "ok", error: null, capturedAt: `${plus(from, i - 1)}T22:00:30Z` });
  return out;
}

/** The 07:00 US rows of each morning after a pilot day, banked. */
const bankedMornings = (pilotDays: string[]): MorningRun[] =>
  pilotDays.flatMap((d) => ["beauty", "beauty/face"].map((node) => ({ capture_date: plus(d, 1), node, marketplace: "US", status: "ok", error: null, captured_at: `${d}T22:00:10Z` })));

/* ── The answers, stubbed: every product page answers by default ─────── */

type Answer = (asin: string, n: number) => Response | Promise<Response>;
let calls: { url: string; at: number; init: RequestInit }[] = [];
function stubFetch(answer: Answer = (asin) => new Response(productPage({ asin }), { status: 200 })) {
  calls = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const asin = /\/dp\/([A-Z0-9]{10})$/.exec(url)?.[1] ?? "";
    calls.push({ url, at: Date.now(), init });
    return answer(asin, calls.length);
  });
}

/* ── Running the route ───────────────────────────────────────────────── */

const ENV = { ...process.env };
const PROD = { CRON_SECRET: "s3cret", VERCEL: "1", VERCEL_ENV: "production", KB_BADGE_PILOT: "on", VERCEL_REGION: "icn1" };

async function cron(o: { market?: string; at?: string; auth?: string | null } = {}) {
  if (o.at) vi.setSystemTime(new Date(o.at));
  const { GET } = await import("@/app/api/cron/kbeauty-badge/route");
  const headers: Record<string, string> = o.auth === null ? {} : { authorization: o.auth ?? "Bearer s3cret" };
  const req = new NextRequest(`http://localhost/api/cron/kbeauty-badge?market=${o.market ?? "US"}`, { headers });
  const p = GET(req);
  await vi.runAllTimersAsync();
  const res = await p;
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(new Date("2026-11-04T10:05:00Z"));
  process.env = { ...ENV, ...PROD };
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  Object.assign(db, {
    control: { enabled: true, updated_at: "2026-10-30T00:00:00.000Z" },
    runs: [], attempts: [], obs: [], evidence: new Map(), claimError: null, refuseObs: false, refuseEvidence: false, attemptGate: null,
    calls: [], read: boardRead("2026-11-04"), laneRuns: healthy, refused: new Map(), failRead: null, mornings: bankedMornings,
  });
  for (const f of Object.values(store)) f.mockClear();
  stubFetch();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  process.env = { ...ENV };
});

const endOf = (market = "US", date = "2026-11-04") => db.runs.find((r) => r.marketplace === market && r.run_date === date && r.phase === "end");

/* ── B6: gates 1–5, through the route ────────────────────────────────── */

describe("B6 — the route's own gates: auth, production only, the env switch, the slot clock, the claim", () => {
  const WATCHED = ["VERCEL", "VERCEL_ENV", "KB_BADGE_PILOT", "VERCEL_REGION", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
  function watchEnv() {
    const read = new Set<string>();
    const target = { ...process.env };
    process.env = new Proxy(target, {
      get(t, k) {
        if (typeof k === "string") read.add(k);
        return Reflect.get(t, k);
      },
    }) as NodeJS.ProcessEnv;
    return read;
  }

  it("no auth → 401, and no other env read, no store call, no request", async () => {
    for (const auth of [null, "Bearer wrong", "s3cret"]) {
      const read = watchEnv();
      const r = await cron({ auth });
      expect(r).toEqual({ status: 401, body: { error: "unauthorized" } });
      expect(WATCHED.filter((k) => read.has(k))).toEqual([]);
    }
    expect(db.calls).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it("an unknown market → 400, after auth", async () => {
    expect((await cron({ market: "UK" })).status).toBe(400);
    expect((await cron({ market: "" })).status).toBe(400);
    expect(db.calls).toEqual([]);
  });

  it("auth but not Vercel production (VERCEL_ENV preview or unset, VERCEL unset, no runtime VERCEL_REGION — a production env pulled to a local file — or `vercel dev`'s region dev1) → 'not production', no store call, the switch not even read", async () => {
    for (const env of [{ VERCEL_ENV: "preview" }, { VERCEL_ENV: undefined }, { VERCEL: undefined }, { VERCEL: "0" }, { VERCEL_REGION: undefined }, { VERCEL_REGION: "" }, { VERCEL_REGION: "dev1" }]) {
      process.env = { ...ENV, ...PROD };
      for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k];
      else process.env[k] = v;
      const read = watchEnv();
      expect(await cron()).toEqual({ status: 200, body: { pilot: "not production" } });
      expect(read.has("KB_BADGE_PILOT")).toBe(false);
    }
    expect(db.calls).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it("production with the env switch anything but 'on' → 'disabled', no store call", async () => {
    for (const v of [undefined, "off", "ON", "1"]) {
      if (v === undefined) delete process.env.KB_BADGE_PILOT;
      else process.env.KB_BADGE_PILOT = v;
      expect(await cron()).toEqual({ status: 200, body: { pilot: "disabled" } });
    }
    expect(db.calls).toEqual([]);
  });

  it("the slot clock stands down with no I/O: not a slot day, not a slot hour, the blackout, the pilot over", async () => {
    const cases: [string, string][] = [
      ["2026-11-05T10:05:00Z", "not a slot day"],
      ["2026-11-03T22:30:00Z", "not a slot hour"],
      ["2026-11-04T11:20:00Z", "not a slot hour"],
      ["2026-11-04T11:30:00Z", "not a slot hour"],
      ["2026-11-25T10:05:00Z", "Black Friday blackout"],
      ["2026-12-01T10:05:00Z", "Black Friday blackout"],
      ["2027-01-02T10:05:00Z", "pilot over"],
    ];
    for (const [at, reason] of cases) expect((await cron({ at })).body, at).toEqual({ pilot: "stood down", market: "US", reason });
    expect(db.calls).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it("the claim: 23505 → no request and no second row; 42P01 / PGRST205 → 'not provisioned'; any other database code → 'could not claim'", async () => {
    await cron();
    const n = calls.length;
    const rows = db.runs.length;
    expect((await cron({ at: "2026-11-04T10:20:00Z" })).body).toEqual({ pilot: "already claimed", market: "US", date: "2026-11-04" });
    expect(calls.length).toBe(n);
    expect(db.runs.length).toBe(rows);
    for (const [code, reason] of [["42P01", "not provisioned"], ["PGRST205", "not provisioned"], ["42501", "could not claim: 42501"], ["PGRST301", "could not claim: PGRST301"]]) {
      db.claimError = { code, message: "x" };
      db.calls = [];
      expect((await cron({ market: "JP", at: "2026-11-04T10:30:00Z" })).body).toMatchObject({ pilot: "stood down", reason });
      expect(db.calls).toEqual(["claimRun"]);
    }
    expect(calls.length).toBe(n);
  });

  it("a claim whose answer was lost (no code, or PostgREST's connection error) closes the slot with a stood-down end row: nothing is asked, nothing halts, the week goes on", async () => {
    // The start row reached the table, but the answer was lost.
    store.claimRun.mockImplementationOnce(async (row: Row) => {
      db.calls.push("claimRun");
      db.runs.push({ ...row, written_at: new Date().toISOString() });
      return { ok: false, code: "", message: "TypeError: fetch failed" };
    });
    const us = await cron();
    expect(us).toMatchObject({ status: 200, body: { pilot: "stood down", reason: "the claim could not be confirmed (its start row may exist); nothing was asked", requested: 0 } });
    expect(endOf()).toMatchObject({ status: "stood_down", requested: 0, pilot_week: null, week_cap: null, reason: "the claim could not be confirmed (its start row may exist); nothing was asked" });
    expect(db.calls).toEqual(["claimRun", "endRun"]);
    expect(calls).toHaveLength(0);
    // Japan that evening is not halted (the slot did finish), and the US Saturday is its second chance (Wednesday stood down).
    expect((await cron({ market: "JP", at: "2026-11-04T10:30:00Z" })).body).toMatchObject({ pilot: "completed", pilotWeek: 1, cap: 5, requested: 5 });
    db.read = boardRead("2026-11-07");
    expect((await cron({ at: "2026-11-07T10:05:00Z" })).body).toMatchObject({ pilot: "completed", market: "US", pilotWeek: 1, cap: 5, requested: 5 });
  });

  it("a claim answered with a server shutdown code (57P01) after its row landed takes the same close: a stood-down end row, nothing asked, no halt (final round 1 fixes)", async () => {
    store.claimRun.mockImplementationOnce(async (row: Row) => {
      db.calls.push("claimRun");
      db.runs.push({ ...row, written_at: new Date().toISOString() });
      return { ok: false, code: "57P01", message: "terminating connection due to administrator command" };
    });
    expect((await cron()).body).toMatchObject({ pilot: "stood down", reason: "the claim could not be confirmed (its start row may exist); nothing was asked", requested: 0 });
    expect(endOf()).toMatchObject({ status: "stood_down", requested: 0 });
    expect(db.calls).toEqual(["claimRun", "endRun"]);
    expect(calls).toHaveLength(0);
    expect((await cron({ market: "JP", at: "2026-11-04T10:30:00Z" })).body).toMatchObject({ pilot: "completed", pilotWeek: 1, cap: 5, requested: 5 });
  });

  it("a lost claim that never reached the table: its end row stands alone, and a second invocation that day finds it and asks nothing, writing nothing more", async () => {
    db.claimError = { code: "PGRST001", message: "Database client error. Retrying the connection." };
    expect((await cron()).body).toMatchObject({ pilot: "stood down", reason: "the claim could not be confirmed (its start row may exist); nothing was asked" });
    expect(db.runs.map((r) => r.phase)).toEqual(["end"]);
    // The owner runs the cron again by hand at 10:20: its claim goes through, but the slot has ended.
    db.claimError = null;
    store.endRun.mockClear();
    const again = await cron({ at: "2026-11-04T10:20:00Z" });
    expect(again).toEqual({ status: 200, body: { pilot: "stood down", market: "US", date: "2026-11-04", reason: "this slot already ended (an earlier claim could not be confirmed); nothing was asked" } });
    expect(store.endRun).not.toHaveBeenCalled();
    expect(db.runs.map((r) => r.phase).sort()).toEqual(["end", "start"]);
    expect(calls).toHaveLength(0);
    expect(store.insertAttempt).not.toHaveBeenCalled();
  });

  it("an end row whose answer was lost logs 'not confirmed' (it may have landed), a refused one its code: both answer HTTP 500 (final round 2)", async () => {
    db.control.enabled = false;
    store.endRun.mockImplementationOnce(async (row: Row) => {
      db.calls.push("endRun");
      db.runs.push({ ...row, written_at: new Date().toISOString() });
      return { ok: false, code: "", message: "unexpected answer (HTTP 200): the write was not confirmed" };
    });
    expect(await cron()).toMatchObject({ status: 500, body: { pilot: "stood down", reason: "switched off", endRowError: "not confirmed" } });
    store.endRun.mockImplementationOnce(async () => ({ ok: false, code: "23505", message: "duplicate key" }));
    expect(await cron({ market: "JP", at: "2026-11-04T10:30:00Z" })).toMatchObject({ status: 500, body: { endRowError: "23505" } });
  });

  it("the switch off → 'switched off': the end row records it, and nothing is requested", async () => {
    db.control.enabled = false;
    const r = await cron();
    expect(r.body).toMatchObject({ pilot: "stood down", reason: "switched off", requested: 0 });
    expect(endOf()).toMatchObject({ status: "stood_down", reason: "switched off", requested: 0, pilot_week: null, week_cap: null, stop_state: null });
    expect(calls).toHaveLength(0);
    expect(store.insertAttempt).not.toHaveBeenCalled();
  });

  it("a read the gates need that failed stands the market down; a Beauty list that cannot be read too", async () => {
    db.failRead = "halt";
    expect((await cron()).body).toMatchObject({ pilot: "stood down", reason: "could not read observations: kb_badge_obs read failed: timeout" });
    db.runs = [];
    db.failRead = "history";
    expect((await cron()).body).toMatchObject({ pilot: "stood down", reason: "could not read the Beauty list: kb_slot history read (US) failed: timeout" });
    expect(calls).toHaveLength(0);
  });

  it("a JP slot while the US slot is still running (its start row has no end row yet) stands down before any request — no halt, and Saturday is its second chance", async () => {
    // The US run of 10:28 (a late cron, or one run by hand): two requests made and answered, now in its pause.
    db.runs.push({ marketplace: "US", run_date: "2026-11-04", phase: "start", iso_week: "2026-W45", slot: "wed", status: null, stop_state: null, reason: null, written_at: "2026-11-04T10:28:00.000Z" });
    for (const seq of [1, 2]) {
      db.attempts.push({ marketplace: "US", run_date: "2026-11-04", iso_week: "2026-W45", seq, asin: asinOf("US", seq), attempted_at: `2026-11-04T10:28:0${seq}.000Z` });
      db.obs.push({ marketplace: "US", run_date: "2026-11-04", seq, asin: asinOf("US", seq), page_state: "product", requested_at: `2026-11-04T10:28:0${seq}.000Z` });
    }
    const jp = await cron({ market: "JP", at: "2026-11-04T10:30:00Z" });
    expect(jp.body).toMatchObject({ pilot: "stood down", reason: "another slot is still running (the US slot of 2026-11-04, started 2026-11-04T10:28:00.000Z)", requested: 0 });
    expect(endOf("JP")).toMatchObject({ status: "stood_down", requested: 0 });
    expect(calls).toHaveLength(0);
    expect(store.insertAttempt).not.toHaveBeenCalled();
  });

  it("a JP slot at 10:30 UTC after a completed US run the same day is not halted and runs", async () => {
    const us = await cron();
    expect(us.body).toMatchObject({ pilot: "completed", requested: 5 });
    const jp = await cron({ market: "JP", at: "2026-11-04T10:30:00Z" });
    expect(jp.body).toMatchObject({ pilot: "completed", market: "JP", pilotWeek: 1, cap: 5, requested: 5 });
    expect(calls.filter((c) => c.url.startsWith("https://www.amazon.co.jp/dp/"))).toHaveLength(5);
  });

  it("the next Wednesday after a stop is halted, whatever stopped it, until the owner switches on again", async () => {
    stubFetch((_a, n) => (n === 2 ? new Response("Service Unavailable", { status: 503 }) : new Response(productPage({ asin: _a }), { status: 200 })));
    expect((await cron()).body).toMatchObject({ pilot: "stopped", stopState: "http_refusal", requested: 2 });
    // The JP slot the same day stands down: stopped this week, after the halt it raises.
    const jp = await cron({ market: "JP", at: "2026-11-04T10:30:00Z" });
    expect(jp.body).toMatchObject({ pilot: "stood down" });
    expect(String(jp.body.reason)).toMatch(/^halted: /);
    stubFetch();
    const next = await cron({ at: "2026-11-11T10:05:00Z" });
    expect(next.body.reason).toBe("halted: the US run of 2026-11-04 stopped (http_refusal) on 2026-11-04; review, then switch on again");
    expect(calls).toHaveLength(0);
    // The owner reviews and switches on again: Saturday's slot runs (Wednesday stood down before any request) —
    // at week 1's cap still, as is the week after (no step up after a halt).
    db.control = { enabled: true, updated_at: "2026-11-12T00:00:00.000Z" };
    db.read = boardRead("2026-11-14");
    const resumed = await cron({ at: "2026-11-14T10:05:00Z" });
    expect(resumed.body).toMatchObject({ pilot: "completed", pilotWeek: 2, cap: 5, requested: 5 });
    db.read = boardRead("2026-11-18");
    const w47 = await cron({ at: "2026-11-18T10:05:00Z" });
    expect(w47.body).toMatchObject({ pilot: "completed", pilotWeek: 3, cap: 5, requested: 5 });
    // A missing morning is a halt too (h3): the 07:00 US rows of the morning after 18 Nov never arrived.
    db.mornings = (days) => bankedMornings(days.filter((d) => d !== "2026-11-18"));
    db.read = boardRead("2026-12-02");
    const h3 = await cron({ at: "2026-12-02T10:05:00Z" });
    expect(String(h3.body.reason)).toBe("halted: the 07:00 KST US beauty and beauty/face rows of 2026-11-19 were missing at 09:00 KST (the morning after the pilot day of 2026-11-18) on 2026-11-19; review, then switch on again");
  });

  it("h3 is fixed at 09:00 KST: a rerun of the collector that writes the missing morning at 12:00 KST does not lift the halt, and after the switch-on the cap stays at week 1's", async () => {
    expect((await cron()).body).toMatchObject({ pilot: "completed", requested: 5 });
    // No 07:00 rows on 5 Nov by 09:00 KST; a manual rerun of the shelf cron banks both lists at 12:00 KST.
    db.mornings = (days) => days.flatMap((d) => ["beauty", "beauty/face"].map((node) => ({ capture_date: plus(d, 1), node, marketplace: "US", status: "ok", error: null, captured_at: `${plus(d, 1)}T03:00:00Z` })));
    db.read = boardRead("2026-11-11");
    const next = await cron({ at: "2026-11-11T10:05:00Z" });
    expect(next.body).toMatchObject({ pilot: "stood down", requested: 0 });
    expect(next.body.reason).toBe(
      "halted: the 07:00 KST US beauty and beauty/face rows of 2026-11-05 were missing at 09:00 KST (the morning after the pilot day of 2026-11-04; the beauty and beauty/face rows came only after 09:00 KST, which does not lift the halt) on 2026-11-05; review, then switch on again",
    );
    expect(calls).toHaveLength(5);
    // Japan's Saturday stays halted too (its Wednesday stood down before any request; the late rows lift nothing).
    db.read = boardRead("2026-11-14");
    expect(String((await cron({ market: "JP", at: "2026-11-14T10:30:00Z" })).body.reason)).toMatch(/^halted: the 07:00 KST US beauty and beauty\/face rows of 2026-11-05 were missing at 09:00 KST/);
    // The owner reviews and switches on after 09:00 KST: the next week runs, at week 1's cap still (no step up after a halt).
    db.control = { enabled: true, updated_at: "2026-11-15T00:00:00.000Z" };
    db.read = boardRead("2026-11-18");
    expect((await cron({ at: "2026-11-18T10:05:00Z" })).body).toMatchObject({ pilot: "completed", pilotWeek: 2, cap: 5, requested: 5 });
  });
});

/* ── B8: the run loop ────────────────────────────────────────────────── */

describe("B8 — the run loop (store, request and clock mocked)", () => {
  it("one attempt row before each request, one request per ASIN, in track-record order, a fixed 6,000 ms apart; the rows and evidence in order", async () => {
    const r = await cron();
    expect(r.body).toMatchObject({ pilot: "completed", market: "US", date: "2026-11-04", pilotWeek: 1, cap: 5, selected: 5, requested: 5, pagesOk: 5, evidenceMissing: 0 });
    expect(r.body).not.toHaveProperty("stopState");
    expect(calls.map((c) => c.url)).toEqual([1, 2, 3, 4, 5].map((n) => `https://www.amazon.com/dp/${asinOf("US", n)}`));
    expect(calls.slice(1).map((c, i) => c.at - calls[i].at)).toEqual([BADGE_PAUSE_MS, BADGE_PAUSE_MS, BADGE_PAUSE_MS, BADGE_PAUSE_MS]);
    // Per request: the attempt, then the request, then the observation, then the evidence.
    const loop = db.calls.filter((c) => ["insertAttempt", "putBadgeObs", "putBadgeEvidence"].includes(c));
    expect(loop).toEqual(Array.from({ length: 5 }, () => ["insertAttempt", "putBadgeObs", "putBadgeEvidence"]).flat());
    expect(db.attempts.map((a) => [a.seq, a.asin, a.iso_week])).toEqual([1, 2, 3, 4, 5].map((n) => [n, asinOf("US", n), "2026-W45"]));
    expect(db.obs.map((o) => [o.seq, o.page_state, o.badge_state, o.badge_floor, o.record_rank, o.latest_rank])).toEqual([1, 2, 3, 4, 5].map((n) => [n, "product", "shown", 1000, n, n]));
    expect([...db.evidence.keys()]).toEqual([1, 2, 3, 4, 5].map((n) => `badge/US/2026-11-04/0${n}-${asinOf("US", n)}.html.gz`));
    expect(endOf()).toMatchObject({ status: "completed", stop_state: null, selected: 5, requested: 5, pages_ok: 5, badges_shown: 5, evidence_missing: 0, pilot_week: 1, week_cap: 5, region: "icn1", slot: "wed", iso_week: "2026-W45" });
    expect((endOf()!.selection as { available: number }).available).toBe(20);
    // The response carries counts and states, never a badge value.
    expect(Object.keys(r.body).sort()).toEqual(["cap", "date", "elapsedMs", "evidenceMissing", "market", "pagesOk", "pilot", "pilotWeek", "reason", "requested", "selected", "states"]);
    expect(r.body.states).toEqual({ product: 5 });
    expect(JSON.stringify(r.body)).not.toMatch(/bought|badge/i);
  });

  it("stops at the first answer that is not a product page: no further request, the end row 'stopped' with what stopped it", async () => {
    const answers: [string, (asin: string) => Response | Promise<Response>, string][] = [
      ["bot_check", () => new Response("<form action='/errors/validateCaptcha'></form>", { status: 200 }), "bot check (validateCaptcha, HTTP 200) on request 3 (B0US000003)"],
      ["bot_check", () => new Response("", { status: 202, headers: { "x-amzn-waf-action": "challenge" } }), "bot check (waf challenge, HTTP 202) on request 3 (B0US000003)"],
      ["redirect", () => new Response(null, { status: 301, headers: { location: "/Slug/dp/B0US000003?th=1" } }), "redirect (HTTP 301 to www.amazon.com/Slug/dp/B0US000003) on request 3 (B0US000003)"],
      ["http_refusal", () => new Response("x", { status: 429 }), "HTTP 429 on request 3 (B0US000003)"],
      ["not_found", () => new Response("x", { status: 404 }), "HTTP 404 on request 3 (B0US000003)"],
      ["short_page", () => new Response("<html></html>", { status: 200 }), "short page (no product title, HTTP 200) on request 3 (B0US000003)"],
      ["error", () => Promise.reject(new TypeError("fetch failed")), "no response (TypeError) on request 3 (B0US000003)"],
      ["timeout", () => Promise.reject(new DOMException("timed out", "TimeoutError")), "no response within the time limit on request 3 (B0US000003)"],
    ];
    for (const [state, answer, reason] of answers) {
      db.runs = [];
      db.attempts = [];
      db.obs = [];
      db.evidence = new Map();
      stubFetch((asin, n) => (n === 3 ? answer(asin) : new Response(productPage({ asin }), { status: 200 })));
      const r = await cron();
      expect(r.body, state).toMatchObject({ pilot: "stopped", stopState: state, requested: 3, pagesOk: 2, reason });
      expect(calls, state).toHaveLength(3);
      expect(endOf(), state).toMatchObject({ status: "stopped", stop_state: state, requested: 3, pages_ok: 2, reason });
      expect(db.obs.at(-1), state).toMatchObject({ seq: 3, page_state: state });
      expect([...db.evidence.keys()].at(-1), state).toBe("badge/US/2026-11-04/03-B0US000003.failed.html.gz");
    }
  });

  it("another variation served is recorded and the run goes on", async () => {
    stubFetch((asin, n) => new Response(productPage({ asin, buyBox: n === 2 ? "B0VARIANT1" : asin, canonical: n === 2 ? "B0VARIANT1" : asin }), { status: 200 }));
    expect((await cron()).body).toMatchObject({ pilot: "completed", requested: 5, pagesOk: 5 });
    expect(db.obs[1]).toMatchObject({ page_state: "other_asin", served_asin: "B0VARIANT1", asin: "B0US000002" });
  });

  it("a refused attempt means no request and 'stopped' / attempt_refused — the switch turned off mid-run among them", async () => {
    db.attemptGate = (row) => (row.seq === 1 ? "kb_badge: 09:59:00 UTC is outside the slot hours (10:00-11:29 UTC)" : null);
    const first = await cron();
    expect(first.body).toMatchObject({ pilot: "stopped", stopState: "attempt_refused", requested: 0 });
    expect(String(first.body.reason)).toContain("outside the slot hours");
    expect(calls).toHaveLength(0);
    // The switch off after the second request: the third attempt is refused, and nothing more is asked.
    db.runs = [];
    db.attemptGate = null;
    stubFetch((asin, n) => {
      if (n === 2) db.control.enabled = false;
      return new Response(productPage({ asin }), { status: 200 });
    });
    const mid = await cron();
    expect(mid.body).toMatchObject({ pilot: "stopped", stopState: "attempt_refused", requested: 2, reason: "attempt 3 (B0US000003) refused: kb_badge: switched off" });
    expect(calls).toHaveLength(2);
  });

  it("an attempt whose row was written but whose confirmation was lost (a client timeout): no request for it, the reason says so, and the halt names it as no request made", async () => {
    // The first insert as usual; the second reaches the table, but its answer is lost to the client's timeout.
    const written = async (row: Row) => {
      db.calls.push("insertAttempt");
      db.attempts.push({ ...row, attempted_at: new Date().toISOString() });
      return row.seq === 2 ? { ok: false, code: "", message: "TimeoutError: The operation was aborted due to timeout" } : { ok: true };
    };
    store.insertAttempt.mockImplementationOnce(written).mockImplementationOnce(written);
    const us = await cron();
    expect(us.body).toMatchObject({
      pilot: "stopped", stopState: "attempt_refused", requested: 1,
      reason: "attempt 2 (B0US000002) could not be confirmed (its row may exist); no request was made: TimeoutError: The operation was aborted due to timeout",
    });
    expect(calls.map((c) => c.url)).toEqual(["https://www.amazon.com/dp/B0US000001"]);
    expect(db.attempts).toHaveLength(2);
    // Japan that evening: halted, and told no request was made for it.
    stubFetch();
    const jp = await cron({ market: "JP", at: "2026-11-04T10:30:00Z" });
    expect(jp.body).toMatchObject({
      pilot: "stood down",
      reason: "halted: US attempt 2 (B0US000002) of 2026-11-04: its row was written but never confirmed to the app, which made no request on 2026-11-04; review, then switch on again",
    });
    expect(calls).toHaveLength(0);
    expect(store.insertAttempt).toHaveBeenCalledTimes(2);
  });

  it("a refusal is the database's answer only with its code: a SQLSTATE or a PostgREST code; no code, a timeout's or a connection's, leaves the row's fate unknown", () => {
    for (const code of ["P0001", "23505", "42501", "23514", "57014", "PGRST205", "PGRST116", "PGRST301"]) expect(isDatabaseAnswer(code), code).toBe(true);
    for (const code of ["", undefined, null, "23", "20", "ECONNRESET", "ABORT_ERR", "UND_ERR_SOCKET", "p0001"]) expect(isDatabaseAnswer(code), String(code)).toBe(false);
    // PostgREST's connection group: PGRST001 (the database connection dropped) can come back after the insert committed.
    for (const code of ["PGRST000", "PGRST001", "PGRST002", "PGRST003"]) expect(isDatabaseAnswer(code), code).toBe(false);
    // The server's shutdown codes and the connection class: SQLSTATEs that can come back after the commit landed.
    for (const code of ["57P01", "57P02", "57P03", "08000", "08003", "08006", "08P01"]) expect(isDatabaseAnswer(code), code).toBe(false);
    expect(isDatabaseAnswer("57P04"), "57P04").toBe(true);
  });

  it("an observation write refused → no further request, and the stopped / store_write end row is written (the evidence still kept)", async () => {
    db.refuseObs = true;
    const r = await cron();
    expect(r.body).toMatchObject({ pilot: "stopped", stopState: "store_write", requested: 1 });
    expect(calls).toHaveLength(1);
    expect(endOf()).toMatchObject({ status: "stopped", stop_state: "store_write" });
    expect(db.evidence.size).toBe(1);
  });

  it("an evidence upload refused → a failed write: the run stops at once (store_write, counted as evidence missing), no further request; the other market is halted", async () => {
    db.refuseEvidence = true;
    const r = await cron();
    expect(r.body).toMatchObject({ pilot: "stopped", stopState: "store_write", requested: 1, pagesOk: 1, evidenceMissing: 1 });
    expect(r.body.reason).toBe("the evidence page of request 1 (B0US000001, product) could not be stored: storage down");
    expect(calls).toHaveLength(1);
    expect(endOf()).toMatchObject({ status: "stopped", stop_state: "store_write", requested: 1, evidence_missing: 1 });
    // The observation was written first: what came back is on record.
    expect(db.obs).toHaveLength(1);
    db.refuseEvidence = false;
    const jp = await cron({ market: "JP", at: "2026-11-04T10:30:00Z" });
    expect(jp.body).toMatchObject({ pilot: "stood down", reason: expect.stringMatching(/^halted: the US run of 2026-11-04 (stopped \(store_write\)|could not store 1 evidence page) on 2026-11-04; review, then switch on again$/) });
    expect(calls).toHaveLength(1);
  });

  it("a non-product answer whose evidence could not be stored either: stopped on the answer, the lost page named in the reason", async () => {
    stubFetch((asin, n) => (n === 2 ? new Response("x", { status: 503 }) : new Response(productPage({ asin }), { status: 200 })));
    db.refuseEvidence = false;
    store.putBadgeEvidence.mockImplementationOnce(async (path: string, html: string) => {
      db.evidence.set(path, html);
      return { ok: true };
    });
    store.putBadgeEvidence.mockImplementationOnce(async () => ({ ok: false, code: "", message: "storage down" }));
    const r = await cron();
    expect(r.body).toMatchObject({ pilot: "stopped", stopState: "http_refusal", requested: 2, evidenceMissing: 1, reason: "HTTP 503 on request 2 (B0US000002); its evidence page could not be stored either (storage down)" });
    expect(calls).toHaveLength(2);
  });

  it("an unexpected failure inside the loop ends 'stopped' / error with the counts so far — the end row says how many requests were made", async () => {
    const asked: string[] = [];
    const deps: RunDeps = {
      insertAttempt: async () => ({ ok: true }),
      fetchPage: async (_m, asin) => {
        asked.push(asin);
        return { requestUrl: `https://www.amazon.com/dp/${asin}`, url: `https://www.amazon.com/dp/${asin}`, status: 200, headers: {}, body: productPage({ asin }) };
      },
      putObs: async () => ({ ok: true }),
      putEvidence: (path) => {
        if (path.includes("/02-")) throw new Error("storage client crashed");
        return Promise.resolve({ ok: true });
      },
      now: () => Date.parse("2026-11-04T10:05:00Z"),
      sleep: async () => undefined,
    };
    const sel = [1, 2, 3].map((n) => ({ asin: asinOf("US", n), recordRank: n, latestRank: n, presence: 1, present: 30, reads: 30, top10Days: 30, windowTo: "2026-11-04", title: null }));
    const out = await runSlot({ market: "US", date: "2026-11-04", isoWeek: "2026-W45", slot: "wed" }, sel, Date.parse("2026-11-04T10:05:00Z"), deps);
    expect(out).toMatchObject({ status: "stopped", stop_state: "error", requested: 2, pages_ok: 2, badges_shown: 2, reason: "the run loop failed unexpectedly after 2 requests: Error" });
    expect(asked).toHaveLength(2);
  });

  it("the time budget: no new request once 180 s have gone — the run ends 'partial', not stopped", async () => {
    db.read = boardRead("2026-11-18");
    // Week 3 (cap 20), each answer taking a minute.
    const weeks = ["2026-11-04", "2026-11-11"];
    db.attempts = weeks.map((d) => ({ marketplace: "US", run_date: d, iso_week: isoWeek(d), seq: 1, asin: "B0US000001", attempted_at: `${d}T10:05:00Z` }));
    db.obs = db.attempts.map((a) => ({ ...a, page_state: "product", requested_at: a.attempted_at }));
    db.runs = weeks.flatMap((d) => [
      { marketplace: "US", run_date: d, phase: "start", iso_week: isoWeek(d), slot: "wed", status: null, stop_state: null, written_at: `${d}T10:05:00Z` },
      { marketplace: "US", run_date: d, phase: "end", iso_week: isoWeek(d), slot: "wed", status: "completed", stop_state: null, requested: 1, written_at: `${d}T10:06:00Z` },
    ]);
    stubFetch((asin) => {
      vi.setSystemTime(Date.now() + 60_000);
      return new Response(productPage({ asin }), { status: 200 });
    });
    const r = await cron({ at: "2026-11-18T10:05:00Z" });
    expect(r.body).toMatchObject({ pilot: "partial", pilotWeek: 3, cap: 20, selected: 20 });
    // Requests at 0, 66 and 132 s; at 198 s the budget is gone.
    expect(calls.length).toBe(3);
    expect(endOf("US", "2026-11-18")).toMatchObject({ status: "partial", stop_state: null, requested: 3, reason: "time budget: 3 of 20 requested" });
  });
});

/* ── The function log, and the reads' deadline (review round 3) ──────── */

describe("the function log: one line per invocation, the reply's own body", () => {
  const PREFIX = "[kbeauty-badge] ";

  it("every answer — refused auth, an unknown market, not production, disabled, each stand-down, a completed run, a stop, already claimed — writes exactly one `[kbeauty-badge]` line holding the body; never a badge's text or minimum, never a key", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const pilots: unknown[] = [];
    const check = async (o: Parameters<typeof cron>[0] = {}) => {
      log.mockClear();
      const r = await cron(o);
      const lines = log.mock.calls.map((c) => String(c[0])).filter((l) => l.startsWith(PREFIX));
      expect(lines, JSON.stringify(r.body)).toHaveLength(1);
      expect(JSON.parse(lines[0].slice(PREFIX.length))).toEqual(r.body);
      expect(lines[0]).not.toMatch(/bought in past month|購入|badge_text|badge_floor|≥|1K\+|s3cret|service_role/i);
      pilots.push(r.body.pilot ?? r.body.error);
      return r;
    };
    await check({ auth: null });
    await check({ market: "UK" });
    process.env.VERCEL_ENV = "preview";
    await check();
    process.env.VERCEL_ENV = "production";
    process.env.KB_BADGE_PILOT = "off";
    await check();
    process.env.KB_BADGE_PILOT = "on";
    await check({ at: "2026-11-05T10:05:00Z" });
    db.claimError = { code: "42P01", message: "relation does not exist" };
    await check({ at: "2026-11-04T10:05:00Z" });
    db.claimError = null;
    db.control.enabled = false;
    await check({ market: "JP", at: "2026-11-07T10:30:00Z" });
    db.control.enabled = true;
    // A completed US run (its pages all carry a badge), then a second invocation the same day, then a JP stop.
    const done = await check({ at: "2026-11-04T10:05:00Z" });
    expect(done.body).toMatchObject({ pilot: "completed", states: { product: 5 } });
    expect(db.obs.every((o) => o.badge_state === "shown" && o.badge_text)).toBe(true);
    await check({ at: "2026-11-04T10:06:00Z" });
    stubFetch((asin, n) => (n === 2 ? new Response("<form action='/errors/validateCaptcha'></form>", { status: 200 }) : new Response(productPage({ asin, market: "JP" }), { status: 200 })));
    await check({ market: "JP", at: "2026-11-04T10:30:00Z" });
    expect(pilots).toEqual(["unauthorized", "unknown market: UK", "not production", "disabled", "stood down", "stood down", "stood down", "completed", "already claimed", "stopped"]);
    log.mockRestore();
  });

  it("the log line is written by reply() itself, so no answer can skip it", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync(new URL("../../../app/api/cron/kbeauty-badge/route.ts", import.meta.url), "utf8");
    expect(src).toContain('console.log(BADGE_LOG_PREFIX + JSON.stringify(body));');
    // Every answer goes through reply(): no NextResponse is built anywhere else.
    expect(src.match(/NextResponse\.json\(/g)).toHaveLength(1);
    expect(src.match(/console\./g)).toHaveLength(1);
  });
});

describe("the gates' and the selection's reads come back within the run's time budget", () => {
  it("a gate read that never comes back stands the slot down at 180 s: the end row written well inside maxDuration, no request", async () => {
    store.readControl.mockImplementationOnce(() => new Promise(() => undefined));
    const r = await cron();
    expect(r.body).toMatchObject({ pilot: "stood down", reason: "could not read the switch: the read took too long (past the run's 180 s time budget)", requested: 0 });
    expect(r.body.elapsedMs).toBe(180_000);
    expect(endOf()).toMatchObject({ status: "stood_down", requested: 0 });
    expect(calls).toHaveLength(0);
    expect(store.insertAttempt).not.toHaveBeenCalled();
  });

  it("a Beauty list read that never comes back does the same, after every gate has passed", async () => {
    store.getHistory.mockImplementationOnce(() => new Promise(() => undefined));
    const r = await cron();
    expect(r.body).toMatchObject({ pilot: "stood down", reason: "could not read the Beauty list: the read took too long (past the run's 180 s time budget)", pilotWeek: 1, cap: 5, requested: 0 });
    expect(r.body.elapsedMs).toBe(180_000);
    expect(endOf()).toMatchObject({ status: "stood_down", pilot_week: 1, week_cap: 5 });
    expect(calls).toHaveLength(0);
  });

  it("slow reads that do come back inside the budget leave the run as it was: the loop's own budget counts from the invocation's start", async () => {
    store.readPilotRuns.mockImplementationOnce(async () => {
      await new Promise((r) => setTimeout(r, 170_000));
      return db.runs.map((x) => ({ ...x }));
    });
    const r = await cron();
    // 170 s gone before the loop: requests at 170 s and 176 s (each check passes), then at 182 s the budget ends the run, "partial".
    expect(r.body).toMatchObject({ pilot: "partial", requested: 2, reason: "time budget: 2 of 5 requested" });
    expect(calls).toHaveLength(2);
  });
});
