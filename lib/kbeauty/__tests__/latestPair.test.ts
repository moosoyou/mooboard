import { describe, expect, it, vi } from "vitest";

/**
 * getLatestPair reads its markets CONCURRENTLY now (it was eighteen serial
 * round trips, 7-12 s per ladders load in production). Two things must not
 * have changed with it: the order of `latest` — the payload's market order and
 * the route's `capturedAt` — and a ceiling on how many markets are in flight.
 *
 * A minimal stand-in for the supabase-js query builder: every chain resolves
 * through `respond`, which answers per table/filter after a per-market delay.
 * By default the delay makes the markets FINISH in the reverse of their listed
 * order.
 */
interface Query { table: string; cols: string; eq: Record<string, unknown> }
const fake = vi.hoisted(() => ({ respond: (_q: Query): Promise<unknown> => Promise.resolve({ data: [], error: null }) }));

vi.mock("@/lib/biopharma/supabaseClient", () => ({
  getSupabaseAdmin: () => ({
    from: (table: string) => {
      const q: Query = { table, cols: "", eq: {} };
      const b = {
        select: (cols: string) => ((q.cols = cols), b),
        eq: (k: string, v: unknown) => ((q.eq[k] = v), b),
        order: () => b,
        limit: () => b,
        range: () => b,
        then: (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) => fake.respond(q).then(ok, fail),
      };
      return b;
    },
  }),
}));

const { getLatestPair, hasBankedData } = await import("../shelfStore.supabase");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Markets in the order the ASIN cache lists them (it is sorted by asin).
 *  `delayOf` defaults to "first-listed finishes last". */
function world(markets: string[], delayOf: (m: string) => number = (m) => (markets.length - markets.indexOf(m)) * 5) {
  // Markets with at least one request open, and how many each has. Counted per
  // MARKET, not per request: one market has up to two slot reads open at once,
  // so a raw request count cannot tell six markets from, say, eleven.
  const open = new Map<string, number>();
  let peakMarkets = 0;
  fake.respond = async (q) => {
    if (q.table === "kb_asin") {
      const data = markets.map((m, i) => ({ asin: `A${i}`, marketplace: m, title: `title ${m}`, rating: null, reviews: null, image: null }));
      return { data, error: null, count: data.length };
    }
    const m = String(q.eq.marketplace);
    open.set(m, (open.get(m) ?? 0) + 1);
    peakMarkets = Math.max(peakMarkets, open.size);
    try {
      await sleep(delayOf(m));
      if (q.cols === "capture_date") return { data: [{ capture_date: "2026-09-27" }, { capture_date: "2026-09-26" }], error: null };
      return { data: [{ rank: 1, asin: `A${markets.indexOf(m)}` }], error: null };
    } finally {
      const left = (open.get(m) ?? 1) - 1;
      if (left > 0) open.set(m, left);
      else open.delete(m);
    }
  };
  return { peakMarkets: () => peakMarkets };
}

describe("getLatestPair, read concurrently", () => {
  it("keeps the listed market order even when markets finish in reverse", async () => {
    world(["DE", "UK", "ES", "US", "JP", "FR"]);
    const { latest, prior } = await getLatestPair();
    expect(Object.keys(latest)).toEqual(["DE", "UK", "ES", "US", "JP", "FR"]);
    expect(Object.keys(prior)).toEqual(["DE", "UK", "ES", "US", "JP", "FR"]);
    expect(latest.DE.date).toBe("2026-09-27");
    expect(prior.DE.date).toBe("2026-09-26");
    // Still hydrated from the cache.
    expect(latest.JP.slots[0]).toMatchObject({ rank: 1, asin: "A4", title: "title JP" });
  });

  it("bounds how many markets are in flight", async () => {
    // Thirteen markets, more than twice the cap of six, all equally slow. The
    // earlier version of this test staggered the delays and counted requests,
    // and an uncapped Promise.all peaked at the same 11 as the capped read, so
    // the test could not catch the regression it is named for. Here the
    // uncapped read opens all thirteen markets at once; the capped one never
    // has more than six open.
    const markets = Array.from({ length: 13 }, (_, i) => `M${String(i).padStart(2, "0")}`);
    const w = world(markets, () => 5);
    const { latest, prior } = await getLatestPair();
    expect(Object.keys(latest)).toEqual(markets);
    expect(Object.keys(prior)).toEqual(markets);
    // Exactly six: never more (the cap), and not one at a time either (the
    // concurrency this change exists for).
    expect(w.peakMarkets()).toBe(6);
  });

  it("still fails loud when one market's read fails", async () => {
    world(["DE", "UK"]);
    const ok = fake.respond;
    fake.respond = async (q) => (q.eq.marketplace === "UK" && q.cols === "rank,asin" ? { data: null, error: { message: "timeout" } } : ok(q));
    await expect(getLatestPair()).rejects.toThrow(/kb_slot read failed: timeout/);
  });
});

/**
 * The ladders route serves — and edge-caches — its committed fixture when this
 * probe says nothing is banked. postgrest-js returns a network failure or a
 * timeout as `{ error }` instead of rejecting, and the probe used to read that
 * as an empty store, so a store blip became a cached "demo snapshot, collector
 * not yet run" for every viewer. A failed probe must throw.
 */
describe("hasBankedData", () => {
  it("is true once a slot is banked and false for a genuinely empty store", async () => {
    fake.respond = async () => ({ data: [{ rank: 1 }], error: null });
    await expect(hasBankedData()).resolves.toBe(true);
    fake.respond = async () => ({ data: [], error: null });
    await expect(hasBankedData()).resolves.toBe(false);
  });

  it("throws on a failed probe rather than calling the store empty", async () => {
    fake.respond = async () => ({ data: null, error: { message: "TypeError: fetch failed" } });
    await expect(hasBankedData()).rejects.toThrow(/kb_slot probe failed: TypeError: fetch failed/);
  });

  it("throws on PostgREST's transient schema-cache error too — it is a restart, not a missing table", async () => {
    fake.respond = async () => ({
      data: null,
      error: { code: "PGRST002", message: "Could not query the database for the schema cache. Retrying." },
    });
    await expect(hasBankedData()).rejects.toThrow(/kb_slot probe failed/);
  });
});
