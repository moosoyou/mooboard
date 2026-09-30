import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EQUITY_PARTIAL_CACHE_CONTROL, equityIndexCacheControl, equityIndexIsPartial } from "../cachePolicy";
import { BASKET_MEMBERS, resolvedMembers } from "../equityBasket";
import { EXCHANGE_HOLIDAYS } from "@/lib/marketHolidays.generated";
import type { DailyHistory } from "../yahooDaily";

/**
 * /api/kbeauty/equity-index — partial failure is named and cached for minutes,
 * total failure is a loud, uncached 500. The reads are mocked; the fold runs
 * for real.
 */
const yahoo = vi.hoisted(() => ({ fetchDailyHistory: vi.fn() }));
vi.mock("@/lib/kbeauty/yahooDaily", () => yahoo);
/** Declared delistings for one test — no member is delisted today, so the
 *  real basket is passed through with `delistedAfter` set where asked. */
const delist = vi.hoisted(() => new Map<string, string>());
vi.mock("@/lib/kbeauty/equityBasket", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/kbeauty/equityBasket")>();
  return {
    ...real,
    resolvedMembers: (...args: Parameters<typeof real.resolvedMembers>) =>
      real.resolvedMembers(...args).map((m) => (delist.has(m.companyId) ? { ...m, delistedAfter: delist.get(m.companyId) } : m)),
  };
});

const NOW = new Date("2026-09-29T12:00:00Z"); // 21:00 KST — the day's close is final
const KR = new Set(EXCHANGE_HOLIDAYS.kr);

function history(from: string): DailyHistory {
  const bars: DailyHistory["bars"] = [];
  let p = 100;
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= NOW.getTime(); t += 86_400_000) {
    const d = new Date(t).toISOString().slice(0, 10);
    const w = new Date(t).getUTCDay();
    if (w === 0 || w === 6 || KR.has(d)) continue;
    p *= 1.0004;
    bars.push({ date: d, close: p });
  }
  return { bars, splits: [] };
}
const listedOn = new Map(resolvedMembers().map((m) => [m.ticker, m.listedOn]));
const ok = (symbol: string) => Promise.resolve(history(listedOn.get(symbol) && listedOn.get(symbol)! > "2020-12-14" ? listedOn.get(symbol)! : "2020-12-14"));

const get = () => import("@/app/api/kbeauty/equity-index/route").then((m) => m.GET());

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  yahoo.fetchDailyHistory.mockReset();
  delist.clear();
});
afterEach(() => vi.useRealTimers());

describe("equity index route", () => {
  it("builds every line from 16 reads and caches the 200 until the next close", async () => {
    yahoo.fetchDailyHistory.mockImplementation(ok);
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(equityIndexCacheControl(NOW.getTime()));
    expect(res.headers.get("cache-control")).toMatch(/s-maxage=21600, stale-while-revalidate=21600/);
    const body = await res.json();
    expect(body.partial).toBe(false);
    expect(yahoo.fetchDailyHistory).toHaveBeenCalledTimes(BASKET_MEMBERS.length + 2);
    expect(body.requests).toBe(16);
    expect(body.asOf).toBe("2026-09-29");
    expect(body.baseDate).toBe("2021-01-04");
    expect(body.lines.map((l: { id: string }) => l.id)).toEqual(["new_wave", "legacy", "odm", "distributor", "all"]);
    expect(body.members).toHaveLength(BASKET_MEMBERS.length);
    expect(body.excluded).toEqual([]);
  });

  it("gives every read one shared deadline inside the route's time limit", async () => {
    yahoo.fetchDailyHistory.mockImplementation(ok);
    await get();
    const deadlines = new Set(yahoo.fetchDailyHistory.mock.calls.map((c) => c[3]));
    expect(deadlines.size).toBe(1);
    const [deadline] = [...deadlines] as number[];
    const { maxDuration } = await import("@/app/api/kbeauty/equity-index/route");
    expect(deadline - NOW.getTime()).toBeGreaterThan(0);
    // Room left after the last read for the fold and the response.
    expect(deadline - NOW.getTime()).toBeLessThanOrEqual((maxDuration - 10) * 1000);
  });

  it("names a member whose read failed, and builds its sub-basket from the rest", async () => {
    yahoo.fetchDailyHistory.mockImplementation((s: string) => (s === "257720.KQ" || s === "018290.KQ" ? Promise.reject(new Error("HTTP 404")) : ok(s)));
    const res = await get();
    expect(res.status).toBe(200);
    // One transient failure must not hold the damaged copy until the next close.
    expect(res.headers.get("cache-control")).toBe(EQUITY_PARTIAL_CACHE_CONTROL);
    expect(res.headers.get("cache-control")).not.toMatch(/stale-while-revalidate/);
    const body = await res.json();
    expect(body.partial).toBe(true);
    expect(body.excluded.map((x: { symbol: string }) => x.symbol).sort()).toEqual(["018290.KQ", "257720.KQ"]);
    expect(body.excluded[0].reason).toMatch(/HTTP 404/);
    // Distributors had one member: with it gone the line never starts — said, not faked.
    expect(body.lines.find((l: { id: string }) => l.id === "distributor").base).toBeNull();
    expect(body.lines.find((l: { id: string }) => l.id === "new_wave").membersNow).toBe(5);
  });

  /**
   * What a delisting does with THIS provider: Yahoo answers a delisted KRX
   * ticker with HTTP 404 "No data found, symbol may be delisted", so the
   * member cannot stay in its past levels. It is named as survivorship bias,
   * and — the answer being permanent — it does not put the read on the
   * five-minute partial cache forever.
   */
  it("names a declared delisting whose history the provider dropped, and caches the read as complete", async () => {
    delist.set("silicon2", "2026-06-30");
    const noData = Object.assign(new Error("HTTP 404"), { status: 404 });
    yahoo.fetchDailyHistory.mockImplementation((s: string) => (s === "257720.KQ" ? Promise.reject(noData) : ok(s)));
    const res = await get();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.excluded).toEqual([
      expect.objectContaining({ symbol: "257720.KQ", gone: true, reason: expect.stringMatching(/no longer serves its history \(HTTP 404\).*every past level.*survivorship/) }),
    ]);
    // Silicon2 was the Distributors line: with its history gone the line never starts.
    expect(body.lines.find((l: { id: string }) => l.id === "distributor").base).toBeNull();
    expect(body.partial).toBe(false);
    expect(res.headers.get("cache-control")).toBe(equityIndexCacheControl(NOW.getTime()));
  });

  it("keeps a 404 for a member NOT declared delisted partial — that is a fault, not a delisting", async () => {
    const noData = Object.assign(new Error("HTTP 404"), { status: 404 });
    yahoo.fetchDailyHistory.mockImplementation((s: string) => (s === "257720.KQ" ? Promise.reject(noData) : ok(s)));
    const res = await get();
    const body = await res.json();
    expect(body.excluded[0].gone).toBeUndefined();
    expect(body.partial).toBe(true);
    expect(res.headers.get("cache-control")).toBe(EQUITY_PARTIAL_CACHE_CONTROL);
  });

  it("names a failed benchmark and keeps the calendar from the other", async () => {
    yahoo.fetchDailyHistory.mockImplementation((s: string) => (s === "^KQ11" ? Promise.reject(new Error("HTTP 500")) : ok(s)));
    const res = await get();
    expect(res.status).toBe(200);
    const body = await res.json();
    const kq = body.benchmarks.find((b: { symbol: string }) => b.symbol === "^KQ11");
    expect(kq.levels).toBeNull();
    expect(kq.error).toMatch(/HTTP 500/);
    expect(body.excluded).toEqual([]);
    expect(body.partial).toBe(true);
    expect(res.headers.get("cache-control")).toBe(EQUITY_PARTIAL_CACHE_CONTROL);
  });

  it("fails loudly, uncached, when no calendar can be built", async () => {
    yahoo.fetchDailyHistory.mockImplementation((s: string) => (s.startsWith("^") ? Promise.reject(new Error("timeout")) : ok(s)));
    const res = await get();
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control") ?? "").not.toMatch(/s-maxage|max-age|public/);
    const body = await res.json();
    expect(body.error).toMatch(/calendar/);
    expect(body.failedReads).toEqual(["^KS11: timeout", "^KQ11: timeout"]);
  });

  it("fails loudly, uncached, when every member read fails", async () => {
    yahoo.fetchDailyHistory.mockImplementation((s: string) => (s.startsWith("^") ? ok(s) : Promise.reject(new Error("HTTP 429"))));
    const res = await get();
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control") ?? "").not.toMatch(/s-maxage|max-age|public/);
    expect((await res.json()).error).toMatch(/no member/);
  });
});

describe("equity index cache policy", () => {
  const at = (kstHour: number, kstMin = 0) => Date.UTC(2026, 8, 29, kstHour - 9, kstMin);
  it("never holds a pre-close copy past 17:00 KST, when today's close starts to count", () => {
    expect(equityIndexCacheControl(at(15))).toMatch(/s-maxage=7200,/);
    expect(equityIndexCacheControl(at(12))).toMatch(/s-maxage=18000,/);
  });
  it("floors at five minutes and caps at six hours", () => {
    expect(equityIndexCacheControl(at(16, 59))).toMatch(/s-maxage=300,/);
    expect(equityIndexCacheControl(at(17))).toMatch(/s-maxage=21600,/);
    expect(equityIndexCacheControl(at(17))).toMatch(/stale-while-revalidate=21600$/);
  });
  it("gives a partial read five minutes and no stale copy", () => {
    expect(EQUITY_PARTIAL_CACHE_CONTROL).toBe("public, s-maxage=300");
  });
});

describe("what makes a read partial", () => {
  const complete = {
    asOf: "2026-09-29",
    excluded: [],
    benchmarks: [
      { symbol: "^KS11", label: "KOSPI", levels: [], returns: {} as never },
      { symbol: "^KQ11", label: "KOSDAQ", levels: [], returns: {} as never },
    ],
    calendar: { sessions: 1, offSessionBars: [], unprintedSessions: [], commonGaps: [] },
  };
  it("is not a complete read", () => {
    expect(equityIndexIsPartial(complete)).toBe(false);
  });
  it("is a member excluded, or a benchmark missing", () => {
    expect(equityIndexIsPartial({ ...complete, excluded: [{ symbol: "257720.KQ", companyId: "silicon2", name: "Silicon2", basket: "distributor", reason: "HTTP 429" }] })).toBe(true);
    expect(equityIndexIsPartial({ ...complete, benchmarks: [complete.benchmarks[0], { ...complete.benchmarks[1], levels: null, error: "HTTP 500" }] })).toBe(true);
  });
  it("is the latest session not posted yet — by the indices, or by most members", () => {
    expect(equityIndexIsPartial({ ...complete, asOf: "2026-09-28", calendar: { ...complete.calendar, unprintedSessions: ["2026-09-29"] } })).toBe(true);
    expect(equityIndexIsPartial({ ...complete, calendar: { ...complete.calendar, commonGaps: [{ date: "2026-09-29", missing: 12, of: 14 }] } })).toBe(true);
  });
  it("is NOT a declared delisting the provider no longer serves — every read repeats it", () => {
    const gone = { symbol: "257720.KQ", companyId: "silicon2", name: "Silicon2", basket: "distributor" as const, reason: "delisted…", gone: true as const };
    expect(equityIndexIsPartial({ ...complete, excluded: [gone] })).toBe(false);
    expect(equityIndexIsPartial({ ...complete, excluded: [gone, { ...gone, symbol: "018290.KQ", gone: undefined }] })).toBe(true);
  });

  it("is NOT a flag on history, which every read repeats", () => {
    // 2025-09-19: every stock missing while the indices printed — permanent.
    expect(equityIndexIsPartial({ ...complete, calendar: { ...complete.calendar, commonGaps: [{ date: "2025-09-19", missing: 14, of: 14 }] } })).toBe(false);
    expect(equityIndexIsPartial({ ...complete, calendar: { ...complete.calendar, unprintedSessions: ["2026-07-14"] } })).toBe(false);
  });
});
