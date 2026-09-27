import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * getEarningsCalendar / getIpoCalendar against a mocked Finnhub.
 *
 * The fake reproduces the behaviour that caused the bug: /calendar/earnings
 * answers any window date-descending and, past 1,500 rows, keeps the LATEST
 * dates and silently drops the EARLIEST — no error, no flag. (Measured on the
 * October 2026 grid: 1,500 rows starting 2026-10-12; Oct 1–9 were gone.)
 */

const CAP = 1500;

type RawRow = {
  symbol: string;
  date: string;
  hour: string;
  epsEstimate?: number | null;
  quarter?: number;
  year?: number;
};

/** `n` distinct rows on `date` (symbols S0…Sn-1 prefixed by the day). */
function rowsOn(date: string, n: number, hour = "amc"): RawRow[] {
  const day = date.slice(8);
  return Array.from({ length: n }, (_, i) => ({ symbol: `D${day}S${i}`, date, hour }));
}

interface FakeFinnhub {
  /** Every [from, to] the code asked /calendar/earnings for, in call order. */
  earningsWindows: string[];
  ipoCalls: number;
}

function stubFinnhub(opts: {
  earnings?: RawRow[];
  ipo?: (from: string, to: string) => { status: number; body?: unknown };
  earningsStatus?: (from: string, to: string) => number;
}): FakeFinnhub {
  const log: FakeFinnhub = { earningsWindows: [], ipoCalls: 0 };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const url = new URL(input);
      const from = url.searchParams.get("from")!;
      const to = url.searchParams.get("to")!;
      if (url.pathname === "/api/v1/calendar/earnings") {
        log.earningsWindows.push(`${from}..${to}`);
        const status = opts.earningsStatus?.(from, to) ?? 200;
        if (status !== 200) return { ok: false, status, json: async () => ({}) };
        const inRange = (opts.earnings ?? [])
          .filter((r) => r.date >= from && r.date <= to)
          .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
        // Finnhub's cap: keep the latest CAP rows, drop the earliest.
        const earningsCalendar = inRange.slice(0, CAP);
        return { ok: true, status: 200, json: async () => ({ earningsCalendar }) };
      }
      if (url.pathname === "/api/v1/calendar/ipo") {
        log.ipoCalls++;
        const r = opts.ipo?.(from, to) ?? { status: 200, body: { ipoCalendar: [] } };
        return { ok: r.status === 200, status: r.status, json: async () => r.body };
      }
      throw new Error(`unexpected fetch in test: ${url.pathname}`);
    }),
  );
  return log;
}

/** Fresh module per test: FINNHUB_KEY is read at import time and fetchJson's
 * in-memory cache would otherwise leak between tests. */
async function loadProviders(key = "test-key-not-real") {
  vi.resetModules();
  vi.stubEnv("FINNHUB_API_KEY", key);
  return import("../providers");
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("getEarningsCalendar — week-aligned chunks", () => {
  it("fetches the October 2026 grid as five Sun–Sat weeks, never one capped call", async () => {
    const log = stubFinnhub({ earnings: [] });
    const { getEarningsCalendar } = await loadProviders();
    await getEarningsCalendar("2026-09-27", "2026-10-31");
    expect(log.earningsWindows).toEqual([
      "2026-09-27..2026-10-03",
      "2026-10-04..2026-10-10",
      "2026-10-11..2026-10-17",
      "2026-10-18..2026-10-24",
      "2026-10-25..2026-10-31",
    ]);
  });

  it("recovers every row the single-call version lost to the cap", async () => {
    // Shape of the real October: quiet first weeks, a heavy last one — 1,545
    // rows in all, so one whole-grid call would lose the earliest 45.
    const earnings = [
      ...rowsOn("2026-10-01", 18),
      ...rowsOn("2026-10-02", 2),
      ...rowsOn("2026-10-06", 13),
      ...rowsOn("2026-10-12", 20),
      ...rowsOn("2026-10-22", 232),
      ...rowsOn("2026-10-27", 229),
      ...rowsOn("2026-10-28", 231),
      ...rowsOn("2026-10-29", 800),
    ];
    stubFinnhub({ earnings });
    const { getEarningsCalendar } = await loadProviders();
    const out = await getEarningsCalendar("2026-09-27", "2026-10-31");
    expect(out).toHaveLength(1545);
    const count = (d: string) => out.filter((e) => e.date === d).length;
    expect(count("2026-10-01")).toBe(18);
    expect(count("2026-10-02")).toBe(2);
    expect(count("2026-10-06")).toBe(13);
    expect(count("2026-10-12")).toBe(20);
  });

  it("widens a mid-week window to whole weeks, clips the result, and reuses the grid's cache", async () => {
    const earnings = [
      ...rowsOn("2026-09-21", 3), // Mon, before the tile window
      ...rowsOn("2026-09-25", 4), // Fri, first tile day
      ...rowsOn("2026-10-05", 5), // Mon, last tile day
      ...rowsOn("2026-10-06", 6), // Tue, after the tile window
    ];
    const log = stubFinnhub({ earnings });
    const { getEarningsCalendar } = await loadProviders();

    // September grid first (Aug 30 – Oct 3), then the Home tile's ET window
    // (today−3 … today+7 for Mon 2026-09-28).
    await getEarningsCalendar("2026-08-30", "2026-10-03");
    const gridCalls = log.earningsWindows.length;
    const tile = await getEarningsCalendar("2026-09-25", "2026-10-05");

    // Only the week the grid didn't cover goes over the wire.
    expect(log.earningsWindows.slice(gridCalls)).toEqual(["2026-10-04..2026-10-10"]);
    expect(new Set(tile.map((e) => e.date))).toEqual(new Set(["2026-09-25", "2026-10-05"]));
    expect(tile).toHaveLength(9);
  });

  it("returns rows latest-date-first across chunks, like a single Finnhub call", async () => {
    stubFinnhub({ earnings: [...rowsOn("2026-10-01", 1), ...rowsOn("2026-10-14", 1), ...rowsOn("2026-10-07", 1)] });
    const { getEarningsCalendar } = await loadProviders();
    const out = await getEarningsCalendar("2026-09-27", "2026-10-31");
    expect(out.map((e) => e.date)).toEqual(["2026-10-14", "2026-10-07", "2026-10-01"]);
  });
});

describe("getEarningsCalendar — row-cap splitting", () => {
  it("splits a capped week in half, recursively, until every piece is under the cap", async () => {
    // Week of Oct 25: 1,700 rows. Whole week capped → [25..28] (1,600, still
    // capped) + [29..31]; [25..28] → [25..26] + [27..28].
    const earnings = [
      ...rowsOn("2026-10-26", 700),
      ...rowsOn("2026-10-27", 500),
      ...rowsOn("2026-10-28", 400),
      ...rowsOn("2026-10-29", 100),
    ];
    const log = stubFinnhub({ earnings });
    const { getEarningsCalendar } = await loadProviders();
    const out = await getEarningsCalendar("2026-10-25", "2026-10-31");

    expect(log.earningsWindows).toEqual([
      "2026-10-25..2026-10-31",
      "2026-10-25..2026-10-28",
      "2026-10-29..2026-10-31",
      "2026-10-25..2026-10-26",
      "2026-10-27..2026-10-28",
    ]);
    expect(out).toHaveLength(1700);
    expect(out.filter((e) => e.date === "2026-10-26")).toHaveLength(700);
  });

  it("treats exactly 1,500 rows as possibly truncated", async () => {
    const log = stubFinnhub({ earnings: [...rowsOn("2026-10-27", 750), ...rowsOn("2026-10-28", 750)] });
    const { getEarningsCalendar } = await loadProviders();
    const out = await getEarningsCalendar("2026-10-25", "2026-10-31");
    expect(log.earningsWindows.length).toBeGreaterThan(1);
    expect(out).toHaveLength(1500);
  });

  it("throws when a single day is still at the cap — never a silently partial day", async () => {
    stubFinnhub({ earnings: [...rowsOn("2026-10-27", 1600), ...rowsOn("2026-10-28", 10)] });
    const { getEarningsCalendar } = await loadProviders();
    await expect(getEarningsCalendar("2026-10-25", "2026-10-31")).rejects.toThrow(
      /2026-10-27 alone hits Finnhub's 1500-row cap/,
    );
  });
});

describe("getEarningsCalendar — dedupe and fail-loud", () => {
  it("dedupes on date|symbol|hour but keeps a genuinely different session", async () => {
    stubFinnhub({
      earnings: [
        // Finnhub's real repeat: same row labelled FY2026 and FY2027.
        { symbol: "NCZ", date: "2026-10-05", hour: "", quarter: 2, year: 2026 },
        { symbol: "NCZ", date: "2026-10-05", hour: "", quarter: 2, year: 2027 },
        { symbol: "XYZ", date: "2026-10-06", hour: "bmo" },
        { symbol: "XYZ", date: "2026-10-06", hour: "amc" },
      ],
    });
    const { getEarningsCalendar } = await loadProviders();
    const out = await getEarningsCalendar("2026-10-04", "2026-10-10");
    expect(out.filter((e) => e.symbol === "NCZ")).toHaveLength(1);
    expect(out.filter((e) => e.symbol === "XYZ").map((e) => e.hour).sort()).toEqual(["amc", "bmo"]);
  });

  it("fails the whole request if any week fails — a month missing a week is the bug", async () => {
    stubFinnhub({
      earnings: rowsOn("2026-10-01", 5),
      earningsStatus: (from) => (from === "2026-10-11" ? 429 : 200),
    });
    const { getEarningsCalendar } = await loadProviders();
    await expect(getEarningsCalendar("2026-09-27", "2026-10-31")).rejects.toThrow(/Upstream 429/);
  });

  it("rejects malformed and over-wide windows before calling Finnhub", async () => {
    const log = stubFinnhub({ earnings: [] });
    const { getEarningsCalendar } = await loadProviders();
    await expect(getEarningsCalendar("2026-02-31", "2026-03-07")).rejects.toThrow(/YYYY-MM-DD/);
    await expect(getEarningsCalendar("2026-10-01&x=1", "2026-10-07")).rejects.toThrow(/YYYY-MM-DD/);
    await expect(getEarningsCalendar("2020-01-01", "2030-12-31")).rejects.toThrow(/max 8/);
    expect(log.earningsWindows).toEqual([]);
  });

  it("answers an inverted window with no rows and no calls", async () => {
    const log = stubFinnhub({ earnings: rowsOn("2026-10-01", 5) });
    const { getEarningsCalendar } = await loadProviders();
    expect(await getEarningsCalendar("2026-10-31", "2026-10-01")).toEqual([]);
    expect(log.earningsWindows).toEqual([]);
  });

  it("keeps the no-key demo path on mock rows", async () => {
    const log = stubFinnhub({ earnings: [] });
    const { getEarningsCalendar } = await loadProviders("");
    expect((await getEarningsCalendar("2026-10-05", "2026-10-09")).length).toBeGreaterThan(0);
    expect(log.earningsWindows).toEqual([]);
  });
});

describe("getIpoCalendar — never fabricates in live mode", () => {
  const MOCK_NAMES = ["Helios Robotics", "Northwind AI", "Cobalt Bio", "Vertex Cloud", "Aster Energy"];

  it("throws on an upstream error instead of returning mock IPOs", async () => {
    stubFinnhub({ ipo: () => ({ status: 429 }) });
    const { getIpoCalendar } = await loadProviders();
    await expect(getIpoCalendar("2026-09-27", "2026-10-31")).rejects.toThrow(/Upstream 429/);
  });

  it("throws on a non-array payload instead of returning mock IPOs", async () => {
    stubFinnhub({ ipo: () => ({ status: 200, body: { error: "API limit reached" } }) });
    const { getIpoCalendar } = await loadProviders();
    await expect(getIpoCalendar("2026-09-27", "2026-10-31")).rejects.toThrow(/IPO calendar unavailable/);
  });

  it("maps a real payload, and an empty month stays empty", async () => {
    stubFinnhub({
      ipo: (from) => ({
        status: 200,
        body: {
          ipoCalendar:
            from === "2026-09-27"
              ? [{ symbol: "ACME", name: "Acme Corp", date: "2026-10-08", exchange: "NASDAQ", price: "14-16", numberOfShares: 5_000_000 }]
              : [],
        },
      }),
    });
    const { getIpoCalendar } = await loadProviders();
    expect(await getIpoCalendar("2026-09-27", "2026-10-31")).toEqual([
      { symbol: "ACME", name: "Acme Corp", date: "2026-10-08", exchange: "NASDAQ", priceRange: "14-16", shares: 5_000_000 },
    ]);
    expect(await getIpoCalendar("2028-01-02", "2028-01-08")).toEqual([]);
  });

  it("keeps the no-key demo path on mock IPOs", async () => {
    const log = stubFinnhub({});
    const { getIpoCalendar } = await loadProviders("");
    const out = await getIpoCalendar("2026-09-01", "2026-10-31");
    expect(out.length).toBeGreaterThan(0);
    expect(out.every((e) => MOCK_NAMES.includes(e.name))).toBe(true);
    expect(log.ipoCalls).toBe(0);
  });
});
