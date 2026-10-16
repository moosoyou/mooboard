import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The trade store against a stand-in for the supabase-js query builder. Every
 * chain records what it asked for and resolves through `respond`.
 */
interface Call {
  table: string;
  op: "select" | "upsert" | "insert";
  cols?: string;
  count?: string;
  eq: Record<string, unknown>;
  gte: Record<string, unknown>;
  lte: Record<string, unknown>;
  in: Record<string, unknown[]>;
  order: string[];
  range?: [number, number];
  limit?: number;
  rows?: unknown[];
  opts?: Record<string, unknown>;
}
const fake = vi.hoisted(() => ({
  calls: [] as unknown[],
  respond: (_c: unknown): Promise<unknown> => Promise.resolve({ data: [], error: null, count: 0 }),
}));

vi.mock("@/lib/biopharma/supabaseClient", () => ({
  getSupabaseAdmin: () => ({
    from: (table: string) => {
      const c: Call = { table, op: "select", eq: {}, gte: {}, lte: {}, in: {}, order: [] };
      fake.calls.push(c);
      const b = {
        select: (cols: string, o?: { count?: string }) => ((c.cols = cols), (c.count = o?.count), b),
        upsert: (rows: unknown[], opts: Record<string, unknown>) => ((c.op = "upsert"), (c.rows = rows), (c.opts = opts), b),
        insert: (row: unknown) => ((c.op = "insert"), (c.rows = [row]), b),
        eq: (k: string, v: unknown) => ((c.eq[k] = v), b),
        gte: (k: string, v: unknown) => ((c.gte[k] = v), b),
        lte: (k: string, v: unknown) => ((c.lte[k] = v), b),
        in: (k: string, v: unknown[]) => ((c.in[k] = v), b),
        order: (k: string) => (c.order.push(k), b),
        range: (a: number, z: number) => ((c.range = [a, z]), b),
        limit: (n: number) => ((c.limit = n), b),
        then: (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) => fake.respond(c).then(ok, fail),
      };
      return b;
    },
  }),
}));

const { OBS_CHUNK, POOLED_READS, pooledGroupSize, putTradeObs, putTradeRun, readTradeCells, readTradeCellsPooled, readTradeRuns, readTradeVintages } = await import("../tradeStore.supabase");
const { NAMED_PARTNERS } = await import("../tradeRegions");
const { periodRange } = await import("../tradePeriods");

beforeEach(() => {
  fake.calls = [];
});

/** 2,500 packed rows: 50 partners × 50 months, one line each. */
function packedTable() {
  const rows = [];
  for (let p = 0; p < 50; p++) {
    for (let m = 0; m < 50; m++) {
      const period = `${2020 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}`;
      rows.push({ partner: `P${String(p).padStart(2, "0")}`, period, cells: { "3304991000": [p * 100 + m, 1, p * 100 + m, 1] } });
    }
  }
  return rows;
}

describe("readTradeCells", () => {
  it("pages past the 1,000-row ceiling, ordered on the view's unique key, with an exact count", async () => {
    const table = packedTable();
    fake.respond = async (c) => {
      const call = c as Call;
      const [a, z] = call.range!;
      return { data: table.slice(a, z + 1), error: null, count: table.length };
    };
    const cells = await readTradeCells({ since: "2020-01", partners: ["P00", "P01"] });
    expect(cells).toHaveLength(2_500);
    const calls = fake.calls as Call[];
    expect(calls).toHaveLength(3);
    expect(calls.map((c) => c.range)).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
    for (const c of calls) {
      expect(c.table).toBe("kb_trade_packed");
      expect(c.count).toBe("exact");
      expect(c.order).toEqual(["partner", "period"]);
      expect(c.eq).toEqual({ source: "kcs", flow: "export" });
      expect(c.gte).toEqual({ period: "2020-01" });
      expect(c.in).toEqual({ partner: ["P00", "P01"] });
    }
    expect(cells[0]).toEqual({ partner: "P00", hs10: "3304991000", period: "2020-01", value: 0, qty: 1, first: 0, vintages: 1 });
  });

  it("stops at the count even when a page comes back short of the ceiling", async () => {
    // PostgREST's max-rows lowered below our page size: 400 a page, 900 in all.
    const table = packedTable().slice(0, 900);
    fake.respond = async (c) => {
      const [a] = (c as Call).range!;
      return { data: table.slice(a, a + 400), error: null, count: table.length };
    };
    const cells = await readTradeCells({ since: "2020-01" });
    expect(cells).toHaveLength(900);
  });

  it("throws a short read — never returns it — when a page comes back empty before the count", async () => {
    const table = packedTable().slice(0, 1_500);
    fake.respond = async (c) => {
      const [a] = (c as Call).range!;
      return { data: a === 0 ? table.slice(0, 1_000) : [], error: null, count: table.length };
    };
    await expect(readTradeCells({ since: "2020-01" })).rejects.toThrow(/came back short: 1000 of 1500/);
  });

  it("throws on a failed read — never an empty store", async () => {
    fake.respond = async () => ({ data: null, error: { message: "timeout" }, count: null });
    await expect(readTradeCells({ since: "2020-01" })).rejects.toThrow(/kb_trade_packed read failed: timeout/);
  });

  it("names the SQL to run when the view does not exist", async () => {
    fake.respond = async () => ({ data: null, error: { message: 'relation "public.kb_trade_packed" does not exist' }, count: null });
    await expect(readTradeCells({ since: "2020-01" })).rejects.toThrow(/run scripts\/kbeauty-trade\.sql/);
  });

  it("refuses a cell it does not recognise", async () => {
    fake.respond = async () => ({ data: [{ partner: "US", period: "2026-08", cells: { "3304991000": [1, 2] } }], error: null, count: 1 });
    await expect(readTradeCells({ since: "2026-01" })).rejects.toThrow(/unexpected cell shape/);
  });
});

describe("readTradeCellsPooled", () => {
  /** The packed view as a function of the filter: one row per partner asked × month in range. */
  function packedFor(c: Call): { partner: string; period: string; cells: Record<string, number[]> }[] {
    const months = periodRange(String(c.gte.period), String(c.lte.period ?? "2026-08"));
    return (c.in.partner as string[]).flatMap((partner) => months.map((period) => ({ partner, period, cells: { "3304991000": [1, 1, 1, 1] } })));
  }

  it("sizes groups to fit one page: 296 months → 3 partners, 132 → 7, 120 → 8, never below one", () => {
    expect(pooledGroupSize(296)).toBe(3);
    expect(pooledGroupSize(132)).toBe(7);
    expect(pooledGroupSize(120)).toBe(8);
    expect(pooledGroupSize(5000)).toBe(1);
  });

  it("reads World and every named partner from 2002 in twenty-one groups of at most three, six at a time, every row once", async () => {
    let inFlight = 0;
    let most = 0;
    fake.respond = async (c) => {
      inFlight += 1;
      most = Math.max(most, inFlight);
      await new Promise((r) => setTimeout(r, 2));
      inFlight -= 1;
      const call = c as Call;
      const rows = packedFor(call);
      const [a, z] = call.range!;
      return { data: rows.slice(a, z + 1), error: null, count: rows.length };
    };
    const stats = { rows: 0, groups: 0 };
    const cells = await readTradeCellsPooled({ since: "2002-01", until: "2026-08" }, stats);
    const calls = fake.calls as Call[];
    expect(calls).toHaveLength(21);
    expect(stats).toEqual({ rows: 61 * 296, groups: 21 });
    expect(cells).toHaveLength(61 * 296);
    expect(most).toBeLessThanOrEqual(POOLED_READS);
    expect(most).toBe(6);
    const asked = calls.flatMap((c) => c.in.partner as string[]);
    expect(asked).toEqual(["WORLD", ...NAMED_PARTNERS]);
    for (const c of calls) {
      expect((c.in.partner as string[]).length).toBeLessThanOrEqual(3);
      expect(c.count).toBe("exact");
      expect(c.order).toEqual(["partner", "period"]);
      expect(c.gte).toEqual({ period: "2002-01" });
      expect(c.lte).toEqual({ period: "2026-08" });
      expect(c.range).toEqual([0, 999]);
    }
  });

  it("throws when the rows do not add up to the counts — never folds a month short or twice", async () => {
    fake.respond = async (c) => {
      const rows = packedFor(c as Call);
      return { data: rows, error: null, count: rows.length - 1 };
    };
    await expect(readTradeCellsPooled({ since: "2026-01", until: "2026-08", partners: ["US", "CN"] })).rejects.toThrow(/came back 16 rows for 15 counted/);
  });

  it("throws on a (partner, month) returned twice", async () => {
    fake.respond = async (c) => {
      const rows = packedFor(c as Call);
      return { data: [...rows, rows[0]], error: null, count: rows.length + 1 };
    };
    await expect(readTradeCellsPooled({ since: "2026-08", until: "2026-08", partners: ["US"] })).rejects.toThrow(/US 2026-08 twice/);
  });

  it("names the SQL to run when the view does not exist", async () => {
    fake.respond = async () => ({ data: null, error: { message: 'relation "public.kb_trade_packed" does not exist' }, count: null });
    await expect(readTradeCellsPooled({ since: "2020-01", until: "2020-12" })).rejects.toThrow(/run scripts\/kbeauty-trade\.sql/);
  });
});

describe("readTradeVintages", () => {
  it("pages every vintage on the table's primary key, filtered to the months and lines asked", async () => {
    const table = Array.from({ length: 1_500 }, (_, i) => ({
      hs10: "3304991000",
      partner: `P${String(Math.floor(i / 10)).padStart(3, "0")}`,
      period: "2026-07",
      value_usd: String(1000 + i), // numeric columns may arrive as strings
      qty_kg: 5,
      first_seen: i % 2 ? "2026-10-02" : "2026-10-01",
    }));
    fake.respond = async (c) => {
      const [a, z] = (c as Call).range!;
      return { data: table.slice(a, z + 1), error: null, count: table.length };
    };
    const rows = await readTradeVintages({ periods: ["2026-07", "2025-07"], codes: ["3304991000"] });
    expect(rows).toHaveLength(1_500);
    expect(rows[1]).toEqual({ partner: "P000", hs10: "3304991000", period: "2026-07", value: 1001, qty: 5, firstSeen: "2026-10-02" });
    const calls = fake.calls as Call[];
    expect(calls).toHaveLength(2);
    for (const c of calls) {
      expect(c.table).toBe("kb_trade_obs");
      expect(c.count).toBe("exact");
      expect(c.eq).toEqual({ source: "kcs", flow: "export" });
      expect(c.in).toEqual({ period: ["2026-07", "2025-07"], hs10: ["3304991000"] });
      expect(c.order).toEqual(["partner", "period", "hs10", "first_seen"]);
    }
  });

  it("asks nothing for no months", async () => {
    expect(await readTradeVintages({ periods: [] })).toEqual([]);
    expect(fake.calls).toHaveLength(0);
  });

  it("refuses a value that is not a non-negative number", async () => {
    fake.respond = async () => ({ data: [{ hs10: "3304991000", partner: "US", period: "2026-07", value_usd: "n/a", qty_kg: 1, first_seen: "2026-10-01" }], error: null, count: 1 });
    await expect(readTradeVintages({ periods: ["2026-07"] })).rejects.toThrow(/unexpected value/);
  });

  it("names the SQL to run when the table does not exist", async () => {
    fake.respond = async () => ({ data: null, error: { message: 'relation "public.kb_trade_obs" does not exist' }, count: null });
    await expect(readTradeVintages({ periods: ["2026-07"] })).rejects.toThrow(/run scripts\/kbeauty-trade\.sql/);
  });
});

describe("writes", () => {
  it("appends observations in chunks, ON CONFLICT DO NOTHING on the full key", async () => {
    fake.respond = async () => ({ data: null, error: null });
    const rows = Array.from({ length: OBS_CHUNK * 2 + 1 }, (_, i) => ({
      source: "kcs" as const, flow: "export" as const, hs10: "3304991000", partner: "US", period: "2026-08",
      value_usd: i, qty_kg: 1, first_seen: `x${i}`,
    }));
    await putTradeObs(rows);
    const calls = fake.calls as Call[];
    expect(calls.map((c) => c.rows!.length)).toEqual([OBS_CHUNK, OBS_CHUNK, 1]);
    for (const c of calls) {
      expect(c.table).toBe("kb_trade_obs");
      expect(c.op).toBe("upsert");
      expect(c.opts).toEqual({ onConflict: "source,flow,hs10,partner,period,first_seen", ignoreDuplicates: true });
    }
  });

  it("throws on a refused write, naming the SQL when the table is missing", async () => {
    fake.respond = async () => ({ data: null, error: { message: "permission denied for table kb_trade_obs" } });
    await expect(putTradeObs([{ source: "kcs", flow: "export", hs10: "1", partner: "US", period: "2026-08", value_usd: 1, qty_kg: 1, first_seen: "x" }])).rejects.toThrow(/permission denied/);
    fake.respond = async () => ({ data: null, error: { message: 'relation "kb_trade_run" does not exist' } });
    await expect(
      putTradeRun({ status: "not_configured", expectedPeriod: "2026-08", newestPeriod: null, requested: 0, ok: 0, failed: 0, failedKeys: [], inserted: 0, note: "n" }),
    ).rejects.toThrow(/run scripts\/kbeauty-trade\.sql/);
  });

  it("maps a run row to its columns and back", async () => {
    fake.respond = async () => ({ data: null, error: null });
    await putTradeRun({ status: "partial", expectedPeriod: "2026-08", newestPeriod: "2026-08", requested: 5, ok: 4, failed: 1, failedKeys: ["US:x"], inserted: 9, note: "n" });
    expect((fake.calls as Call[])[0].rows![0]).toEqual({
      source: "kcs", status: "partial", expected_period: "2026-08", newest_period: "2026-08",
      requested: 5, ok: 4, failed: 1, failed_keys: ["US:x"], inserted: 9, note: "n",
    });
    fake.respond = async () => ({
      data: [{ ran_at: "2026-09-29T01:10:00Z", status: "ok", expected_period: "2026-08", newest_period: "2026-08", requested: 3, ok: 3, failed: 0, failed_keys: null, inserted: 2, note: null }],
      error: null,
    });
    const runs = await readTradeRuns();
    expect(runs[0]).toEqual({ ranAt: "2026-09-29T01:10:00Z", status: "ok", expectedPeriod: "2026-08", newestPeriod: "2026-08", requested: 3, ok: 3, failed: 0, failedKeys: [], inserted: 2, note: null });
    const read = (fake.calls as Call[]).at(-1)!;
    expect(read.order).toEqual(["ran_at"]);
    expect(read.limit).toBe(30);
  });
});
