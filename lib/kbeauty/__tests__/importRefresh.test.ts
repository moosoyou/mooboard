import { describe, expect, it } from "vitest";
import { COMEXT_FIXTURE, estatFixtureName, readImportFixture } from "../fixtures/importFixture";
import { planImportWrites, runImportRefresh, scheduledJpYears, yearsStatus, type FetchAnswer, type ImportObsRow, type ImportRunRow, type ImportStore } from "../importRefresh";
import { IMPORT_CALL_GAP_MS, IMPORT_USER_AGENT, comextUrl, estatFileUrl, estatListingUrl } from "../importSource";

/**
 * The refresh the cron and the backfill share, against the captured files
 * served by a fake fetch and an in-memory store: what it calls, how politely,
 * what it writes, and what it does when a source refuses or changes shape.
 */

function memoryStore(): ImportStore & { obs: Map<string, ImportObsRow>; runs: ImportRunRow[]; upserts: number } {
  const obs = new Map<string, ImportObsRow>();
  const runs: ImportRunRow[] = [];
  const s = {
    obs,
    runs,
    upserts: 0,
    readMonths: async (q: { source: string; reporter: string; periods: string[] }) =>
      [...obs.values()].filter((r) => r.source === q.source && r.reporter === q.reporter && q.periods.includes(r.period)).map((r) => ({ partner: r.partner, period: r.period, value: r.value })),
    upsertObs: async (rows: ImportObsRow[]) => {
      s.upserts++;
      for (const r of rows) obs.set(`${r.source}|${r.reporter}|${r.partner}|${r.period}`, r);
    },
    putRun: async (r: ImportRunRow) => {
      runs.unshift(r);
    },
    readRuns: async () => runs,
  };
  return s;
}

/** A listing page whose Section VI entry names `id`, updated on `updated`. */
function listing(year: number, id: string, updated = "2026-09-29"): string {
  return readImportFixture("estat-list-2026.articles.html").replace(/000040507878/g, id).replace(/2026-09-29/g, updated).replace(/2026Aug/g, `${year}Dec`);
}

function fakeWeb(routes: Record<string, FetchAnswer>) {
  const calls: { url: string; at: number }[] = [];
  let clock = 0;
  return {
    calls,
    sleep: async (ms: number) => {
      clock += ms;
    },
    now: () => clock,
    fetchText: async (url: string): Promise<FetchAnswer> => {
      calls.push({ url, at: clock });
      return routes[url] ?? { status: 404, text: "" };
    },
  };
}

describe("runImportRefresh", () => {
  const ok = (text: string): FetchAnswer => ({ status: 200, text });

  it("reads the listing, then the file, then Comext; banks every month; names each file; and is idempotent", async () => {
    const store = memoryStore();
    const web = fakeWeb({
      [estatListingUrl(2026)]: ok(listing(2026, "000040507878")),
      [estatFileUrl("000040507878")]: ok(readImportFixture(estatFixtureName(2026))),
      [comextUrl()]: ok(readImportFixture(COMEXT_FIXTURE)),
    });
    const sleeps: number[] = [];
    const first = await runImportRefresh({ store, jpYears: [2026], eu: true, fetchText: web.fetchText, sleep: async (ms) => void sleeps.push(ms) });
    expect(web.calls.map((c) => c.url)).toEqual([estatListingUrl(2026), estatFileUrl("000040507878"), comextUrl()]);
    expect(first.sources.map((s) => [s.source, s.status, s.newestPeriod])).toEqual([
      ["estat", "ok", "2026-08"],
      ["comext", "ok", "2026-07"],
    ]);
    expect(first.sources[0].files).toEqual(["2026:000040507878@2026-09-29"]);
    expect(first.sources[1].files).toEqual(["comext@15/09/26 11:00:00"]);
    expect(store.runs).toHaveLength(2);
    expect(store.obs.size).toBe(first.upserted);
    // Two e-Stat calls back to back wait out the gap; Comext is another host and does not.
    expect(sleeps.length).toBe(1);
    expect(sleeps[0]).toBeGreaterThan(IMPORT_CALL_GAP_MS - 100);

    // The same listing again: the file is not downloaded, and Comext's unchanged answer writes nothing.
    const upserts = store.upserts;
    const again = await runImportRefresh({ store, jpYears: [2026], eu: true, fetchText: web.fetchText, sleep: async () => {} });
    expect(web.calls.slice(3).map((c) => c.url)).toEqual([estatListingUrl(2026), comextUrl()]);
    expect(again.sources.map((s) => s.status)).toEqual(["up_to_date", "up_to_date"]);
    expect(again.upserted).toBe(0);
    expect(store.upserts).toBe(upserts);
  });

  it("downloads again when the listing names a new file, and writes only what changed", async () => {
    const store = memoryStore();
    const csv = readImportFixture(estatFixtureName(2026));
    const web = fakeWeb({
      [estatListingUrl(2026)]: ok(listing(2026, "000040507878")),
      [estatFileUrl("000040507878")]: ok(csv),
    });
    await runImportRefresh({ store, jpYears: [2026], eu: false, fetchText: web.fetchText, sleep: async () => {} });
    const before = store.obs.get("estat|JP|103|2026-01")!.value;
    // A re-statement: one value in the new file differs (thousand yen).
    const lines = csv.split("\n");
    const k = lines.findIndex((l) => l.includes("'330410000',103,"));
    const cells = lines[k].split(",");
    const iJan = lines[0].split(",").indexOf("Value-Jan");
    cells[iJan] = String(Number(cells[iJan]) + 7);
    lines[k] = cells.join(",");
    const web2 = fakeWeb({
      [estatListingUrl(2026)]: ok(listing(2026, "000040599999", "2026-10-29")),
      [estatFileUrl("000040599999")]: ok(lines.join("\n")),
    });
    const r = await runImportRefresh({ store, jpYears: [2026], eu: false, fetchText: web2.fetchText, sleep: async () => {} });
    expect(r.sources[0].upserted).toBe(1);
    expect(store.obs.get("estat|JP|103|2026-01")!.value).toBe(before + 7000);
    expect(r.sources[0].files).toEqual(["2026:000040599999@2026-10-29"]);
  });

  it("keeps the last bank and says layout_changed when the file is not one it knows", async () => {
    const store = memoryStore();
    const csv = readImportFixture(estatFixtureName(2026)).replace("Value-Apr", "Value-April");
    const web = fakeWeb({
      [estatListingUrl(2026)]: ok(listing(2026, "000040507878")),
      [estatFileUrl("000040507878")]: ok(csv),
    });
    const r = await runImportRefresh({ store, jpYears: [2026], eu: false, fetchText: web.fetchText, sleep: async () => {} });
    expect(r.sources[0].status).toBe("layout_changed");
    expect(r.sources[0].note).toMatch(/11 monthly value columns/);
    expect(store.obs.size).toBe(0);
    expect(store.runs[0].status).toBe("layout_changed");
    expect(store.runs[0].files).toEqual([]);
  });

  it("stops a source at the first throttling answer and calls nothing more on that host", async () => {
    const store = memoryStore();
    const web = fakeWeb({
      [estatListingUrl(2015)]: { status: 429, text: "" },
      [comextUrl()]: { status: 503, text: "" },
    });
    const r = await runImportRefresh({ store, jpYears: [2015, 2016, 2017], eu: true, fetchText: web.fetchText, sleep: async () => {} });
    expect(web.calls.map((c) => c.url)).toEqual([estatListingUrl(2015), comextUrl()]);
    expect(r.sources.map((s) => s.status)).toEqual(["throttled", "throttled"]);
  });

  it("resumes after the years already banked", async () => {
    const store = memoryStore();
    store.runs.push({ source: "estat", status: "partial", newestPeriod: "2015-12", calls: 2, files: ["2015:000000000015@2016-03-10"], upserted: 10, note: null });
    const web = fakeWeb({
      [estatListingUrl(2015)]: ok(listing(2015, "000000000015", "2016-03-10")),
      [estatListingUrl(2016)]: ok(listing(2016, "000000000016", "2017-03-10")),
      [estatFileUrl("000000000016")]: ok(readImportFixture(estatFixtureName(2016))),
    });
    const r = await runImportRefresh({ store, jpYears: [2015, 2016], eu: false, fetchText: web.fetchText, sleep: async () => {} });
    expect(web.calls.map((c) => c.url)).toEqual([estatListingUrl(2015), estatListingUrl(2016), estatFileUrl("000000000016")]);
    expect(r.sources[0].status).toBe("ok");
    expect(r.sources[0].files).toEqual(["2016:000000000016@2017-03-10"]);
  });

  it("caps its calls, and with dry writes nothing at all", async () => {
    const store = memoryStore();
    const web = fakeWeb({
      [estatListingUrl(2026)]: ok(listing(2026, "000040507878")),
      [estatFileUrl("000040507878")]: ok(readImportFixture(estatFixtureName(2026))),
      [comextUrl()]: ok(readImportFixture(COMEXT_FIXTURE)),
    });
    const capped = await runImportRefresh({ store, jpYears: [2026], eu: true, maxCalls: 1, fetchText: web.fetchText, sleep: async () => {} });
    expect(capped.calls).toBe(1);
    expect(capped.sources.map((s) => s.status)).toEqual(["partial", "partial"]);
    const dryStore = memoryStore();
    const dry = await runImportRefresh({ store: dryStore, jpYears: [2026], eu: true, dry: true, fetchText: web.fetchText, sleep: async () => {} });
    expect(dry.sources.map((s) => s.status)).toEqual(["ok", "ok"]);
    expect(dryStore.obs.size).toBe(0);
    expect(dryStore.runs).toHaveLength(0);
    expect(dry.upserted).toBe(0);
    expect(dry.sources[0].note).toMatch(/2026: 8 months, \d+ to write, 0 unchanged/);
  });

  it("says a year whose first month is not out yet is not published, and up to date beside a banked year", async () => {
    const web = fakeWeb({ [estatListingUrl(2027)]: ok("<html></html>") });
    const r = await runImportRefresh({ store: memoryStore(), jpYears: [2027], eu: false, fetchText: web.fetchText, sleep: async () => {} });
    expect(r.sources[0].status).toBe("not_published");
    expect(yearsStatus(["skipped", "not_published"])).toBe("up_to_date");
    expect(yearsStatus(["ok", "error"])).toBe("partial");
    expect(yearsStatus(["ok", "throttled"])).toBe("throttled");
  });

  it("sends a descriptive user agent and no contact address", () => {
    expect(IMPORT_USER_AGENT).toMatch(/^Mooboard\//);
    expect(IMPORT_USER_AGENT).not.toMatch(/@/);
  });
});

describe("planImportWrites", () => {
  const base = { source: "estat" as const, reporter: "JP" as const, hs: "3304" as const, currency: "JPY" as const };
  it("writes new and changed values, a zero for an origin the file dropped, and nothing for what is already banked", () => {
    const plan = planImportWrites(
      base,
      [
        { partner: "103", period: "2026-01", value: 10 },
        { partner: "210", period: "2026-01", value: 7 },
        { partner: "105", period: "2026-02", value: 3 },
      ],
      ["2026-01", "2026-02"],
      [
        { partner: "103", period: "2026-01", value: 10 },
        { partner: "210", period: "2026-01", value: 6 },
        { partner: "304", period: "2026-02", value: 4 },
        // A month the file does not publish is never touched.
        { partner: "304", period: "2025-12", value: 9 },
      ],
    );
    expect(plan.unchanged).toBe(1);
    expect(plan.rows.map((r) => [r.partner, r.period, r.value])).toEqual([
      ["105", "2026-02", 3],
      ["210", "2026-01", 7],
      ["304", "2026-02", 0],
    ]);
  });
});

describe("scheduledJpYears", () => {
  it("reads last year too in January-March and November, KST", () => {
    expect(scheduledJpYears(new Date("2026-10-08T12:00:00Z"))).toEqual([2026]);
    expect(scheduledJpYears(new Date("2026-11-01T12:00:00Z"))).toEqual([2025, 2026]);
    expect(scheduledJpYears(new Date("2027-02-15T12:00:00Z"))).toEqual([2026, 2027]);
    expect(scheduledJpYears(new Date("2027-04-01T12:00:00Z"))).toEqual([2027]);
    // 31 Dec 16:00 UTC is already 1 Jan in Seoul.
    expect(scheduledJpYears(new Date("2026-12-31T16:00:00Z"))).toEqual([2026, 2027]);
  });
});
