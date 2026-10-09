import { describe, expect, it } from "vitest";
import { COMEXT_FIXTURE, estatFixtureName, readImportFixture } from "../fixtures/importFixture";
import { OBS_WRITE_ROWS, failureReason, monthChunks, planImportWrites, runImportRefresh, scheduledJpYears, yearsStatus, type FetchAnswer, type ImportObsRow, type ImportRunRow, type ImportStore } from "../importRefresh";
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

/** A route answers, or — given an Error — the call throws it, as Node's fetch does when no answer comes. */
function fakeWeb(routes: Record<string, FetchAnswer | Error>) {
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
      const r = routes[url] ?? { status: 404, text: "" };
      if (r instanceof Error) throw r;
      return r;
    },
  };
}

/** What Node's fetch throws: a bare "fetch failed", the reason in `cause`. */
const netError = (code: string) => new TypeError("fetch failed", { cause: Object.assign(new Error(`${code} www`), { code }) });
/** What AbortSignal.timeout throws. */
const timeoutError = () => new DOMException("The operation was aborted due to timeout", "TimeoutError");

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

  it("a network failure on e-Stat stops only e-Stat: Comext is still read, both run rows are written, and the refresh resolves", async () => {
    for (const code of ["ECONNRESET", "ENOTFOUND", "ECONNREFUSED"]) {
      const store = memoryStore();
      const web = fakeWeb({
        [estatListingUrl(2025)]: netError(code),
        [comextUrl()]: ok(readImportFixture(COMEXT_FIXTURE)),
      });
      const r = await runImportRefresh({ store, jpYears: [2025, 2026], eu: true, fetchText: web.fetchText, sleep: web.sleep });
      // The source stops at its first unanswered call: 2026's listing is never asked for.
      expect(web.calls.map((c) => c.url)).toEqual([estatListingUrl(2025), comextUrl()]);
      expect(r.sources.map((x) => [x.source, x.status])).toEqual([
        ["estat", "error"],
        ["comext", "ok"],
      ]);
      expect(r.sources[0].note).toBe(`2025: listing not reached (fetch failed (${code})) — stopped`);
      expect(r.storeError).toBeUndefined();
      expect(r.runsRecorded).toBe(2);
      expect(store.runs.map((x) => [x.source, x.status])).toEqual([
        ["comext", "ok"],
        ["estat", "error"],
      ]);
      expect(store.runs[1].note).toContain(code);
      expect([...store.obs.values()].every((o) => o.source === "comext")).toBe(true);
    }
  });

  it("Comext timing out leaves Japan's banked file named in Japan's run row, and names its own failure", async () => {
    const store = memoryStore();
    const web = fakeWeb({
      [estatListingUrl(2026)]: ok(listing(2026, "000040507878")),
      [estatFileUrl("000040507878")]: ok(readImportFixture(estatFixtureName(2026))),
      [comextUrl()]: timeoutError(),
    });
    const r = await runImportRefresh({ store, jpYears: [2026], eu: true, fetchText: web.fetchText, sleep: web.sleep });
    expect(r.sources.map((x) => [x.source, x.status, x.note])).toEqual([
      ["estat", "ok", expect.stringMatching(/^2026: 8 months/)],
      ["comext", "error", "Comext not reached (timed out)"],
    ]);
    expect(store.runs.find((x) => x.source === "estat")!.files).toEqual(["2026:000040507878@2026-09-29"]);
    expect(store.runs.find((x) => x.source === "comext")!.status).toBe("error");
    expect(r.upserted).toBeGreaterThan(0);
  });

  it("a file that cannot be downloaded stops Japan after the years it banked — partial, those years named", async () => {
    const store = memoryStore();
    const web = fakeWeb({
      [estatListingUrl(2015)]: ok(listing(2015, "000000000015", "2016-03-10")),
      [estatFileUrl("000000000015")]: ok(readImportFixture(estatFixtureName(2015))),
      [estatListingUrl(2016)]: ok(listing(2016, "000000000016", "2017-03-10")),
      [estatFileUrl("000000000016")]: netError("ECONNRESET"),
    });
    const r = await runImportRefresh({ store, jpYears: [2015, 2016, 2017], eu: false, fetchText: web.fetchText, sleep: web.sleep });
    expect(web.calls.map((c) => c.url)).toEqual([estatListingUrl(2015), estatFileUrl("000000000015"), estatListingUrl(2016), estatFileUrl("000000000016")]);
    expect(r.sources[0].status).toBe("partial");
    expect(r.sources[0].files).toEqual(["2015:000000000015@2016-03-10"]);
    expect(r.sources[0].note).toContain("2016: file 000000000016 not reached (fetch failed (ECONNRESET)) — stopped");
    expect(store.runs).toHaveLength(1);
  });

  it("both sources unreachable: two error rows, each with its reason, and no rejection", async () => {
    const store = memoryStore();
    const web = fakeWeb({ [estatListingUrl(2026)]: timeoutError(), [comextUrl()]: netError("EAI_AGAIN") });
    const r = await runImportRefresh({ store, jpYears: [2026], eu: true, fetchText: web.fetchText, sleep: web.sleep });
    expect(r.sources.map((x) => [x.status, x.note])).toEqual([
      ["error", "2026: listing not reached (timed out) — stopped"],
      ["error", "Comext not reached (fetch failed (EAI_AGAIN))"],
    ]);
    expect(store.runs).toHaveLength(2);
    expect(r.runsRecorded).toBe(2);
    expect(store.obs.size).toBe(0);
  });

  it("names why a call got no answer in a few words", () => {
    expect(failureReason(netError("ECONNRESET"))).toBe("fetch failed (ECONNRESET)");
    expect(failureReason(timeoutError())).toBe("timed out");
    expect(failureReason(new DOMException("x", "AbortError"))).toBe("aborted");
    expect(failureReason(new Error("getaddrinfo ENOTFOUND www.e-stat.go.jp"))).toBe("getaddrinfo ENOTFOUND www.e-stat.go.jp");
    expect(failureReason("socket hang up")).toBe("socket hang up");
    expect(failureReason(new Error("x".repeat(400))).length).toBeLessThanOrEqual(160);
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
    const planned: ImportObsRow[] = [];
    const dry = await runImportRefresh({ store: dryStore, jpYears: [2026], eu: true, dry: true, onPlan: (rows) => void planned.push(...rows), fetchText: web.fetchText, sleep: async () => {} });
    expect(dry.sources.map((s) => s.status)).toEqual(["ok", "ok"]);
    expect(dryStore.obs.size).toBe(0);
    expect(dryStore.runs).toHaveLength(0);
    expect(dry.dry).toBe(true);
    expect(dry.upserted).toBe(0);
    expect(dry.runsRecorded).toBe(0);
    expect(dry.sources.map((s) => s.upserted)).toEqual([0, 0]);
    // What a dry run would write is counted, and handed over row by row.
    expect(dry.toWrite).toBeGreaterThan(0);
    expect(dry.sources.reduce((a, s) => a + s.toWrite, 0)).toBe(dry.toWrite);
    expect(planned).toHaveLength(dry.toWrite);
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
    // Month first, so a month's writes sit together.
    expect(plan.rows.map((r) => [r.partner, r.period, r.value])).toEqual([
      ["210", "2026-01", 7],
      ["105", "2026-02", 3],
      ["304", "2026-02", 0],
    ]);
  });
});

describe("monthChunks", () => {
  const row = (reporter: "JP" | "EU27", period: string, partner: string): ImportObsRow => ({
    source: reporter === "JP" ? "estat" : "comext",
    reporter,
    partner,
    hs: "3304",
    period,
    value: 1,
    currency: reporter === "JP" ? "JPY" : "EUR",
  });
  /** A month of `n` rows: the EU's carries its EXT_EU27_2020 total among them. */
  const month = (reporter: "JP" | "EU27", period: string, n: number) =>
    Array.from({ length: n }, (_, k) => row(reporter, period, reporter === "EU27" && k === 0 ? "EXT_EU27_2020" : `P${String(k).padStart(3, "0")}`));
  const periodsOf = (chunk: ImportObsRow[]) => new Set(chunk.map((r) => `${r.reporter}|${r.period}`));

  it("never splits a month across two requests, whatever the order the rows come in", () => {
    // 67 EU months of 145 rows (Jan 2021 to Jul 2026) and 20 Japanese months of 51, shuffled partner-first.
    const eu = Array.from({ length: 67 }, (_, k) => month("EU27", `${2021 + Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}`, 145)).flat();
    const jp = Array.from({ length: 20 }, (_, k) => month("JP", `${2025 + Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}`, 51)).flat();
    const rows = [...eu, ...jp].sort((a, b) => a.partner.localeCompare(b.partner) || a.period.localeCompare(b.period));
    const chunks = monthChunks(rows);
    const seen = new Map<string, number>();
    chunks.forEach((c, i) => {
      expect(c.length, `request ${i}`).toBeLessThanOrEqual(OBS_WRITE_ROWS);
      for (const m of periodsOf(c)) {
        expect(seen.has(m), `${m} split across requests ${seen.get(m)} and ${i}`).toBe(false);
        seen.set(m, i);
      }
    });
    expect(seen.size).toBe(87);
    // Every row is written once, and each EU month's total travels with its origins.
    expect(chunks.flat()).toHaveLength(rows.length);
    for (const c of chunks) for (const m of periodsOf(c)) if (m.startsWith("EU27")) expect(c.filter((r) => `${r.reporter}|${r.period}` === m)).toHaveLength(145);
    // Oldest month first.
    const firsts = chunks.map((c) => c[0].period);
    expect([...firsts].sort()).toEqual(firsts);
    // Whole months packed, not one month per request: 3 EU months (435 rows) fit in 500, 4 do not.
    expect(chunks[0]).toHaveLength(435);
  });

  it("sends a month larger than the ceiling alone and whole, never split", () => {
    const rows = [...month("EU27", "2026-01", 3), ...month("EU27", "2026-02", 7), ...month("EU27", "2026-03", 2)];
    expect(monthChunks(rows, 5).map((c) => [...periodsOf(c)].join(",") + ` ${c.length}`)).toEqual(["EU27|2026-01 3", "EU27|2026-02 7", "EU27|2026-03 2"]);
    expect(monthChunks([], 5)).toEqual([]);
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
