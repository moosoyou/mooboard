import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { classifyResponse, isoWeek, type BadgeMarket, type Classified, type FetchedPage } from "../badge";
import { BADGE_RAMP } from "../badgeGate";
import { attemptRow, endRow, obsRow, runSlot, startRow, type EndFields, type RunDeps, type SlotKey, type StopState } from "../badgeRun";
import type { SelectedAsin } from "../badgeSelect";
import { BOT_CHECK_FIXTURES, botCheckFixture, fetched, productPage } from "./badgeFixtures";

/**
 * B10 — the owner SQL (scripts/kbeauty-badge-pilot.sql), loaded whole into an
 * in-process Postgres (PGlite) with stub roles and a stub storage.buckets,
 * then every row the classifier and the run loop can write inserted as
 * service_role through the app's own row builders: each must be accepted, and
 * every forbidden one refused. No Supabase database is touched. B11's SQL half
 * (the ISO week) is here too.
 */

const SQL = fs.readFileSync(path.resolve(__dirname, "../../../scripts/kbeauty-badge-pilot.sql"), "utf8");
const STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema storage;
  create table storage.buckets (id text primary key, public boolean not null default false);
  insert into storage.buckets (id, public) values ('kb-raw', false);
`;
const T = { run: "public.kb_badge_run", attempt: "public.kb_badge_attempt", obs: "public.kb_badge_obs", control: "public.kb_badge_control" };

type Db = PGlite;
async function load(): Promise<{ db: Db; final: Record<string, unknown> }> {
  const db = new PGlite();
  await db.exec(STUBS);
  const res = await db.exec(SQL);
  return { db, final: res.at(-1)!.rows[0] as Record<string, unknown> };
}
/** The database's clock, fixed (as postgres): kb_badge_clock() is the one function the gate reads the time from. */
async function clock(db: Db, at: string) {
  await db.exec(`create or replace function public.kb_badge_clock() returns timestamptz language sql stable set search_path = '' as $$ select timestamptz '${at}' $$;`);
}
async function switchOn(db: Db, on = true) {
  await db.exec(`update public.kb_badge_control set enabled = ${on} where id = 1`);
}
/** PGlite's now() moves in milliseconds: wait one out, so a row written next is stamped after the switch's last change. */
const tick = () => new Promise((r) => setTimeout(r, 3));

type Result = { ok: true } | { ok: false; code: string; message: string };
/** One statement as a role, back as the owner after. */
async function as(db: Db, role: string, sql: string, params: unknown[] = []): Promise<Result & { rows?: unknown[] }> {
  await db.exec(`set role ${role}`);
  try {
    const r = await db.query(sql, params);
    return { ok: true, rows: r.rows };
  } catch (e) {
    const err = e as { code?: string; message: string };
    return { ok: false, code: err.code ?? "", message: err.message };
  } finally {
    await db.exec("reset role");
  }
}
/** INSERT one row object as service_role, as the app would send it (objects as jsonb). */
function insert(db: Db, table: string, row: Record<string, unknown>) {
  const cols = Object.keys(row);
  const vals = cols.map((c, i) => (row[c] != null && typeof row[c] === "object" ? `$${i + 1}::jsonb` : `$${i + 1}`));
  const params = cols.map((c) => (row[c] != null && typeof row[c] === "object" ? JSON.stringify(row[c]) : row[c]));
  return as(db, "service_role", `insert into ${table} (${cols.join(", ")}) values (${vals.join(", ")})`, params);
}
const accepted = (r: Result, what: string) => expect(r.ok ? "accepted" : `${r.code}: ${r.message}`, what).toBe("accepted");
const refused = (r: Result, what: string, pattern?: RegExp) => {
  expect(r.ok, what).toBe(false);
  if (pattern && !r.ok) expect(r.message, what).toMatch(pattern);
};

/* ── Every response shape the classifier produces ────────────────────── */

const US_ASIN = "B0TESTUS01";
function shapes(): { name: string; market: BadgeMarket; page: FetchedPage }[] {
  const out: { name: string; market: BadgeMarket; page: FetchedPage }[] = [];
  const us = (name: string, page: FetchedPage) => out.push({ name, market: "US", page });
  const req = `https://www.amazon.com/dp/${US_ASIN}`;
  us("1 error, no response", { requestUrl: req, failed: "error", failedDetail: "TypeError" });
  us("2 timeout, no response", { requestUrl: req, failed: "timeout" });
  us("3 waf 202", fetched("", { status: 202, headers: { "x-amzn-waf-action": "challenge" } }));
  us("3 waf 405", fetched("", { status: 405, headers: { "x-amzn-waf-action": "captcha" } }));
  us("3 waf header on a 200 product page", fetched(productPage(), { headers: { "x-amzn-waf-action": "challenge" } }));
  for (const s of [301, 302, 303, 307, 308]) us(`4 redirect ${s}`, fetched(undefined, { status: s, headers: { location: "/Slug/dp/B0TESTUS01?th=1" } }));
  us("4 redirect, no Location", fetched(undefined, { status: 302, headers: {} }));
  us("5 body failed (error) on a 200", fetched(undefined, { status: 200, bodyFailed: "error" }));
  us("5 body failed (timeout) on a 503", fetched(undefined, { status: 503, bodyFailed: "timeout" }));
  for (const name of BOT_CHECK_FIXTURES) {
    us(`6 bot check ${name} as 503`, fetched(botCheckFixture(name), { status: 503 }));
    us(`11 bot check ${name} as 200`, fetched(botCheckFixture(name)));
  }
  us("6 bot check on a 404", fetched("<form action='/errors/validateCaptcha'>", { status: 404 }));
  for (const s of [403, 429, 503]) us(`7 refusal ${s}`, fetched("Service Unavailable", { status: s }));
  us("8 not found", fetched("Not Found", { status: 404 }));
  for (const s of [400, 401, 410, 500, 502, 504]) us(`9 error ${s}`, fetched("x", { status: s }));
  us("10 off site", fetched(productPage(), { url: "https://smile.amazon.com/dp/B0TESTUS01" }));
  us("12 short page, no title", fetched(productPage({ title: false })));
  us("12 short page, empty", fetched(""));
  us("13 short page, no served ASIN", fetched(productPage({ buyBox: null, canonical: null })));
  us("13 bot check, title and marker but no served ASIN", fetched(productPage({ buyBox: null, canonical: null, scriptMarker: true })));
  us("14 other ASIN, shown", fetched(productPage({ buyBox: "B0OTHERVAR", canonical: "B0OTHERVAR" })));
  us("14 other ASIN, canonical only, unparsed", fetched(productPage({ buyBox: null, canonical: "B0OTHERVAR" })));
  us("15 product shown", fetched(productPage()));
  us("15 product shown, 2xx not 200", fetched(productPage(), { status: 203 }));
  us("15 product shown with a script marker", fetched(productPage({ scriptMarker: true })));
  us("15 product absent", fetched(productPage({ badge: null, carousel: true })));
  us("15 product unparsed, no anchor", fetched(productPage({ badge: null, ratings: false })));
  us("15 product unparsed, canonical differs", fetched(productPage({ canonical: "B0CANONIC1" })));
  us("15 product unparsed, canonical only", fetched(productPage({ buyBox: null })));
  us("15 product shown, no canonical link", fetched(productPage({ canonical: null })));
  us("15 product 100K+", fetched(productPage({ badge: `<span>100K+ bought in past month</span>` })));
  out.push({ name: "15 JP product 2万", market: "JP", page: fetched(productPage({ market: "JP", badge: "<span>過去1か月で2万点以上購入されました</span>" }), { market: "JP" }) });
  out.push({ name: "15 JP product absent", market: "JP", page: fetched(productPage({ market: "JP", badge: null }), { market: "JP" }) });
  return out;
}

const pick = (market: BadgeMarket, seq: number): SelectedAsin => ({
  asin: market === "US" ? US_ASIN.replace("01", String(seq).padStart(2, "0")) : `B0TESTJP${String(seq).padStart(2, "0")}`,
  recordRank: seq,
  latestRank: 1 + ((seq * 7) % 100),
  presence: 0.8 + ((seq % 7) * 0.2) / 7,
  present: 24 + (seq % 7),
  reads: 30,
  top10Days: Math.min(30, seq),
  windowTo: "",
  title: null,
});

/** The pilot's four weeks, Wednesdays (W48 is the blackout). */
const WEEKS = ["2026-11-04", "2026-11-11", "2026-11-18", "2026-12-02"];
const key = (market: BadgeMarket, date: string): SlotKey => ({ market, date, isoWeek: isoWeek(date), slot: new Date(`${date}T00:00:00Z`).getUTCDay() === 3 ? "wed" : "sat" });

describe("B10 — the owner SQL loads, and its final check says what its comment says", () => {
  let db: Db;
  let final: Record<string, unknown>;
  beforeAll(async () => {
    ({ db, final } = await load());
  });

  it("returns the FINAL CHECK row its comment expects", () => {
    const block = SQL.slice(SQL.indexOf("-- FINAL CHECK"), SQL.indexOf("-- has_table_privilege with several"));
    const expected = Object.fromEntries(
      [...block.matchAll(/^--\s{3}(\w+)\s+(\S+)/gm)].map(([, k, v]) => [k, v === "true" ? true : v === "false" ? false : Number(v)]),
    );
    expect(Object.keys(expected)).toHaveLength(17);
    expect(final).toEqual(expected);
    expect(final).toMatchObject({ tables_present: 4, named_rules: 41, pilot_switched_on: false, evidence_bucket_private: true });
  });

  it("a second load changes nothing and returns the same row — and never switches a pilot that is on back off", async () => {
    const again = await db.exec(SQL);
    expect(again.at(-1)!.rows[0]).toEqual(final);
    await switchOn(db);
    const on = await db.exec(SQL);
    expect(on.at(-1)!.rows[0]).toEqual({ ...final, pilot_switched_on: true });
  });

  it("v3.1 run over v3 (the two rules without `is true`) upgrades in place and returns the same row", async () => {
    const v3 = SQL.replace(/check \(\(\n    \(pilot_week is null/, "check (\n    (pilot_week is null")
      .replace("and selected <= week_cap and requested <= week_cap)) is true);", "and selected <= week_cap and requested <= week_cap));")
      .replace(/check \(\(\n    \(badge_state = 'shown'/, "check (\n    (badge_state = 'shown'")
      .replace("and badge_floor is null)) is true),", "and badge_floor is null)),");
    expect(v3).not.toBe(SQL);
    expect(v3).not.toMatch(/\) is true\);\n|badge_floor is null\)\) is true/);
    const old = new PGlite();
    await old.exec(STUBS);
    await old.exec(v3);
    const leaky = await as(old, "service_role", `insert into ${T.run} (marketplace, run_date, phase, iso_week, slot, status, selected, requested) values ('US', '2026-10-07', 'end', '2026-W41', 'wed', 'completed', 5, 5)`);
    expect(leaky.ok).toBe(true);
    await old.exec("delete from public.kb_badge_run");
    const up = await old.exec(SQL);
    expect(up.at(-1)!.rows[0]).toEqual({ ...final, pilot_switched_on: false });
    refused(await as(old, "service_role", `insert into ${T.run} (marketplace, run_date, phase, iso_week, slot, status, selected, requested) values ('US', '2026-10-07', 'end', '2026-W41', 'wed', 'completed', 5, 5)`), "after the upgrade", /kb_badge_run_ramp/);
  });

  it("the switch stamps its own time on every update", async () => {
    const before = (await db.query<{ updated_at: Date }>("select updated_at from public.kb_badge_control where id = 1")).rows[0].updated_at;
    await new Promise((r) => setTimeout(r, 5));
    await switchOn(db, false);
    const after = (await db.query<{ updated_at: Date; enabled: boolean }>("select updated_at, enabled from public.kb_badge_control where id = 1")).rows[0];
    expect(after.enabled).toBe(false);
    expect(after.updated_at.getTime()).toBeGreaterThan(before.getTime());
  });
}, 60_000);

describe("B10 — every row the app writes is accepted", () => {
  let db: Db;
  beforeAll(async () => {
    ({ db } = await load());
    await switchOn(db);
  }, 60_000);

  it("attempts at seq 1–5 in pilot week 1, 1–10 in week 2, 1–20 in weeks 3 and 4, both markets; every response shape's observation; their start and end rows", async () => {
    const all = shapes();
    const queue = { US: all.filter((x) => x.market === "US"), JP: all.filter((x) => x.market === "JP") };
    const seen = new Set<string>();
    for (const [w, date] of WEEKS.entries()) {
      await clock(db, `${date} 10:05:00+00`);
      for (const market of ["US", "JP"] as const) {
        const k = key(market, date);
        accepted(await insert(db, T.run, { ...startRow(k, "icn1") }), `start ${market} ${date}`);
        const cap = BADGE_RAMP[w];
        for (let seq = 1; seq <= cap; seq++) {
          const a = pick(market, seq);
          accepted(await insert(db, T.attempt, { ...attemptRow(k, seq, a.asin) }), `attempt ${market} ${date} #${seq}`);
          // Each shape once, in its own market; the rest product pages.
          const shape = queue[market].shift();
          const s = shape ?? { name: "product", market, page: fetched(productPage({ market, asin: a.asin }), { market, asin: a.asin }) };
          const page = { ...s.page, requestUrl: s.page.requestUrl.replace(/[A-Z0-9]{10}$/, a.asin), ...(s.page.url ? { url: s.page.url.replace(/[A-Z0-9]{10}$/, a.asin) } : {}) };
          const body = page.body?.replaceAll(US_ASIN, a.asin).replaceAll("B0TESTJP01", a.asin);
          const c: Classified = classifyResponse({ ...page, ...(body != null ? { body } : {}) }, market, a.asin);
          seen.add(`${c.page_state}|${c.http_status ?? "null"}|${c.badge_state ?? "-"}|${c.bot_marker ?? "-"}|${c.served_from ?? "-"}`);
          const row = obsRow(k, seq, { ...a, windowTo: date }, `${date}T10:05:0${seq % 10}Z`, c, `badge/${market}/${date}/${String(seq).padStart(2, "0")}-${a.asin}${c.page_state === "product" || c.page_state === "other_asin" ? "" : ".failed"}.html.gz`);
          accepted(await insert(db, T.obs, { ...row }), `obs ${s.name}`);
          // A stop halts every later attempt (v3.2) until the switch row changes: the owner reviews it and switches on again.
          if (c.page_state !== "product" && c.page_state !== "other_asin") await switchOn(db);
        }
        const end = endRow(k, "icn1", { status: "completed", selected: cap, requested: cap, pages_ok: cap, badges_shown: 0, pilotWeek: w + 1, cap, gate: { mode: "own_7_days" }, selection: { node: "beauty", window: { from: "2026-10-06", to: date }, reads: 30, minReads: 14, available: 20, availableAsins: [], cap } });
        accepted(await insert(db, T.run, { ...end }), `end ${market} ${date}`);
      }
    }
    expect(queue.US.length + queue.JP.length).toBe(0);
    // Every page state appears among the shapes.
    expect(new Set([...seen].map((s) => s.split("|")[0]))).toEqual(new Set(["product", "other_asin", "redirect", "bot_check", "http_refusal", "not_found", "short_page", "timeout", "error", "off_site"]));
    const counts = (await db.query<{ n: number }>(`select count(*)::int as n from ${T.attempt}`)).rows[0].n;
    expect(counts).toBe(2 * (5 + 10 + 20 + 20));
  });

  it("every end row the gates and the loop write: each stand-down, completed, partial, stopped with each stop state", async () => {
    // Wednesdays and Saturdays of 2026 before the pilot (no attempt trigger on run rows): one (market, date) per row.
    const days: string[] = [];
    for (let t = Date.parse("2026-01-03T00:00:00Z"); days.length < 120; t += 86_400_000) {
      const d = new Date(t);
      if (d.getUTCDay() === 3 || d.getUTCDay() === 6) days.push(d.toISOString().slice(0, 10));
    }
    const ends: [string, EndFields][] = [
      ["switched off", { status: "stood_down", reason: "switched off", gate: { mode: "own_7_days", control: { enabled: false, updated_at: "2026-10-30T00:00:00Z" } } }],
      ["halted", { status: "stood_down", reason: "halted: the US run of 2026-11-04 stopped (bot_check) on 2026-11-04; review, then switch on again", gate: { mode: "own_7_days", halt: { kind: "h2", at: "2026-11-04T10:05:00.000Z", date: "2026-11-04", text: "x" } } }],
      ["pilot over", { status: "stood_down", reason: "pilot over" }],
      ["unreadable", { status: "stood_down", reason: "could not read attempts: timeout" }],
      ["unexpected", { status: "stood_down", reason: "could not evaluate the gates: TypeError", gate: null }],
      ...(["read this week", "stopped this week", "no stood-down Wednesday this week", "Amazon refused US in the last 7 days (bot check on beauty/face, 2026-10-15)", "Amazon refused JP today (bot check)", "today's 07:00 KST US beauty rows are missing", "could not read the Beauty list: timeout", "Beauty not read today", "too few reads: 9 reads in the 30 days (at least 10)", "the 30 days include a break on 2026-10-21", "no stayers on today's read"].map(
        (reason, i) => [reason, { status: "stood_down", reason, pilotWeek: 1 + (i % 4), cap: [5, 10, 20, 20][i % 4], gate: { mode: "own_7_days" }, selection: i > 7 ? { node: "beauty", window: { from: "2026-09-22", to: "2026-10-21" }, reads: 9, minReads: 10, cap: 5 } : null } as EndFields] as [string, EndFields],
      )),
      ["completed", { status: "completed", selected: 20, requested: 20, pages_ok: 20, badges_shown: 14, pilotWeek: 3, cap: 20 }],
      ["completed, a frozen cap", { status: "completed", selected: 10, requested: 10, pages_ok: 10, badges_shown: 4, pilotWeek: 4, cap: 10 }],
      ["completed, fewer stayers than the cap", { status: "completed", selected: 3, requested: 3, pages_ok: 3, badges_shown: 0, pilotWeek: 2, cap: 10 }],
      ["partial", { status: "partial", reason: "time budget: 4 of 20 requested", selected: 20, requested: 4, pages_ok: 4, badges_shown: 2, evidence_missing: 1, pilotWeek: 3, cap: 20 }],
      ...(["redirect", "bot_check", "http_refusal", "not_found", "short_page", "timeout", "error", "off_site", "store_write"] as StopState[]).map(
        (s) => [`stopped ${s}`, { status: "stopped", stop_state: s, reason: `${s} on request 3 (B0TESTUS03)`, selected: 5, requested: 3, pages_ok: 2, badges_shown: 1, evidence_missing: s === "store_write" ? 0 : 1, pilotWeek: 1, cap: 5 }] as [string, EndFields],
      ),
      ["stopped attempt_refused at request 1", { status: "stopped", stop_state: "attempt_refused", reason: "attempt 1 (B0TESTUS01) refused: kb_badge: switched off", selected: 5, requested: 0, pilotWeek: 1, cap: 5 }],
      ["stopped attempt_refused mid-run", { status: "stopped", stop_state: "attempt_refused", reason: "attempt 3 refused", selected: 10, requested: 2, pages_ok: 2, pilotWeek: 2, cap: 10 }],
      ["stopped, the loop failed", { status: "stopped", stop_state: "error", reason: "the run loop failed unexpectedly", selected: 5, pilotWeek: 1, cap: 5 }],
    ];
    let i = 0;
    for (const [name, f] of ends) {
      for (const market of ["US", "JP"] as const) {
        const k = key(market, days[i]);
        accepted(await insert(db, T.run, { ...startRow(k, null) }), `start for ${name}`);
        accepted(await insert(db, T.run, { ...endRow(k, market === "US" ? "icn1" : null, f) }), `${market}: ${name}`);
      }
      i++;
    }
  });

  it("the real run loop's rows, written straight into it: completed, each stop, a refused attempt", async () => {
    const date = "2026-12-05"; // the Saturday of week 4 for JP only (the US used its Wednesday)
    await clock(db, `${date} 10:35:00+00`);
    const k = key("JP", date);
    // JP ran on 2 Dec this week, so a second day is refused by the database: the loop stops, attempt_refused, with no request.
    let requests = 0;
    const deps = (answer: (asin: string) => FetchedPage): RunDeps => ({
      insertAttempt: (row) => insert(db, T.attempt, { ...row }),
      fetchPage: async (_m, asin) => {
        requests++;
        return answer(asin);
      },
      putObs: (row) => insert(db, T.obs, { ...row }),
      putEvidence: async () => ({ ok: true }),
      now: () => Date.parse(`${date}T10:35:00Z`),
      sleep: async () => undefined,
    });
    const sel = [1, 2, 3].map((n) => ({ ...pick("JP", 30 + n), recordRank: n, windowTo: date }));
    accepted(await insert(db, T.run, { ...startRow(k, null) }), "start");
    const out = await runSlot(k, sel, Date.parse(`${date}T10:35:00Z`), deps((asin) => fetched(productPage({ market: "JP", asin }), { market: "JP", asin })));
    expect(out).toMatchObject({ status: "stopped", stop_state: "attempt_refused", requested: 0 });
    expect(out.reason).toContain("JP already ran on another day of 2026-W49");
    expect(requests).toBe(0);
    accepted(await insert(db, T.run, { ...endRow(k, null, { status: out.status, stop_state: out.stop_state, reason: out.reason, selected: 3, requested: out.requested, pilotWeek: 4, cap: 20 }) }), "end attempt_refused");
  });
}, 120_000);

describe("B10 — the real run loop writing into the owner SQL", () => {
  let db: Db;
  beforeAll(async () => {
    ({ db } = await load());
    await switchOn(db);
    await tick();
  }, 60_000);

  function deps(date: string, answer: (asin: string, n: number) => FetchedPage, opts: { failObs?: number } = {}) {
    const requests: string[] = [];
    let obs = 0;
    const d: RunDeps = {
      insertAttempt: (row) => insert(db, T.attempt, { ...row }),
      fetchPage: async (_m, asin) => {
        requests.push(asin);
        return answer(asin, requests.length);
      },
      putObs: async (row) => (++obs === opts.failObs ? { ok: false, message: "simulated" } : insert(db, T.obs, { ...row })),
      putEvidence: async () => ({ ok: true }),
      now: () => Date.parse(`${date}T10:05:00Z`),
      sleep: async () => undefined,
    };
    return { d, requests };
  }
  const sel = (market: BadgeMarket, n: number, date: string) => Array.from({ length: n }, (_, i) => ({ ...pick(market, i + 1), windowTo: date }));
  async function slot(market: BadgeMarket, date: string, cap: number, week: number, answer: (asin: string, n: number) => FetchedPage, opts: { failObs?: number } = {}) {
    await clock(db, `${date} 10:${market === "US" ? "05" : "35"}:00+00`);
    const k = key(market, date);
    accepted(await insert(db, T.run, { ...startRow(k, "icn1") }), `start ${market} ${date}`);
    const { d, requests } = deps(date, answer, opts);
    const chosen = sel(market, cap, date);
    const out = await runSlot(k, chosen, Date.parse(`${date}T10:05:00Z`), d);
    accepted(
      await insert(db, T.run, { ...endRow(k, "icn1", { status: out.status, stop_state: out.stop_state, reason: out.reason, selected: chosen.length, requested: out.requested, pages_ok: out.pages_ok, badges_shown: out.badges_shown, evidence_missing: out.evidence_missing, pilotWeek: week, cap }) }),
      `end ${market} ${date} (${out.status})`,
    );
    return { out, requests };
  }
  const page = (market: BadgeMarket, asin: string, o: Parameters<typeof productPage>[0] = {}) => fetched(productPage({ market, asin, ...o }), { market, asin });

  it("a completed week, a stop on a bot check, the next week halted until the switch-on, a refused observation, a second day refused, and the switch off mid-run", async () => {
    const jp = await slot("JP", "2026-11-04", 5, 1, (asin) => page("JP", asin));
    expect(jp.out).toMatchObject({ status: "completed", requested: 5, pages_ok: 5, badges_shown: 5 });
    const us = await slot("US", "2026-11-04", 5, 1, (asin, n) =>
      n === 1 ? page("US", asin) : n === 2 ? page("US", asin, { buyBox: "B0OTHERVAR", canonical: "B0OTHERVAR" }) : n === 3 ? page("US", asin, { badge: null }) : fetched(botCheckFixture("JP-face-2026-10-06-p1"), { status: 503, asin }),
    );
    expect(us.out).toMatchObject({ status: "stopped", stop_state: "bot_check", requested: 4, pages_ok: 3, badges_shown: 2 });
    expect(us.requests).toHaveLength(4);
    // Until the owner reviews the stop, the database refuses the next week's first attempt (v3.2); then switches on again.
    const halted = await slot("US", "2026-11-11", 10, 2, (asin) => page("US", asin));
    expect(halted.out).toMatchObject({ status: "stopped", stop_state: "attempt_refused", requested: 0 });
    expect(halted.out.reason).toContain("kb_badge: halted");
    expect(halted.requests).toHaveLength(0);
    await switchOn(db);
    const w46 = await slot("JP", "2026-11-11", 10, 2, (asin) => page("JP", asin), { failObs: 2 });
    expect(w46.out).toMatchObject({ status: "stopped", stop_state: "store_write", requested: 2 });
    expect(w46.requests).toHaveLength(2);
    await switchOn(db);
    // A second run day in a week is refused before any request: Japan ran on Wednesday.
    const sat = await slot("JP", "2026-11-14", 10, 2, (asin) => page("JP", asin));
    expect(sat.out).toMatchObject({ status: "stopped", stop_state: "attempt_refused", requested: 0 });
    expect(sat.out.reason).toContain("kb_badge: JP already ran on another day of 2026-W46");
    expect(sat.requests).toHaveLength(0);
    await switchOn(db);
    // The switch off after the US slot's third request (week 3): the fourth attempt is refused by the database itself.
    const mid = await slot("US", "2026-11-18", 20, 3, (asin, n) => {
      if (n === 3) void switchOn(db, false);
      return page("US", asin);
    });
    expect(mid.out).toMatchObject({ status: "stopped", stop_state: "attempt_refused", requested: 3 });
    expect(mid.out.reason).toContain("kb_badge: switched off");
    const rows = await db.query<{ status: string; stop_state: string | null; n: number }>(`select status, stop_state, count(*)::int as n from ${T.run} where phase = 'end' group by 1, 2 order by 1, 2`);
    expect(rows.rows).toEqual([
      { status: "completed", stop_state: null, n: 1 },
      { status: "stopped", stop_state: "attempt_refused", n: 3 },
      { status: "stopped", stop_state: "bot_check", n: 1 },
      { status: "stopped", stop_state: "store_write", n: 1 },
    ]);
  });

  it("v3.2: a stop in one market refuses the other market's next attempt, and a run already in progress, until the switch row changes (any change)", async () => {
    // A fresh database: week 1, both markets on Wed 4 Nov.
    const { db: d2 } = await load();
    await switchOn(d2);
    const ins = (table: string, row: Record<string, unknown>) => insert(d2, table, row);
    const usKey = key("US", "2026-11-04");
    const jpKey = key("JP", "2026-11-04");
    const a = (k: SlotKey, seq: number) => ({ ...attemptRow(k, seq, `B0HALT${k.market}${String(seq).padStart(2, "0")}`) });
    await clock(d2, "2026-11-04 10:05:00+00");
    accepted(await ins(T.attempt, a(usKey, 1)), "US #1");
    // The JP run is in progress (its first request made) when the US meets a bot check.
    await clock(d2, "2026-11-04 10:05:30+00");
    accepted(await ins(T.attempt, a(jpKey, 1)), "JP #1, in progress");
    const asin = `B0HALTUS01`;
    const bot = classifyResponse(fetched(botCheckFixture("JP-face-2026-10-06-p1"), { status: 503, asin }), "US", asin);
    await tick();
    accepted(await ins(T.obs, { ...obsRow(usKey, 1, { ...pick("US", 1), asin, windowTo: "2026-11-04" }, "2026-11-04T10:05:01Z", bot, null) }), "the US bot check");
    // The JP run's next request is refused at once — and the US run's own next one.
    refused(await ins(T.attempt, a(jpKey, 2)), "JP #2 after the US stop", /kb_badge: halted/);
    refused(await ins(T.attempt, a(usKey, 2)), "US #2 after its own stop", /kb_badge: halted/);
    // Any update of the switch's row lifts it — a note edit included (the SQL header says so; change the row only to resume).
    await d2.exec(`update public.kb_badge_control set note = 'reviewed' where id = 1`);
    accepted(await ins(T.attempt, a(jpKey, 2)), "JP #2 after the note edit");
    // A stopped end row halts too; the switch-on statement resumes.
    await tick();
    accepted(await ins(T.run, { ...startRow(usKey, null) }), "US start");
    accepted(await ins(T.run, { ...endRow(usKey, null, { status: "stopped", stop_state: "bot_check", reason: "bot check on request 1", selected: 5, requested: 1, pilotWeek: 1, cap: 5 }) }), "US end, stopped");
    refused(await ins(T.attempt, a(jpKey, 3)), "JP #3 after the stopped end row", /kb_badge: halted/);
    await switchOn(d2);
    accepted(await ins(T.attempt, a(jpKey, 3)), "JP #3 after the switch-on");
    // A run that lost an evidence page halts the next attempt as well.
    await tick();
    accepted(await ins(T.run, { ...startRow(jpKey, null) }), "JP start");
    accepted(await ins(T.run, { ...endRow(jpKey, null, { status: "completed", selected: 3, requested: 3, pages_ok: 3, evidence_missing: 1, pilotWeek: 1, cap: 5 }) }), "JP end, an evidence page lost");
    refused(await ins(T.attempt, a(jpKey, 4)), "after a lost evidence page", /kb_badge: halted/);
    await switchOn(d2);
    accepted(await ins(T.attempt, a(jpKey, 4)), "after the switch-on");
  });

  it("v3.2 run over v3.1 (no halt in the attempt gate) upgrades in place and returns the same row", async () => {
    const start = SQL.indexOf("  -- v3.2: halted until the owner reviews.");
    const end = SQL.indexOf("  new.attempted_at := v_now;");
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const v31 = SQL.slice(0, start) + SQL.slice(end);
    const old = new PGlite();
    await old.exec(STUBS);
    const before = await old.exec(v31);
    const up = await old.exec(SQL);
    expect(up.at(-1)!.rows[0]).toEqual(before.at(-1)!.rows[0]);
    const src = (await old.query<{ src: string }>("select prosrc as src from pg_proc where proname = 'kb_badge_attempt_gate'")).rows[0].src;
    expect(src).toContain("kb_badge: halted");
  });
}, 120_000);

describe("B10 — the database refuses what the pilot must never write", () => {
  let db: Db;
  beforeAll(async () => {
    ({ db } = await load());
  }, 60_000);
  const a = (date: string, seq: number, market = "US") => ({ ...attemptRow(key(market as BadgeMarket, date), seq, `B0REFUSE${String(seq).padStart(2, "0")}`) });

  it("an attempt with the switch off; outside 10:00–11:29 UTC; on a date other than the Seoul date", async () => {
    await clock(db, "2026-11-04 10:05:00+00");
    refused(await insert(db, T.attempt, a("2026-11-04", 1)), "switch off", /switched off/);
    await switchOn(db);
    await clock(db, "2026-11-04 09:59:59+00");
    refused(await insert(db, T.attempt, a("2026-11-04", 1)), "09:59 UTC", /outside the slot hours/);
    await clock(db, "2026-11-04 11:30:00+00");
    refused(await insert(db, T.attempt, a("2026-11-04", 1)), "11:30 UTC", /outside the slot hours/);
    await clock(db, "2026-11-04 10:05:00+00");
    refused(await insert(db, T.attempt, a("2026-11-07", 1)), "not today", /is not today's Seoul date/);
    // 07:30 KST on a Wednesday is still Tuesday in UTC and outside the hours.
    await clock(db, "2026-11-03 22:30:00+00");
    refused(await insert(db, T.attempt, a("2026-11-04", 1)), "07:30 KST", /outside the slot hours/);
  });

  it("seq 6 in pilot week 1; a second run day for one market in a week; a 21st attempt in a week; a fifth pilot week", async () => {
    await clock(db, "2026-11-04 10:05:00+00");
    for (let s = 1; s <= 5; s++) accepted(await insert(db, T.attempt, a("2026-11-04", s)), `W45 #${s}`);
    refused(await insert(db, T.attempt, a("2026-11-04", 6)), "seq 6 in week 1", /over pilot week 1's cap of 5/);
    await clock(db, "2026-11-07 10:05:00+00");
    refused(await insert(db, T.attempt, a("2026-11-07", 1)), "Saturday after a Wednesday run", /already ran on another day of 2026-W45/);
    // The other market may still run its own day.
    accepted(await insert(db, T.attempt, a("2026-11-07", 1, "JP")), "JP's Saturday");
    // Week 2 (cap 10), week 3 (cap 20; a 21st refused), week 4, then a fifth week refused.
    await clock(db, "2026-11-11 10:05:00+00");
    for (let s = 1; s <= 10; s++) accepted(await insert(db, T.attempt, a("2026-11-11", s)), `W46 #${s}`);
    refused(await insert(db, T.attempt, a("2026-11-11", 11)), "seq 11 in week 2", /cap of 10/);
    await clock(db, "2026-11-18 10:05:00+00");
    for (let s = 1; s <= 20; s++) accepted(await insert(db, T.attempt, a("2026-11-18", s)), `W47 #${s}`);
    refused(await insert(db, T.attempt, a("2026-11-18", 21)), "a 21st attempt", /cap of 20|kb_badge_attempt_seq/);
    // The blackout: no row may be dated in it at all.
    await clock(db, "2026-11-25 10:05:00+00");
    refused(await insert(db, T.attempt, a("2026-11-25", 1)), "blackout", /kb_badge_attempt_calendar/);
    await clock(db, "2026-12-02 10:05:00+00");
    accepted(await insert(db, T.attempt, a("2026-12-02", 1)), "W49 #1 (pilot week 4)");
    await clock(db, "2026-12-09 10:05:00+00");
    refused(await insert(db, T.attempt, a("2026-12-09", 1)), "a fifth pilot week", /pilot over/);
    refused(await insert(db, T.attempt, a("2026-12-09", 1, "JP")), "a fifth pilot week, JP", /pilot over/);
  });

  it("an observation with no attempt; 'shown' from the canonical link; a bot check with no marker; 'waf' on a product page", async () => {
    const k = key("US", "2026-11-04");
    const sel = { ...pick("US", 1), asin: "B0REFUSE01", windowTo: "2026-11-04" };
    const productFor = (asin: string) => classifyResponse(fetched(productPage({ asin }), { asin }), "US", asin);
    const product = productFor("B0REFUSE01");
    expect(product).toMatchObject({ page_state: "product", badge_state: "shown" });
    const row = (c: Classified, seq = 1, asin = "B0REFUSE01") => ({ ...obsRow(k, seq, { ...sel, asin }, "2026-11-04T10:05:01Z", c, null) });
    refused(await insert(db, T.obs, row(productFor("B0NOATTEMP"), 9, "B0NOATTEMP")), "no attempt", /kb_badge_obs_attempt/);
    refused(await insert(db, T.obs, row({ ...product, served_from: "canonical" })), "shown from canonical", /kb_badge_obs_shown_variation/);
    refused(await insert(db, T.obs, row({ ...product, page_state: "bot_check", bot_marker: null, badge_state: null, badge_text: null, badge_floor: null })), "bot check without marker", /kb_badge_obs_marker/);
    refused(await insert(db, T.obs, row({ ...product, bot_marker: "waf" })), "waf on product", /kb_badge_obs_marker/);
    refused(await insert(db, T.obs, row({ ...product, badge_floor: 0 })), "a floor under 1", /kb_badge_obs_floor/);
    refused(await insert(db, T.obs, row({ ...product, page_state: "timeout", http_status: 504, badge_state: null, badge_text: null, badge_floor: null, served_asin: null, served_from: null })), "timeout with a status", /kb_badge_obs_status/);
    refused(await insert(db, T.obs, { ...row(product), presence: 0.79 }), "not a stayer", /kb_badge_obs_select/);
    refused(await insert(db, T.obs, { ...row(product), latest_rank: null }), "not on today's read", /kb_badge_obs_select/);
    refused(await insert(db, T.obs, { ...row(product), evidence_path: "beauty/US/x.html.gz" }), "evidence outside badge/", /kb_badge_obs_evidence/);
    // v3.1: a page with no verdict carrying a minimum was let through as NULL by v3's rule.
    const bot = classifyResponse(fetched(botCheckFixture("JP-face-2026-10-06-p1"), { status: 503, asin: "B0REFUSE01" }), "US", "B0REFUSE01");
    refused(await insert(db, T.obs, { ...row(bot), badge_floor: 1000, badge_text: "1K+ bought in past month" }), "a minimum on a bot check", /kb_badge_obs_floor/);
    // The same row, proper, is accepted.
    accepted(await insert(db, T.obs, row(product)), "the proper row");
  });

  it("run rows the rules forbid: a stopped run naming nothing, a stood-down run that asked, a cap above the ramp, a Tuesday", async () => {
    const k = key("US", "2026-10-07");
    refused(await insert(db, T.run, { ...endRow(k, null, { status: "stopped" }), stop_state: null }), "stopped, no state", /kb_badge_run_stop/);
    refused(await insert(db, T.run, { ...endRow(key("US", "2026-10-10"), null, { status: "stood_down", selected: 5, requested: 1, pilotWeek: 1, cap: 5 }) }), "stood down after asking", /kb_badge_run_stood_down/);
    refused(await insert(db, T.run, { ...endRow(key("US", "2026-10-14"), null, { status: "completed", selected: 10, requested: 10, pages_ok: 10, pilotWeek: 1, cap: 10 }) }), "cap above week 1's", /kb_badge_run_ramp/);
    // v3.1: these two were let through as NULL by v3's rule.
    refused(await insert(db, T.run, { ...endRow(key("US", "2026-10-17"), null, { status: "completed", selected: 5, requested: 5, pages_ok: 5 }) }), "requests with no pilot week", /kb_badge_run_ramp/);
    refused(await insert(db, T.run, { ...endRow(key("US", "2026-10-21"), null, { status: "completed", selected: 5, requested: 5, pages_ok: 5, pilotWeek: 1 }), week_cap: null }), "requests with no cap", /kb_badge_run_ramp/);
    refused(await insert(db, T.run, { ...startRow({ market: "US", date: "2026-10-13", isoWeek: "2026-W42", slot: "wed" }, null) }), "a Tuesday", /kb_badge_run_slot/);
    refused(await insert(db, T.run, { ...startRow({ market: "US", date: "2026-11-04", isoWeek: "2026-W44", slot: "wed" }, null) }), "the wrong ISO week", /kb_badge_run_week/);
    refused(await insert(db, T.run, { ...startRow(key("UK" as BadgeMarket, "2026-10-21"), null) }), "another market", /kb_badge_run_market/);
  });

  it("no UPDATE, DELETE or TRUNCATE for service_role, nor INSERT on the switch; no SELECT, nor anything else, for anon or authenticated", async () => {
    for (const t of [T.run, T.attempt, T.obs, T.control]) {
      refused(await as(db, "service_role", `update ${t} set ${t === T.control ? "enabled = true" : "marketplace = marketplace"}`), `update ${t}`, /permission denied/);
      refused(await as(db, "service_role", `delete from ${t}`), `delete ${t}`, /permission denied/);
      refused(await as(db, "service_role", `truncate ${t}`), `truncate ${t}`, /permission denied/);
      accepted(await as(db, "service_role", `select count(*) from ${t}`), `service_role reads ${t}`);
      for (const role of ["anon", "authenticated"]) {
        refused(await as(db, role, `select * from ${t}`), `${role} select ${t}`, /permission denied/);
        refused(await as(db, role, `delete from ${t}`), `${role} delete ${t}`, /permission denied/);
      }
    }
    refused(await as(db, "service_role", `insert into ${T.control} (id, enabled) values (2, true)`), "insert on the switch", /permission denied/);
    for (const f of ["kb_badge_clock()", "kb_badge_attempt_gate()", "kb_badge_control_touch()"])
      refused(await as(db, "service_role", `select public.${f}`), `execute ${f}`, /permission denied|trigger functions can only be called as triggers/);
  });
}, 120_000);

describe("B11 — the ISO week agrees with the SQL's own expression, every day from Dec 2025 to Jan 2027", () => {
  it("on every date, 2026-W53 at the year's end", async () => {
    const db = new PGlite();
    const dates: string[] = [];
    for (let t = Date.parse("2025-12-20T00:00:00Z"); t <= Date.parse("2027-01-10T00:00:00Z"); t += 86_400_000) dates.push(new Date(t).toISOString().slice(0, 10));
    const { rows } = await db.query<{ d: string; w: string }>(
      `select d::text as d, (extract(isoyear from d)::int)::text || '-W' || lpad((extract(week from d)::int)::text, 2, '0') as w
       from unnest(array[${dates.map((d) => `'${d}'`).join(", ")}]::date[]) as d`,
    );
    expect(rows).toHaveLength(dates.length);
    for (const r of rows) expect(isoWeek(r.d), r.d).toBe(r.w);
    expect(Object.fromEntries(rows.filter((r) => ["2026-11-04", "2026-11-27", "2026-12-30", "2027-01-02"].includes(r.d)).map((r) => [r.d, r.w]))).toEqual({
      "2026-11-04": "2026-W45", "2026-11-27": "2026-W48", "2026-12-30": "2026-W53", "2027-01-02": "2026-W53",
    });
    // The expression is the SQL file's own.
    expect(SQL).toContain("iso_week = (extract(isoyear from run_date)::int)::text || '-W' || lpad((extract(week from run_date)::int)::text, 2, '0')");
  }, 60_000);
});
