import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { TRADE_CACHE_CONTROL, TRADE_EMPTY_CACHE_CONTROL } from "../cachePolicy";
import { SAMPLE_BANNER } from "../trade";
import { syntheticTradeCells } from "../fixtures/tradeSynthetic";
import { addMonths, expectedLatest } from "../tradePeriods";

/**
 * The two Exports routes: the read route (/api/kbeauty/trade) and the cron
 * (/api/cron/kbeauty-trade), with the store and the refresh mocked.
 */
const store = vi.hoisted(() => ({
  readTradeCellsPooled: vi.fn(),
  readTradeRuns: vi.fn(),
  putTradeRun: vi.fn(),
  supabaseTradeStore: {},
}));
vi.mock("@/lib/kbeauty/tradeStore.supabase", () => store);
const refresh = vi.hoisted(() => ({ runTradeRefresh: vi.fn() }));
vi.mock("@/lib/kbeauty/tradeRefresh", () => refresh);

const ENV = { ...process.env };
beforeEach(() => {
  for (const f of [store.readTradeCellsPooled, store.readTradeRuns, store.putTradeRun, refresh.runTradeRefresh]) f.mockReset();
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
    store.readTradeCellsPooled.mockResolvedValue(syntheticTradeCells({ through: expectedLatest(new Date()), months: 30 }));
    store.readTradeRuns.mockResolvedValue([]);
    const res = await read();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.source).toBe("banked");
    expect(body.banner).toBeNull();
    expect(body.status.state).toBe("current");
    expect(res.headers.get("cache-control")).toBe(TRADE_CACHE_CONTROL);
    // The read and the fold are timed, so a cold read can be measured in production.
    expect(res.headers.get("server-timing")).toMatch(/^read;dur=[\d.]+;desc="\d+ rows, \d+ groups", fold;dur=[\d.]+$/);
    // It asked for enough history to fill the axis.
    expect(store.readTradeCellsPooled.mock.calls[0][0].since < expectedLatest(new Date())).toBe(true);
  });

  it("caches a feed that is behind the release calendar briefly, so the run that banks the month shows", async () => {
    process.env.DATA_GO_KR_SERVICE_KEY = "k";
    // Banked two months short of what is due: not current.
    const behind = addMonths(expectedLatest(new Date()), -2);
    store.readTradeCellsPooled.mockResolvedValue(syntheticTradeCells({ through: behind, months: 30 }));
    store.readTradeRuns.mockResolvedValue([]);
    const res = await read();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status.state).not.toBe("current");
    expect(res.headers.get("cache-control")).toBe(TRADE_EMPTY_CACHE_CONTROL);
  });

  it("answers 'not connected' — briefly cached — while there is no key and nothing banked", async () => {
    store.readTradeCellsPooled.mockResolvedValue([]);
    store.readTradeRuns.mockResolvedValue([]);
    const res = await read();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status.state).toBe("not_connected");
    expect(body.status.message).toBe("Export feed not connected yet — waiting for the data.go.kr key.");
    expect(res.headers.get("cache-control")).toBe(TRADE_EMPTY_CACHE_CONTROL);
  });

  it("treats missing tables as 'not connected' without a key, and as a loud 503 with one", async () => {
    store.readTradeCellsPooled.mockRejectedValue(new Error('kb_trade_packed read failed: relation "kb_trade_packed" does not exist'));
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
    store.readTradeCellsPooled.mockRejectedValue(new Error("kb_trade_packed read failed: timeout"));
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
    expect(store.readTradeCellsPooled).not.toHaveBeenCalled();

    (process.env as Record<string, string>).VERCEL_ENV = "production";
    store.readTradeCellsPooled.mockResolvedValue([]);
    store.readTradeRuns.mockResolvedValue([]);
    const prod = await read();
    expect((await prod.json()).source).toBe("banked");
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
