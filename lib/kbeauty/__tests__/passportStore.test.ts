import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The shared reader of the passport's views (passportStore.supabase.ts),
 * created by the Track record: explicit columns, paged with an exact count and
 * a unique order, never a HEAD count; ASINs asked for in chunks.
 */
const fake = vi.hoisted(() => ({
  calls: [] as { table: string; op: string; args: unknown[] }[],
  respond: (_table: string, _chain: { op: string; args: unknown[] }[]): unknown => ({ data: [], error: null, count: 0 }),
}));

vi.mock("@/lib/biopharma/supabaseClient", () => ({
  getSupabaseAdmin: () => ({
    from: (table: string) => {
      const chain: { op: string; args: unknown[] }[] = [];
      const b: Record<string, unknown> = {};
      for (const op of ["select", "eq", "in", "order", "range"]) {
        b[op] = (...args: unknown[]) => {
          chain.push({ op, args });
          fake.calls.push({ table, op, args });
          return b;
        };
      }
      b.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) => Promise.resolve(fake.respond(table, chain)).then(ok, fail);
      return b;
    },
  }),
}));

const { LANE_DAY_BASE, readLaneDays, readListingSpans, SPAN_CHUNK } = await import("../passportStore.supabase");

beforeEach(() => {
  fake.calls.length = 0;
  fake.respond = () => ({ data: [], error: null, count: 0 });
});

const row = (i: number) => ({ marketplace: "US", node: "beauty", capture_date: `2026-${String(1 + Math.floor(i / 28)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`, slots: 100, ranks: 100 });

describe("readLaneDays", () => {
  it("selects exactly the base columns with an exact count, filters the lists, orders by the view's key, and pages: 1,001 rows in 2 requests", async () => {
    const all = Array.from({ length: 1001 }, (_, i) => row(i));
    fake.respond = (_t, chain) => {
      const [from, to] = chain.find((c) => c.op === "range")!.args as [number, number];
      return { data: all.slice(from, to + 1), error: null, count: all.length };
    };
    const rows = await readLaneDays(["beauty", "beauty/face", "beauty/makeup"]);
    expect(rows).toHaveLength(1001);
    expect(LANE_DAY_BASE).toBe("marketplace,node,capture_date,slots,ranks");
    const selects = fake.calls.filter((c) => c.op === "select");
    expect(selects).toHaveLength(2);
    for (const s of selects) {
      expect(s.table).toBe("kb_lane_day");
      expect(s.args).toEqual([LANE_DAY_BASE, { count: "exact" }]);
    }
    expect(fake.calls.filter((c) => c.op === "in").map((c) => c.args)).toEqual([
      ["node", ["beauty", "beauty/face", "beauty/makeup"]],
      ["node", ["beauty", "beauty/face", "beauty/makeup"]],
    ]);
    expect(fake.calls.filter((c) => c.op === "order").slice(0, 3).map((c) => c.args[0])).toEqual(["marketplace", "node", "capture_date"]);
    expect(fake.calls.filter((c) => c.op === "range").map((c) => c.args)).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it("passes a wider column set through for the passport, never '*'", async () => {
    await readLaneDays(["beauty"], `${LANE_DAY_BASE},listings,prev_date,prev_listings,gone`);
    expect(fake.calls.find((c) => c.op === "select")!.args[0]).toBe("marketplace,node,capture_date,slots,ranks,listings,prev_date,prev_listings,gone");
  });

  it("throws the view's own message when it is missing, so the route answers not provisioned", async () => {
    fake.respond = () => ({ data: null, error: { message: "Could not find the table 'public.kb_lane_day' in the schema cache" }, count: null });
    await expect(readLaneDays(["beauty"])).rejects.toThrow(/schema cache/);
  });

  it("never asks for a HEAD count, and never selects '*'", () => {
    const src = fs.readFileSync(path.resolve(__dirname, "../passportStore.supabase.ts"), "utf8");
    expect(src).not.toMatch(/head:\s*true/);
    expect(src).not.toMatch(/select\(\s*["'`]\*/);
  });
});

describe("readListingSpans", () => {
  it("reads first dates for one lane's ASINs, at most 150 an request, ordered by ASIN", async () => {
    const asins = Array.from({ length: 160 }, (_, i) => `B${String(i).padStart(9, "0")}`);
    fake.respond = (_t, chain) => {
      const ask = chain.find((c) => c.op === "in")!.args[1] as string[];
      return { data: ask.map((a) => ({ asin: a, first_date: "2026-07-26" })), error: null, count: ask.length };
    };
    const spans = await readListingSpans("beauty", "US", [...asins, asins[0]]);
    expect(Object.keys(spans)).toHaveLength(160);
    expect(SPAN_CHUNK).toBe(150);
    expect(fake.calls.filter((c) => c.op === "in").map((c) => (c.args[1] as string[]).length)).toEqual([150, 10]);
    expect(fake.calls.filter((c) => c.op === "select").every((c) => c.table === "kb_listing_span" && c.args[0] === "asin,first_date")).toBe(true);
    expect(fake.calls.filter((c) => c.op === "eq").map((c) => c.args)).toEqual([
      ["node", "beauty"],
      ["marketplace", "US"],
      ["node", "beauty"],
      ["marketplace", "US"],
    ]);
  });
});
