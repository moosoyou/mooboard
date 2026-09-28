import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A recording stand-in for the supabase-js query builder: every chained call is
 * logged, and awaiting the chain resolves to whatever `respond` returns for it.
 */
type Call = [method: string, ...args: unknown[]];
let respond: (calls: Call[]) => { data: unknown[] | null; error: { message: string } | null; count?: number | null };
let chains: Call[][] = [];

function builder(): unknown {
  const calls: Call[] = [];
  chains.push(calls);
  const proxy: unknown = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === "then") {
          return (resolve: (v: unknown) => void) => resolve({ count: null, ...respond(calls) });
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

vi.mock("../supabaseClient", () => ({ getSupabaseAdmin: () => builder() }));

import { legacyNoiseFilter, listChanges, summarizeCaptures } from "../pipelineStore.supabase";

beforeEach(() => {
  chains = [];
  respond = () => ({ data: [], error: null });
});

describe("summarizeCaptures", () => {
  it("counts distinct capture days, capped at two", () => {
    const out = summarizeCaptures([
      { symbol: "SNY", capture_date: "2026-09-27", status: "ok" },
      { symbol: "SNY", capture_date: "2026-09-26", status: "ok" },
      { symbol: "SNY", capture_date: "2026-09-25", status: "baseline" },
      { symbol: "ZLAB", capture_date: "2026-09-29", status: "baseline" },
    ]);
    expect(out).toEqual({
      SNY: { latest: "2026-09-27", captures: 2 },
      ZLAB: { latest: "2026-09-29", captures: 1 },
    });
  });

  it("restarts the count at a rebaseline — nothing has been compared since", () => {
    const legacy = ["2026-09-25", "2026-09-26", "2026-09-27"].map((d) => ({ symbol: "AZN", capture_date: d, status: "ok" }));
    expect(summarizeCaptures([...legacy, { symbol: "AZN", capture_date: "2026-09-29", status: "rebaseline" }])).toEqual({
      AZN: { latest: "2026-09-29", captures: 1 },
    });
    expect(
      summarizeCaptures([
        ...legacy,
        { symbol: "AZN", capture_date: "2026-09-29", status: "rebaseline" },
        { symbol: "AZN", capture_date: "2026-09-30", status: "ok" },
      ]).AZN,
    ).toEqual({ latest: "2026-09-30", captures: 2 });
  });

  it("restarts the count at a reparse too — it is a new base, not a comparison", () => {
    const legacy = ["2026-09-26", "2026-09-27", "2026-09-28"].map((d) => ({ symbol: "ARGX", capture_date: d, status: "ok" }));
    expect(summarizeCaptures([...legacy, { symbol: "ARGX", capture_date: "2026-09-29", status: "reparse" }])).toEqual({
      ARGX: { latest: "2026-09-29", captures: 1 },
    });
  });
});

describe("legacyNoiseFilter", () => {
  it("keeps every other symbol, and these symbols only after the switch day", () => {
    expect(legacyNoiseFilter({ symbols: ["AZN", "RO.SW"], through: "2026-09-29" })).toBe(
      'symbol.not.in.("AZN","RO.SW"),capture_date.gt.2026-09-29',
    );
  });

  it("quotes values so dotted symbols can't break the filter grammar", () => {
    expect(legacyNoiseFilter({ symbols: ['60"0276.SS'], through: "2026-09-29" })).toBe(
      'symbol.not.in.("600276.SS"),capture_date.gt.2026-09-29',
    );
  });
});

describe("listChanges", () => {
  it("filters the legacy noise inside the query, before the row cap", async () => {
    await listChanges({ exclude: { symbols: ["AZN"], through: "2026-09-29" }, limit: 200 });
    const calls = chains[0];
    const or = calls.findIndex((c) => c[0] === "or");
    const limit = calls.findIndex((c) => c[0] === "limit");
    expect(calls[or]).toEqual(["or", 'symbol.not.in.("AZN"),capture_date.gt.2026-09-29']);
    expect(or).toBeLessThan(limit);
    expect(calls[limit]).toEqual(["limit", 200]);
  });

  it("adds no filter when there is nothing to suppress", async () => {
    await listChanges({ exclude: null, limit: 200 });
    await listChanges({ limit: 200 });
    for (const calls of chains) expect(calls.some((c) => c[0] === "or")).toBe(false);
  });

  it("throws on a store failure rather than reading as 'no changes'", async () => {
    respond = () => ({ data: null, error: { message: "boom" } });
    await expect(listChanges({ limit: 200 })).rejects.toThrow(/boom/);
  });
});
