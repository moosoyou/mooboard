import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { PGlite } from "@electric-sql/pglite";
import { classifyResponse, isoWeek, type BadgeMarket, type Classified, type FetchedPage } from "../badge";
import { BADGE_RAMP } from "../badgeGate";
import { attemptRow, endRow, obsRow, runSlot, startRow, type EndFields, type RunDeps, type SlotKey, type StopState } from "../badgeRun";
import type { SelectedAsin } from "../badgeSelect";
import { BOT_CHECK_FIXTURES, botCheckFixture, fetched, PRIVATE_TEXT, privatePages, productPage } from "./badgeFixtures";

/**
 * B10 — the owner SQL (scripts/kbeauty-badge-pilot.sql), loaded whole into an
 * in-process Postgres (PGlite) with stub roles — and, since v3.8, no Storage
 * schema at all: the pilot keeps no page — then every row the classifier and the run loop can write inserted as
 * service_role through the app's own row builders: each must be accepted, and
 * every forbidden one refused. No Supabase database is touched. B11's SQL half
 * (the ISO week) is here too.
 */

const SQL = fs.readFileSync(path.resolve(__dirname, "../../../scripts/kbeauty-badge-pilot.sql"), "utf8");
const STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
`;
/** v3.7 (the copy that ran before v3.8, kept as a test fixture) read Storage's bucket table in its final check. */
const V37 = gunzipSync(fs.readFileSync(path.resolve(__dirname, "data/kbeauty-badge-pilot-v3.7.sql.gz"))).toString("utf8");
const STORAGE_STUB = `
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

/**
 * One of the header's optional queries, as the owner would copy it out: after
 * "-- <label>." and its note (lines indented 4), the query's lines (indented
 * 3, its own indentation after that), up to the next line that is not one.
 */
function headerQuery(label: string): string {
  const lines = SQL.split("\n");
  const at = lines.findIndex((l) => l.startsWith(`-- ${label}. `));
  expect(at, `query ${label}`).toBeGreaterThan(0);
  const from = lines.findIndex((l, i) => i > at && /^-- {3}\S/.test(l));
  const out: string[] = [];
  for (const l of lines.slice(from)) {
    if (l.startsWith("--   ")) out.push(l.slice(5));
    else break;
  }
  expect(out.length, `query ${label}`).toBeGreaterThan(0);
  return out.join("\n");
}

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
    expect(Object.keys(expected)).toHaveLength(18);
    expect(final).toEqual(expected);
    expect(final).toMatchObject({ tables_present: 4, named_rules: 45, pilot_switched_on: false, no_page_kept: true, rows_stamp_their_time: true, functions_locked: true });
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
      .replace("and badge_floor is null and badge_text is null)) is true),", "and badge_floor is null and badge_text is null)),");
    expect(v3).not.toBe(SQL);
    expect(v3).not.toMatch(/\) is true\);\n|badge_text is null\)\) is true/);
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

  it("v3.8 run over v3.7 (the copy before it) upgrades in place and returns the same row; v3.8 itself never reads Storage", async () => {
    expect(V37).toContain("badge pilot (PRIVATE), v3.7");
    const old = new PGlite();
    await old.exec(STUBS + STORAGE_STUB);
    const before = (await old.exec(V37)).at(-1)!.rows[0] as Record<string, unknown>;
    expect(before).toMatchObject({ named_rules: 41, evidence_bucket_private: true });
    const up = await old.exec(SQL);
    expect(up.at(-1)!.rows[0]).toEqual(final);
    // And again over itself.
    expect((await old.exec(SQL)).at(-1)!.rows[0]).toEqual(final);
    // This file names no Storage table (the fresh load above had none to read).
    expect(SQL).not.toMatch(/storage\.|kb-raw'/);
    // no_page_kept reads the rule itself: v3.7's evidence rule (a badge/ path allowed) reads false.
    await old.exec(`alter table public.kb_badge_obs drop constraint kb_badge_obs_evidence, add constraint kb_badge_obs_evidence check (evidence_path is null or evidence_path ~ '^badge/')`);
    const finalCheck = SQL.slice(SQL.lastIndexOf("\nselect\n"));
    expect(((await old.query(finalCheck)).rows[0] as Record<string, unknown>).no_page_kept).toBe(false);
  });

  it("the switch stamps its own time on every update", async () => {
    const before = (await db.query<{ updated_at: Date }>("select updated_at from public.kb_badge_control where id = 1")).rows[0].updated_at;
    await new Promise((r) => setTimeout(r, 5));
    await switchOn(db, false);
    const after = (await db.query<{ updated_at: Date; enabled: boolean }>("select updated_at, enabled from public.kb_badge_control where id = 1")).rows[0];
    expect(after.enabled).toBe(false);
    expect(after.updated_at.getTime()).toBeGreaterThan(before.getTime());
  });

  it("v3.4: the switch's note is read-only — an update that changes it is refused and moves no stamp; the on/off statements still pass", async () => {
    const read = async () => (await db.query<{ updated_at: Date; note: string; enabled: boolean }>("select updated_at, note, enabled from public.kb_badge_control where id = 1")).rows[0];
    const before = await read();
    await new Promise((r) => setTimeout(r, 5));
    for (const sql of [
      "update public.kb_badge_control set note = 'halted 4 Nov, reviewing' where id = 1",
      "update public.kb_badge_control set note = null where id = 1",
      "update public.kb_badge_control set enabled = true, note = 'on' where id = 1",
    ]) {
      const r = await db.exec(sql).then(
        () => "accepted",
        (e: Error) => e.message,
      );
      expect(r, sql).toMatch(/kb_badge: the switch's note is read-only/);
    }
    expect(await read()).toEqual(before);
    await switchOn(db);
    const on = await read();
    expect(on).toMatchObject({ enabled: true, note: before.note });
    expect(on.updated_at.getTime()).toBeGreaterThan(before.updated_at.getTime());
    await switchOn(db, false);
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
      const cap = BADGE_RAMP[w];
      // Every attempt of the week first (a stop refuses every later attempt of its week, v3.3), then what came back.
      for (const market of ["US", "JP"] as const) {
        const k = key(market, date);
        accepted(await insert(db, T.run, { ...startRow(k, "icn1") }), `start ${market} ${date}`);
        for (let seq = 1; seq <= cap; seq++) accepted(await insert(db, T.attempt, { ...attemptRow(k, seq, pick(market, seq).asin) }), `attempt ${market} ${date} #${seq}`);
      }
      for (const market of ["US", "JP"] as const) {
        const k = key(market, date);
        for (let seq = 1; seq <= cap; seq++) {
          const a = pick(market, seq);
          // Each shape once, in its own market; the rest product pages.
          const shape = queue[market].shift();
          const s = shape ?? { name: "product", market, page: fetched(productPage({ market, asin: a.asin }), { market, asin: a.asin }) };
          const page = { ...s.page, requestUrl: s.page.requestUrl.replace(/[A-Z0-9]{10}$/, a.asin), ...(s.page.url ? { url: s.page.url.replace(/[A-Z0-9]{10}$/, a.asin) } : {}) };
          const body = page.body?.replaceAll(US_ASIN, a.asin).replaceAll("B0TESTJP01", a.asin);
          const c: Classified = classifyResponse({ ...page, ...(body != null ? { body } : {}) }, market, a.asin);
          seen.add(`${c.page_state}|${c.http_status ?? "null"}|${c.badge_state ?? "-"}|${c.bot_marker ?? "-"}|${c.served_from ?? "-"}`);
          const row = obsRow(k, seq, { ...a, windowTo: date }, `${date}T10:05:0${seq % 10}Z`, c);
          accepted(await insert(db, T.obs, { ...row }), `obs ${s.name}`);
        }
        const end = endRow(k, "icn1", { status: "completed", selected: cap, requested: cap, pages_ok: cap, badges_shown: 0, pilotWeek: w + 1, cap, gate: { mode: "own_7_days" }, selection: { node: "beauty", window: { from: "2026-10-06", to: date }, reads: 30, minReads: 14, available: 20, availableAsins: [], cap } });
        accepted(await insert(db, T.run, { ...end }), `end ${market} ${date}`);
      }
      // A stop halts every later attempt (v3.2) until the switch row changes: the owner reviews it and switches on again.
      await switchOn(db);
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
      ["partial", { status: "partial", reason: "time budget: 4 of 20 requested", selected: 20, requested: 4, pages_ok: 4, badges_shown: 2, pilotWeek: 3, cap: 20 }],
      ...(["redirect", "bot_check", "http_refusal", "not_found", "short_page", "timeout", "error", "off_site", "store_write"] as StopState[]).map(
        (s) => [`stopped ${s}`, { status: "stopped", stop_state: s, reason: `${s} on request 3 (B0TESTUS03)`, selected: 5, requested: 3, pages_ok: 2, badges_shown: 1, pilotWeek: 1, cap: 5 }] as [string, EndFields],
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
    // The switch is stamped by the database clock: set it before switching on, so the stamp falls before
    // the scenario's November events whatever today's date is (on a real clock it was today, and once
    // today passed those events, a halt read as already reviewed).
    await clock(db, "2026-10-30 00:00:00+00");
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
      await insert(db, T.run, { ...endRow(k, "icn1", { status: out.status, stop_state: out.stop_state, reason: out.reason, selected: chosen.length, requested: out.requested, pages_ok: out.pages_ok, badges_shown: out.badges_shown, pilotWeek: week, cap }) }),
      `end ${market} ${date} (${out.status})`,
    );
    return { out, requests };
  }
  const page = (market: BadgeMarket, asin: string, o: Parameters<typeof productPage>[0] = {}) => fetched(productPage({ market, asin, ...o }), { market, asin });

  it("a completed week, a stop on a bot check, the next week halted until the switch-on and the rest of that week stopped, a refused observation, a second day refused, and the switch off mid-run", async () => {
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
    // That refusal is a stop as well: switched on again, the rest of W46 still asks nothing, in either market (v3.3).
    await switchOn(db);
    const w46 = await slot("JP", "2026-11-11", 10, 2, (asin) => page("JP", asin));
    expect(w46.out).toMatchObject({ status: "stopped", stop_state: "attempt_refused", requested: 0 });
    expect(w46.out.reason).toContain("kb_badge: 2026-W46 had a stop");
    expect(w46.requests).toHaveLength(0);
    await switchOn(db);
    // W47 (pilot week 2: W46 holds no attempt): a refused observation stops the run after its second request.
    const w47 = await slot("JP", "2026-11-18", 10, 2, (asin) => page("JP", asin), { failObs: 2 });
    expect(w47.out).toMatchObject({ status: "stopped", stop_state: "store_write", requested: 2 });
    expect(w47.requests).toHaveLength(2);
    await switchOn(db);
    // A second run day in a week is refused before any request: Japan ran on Wednesday.
    const sat = await slot("JP", "2026-11-21", 10, 2, (asin) => page("JP", asin));
    expect(sat.out).toMatchObject({ status: "stopped", stop_state: "attempt_refused", requested: 0 });
    expect(sat.out.reason).toContain("kb_badge: JP already ran on another day of 2026-W47");
    expect(sat.requests).toHaveLength(0);
    await switchOn(db);
    // The switch off after the US slot's third request (W49, pilot week 3): the fourth attempt is refused by the database itself.
    const mid = await slot("US", "2026-12-02", 20, 3, (asin, n) => {
      if (n === 3) void switchOn(db, false);
      return page("US", asin);
    });
    expect(mid.out).toMatchObject({ status: "stopped", stop_state: "attempt_refused", requested: 3 });
    expect(mid.out.reason).toContain("kb_badge: switched off");
    const rows = await db.query<{ status: string; stop_state: string | null; n: number }>(`select status, stop_state, count(*)::int as n from ${T.run} where phase = 'end' group by 1, 2 order by 1, 2`);
    expect(rows.rows).toEqual([
      { status: "completed", stop_state: null, n: 1 },
      { status: "stopped", stop_state: "attempt_refused", n: 4 },
      { status: "stopped", stop_state: "bot_check", n: 1 },
      { status: "stopped", stop_state: "store_write", n: 1 },
    ]);
  });

  it("v3.2: a stop in one market refuses the other market's next attempt, and a run already in progress, until the switch row changes — and its week stays stopped (v3.3)", async () => {
    // A fresh database: week 1, both markets on Wed 4 Nov. Every time is the database's clock (v3.3), so the test sets it.
    const { db: d2 } = await load();
    // The switch is stamped by the database clock: set it before switching on, so the stamp falls before
    // the scenario's November events whatever today's date is (on a real clock it was today, and once
    // today passed those events, a halt read as already reviewed).
    await clock(d2, "2026-10-30 00:00:00+00");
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
    await clock(d2, "2026-11-04 10:05:31+00");
    accepted(await ins(T.obs, { ...obsRow(usKey, 1, { ...pick("US", 1), asin, windowTo: "2026-11-04" }, "2026-11-04T10:05:01Z", bot) }), "the US bot check");
    // The JP run's first request is answered (a product page) …
    const jpAsin = "B0HALTJP01";
    const jpPage = classifyResponse(fetched(productPage({ market: "JP", asin: jpAsin }), { market: "JP", asin: jpAsin }), "JP", jpAsin);
    accepted(await ins(T.obs, { ...obsRow(jpKey, 1, { ...pick("JP", 1), asin: jpAsin, windowTo: "2026-11-04" }, "2026-11-04T10:05:30Z", jpPage) }), "JP #1 answered");
    // … and its next request is refused at once — and the US run's own next one.
    refused(await ins(T.attempt, a(jpKey, 2)), "JP #2 after the US stop", /kb_badge: halted/);
    refused(await ins(T.attempt, a(usKey, 2)), "US #2 after its own stop", /kb_badge: halted/);
    // The switch's note is read-only (v3.4): a note edit is refused, and lifts nothing.
    const noteEdit = await d2.exec(`update public.kb_badge_control set note = 'reviewed' where id = 1`).then(
      () => "accepted",
      (e: Error) => e.message,
    );
    expect(noteEdit).toMatch(/kb_badge: the switch's note is read-only/);
    refused(await ins(T.attempt, a(jpKey, 2)), "JP #2 after the refused note edit", /kb_badge: halted/);
    // The switch-on statement lifts the halt — but the week that holds the stop asks nothing more, in either market (v3.3).
    await switchOn(d2);
    refused(await ins(T.attempt, a(jpKey, 2)), "JP #2 after the switch-on, the same week", /kb_badge: 2026-W45 had a stop/);
    // The next week runs.
    const jp46 = key("JP", "2026-11-11");
    await clock(d2, "2026-11-11 10:35:00+00");
    accepted(await ins(T.attempt, a(jp46, 1)), "JP W46 #1");
    const answered = (k: SlotKey, seq: number) => {
      const asin = a(k, seq).asin;
      const c = classifyResponse(fetched(productPage({ market: k.market, asin }), { market: k.market, asin }), k.market, asin);
      return ins(T.obs, { ...obsRow(k, seq, { ...pick(k.market, seq), asin, windowTo: k.date }, `${k.date}T10:35:00Z`, c) });
    };
    accepted(await answered(jp46, 1), "JP W46 #1 answered");
    // A stopped end row halts too (the US slot of W46), and the switch-on statement lifts it; its week stays stopped.
    const us46 = key("US", "2026-11-11");
    await clock(d2, "2026-11-11 10:35:10+00");
    accepted(await ins(T.run, { ...startRow(us46, null) }), "US start");
    accepted(await ins(T.run, { ...endRow(us46, null, { status: "stopped", stop_state: "bot_check", reason: "bot check on request 1", selected: 5, requested: 0, pilotWeek: 2, cap: 10 }) }), "US end, stopped");
    refused(await ins(T.attempt, a(jp46, 2)), "JP #2 after the stopped end row", /kb_badge: halted/);
    await switchOn(d2);
    refused(await ins(T.attempt, a(jp46, 2)), "JP #2 after the switch-on, the same week", /kb_badge: 2026-W46 had a stop/);
    // A run that lost an evidence page halts the next attempt as well, and stops its week.
    const jp47 = key("JP", "2026-11-18");
    await clock(d2, "2026-11-18 10:35:00+00");
    accepted(await ins(T.attempt, a(jp47, 1)), "JP W47 #1");
    accepted(await answered(jp47, 1), "JP W47 #1 answered");
    await clock(d2, "2026-11-18 10:35:20+00");
    accepted(await ins(T.run, { ...startRow(jp47, null) }), "JP start");
    // (No page is kept since v3.8, so the app never writes one; the database's rule stays, and holds.)
    accepted(await ins(T.run, { ...endRow(jp47, null, { status: "completed", selected: 3, requested: 1, pages_ok: 1, pilotWeek: 3, cap: 20 }), evidence_missing: 1 }), "JP end, an evidence page lost");
    refused(await ins(T.attempt, a(jp47, 2)), "after a lost evidence page", /kb_badge: halted/);
    await switchOn(d2);
    refused(await ins(T.attempt, a(jp47, 2)), "after the switch-on, the same week", /kb_badge: 2026-W47 had a stop/);
    await clock(d2, "2026-12-02 10:35:00+00");
    accepted(await ins(T.attempt, a(key("JP", "2026-12-02"), 1)), "the next pilot week");
  });

  it("v3.3 and v3.4: a request with no recorded answer, or a slot that never finished, halts once older than 6 minutes, and stops its week for good — a run still going does not", async () => {
    const { db: d3 } = await load();
    // The switch is stamped by the database clock: set it before switching on, so the stamp falls before
    // the scenario's November events whatever today's date is (on a real clock it was today, and once
    // today passed those events, a halt read as already reviewed).
    await clock(d3, "2026-10-30 00:00:00+00");
    await switchOn(d3);
    const ins = (table: string, row: Record<string, unknown>) => insert(d3, table, row);
    const a = (k: SlotKey, seq: number) => ({ ...attemptRow(k, seq, `B0WEEK${k.market}${String(seq).padStart(2, "0")}`) });
    // W45: the US asks once at 10:05:00 and never records the answer (a function killed mid-request).
    const us45 = key("US", "2026-11-04");
    const jp45 = key("JP", "2026-11-04");
    await clock(d3, "2026-11-04 10:05:00+00");
    accepted(await ins(T.run, { ...startRow(us45, null) }), "US start");
    accepted(await ins(T.attempt, a(us45, 1)), "US #1");
    // Under 6 minutes on, it may still be in flight: not a stop.
    await clock(d3, "2026-11-04 10:10:59+00");
    accepted(await ins(T.attempt, a(jp45, 1)), "JP #1 while the US request may still be answered");
    accepted(await ins(T.obs, { ...obsRow(jp45, 1, { ...pick("JP", 1), asin: "B0WEEKJP01", windowTo: "2026-11-04" }, "2026-11-04T10:10:59Z", classifyResponse(fetched(productPage({ market: "JP", asin: "B0WEEKJP01" }), { market: "JP", asin: "B0WEEKJP01" }), "JP", "B0WEEKJP01")) }), "JP #1 answered");
    // Past 6 minutes, the unanswered request (and the slot that never ended) halt the pilot (v3.4) and stop the week,
    // whatever the switch says (v3.3).
    await clock(d3, "2026-11-04 10:11:01+00");
    refused(await ins(T.attempt, a(jp45, 2)), "JP #2 past 6 minutes", /kb_badge: halted \(a request with no recorded answer, or a slot that never finished/);
    await switchOn(d3);
    refused(await ins(T.attempt, a(jp45, 2)), "JP #2 after a switch-on", /kb_badge: 2026-W45 had a stop/);
    // W46: a slot that started and never ended, with no request at all, stops its week once 6 minutes old.
    const us46 = key("US", "2026-11-11");
    const jp46 = key("JP", "2026-11-11");
    await clock(d3, "2026-11-11 10:05:00+00");
    accepted(await ins(T.run, { ...startRow(us46, null) }), "US start, never ended");
    await clock(d3, "2026-11-11 10:10:00+00");
    accepted(await ins(T.attempt, a(jp46, 1)), "JP #1 within 6 minutes of the US start");
    accepted(await ins(T.obs, { ...obsRow(jp46, 1, { ...pick("JP", 1), asin: "B0WEEKJP01", windowTo: "2026-11-11" }, "2026-11-11T10:10:00Z", classifyResponse(fetched(productPage({ market: "JP", asin: "B0WEEKJP01" }), { market: "JP", asin: "B0WEEKJP01" }), "JP", "B0WEEKJP01")) }), "JP W46 #1 answered");
    await clock(d3, "2026-11-11 10:11:01+00");
    refused(await ins(T.attempt, a(jp46, 2)), "JP #2 once the US slot is 6 minutes unfinished", /kb_badge: halted/);
    await switchOn(d3);
    refused(await ins(T.attempt, a(jp46, 2)), "JP #2 after a switch-on, the same week", /kb_badge: 2026-W46 had a stop/);
    // Switched on after the review, the next week runs.
    await clock(d3, "2026-11-18 10:05:00+00");
    accepted(await ins(T.attempt, a(key("US", "2026-11-18"), 1)), "US W47 #1");
  });

  it("v3.4: a request with no recorded answer, or a slot that never finished, in W45 refuses every W46 attempt, in both markets, until the switch row changes", async () => {
    for (const kind of ["a request with no recorded answer", "a slot that never ended"] as const) {
      const { db: d } = await load();
      await clock(d, "2026-10-30 00:00:00+00");
      await switchOn(d);
      const us45 = key("US", "2026-11-04");
      await clock(d, "2026-11-04 10:05:00+00");
      if (kind === "a request with no recorded answer") accepted(await insert(d, T.attempt, { ...attemptRow(us45, 1, "B0CROSSUS1") }), `${kind}: US W45 #1`);
      else accepted(await insert(d, T.run, { ...startRow(us45, null) }), `${kind}: US W45 start`);
      // The next ISO week, the switch unchanged since: both markets refused (v3.3 alone let these through).
      await clock(d, "2026-11-11 10:05:00+00");
      refused(await insert(d, T.attempt, { ...attemptRow(key("US", "2026-11-11"), 1, "B0CROSSUS2") }), `${kind}: US W46`, /kb_badge: halted \(a request with no recorded answer, or a slot that never finished/);
      await clock(d, "2026-11-11 10:35:00+00");
      refused(await insert(d, T.attempt, { ...attemptRow(key("JP", "2026-11-11"), 1, "B0CROSSJP1") }), `${kind}: JP W46`, /kb_badge: halted/);
      // Reviewed and switched on again: W46 runs (the stop's own week was W45).
      await switchOn(d);
      accepted(await insert(d, T.attempt, { ...attemptRow(key("JP", "2026-11-11"), 1, "B0CROSSJP1") }), `${kind}: JP W46 after the switch-on`);
    }
  });

  it("v3.5: a slot killed mid-run is dated from when it became unfinished — a switch statement run while it was still going does not forgive it (probe P1)", async () => {
    for (const kind of ["a request with no recorded answer", "a slot that never ended"] as const) {
      const { db: d } = await load();
      await clock(d, "2026-10-30 00:00:00+00");
      await switchOn(d);
      const us45 = key("US", "2026-11-04");
      await clock(d, "2026-11-04 10:00:00+00");
      accepted(await insert(d, T.run, { ...startRow(us45, null) }), `${kind}: US W45 start`);
      if (kind === "a request with no recorded answer") {
        await clock(d, "2026-11-04 10:00:20+00");
        accepted(await insert(d, T.attempt, { ...attemptRow(us45, 1, "B0KILLUS01") }), `${kind}: US W45 #1`);
      }
      // The owner runs a switch statement while the slot is still going (10:02); then the function is killed.
      await clock(d, "2026-11-04 10:02:00+00");
      await switchOn(d);
      // The next week: still halted (v3.4 dated these from 10:00:00 / 10:00:20, older than the switch: it let W46 run).
      await clock(d, "2026-11-11 10:05:00+00");
      refused(await insert(d, T.attempt, { ...attemptRow(key("US", "2026-11-11"), 1, "B0KILLUS02") }), `${kind}: US W46`, /kb_badge: halted \(a request with no recorded answer, or a slot that never finished/);
      // A switch statement after it became unfinished (10:06 on) lifts it.
      await switchOn(d);
      accepted(await insert(d, T.attempt, { ...attemptRow(key("US", "2026-11-11"), 1, "B0KILLUS02") }), `${kind}: US W46 after the review`);
    }
    // Probe P2: the same crash, the switch untouched since 30 Oct — halted as before.
    const { db: d } = await load();
    await clock(d, "2026-10-30 00:00:00+00");
    await switchOn(d);
    await clock(d, "2026-11-04 10:00:20+00");
    accepted(await insert(d, T.attempt, { ...attemptRow(key("US", "2026-11-04"), 1, "B0KILLUS01") }), "P2: US W45 #1");
    await clock(d, "2026-11-11 10:05:00+00");
    refused(await insert(d, T.attempt, { ...attemptRow(key("US", "2026-11-11"), 1, "B0KILLUS02") }), "P2: US W46", /kb_badge: halted/);
  });

  it("an attempt row written whose confirmation was lost: no request is made, the reason says so, and query (f) shows it with requested = seq − 1", async () => {
    const { db: d } = await load();
    await clock(d, "2026-10-30 00:00:00+00");
    await switchOn(d);
    const date = "2026-11-04";
    const k = key("US", date);
    await clock(d, `${date} 10:05:00+00`);
    accepted(await insert(d, T.run, { ...startRow(k, "icn1") }), "start");
    const requests: string[] = [];
    const deps: RunDeps = {
      // The second insert reaches the database, but its answer is lost to the client's timeout.
      insertAttempt: async (row) => {
        const r = await insert(d, T.attempt, { ...row });
        return row.seq === 2 && r.ok ? { ok: false, code: "", message: "TimeoutError: The operation was aborted due to timeout" } : r;
      },
      fetchPage: async (_m, asin) => {
        requests.push(asin);
        return fetched(productPage({ asin }), { asin });
      },
      putObs: (row) => insert(d, T.obs, { ...row }),
      now: () => Date.parse(`${date}T10:05:00Z`),
      sleep: async () => undefined,
    };
    const chosen = [1, 2, 3].map((n) => ({ ...pick("US", n), windowTo: date }));
    const out = await runSlot(k, chosen, Date.parse(`${date}T10:05:00Z`), deps);
    expect(out).toMatchObject({ status: "stopped", stop_state: "attempt_refused", requested: 1 });
    expect(out.reason).toBe(`attempt 2 (${chosen[1].asin}) could not be confirmed (its row may exist); no request was made: TimeoutError: The operation was aborted due to timeout`);
    expect(requests).toEqual([chosen[0].asin]);
    accepted(await insert(d, T.run, { ...endRow(k, "icn1", { status: out.status, stop_state: out.stop_state, reason: out.reason, selected: 3, requested: out.requested, pages_ok: out.pages_ok, badges_shown: out.badges_shown, pilotWeek: 1, cap: 5 }) }), "end");
    const f = (await d.query<{ seq: number; status: string; stop_state: string; requested: number }>(headerQuery("f"))).rows;
    expect(f.map((r) => [r.seq, r.status, r.stop_state, r.requested])).toEqual([[2, "stopped", "attempt_refused", 1]]);
  });

  it("a claim whose answer was lost: the stood-down end row the route then writes is accepted with or without its start row, and closes the slot — no halt, no stopped week", async () => {
    const { db: d } = await load();
    await clock(d, "2026-10-30 00:00:00+00");
    await switchOn(d);
    const reason = "the claim could not be confirmed (its start row may exist); nothing was asked";
    // US: the start row reached the table (the answer was lost), then the end row. JP: only the end row (the claim never arrived).
    await clock(d, "2026-11-04 10:00:01+00");
    accepted(await insert(d, T.run, { ...startRow(key("US", "2026-11-04"), "iad1") }), "US start, its answer lost");
    accepted(await insert(d, T.run, { ...endRow(key("US", "2026-11-04"), "iad1", { status: "stood_down", reason }) }), "US end row after a lost claim");
    await clock(d, "2026-11-04 10:30:01+00");
    accepted(await insert(d, T.run, { ...endRow(key("JP", "2026-11-04"), "iad1", { status: "stood_down", reason }) }), "JP end row with no start row");
    // A second invocation of the JP slot that day: its claim is accepted (the app then finds the end row and asks nothing).
    accepted(await insert(d, T.run, { ...startRow(key("JP", "2026-11-04"), "iad1") }), "JP start after its end row");
    // Seven minutes on, neither slot is unfinished: the database's halt and week rules let Saturday's attempts through.
    await d.exec("create function public.now() returns timestamptz language sql stable as $$ select timestamptz '2026-11-04 10:45:00+00' $$; set search_path = public, pg_catalog;");
    expect((await d.query(headerQuery("c2"))).rows).toEqual([]);
    await d.exec("drop function public.now(); set search_path = pg_catalog, public;");
    await clock(d, "2026-11-07 10:05:00+00");
    accepted(await insert(d, T.attempt, { ...attemptRow(key("US", "2026-11-07"), 1, "B0CLAIMUS1") }), "US Saturday, attempt 1");
    await clock(d, "2026-11-07 10:05:30+00");
    accepted(await insert(d, T.attempt, { ...attemptRow(key("JP", "2026-11-07"), 1, "B0CLAIMJP1") }), "JP Saturday, attempt 1");
  });

  it("the header's queries (c), (c2) and (f) run, and say what their notes say: (c) today's unfinished slot, (c2) one more than 6 minutes old", async () => {
    const { db: d } = await load();
    await switchOn(d);
    // Today's US slot, 2 minutes in; last Saturday's JP slot, never ended; last Wednesday's US slot, ended.
    await clock(d, "2026-10-28 10:05:00+00");
    accepted(await insert(d, T.run, { ...startRow(key("US", "2026-10-28"), null) }), "last Wednesday's start");
    accepted(await insert(d, T.run, { ...endRow(key("US", "2026-10-28"), null, { status: "stood_down", reason: "switched off" }) }), "last Wednesday's end");
    await clock(d, "2026-10-31 10:30:00+00");
    accepted(await insert(d, T.run, { ...startRow(key("JP", "2026-10-31"), null) }), "last Saturday's start, never ended");
    await clock(d, "2026-11-04 10:05:00+00");
    accepted(await insert(d, T.run, { ...startRow(key("US", "2026-11-04"), null) }), "today's start, still running");
    // The owner's now(): 10:07 UTC (19:07 KST) on Wed 4 Nov, as the editor would read it.
    await d.exec("create function public.now() returns timestamptz language sql stable as $$ select timestamptz '2026-11-04 10:07:00+00' $$; set search_path = public, pg_catalog;");
    const markets = async (label: string) => (await d.query<{ marketplace: string; run_date: Date }>(headerQuery(label))).rows.map((r) => `${r.marketplace} ${r.run_date.toISOString().slice(0, 10)}`);
    expect(await markets("c")).toEqual(["US 2026-11-04"]);
    expect(await markets("c2")).toEqual(["JP 2026-10-31"]);
    // Seven minutes later today's is unfinished too.
    await d.exec("create or replace function public.now() returns timestamptz language sql stable as $$ select timestamptz '2026-11-04 10:11:01+00' $$;");
    expect((await markets("c2")).sort()).toEqual(["JP 2026-10-31", "US 2026-11-04"]);
    expect((await d.query(headerQuery("f"))).rows).toEqual([]);
  });

  it("v3.3: written_at is the database's own — a backdated or future-dated row is stamped with the database's time, and halts as any other", async () => {
    const { db: d4 } = await load();
    await clock(d4, "2026-11-04 10:00:00+00");
    await switchOn(d4);
    const k = key("US", "2026-11-04");
    await clock(d4, "2026-11-04 10:05:00+00");
    accepted(await insert(d4, T.attempt, { ...attemptRow(k, 1, "B0STAMPUS1") }), "US #1");
    const bot = classifyResponse(fetched(botCheckFixture("JP-face-2026-10-06-p1"), { status: 503, asin: "B0STAMPUS1" }), "US", "B0STAMPUS1");
    await clock(d4, "2026-11-04 10:05:02+00");
    // As the inserting role: a bot check backdated to 2000, a stopped end row backdated too.
    accepted(await insert(d4, T.obs, { ...obsRow(k, 1, { ...pick("US", 1), asin: "B0STAMPUS1", windowTo: "2026-11-04" }, "2026-11-04T10:05:01Z", bot), written_at: "2000-01-01T00:00:00Z" }), "a backdated observation");
    accepted(await insert(d4, T.run, { ...startRow(k, null), written_at: "2000-01-01T00:00:00Z" }), "a backdated start row");
    accepted(await insert(d4, T.run, { ...endRow(k, null, { status: "stopped", stop_state: "bot_check", reason: "x", selected: 5, requested: 1, pilotWeek: 1, cap: 5 }), written_at: "2099-01-01T00:00:00Z" }), "a future-dated end row");
    const times = await d4.query<{ t: Date }>(`select written_at as t from ${T.obs} union all select written_at from ${T.run}`);
    expect(times.rows.map((r) => r.t.toISOString())).toEqual(Array(3).fill("2026-11-04T10:05:02.000Z"));
    // So the halt holds against the switch as it really was (the backdated stop is not older than it) …
    refused(await insert(d4, T.attempt, { ...attemptRow(key("JP", "2026-11-04"), 1, "B0STAMPJP1") }), "JP after the backdated stop", /kb_badge: halted/);
    // … and a switch-on lifts it (the future-dated end row cannot outlast one) — the next week, as the week holds a stop.
    await switchOn(d4);
    await clock(d4, "2026-11-11 10:05:00+00");
    accepted(await insert(d4, T.attempt, { ...attemptRow(key("JP", "2026-11-11"), 1, "B0STAMPJP1") }), "JP the next week, after the switch-on");
  });

  it("v3.5 run over v3.4 (an unfinished request or slot dated from when it began) upgrades in place and returns the same row", async () => {
    const v34 = SQL.replace("and a.attempted_at + interval '360 seconds' > coalesce(v_since", "and a.attempted_at > coalesce(v_since").replace(
      "and s.written_at + interval '360 seconds' > coalesce(v_since",
      "and s.written_at > coalesce(v_since",
    );
    expect(v34).not.toBe(SQL);
    expect(v34).not.toMatch(/\+ interval '360 seconds' > coalesce\(v_since/);
    const old = new PGlite();
    await old.exec(STUBS);
    await old.exec(v34);
    const up = await old.exec(SQL);
    const fresh = await load();
    expect(up.at(-1)!.rows[0]).toEqual(fresh.final);
    const src = (await old.query<{ src: string }>("select prosrc as src from pg_proc where proname = 'kb_badge_attempt_gate'")).rows[0].src;
    expect(src.match(/\+ interval '360 seconds' > coalesce\(v_since/g)).toHaveLength(2);
  });

  it("v3.4 run over v3.3 (an unfinished slot held for its own week only, the note editable) upgrades in place and returns the same row", async () => {
    const i = SQL.indexOf("  -- v3.4: so is a request with no recorded answer");
    const j = SQL.indexOf("  -- v3.3: a week with a stop asks nothing more");
    expect(i).toBeGreaterThan(0);
    expect(j).toBeGreaterThan(i);
    const v33 = (SQL.slice(0, i) + SQL.slice(j)).replace(/  if new\.note is distinct from old\.note then\n[^\n]*\n  end if;\n/, "");
    expect(v33).not.toMatch(/if new\.note is distinct from old\.note|-- v3\.4: so is a request/);
    const old = new PGlite();
    await old.exec(STUBS);
    await old.exec(v33);
    // Under v3.3 the note could be edited.
    await old.exec("update public.kb_badge_control set note = 'edited under v3.3' where id = 1");
    const up = await old.exec(SQL);
    const fresh = await load();
    expect(up.at(-1)!.rows[0]).toEqual(fresh.final);
    const edit = await old.exec("update public.kb_badge_control set note = 'again' where id = 1").then(
      () => "accepted",
      (e: Error) => e.message,
    );
    expect(edit).toMatch(/kb_badge: the switch's note is read-only/);
    const src = (await old.query<{ src: string }>("select prosrc as src from pg_proc where proname = 'kb_badge_attempt_gate'")).rows[0].src;
    expect(src).toContain("a request with no recorded answer, or a slot that never finished, since the switch was last changed");
  });

  it("v3.3 run over v3.2 (no row stamps, no week rule) upgrades in place and returns the same row", async () => {
    const cut = (text: string, from: string, to: string) => {
      const i = text.indexOf(from);
      const j = text.indexOf(to, i);
      expect(i, from).toBeGreaterThan(0);
      expect(j, to).toBeGreaterThan(i);
      return text.slice(0, i) + text.slice(j);
    };
    let v32 = cut(SQL, "-- ─── Row times: stamped by the database (v3.3)", "-- ─── The gate in front of every request");
    v32 = cut(v32, "  -- v3.3: a week with a stop asks nothing more", "  new.attempted_at := v_now;");
    v32 = v32.replace("revoke all on function public.kb_badge_stamp()         from public, anon, authenticated, service_role;\n", "");
    v32 = v32.slice(0, v32.indexOf("-- FINAL CHECK"));
    expect(v32).not.toMatch(/kb_badge_stamp\(\)\s+from|create trigger kb_badge_(run|obs)_stamp|had a stop/);
    const old = new PGlite();
    await old.exec(STUBS);
    await old.exec(v32);
    const up = await old.exec(SQL);
    const fresh = await load();
    expect(up.at(-1)!.rows[0]).toEqual(fresh.final);
    expect((up.at(-1)!.rows[0] as { rows_stamp_their_time: boolean }).rows_stamp_their_time).toBe(true);
    const src = (await old.query<{ src: string }>("select prosrc as src from pg_proc where proname = 'kb_badge_attempt_gate'")).rows[0].src;
    expect(src).toContain("had a stop");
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
    // Each answered (a request with no recorded answer would stop the week, v3.3).
    const k45 = key("US", "2026-11-04");
    for (let s = 1; s <= 5; s++) {
      const asin = `B0REFUSE${String(s).padStart(2, "0")}`;
      const c = classifyResponse(fetched(productPage({ asin }), { asin }), "US", asin);
      accepted(await insert(db, T.obs, { ...obsRow(k45, s, { ...pick("US", s), asin, windowTo: "2026-11-04" }, "2026-11-04T10:05:01Z", c) }), `W45 #${s} answered`);
    }
    await clock(db, "2026-11-07 10:05:00+00");
    refused(await insert(db, T.attempt, a("2026-11-07", 1)), "Saturday after a Wednesday run", /already ran on another day of 2026-W45/);
    // The other market may still run its own day.
    accepted(await insert(db, T.attempt, a("2026-11-07", 1, "JP")), "JP's Saturday");
    // Week 2 (cap 10), week 3 (cap 20; a 21st refused), week 4, then a fifth week refused. The requests below are left
    // unanswered, and one with no recorded answer halts every later attempt until the switch row changes (v3.4): so the
    // owner's switch-on before each later week.
    await clock(db, "2026-11-11 10:05:00+00");
    await switchOn(db);
    for (let s = 1; s <= 10; s++) accepted(await insert(db, T.attempt, a("2026-11-11", s)), `W46 #${s}`);
    refused(await insert(db, T.attempt, a("2026-11-11", 11)), "seq 11 in week 2", /cap of 10/);
    await clock(db, "2026-11-18 10:05:00+00");
    await switchOn(db);
    for (let s = 1; s <= 20; s++) accepted(await insert(db, T.attempt, a("2026-11-18", s)), `W47 #${s}`);
    refused(await insert(db, T.attempt, a("2026-11-18", 21)), "a 21st attempt", /cap of 20|kb_badge_attempt_seq/);
    // The blackout: no row may be dated in it at all.
    await clock(db, "2026-11-25 10:05:00+00");
    await switchOn(db);
    refused(await insert(db, T.attempt, a("2026-11-25", 1)), "blackout", /kb_badge_attempt_calendar/);
    await clock(db, "2026-12-02 10:05:00+00");
    await switchOn(db);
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
    const row = (c: Classified, seq = 1, asin = "B0REFUSE01") => ({ ...obsRow(k, seq, { ...sel, asin }, "2026-11-04T10:05:01Z", c) });
    refused(await insert(db, T.obs, row(productFor("B0NOATTEMP"), 9, "B0NOATTEMP")), "no attempt", /kb_badge_obs_attempt/);
    refused(await insert(db, T.obs, row({ ...product, served_from: "canonical" })), "shown from canonical", /kb_badge_obs_shown_variation/);
    refused(await insert(db, T.obs, row({ ...product, page_state: "bot_check", bot_marker: null, badge_state: null, badge_text: null, badge_floor: null })), "bot check without marker", /kb_badge_obs_marker/);
    refused(await insert(db, T.obs, row({ ...product, bot_marker: "waf" })), "waf on product", /kb_badge_obs_marker/);
    refused(await insert(db, T.obs, row({ ...product, badge_floor: 0 })), "a floor under 1", /kb_badge_obs_floor/);
    refused(await insert(db, T.obs, row({ ...product, page_state: "timeout", http_status: 504, badge_state: null, badge_text: null, badge_floor: null, served_asin: null, served_from: null, reason_code: "no_response", page_title: null, region_hits: null, page_hits: null, unread_hits: null, other_locale: null, ratings_anchor: null, region_end: null })), "timeout with a status", /kb_badge_obs_status/);
    refused(await insert(db, T.obs, { ...row(product), presence: 0.79 }), "not a stayer", /kb_badge_obs_select/);
    refused(await insert(db, T.obs, { ...row(product), latest_rank: null }), "not on today's read", /kb_badge_obs_select/);
    refused(await insert(db, T.obs, { ...row(product), evidence_path: "beauty/US/x.html.gz" }), "evidence outside badge/", /kb_badge_obs_evidence/);
    // v3.8: no page is kept, so no observation may name one — not even where v3.7 kept them.
    refused(await insert(db, T.obs, { ...row(product), evidence_path: "badge/US/2026-11-04/01-B0REFUSE01.html.gz" }), "an evidence path", /kb_badge_obs_evidence/);
    // v3.1: a page with no verdict carrying a minimum was let through as NULL by v3's rule.
    const bot = classifyResponse(fetched(botCheckFixture("JP-face-2026-10-06-p1"), { status: 503, asin: "B0REFUSE01" }), "US", "B0REFUSE01");
    refused(await insert(db, T.obs, { ...row(bot), badge_floor: 1000, badge_text: "1K+ bought in past month" }), "a minimum on a bot check", /kb_badge_obs_floor/);
    // The same row, proper, is accepted (for a request of W46: W45's were answered above).
    accepted(await insert(db, T.obs, { ...obsRow(key("US", "2026-11-11"), 1, sel, "2026-11-11T10:05:01Z", product) }), "the proper row");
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
    for (const f of ["kb_badge_clock()", "kb_badge_attempt_gate()", "kb_badge_control_touch()", "kb_badge_stamp()"])
      refused(await as(db, "service_role", `select public.${f}`), `execute ${f}`, /permission denied|trigger functions can only be called as triggers/);
  });
}, 120_000);

describe("B10 — v3.8: no page text is kept, and the database holds the record to it", () => {
  let db: Db;
  const k = key("US", "2026-11-04");
  const sel = (seq: number, asin: string) => ({ ...pick("US", seq), asin, windowTo: "2026-11-04" });
  beforeAll(async () => {
    ({ db } = await load());
    // The gate is not under test here (its own tests are above): every attempt row this test's observations point at is let in.
    await db.exec("alter table public.kb_badge_attempt disable trigger kb_badge_attempt_gate");
    for (let seq = 1; seq <= 20; seq++)
      accepted(await insert(db, T.attempt, { ...attemptRow(k, seq, `B0PRIVAT${String(seq).padStart(2, "0")}`) }), `attempt ${seq}`);
  }, 60_000);

  it("the observation table's text columns: every one a code, an ASIN, a date, a host and path or a hash — but the product title and the badge text", async () => {
    const { rows } = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'kb_badge_obs' and data_type = 'text' order by column_name`,
    );
    expect(rows.map((r) => r.column_name)).toEqual([
      "asin", "badge_state", "badge_text", "body_sha256", "bot_marker", "canonical_asin", "evidence_path", "final_host", "final_path", "marketplace",
      "page_state", "page_title", "reason_code", "redirect_to", "region_end", "served_asin", "served_from",
    ]);
  });

  it("every private page shape of four review rounds: its row is accepted, and nothing stored holds a person's words or name", async () => {
    const pages = privatePages();
    expect(pages.length).toBeLessThanOrEqual(20);
    for (const [i, f] of pages.entries()) {
      const seq = i + 1;
      const asin = `B0PRIVAT${String(seq).padStart(2, "0")}`;
      const html = f.html.replaceAll("B0TESTUS01", asin);
      const c = classifyResponse(fetched(html, { asin }), "US", asin);
      accepted(await insert(db, T.obs, { ...obsRow(k, seq, sel(seq, asin), "2026-11-04T10:05:01Z", c) }), f.name);
    }
    const { rows } = await db.query<Record<string, unknown>>("select * from public.kb_badge_obs");
    expect(rows).toHaveLength(pages.length);
    expect(JSON.stringify(rows)).not.toMatch(PRIVATE_TEXT);
    for (const r of rows) {
      expect(r.evidence_path).toBeNull();
      if (r.badge_state !== "shown") expect(r.badge_text).toBeNull();
    }
  });

  it("refuses an evidence path, a badge text with no shown badge or in words not the badge's own, a title off a product page, a reason that does not fit, missing counts, an address with a query", async () => {
    const asin = "B0PRIVAT20";
    const product = classifyResponse(fetched(productPage({ asin }), { asin }), "US", asin);
    expect(product).toMatchObject({ page_state: "product", badge_state: "shown", reason_code: "one_floor" });
    const row = (c: Partial<Classified>) => ({ ...obsRow(k, 20, sel(20, asin), "2026-11-04T10:05:01Z", { ...product, ...c }) });
    const no = async (extra: Record<string, unknown>, what: string, rule: RegExp) => refused(await insert(db, T.obs, { ...row({}), ...extra }), what, rule);
    await no({ evidence_path: "badge/US/2026-11-04/20-B0PRIVAT20.html.gz" }, "an evidence path", /kb_badge_obs_evidence/);
    // The matched string is stored only with a shown badge (obsRow drops it too; the database holds it whatever is sent).
    await no({ badge_state: "unparsed", reason_code: "unread_text", badge_floor: null }, "a badge text on an unparsed page", /kb_badge_obs_floor/);
    await no({ badge_state: "absent", reason_code: "no_hit", badge_floor: null }, "a badge text on an absent page", /kb_badge_obs_floor/);
    for (const text of ["Jane said 1K+ bought in past month", "1K+ bought in past month. I bought it for my mom", "<span>1K+ bought in past month</span>", "PRIVATE-NAME"])
      await no({ badge_text: text }, `free text as the badge: ${text}`, /kb_badge_obs_text/);
    await no({ badge_text: "過去1か月で2000点以上購入されました" }, "Japan's words on a US row", /kb_badge_obs_text/);
    await no({ page_title: "x".repeat(401) }, "a title over 400 characters", /kb_badge_obs_title/);
    await no({ reason_code: "no_hit" }, "shown with the absent reason", /kb_badge_obs_reason/);
    await no({ reason_code: null }, "no reason", /kb_badge_obs_reason/);
    await no({ reason_code: "PRIVATE-REASON" }, "a reason not on the list", /kb_badge_obs_reason/);
    await no({ unread_hits: null }, "a product page with no counts", /kb_badge_obs_parse/);
    await no({ region_end: "elsewhere" }, "an unknown block end", /kb_badge_obs_parse/);
    await no({ final_path: "/dp/B0PRIVAT20?ref=PRIVATE" }, "a path with a query", /kb_badge_obs_answer/);
    await no({ final_host: null }, "a path with no host", /kb_badge_obs_answer/);
    await no({ body_sha256: "not a hash" }, "a hash that is not one", /kb_badge_obs_answer/);
    await no({ body_sha256: null }, "a length with no hash", /kb_badge_obs_answer/);
    // A title, counts or a badge text on an answer that is not a product page.
    const bot = classifyResponse(fetched(botCheckFixture("JP-face-2026-10-06-p1"), { status: 503, asin }), "US", asin);
    expect(bot).toMatchObject({ page_state: "bot_check", reason_code: "status_marker", page_title: null, region_hits: null });
    const botRow = { ...obsRow(k, 20, sel(20, asin), "2026-11-04T10:05:01Z", bot) };
    refused(await insert(db, T.obs, { ...botRow, page_title: "Snail Mucin" }), "a title on a bot check", /kb_badge_obs_title/);
    refused(await insert(db, T.obs, { ...botRow, region_hits: 0, page_hits: 0 }), "counts on a bot check", /kb_badge_obs_parse/);
    refused(await insert(db, T.obs, { ...botRow, reason_code: "redirect" }), "a redirect's reason on a bot check", /kb_badge_obs_reason/);
    // The proper rows are accepted.
    accepted(await insert(db, T.obs, botRow), "the bot check, proper");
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
