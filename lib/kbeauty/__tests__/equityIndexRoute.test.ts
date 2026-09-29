import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { equityIndexCacheControl } from "../cachePolicy";
import { BASKET_MEMBERS, resolvedMembers } from "../equityBasket";
import { EXCHANGE_HOLIDAYS } from "@/lib/marketHolidays.generated";
import type { DailyHistory } from "../yahooDaily";

/**
 * /api/kbeauty/equity-index — partial failure is named, total failure is a
 * loud, uncached 500. The reads are mocked; the fold runs for real.
 */
const yahoo = vi.hoisted(() => ({ fetchDailyHistory: vi.fn() }));
vi.mock("@/lib/kbeauty/yahooDaily", () => yahoo);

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
});
afterEach(() => vi.useRealTimers());

describe("equity index route", () => {
  it("builds every line from 16 reads and caches the 200 until the next close", async () => {
    yahoo.fetchDailyHistory.mockImplementation(ok);
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(equityIndexCacheControl(NOW.getTime()));
    const body = await res.json();
    expect(yahoo.fetchDailyHistory).toHaveBeenCalledTimes(BASKET_MEMBERS.length + 2);
    expect(body.requests).toBe(16);
    expect(body.asOf).toBe("2026-09-29");
    expect(body.baseDate).toBe("2021-01-04");
    expect(body.lines.map((l: { id: string }) => l.id)).toEqual(["new_wave", "legacy", "odm", "distributor", "all"]);
    expect(body.members).toHaveLength(BASKET_MEMBERS.length);
    expect(body.excluded).toEqual([]);
  });

  it("names a member whose read failed, and builds its sub-basket from the rest", async () => {
    yahoo.fetchDailyHistory.mockImplementation((s: string) => (s === "257720.KQ" || s === "018290.KQ" ? Promise.reject(new Error("HTTP 404")) : ok(s)));
    const res = await get();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.excluded.map((x: { symbol: string }) => x.symbol).sort()).toEqual(["018290.KQ", "257720.KQ"]);
    expect(body.excluded[0].reason).toMatch(/HTTP 404/);
    // Distributors had one member: with it gone the line never starts — said, not faked.
    expect(body.lines.find((l: { id: string }) => l.id === "distributor").base).toBeNull();
    expect(body.lines.find((l: { id: string }) => l.id === "new_wave").membersNow).toBe(5);
  });

  it("names a failed benchmark and keeps the calendar from the other", async () => {
    yahoo.fetchDailyHistory.mockImplementation((s: string) => (s === "^KQ11" ? Promise.reject(new Error("HTTP 500")) : ok(s)));
    const res = await get();
    expect(res.status).toBe(200);
    const body = await res.json();
    const kq = body.benchmarks.find((b: { symbol: string }) => b.symbol === "^KQ11");
    expect(kq.levels).toBeNull();
    expect(kq.error).toMatch(/HTTP 500/);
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
  it("never holds a pre-close copy past 16:00 KST", () => {
    expect(equityIndexCacheControl(at(15))).toMatch(/s-maxage=3600,/);
    expect(equityIndexCacheControl(at(11))).toMatch(/s-maxage=18000,/);
  });
  it("floors at five minutes and caps at six hours", () => {
    expect(equityIndexCacheControl(at(15, 59))).toMatch(/s-maxage=300,/);
    expect(equityIndexCacheControl(at(17))).toMatch(/s-maxage=21600,/);
    expect(equityIndexCacheControl(at(17))).toMatch(/stale-while-revalidate=21600$/);
  });
});
