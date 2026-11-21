import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EQUITY_PARTIAL_CACHE_CONTROL, TRADE_EMPTY_CACHE_CONTROL, companiesCacheControl } from "../cachePolicy";
import { COMPANY_DRIVERS } from "../companyDrivers";
import { resolvedMembers } from "../equityBasket";
import { SAMPLE_BANNER } from "../trade";
import { NAMED_PARTNERS, WORLD } from "../tradeRegions";
import type { DailyHistory } from "../yahooDaily";
import { EXCHANGE_HOLIDAYS } from "@/lib/marketHolidays.generated";
import { boardBefore3Q26, syntheticCells } from "./companyFixtures";

/**
 * /api/kbeauty/companies — the store and the provider are mocked; the folds
 * run for real. The states: complete (long cache), exports partial (15 min),
 * provider partial (5 min, no SWR), and a 500 with no cache.
 */
const yahoo = vi.hoisted(() => ({ fetchDailyHistory: vi.fn() }));
vi.mock("@/lib/kbeauty/yahooDaily", () => yahoo);
const store = vi.hoisted(() => ({ readTradeCellsPooled: vi.fn(), readTradeRuns: vi.fn() }));
vi.mock("@/lib/kbeauty/tradeStore.supabase", () => store);
// The route reads the records on the board; these tests are pinned to 2 Oct 2026 with customs read
// through Aug 2026, so they read the board as it stood then (before the 3Q26 re-transcription).
vi.mock("@/lib/kbeauty/companyDrivers", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/kbeauty/companyDrivers")>();
  const { boardBefore3Q26 } = await import("./companyFixtures");
  const board = boardBefore3Q26(real.COMPANY_DRIVERS);
  return { ...real, COMPANY_DRIVERS: board, driverById: (id: string) => board.find((d) => d.companyId === id) };
});
const boom = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/kbeauty/companyFold", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/kbeauty/companyFold")>();
  return {
    ...real,
    buildCompaniesPayload: (...a: Parameters<typeof real.buildCompaniesPayload>) => {
      if (boom.on) throw new Error("fold exploded");
      return real.buildCompaniesPayload(...a);
    },
  };
});

const NOW = new Date("2026-10-02T12:00:00Z"); // 21:00 KST: today's close is final
const KR = new Set(EXCHANGE_HOLIDAYS.kr);
const ENV = { ...process.env };

function bars(from: string, start: number, step: number, weekdaysOnly = true): DailyHistory {
  const out: DailyHistory["bars"] = [];
  let p = start;
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= NOW.getTime(); t += 86_400_000) {
    const d = new Date(t).toISOString().slice(0, 10);
    const w = new Date(t).getUTCDay();
    if (weekdaysOnly && (w === 0 || w === 6 || KR.has(d))) continue;
    p *= step;
    out.push({ date: d, close: p });
  }
  return { bars: out, splits: [] };
}

const TICKERS = resolvedMembers().map((m) => m.ticker);
function ok(symbol: string, from: string): Promise<DailyHistory> {
  if (symbol === "KRW=X") return Promise.resolve(bars(from, 1400, 1));
  if (symbol === "^KS11") return Promise.resolve(bars(from, 3000, 1.001));
  if (symbol === "^KQ11") return Promise.resolve(bars(from, 900, 1.0005));
  return Promise.resolve(bars(from, 10_000, 1 + (TICKERS.indexOf(symbol) + 1) / 10_000));
}

const CELLS = syntheticCells("2025-01", "2026-08", { region: { US: 1.3, EU27: 1.2, JP: 1.1, ROW: 1.25 } });

const get = () => import("@/app/api/kbeauty/companies/route").then((m) => m.GET());
const uncached = (res: Response) => expect(res.headers.get("cache-control") ?? "").not.toMatch(/s-maxage|max-age|public/);

beforeEach(() => {
  vi.resetModules(); // a fresh route module: an empty FX memo
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  for (const f of [yahoo.fetchDailyHistory, store.readTradeCellsPooled, store.readTradeRuns]) f.mockReset();
  yahoo.fetchDailyHistory.mockImplementation(ok);
  store.readTradeCellsPooled.mockResolvedValue(CELLS);
  store.readTradeRuns.mockResolvedValue([]);
  boom.on = false;
  process.env.DATA_GO_KR_SERVICE_KEY = "k";
  delete process.env.KB_TRADE_FIXTURE;
});
afterEach(() => {
  vi.useRealTimers();
  process.env = { ...ENV };
});

describe("companies route", () => {
  it("answers every company complete from 17 reads, cached until the next close", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(companiesCacheControl(NOW.getTime(), "complete"));
    const body = await res.json();
    expect(body.state).toBe("complete");
    expect(body.gaps).toEqual([]);
    expect(body.companies).toHaveLength(14);
    expect(body.companies.map((c: { companyId: string }) => c.companyId)).toEqual(COMPANY_DRIVERS.map((d) => d.companyId));
    // 14 tickers + KOSPI + KOSDAQ + USD/KRW, under one shared deadline.
    expect(yahoo.fetchDailyHistory).toHaveBeenCalledTimes(17);
    expect(new Set(yahoo.fetchDailyHistory.mock.calls.map((c) => c[3])).size).toBe(1);
    expect(body.prices.asOf).toBe("2026-10-02");
    expect(body.fx.map((f: { label: string; rate: number }) => [f.label, f.rate])).toEqual([
      ["2Q26", 1400],
      ["2Q25", 1400],
      ["H1 2026", 1400],
      ["H1 2025", 1400],
      // The 3Q26 actuals' quarters, carried for their USD.
      ["3Q26", 1400],
      ["3Q25", 1400],
    ]);
    // It read every company's prior window.
    expect(store.readTradeCellsPooled.mock.calls[0][0].since).toBe("2025-01");
    const apr = body.companies.find((c: { companyId: string }) => c.companyId === "apr");
    expect(apr.fold.mix.marketGrowth).not.toBeNull();
    expect(apr).not.toHaveProperty("nowcast");
    expect(apr.stock.benchmark.symbol).toBe("^KS11");
    expect(apr.stock.periods.map((p: { id: string }) => p.id)).toEqual(["1m", "3m", "ytd", "1y"]);
    expect(apr.stock.periods.every((p: { excessPp: number | null }) => p.excessPp != null)).toBe(true);
    const clio = body.companies.find((c: { companyId: string }) => c.companyId === "clio");
    expect(clio.stock.benchmark.symbol).toBe("^KQ11");
    expect(body.companies.find((c: { companyId: string }) => c.companyId === "ifamily-sc").fold.disclosure).toBe("not_disclosed");
    // The 1Y sparkline: one window for the payload, every company drawn on it.
    expect(body.prices.spark.to).toBe("2026-10-02");
    expect(body.prices.spark.dates[0]).toBe(body.prices.spark.from);
    expect(body.prices.spark.from).toBe(apr.stock.periods.find((p: { id: string }) => p.id === "1y").from);
    for (const c of body.companies) {
      expect(c.stock.spark.stock, c.companyId).toHaveLength(body.prices.spark.dates.length);
      expect(c.stock.spark.index, c.companyId).toHaveLength(body.prices.spark.dates.length);
    }
  });

  it("reads a finished period's USD/KRW average once per server instance", async () => {
    await get();
    yahoo.fetchDailyHistory.mockClear();
    const res = await get();
    expect(yahoo.fetchDailyHistory).toHaveBeenCalledTimes(16);
    expect(yahoo.fetchDailyHistory.mock.calls.map((c) => c[0])).not.toContain("KRW=X");
    expect((await res.json()).fx).toHaveLength(6);
  });

  it("caches a not-fully-read export market for fifteen minutes and names the gap", async () => {
    store.readTradeCellsPooled.mockResolvedValue(CELLS.filter((c) => !(c.partner === "DE" && c.period === "2026-05")));
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(TRADE_EMPTY_CACHE_CONTROL);
    const body = await res.json();
    expect(body.state).toBe("partial");
    expect(body.cacheKind).toBe("exports");
    const silicon2 = body.companies.find((c: { companyId: string }) => c.companyId === "silicon2");
    expect(silicon2.state).toBe("partial");
    expect(silicon2.gaps[0]).toMatch(/^EU \(유럽연합\): market growth withheld — .*EU-27: 26 of 27 read in May 2026\.$/);
    expect(silicon2.fold.mix.marketGrowth).toBeNull();
    // World is its own read, not a sum of partners: the ODMs are untouched.
    expect(body.companies.find((c: { companyId: string }) => c.companyId === "cosmax").state).toBe("complete");
    expect(body.companies.find((c: { companyId: string }) => c.companyId === "amorepacific").fold.lines.find((l: { id: string }) => l.id === "greater_china").market.growth).not.toBeNull();
  });

  it("once every comparison has moved past the Aug 2026 entry's year, also reads that year for World and every named partner, so c is still found", async () => {
    // Every record on H1 2027 against H1 2026, at 20 Oct 2027 (Sep 2027 due): the market read starts Jan 2026, after Sep 2025.
    vi.doMock("@/lib/kbeauty/companyDrivers", async (orig) => {
      const real = await orig<typeof import("@/lib/kbeauty/companyDrivers")>();
      return {
        ...real,
        COMPANY_DRIVERS: real.COMPANY_DRIVERS.map((d) => ({ ...d, current: { label: "H1 2027", from: "2027-01", to: "2027-06" }, prior: { label: "H1 2026", from: "2026-01", to: "2026-06" } })),
      };
    });
    vi.setSystemTime(new Date("2027-10-20T03:00:00Z"));
    // World's 3304991000 in Aug 2026 $20mn heavier at 50,000 kg: inside Rest of world, as the entry is.
    const all = syntheticCells("2025-01", "2027-09", { region: { US: 1.3, ROW: 1.25 } }).map((c) =>
      c.partner === WORLD && c.period === "2026-08" && c.hs10 === "3304991000" ? { ...c, value: c.value + 20_000_000, qty: c.qty + 50_000, first: c.first + 20_000_000 } : c,
    );
    store.readTradeCellsPooled.mockImplementation(async (q: { since: string; until?: string; partners?: string[] }) =>
      all.filter((c) => c.period >= q.since && (!q.until || c.period <= q.until) && (!q.partners || q.partners.includes(c.partner))),
    );
    try {
      const res = await get();
      expect(res.status).toBe(200);
      const calls = store.readTradeCellsPooled.mock.calls.map((c) => c[0]);
      expect(calls[0].since).toBe("2026-01");
      expect(calls[1]).toEqual({ since: "2025-09", until: "2025-12", partners: [WORLD, ...NAMED_PARTNERS] });
      expect((await res.json()).entries.map((e: { letter: string }) => e.letter)).toEqual(["c"]);
    } finally {
      // Back to the board as it stood on NOW (the file-level mock), not the live records.
      vi.doMock("@/lib/kbeauty/companyDrivers", async (orig) => {
        const real = await orig<typeof import("@/lib/kbeauty/companyDrivers")>();
        const board = boardBefore3Q26(real.COMPANY_DRIVERS);
        return { ...real, COMPANY_DRIVERS: board, driverById: (id: string) => board.find((d) => d.companyId === id) };
      });
      vi.setSystemTime(NOW);
    }
  });

  it("applies the 10-year register: a line a declared acquisition, disposal or exit touches is not compared", async () => {
    const body = await (await get()).json();
    const lg = body.companies.find((c: { companyId: string }) => c.companyId === "lg-hnh");
    // LG Pra.L (Jun 2025) sits in H1 2025–H1 2026 on every LG H&H line: no line is compared.
    expect(lg.fold.mix.comparedLines).toBe(0);
    expect(lg.fold.lines.find((l: { id: string }) => l.id === "china").notCompared).toMatch(/^Not compared for H1 2026 against H1 2025: LG Pra\.L beauty-device brand and assets acquired from LG Electronics, 2025-06 \(size not disclosed\)/);
    // The Goutal exit (2025) takes Amorepacific's EMEA out; its other lines stay compared.
    const ap = body.companies.find((c: { companyId: string }) => c.companyId === "amorepacific");
    expect(ap.fold.lines.find((l: { id: string }) => l.id === "emea").compared).toBe(false);
    expect(ap.fold.lines.find((l: { id: string }) => l.id === "emea").notCompared).toMatch(/Goutal business terminated/);
    expect(ap.fold.mix.comparedLines).toBe(3);
    // Cosmax and Kolmar: no event in the window.
    expect(body.companies.find((c: { companyId: string }) => c.companyId === "cosmax").fold.mix.comparedLines).toBe(1);
    expect(body.companies.find((c: { companyId: string }) => c.companyId === "kolmar-korea").fold.mix.comparedLines).toBe(1);
  });

  it("names a failed price read, keeps every other company, and caches for five minutes", async () => {
    yahoo.fetchDailyHistory.mockImplementation((s: string, from: string) => (s === "257720.KQ" ? Promise.reject(new Error("HTTP 429")) : ok(s, from)));
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(EQUITY_PARTIAL_CACHE_CONTROL);
    const body = await res.json();
    expect(body.cacheKind).toBe("provider");
    expect(body.gaps).toEqual([{ source: "prices", text: "Price read failed — 257720.KQ: HTTP 429" }]);
    const s2 = body.companies.find((c: { companyId: string }) => c.companyId === "silicon2");
    expect(s2.stock.error).toMatch(/HTTP 429/);
    expect(s2.fold.mix.marketGrowth).not.toBeNull();
    expect(body.companies.find((c: { companyId: string }) => c.companyId === "vt").stock.error).toBeUndefined();
  });

  it("withholds USD figures, named, when USD/KRW cannot be read — KRW growth and markets stay", async () => {
    yahoo.fetchDailyHistory.mockImplementation((s: string, from: string) => (s === "KRW=X" ? Promise.reject(new Error("timeout")) : ok(s, from)));
    const res = await get();
    expect(res.headers.get("cache-control")).toBe(EQUITY_PARTIAL_CACHE_CONTROL);
    const body = await res.json();
    expect(body.gaps.filter((g: { source: string }) => g.source === "fx")).toHaveLength(4);
    expect(body.gaps[0].text).toMatch(/the USD\/KRW read failed \(timeout\)/);
    const cosmax = body.companies.find((c: { companyId: string }) => c.companyId === "cosmax");
    expect(cosmax.fold.total.usd.growth).toBeNull();
    expect(cosmax.fold.total.krw.growth).not.toBeNull();
    expect(cosmax.fold.mix.marketGrowth).not.toBeNull();
    expect(cosmax.fold.mix.outgrowthPp).toBeNull();
  });

  it("answers the declared records and prices, with the export gap named, when the store cannot be read", async () => {
    store.readTradeCellsPooled.mockRejectedValue(new Error("kb_trade_packed read failed: timeout"));
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(EQUITY_PARTIAL_CACHE_CONTROL);
    const body = await res.json();
    expect(body.exports).toMatchObject({ source: "unavailable", state: "failed", latestBanked: null });
    expect(body.gaps).toEqual([{ source: "exports", text: "Export store could not be read: kb_trade_packed read failed: timeout" }]);
    const apr = body.companies.find((c: { companyId: string }) => c.companyId === "apr");
    expect(apr.record.lines.length).toBeGreaterThan(0);
    expect(apr.stock.periods[0].excessPp).not.toBeNull();
    expect(apr.gaps).toContain("Korea Customs exports: Export store could not be read: kb_trade_packed read failed: timeout.");
  });

  it("says 'not connected' when the tables are missing and there is no key", async () => {
    delete process.env.DATA_GO_KR_SERVICE_KEY;
    store.readTradeCellsPooled.mockRejectedValue(new Error('relation "public.kb_trade_packed" does not exist'));
    const body = await (await get()).json();
    expect(body.exports.state).toBe("not_connected");
    expect(body.exports.message).toBe("Export feed not connected yet — waiting for the data.go.kr key.");
    expect(body.cacheKind).toBe("exports");
  });

  it("serves the synthetic fixture only with its banner, without touching the store", async () => {
    process.env.KB_TRADE_FIXTURE = "1";
    const body = await (await get()).json();
    expect(body.exports.source).toBe("fixture");
    expect(body.exports.banner).toBe(SAMPLE_BANNER);
    expect(store.readTradeCellsPooled).not.toHaveBeenCalled();
  });

  it("is a loud, uncached 500 when the fold itself throws", async () => {
    boom.on = true;
    const res = await get();
    expect(res.status).toBe(500);
    uncached(res);
    expect((await res.json()).error).toMatch(/fold exploded/);
  });
});
