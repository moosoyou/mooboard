import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The store's side of keeping the category lists off the board until the
 * Categories view exists, and of reading them right once it does:
 *
 *   - the Unmapped queue reads the board's lists only;
 *   - a category list's titles stay out of the shared ASIN cache;
 *   - a history read validates each ladder against its own node's depth.
 *
 * A minimal stand-in for the supabase-js builder records every call; each
 * chain resolves through `respond`.
 */
interface Call { table: string; op: string; args: unknown[] }
const fake = vi.hoisted(() => ({
  calls: [] as { table: string; op: string; args: unknown[] }[],
  respond: (_table: string, _calls: { op: string; args: unknown[] }[]): unknown => ({ data: [], error: null, count: 0 }),
}));

vi.mock("@/lib/biopharma/supabaseClient", () => ({
  getSupabaseAdmin: () => ({
    from: (table: string) => {
      const chain: { op: string; args: unknown[] }[] = [];
      const b: Record<string, unknown> = {};
      for (const op of ["select", "eq", "in", "gte", "like", "order", "limit", "range", "upsert", "insert"]) {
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

const { getCandidateWindow, getHistory, putCapture } = await import("../shelfStore.supabase");

const callsOn = (table: string, op: string): Call[] => fake.calls.filter((c) => c.table === table && c.op === op);

beforeEach(() => {
  fake.calls.length = 0;
  fake.respond = () => ({ data: [], error: null, count: 0 });
});

describe("the Unmapped queue reads the board's lists only", () => {
  it("filters both its date index and its slot read to Beauty, Facial skin care and Makeup", async () => {
    fake.respond = (table) =>
      table === "kb_run" ? { data: [{ capture_date: "2026-10-12" }], error: null } : { data: [], error: null, count: 0 };
    await getCandidateWindow(7);
    const nodeFilters = fake.calls.filter((c) => c.op === "in" && c.args[0] === "node");
    expect(nodeFilters.map((c) => c.table).sort()).toEqual(["kb_run", "kb_slot"]);
    for (const c of nodeFilters) expect(c.args[1]).toEqual(["beauty", "beauty/face", "beauty/makeup"]);
  });
});

describe("putCapture", () => {
  const capture = {
    marketplace: "UK",
    node: "beauty/face-sun",
    date: "2026-10-12",
    expectedSlots: 50,
    slots: [
      { rank: 1, asin: "B000000001", title: "d'Alba Waterfull Essence Sun Cream" },
      { rank: 2, asin: "B000000002" },
    ],
  };

  it("banks a category list's ladder and observations, never its titles into the shared cache", async () => {
    await putCapture(capture, { cacheTitles: false });
    expect(callsOn("kb_slot", "upsert")).toHaveLength(1);
    expect(callsOn("kb_asin_obs", "upsert")).toHaveLength(1);
    expect(callsOn("kb_asin", "upsert")).toHaveLength(0);
  });

  it("caches a broad list's titles, as before", async () => {
    await putCapture({ ...capture, node: "beauty/face", expectedSlots: 100 });
    expect(callsOn("kb_asin", "upsert")).toHaveLength(1);
  });
});

describe("getHistory validates against the node's own depth", () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ capture_date: "2026-10-12", rank: i + 1, asin: `B${String(i + 1).padStart(9, "0")}` }));

  it.each([
    ["beauty/face-sun", 50],
    ["beauty/face", 100],
    ["beauty/makeup", 100],
  ] as const)("%s → %i expected slots", async (node, expected) => {
    fake.respond = (table, chain) => {
      if (table !== "kb_slot") return { data: [], error: null, count: 0 };
      const market = chain.find((c) => c.op === "eq" && c.args[0] === "marketplace")?.args[1];
      return market === "UK" ? { data: rows(50), error: null, count: 50 } : { data: [], error: null, count: 0 };
    };
    const read = await getHistory(node, 30);
    expect(read.captures.UK["2026-10-12"].expectedSlots).toBe(expected);
  });
});
