import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EXPORTS_UNAVAILABLE, FX_UNAVAILABLE, historyCardUnavailable } from "../unavailable";
import { NextRequest } from "next/server";
import { COMPANY_HISTORY_CACHE_CONTROL, COMPANY_HISTORY_FAILED_CACHE_CONTROL, COMPANY_HISTORY_PARTIAL_CACHE_CONTROL, companyHistoryCacheControl } from "../cachePolicy";
import { FX_HISTORY_FROM } from "../fx";
import { CUSTOMS_BANK_FROM } from "../trade";
import type { DailyHistory } from "../yahooDaily";
import { NAMED_PARTNERS } from "../tradeRegions";
import { syntheticCells } from "./companyFixtures";

/**
 * /api/kbeauty/company-history — the store and the provider are mocked; the
 * fold runs for real. The states: complete (six hours), partial (fifteen
 * minutes: an unread export month, a failed USD/KRW or store read), a 500
 * with no-store, and the 400/404 answers.
 */
const yahoo = vi.hoisted(() => ({ fetchDailyHistory: vi.fn() }));
vi.mock("@/lib/kbeauty/yahooDaily", () => yahoo);
const store = vi.hoisted(() => ({ readTradeCellsPooled: vi.fn(), readTradeRuns: vi.fn(), readTradeVintages: vi.fn() }));
vi.mock("@/lib/kbeauty/tradeStore.supabase", () => store);
const boom = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/kbeauty/companyHistoryFold", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/kbeauty/companyHistoryFold")>();
  return {
    ...real,
    foldCompanyHistory: (...a: Parameters<typeof real.foldCompanyHistory>) => {
      if (boom.on) throw new Error("fold exploded");
      return real.foldCompanyHistory(...a);
    },
  };
});

const NOW = new Date("2026-10-02T12:00:00Z");
const ENV = { ...process.env };

function weekdayBars(from: string, close: number): DailyHistory {
  const bars: DailyHistory["bars"] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= NOW.getTime(); t += 86_400_000) {
    const w = new Date(t).getUTCDay();
    if (w === 0 || w === 6) continue;
    bars.push({ date: new Date(t).toISOString().slice(0, 10), close });
  }
  return { bars, splits: [] };
}

const CELLS = syntheticCells("2016-09", "2026-08");
/** The store answers like the packed view: only the partners asked for, from `since` to `until`. */
function readCells(q: { since: string; until?: string; partners?: string[] }, cells = CELLS) {
  return Promise.resolve(cells.filter((c) => c.period >= q.since && (!q.until || c.period <= q.until) && (!q.partners || q.partners.includes(c.partner))));
}

const get = (qs: string) => import("@/app/api/kbeauty/company-history/route").then((m) => m.GET(new NextRequest(`http://localhost/api/kbeauty/company-history${qs}`)));

beforeEach(() => {
  vi.resetModules(); // a fresh route module: an empty FX memo
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  for (const f of [yahoo.fetchDailyHistory, store.readTradeCellsPooled, store.readTradeRuns]) f.mockReset();
  yahoo.fetchDailyHistory.mockImplementation((symbol: string, from: string) => Promise.resolve(weekdayBars(from, 1400)));
  store.readTradeCellsPooled.mockImplementation(readCells);
  store.readTradeRuns.mockResolvedValue([]);
  boom.on = false;
  process.env.DATA_GO_KR_SERVICE_KEY = "k";
  delete process.env.KB_TRADE_FIXTURE;
});
afterEach(() => {
  vi.useRealTimers();
  process.env = { ...ENV };
});

describe("company-history route", () => {
  it("answers a company complete, reading its partners from CUSTOMS_BANK_FROM and every other partner for the board month and the entry's year only, cached six hours", async () => {
    // LG H&H's register runs through 3Q26, so the bank here reaches Sep 2026 (as it did before the 3Q26 reports were
    // filed): every filed quarter is read in full.
    const through3Q = syntheticCells("2016-09", "2026-09");
    store.readTradeCellsPooled.mockImplementation((q: { since: string; until?: string; partners?: string[] }) => readCells(q, through3Q));
    const res = await get("?company=lg-hnh");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(COMPANY_HISTORY_CACHE_CONTROL);
    expect(COMPANY_HISTORY_CACHE_CONTROL).toBe(companyHistoryCacheControl("complete"));
    const body = await res.json();
    expect(body.state).toBe("complete");
    expect(body.gaps).toEqual([]);
    expect(body.companyId).toBe("lg-hnh");
    // Its own partners — China, Taiwan, ASEAN-10 and World — from 2016-09 in one
    // pooled read (the store groups them; tradeStore.test.ts pins how).
    const calls = store.readTradeCellsPooled.mock.calls.map((c) => c[0] as { since: string; until?: string; partners: string[] });
    expect(calls.filter((q) => q.since === CUSTOMS_BANK_FROM)).toHaveLength(1);
    // LG H&H's record starts in 2015, but its own read never reaches before the
    // span the comparison is verified for (CUSTOMS_BANK_FROM, 2016-09).
    const own = calls.filter((q) => q.since === CUSTOMS_BANK_FROM).flatMap((q) => q.partners);
    expect(new Set(own).size).toBe(13);
    expect(own).toHaveLength(13);
    expect(own).toContain("WORLD");
    // Every other named partner for the six months before the expected month — the board month needs them all — and,
    // up to them, for the Aug 2026 entry's year (Sep 2025 on): Rest of world is World less every named partner.
    const rest = calls.filter((q) => q.since !== CUSTOMS_BANK_FROM);
    expect(new Set(rest.map((q) => `${q.since}…${q.until ?? ""}`))).toEqual(new Set(["2026-02…", "2025-09…2026-01"]));
    const board = rest.filter((q) => q.since === "2026-02").flatMap((q) => q.partners);
    expect(board.filter((p) => own.includes(p))).toEqual([]);
    expect(new Set([...own, ...board]).size).toBe(1 + NAMED_PARTNERS.length);
    expect(new Set(rest.filter((q) => q.since === "2025-09").flatMap((q) => q.partners))).toEqual(new Set(board));
    // The synthetic bank carries no entry: nothing is listed, and the quarter so far carries no letter.
    expect(body.entries).toEqual([]);
    expect(yahoo.fetchDailyHistory).toHaveBeenCalledTimes(1);
    expect(yahoo.fetchDailyHistory.mock.calls[0].slice(0, 2)).toEqual(["KRW=X", FX_HISTORY_FROM]);
    const china = body.history.views[0].lines.find((l: { id: string }) => l.id === "china");
    // 3Q22–1Q25, and 3Q26: its window (Jul 2025 – Sep 2026) is clear of LG Pra.L (June 2025).
    expect(china.counts.quarter.k).toBe(12);
    expect(body.fx.withheld).toBe(0);
    expect(body.exports.latestBanked).toBe("2026-09");
  });

  it("carries the Aug 2026 entry while the stored month does, and letters the quarter so far on a line reading World — the figure unchanged", async () => {
    const answer = async (extra: number, kg: number) => {
      const cells = CELLS.map((c) => (c.partner === "WORLD" && c.period === "2026-08" && c.hs10 === "3304991000" ? { ...c, value: c.value + extra, qty: c.qty + kg, first: c.first + extra } : c));
      store.readTradeCellsPooled.mockImplementation((q: { since: string; until?: string; partners?: string[] }) => readCells(q, cells));
      return (await get("?company=cosmax")).json();
    };
    const carried = await answer(20_000_000, 50_000);
    expect(carried.entries.map((e: { letter: string }) => e.letter)).toEqual(["c"]);
    expect(carried.entries[0].text).toMatch(/^Aug 2026: .* to Canada, inside Rest of world\. Rest of world under /);
    const revenue = carried.history.views[0].lines.find((l: { id: string }) => l.id === "revenue");
    expect(revenue.running).toMatchObject({ quarter: "2026-Q3", monthsIn: ["2026-07", "2026-08"], letters: ["c"] });
    const restated = await answer(1_000_000, 100_000);
    expect(restated.entries).toEqual([]);
    const bare = restated.history.views[0].lines.find((l: { id: string }) => l.id === "revenue");
    expect(bare.running.letters).toEqual([]);
    // LG H&H reads China, Taiwan and ASEAN only: no letter, though the entry is carried.
    store.readTradeCellsPooled.mockImplementation((q: { since: string; until?: string; partners?: string[] }) =>
      readCells(q, CELLS.map((c) => (c.partner === "WORLD" && c.period === "2026-08" && c.hs10 === "3304991000" ? { ...c, value: c.value + 20_000_000, qty: c.qty + 50_000 } : c))),
    );
    const lg = await (await get("?company=lg-hnh")).json();
    expect(lg.entries.map((e: { letter: string }) => e.letter)).toEqual(["c"]);
    for (const v of lg.history.views) for (const l of v.lines) if (l.running) expect(l.running.letters, `${v.basis} ${l.id}`).toEqual([]);
  });

  it("reads customs from CUSTOMS_BANK_FROM at the earliest, so a bank reaching back to 2002 changes no card", async () => {
    const answer = async (cells: typeof CELLS, company: string) => {
      store.readTradeCellsPooled.mockImplementation((q: { since: string; until?: string; partners?: string[] }) => readCells(q, cells));
      const body = await (await get(`?company=${company}`)).json();
      return { history: body.history, gaps: body.gaps, state: body.state };
    };
    const long = syntheticCells("2002-01", "2026-08");
    for (const company of ["amorepacific", "lg-hnh", "cosmax", "kolmar-korea"]) {
      store.readTradeCellsPooled.mockClear();
      const fromBank = await answer(CELLS, company);
      const fromLong = await answer(long, company);
      expect(fromLong, company).toEqual(fromBank);
      for (const [q] of store.readTradeCellsPooled.mock.calls as [{ since: string }][]) expect(q.since >= CUSTOMS_BANK_FROM, company).toBe(true);
    }
  });

  it("memoises finished quarters' USD/KRW: a second request reads no FX", async () => {
    const mod = await import("@/app/api/kbeauty/company-history/route");
    await mod.GET(new NextRequest("http://localhost/api/kbeauty/company-history?company=cosmax"));
    await mod.GET(new NextRequest("http://localhost/api/kbeauty/company-history?company=cosmax"));
    expect(yahoo.fetchDailyHistory).toHaveBeenCalledTimes(1);
  });

  it("is partial for fifteen minutes while Russia & Central Asia is unread, naming it; an ODM on World alone keeps every comparison", async () => {
    const unread = new Set(["RU", "KZ", "KG", "UZ", "TJ", "TM"]);
    store.readTradeCellsPooled.mockImplementation((q: { since: string; until?: string; partners?: string[] }) => readCells(q).then((cs) => cs.filter((c) => !unread.has(c.partner))));
    const res = await get("?company=amorepacific");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(COMPANY_HISTORY_PARTIAL_CACHE_CONTROL);
    const body = await res.json();
    expect(body.state).toBe("partial");
    expect(body.gaps.join(" ")).toMatch(/Russia & Central Asia/);
    const other = body.history.views.find((v: { basis: string }) => v.basis === "dart_consolidated").lines.find((l: { id: string }) => l.id === "other");
    expect(other.counts.quarter.k).toBe(0);
    expect(other.counts.quarter.lfl).toBe(16);
    const asia = body.history.views.find((v: { basis: string }) => v.basis === "dart_consolidated").lines.find((l: { id: string }) => l.id === "asia");
    expect(asia.counts.quarter.k).toBe(22);
    // Cosmax reads World alone, so its comparisons are whole; but with a named partner never read there is no
    // board month — no "exports through", no quarter so far — as on the Exports tab.
    const cx = await (await get("?company=cosmax")).json();
    expect(cx.history.views[0].lines[0].counts.quarter.k).toBe(35);
    expect(cx.exports.latestBanked).toBeNull();
    expect(cx.history.views[0].header).toBe("filings through 2Q26 · since 4Q17");
    expect(cx.history.views[0].lines[0].running).toBeNull();
  });

  it("keeps the declared history when the store cannot be read: partial, the failure named", async () => {
    store.readTradeCellsPooled.mockRejectedValue(new Error("kb_trade_packed read failed: timeout"));
    const res = await get("?company=kolmar-korea");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(COMPANY_HISTORY_PARTIAL_CACHE_CONTROL);
    const body = await res.json();
    expect(body.state).toBe("partial");
    expect(body.exports.source).toBe("unavailable");
    expect(body.gaps.join(" ")).toMatch(/could not be read: kb_trade_packed read failed: timeout/);
    const rev = body.history.views[0].lines.find((l: { id: string }) => l.id === "revenue");
    expect(rev.quarters.length).toBeGreaterThan(30);
    expect(rev.counts.quarter.k).toBe(0);
    // The span is still the bank's: a failed read never widens it to quarters the bank cannot hold.
    expect(rev.counts.quarter).toMatchObject({ n: 32, since: "2018-Q3", unread: 28, fxMissing: 0 });
    // Nothing compared: the header names the filings alone.
    expect(body.history.views[0].header).toBe("filings through 2Q26");
    // The card is never an empty shell: one neutral line names the feed, and the revenue as filed stays.
    expect(historyCardUnavailable(body)).toBe(EXPORTS_UNAVAILABLE);
    expect(rev.comparator.link).not.toBe("none");
    expect(rev.quarters.filter((p: { krwMn: number | null }) => p.krwMn != null).length).toBeGreaterThan(30);
  });

  it("keeps Amorepacific's comparison span at 4Q17 when the store cannot be read — no pre-bank quarter called 'not read'", async () => {
    store.readTradeCellsPooled.mockRejectedValue(new Error("kb_trade_packed read failed: timeout"));
    const body = await (await get("?company=amorepacific")).json();
    expect(body.state).toBe("partial");
    type L = { id: string; compared: boolean; comparator: { link: string }; counts: { quarter: { since: string | null } }; quarters: { q: string; state: string }[] };
    for (const v of body.history.views as { basis: string; header: string; lines: L[] }[]) {
      if (v.basis === "ir") continue;
      expect(v.header, v.basis).toBe("filings through 3Q26");
      for (const l of v.lines) {
        // A line with no export comparison (Korea) counts its own span; a compared one starts inside the bank.
        if (l.compared && l.comparator.link !== "none" && l.counts.quarter.since) expect(l.counts.quarter.since >= "2017-Q4", `${v.basis} ${l.id}`).toBe(true);
        for (const p of l.quarters) if (p.q < "2017-Q4") expect(p.state, `${v.basis} ${l.id} ${p.q}`).not.toBe("market_withheld");
      }
    }
  });

  it("keeps KRW growth when the USD/KRW read fails: partial, USD withheld", async () => {
    yahoo.fetchDailyHistory.mockRejectedValue(new Error("429"));
    const body = await (await get("?company=cosmax")).json();
    expect(body.state).toBe("partial");
    expect(body.gaps.join(" ")).toMatch(/USD\/KRW: the read failed \(429\)/);
    const p = body.history.views[0].lines[0].quarters.find((x: { q: string }) => x.q === "2026-Q2");
    expect(p.state).toBe("fx_withheld");
    expect(p.yoy.krw).not.toBeNull();
    expect(p.yoy.usd).toBeNull();
    // The summary states what was compared — nothing — and names no failed read.
    const summary: string = body.history.views[0].lines[0].text.summary;
    expect(summary).toBe("Compared: 0 of 35 quarters since 4Q17.");
    expect(summary).not.toMatch(/not read/);
    // With every quarter's USD/KRW withheld, the card says USD/KRW did not load (the exports did).
    expect(body.exports.latestBanked).not.toBeNull();
    expect(body.fx.withheld).toBe(body.fx.periods);
    expect(historyCardUnavailable(body)).toBe(FX_UNAVAILABLE);
  });

  it("answers 400 without a company and 404 for one with no ten-year view, uncached", async () => {
    const a = await get("");
    expect(a.status).toBe(400);
    expect(a.headers.get("cache-control")).toBe(COMPANY_HISTORY_FAILED_CACHE_CONTROL);
    const b = await get("?company=apr");
    expect(b.status).toBe(404);
    expect((await b.json()).error).toMatch(/amorepacific, lg-hnh, cosmax, kolmar-korea/);
  });

  it("answers 500 with no-store when the fold throws", async () => {
    boom.on = true;
    const res = await get("?company=lg-hnh");
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.json()).error).toMatch(/fold exploded/);
  });
});
