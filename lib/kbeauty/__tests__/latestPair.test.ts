import { describe, expect, it, vi } from "vitest";

/**
 * getLatestPair reads its markets CONCURRENTLY now (it was eighteen serial
 * round trips, 7-12 s per ladders load in production). Two things must not
 * have changed with it: the order of `latest` — the payload's market order and
 * the route's `capturedAt` — and a ceiling on how many markets are in flight.
 *
 * A minimal stand-in for the supabase-js query builder: every chain resolves
 * through `respond`, which answers per table/filter after a per-market delay
 * chosen so that the markets FINISH in the reverse of their listed order.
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

const { getLatestPair } = await import("../shelfStore.supabase");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Markets in the order the ASIN cache lists them (it is sorted by asin). */
function world(markets: string[]) {
  let inFlight = 0;
  let peak = 0;
  fake.respond = async (q) => {
    if (q.table === "kb_asin") {
      const data = markets.map((m, i) => ({ asin: `A${i}`, marketplace: m, title: `title ${m}`, rating: null, reviews: null, image: null }));
      return { data, error: null, count: data.length };
    }
    const m = String(q.eq.marketplace);
    const delay = (markets.length - markets.indexOf(m)) * 5; // first-listed finishes last
    inFlight++;
    peak = Math.max(peak, inFlight);
    try {
      await sleep(delay);
      if (q.cols === "capture_date") return { data: [{ capture_date: "2026-09-27" }, { capture_date: "2026-09-26" }], error: null };
      return { data: [{ rank: 1, asin: `A${markets.indexOf(m)}` }], error: null };
    } finally {
      inFlight--;
    }
  };
  return { peak: () => peak };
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
    const markets = ["M0", "M1", "M2", "M3", "M4", "M5", "M6", "M7", "M8"];
    const w = world(markets);
    const { latest } = await getLatestPair();
    expect(Object.keys(latest)).toEqual(markets);
    // Six markets at once, and at most two slot reads each after their dates.
    expect(w.peak()).toBeLessThanOrEqual(12);
    expect(w.peak()).toBeGreaterThan(1);
  });

  it("still fails loud when one market's read fails", async () => {
    world(["DE", "UK"]);
    const ok = fake.respond;
    fake.respond = async (q) => (q.eq.marketplace === "UK" && q.cols === "rank,asin" ? { data: null, error: { message: "timeout" } } : ok(q));
    await expect(getLatestPair()).rejects.toThrow(/kb_slot read failed: timeout/);
  });
});
