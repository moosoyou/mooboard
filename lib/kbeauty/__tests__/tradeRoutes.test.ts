import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { TRADE_CACHE_CONTROL, TRADE_EMPTY_CACHE_CONTROL } from "../cachePolicy";
import { SAMPLE_BANNER, revisionAt, type TradePayload } from "../trade";
import { cycleWindow } from "../tradeCycle";
import type { TradeRunRow } from "../tradeTypes";
import { syntheticTradeCells } from "../fixtures/tradeSynthetic";
import { addMonths, expectedLatest } from "../tradePeriods";

/**
 * The two Exports routes: the read route (/api/kbeauty/trade) and the cron
 * (/api/cron/kbeauty-trade), with the store and the refresh mocked.
 */
const store = vi.hoisted(() => ({
  readTradeCells: vi.fn(),
  readTradeRuns: vi.fn(),
  readTradeVintages: vi.fn(),
  putTradeRun: vi.fn(),
  supabaseTradeStore: {},
}));
vi.mock("@/lib/kbeauty/tradeStore.supabase", () => store);
const refresh = vi.hoisted(() => ({ runTradeRefresh: vi.fn() }));
vi.mock("@/lib/kbeauty/tradeRefresh", () => refresh);

const ENV = { ...process.env };
beforeEach(() => {
  for (const f of [store.readTradeCells, store.readTradeRuns, store.readTradeVintages, store.putTradeRun, refresh.runTradeRefresh]) f.mockReset();
  delete process.env.DATA_GO_KR_SERVICE_KEY;
  delete process.env.KB_TRADE_FIXTURE;
  process.env.CRON_SECRET = "s3cret";
});
afterEach(() => {
  process.env = { ...ENV };
});

const read = () => import("@/app/api/kbeauty/trade/route").then((m) => m.GET(new NextRequest("http://localhost/api/kbeauty/trade")));
const cron = (auth = "Bearer s3cret", qs = "") =>
  import("@/app/api/cron/kbeauty-trade/route").then((m) =>
    m.GET(new NextRequest(`http://localhost/api/cron/kbeauty-trade${qs}`, { headers: auth ? { authorization: auth } : {} })),
  );
const uncached = (res: Response) => expect(res.headers.get("cache-control") ?? "").not.toMatch(/s-maxage|max-age|public/);

describe("read route", () => {
  it("folds banked cells and caches a banked answer for six hours", async () => {
    process.env.DATA_GO_KR_SERVICE_KEY = "k";
    store.readTradeCells.mockResolvedValue(syntheticTradeCells({ through: expectedLatest(new Date()), months: 30 }));
    store.readTradeRuns.mockResolvedValue([]);
    const res = await read();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.source).toBe("banked");
    expect(body.banner).toBeNull();
    expect(body.status.state).toBe("current");
    expect(res.headers.get("cache-control")).toBe(TRADE_CACHE_CONTROL);
    // It asked for enough history to fill the axis.
    expect(store.readTradeCells.mock.calls[0][0].since < expectedLatest(new Date())).toBe(true);
  });

  it("caches a feed that is behind the release calendar briefly, so the run that banks the month shows", async () => {
    process.env.DATA_GO_KR_SERVICE_KEY = "k";
    // Banked two months short of what is due: not current.
    const behind = addMonths(expectedLatest(new Date()), -2);
    store.readTradeCells.mockResolvedValue(syntheticTradeCells({ through: behind, months: 30 }));
    store.readTradeRuns.mockResolvedValue([]);
    const res = await read();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status.state).not.toBe("current");
    expect(res.headers.get("cache-control")).toBe(TRADE_EMPTY_CACHE_CONTROL);
  });

  it("answers 'not connected' — briefly cached — while there is no key and nothing banked", async () => {
    store.readTradeCells.mockResolvedValue([]);
    store.readTradeRuns.mockResolvedValue([]);
    const res = await read();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status.state).toBe("not_connected");
    expect(body.status.message).toBe("Export feed not connected yet — waiting for the data.go.kr key.");
    expect(res.headers.get("cache-control")).toBe(TRADE_EMPTY_CACHE_CONTROL);
  });

  it("treats missing tables as 'not connected' without a key, and as a loud 503 with one", async () => {
    store.readTradeCells.mockRejectedValue(new Error('kb_trade_packed read failed: relation "kb_trade_packed" does not exist'));
    store.readTradeRuns.mockResolvedValue([]);
    const noKey = await read();
    expect(noKey.status).toBe(200);
    const body = await noKey.json();
    expect(body.status.state).toBe("not_connected");
    expect(body.storeProvisioned).toBe(false);

    process.env.DATA_GO_KR_SERVICE_KEY = "k";
    const withKey = await read();
    expect(withKey.status).toBe(503);
    expect((await withKey.json()).kind).toBe("not_provisioned");
    uncached(withKey);
  });

  it("answers a store failure with an uncached 500, never an empty board", async () => {
    store.readTradeCells.mockRejectedValue(new Error("kb_trade_packed read failed: timeout"));
    store.readTradeRuns.mockResolvedValue([]);
    const res = await read();
    expect(res.status).toBe(500);
    expect((await res.json()).kind).toBe("failed");
    uncached(res);
  });

  it("serves the synthetic fixture only when asked, outside production, under the banner", async () => {
    process.env.KB_TRADE_FIXTURE = "1";
    const res = await read();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.source).toBe("fixture");
    expect(body.banner).toBe(SAMPLE_BANNER);
    expect(body.status.state).toBe("fixture");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(store.readTradeCells).not.toHaveBeenCalled();

    (process.env as Record<string, string>).VERCEL_ENV = "production";
    store.readTradeCells.mockResolvedValue([]);
    store.readTradeRuns.mockResolvedValue([]);
    const prod = await read();
    expect((await prod.json()).source).toBe("banked");
  });
});

describe("read route: release cycles and the R mark", () => {
  const through = () => expectedLatest(new Date());
  const runRow = (o: Partial<TradeRunRow> & { ranAt: string; newestPeriod: string }): TradeRunRow => ({
    status: "ok",
    expectedPeriod: o.newestPeriod,
    requested: 10,
    ok: 10,
    failed: 0,
    failedKeys: [],
    inserted: 0,
    note: null,
    ...o,
  });

  it("while a cycle is part-read, reads its months' figures once and marks no R on Rest of world from a half-read sum", async () => {
    process.env.DATA_GO_KR_SERVICE_KEY = "k";
    const prior = addMonths(through(), -1);
    // World's skincare line revised three months back; the partners not yet re-read.
    const target = addMonths(prior, -2);
    const cells = syntheticTradeCells({ through: prior, months: 30 }).map((c) =>
      c.partner === "WORLD" && c.hs10 === "3304991000" && c.period === target ? { ...c, value: Math.round(c.value * 1.05), vintages: 2 } : c,
    );
    store.readTradeCells.mockResolvedValue(cells);
    store.readTradeRuns.mockResolvedValue([
      runRow({ ranAt: `${addMonths(through(), 1)}-15T01:10:00Z`, newestPeriod: through(), status: "partial", inserted: 7 }),
      runRow({ ranAt: `${through()}-16T01:10:00Z`, newestPeriod: prior }),
    ]);
    store.readTradeVintages.mockResolvedValue([]);
    const res = await read();
    expect(res.status).toBe(200);
    const body = (await res.json()) as TradePayload;
    expect(store.readTradeVintages).toHaveBeenCalledTimes(1);
    expect(store.readTradeVintages.mock.calls[0][0]).toEqual({ periods: cycleWindow(through()) });
    const i = body.periods.indexOf(target);
    expect(revisionAt(body.bases.all.series.WORLD.total!, body.periods, i)).not.toBeNull();
    expect(revisionAt(body.bases.all.series.ROW.total!, body.periods, i)).toBeNull();
  });

  it("answers in full when those figures cannot be read — the sums simply carry no R there", async () => {
    process.env.DATA_GO_KR_SERVICE_KEY = "k";
    const prior = addMonths(through(), -1);
    store.readTradeCells.mockResolvedValue(syntheticTradeCells({ through: prior, months: 30 }));
    store.readTradeRuns.mockResolvedValue([
      runRow({ ranAt: `${addMonths(through(), 1)}-15T01:10:00Z`, newestPeriod: through(), status: "partial", inserted: 7 }),
      runRow({ ranAt: `${through()}-16T01:10:00Z`, newestPeriod: prior }),
    ]);
    store.readTradeVintages.mockRejectedValue(new Error("kb_trade_obs vintage read failed: timeout"));
    const res = await read();
    expect(res.status).toBe(200);
    expect((await res.json()).lastRunStored).toBeNull();
  });

  it("after a run that stored figures, reads that day's figures for the feed line's breakdown", async () => {
    process.env.DATA_GO_KR_SERVICE_KEY = "k";
    const cells = syntheticTradeCells({ through: through(), months: 30 });
    store.readTradeCells.mockResolvedValue(cells);
    store.readTradeRuns.mockResolvedValue([runRow({ ranAt: `${addMonths(through(), 1)}-15T01:10:00Z`, newestPeriod: through(), inserted: 2 })]);
    const day = `${addMonths(through(), 1)}-15`;
    const fresh = cells.filter((c) => c.period === through() && c.partner === "US").slice(0, 2);
    store.readTradeVintages.mockResolvedValue(fresh.map((c) => ({ partner: c.partner, hs10: c.hs10, period: c.period, value: c.value, qty: c.qty, firstSeen: day })));
    const body = (await (await read()).json()) as TradePayload;
    expect(store.readTradeVintages.mock.calls[0][0]).toEqual({ periods: cycleWindow(through()), firstSeen: day });
    expect(body.lastRunStored).toEqual({ total: 2, newMonth: 2, changed: 0, earlier: 0 });
  });
});

describe("cron route", () => {
  it("refuses a request without the secret", async () => {
    expect((await cron("")).status).toBe(401);
    expect((await cron("Bearer wrong")).status).toBe(401);
  });

  it("without a key: records an honest not_configured run and answers 200", async () => {
    store.putTradeRun.mockResolvedValue(undefined);
    const res = await cron();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("not_configured");
    expect(store.putTradeRun).toHaveBeenCalledTimes(1);
    expect(store.putTradeRun.mock.calls[0][0]).toMatchObject({ status: "not_configured", newestPeriod: null, requested: 0 });
    expect(store.putTradeRun.mock.calls[0][0].note).toMatch(/DATA_GO_KR_SERVICE_KEY is not set/);
    expect(refresh.runTradeRefresh).not.toHaveBeenCalled();
  });

  it("without a key and with a store that refuses the run row: a loud 500", async () => {
    store.putTradeRun.mockRejectedValue(new Error("kb_trade_run insert failed: permission denied"));
    const res = await cron();
    expect(res.status).toBe(500);
    expect((await res.json()).runError).toMatch(/permission denied/);
  });

  it("without a key and without the trade tables yet: still the honest not_configured state, 200", async () => {
    store.putTradeRun.mockRejectedValue(new Error('kb_trade_run insert: trade tables not provisioned — run scripts/kbeauty-trade.sql (relation "kb_trade_run" does not exist)'));
    const res = await cron();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("not_configured");
    expect(body.note).toMatch(/trade tables not provisioned/);
  });

  it("without a key on a dry run: writes nothing", async () => {
    const res = await cron("Bearer s3cret", "?dry=1");
    expect(res.status).toBe(200);
    expect(store.putTradeRun).not.toHaveBeenCalled();
  });

  it("with a key: runs the refresh cycle under the budget and maps its outcome to a status", async () => {
    process.env.DATA_GO_KR_SERVICE_KEY = "k";
    const summary = (over: Record<string, unknown>) => ({ status: "ok", inserted: 10, failedKeys: [], storeError: undefined, runError: undefined, ...over });

    refresh.runTradeRefresh.mockResolvedValue(summary({}));
    const ok = await cron("Bearer s3cret", "?max=50");
    expect(ok.status).toBe(200);
    const opts = refresh.runTradeRefresh.mock.calls[0][0];
    expect(opts).toMatchObject({ key: "k", strategy: "refresh", maxCalls: 50, dry: false });
    expect(opts.budgetMs).toBeGreaterThan(0);
    expect(opts.budgetMs).toBeLessThan(300_000);

    const many = Array.from({ length: 300 }, (_, i) => `US:${i} (timeout)`);
    refresh.runTradeRefresh.mockResolvedValue(summary({ status: "partial", failedKeys: many }));
    const partial = await cron();
    expect(partial.status).toBe(200);
    const body = await partial.json();
    expect(body.run.failedKeys).toHaveLength(50);
    expect(body.run.failedKeysTotal).toBe(300);

    refresh.runTradeRefresh.mockResolvedValue(summary({ status: "error", inserted: 0 }));
    expect((await cron()).status).toBe(502);

    refresh.runTradeRefresh.mockResolvedValue(summary({ status: "error", inserted: 0, storeError: "permission denied" }));
    expect((await cron()).status).toBe(500);
  });
});
