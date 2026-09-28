import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A recording stand-in for the supabase-js query builder over a fake
 * nct_ticker: `.range(from, to)` serves that slice of `table` (ordered the way
 * the chain asked for), and `failAt` makes one page answer with an error.
 * `maxRows` mimics PostgREST's max-rows ceiling (a page shorter than asked
 * for), `count` overrides the exact count the server reports (null = the
 * header went missing).
 */
type Call = [method: string, ...args: unknown[]];
let table: { nct_id: string; symbol: string }[] = [];
let failAt: number | null = null;
let maxRows = Infinity;
let count: number | null | undefined;
let chains: Call[][] = [];
let configured = true;

function builder(): unknown {
  const calls: Call[] = [];
  chains.push(calls);
  const proxy: unknown = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === "then") {
          return (resolve: (v: unknown) => void) => {
            const range = calls.find((c) => c[0] === "range") as [string, number, number] | undefined;
            const [from, to] = range ? [range[1], range[2]] : [0, table.length - 1];
            if (failAt != null && from === failAt) {
              resolve({ data: null, error: { message: "canceling statement due to statement timeout" }, count: null });
              return;
            }
            const ordered = calls.some((c) => c[0] === "order")
              ? [...table].sort((a, b) => a.nct_id.localeCompare(b.nct_id) || a.symbol.localeCompare(b.symbol))
              : table;
            const end = Math.min(to + 1, from + maxRows);
            resolve({ data: ordered.slice(from, end), error: null, count: count === undefined ? table.length : count });
          };
        }
        return (...args: unknown[]) => {
          calls.push([String(prop), ...args]);
          return proxy;
        };
      },
    },
  );
  return proxy;
}

// The store holds one client for the whole read, so each `.from()` starts a
// fresh recorded chain — one chain per page request.
vi.mock("../supabaseClient", () => ({
  getSupabaseAdmin: () =>
    configured ? { from: (t: string) => (builder() as { from: (t: string) => unknown }).from(t) } : null,
}));

import { createSupabaseSnapshotStore } from "../snapshotStore.supabase";

const nct = (n: number) => `NCT${String(n).padStart(8, "0")}`;

beforeEach(() => {
  chains = [];
  failAt = null;
  maxRows = Infinity;
  count = undefined;
  configured = true;
  // 2,500 association rows (3 pages): every NCT under two tickers, lower-case
  // ids mixed in, as nct_ticker can hold.
  table = [];
  for (let i = 0; i < 1250; i++) {
    table.push({ nct_id: i % 7 === 0 ? nct(i).toLowerCase() : nct(i), symbol: "AZN" });
    table.push({ nct_id: nct(i), symbol: "MRK" });
  }
});

describe("getUniverseNctIds", () => {
  it("pages the whole table on its unique key and returns each NCT once", async () => {
    const ids = await createSupabaseSnapshotStore().getUniverseNctIds();
    expect(ids).toHaveLength(1250);
    expect(new Set(ids).size).toBe(1250);
    expect(ids.every((id) => /^NCT\d{8}$/.test(id))).toBe(true);

    expect(chains).toHaveLength(3);
    for (const calls of chains) {
      // ORDER BY (nct_id, symbol) — the primary key — on every page, so offset
      // paging can't repeat one row and skip another between requests.
      expect(calls.filter((c) => c[0] === "order").map((c) => c[1])).toEqual(["nct_id", "symbol"]);
      expect(calls.find((c) => c[0] === "select")).toEqual(["select", "nct_id,symbol", { count: "exact" }]);
    }
    expect(chains.map((calls) => calls.find((c) => c[0] === "range"))).toEqual([
      ["range", 0, 999],
      ["range", 1000, 1999],
      ["range", 2000, 2999],
    ]);
  });

  it("throws on a failed page instead of returning the pages it had", async () => {
    failAt = 1000;
    await expect(createSupabaseSnapshotStore().getUniverseNctIds()).rejects.toThrow(
      /nct_ticker universe read failed at page 2: canceling statement/,
    );
  });

  it("reads every row when the server caps a page below the requested size", async () => {
    // A lowered max-rows ceiling answers range(0, 999) with 400 rows. The next
    // page must start at row 400, not 1000 — offsetting by page number skipped
    // rows 400-999 and then stopped at an empty page, a silent partial read.
    maxRows = 400;
    const ids = await createSupabaseSnapshotStore().getUniverseNctIds();
    expect(ids).toHaveLength(1250);
    expect(chains.map((calls) => (calls.find((c) => c[0] === "range") as [string, number, number])[1])).toEqual([
      0, 400, 800, 1200, 1600, 2000, 2400,
    ]);
  });

  it("throws when the server reports no row count instead of stopping after one page", async () => {
    count = null;
    await expect(createSupabaseSnapshotStore().getUniverseNctIds()).rejects.toThrow(/no exact row count/);
    expect(chains).toHaveLength(1);
  });

  it("throws on a short read: an empty page before the reported count", async () => {
    count = table.length + 5;
    await expect(createSupabaseSnapshotStore().getUniverseNctIds()).rejects.toThrow(
      /short read: 2500 of 2505 rows/,
    );
  });

  it("is empty, not an error, when Supabase is not configured", async () => {
    configured = false;
    expect(await createSupabaseSnapshotStore().getUniverseNctIds()).toEqual([]);
  });

  it("returns an empty table as an empty universe", async () => {
    table = [];
    expect(await createSupabaseSnapshotStore().getUniverseNctIds()).toEqual([]);
    expect(chains).toHaveLength(1);
  });
});
