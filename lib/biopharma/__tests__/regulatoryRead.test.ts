import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * End-to-end through the open read: route → Supabase store → a recording fake
 * of the PostgREST query builder. Pins the query the route actually issues
 * (per-window cap, exact count, a unique-key tiebreaker) and the `truncated`
 * flag it derives — the 90d window used to be clipped at 200 of 283 rows with
 * nothing in the payload to say so.
 */

type Call = [method: string, args: unknown[]];
type Result = { data: unknown[] | null; error: { message: string } | null; count: number | null };

const fake = vi.hoisted(() => ({
  calls: [] as [string, unknown[]][],
  result: { data: [], error: null, count: 0 } as {
    data: unknown[] | null;
    error: { message: string } | null;
    count: number | null;
  },
}));

vi.mock("../supabaseClient", () => {
  const builder: Record<string, unknown> = {};
  for (const m of ["from", "select", "gte", "order", "limit", "in"]) {
    builder[m] = (...args: unknown[]) => {
      fake.calls.push([m, args]);
      return builder;
    };
  }
  // Awaiting the builder runs the query.
  builder.then = (resolve: (r: unknown) => unknown, reject: (e: unknown) => unknown) =>
    Promise.resolve(fake.result).then(resolve, reject);
  return { getSupabaseAdmin: () => builder };
});

const { GET } = await import("@/app/api/biopharma/regulatory/route");

function row(i: number, date: string) {
  return {
    natural_key: `fda:${String(i).padStart(4, "0")}`,
    agency: "FDA",
    action_type: "label-expansion",
    severity: "low",
    drug_name: `Drug ${i}`,
    generic_name: null,
    sponsor: null,
    ticker: null,
    label: `Label ${i}`,
    indication_text: null,
    decision_date: date,
    source_name: "openFDA",
    source_url: null,
  };
}

function serve(result: Result) {
  fake.result = result;
}

async function read(query: string) {
  const res = await GET(new Request(`https://mooboard.test/api/biopharma/regulatory${query}`));
  return { res, body: await res.json() };
}

const callsOf = (method: string): Call[] => fake.calls.filter(([m]) => m === method);

beforeEach(() => {
  fake.calls = [];
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-09-27T15:30:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("GET /api/biopharma/regulatory", () => {
  it("serves the whole 90d window under its own cap, with truncated=false", async () => {
    const rows = Array.from({ length: 283 }, (_, i) => row(i, "2026-08-01"));
    serve({ data: rows, error: null, count: 283 });
    const { body } = await read("?window=90d");

    expect(callsOf("limit")).toEqual([["limit", [900]]]);
    expect(callsOf("gte")).toEqual([["gte", ["decision_date", "2026-06-29"]]]);
    expect(body.events).toHaveLength(283);
    expect(body.truncated).toBe(false);
    expect(body.total).toBe(283);
  });

  it("flags truncation when the window holds more rows than were served", async () => {
    const rows = Array.from({ length: 900 }, (_, i) => row(i, "2026-08-01"));
    serve({ data: rows, error: null, count: 1043 });
    const { body } = await read("?window=90d");

    expect(body.events).toHaveLength(900);
    expect(body.truncated).toBe(true);
    expect(body.total).toBe(1043);
  });

  it("uses the 30d cap for the default and for unknown windows", async () => {
    serve({ data: [], error: null, count: 0 });
    await read("");
    await read("?window=365d");
    expect(callsOf("limit")).toEqual([
      ["limit", [300]],
      ["limit", [300]],
    ]);
    expect(callsOf("gte").map(([, a]) => a[1])).toEqual(["2026-08-28", "2026-08-28"]);
  });

  it("asks for the exact count and orders by date, then the unique natural_key", async () => {
    serve({ data: [], error: null, count: 0 });
    await read("?window=90d");

    const [[, selectArgs]] = callsOf("select");
    expect(selectArgs[1]).toEqual({ count: "exact" });
    expect(callsOf("order")).toEqual([
      ["order", ["decision_date", { ascending: false }]],
      ["order", ["natural_key", { ascending: true }]],
    ]);
  });

  it("keeps the severity filter server-side and counted", async () => {
    serve({ data: [], error: null, count: 0 });
    await read("?window=90d&severity=high,bogus");
    expect(callsOf("in")).toEqual([["in", ["severity", ["high"]]]]);
  });

  // A failed read used to come back as an empty 200 with the public CDN cache
  // below — "no decisions" for up to 75 minutes after one Supabase blip.
  it("answers a failed read with an uncached 500, never an empty window", async () => {
    serve({ data: null, error: { message: "boom" }, count: null });
    const { res } = await read("?window=90d");
    expect(res.status).toBe(500);
    expect(res.headers.get("Cache-Control")).toBeNull();
  });

  it("keeps the CDN caching the panel relies on", async () => {
    serve({ data: [], error: null, count: 0 });
    const { res } = await read("?window=90d");
    expect(res.headers.get("Cache-Control")).toBe("public, s-maxage=900, stale-while-revalidate=3600");
  });
});
