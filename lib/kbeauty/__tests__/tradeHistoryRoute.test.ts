import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TRADE_EMPTY_CACHE_CONTROL, TRADE_HISTORY_CACHE_CONTROL } from "../cachePolicy";
import { SAMPLE_BANNER } from "../trade";
import { LONG_RUN_FROM } from "../tradeCodes";
import { syntheticTradeCells } from "../fixtures/tradeSynthetic";
import { addMonths, expectedLatest, monthsBetween } from "../tradePeriods";

/**
 * /api/kbeauty/trade-history — the Exports tab's long run. The store is
 * mocked; the fold runs for real.
 */
const store = vi.hoisted(() => ({ readTradeCellsPooled: vi.fn(), readTradeRuns: vi.fn() }));
vi.mock("@/lib/kbeauty/tradeStore.supabase", () => store);

const ENV = { ...process.env };
beforeEach(() => {
  for (const f of [store.readTradeCellsPooled, store.readTradeRuns]) f.mockReset();
  delete process.env.DATA_GO_KR_SERVICE_KEY;
  delete process.env.KB_TRADE_FIXTURE;
});
afterEach(() => {
  process.env = { ...ENV };
});

const read = () => import("@/app/api/kbeauty/trade-history/route").then((m) => m.GET());
const uncached = (res: Response) => expect(res.headers.get("cache-control") ?? "").not.toMatch(/s-maxage|max-age|public/);

/** Every partner read through the expected month (the synthetic fixture leaves its newest month's Malaysia unread, so it runs a month past). */
function bankedThroughExpected(fromYear = 2021) {
  const through = addMonths(expectedLatest(new Date()), 1);
  return syntheticTradeCells({ through, months: monthsBetween(`${fromYear}-01`, through) + 1 });
}

describe("trade-history route", () => {
  it("reads every partner from LONG_RUN_FROM through the pooled reader and folds the lean cube, six hours and a day stale when current", async () => {
    process.env.DATA_GO_KR_SERVICE_KEY = "k";
    store.readTradeCellsPooled.mockResolvedValue(bankedThroughExpected());
    store.readTradeRuns.mockResolvedValue([]);
    const res = await read();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(TRADE_HISTORY_CACHE_CONTROL);
    expect(res.headers.get("server-timing")).toMatch(/^read;dur=[\d.]+;desc="\d+ rows, \d+ groups", fold;dur=[\d.]+$/);
    const [q] = store.readTradeCellsPooled.mock.calls[0];
    expect(q).toEqual({ since: LONG_RUN_FROM });
    const body = await res.json();
    expect(body.source).toBe("banked");
    expect(body.banner).toBeNull();
    expect(body.status.state).toBe("current");
    expect(body.from).toBe("2002-01");
    expect(body.periods[0]).toBe("2002-01");
    expect(body.periods.at(-1)).toBe(expectedLatest(new Date()));
    expect(Object.keys(body.bases)).toEqual(["all", "hs3304", "mfds"]);
    expect(Object.keys(body.bases.all.world)).toEqual(["skincare", "functional", "makeup", "sheet_masks", "other", "total"]);
    expect(Object.keys(body.bases.all.destinations)).toEqual(["US", "CN", "JP", "HK", "TW", "ASEAN", "EU27", "UK", "ME", "RUCA", "ROW"]);
    // Lean: dollars only, no kilograms.
    expect(body.bases.all.world.total.kg).toEqual([]);
    expect(body.bases.all.world.total.value).toHaveLength(body.periods.length);
    expect(body.devices.world.undefinedBefore).toBe("2007-01");
    expect(body.notes.map((n: { letter: string }) => n.letter)).toEqual(["a", "b"]);
  });

  it("caches a feed that is behind the release calendar for fifteen minutes", async () => {
    process.env.DATA_GO_KR_SERVICE_KEY = "k";
    store.readTradeCellsPooled.mockResolvedValue(syntheticTradeCells({ through: addMonths(expectedLatest(new Date()), -2), months: 30 }));
    store.readTradeRuns.mockResolvedValue([]);
    const res = await read();
    expect(res.status).toBe(200);
    expect((await res.json()).status.state).not.toBe("current");
    expect(res.headers.get("cache-control")).toBe(TRADE_EMPTY_CACHE_CONTROL);
  });

  it("answers an uncached 500 when the store cannot be read — never an empty history", async () => {
    process.env.DATA_GO_KR_SERVICE_KEY = "k";
    store.readTradeCellsPooled.mockRejectedValue(new Error("kb_trade_packed pooled read came back 10 rows for 11 counted"));
    store.readTradeRuns.mockResolvedValue([]);
    const res = await read();
    expect(res.status).toBe(500);
    uncached(res);
    expect((await res.json()).kind).toBe("failed");
  });

  it("treats missing tables as 'not connected' without a key, and as a loud uncached 503 with one", async () => {
    store.readTradeCellsPooled.mockRejectedValue(new Error('relation "kb_trade_packed" does not exist'));
    store.readTradeRuns.mockResolvedValue([]);
    const off = await read();
    expect(off.status).toBe(200);
    const body = await off.json();
    expect(body.status.state).toBe("not_connected");
    expect(body.storeProvisioned).toBe(false);
    expect(body.periods).toEqual([]);
    process.env.DATA_GO_KR_SERVICE_KEY = "k";
    const on = await read();
    expect(on.status).toBe(503);
    uncached(on);
  });

  it("serves the synthetic fixture — every month from 2002 — in development only, uncached and bannered", async () => {
    process.env.KB_TRADE_FIXTURE = "1";
    const res = await read();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(store.readTradeCellsPooled).not.toHaveBeenCalled();
    const body = await res.json();
    expect(body.source).toBe("fixture");
    expect(body.banner).toBe(SAMPLE_BANNER);
    expect(body.periods[0]).toBe(LONG_RUN_FROM);
    expect(body.periods.length).toBeGreaterThanOrEqual(monthsBetween(LONG_RUN_FROM, "2026-07") + 1);
    expect(body.bases.all.world.total.value[0]).toBeGreaterThan(0);

    vi.stubEnv("VERCEL_ENV", "production");
    store.readTradeCellsPooled.mockResolvedValue([]);
    store.readTradeRuns.mockResolvedValue([]);
    const prod = await (await read()).json();
    expect(prod.source).toBe("banked");
    vi.unstubAllEnvs();
  });
});
