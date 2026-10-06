import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";

/**
 * The import store's "do the tables exist" probe, run through the REAL
 * supabase-js client against a stand-in for PostgREST's HTTP answers — the
 * cron's 200 'not_configured' rests on it, and a mocked probe cannot see how
 * the client reads an answer.
 *
 * The case that mattered: PostgREST answers a missing table with a 404 and a
 * PGRST205 body; a HEAD answer carries no body, and supabase-js turns a 404
 * with an empty body into a 204 with no error. A HEAD probe therefore said
 * "present" before the SQL had run.
 */
type Answer = { status: number; body?: string };
const fake = vi.hoisted(() => ({
  configured: true,
  answer: (_table: string, _method: string): { status: number; body?: string } => ({ status: 200, body: "[]" }),
  requests: [] as { table: string; method: string }[],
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
              const a = fake.answer(table, method);
              // A HEAD answer never has a body, as on the wire.
              return new Response(method === "HEAD" ? null : (a.body ?? null), { status: a.status, headers: { "content-type": "application/json" } });
            },
          },
        })
      : null,
}));

const { importTablesReady } = await import("../importStore.supabase");

const PGRST205 = (table: string) =>
  JSON.stringify({ code: "PGRST205", details: null, hint: null, message: `Could not find the table 'public.${table}' in the schema cache` });

beforeEach(() => {
  fake.configured = true;
  fake.requests = [];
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
