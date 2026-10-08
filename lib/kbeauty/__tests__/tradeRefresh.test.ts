import { describe, expect, it } from "vitest";
import { runTradeRefresh, type TradeStorePort } from "../tradeRefresh";
import { tradeStatus } from "../trade";
import { ALL_TRADE_CODES, LONG_RUN_FROM, lineExists } from "../tradeCodes";
import { KCS_API } from "../tradeSource";
import { periodFromApi, periodRange, type Period } from "../tradePeriods";
import type { ObsRow } from "../tradePlan";
import type { TradeCell, TradeRunRow } from "../tradeTypes";
import { gatewayError, tradeBody } from "../fixtures/tradeXml";

/**
 * The refresh orchestrator against a fake KCS and an in-memory store — the
 * whole cron path without a network: the publication probe, the plan, the
 * zero rule, incremental banking, the stops and the run row.
 */

const NOW = new Date("2026-09-29T03:00:00Z"); // Aug 2026 due

/** A value for every (partner, line, month): synthetic, positive. */
const val = (partner: string, hs10: string, period: Period) =>
  1_000 + (partner.charCodeAt(0) % 7) * 100 + Number(hs10.slice(-4, -3)) * 10 + Number(period.slice(5));

interface FakeOpts {
  /** Newest month the fake has published. */
  published: Period;
  /** Called per request; return a [status, body] to override the normal answer. */
  intercept?: (q: { partner: string; hs: string; from: Period; to: Period }, n: number) => [number, string] | null;
  /** Leave (partner, line) with no exports at all. */
  silent?: (partner: string, hs10: string) => boolean;
  value?: (partner: string, hs10: string, period: Period) => number;
  /** Oldest month the fake holds, overall or per partner. */
  floor?: Period;
  floorOf?: (partner: string) => Period | undefined;
}

function fakeKcs(o: FakeOpts) {
  let calls = 0;
  const seen: string[] = [];
  const fetchImpl = (async (input: string | URL) => {
    calls += 1;
    const u = new URL(String(input));
    const world = u.pathname.includes("Itemtrade");
    const partner = world ? "WORLD" : u.searchParams.get("cntyCd")!;
    const hs = u.searchParams.get("hsSgn")!;
    const from = periodFromApi(u.searchParams.get("strtYymm")!)!;
    const to = periodFromApi(u.searchParams.get("endYymm")!)!;
    seen.push(`${partner}:${hs}:${from}..${to}`);
    const over = o.intercept?.({ partner, hs, from, to }, calls);
    if (over) return new Response(over[1], { status: over[0] });
    const items = [];
    for (const period of periodRange(from, to)) {
      const floor = o.floorOf?.(partner) ?? o.floor;
      if (period > o.published || (floor && period < floor) || !lineExists(hs, period)) continue;
      if (o.silent?.(partner, hs)) continue;
      const v = (o.value ?? val)(partner, hs, period);
      items.push({ year: period.replace("-", "."), hs, statCd: partner, expDlr: String(v), expWgt: String(v / 10) });
    }
    return new Response(tradeBody(items, { world }), { status: 200 });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls: () => calls, seen };
}

function memStore(opts: { failPut?: boolean } = {}) {
  const obs: ObsRow[] = [];
  const runs: Omit<TradeRunRow, "ranAt">[] = [];
  let puts = 0;
  const store: TradeStorePort = {
    async readCells(q) {
      const latest = new Map<string, TradeCell>();
      for (const r of obs) {
        if (r.period < q.since || (q.until && r.period > q.until) || (q.partners && !q.partners.includes(r.partner))) continue;
        const k = `${r.partner}|${r.hs10}|${r.period}`;
        const prev = latest.get(k);
        latest.set(k, {
          partner: r.partner, hs10: r.hs10, period: r.period, value: r.value_usd, qty: r.qty_kg,
          first: prev ? prev.first : r.value_usd, vintages: (prev?.vintages ?? 0) + 1,
        });
      }
      return [...latest.values()];
    },
    async putObs(rows) {
      puts += 1;
      if (opts.failPut) throw new Error("kb_trade_obs insert failed: permission denied");
      obs.push(...rows);
    },
    async putRun(run) {
      runs.push(run);
    },
  };
  return { store, obs, runs, puts: () => puts };
}

const SMALL = ["WORLD", "US", "MY"];
const noSleep = async () => {};

describe("a monthly cycle", () => {
  it("probes, then banks every partner and line for the trailing 13 months", async () => {
    const kcs = fakeKcs({ published: "2026-08" });
    const mem = memStore();
    const s = await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: NOW, partners: SMALL, fetchImpl: kcs.fetchImpl, sleep: noSleep });
    expect(s.status).toBe("ok");
    expect(s.expectedPublished).toBe(true);
    expect(s.publishedThrough).toBe("2026-08");
    // 3 partners × 34 lines × 2 windows, plus the two probe calls.
    expect(s.requested).toBe(3 * 34 * 2);
    expect(s.calls).toBe(3 * 34 * 2 + 2);
    // Every line that existed, every month of 2025-08..2026-08, every partner.
    expect(mem.obs).toHaveLength(3 * 34 * 13);
    expect(new Set(mem.obs.map((r) => r.first_seen))).toEqual(new Set(["2026-09-29"]));
    expect(mem.runs).toHaveLength(1);
    expect(mem.runs[0]).toMatchObject({ status: "ok", expectedPeriod: "2026-08", newestPeriod: "2026-08", failed: 0 });
    // World first; each line's oldest month before its newest window (tradePlan, ORDER).
    expect(kcs.seen.slice(2, 4)).toEqual([`WORLD:${ALL_TRADE_CODES[0]}:2025-08..2025-08`, `WORLD:${ALL_TRADE_CODES[0]}:2025-09..2026-08`]);
  });

  it("writes nothing on a second run of the same month — up to date after two probe calls", async () => {
    const kcs = fakeKcs({ published: "2026-08" });
    const mem = memStore();
    await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: NOW, partners: SMALL, fetchImpl: kcs.fetchImpl });
    const before = mem.obs.length;
    const again = await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: NOW, partners: SMALL, fetchImpl: kcs.fetchImpl });
    expect(again.status).toBe("up_to_date");
    expect(again.calls).toBe(2);
    expect(mem.obs).toHaveLength(before);
  });

  it("banks a revision as a new vintage and leaves unchanged cells alone", async () => {
    const mem = memStore();
    await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: NOW, partners: SMALL, fetchImpl: fakeKcs({ published: "2026-08" }).fetchImpl });
    // A month later KCS has published Sep and re-stated US skincare for Mar.
    const revised = fakeKcs({
      published: "2026-09",
      value: (p, c, per) => (p === "US" && c === "3304991000" && per === "2026-03" ? 99_999 : val(p, c, per)),
    });
    const s = await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: new Date("2026-10-20T03:00:00Z"), partners: SMALL, fetchImpl: revised.fetchImpl });
    expect(s.status).toBe("ok");
    const oct = mem.obs.filter((r) => r.first_seen === "2026-10-20");
    // Sep 2026 is new for every partner-line; Mar's re-statement is one row.
    expect(oct.filter((r) => r.period === "2026-09")).toHaveLength(3 * 34);
    expect(oct.filter((r) => r.period !== "2026-09")).toEqual([expect.objectContaining({ partner: "US", hs10: "3304991000", period: "2026-03", value_usd: 99_999 })]);
    expect(s.unchanged).toBeGreaterThan(0);
  });

  it("banks a proven zero for a partner-line with no exports in a published month", async () => {
    const mem = memStore();
    const kcs = fakeKcs({ published: "2026-08", silent: (p, c) => p === "MY" && c === "3303002000" });
    await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: NOW, partners: SMALL, fetchImpl: kcs.fetchImpl });
    const zeros = mem.obs.filter((r) => r.partner === "MY" && r.hs10 === "3303002000");
    expect(zeros).toHaveLength(13);
    expect(zeros.every((r) => r.value_usd === 0 && r.qty_kg === 0)).toBe(true);
  });
});

describe("before the month is published", () => {
  it("finishes the previous month's cycle and never banks the unpublished month — not even as zero", async () => {
    const kcs = fakeKcs({ published: "2026-07" });
    const mem = memStore();
    const s = await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: NOW, partners: SMALL, fetchImpl: kcs.fetchImpl });
    expect(s.expectedPublished).toBe(false);
    expect(s.publishedThrough).toBe("2026-07");
    expect(s.note).toMatch(/Aug 2026 not yet published/);
    expect(mem.obs.some((r) => r.period === "2026-08")).toBe(false);
    expect(mem.runs[0]).toMatchObject({ expectedPeriod: "2026-08", newestPeriod: "2026-07" });
  });

  it("needs BOTH services to show the month: World out and the US not yet is still the month before", async () => {
    // The two datasets are separate services; nothing says they publish on the
    // same day. With World showing Aug and the country service not, the cycle
    // must not take Aug in — the partners' empty answers would bank as zeros.
    const kcs = fakeKcs({
      published: "2026-08",
      intercept: (q) => (q.partner === "US" && q.from === "2026-08" && q.to === "2026-08" ? [200, tradeBody([])] : null),
    });
    const mem = memStore();
    const s = await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: NOW, partners: ["WORLD", "US"], fetchImpl: kcs.fetchImpl, sleep: noSleep });
    expect(s.expectedPublished).toBe(false);
    expect(s.publishedThrough).toBe("2026-07");
    expect(s.note).toMatch(/Aug 2026 not yet published/);
    expect(mem.obs.some((r) => r.period === "2026-08")).toBe(false);
  });

  it("refuses to bank anything when neither the due month nor the one before shows exports", async () => {
    const mem = memStore();
    const s = await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: NOW, partners: SMALL, fetchImpl: fakeKcs({ published: "2026-05" }).fetchImpl });
    expect(s.status).toBe("error");
    expect(s.note).toMatch(/neither Aug 2026 nor Jul 2026/);
    expect(mem.obs).toHaveLength(0);
  });
});

describe("failures", () => {
  it("records a refused key as an error run and stops at once", async () => {
    const kcs = fakeKcs({ published: "2026-08", intercept: () => [401, gatewayError("30", "SERVICE_KEY_IS_NOT_REGISTERED_ERROR")] });
    const mem = memStore();
    const s = await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: NOW, partners: SMALL, fetchImpl: kcs.fetchImpl });
    expect(s.status).toBe("error");
    expect(s.stoppedBy).toBe("auth");
    expect(kcs.calls()).toBe(2);
    expect(mem.runs[0].status).toBe("error");
    expect(mem.runs[0].note).toMatch(/publication probe failed \(auth\)/);
  });

  it("stops admitting on the daily limit, names the failed call, banks what it read — and resumes next run", async () => {
    let limited = true;
    const kcs = fakeKcs({ published: "2026-08", intercept: (_q, n) => (limited && n === 40 ? [200, gatewayError("22", "LIMITED")] : null) });
    const mem = memStore();
    const s = await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: NOW, partners: SMALL, fetchImpl: kcs.fetchImpl, concurrency: 1 });
    expect(s.status).toBe("partial");
    expect(s.stoppedBy).toBe("daily_limit");
    expect(s.failed).toBe(1);
    expect(s.failedKeys[0]).toMatch(/\(daily_limit\)$/);
    expect(s.skipped).toBe(s.requested - s.ok - s.failed);
    expect(mem.obs.length).toBeGreaterThan(0);
    expect(mem.runs[0].failedKeys).toEqual(s.failedKeys);

    limited = false;
    const next = await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: NOW, partners: SMALL, fetchImpl: kcs.fetchImpl });
    expect(next.status).toBe("ok");
    expect(next.requested).toBeLessThan(s.requested);
    const cells = new Set(mem.obs.map((r) => `${r.partner}|${r.hs10}|${r.period}`));
    expect(cells.size).toBe(3 * 34 * 13);
  });

  it("retries a per-second limit and carries on", async () => {
    const kcs = fakeKcs({ published: "2026-08", intercept: (_q, n) => (n === 5 ? [200, gatewayError("23", "LIMITED_PER_SECOND")] : null) });
    const mem = memStore();
    const waits: number[] = [];
    const s = await runTradeRefresh({
      key: "k", store: mem.store, strategy: "refresh", now: NOW, partners: ["WORLD"], fetchImpl: kcs.fetchImpl,
      sleep: async (ms) => void waits.push(ms), concurrency: 1,
    });
    expect(s.status).toBe("ok");
    expect(waits).toEqual([1_000]);
    expect(s.calls).toBe(34 * 2 + 2 + 1);
  });

  it("stops starting calls when the budget is spent, banks what it has, and says so", async () => {
    let t = 0;
    const kcs = fakeKcs({ published: "2026-08" });
    const mem = memStore();
    const s = await runTradeRefresh({
      key: "k", store: mem.store, strategy: "refresh", now: NOW, partners: SMALL, concurrency: 1,
      fetchImpl: (async (u: string) => {
        t += 1_000; // each call costs a second
        return kcs.fetchImpl(u);
      }) as unknown as typeof fetch,
      clock: () => t,
      budgetMs: 30_000,
    });
    expect(s.status).toBe("partial");
    expect(s.stoppedBy).toBe("budget");
    expect(s.skipped).toBeGreaterThan(0);
    expect(mem.obs.length).toBeGreaterThan(0);
    expect(mem.runs[0].note).toMatch(/stopped: budget/);
  });

  it("a cycle its budget cuts between a line's two windows still re-reads that line's oldest month before the cycle ends", async () => {
    // Jul's cycle in full; then Aug is out, with every Aug 2025 figure revised. Run 1 is cut
    // after an odd number of queries — between one line's two windows — and run 2 finishes.
    const partners = ["WORLD", "US"];
    const revised = (p: string, h: string, per: Period) => val(p, h, per) + (per === "2025-08" ? 50 : 0);
    for (const cutAfter of [1, 3, 5]) {
      const mem = memStore();
      const jul = await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: NOW, partners, fetchImpl: fakeKcs({ published: "2026-07" }).fetchImpl });
      expect(jul.publishedThrough).toBe("2026-07");
      let t = 0;
      const kcs = fakeKcs({ published: "2026-08", value: revised });
      const fetchImpl = (async (u: string) => {
        t += 1_000; // each call costs a second: two probes, then `cutAfter` queries inside the budget
        return kcs.fetchImpl(u);
      }) as unknown as typeof fetch;
      const run1 = await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: NOW, partners, concurrency: 1, fetchImpl, clock: () => t, budgetMs: (2 + cutAfter) * 1_000 - 1 });
      expect(run1.stoppedBy).toBe("budget");
      expect(run1.ok).toBe(cutAfter);
      const run2 = await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: NOW, partners, fetchImpl: kcs.fetchImpl });
      expect(run2.status).toBe("ok");
      const aug25 = await mem.store.readCells({ since: "2025-08", until: "2025-08" });
      expect(aug25).toHaveLength(partners.length * ALL_TRADE_CODES.filter((c) => lineExists(c, "2025-08")).length);
      for (const c of aug25) expect(c.value, `${c.partner} ${c.hs10} cut after ${cutAfter}`).toBe(revised(c.partner, c.hs10, "2025-08"));
    }
  });

  it("names a mis-shaped answer as a failed call without banking any of it", async () => {
    const kcs = fakeKcs({
      published: "2026-08",
      intercept: (q) => (q.partner === "US" && q.hs === "3304991000" && q.from === "2025-09" ? [200, tradeBody([{ year: "2026.08", hs: "3304", statCd: "US", expDlr: "5", expWgt: "1" }])] : null),
    });
    const mem = memStore();
    const s = await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: NOW, partners: SMALL, fetchImpl: kcs.fetchImpl });
    expect(s.status).toBe("partial");
    expect(s.failedKeys).toEqual(["US:3304991000:2025-09..2026-08 (parse)"]);
    expect(mem.obs.some((r) => r.partner === "US" && r.hs10 === "3304991000" && r.period > "2025-08")).toBe(false);
  });

  it("is an error when the store refuses every write", async () => {
    const mem = memStore({ failPut: true });
    const s = await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: NOW, partners: SMALL, fetchImpl: fakeKcs({ published: "2026-08" }).fetchImpl });
    expect(s.status).toBe("error");
    expect(s.stoppedBy).toBe("store");
    expect(s.storeError).toMatch(/permission denied/);
    expect(s.inserted).toBe(0);
  });

  it("writes nothing at all on a dry run", async () => {
    const mem = memStore();
    const s = await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: NOW, partners: SMALL, dry: true, fetchImpl: fakeKcs({ published: "2026-08" }).fetchImpl });
    expect(s.status).toBe("ok");
    expect(s.inserted).toBe(3 * 34 * 13);
    expect(mem.puts()).toBe(0);
    expect(mem.runs).toHaveLength(0);
  });
});

describe("the backfill (fill strategy)", () => {
  it("moves the floor to the first month the API shows, so no zero is invented before it", async () => {
    const kcs = fakeKcs({ published: "2026-08", floor: "2017-03" });
    const mem = memStore();
    const s = await runTradeRefresh({ key: "k", store: mem.store, strategy: "fill", from: "2016-09", now: NOW, partners: ["WORLD"], fetchImpl: kcs.fetchImpl, label: "backfill" });
    expect(s.status).toBe("ok");
    expect(s.note).toMatch(/history floor moved from Sep 2016 to Mar 2017/);
    expect(s.note).toMatch(/^backfill/);
    expect(mem.obs.some((r) => r.period < "2017-03")).toBe(false);
    expect(mem.obs.filter((r) => r.hs10 === "3304991000")).toHaveLength(periodRange("2017-03", "2026-08").length);
    // Sheet masks start at their split, not at the floor.
    expect(mem.obs.filter((r) => r.hs10 === "3307904000")[0]?.period ?? null).not.toBeNull();
    expect(mem.obs.filter((r) => r.hs10 === "3307904000").every((r) => r.period >= "2019-10")).toBe(true);
  });

  it("takes the LATER floor when the country service reaches less far back than World", async () => {
    const kcs = fakeKcs({ published: "2026-08", floorOf: (p) => (p === "WORLD" ? "2016-09" : "2017-06") });
    const mem = memStore();
    const s = await runTradeRefresh({ key: "k", store: mem.store, strategy: "fill", from: "2016-09", now: NOW, partners: ["WORLD", "US"], fetchImpl: kcs.fetchImpl });
    expect(s.note).toMatch(/history floor moved from Sep 2016 to Jun 2017 \(first month both services show\)/);
    // No zero was proven for the US before its service had data.
    expect(mem.obs.some((r) => r.partner === "US" && r.period < "2017-06")).toBe(false);
  });

  it("resumes: a second pass plans only the windows still missing", async () => {
    const kcs = fakeKcs({ published: "2026-08" });
    const mem = memStore();
    const first = await runTradeRefresh({ key: "k", store: mem.store, strategy: "fill", from: "2022-09", now: NOW, partners: ["WORLD"], fetchImpl: kcs.fetchImpl, maxCalls: 60 });
    expect(first.stoppedBy).toBe("max_calls");
    expect(first.calls).toBe(60);
    const second = await runTradeRefresh({ key: "k", store: mem.store, strategy: "fill", from: "2022-09", now: NOW, partners: ["WORLD"], fetchImpl: kcs.fetchImpl });
    expect(second.status).toBe("ok");
    expect(second.requested).toBe(first.requested - first.ok);
  });
});

describe("the long-run fill", () => {
  it("defaults to LONG_RUN_FROM, 2002-01, and keeps that floor when World and the US show the month", async () => {
    const kcs = fakeKcs({ published: "2026-08", floor: "1995-01" });
    const mem = memStore();
    const lines: string[] = [];
    const s = await runTradeRefresh({ key: "k", store: mem.store, strategy: "fill", now: NOW, partners: ["WORLD"], fetchImpl: kcs.fetchImpl, dry: true, maxCalls: 4, log: (l) => lines.push(l) });
    expect(LONG_RUN_FROM).toBe("2002-01");
    expect(lines.join("\n")).toMatch(/window 2002-01\.\.2026-08/);
    expect(s.note).not.toMatch(/floor moved/);
    // The floor probe asked for the oldest year on both services.
    expect(kcs.seen.slice(2, 4)).toEqual(["WORLD:3304991000:2002-01..2002-12", "US:3304991000:2002-01..2002-12"]);
  });

  it("clamps a --from before the API's verified floor (1995-01) to it", async () => {
    expect(KCS_API.historyFloor).toBe("1995-01");
    const kcs = fakeKcs({ published: "2026-08", floor: "1995-01" });
    const lines: string[] = [];
    await runTradeRefresh({ key: "k", store: memStore().store, strategy: "fill", from: "1990-01", now: NOW, partners: ["WORLD"], fetchImpl: kcs.fetchImpl, dry: true, maxCalls: 4, log: (l) => lines.push(l) });
    expect(lines.join("\n")).toMatch(/window 1995-01\.\.2026-08/);
    expect(kcs.seen.some((q) => /:199[0-4]-/.test(q))).toBe(false);
  });

  it("takes a month with a row — imports only — as shown: one month with no US skincare exports does not move the floor", async () => {
    const kcs = fakeKcs({
      published: "2026-08",
      floor: "1995-01",
      // Jan 2002: the US row carries imports only (no exports).
      value: (p, c, per) => (p === "US" && c === "3304991000" && per === "2002-01" ? 0 : val(p, c, per)),
    });
    const s = await runTradeRefresh({ key: "k", store: memStore().store, strategy: "fill", now: NOW, partners: ["WORLD", "US"], fetchImpl: kcs.fetchImpl, dry: true, maxCalls: 4 });
    expect(s.note).not.toMatch(/floor moved/);
  });

  it("--until aligns the windows on it, proves zeros only up to it, and asks for nothing later", async () => {
    const kcs = fakeKcs({ published: "2026-08", floor: "1995-01", silent: (p, c) => c === "3303002000" });
    const mem = memStore();
    const s = await runTradeRefresh({ key: "k", store: mem.store, strategy: "fill", from: "2002-01", until: "2003-06", now: NOW, partners: ["WORLD"], fetchImpl: kcs.fetchImpl, label: "backfill" });
    expect(s.status).toBe("ok");
    expect(s.publishedThrough).toBe("2026-08");
    const asked = kcs.seen.slice(4);
    expect(new Set(asked.map((q) => q.split(":")[2]))).toEqual(new Set(["2002-07..2003-06", "2002-01..2002-06"]));
    expect(mem.obs.every((r) => r.period >= "2002-01" && r.period <= "2003-06")).toBe(true);
    const zeros = mem.obs.filter((r) => r.hs10 === "3303002000");
    expect(zeros.map((r) => r.period).sort()).toEqual(periodRange("2002-01", "2003-06"));
    expect(zeros.every((r) => r.value_usd === 0)).toBe(true);
    // 32 lines a month (no sheet masks, no device line yet), every month of the window.
    expect(mem.obs).toHaveLength(32 * 18);
  });

  it("writes a history fill's run row with no expected month, so the board never reads it as this month's cycle", async () => {
    const kcs = fakeKcs({ published: "2026-08", floor: "1995-01" });
    const mem = memStore();
    const s = await runTradeRefresh({ key: "k", store: mem.store, strategy: "fill", from: "2002-01", until: "2002-12", now: NOW, partners: ["WORLD"], fetchImpl: kcs.fetchImpl, label: "backfill", maxCalls: 10 });
    expect(s.status).toBe("partial");
    expect(mem.runs[0].expectedPeriod).toBeNull();
    expect(mem.runs[0].newestPeriod).toBe("2026-08");
    expect(mem.runs[0].note).toMatch(/^backfill · history window Jan 2002–Dec 2002/);
    expect(mem.runs[0].note).toMatch(/Jan 2002–Dec 2002: \d+ of \d+ queries ok/);
    // An --until at or past the newest published month is an ordinary fill.
    const full = memStore();
    await runTradeRefresh({ key: "k", store: full.store, strategy: "fill", from: "2025-09", until: "2027-01", now: NOW, partners: ["WORLD"], fetchImpl: kcs.fetchImpl });
    expect(full.runs[0].expectedPeriod).toBe("2026-08");
  });
});

describe("which run rows speak for this month's cycle", () => {
  /** The run rows as the store reads them back: newest first, a minute apart. */
  const asRead = (runs: Omit<TradeRunRow, "ranAt">[]): TradeRunRow[] =>
    runs.map((r, i) => ({ ...r, ranAt: new Date(NOW.getTime() + i * 60_000).toISOString() })).reverse();
  const status = (latestBanked: Period, runs: Omit<TradeRunRow, "ranAt">[]) =>
    tradeStatus({ latestBanked, runs: asRead(runs), now: NOW, keyConfigured: true, source: "banked" });

  it("a long-run fill with no --until over a current bank, capped, names no month — the board stays current", async () => {
    const kcs = fakeKcs({ published: "2026-08", floor: "1995-01" });
    const mem = memStore();
    // The bank as it stands: Sep 2016 to Aug 2026, every partner and line.
    await runTradeRefresh({ key: "k", store: mem.store, strategy: "fill", from: "2016-09", now: NOW, partners: SMALL, fetchImpl: kcs.fetchImpl });
    expect(mem.runs.at(-1)).toMatchObject({ status: "ok", expectedPeriod: "2026-08" });
    // The documented long-run fill, cut short by the quota guard.
    const s = await runTradeRefresh({ key: "k", store: mem.store, strategy: "fill", now: NOW, partners: SMALL, fetchImpl: kcs.fetchImpl, label: "backfill", maxCalls: 40 });
    expect(s.status).toBe("partial");
    expect(s.stoppedBy).toBe("max_calls");
    const row = mem.runs.at(-1)!;
    expect(row).toMatchObject({ status: "partial", expectedPeriod: null, newestPeriod: "2026-08" });
    expect(row.note).toMatch(/^backfill · Jan 2002–Aug 2026: \d+ of \d+ queries ok/);
    const st = status("2026-08", mem.runs);
    expect(st.state).toBe("current");
    expect(st.message).toBe("Through Aug 2026.");
    // Nothing left to do names no month either.
    const done = memStore();
    await runTradeRefresh({ key: "k", store: done.store, strategy: "fill", from: "2025-09", now: NOW, partners: ["WORLD"], fetchImpl: kcs.fetchImpl });
    const again = await runTradeRefresh({ key: "k", store: done.store, strategy: "fill", from: "2025-09", now: NOW, partners: ["WORLD"], fetchImpl: kcs.fetchImpl });
    expect(again.status).toBe("up_to_date");
    expect(done.runs.at(-1)!.expectedPeriod).toBeNull();
  });

  it("a fill that fails in the publication probe names no month, so it never reads as this month's check failing", async () => {
    const mem = memStore();
    // The cron checked this morning: Aug not out yet, Jul banked.
    await runTradeRefresh({ key: "k", store: mem.store, strategy: "refresh", now: NOW, partners: ["WORLD", "US"], fetchImpl: fakeKcs({ published: "2026-07" }).fetchImpl });
    expect(status("2026-07", mem.runs).state).toBe("awaiting_release");
    // A history fill resumed on a day whose quota is already spent.
    const spent = fakeKcs({ published: "2026-07", intercept: () => [200, gatewayError("22", "LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR")] });
    const s = await runTradeRefresh({ key: "k", store: mem.store, strategy: "fill", from: "2002-01", until: "2012-12", now: NOW, fetchImpl: spent.fetchImpl, label: "backfill" });
    expect(s.status).toBe("error");
    expect(s.note).toMatch(/publication probe failed \(daily_limit\)/);
    expect(mem.runs.at(-1)!.expectedPeriod).toBeNull();
    const st = status("2026-07", mem.runs);
    expect(st.state).toBe("awaiting_release");
    expect(st.message).toMatch(/^Aug 2026 not yet published by Korea Customs/);
  });

  it("a fill that does the month's cycle work names it: partial while that work is left, ok once it is done even with older months left", async () => {
    const kcs = fakeKcs({ published: "2026-08", floor: "1995-01" });
    const mem = memStore();
    // Mid-cycle: World has Aug 2026; Malaysia is banked only through Jul.
    await runTradeRefresh({ key: "k", store: mem.store, strategy: "fill", from: "2016-09", now: NOW, partners: ["WORLD"], fetchImpl: kcs.fetchImpl });
    await runTradeRefresh({ key: "k", store: mem.store, strategy: "fill", from: "2016-09", until: "2026-07", now: NOW, partners: ["MY"], fetchImpl: kcs.fetchImpl });
    const partners = ["WORLD", "MY"];
    // World's older year first, then Malaysia's lines — capped before Malaysia's Aug is in.
    const first = await runTradeRefresh({ key: "k", store: mem.store, strategy: "fill", from: "2015-09", now: NOW, partners, fetchImpl: kcs.fetchImpl, maxCalls: 4 + 33 + 10 });
    expect(first.stoppedBy).toBe("max_calls");
    expect(mem.runs.at(-1)).toMatchObject({ status: "partial", expectedPeriod: "2026-08" });
    expect(mem.runs.at(-1)!.note).toMatch(/Sep 2015–Aug 2026: \d+ of \d+ queries ok, 0 failed, \d+ left \(Aug 2026: \d+ of 34 ok\)/);
    expect(status("2026-08", mem.runs).state).toBe("partial");
    // Resumed with every query on Aug answered and one older window left.
    const second = await runTradeRefresh({ key: "k", store: mem.store, strategy: "fill", from: "2015-09", now: NOW, partners, fetchImpl: kcs.fetchImpl, maxCalls: 4 + (first.requested - first.ok) - 1 });
    expect(second.status).toBe("partial");
    expect(second.skipped).toBe(1);
    expect(mem.obs.filter((r) => r.partner === "MY" && r.period === "2026-08")).toHaveLength(34);
    const row = mem.runs.at(-1)!;
    expect(row).toMatchObject({ status: "ok", expectedPeriod: "2026-08" });
    // Every query on Aug left by the first run answered; the one window left is older.
    expect(row.note).toMatch(/0 failed, 1 left \(Aug 2026: (\d+) of \1 ok\) · stopped: max_calls/);
    expect(status("2026-08", mem.runs).state).toBe("current");
  });
});
