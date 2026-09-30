import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchDailyHistory, parseYahooChart } from "../yahooDaily";

/**
 * The provider parse. Shapes copied from a live 278470.KS response
 * (2026-09-29): KRX daily bars are stamped 00:00 UTC with gmtoffset 32400.
 */
const chart = (over: Record<string, unknown> = {}) => ({
  chart: {
    result: [
      {
        meta: { gmtoffset: 32400, exchangeTimezoneName: "Asia/Seoul" },
        timestamp: [1708992000, 1709078400, 1709164800, 1790607600],
        indicators: { quote: [{ close: [63500, null, 59600, 362500] }] },
        events: { splits: { "1730332800": { date: 1730332800, numerator: 5, denominator: 1, splitRatio: "5:1" } } },
        ...over,
      },
    ],
    error: null,
  },
});

describe("parseYahooChart", () => {
  it("dates each bar in exchange-local time and leaves null closes out as gaps", () => {
    const h = parseYahooChart(chart());
    expect(h.bars).toEqual([
      { date: "2024-02-27", close: 63500 },
      { date: "2024-02-29", close: 59600 },
      // 15:00 UTC on the 28th is 00:00 KST on the 29th — the KRX date, not the UTC one.
      { date: "2026-09-29", close: 362500 },
    ]);
  });

  it("keeps the provider's split records for explaining breaks", () => {
    expect(parseYahooChart(chart()).splits).toEqual([{ date: "2024-10-31", ratio: "5:1" }]);
  });

  it("throws on a provider error or an empty answer — never an empty series", () => {
    expect(() => parseYahooChart({ chart: { result: null, error: { description: "No data found, symbol may be delisted" } } })).toThrow(/delisted/);
    expect(() => parseYahooChart({ chart: { result: [], error: null } })).toThrow(/no chart result/);
    expect(() => parseYahooChart(null)).toThrow();
  });
});

/**
 * The read's retry and time budget. A read that fails is named by the route
 * and excluded from its sub-basket's whole history, so WHICH failures are
 * retried decides how often a transient blip damages the index.
 */
describe("fetchDailyHistory", () => {
  const fetchMock = vi.fn();
  const okRes = () => new Response(JSON.stringify(chart()), { status: 200 });
  const status = (n: number, headers: Record<string, string> = {}) => new Response("{}", { status: n, headers });
  const T0 = Date.UTC(2026, 8, 29, 12);
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout"] });
    vi.setSystemTime(T0);
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("retries a 429 once, after a pause — rate limiting is 'not now', not 'never'", async () => {
    fetchMock.mockResolvedValueOnce(status(429)).mockResolvedValueOnce(okRes());
    const p = fetchDailyHistory("278470.KS", "2020-12-14", T0);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(fetchMock).toHaveBeenCalledTimes(1); // still waiting
    await vi.advanceTimersByTimeAsync(1);
    await expect(p).resolves.toMatchObject({ bars: expect.any(Array) });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("waits the provider's own Retry-After when it is short", async () => {
    fetchMock.mockResolvedValueOnce(status(429, { "retry-after": "1" })).mockResolvedValueOnce(okRes());
    const p = fetchDailyHistory("278470.KS", "2020-12-14", T0);
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(p).resolves.toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not wait out a long Retry-After — it fails by name, once", async () => {
    fetchMock.mockResolvedValue(status(429, { "retry-after": "120" }));
    await expect(fetchDailyHistory("278470.KS", "2020-12-14", T0)).rejects.toThrow(/HTTP 429 \(asked to wait 120 s\)/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fails a second 429 by name", async () => {
    fetchMock.mockResolvedValue(status(429));
    const p = fetchDailyHistory("278470.KS", "2020-12-14", T0);
    const caught = p.catch((e: Error) => e);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(((await caught) as Error).message).toBe("HTTP 429");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry any other 4xx", async () => {
    fetchMock.mockResolvedValue(status(404));
    await expect(fetchDailyHistory("278470.KS", "2020-12-14", T0)).rejects.toThrow("HTTP 404");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("carries the status, so the route can tell 'no data for this symbol' from a blip", async () => {
    // Yahoo's answer for a delisted KRX ticker (091990.KQ, checked 2026-09-29).
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ chart: { result: null, error: { code: "Not Found", description: "No data found, symbol may be delisted" } } }), { status: 404 }));
    await expect(fetchDailyHistory("091990.KQ", "2020-12-14", T0)).rejects.toMatchObject({ message: "HTTP 404", status: 404 });
  });

  it("starts nothing, and waits for nothing, past the caller's deadline", async () => {
    await expect(fetchDailyHistory("278470.KS", "2020-12-14", T0, T0 - 1)).rejects.toThrow(/read budget/);
    expect(fetchMock).not.toHaveBeenCalled();
    // A 429 whose retry pause would end past the deadline is not retried.
    fetchMock.mockResolvedValue(status(429));
    await expect(fetchDailyHistory("278470.KS", "2020-12-14", T0, T0 + 1_500)).rejects.toThrow("HTTP 429");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("names a timeout that is the budget running out, and does not retry it", async () => {
    fetchMock.mockRejectedValue(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
    await expect(fetchDailyHistory("278470.KS", "2020-12-14", T0, T0 + 4_000)).rejects.toThrow(/read budget/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // The provider's own 15 s timeout, with budget to spare, is retried once.
    fetchMock.mockClear();
    const p = fetchDailyHistory("278470.KS", "2020-12-14", T0).catch((e: Error) => e);
    await vi.advanceTimersByTimeAsync(800);
    expect(((await p) as Error).name).toBe("TimeoutError");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("cuts an attempt's timeout to the budget that is left", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    // A fresh Response per call: a body can be read only once.
    fetchMock.mockImplementation(() => Promise.resolve(okRes()));
    await fetchDailyHistory("278470.KS", "2020-12-14", T0, T0 + 4_000);
    expect(timeout).toHaveBeenCalledWith(4_000);
    await fetchDailyHistory("278470.KS", "2020-12-14", T0);
    expect(timeout).toHaveBeenLastCalledWith(15_000);
    timeout.mockRestore();
  });
});
