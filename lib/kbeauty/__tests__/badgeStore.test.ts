import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { FetchedPage } from "../badge";
import { runSlot, type RunDeps, type SlotKey } from "../badgeRun";
import type { SelectedAsin } from "../badgeSelect";
import { claimRun, endRun, insertAttempt, putBadgeEvidence, putBadgeObs, readAllObs, readAllRuns, readAttempts, readControl, readHaltInputs, readPilotRuns, readRunsOn } from "../badgeStore.supabase";
import { ASIN, fetched, productPage } from "./badgeFixtures";

/**
 * The pilot's store (badgeStore.supabase.ts) against a server on 127.0.0.1 —
 * never Supabase, never Amazon (every socket is fenced to this machine,
 * test/setup/noNetwork.ts) — through the real supabase-js client.
 *
 * Final review round 1: supabase-js reports NO error for a 404 with an empty
 * body, a 404 whose body is a JSON array, or any 2xx with an empty body. The
 * store took each as a written row, so the run loop made its request with no
 * attempt row the database had accepted. Now an insert counts as written only
 * on PostgREST's own answer to it (HTTP 201), anything else is "not
 * confirmed" (no database code), and the run loop makes no request; a read of
 * the pilot's tables is taken only with its exact row count.
 */

type Answer = { status: number; body?: string; json?: unknown; headers?: Record<string, string> };
let answer: (method: string, url: string) => Answer = () => ({ status: 500 });
let seen: string[] = [];
let server: http.Server;
const saved = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };

beforeAll(async () => {
  server = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      seen.push(`${req.method} ${req.url}`);
      const a = answer(req.method ?? "", req.url ?? "");
      const body = a.json !== undefined ? JSON.stringify(a.json) : (a.body ?? "");
      res.writeHead(a.status, { ...(a.json !== undefined ? { "content-type": "application/json" } : {}), ...(a.headers ?? {}) });
      res.end(body);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  // Set before the store's first call: the client is made, once, from these.
  process.env.SUPABASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "local-test-not-a-key";
});
afterAll(async () => {
  for (const [k, v] of [["SUPABASE_URL", saved.url], ["SUPABASE_SERVICE_ROLE_KEY", saved.key]] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  await new Promise<void>((r) => server.close(() => r()));
});
beforeEach(() => {
  seen = [];
});

/** Answers PostgREST itself never gives to an insert or a counted select, but something in front of it could. */
const ODD: Record<string, Answer> = {
  "404, empty body": { status: 404 },
  "404, a JSON array": { status: 404, json: [] },
  "200, empty body": { status: 200 },
  "204, empty body": { status: 204 },
};

const KEY: SlotKey = { market: "US", date: "2026-11-04", isoWeek: "2026-W45", slot: "wed" };
const attempt = { marketplace: "US", run_date: "2026-11-04", iso_week: "2026-W45", seq: 1, asin: ASIN };
const runRow = { marketplace: "US", run_date: "2026-11-04", phase: "start" };
const selected = (n: number): SelectedAsin[] =>
  Array.from({ length: n }, (_, i) => ({ asin: `B0TESTUS0${i + 1}`, recordRank: i + 1, latestRank: i + 1, presence: 1, present: 30, reads: 30, top10Days: 30, windowTo: "2026-11-04", title: null }));

/** The run loop as the route wires it, with the real store and the request mocked (it is never sent). */
function deps(fetchPage: RunDeps["fetchPage"]): RunDeps {
  return {
    insertAttempt: (row) => insertAttempt({ ...row }),
    fetchPage,
    putObs: (row) => putBadgeObs({ ...row }),
    putEvidence: (path, html) => putBadgeEvidence(path, html),
    now: () => Date.now(),
    sleep: async () => undefined,
  };
}

describe("an insert is written only on PostgREST's 201", () => {
  it("201 with no body (return=minimal) is written, for each of the four inserts", async () => {
    answer = () => ({ status: 201 });
    for (const write of [insertAttempt(attempt), claimRun(runRow), putBadgeObs({ ...attempt }), endRun({ ...runRow, phase: "end" })]) expect(await write).toEqual({ ok: true });
    expect(seen).toEqual(["POST /rest/v1/kb_badge_attempt", "POST /rest/v1/kb_badge_run", "POST /rest/v1/kb_badge_obs", "POST /rest/v1/kb_badge_run"]);
  });

  for (const [what, a] of Object.entries(ODD))
    it(`${what}: not confirmed (no database code), for each of the four inserts`, async () => {
      answer = () => a;
      for (const write of [insertAttempt(attempt), claimRun(runRow), putBadgeObs({ ...attempt }), endRun({ ...runRow, phase: "end" })]) {
        const r = await write;
        expect(r.ok, what).toBe(false);
        expect(r).toMatchObject({ code: "", message: expect.stringContaining("unexpected answer (HTTP ") });
      }
    });

  it("the database's own refusal keeps its code (the attempt gate's P0001, a second claim's 23505)", async () => {
    answer = (_m, url) =>
      url.includes("kb_badge_attempt")
        ? { status: 400, json: { code: "P0001", message: "kb_badge: the pilot is switched off", details: null, hint: null } }
        : { status: 409, json: { code: "23505", message: "duplicate key value violates unique constraint", details: null, hint: null } };
    expect(await insertAttempt(attempt)).toEqual({ ok: false, code: "P0001", message: "kb_badge: the pilot is switched off" });
    expect(await claimRun(runRow)).toMatchObject({ ok: false, code: "23505" });
  });
});

describe("the run loop makes no request on an attempt the database never accepted", () => {
  for (const [what, a] of Object.entries(ODD))
    it(`every answer ${what}: no request, a stop (attempt_refused, "could not be confirmed"), nothing counted`, async () => {
      answer = () => a;
      const fetchPage = vi.fn(async (_m: string, asin: string): Promise<FetchedPage> => fetched(productPage({ asin }), { asin }));
      const out = await runSlot(KEY, selected(3), Date.now(), deps(fetchPage));
      expect(fetchPage).not.toHaveBeenCalled();
      expect(out).toMatchObject({ status: "stopped", stop_state: "attempt_refused", requested: 0, pages_ok: 0 });
      expect(out.reason).toContain("attempt 1 (B0TESTUS01) could not be confirmed (its row may exist); no request was made: unexpected answer (HTTP ");
      // One insert was tried, and nothing after it.
      expect(seen).toEqual(["POST /rest/v1/kb_badge_attempt"]);
    });

  it("an odd answer to the observation stops the run after its one request (no second request)", async () => {
    answer = (_m, url) => (url.includes("kb_badge_attempt") ? { status: 201 } : url.includes("kb_badge_obs") ? { status: 404 } : { status: 200, json: { Id: "x", Key: `kb-raw${url.split("/kb-raw")[1]}` } });
    const fetchPage = vi.fn(async (_m: string, asin: string): Promise<FetchedPage> => fetched(productPage({ asin }), { asin }));
    const out = await runSlot(KEY, selected(3), Date.now(), deps(fetchPage));
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(out).toMatchObject({ status: "stopped", stop_state: "store_write", requested: 1 });
  });

  it("with PostgREST's and Storage's own answers, each selected ASIN is asked once (the control)", async () => {
    answer = (m, url) => (url.startsWith("/rest/v1/") ? { status: 201 } : { status: 200, json: { Id: "x", Key: `kb-raw${url.split("/kb-raw")[1]}` } });
    const fetchPage = vi.fn(async (_m: string, asin: string): Promise<FetchedPage> => fetched(productPage({ asin }), { asin }));
    const out = await runSlot(KEY, selected(3), Date.now(), deps(fetchPage));
    expect(fetchPage.mock.calls.map((c) => c[1])).toEqual(["B0TESTUS01", "B0TESTUS02", "B0TESTUS03"]);
    expect(out).toMatchObject({ status: "completed", requested: 3, pages_ok: 3 });
  });
});

describe("an evidence upload is stored only when Storage names the key it stored", () => {
  it("a 2xx with no key, or an empty one, is not confirmed; Storage's own answer is", async () => {
    for (const a of [{ status: 200, json: {} }, { status: 200, json: [] }, { status: 200, json: { Key: "" } }] as Answer[]) {
      answer = () => a;
      expect(await putBadgeEvidence("badge/US/2026-11-04/01-B0TESTUS01.html.gz", "<html></html>")).toMatchObject({ ok: false, code: "" });
    }
    answer = () => ({ status: 200 });
    expect((await putBadgeEvidence("badge/US/2026-11-04/01-B0TESTUS01.html.gz", "<html></html>")).ok).toBe(false);
    answer = () => ({ status: 200, json: { Id: "x", Key: "kb-raw/badge/US/2026-11-04/01-B0TESTUS01.html.gz" } });
    expect(await putBadgeEvidence("badge/US/2026-11-04/01-B0TESTUS01.html.gz", "<html></html>")).toEqual({ ok: true });
  });
});

describe("a read of the pilot's tables is taken only with its exact row count", () => {
  const reads: [string, () => Promise<unknown>][] = [
    ["attempts", () => readAttempts()],
    ["run rows", () => readPilotRuns()],
    ["observations and mornings", () => readHaltInputs(["2026-11-04"])],
    ["the report's observations", () => readAllObs()],
    ["the report's run rows", () => readAllRuns()],
    ["the report's kb_run rows", () => readRunsOn(["US"], ["2026-11-05"])],
  ];

  it("an empty table, as PostgREST answers it (Content-Range */0), is no rows", async () => {
    answer = () => ({ status: 200, json: [], headers: { "content-range": "*/0" } });
    for (const [what, read] of reads) {
      const got = await read();
      expect(Array.isArray(got) ? got : Object.values(got as object).flat(), what).toEqual([]);
    }
  });

  for (const [what, a] of Object.entries(ODD))
    it(`${what}: thrown, never read as no rows`, async () => {
      answer = () => a;
      for (const [name, read] of reads) await expect(read(), name).rejects.toThrow(/unexpected answer \(HTTP \d+, no row count\)/);
    });

  it("the switch's read throws on an answer without its row (it never needed the count)", async () => {
    for (const a of Object.values(ODD)) {
      answer = () => a;
      await expect(readControl()).rejects.toThrow("kb_badge_control has no row 1");
    }
  });
});
