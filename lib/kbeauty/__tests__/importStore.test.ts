import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";

/**
 * The import store's "do the tables exist" probe, and its writer, run through
 * the REAL supabase-js client against a stand-in for PostgREST's HTTP answers —
 * the cron's 200 'not_configured' rests on the probe, and a mocked probe cannot
 * see how the client reads an answer.
 *
 * The case that mattered: PostgREST answers a missing table with a 404 and a
 * PGRST205 body; a HEAD answer carries no body, and supabase-js turns a 404
 * with an empty body into a 204 with no error. A HEAD probe therefore said
 * "present" before the SQL had run.
 */
type Answer = { status: number; body?: string; headers?: Record<string, string>; delayMs?: number };
const fake = vi.hoisted(() => ({
  configured: true,
  answer: (_table: string, _method: string, _url: URL): { status: number; body?: string; headers?: Record<string, string>; delayMs?: number } => ({ status: 200, body: "[]" }),
  requests: [] as { table: string; method: string }[],
  /** Each request's URL, as sent. */
  urls: [] as URL[],
  /** Each write's rows, as sent. */
  bodies: [] as { partner: string; period: string }[][],
}));

vi.mock("@/lib/biopharma/supabaseClient", () => ({
  getSupabaseAdmin: () =>
    fake.configured
      ? createClient("https://example.supabase.co", "service-role-test", {
          auth: { persistSession: false, autoRefreshToken: false },
          global: {
            fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
              const url = new URL(String(input));
              const table = url.pathname.split("/").pop()!;
              const method = init?.method ?? "GET";
              fake.requests.push({ table, method });
              fake.urls.push(url);
              if (method === "POST") fake.bodies.push(JSON.parse(String(init?.body)));
              const a = fake.answer(table, method, url);
              if (a.delayMs) await new Promise((r) => setTimeout(r, a.delayMs));
              // A HEAD answer never has a body, as on the wire.
              return new Response(method === "HEAD" ? null : (a.body ?? null), { status: a.status, headers: { "content-type": "application/json", ...a.headers } });
            },
          },
        })
      : null,
}));

const { importTablesReady, kgColumnMissing, readAllImportObs, readImportObs, supabaseImportStore } = await import("../importStore.supabase");

const PGRST205 = (table: string) =>
  JSON.stringify({ code: "PGRST205", details: null, hint: null, message: `Could not find the table 'public.${table}' in the schema cache` });

beforeEach(() => {
  fake.configured = true;
  fake.requests = [];
  fake.urls = [];
  fake.bodies = [];
  fake.answer = () => ({ status: 200, body: "[]" });
});

describe("importTablesReady", () => {
  it("is false before the SQL has run — PostgREST's 404 with its PGRST205 body — and probes with a GET, which carries that body", async () => {
    fake.answer = (t) => ({ status: 404, body: PGRST205(t) });
    await expect(importTablesReady()).resolves.toBe(false);
    expect(fake.requests.map((r) => r.method)).toEqual(["GET"]);
  });

  it("is false on a 404 with an empty body (which supabase-js reports as a 204 with no error)", async () => {
    fake.answer = () => ({ status: 404, body: "" });
    await expect(importTablesReady()).resolves.toBe(false);
  });

  it("is false on an older PostgREST's 'relation does not exist'", async () => {
    fake.answer = (t) => ({ status: 404, body: JSON.stringify({ code: "42P01", message: `relation "public.${t}" does not exist` }) });
    await expect(importTablesReady()).resolves.toBe(false);
  });

  it("is false when only one of the two tables exists", async () => {
    fake.answer = (t) => (t === "kb_import_runs" ? { status: 404, body: PGRST205(t) } : { status: 200, body: "[]" });
    await expect(importTablesReady()).resolves.toBe(false);
    expect(fake.requests.map((r) => r.table)).toEqual(["kb_import_obs", "kb_import_runs"]);
  });

  it("is true when both tables answer 200 — empty or not", async () => {
    fake.answer = (t) => ({ status: 200, body: t === "kb_import_obs" ? "[]" : JSON.stringify([{ source: "estat" }]) });
    await expect(importTablesReady()).resolves.toBe(true);
    expect(fake.requests).toEqual([
      { table: "kb_import_obs", method: "GET" },
      { table: "kb_import_runs", method: "GET" },
    ]);
  });

  it("is false when Supabase is not configured, without a request", async () => {
    fake.configured = false;
    await expect(importTablesReady()).resolves.toBe(false);
    expect(fake.requests).toEqual([]);
  });

  it("throws on anything else — a missing grant or a store that is down is loud, never 'not configured'", async () => {
    const answers: Answer[] = [
      { status: 403, body: JSON.stringify({ code: "42501", message: "permission denied for table kb_import_obs" }) },
      { status: 500, body: "" },
      // (Not 503 or 520: supabase-js retries those itself, with backoff.)
      { status: 502, body: "upstream connect error" },
    ];
    for (const a of answers) {
      fake.answer = () => a;
      await expect(importTablesReady(), `HTTP ${a.status}`).rejects.toThrow(/kb_import_obs probe failed/);
    }
  });
});

describe("upsertObs", () => {
  it("writes whole months per request, so a request that fails leaves no month half written", async () => {
    // Three EU months of 200 rows, in the planner's old partner-first order: 500-row slices would have cut Mar 2026 in two.
    const rows = ["2026-01", "2026-02", "2026-03"]
      .flatMap((period) =>
        Array.from({ length: 200 }, (_, k) => ({
          source: "comext" as const,
          reporter: "EU27" as const,
          partner: k === 0 ? "EXT_EU27_2020" : `P${String(k).padStart(3, "0")}`,
          hs: "3304" as const,
          period,
          value: 1,
          currency: "EUR" as const,
        })),
      )
      .sort((a, b) => a.partner.localeCompare(b.partner) || a.period.localeCompare(b.period));
    let posts = 0;
    fake.answer = (_t, method) => (method === "POST" && ++posts === 2 ? { status: 500, body: JSON.stringify({ code: "XX000", message: "the second write failed" }) } : { status: 201, body: "" });
    await expect(supabaseImportStore.upsertObs(rows)).rejects.toThrow(/kb_import_obs upsert failed: the second write failed/);
    const months = fake.bodies.map((b) => [...new Set(b.map((r) => r.period))].join(",") + ` ${b.length}`);
    // Jan and Feb went whole, in one statement; Mar went whole in the one that failed — never part of a month in each.
    expect(months).toEqual(["2026-01,2026-02 400", "2026-03 200"]);
    for (const b of fake.bodies) expect(b.filter((r) => r.partner === "EXT_EU27_2020")).toHaveLength(new Set(b.map((r) => r.period)).size);
  });
});

describe("the kg column — either order with scripts/kbeauty-imports-koreas-share.sql", () => {
  /** Postgres's answer, through PostgREST, to a select naming a column the table does not have yet. */
  const NO_KG = { status: 400, body: JSON.stringify({ code: "42703", details: null, hint: null, message: "column kb_import_obs.kg does not exist" }) };
  const ROWS = [
    { reporter: "JP", partner: "103", period: "2026-08", value: 12_000_000, kg: 1_500 },
    { reporter: "JP", partner: "105", period: "2026-08", value: 4_000_000, kg: null },
  ];
  /** A table with or without kg: a select naming it fails without it; the rows come back with only the columns asked for. */
  const table = (hasKg: boolean) => (_t: string, method: string, url: URL) => {
    const cols = (url.searchParams.get("select") ?? "").split(",");
    if (method === "GET" && cols.includes("kg") && !hasKg) return NO_KG;
    return { status: 200, body: JSON.stringify(ROWS.map((r) => Object.fromEntries(cols.map((c) => [c, r[c as keyof typeof r]])))) };
  };

  it("tells the kg column's absence from anything else", () => {
    expect(kgColumnMissing("kb_import_obs read failed: column kb_import_obs.kg does not exist")).toBe(true);
    expect(kgColumnMissing("Could not find the 'kg' column of 'kb_import_obs' in the schema cache")).toBe(true);
    expect(kgColumnMissing('column "kg" does not exist')).toBe(true);
    expect(kgColumnMissing("column kb_import_obs.kgs does not exist")).toBe(false);
    expect(kgColumnMissing('relation "public.kb_import_obs" does not exist')).toBe(false);
    expect(kgColumnMissing("permission denied for table kb_import_obs")).toBe(false);
  });

  it("before the SQL, the read route's read asks for kg, meets 42703, and reads again without it — rows with no kg, never a failure or 'not provisioned'", async () => {
    fake.answer = table(false);
    const rows = await readImportObs("JP");
    expect(rows).toEqual([
      { reporter: "JP", partner: "103", period: "2026-08", value: 12_000_000 },
      { reporter: "JP", partner: "105", period: "2026-08", value: 4_000_000 },
    ]);
    expect(rows.some((r) => "kg" in r)).toBe(false);
    expect(fake.urls.map((u) => u.searchParams.get("select"))).toEqual(["reporter,partner,period,value,kg", "reporter,partner,period,value"]);
  });

  it("after the SQL, one read with kg: a number, or null where none is stored", async () => {
    fake.answer = table(true);
    const rows = await readImportObs("JP");
    expect(rows.map((r) => r.kg)).toEqual([1_500, null]);
    expect(fake.urls).toHaveLength(1);
  });

  it("any other failure is still loud", async () => {
    fake.answer = () => ({ status: 500, body: JSON.stringify({ code: "XX000", message: "the store is down" }) });
    await expect(readImportObs("JP")).rejects.toThrow(/the store is down/);
  });

  it("the writer's month read: with kg once it exists, without it before — and never asks for it unless told to", async () => {
    fake.answer = table(false);
    expect(await supabaseImportStore.readMonths({ source: "estat", reporter: "JP", periods: ["2026-08"], kg: true })).toEqual([
      { partner: "103", period: "2026-08", value: 12_000_000 },
      { partner: "105", period: "2026-08", value: 4_000_000 },
    ]);
    fake.urls = [];
    await supabaseImportStore.readMonths({ source: "estat", reporter: "JP", periods: ["2026-08"] });
    expect(fake.urls.map((u) => u.searchParams.get("select"))).toEqual(["reporter,partner,period,value"]);
    fake.answer = table(true);
    expect((await supabaseImportStore.readMonths({ source: "estat", reporter: "JP", periods: ["2026-08"], kg: true })).map((r) => r.kg)).toEqual([1_500, null]);
  });

  it("kgStored: false before the SQL, true after, loud on anything else — by a GET of the column alone", async () => {
    fake.answer = table(false);
    await expect(supabaseImportStore.kgStored!()).resolves.toBe(false);
    expect(fake.requests.map((r) => r.method)).toEqual(["GET"]);
    expect(fake.urls[0].searchParams.get("select")).toBe("kg");
    fake.answer = table(true);
    await expect(supabaseImportStore.kgStored!()).resolves.toBe(true);
    fake.answer = () => ({ status: 403, body: JSON.stringify({ code: "42501", message: "permission denied for table kb_import_obs" }) });
    await expect(supabaseImportStore.kgStored!()).rejects.toThrow(/kb_import_obs kg probe failed/);
  });

  it("writes kg only when the rows carry it — a row without it names no kg column, so PostgREST cannot refuse it before the SQL", async () => {
    fake.answer = () => ({ status: 201, body: "" });
    const row = { source: "estat" as const, reporter: "JP" as const, partner: "103", hs: "3304" as const, period: "2026-08", value: 1, currency: "JPY" as const };
    await supabaseImportStore.upsertObs([row]);
    await supabaseImportStore.upsertObs([{ ...row, kg: 2 }]);
    const columns = fake.urls.map((u) => u.searchParams.get("columns") ?? "");
    expect(columns[0]).not.toContain("kg");
    expect(columns[1]).toContain('"kg"');
  });
});

describe("fileBanked", () => {
  it("asks for one run of the source naming the tag — an array element, quoted — leaving out layout_changed runs, with no window of recent runs", async () => {
    const tag = "nfdh:imports.csv@2026-07-07/694dba38";
    fake.answer = () => ({ status: 200, body: JSON.stringify([{ ran_at: "2026-07-08T12:30:00Z" }]) });
    await expect(supabaseImportStore.fileBanked!("nfdh", tag)).resolves.toBe(true);
    const url = fake.urls[0];
    expect(url.pathname).toMatch(/\/kb_import_runs$/);
    expect(url.searchParams.get("source")).toBe("eq.nfdh");
    expect(url.searchParams.get("status")).toBe("neq.layout_changed");
    expect(url.searchParams.get("files")).toBe(`cs.{"${tag}"}`);
    expect(url.searchParams.get("limit")).toBe("1");
    expect(url.searchParams.get("order")).toBeNull();
    fake.answer = () => ({ status: 200, body: "[]" });
    await expect(supabaseImportStore.fileBanked!("nfdh", tag)).resolves.toBe(false);
    fake.answer = () => ({ status: 500, body: JSON.stringify({ message: "timeout" }) });
    await expect(supabaseImportStore.fileBanked!("nfdh", tag)).rejects.toThrow(/kb_import_runs read/);
  });
});

describe("a reporter's read — its pages side by side, through the real client", () => {
  type Row = { reporter: string; partner: string; period: string; value: number; kg: number | null };
  /** `n` rows of a reporter in the read's order (partner, then period), as the table holds them. */
  const bank = (reporter: string, n: number): Row[] =>
    Array.from({ length: n }, (_, i) => ({
      reporter,
      partner: `P${String(Math.floor(i / 200)).padStart(3, "0")}`,
      period: `${2010 + Math.floor((i % 200) / 12)}-${String((i % 12) + 1).padStart(2, "0")}`,
      value: 1_000 + i,
      kg: i % 7 === 0 ? null : i,
    }));
  /** Pages answer late, in an order unrelated to the order asked for. */
  const late = (offset: number) => [9, 2, 14, 5, 0, 11, 7, 3, 13, 1, 8, 12, 4, 10, 6][(offset / 1000) % 15];
  /**
   * PostgREST's paged select with count=exact: the offset/limit window of the
   * reporter's rows, only the columns asked for, its Content-Range — and,
   * before the koreas-share SQL, 42703 for a select naming kg.
   */
  const served = (banks: Record<string, Row[]>, o: { hasKg?: boolean; fail?: (offset: number) => Answer | undefined } = {}) => (_t: string, method: string, url: URL): Answer => {
    const cols = (url.searchParams.get("select") ?? "").split(",");
    if (method === "GET" && cols.includes("kg") && o.hasKg === false)
      return { status: 400, body: JSON.stringify({ code: "42703", details: null, hint: null, message: "column kb_import_obs.kg does not exist" }) };
    const rows = banks[(url.searchParams.get("reporter") ?? "").replace(/^eq\./, "")] ?? [];
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = Number(url.searchParams.get("limit") ?? rows.length);
    const failed = o.fail?.(offset);
    if (failed) return { ...failed, delayMs: late(offset) };
    const page = rows.slice(offset, offset + limit).map((r) => Object.fromEntries(cols.map((c) => [c, r[c as keyof Row]])));
    const contentRange = page.length ? `${offset}-${offset + page.length - 1}/${rows.length}` : `*/${rows.length}`;
    return { status: 200, body: JSON.stringify(page), headers: { "content-range": contentRange }, delayMs: late(offset) };
  };

  it("the US's 14,282 rows in 15 pages that arrive shuffled: every row once, in the table's order, with its weight", async () => {
    const us = bank("US", 14_282);
    fake.answer = served({ US: us });
    const rows = await readImportObs("US");
    expect(rows).toEqual(us.map((r) => ({ reporter: "US", partner: r.partner, period: r.period, value: r.value, kg: r.kg })));
    const offsets = fake.urls.map((u) => Number(u.searchParams.get("offset")));
    expect(offsets[0]).toBe(0);
    expect([...offsets].sort((a, b) => a - b)).toEqual(Array.from({ length: 15 }, (_, k) => k * 1000));
    for (const u of fake.urls) {
      expect(u.searchParams.get("order")).toBe("source.asc,partner.asc,period.asc");
      expect(u.searchParams.get("limit")).toBe("1000");
    }
  });

  it("every reporter side by side, joined JP, EU-27, US, Australia — as before", async () => {
    const banks = { JP: bank("JP", 6_126), EU27: bank("EU27", 8_983), US: bank("US", 14_282), AU: bank("AU", 3_780) };
    fake.answer = served(banks);
    const rows = await readAllImportObs();
    expect(rows.map((r) => `${r.reporter}|${r.partner}|${r.period}|${r.value}`)).toEqual(
      [...banks.JP, ...banks.EU27, ...banks.US, ...banks.AU].map((r) => `${r.reporter}|${r.partner}|${r.period}|${r.value}`),
    );
    expect(fake.urls).toHaveLength(7 + 9 + 15 + 4);
  });

  it("before the koreas-share SQL: kg's 42703 on page 0, then every page again without it — rows with no kg", async () => {
    const us = bank("US", 14_282);
    fake.answer = served({ US: us }, { hasKg: false });
    const rows = await readImportObs("US");
    expect(rows).toEqual(us.map((r) => ({ reporter: "US", partner: r.partner, period: r.period, value: r.value })));
    expect(rows.some((r) => "kg" in r)).toBe(false);
    const selects = fake.urls.map((u) => u.searchParams.get("select"));
    expect(selects[0]).toBe("reporter,partner,period,value,kg");
    expect(selects.slice(1)).toEqual(Array(15).fill("reporter,partner,period,value"));
  });

  it("a page that fails fails the read, with the message the one-page-after-another read gave", async () => {
    fake.answer = served({ US: bank("US", 14_282) }, { fail: (offset) => (offset === 9000 ? { status: 500, body: JSON.stringify({ code: "57014", message: "canceling statement due to statement timeout" }) } : undefined) });
    await expect(readImportObs("US")).rejects.toThrow(/^kb_import_obs read failed: canceling statement due to statement timeout$/);
  });

  it("rows landing mid-read: the read is made again, and the answer is the new table whole — never a row twice", async () => {
    const before = bank("US", 3_500);
    const after = [...bank("US", 3_500).slice(0, 10), { reporter: "US", partner: "P000", period: "2009-12", value: 1, kg: 1 }, ...before.slice(10)];
    let pageZeros = 0;
    const answer = served({ US: before });
    const later = served({ US: after });
    fake.answer = (t, m, url) => {
      // The write lands just after the first read's page 0 is answered.
      if (url.searchParams.get("offset") === "0") return ++pageZeros === 1 ? answer(t, m, url) : later(t, m, url);
      return later(t, m, url);
    };
    const rows = await readImportObs("US");
    expect(rows.map((r) => r.value)).toEqual(after.map((r) => r.value));
    expect(pageZeros).toBe(2);
  });
});
