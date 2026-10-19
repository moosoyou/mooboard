import { describe, expect, it } from "vitest";
import { COMEXT_FIXTURE, COMEXT_QTY_FIXTURE, censusFixtureName, censusHs10FixtureName, estatFixtureName, readImportFixture } from "../fixtures/importFixture";
import { OBS_WRITE_ROWS, censusYearFinal, failureReason, monthChunks, planImportWrites, runImportRefresh, scheduledJpYears, scheduledUsYears, storeRefusesUs, yearsStatus, type FetchAnswer, type ImportObsRow, type ImportRunRow, type ImportStore } from "../importRefresh";
import { IMPORT_CALL_GAP_MS, IMPORT_USER_AGENT, censusHs10Url, censusUrl, comextUrl, estatFileUrl, estatListingUrl } from "../importSource";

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
    expect(yearsStatus(["ok", "refused"])).toBe("refused");
    expect(yearsStatus(["refused"])).toBe("refused");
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

describe("the US (Census API)", () => {
  const ok = (text: string): FetchAnswer => ({ status: 200, text });
  const KEY = "0123456789abcdef0123456789abcdef01234567";
  const census = (y: number) => ok(readImportFixture(censusFixtureName(y)));
  /** What the store answers before scripts/kbeauty-imports-us.sql: PostgREST's check violation, as importStore.supabase words it. */
  const REFUSED = 'kb_import_obs upsert failed: new row for relation "kb_import_obs" violates check constraint "kb_import_obs_currency_check"';
  const NOW = new Date("2026-10-12T00:00:00Z");

  it("reads one call per year with the key, stores every month whole, names each year, and writes nothing on an unchanged re-read", async () => {
    const store = memoryStore();
    const web = fakeWeb({ [censusUrl(2025, KEY)]: census(2025), [censusUrl(2026, KEY)]: census(2026) });
    const r = await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2025, 2026], censusKey: KEY, now: NOW, fetchText: web.fetchText, sleep: web.sleep, clock: web.now });
    expect(web.calls.map((c) => c.url)).toEqual([censusUrl(2025, KEY), censusUrl(2026, KEY)]);
    // Two calls to one host, at least the gap apart.
    expect(web.calls[1].at - web.calls[0].at).toBeGreaterThanOrEqual(IMPORT_CALL_GAP_MS);
    expect(r.sources.map((x) => [x.source, x.status, x.newestPeriod])).toEqual([["census", "ok", "2026-08"]]);
    expect(r.sources[0].files).toEqual(["census:2025@2025-12", "census:2026@2026-08"]);
    expect(r.sources[0].note).toBe("2025: 12 months, 920 to write, 0 unchanged; 2026: 8 months, 609 to write, 0 unchanged");
    const rows = [...store.obs.values()];
    expect(rows.every((o) => o.source === "census" && o.reporter === "US" && o.currency === "USD" && o.hs === "3304")).toBe(true);
    expect(rows.find((o) => o.partner === "5800" && o.period === "2025-12")!.value).toBe(147_688_372);
    expect(rows.filter((o) => o.partner === "-")).toHaveLength(20);
    expect(store.runs.map((x) => [x.source, x.status])).toEqual([["census", "ok"]]);
    const again = await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2025, 2026], censusKey: KEY, now: NOW, fetchText: web.fetchText, sleep: web.sleep });
    // Nothing new: up to date, as the EU-27's unchanged answer is — and each year still named, so a final year is skipped later.
    expect(again.sources[0].status).toBe("up_to_date");
    expect(again.upserted).toBe(0);
    expect(again.sources[0].note).toBe("2025: 12 months, 0 to write, 920 unchanged; 2026: 8 months, 0 to write, 609 unchanged");
    expect(again.sources[0].files).toEqual(["census:2025@2025-12", "census:2026@2026-08"]);
    // Newest first.
    expect(store.runs.map((x) => [x.source, x.status])).toEqual([
      ["census", "up_to_date"],
      ["census", "ok"],
    ]);
    // One year with something new is ok: a revision to 2025 alone.
    const revised = { ...census(2025), text: census(2025).text.replace("147688372", "147688373") };
    const rev = fakeWeb({ [censusUrl(2025, KEY)]: revised, [censusUrl(2026, KEY)]: census(2026) });
    const r3 = await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2025, 2026], censusKey: KEY, now: NOW, fetchText: rev.fetchText, sleep: rev.sleep });
    expect([r3.sources[0].status, r3.upserted]).toEqual(["ok", 1]);
  });

  it("without the key: not_configured, no call, no run row — and Japan and the EU-27 run as before", async () => {
    const store = memoryStore();
    const web = fakeWeb({ [comextUrl()]: ok(readImportFixture(COMEXT_FIXTURE)) });
    const r = await runImportRefresh({ store, jpYears: [], eu: true, usYears: [2025, 2026], fetchText: web.fetchText, sleep: web.sleep });
    expect(web.calls.map((c) => c.url)).toEqual([comextUrl()]);
    expect(r.sources.map((x) => [x.source, x.status, x.note])).toEqual([
      ["comext", "ok", expect.any(String)],
      ["census", "not_configured", "CENSUS_API_KEY is not set — no call made"],
    ]);
    expect(store.runs.map((x) => x.source)).toEqual(["comext"]);
    expect(r.runsRecorded).toBe(1);
    expect(r.storeError).toBeUndefined();
  });

  it("before scripts/kbeauty-imports-us.sql: the first refused write stops the US as not_configured — no store error, no US run row, Japan and the EU-27 recorded", async () => {
    const store = memoryStore();
    const upsert = store.upsertObs;
    store.upsertObs = async (rows) => {
      if (rows.some((x) => x.reporter === "US")) throw new Error(REFUSED);
      return upsert(rows);
    };
    const put = store.putRun;
    store.putRun = async (run) => {
      if (run.source === "census") throw new Error('kb_import_runs insert failed: new row for relation "kb_import_runs" violates check constraint "kb_import_runs_source_check"');
      return put(run);
    };
    const web = fakeWeb({ [comextUrl()]: ok(readImportFixture(COMEXT_FIXTURE)), [censusUrl(2010, KEY)]: census(2010), [censusUrl(2011, KEY)]: census(2011) });
    const r = await runImportRefresh({ store, jpYears: [], eu: true, usYears: [2010, 2011], censusKey: KEY, now: NOW, fetchText: web.fetchText, sleep: web.sleep });
    // One Census call, then stopped: the second year is never asked for.
    expect(web.calls.map((c) => c.url)).toEqual([comextUrl(), censusUrl(2010, KEY)]);
    expect(r.sources.map((x) => [x.source, x.status])).toEqual([
      ["comext", "ok"],
      ["census", "not_configured"],
    ]);
    expect(r.sources[1].note).toBe("2010: the store refuses US rows — run scripts/kbeauty-imports-us.sql");
    expect(r.storeError).toBeUndefined();
    expect(store.runs.map((x) => x.source)).toEqual(["comext"]);
    expect([...store.obs.values()].every((o) => o.source === "comext")).toBe(true);
    expect(storeRefusesUs(REFUSED)).toBe(true);
    expect(storeRefusesUs("kb_import_obs upsert failed: permission denied for table kb_import_obs")).toBe(false);
    // A run row the checks refuse once the obs were allowed (the SQL run in part) is not a store failure either.
    const half = memoryStore();
    half.putRun = store.putRun;
    const h = await runImportRefresh({ store: half, jpYears: [], eu: false, usYears: [2010], censusKey: KEY, now: NOW, fetchText: web.fetchText, sleep: web.sleep });
    expect(h.sources[0].status).toBe("ok");
    expect(h.sources[0].note).toMatch(/run row refused — run scripts\/kbeauty-imports-us\.sql$/);
    expect(h.storeError).toBeUndefined();
  });

  it("a year with no month out yet (HTTP 204) is not published; a throttling answer stops the US at once", async () => {
    const store = memoryStore();
    const web = fakeWeb({ [censusUrl(2026, KEY)]: census(2026), [censusUrl(2027, KEY)]: { status: 204, text: "" } });
    const r = await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2026, 2027], censusKey: KEY, now: NOW, fetchText: web.fetchText, sleep: web.sleep });
    expect(r.sources[0].status).toBe("ok");
    expect(r.sources[0].note).toMatch(/2027: no month published yet$/);
    const t = fakeWeb({ [censusUrl(2024, KEY)]: { status: 429, text: "" }, [censusUrl(2025, KEY)]: census(2025) });
    const r2 = await runImportRefresh({ store: memoryStore(), jpYears: [], eu: false, usYears: [2024, 2025], censusKey: KEY, now: NOW, fetchText: t.fetchText, sleep: t.sleep });
    expect(t.calls.map((c) => c.url)).toEqual([censusUrl(2024, KEY)]);
    expect(r2.sources[0].status).toBe("throttled");
  });

  it("a refused key (the Invalid Key page, HTTP 200) or query (HTTP 400 \"error: …\") stops the US as refused, any other HTTP error as error — and no note, log or run row carries the key", async () => {
    const invalid = { status: 200, text: '<html style="font-size: 14px;">\n\n<head>\n    <title>Invalid Key</title>\n</head></html>' };
    const lines: string[] = [];
    const store = memoryStore();
    const web = fakeWeb({ [censusUrl(2025, KEY)]: invalid, [censusUrl(2026, KEY)]: census(2026) });
    const r = await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2025, 2026], censusKey: KEY, now: NOW, fetchText: web.fetchText, sleep: web.sleep, log: (l) => void lines.push(l) });
    expect(web.calls).toHaveLength(1);
    // Lasting: the same answer would come next week, so the run row says refused and the cron goes red (importRoutes.test.ts).
    expect(r.sources[0].status).toBe("refused");
    expect(r.sources[0].note).toBe("2025: the Census API refused the key (Invalid Key) — stopped");
    expect(store.runs.map((x) => [x.source, x.status])).toEqual([["census", "refused"]]);
    const bad = fakeWeb({ [censusUrl(2025, KEY)]: { status: 400, text: "error: unknown variable 'GEN_CIF_MOX'" } });
    const r2 = await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2025, 2026], censusKey: KEY, now: NOW, fetchText: bad.fetchText, sleep: bad.sleep });
    expect(bad.calls).toHaveLength(1);
    expect(r2.sources[0].status).toBe("refused");
    expect(r2.sources[0].note).toBe(`2025: the Census API refused the query (HTTP 400, "error: unknown variable 'GEN_CIF_MOX'") — stopped`);
    // A refusal after a stored year still says refused, never partial.
    const late = fakeWeb({ [censusUrl(2025, KEY)]: census(2025), [censusUrl(2026, KEY)]: invalid });
    const rl = await runImportRefresh({ store: memoryStore(), jpYears: [], eu: false, usYears: [2025, 2026], censusKey: KEY, now: NOW, fetchText: late.fetchText, sleep: late.sleep });
    expect(rl.sources[0].status).toBe("refused");
    expect(rl.sources[0].files).toEqual(["census:2025@2025-12"]);
    // Any other HTTP error is passing: error, as before (the cron stays green while Japan or the EU-27 was read).
    for (const answer of [{ status: 400, text: "<html>Bad Request</html>" }, { status: 500, text: "error: internal" }, { status: 502, text: "" }]) {
      const other = fakeWeb({ [censusUrl(2025, KEY)]: answer });
      const ro = await runImportRefresh({ store: memoryStore(), jpYears: [], eu: false, usYears: [2025, 2026], censusKey: KEY, now: NOW, fetchText: other.fetchText, sleep: other.sleep });
      expect(other.calls).toHaveLength(1);
      expect(ro.sources[0].status, String(answer.status)).toBe("error");
      expect(ro.sources[0].note).toBe(`2025: Census API answered HTTP ${answer.status} — stopped`);
    }
    // The quoted answer is cut of the key too.
    const echo = fakeWeb({ [censusUrl(2025, KEY)]: { status: 400, text: `error: unknown predicate 'key=${KEY}'` } });
    const re = await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2025], censusKey: KEY, now: NOW, fetchText: echo.fetchText, sleep: echo.sleep, log: (l) => void lines.push(l) });
    expect(re.sources[0].note).toBe(`2025: the Census API refused the query (HTTP 400, "error: unknown predicate 'key=REDACTED'") — stopped`);
    // An error that quotes the URL or the key is cut before it is noted or logged.
    const quoting = fakeWeb({ [censusUrl(2025, KEY)]: new TypeError(`Failed to parse URL from ${censusUrl(2025, KEY)}`) });
    const r3 = await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2025], censusKey: KEY, now: NOW, fetchText: quoting.fetchText, sleep: quoting.sleep, log: (l) => void lines.push(l) });
    expect(r3.sources[0].status).toBe("error");
    expect(r3.sources[0].note).toMatch(/^2025: Census API not reached \(Failed to parse URL from https:\/\/api\.census\.gov\//);
    const bare = fakeWeb({ [censusUrl(2025, KEY)]: new TypeError(`socket closed for ${KEY}`) });
    const r4 = await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2025], censusKey: KEY, now: NOW, fetchText: bare.fetchText, sleep: bare.sleep, log: (l) => void lines.push(l) });
    expect(r4.sources[0].note).toBe("2025: Census API not reached (socket closed for REDACTED) — stopped");
    for (const text of [JSON.stringify([r, r2, r3, r4, re]), JSON.stringify(store.runs), ...lines]) expect(text).not.toContain(KEY);
  });

  it("a layout it does not know keeps the last bank and stops the US", async () => {
    const store = memoryStore();
    const web = fakeWeb({ [censusUrl(2025, KEY)]: ok(readImportFixture(censusFixtureName(2025)).replace('"GEN_CIF_MO"', '"GEN_VAL_MO"')), [censusUrl(2026, KEY)]: census(2026) });
    const r = await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2025, 2026], censusKey: KEY, now: NOW, fetchText: web.fetchText, sleep: web.sleep });
    expect(web.calls).toHaveLength(1);
    expect(r.sources[0].status).toBe("layout_changed");
    expect(store.obs.size).toBe(0);
  });

  it("skips a year no revision can reach once its December is stored, unless forced — so a backfill resumes", async () => {
    const store = memoryStore();
    store.runs.push({ source: "census", status: "partial", newestPeriod: "2015-12", calls: 6, files: ["census:2010@2010-12", "census:2015@2015-12", "census:2023@2023-12"], upserted: 10, note: null });
    const web = fakeWeb({ [censusUrl(2011, KEY)]: census(2011), [censusUrl(2023, KEY)]: census(2023), [censusUrl(2010, KEY)]: census(2010) });
    const r = await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2010, 2011, 2023], censusKey: KEY, now: NOW, fetchText: web.fetchText, sleep: web.sleep });
    // 2010 is final and stored; 2011 is final but not stored; 2023 is stored but the June revision still reaches it (2026: 2023–2025).
    expect(web.calls.map((c) => c.url)).toEqual([censusUrl(2011, KEY), censusUrl(2023, KEY)]);
    expect(r.sources[0].note).toMatch(/^2010: final, already stored; 2011: 12 months/);
    expect([censusYearFinal(2022, NOW), censusYearFinal(2023, NOW)]).toEqual([true, false]);
    const forced = await runImportRefresh({ store: memoryStore(), jpYears: [], eu: false, usYears: [2010], censusKey: KEY, force: true, now: NOW, fetchText: web.fetchText, sleep: web.sleep });
    expect(forced.sources[0].status).toBe("ok");
  });

  it("scheduled: last year and this year, and in June and July the three years the annual revision recompiles — KST", () => {
    expect(scheduledUsYears(new Date("2026-10-15T12:00:00Z"))).toEqual([2025, 2026]);
    expect(scheduledUsYears(new Date("2027-01-08T12:00:00Z"))).toEqual([2026, 2027]);
    expect(scheduledUsYears(new Date("2027-06-08T12:00:00Z"))).toEqual([2024, 2025, 2026, 2027]);
    expect(scheduledUsYears(new Date("2027-07-22T12:00:00Z"))).toEqual([2024, 2025, 2026, 2027]);
    expect(scheduledUsYears(new Date("2027-08-01T12:00:00Z"))).toEqual([2026, 2027]);
    // 31 May 16:00 UTC is already 1 Jun in Seoul.
    expect(scheduledUsYears(new Date("2027-05-31T16:00:00Z"))).toEqual([2024, 2025, 2026, 2027]);
  });

  it("a US month travels in one write, like the others", () => {
    const month = Array.from({ length: 121 }, (_, k): ImportObsRow => ({ source: "census", reporter: "US", partner: k === 0 ? "-" : String(1000 + k), hs: "3304", period: "2025-12", value: 1, currency: "USD" }));
    const chunks = monthChunks([...month, ...month.map((r) => ({ ...r, period: "2026-01" }))], 200);
    expect(chunks.map((c) => c.length)).toEqual([121, 121]);
  });
});

/* ── Weight: the kg column, in either order with the owner's SQL ── */

/**
 * The memory store with a kg column that exists (`column.on`) or not yet: before
 * scripts/kbeauty-imports-koreas-share.sql, a row carrying a kg field is refused,
 * as PostgREST refuses a column it does not know (PGRST204), and reads carry none.
 */
function kgStore(on: boolean) {
  const s = memoryStore();
  const column = { on };
  return Object.assign(s, {
    column,
    kgStored: async () => column.on,
    readMonths: async (q: { source: string; reporter: string; periods: string[]; kg?: boolean }) =>
      [...s.obs.values()]
        .filter((r) => r.source === q.source && r.reporter === q.reporter && q.periods.includes(r.period))
        .map((r) => (q.kg && column.on ? { partner: r.partner, period: r.period, value: r.value, kg: r.kg ?? null } : { partner: r.partner, period: r.period, value: r.value })),
    upsertObs: async (rows: ImportObsRow[]) => {
      if (!column.on && rows.some((r) => "kg" in r)) throw new Error("kb_import_obs upsert failed: Could not find the 'kg' column of 'kb_import_obs' in the schema cache");
      s.upserts++;
      for (const r of rows) s.obs.set(`${r.source}|${r.reporter}|${r.partner}|${r.period}`, r);
    },
  });
}

describe("weight (kb_import_obs.kg) — order-independent with scripts/kbeauty-imports-koreas-share.sql", () => {
  const ok = (text: string): FetchAnswer => ({ status: 200, text });
  const KEY = "0123456789abcdef0123456789abcdef01234567";
  const NOW = new Date("2026-10-16T00:00:00Z");
  const census = (y: number) => ok(readImportFixture(censusFixtureName(y)));
  const hs10 = (y: number) => ok(readImportFixture(censusHs10FixtureName(y)));
  const routes = (kg: boolean): Record<string, FetchAnswer> => ({
    [estatListingUrl(2026)]: ok(listing(2026, "000040507878")),
    [estatFileUrl("000040507878")]: ok(readImportFixture(estatFixtureName(2026))),
    [comextUrl()]: ok(readImportFixture(COMEXT_FIXTURE)),
    ...(kg ? { [comextUrl(undefined, { kg: true })]: ok(readImportFixture(COMEXT_QTY_FIXTURE)) } : {}),
    [censusUrl(2025, KEY)]: census(2025),
    [censusUrl(2026, KEY)]: census(2026),
    [censusHs10Url(2025, KEY)]: hs10(2025),
    [censusHs10Url(2026, KEY)]: hs10(2026),
  });
  const run = (store: ImportStore, web: ReturnType<typeof fakeWeb>, extra: Partial<Parameters<typeof runImportRefresh>[0]> = {}) =>
    runImportRefresh({ store, jpYears: [2026], eu: true, usYears: [2025, 2026], censusKey: KEY, now: NOW, fetchText: web.fetchText, sleep: web.sleep, clock: web.now, ...extra });

  it("before the SQL: the run is main's — the same calls, no HS10 call, and no row carries a kg field", async () => {
    const store = kgStore(false);
    const web = fakeWeb(routes(false));
    const r = await run(store, web);
    expect(r.storeError).toBeUndefined();
    expect(r.kg).toBe(false);
    expect(web.calls.map((c) => c.url)).toEqual([estatListingUrl(2026), estatFileUrl("000040507878"), comextUrl(), censusUrl(2025, KEY), censusUrl(2026, KEY)]);
    expect(r.sources.map((x) => [x.source, x.status])).toEqual([
      ["estat", "ok"],
      ["comext", "ok"],
      ["census", "ok"],
    ]);
    expect([...store.obs.values()].some((o) => "kg" in o)).toBe(false);
    // A store with no kg probe at all (an older store) is the same: no weight.
    const plain = memoryStore();
    const r2 = await run(plain, fakeWeb(routes(false)));
    expect(r2.kg).toBe(false);
    expect([...plain.obs.values()]).toEqual([...store.obs.values()]);
  });

  it("a 3304 line in another unit never stops Japan's values: before the SQL the unit is not checked; after, the values are written with no weight read and the run is red", async () => {
    const [head, ...rest] = readImportFixture(estatFixtureName(2026)).split("\n");
    const i = rest.findIndex((l) => l.startsWith("2,2026,'3304"));
    const p = rest[i].split(",");
    const file = [head, ...rest.map((l, k) => (k === i ? [...p.slice(0, 5), "NO", ...p.slice(6)].join(",") : l))].join("\n");
    const web = fakeWeb({ ...routes(false), [estatFileUrl("000040507878")]: ok(file) });
    const before = await run(kgStore(false), web, { eu: false, usYears: [] });
    expect(before.sources[0].status).toBe("ok");
    const afterStore = kgStore(true);
    const after = await run(afterStore, fakeWeb({ ...routes(true), [estatFileUrl("000040507878")]: ok(file) }), { eu: false, usYears: [] });
    expect(after.sources[0]).toMatchObject({ status: "layout_changed", note: expect.stringContaining("no weight read") });
    expect(after.sources[0].note).toContain("units");
    // The values are written as the value-only run writes them; no row has a weight (none was stored before).
    expect(after.sources[0].toWrite).toBe(before.sources[0].toWrite);
    expect(after.sources[0].toWrite).toBeGreaterThan(0);
    const jp = [...afterStore.obs.values()].filter((o) => o.reporter === "JP");
    expect(jp.length).toBe(after.sources[0].toWrite);
    expect(jp.every((o) => o.kg == null)).toBe(true);
    // Not named as read in full, so the next run reads the file again.
    expect(after.sources[0].files).toEqual([]);
  });

  it("after the SQL: weight from the same file and the same Comext call, one HS10 call per US year — and a re-read with nothing new writes nothing", async () => {
    const store = kgStore(true);
    const web = fakeWeb(routes(true));
    const r = await run(store, web);
    expect(r.kg).toBe(true);
    expect(web.calls.map((c) => c.url)).toEqual([
      estatListingUrl(2026),
      estatFileUrl("000040507878"),
      comextUrl(undefined, { kg: true }),
      censusUrl(2025, KEY),
      censusHs10Url(2025, KEY),
      censusUrl(2026, KEY),
      censusHs10Url(2026, KEY),
    ]);
    expect(r.sources.map((x) => [x.source, x.status, x.newestPeriod])).toEqual([
      ["estat", "ok", "2026-08"],
      ["comext", "ok", "2026-07"],
      ["census", "ok", "2026-08"],
    ]);
    // Two calls a year to one host, the gap apart.
    const us = web.calls.slice(3).map((c) => c.at);
    // The waits and the stamps on one clock (web.now): the gap holds whatever the parsing's real time.
    for (let k = 1; k < us.length; k++) expect(us[k] - us[k - 1]).toBeGreaterThanOrEqual(IMPORT_CALL_GAP_MS);
    const at = (source: string, partner: string, period: string) => [...store.obs.values()].find((o) => o.source === source && o.partner === partner && o.period === period)!;
    expect(at("estat", "103", "2026-08").kg).toBeGreaterThan(0);
    expect(at("comext", "KR", "2025-12").kg).toBeGreaterThan(0);
    expect(at("census", "5800", "2025-12")).toMatchObject({ value: 147_688_372, kg: expect.any(Number) });
    expect([...store.obs.values()].every((o) => "kg" in o)).toBe(true);
    expect(r.sources[2].files).toEqual(["census:2025@2025-12", "census:2026@2026-08"]);
    const again = await run(store, fakeWeb(routes(true)));
    expect(again.upserted).toBe(0);
    expect(again.sources.map((x) => x.status)).toEqual(["up_to_date", "up_to_date", "up_to_date"]);
  });

  it("Japan: a file a value-only run banked (main's cron before weight) is downloaded once more for its weight — a revised value's unchecked weight replaced — then skipped, its tag naming the weight", async () => {
    const store = kgStore(true);
    await run(store, fakeWeb(routes(true)), { eu: false, usYears: [] });
    expect(store.runs[0].files).toEqual(["2026:000040507878@2026-09-29+kg"]);
    // Main's value-only cron banks the next file: a revised August value (+¥7,000) is written beside the provisional weight,
    // which it never reads (an upsert with no kg key leaves the column as it is), and the file is tagged in the value-only form.
    const lines = readImportFixture(estatFixtureName(2026)).split("\n");
    const head = lines[0].split(",");
    const k = lines.findIndex((l) => l.includes("'330410000',103,"));
    const cells = lines[k].split(",");
    const [iVal, iQty] = [head.indexOf("Value-Aug"), head.indexOf("Quantity2-Aug")];
    expect(Math.min(iVal, iQty)).toBeGreaterThan(0);
    cells[iVal] = String(Number(cells[iVal]) + 7);
    cells[iQty] = String(Number(cells[iQty]) + 500);
    lines[k] = cells.join(",");
    const key = "estat|JP|103|2026-08";
    const provisional = store.obs.get(key)!;
    expect(provisional.kg).toBeGreaterThan(0);
    store.obs.set(key, { ...provisional, value: provisional.value + 7000 });
    store.runs.unshift({ source: "estat", status: "ok", newestPeriod: "2026-08", calls: 2, files: ["2026:000040599999@2026-10-29"], upserted: 1, note: null });
    const revised = { [estatListingUrl(2026)]: ok(listing(2026, "000040599999", "2026-10-29")), [estatFileUrl("000040599999")]: ok(lines.join("\n")) };
    const web = fakeWeb(revised);
    const r = await run(store, web, { eu: false, usYears: [] });
    expect(web.calls.map((c) => c.url)).toEqual([estatListingUrl(2026), estatFileUrl("000040599999")]);
    expect(r.sources[0]).toMatchObject({ status: "ok", toWrite: 1, files: ["2026:000040599999@2026-10-29+kg"] });
    expect(store.obs.get(key)).toMatchObject({ value: provisional.value + 7000, kg: provisional.kg! + 500 });
    // Read with its weight now: the next run skips it.
    const web2 = fakeWeb(revised);
    const again = await run(store, web2, { eu: false, usYears: [] });
    expect(web2.calls.map((c) => c.url)).toEqual([estatListingUrl(2026)]);
    expect(again.sources[0]).toMatchObject({ status: "up_to_date", upserted: 0 });
  });

  it("Japan: a value-only tag on a file whose weight is already stored costs one download and writes nothing; a run without weight skips either form", async () => {
    const store = kgStore(true);
    await run(store, fakeWeb(routes(true)), { eu: false, usYears: [] });
    // The tags written before this form (the 19 Oct backfill's): value-only, though the weight was read.
    for (const x of store.runs) x.files = x.files.map((f) => f.replace(/\+kg$/, ""));
    const web = fakeWeb(routes(true));
    const r = await run(store, web, { eu: false, usYears: [] });
    expect(web.calls.map((c) => c.url)).toEqual([estatListingUrl(2026), estatFileUrl("000040507878")]);
    expect(r.sources[0]).toMatchObject({ toWrite: 0, upserted: 0, files: ["2026:000040507878@2026-09-29+kg"] });
    // Without weight (a store before its kg column), the "+kg" form is skipped too: a read with weight read the values.
    const plain = fakeWeb(routes(false));
    const valueOnly = await run(store, plain, { eu: false, usYears: [], kg: false });
    expect(plain.calls.map((c) => c.url)).toEqual([estatListingUrl(2026)]);
    expect(valueOnly.sources[0].status).toBe("up_to_date");
  });

  it("null against a number is a change: the first read after the SQL writes every row it reads, with the values unchanged", async () => {
    const store = kgStore(false);
    await run(store, fakeWeb(routes(false)), { jpYears: [] });
    const before = new Map([...store.obs.entries()].map(([k, o]) => [k, o.value]));
    store.column.on = true;
    const r = await run(store, fakeWeb(routes(true)), { jpYears: [] });
    // Every row but those still without a weight: the EU-27's 368 cells with a value and no quantity stay null, as stored.
    expect(r.sources.map((x) => x.unchanged)).toEqual([368, 0]);
    expect(r.toWrite).toBe(before.size - 368);
    for (const [k, o] of store.obs) expect([k, o.value]).toEqual([k, before.get(k)]);
    // The rows not rewritten are those 368, whose stored weight (the column's null) is already what the answer says.
    expect([...store.obs.values()].filter((o) => !("kg" in o)).map((o) => o.source)).toEqual(Array(368).fill("comext"));
  });

  it("US: a month whose HS10 CIF values do not add up to its HS4 values gets no weight for any country, the run is partial and names it — the values are written", async () => {
    const rows = JSON.parse(readImportFixture(censusHs10FixtureName(2025))) as string[][];
    const i = rows.findIndex((r) => r[0] === "5800" && r[8] === "2025-06" && r[1] !== "0");
    // $500,000 on Korea's ~$150mn June: well past CENSUS_SUM_TOLERANCE (1e-4).
    const bent = rows.map((r, k) => (k === i ? [r[0], String(Number(r[1]) + 500_000), ...r.slice(2)] : r));
    const store = kgStore(true);
    const web = fakeWeb({ ...routes(true), [censusHs10Url(2025, KEY)]: ok(JSON.stringify(bent)) });
    const r = await run(store, web, { jpYears: [], eu: false });
    expect(r.sources[0].status).toBe("partial");
    expect(r.sources[0].note).toContain("2025: no weight for 2025-06 — the HS10 CIF values do not add up to the HS4 values");
    const us = [...store.obs.values()];
    expect(us.filter((o) => o.period === "2025-06").every((o) => o.kg === null)).toBe(true);
    expect(us.filter((o) => o.period === "2025-05").every((o) => typeof o.kg === "number")).toBe(true);
    expect(us.find((o) => o.partner === "5800" && o.period === "2025-06")!.value).toBeGreaterThan(0);
    // Read again with nothing new: still partial, for the same month — never quietly up to date.
    const again = await run(store, fakeWeb({ ...routes(true), [censusHs10Url(2025, KEY)]: ok(JSON.stringify(bent)) }), { jpYears: [], eu: false });
    expect([again.sources[0].status, again.upserted]).toEqual(["partial", 0]);
  });

  it("US: an HS10 call that fails never holds up the values — they are written with the weight already stored where the value is unchanged, a revised value with none, the year is not named as read, and the failure is the outcome", async () => {
    const store = kgStore(true);
    await run(store, fakeWeb(routes(true)), { jpYears: [], eu: false });
    const kgNov = store.obs.get("census|US|5800|2025-11")!.kg;
    expect(kgNov).toBeGreaterThan(0);
    const revised = { ...census(2025), text: census(2025).text.replace("147688372", "147688373") };
    for (const [answer, status] of [
      [{ status: 503, text: "" }, "throttled"],
      // A layout the parser does not know: red (502), as every other layout change — though the year wrote a revised value.
      [ok('[["CTY_CODE","GEN_CIF_MO"]]'), "layout_changed"],
      // No month at HS10 while HS4 has eight: the same — never a green run that wipes the stored weights.
      [{ status: 204, text: "" }, "layout_changed"],
      [ok('[["CTY_CODE","GEN_CIF_MO","GEN_QY1_MO","UNIT_QY1","I_COMMODITY","I_COMMODITY","COMM_LVL","SUMMARY_LVL","time"]]'), "layout_changed"],
      // An HTTP error that is not a throttle: the year's error, beside the value it wrote.
      [{ status: 500, text: "" }, "partial"],
    ] as const) {
      const web = fakeWeb({ ...routes(true), [censusUrl(2025, KEY)]: revised, [censusHs10Url(2025, KEY)]: answer });
      const r = await run(store, web, { jpYears: [], eu: false });
      expect(r.sources[0].status, String(answer.status)).toBe(status);
      // Revised with no weight read: none, never the weight checked against the old value; an unchanged month keeps its own.
      expect(store.obs.get("census|US|5800|2025-12")).toMatchObject({ value: 147_688_373, kg: null });
      expect(store.obs.get("census|US|5800|2025-11")!.kg).toBe(kgNov);
      expect(r.sources[0].files).not.toContain("census:2025@2025-12");
      expect(r.sources[0].note).toMatch(/^2025 weight: /);
      store.obs.get("census|US|5800|2025-12")!.value = 147_688_372;
    }
  });

  it("US: an HS10 failure for one year never stops the next — this year's newest month is still banked, with the HS4 values, and the run is red for a layout change", async () => {
    const store = kgStore(true);
    await run(store, fakeWeb(routes(true)), { jpYears: [], eu: false });
    const before = new Map([...store.obs.entries()].map(([k, o]) => [k, o]));
    // Aug 2026 not yet stored: the month a weekly run is there to add.
    for (const k of [...store.obs.keys()]) if (k.endsWith("|2026-08")) store.obs.delete(k);
    const web = fakeWeb({ ...routes(true), [censusHs10Url(2025, KEY)]: ok('[["CTY_CODE","GEN_CIF_MO"]]') });
    const r = await run(store, web, { jpYears: [], eu: false });
    expect(web.calls.map((c) => c.url)).toEqual([censusUrl(2025, KEY), censusHs10Url(2025, KEY), censusUrl(2026, KEY), censusHs10Url(2026, KEY)]);
    expect(r.sources[0]).toMatchObject({ status: "layout_changed", newestPeriod: "2026-08", files: ["census:2026@2026-08"] });
    expect(r.sources[0].note).toMatch(/^2025 weight: unexpected HS10 header/);
    // Aug 2026 back as the HS4 and HS10 answers have it; 2025 as stored, weight and all.
    for (const [k, o] of before) expect(store.obs.get(k), k).toEqual(o);
    // A revision written the same run changes nothing: still layout_changed, never a green partial.
    const revised = { ...census(2025), text: census(2025).text.replace("147688372", "147688373") };
    const again = await run(store, fakeWeb({ ...routes(true), [censusUrl(2025, KEY)]: revised, [censusHs10Url(2025, KEY)]: ok('[["CTY_CODE","GEN_CIF_MO"]]') }), { jpYears: [], eu: false });
    expect([again.sources[0].status, again.upserted]).toEqual(["layout_changed", 1]);
    // The revised value with no weight (its HS10 figures were not read); the rest of 2025 keeps the weight it was checked with.
    expect(store.obs.get("census|US|5800|2025-12")).toMatchObject({ value: 147_688_373, kg: null });
    expect(store.obs.get("census|US|5800|2025-11")!.kg).toBe(before.get("census|US|5800|2025-11")!.kg);
  });

  it("US: an HS10 call that gets no answer is the year's error — the next year's values are still read, with no further HS10 call", async () => {
    const store = kgStore(true);
    await run(store, fakeWeb(routes(true)), { jpYears: [], eu: false });
    const web = fakeWeb({ ...routes(true), [censusHs10Url(2025, KEY)]: timeoutError() });
    const r = await run(store, web, { jpYears: [], eu: false });
    expect(web.calls.map((c) => c.url)).toEqual([censusUrl(2025, KEY), censusHs10Url(2025, KEY), censusUrl(2026, KEY)]);
    expect(r.sources[0].status).toBe("error");
    expect(r.sources[0].note).toContain("2025 weight: Census API not reached (timed out) — no further HS10 call this run");
    expect(r.sources[0].note).toContain("2026 weight: not asked — the HS10 call for 2025 got no answer");
    expect(r.sources[0].files).toEqual([]);
    // An HTTP error is asked past: the next year's HS10 call is made.
    const web2 = fakeWeb({ ...routes(true), [censusHs10Url(2025, KEY)]: { status: 500, text: "" } });
    const r2 = await run(store, web2, { jpYears: [], eu: false });
    expect(web2.calls.map((c) => c.url)).toEqual([censusUrl(2025, KEY), censusHs10Url(2025, KEY), censusUrl(2026, KEY), censusHs10Url(2026, KEY)]);
    expect([r2.sources[0].status, r2.sources[0].files]).toEqual(["error", ["census:2026@2026-08"]]);
  });

  it("US: a month the HS10 answer lacks keeps its stored weight — partial, named, and the year read again next run; a month whose kilograms do not add up has none", async () => {
    const store = kgStore(true);
    await run(store, fakeWeb(routes(true)), { jpYears: [], eu: false });
    const kgAug = store.obs.get("census|US|5800|2026-08")!.kg;
    const rows = JSON.parse(readImportFixture(censusHs10FixtureName(2026))) as string[][];
    // No Aug 2026 at HS10; and in Jun 2026 Korea's lines are gone, so the countries' kilograms fall short of the total's.
    const bent = rows.filter((r) => r[8] !== "2026-08" && !(r[0] === "5800" && r[8] === "2026-06"));
    const r = await run(store, fakeWeb({ ...routes(true), [censusHs10Url(2026, KEY)]: ok(JSON.stringify(bent)) }), { jpYears: [], eu: false });
    expect(r.sources[0].status).toBe("partial");
    expect(r.sources[0].note).toContain("2026: no weight for 2026-06 — the countries' HS10 weights do not add up to the total's");
    expect(r.sources[0].note).toContain("2026: no HS10 figures for 2026-08 — the stored weight is kept");
    expect(r.sources[0].files).toEqual(["census:2025@2025-12"]);
    expect(store.obs.get("census|US|5800|2026-08")!.kg).toBe(kgAug);
    const us = [...store.obs.values()].filter((o) => o.source === "census");
    expect(us.filter((o) => o.period === "2026-06").every((o) => o.kg === null)).toBe(true);
    expect(us.filter((o) => o.period === "2026-07").every((o) => typeof o.kg === "number")).toBe(true);
  });

  it("US: a month the HS10 answer weighs at 0 kg — as the API answers every month before 2020 — has no weight, never 0 kg: partial, named; Korea's alone at 0 kg leaves Korea without one", async () => {
    const rows = JSON.parse(readImportFixture(censusHs10FixtureName(2026))) as string[][];
    // Every line of Aug 2026 at 0 kg, the unit still KG: the sum checks pass on zeros, the CIF values are untouched.
    const zero = rows.map((r, k) => (k > 0 && r[8] === "2026-08" ? [r[0], r[1], "0", ...r.slice(3)] : r));
    const store = kgStore(true);
    const r = await run(store, fakeWeb({ ...routes(true), [censusHs10Url(2026, KEY)]: ok(JSON.stringify(zero)) }), { jpYears: [], eu: false });
    expect(r.sources[0].status).toBe("partial");
    expect(r.sources[0].note).toContain("2026: no weight for 2026-08 — the HS10 answer gives the total 0 kg against a value");
    const us = () => [...store.obs.values()].filter((o) => o.source === "census");
    expect(us().filter((o) => o.period === "2026-08").every((o) => o.kg === null)).toBe(true);
    expect(us().filter((o) => o.period === "2026-07").every((o) => typeof o.kg === "number" && o.kg > 0)).toBe(true);
    expect(us().find((o) => o.partner === "5800" && o.period === "2026-08")!.value).toBe(222_774_111);
    // Only Korea's Aug lines at 0 kg, the total less by as much (so the countries still add up): no weight for Korea there.
    const krKg = rows.filter((x) => x[0] === "5800" && x[8] === "2026-08").reduce((a, x) => a + Number(x[2]), 0);
    let cut = krKg;
    const korea = rows.map((x, k) => {
      if (k === 0 || x[8] !== "2026-08") return x;
      if (x[0] === "5800") return [x[0], x[1], "0", ...x.slice(3)];
      if (x[0] === "-" && cut > 0) {
        const take = Math.min(cut, Number(x[2]));
        cut -= take;
        return [x[0], x[1], String(Number(x[2]) - take), ...x.slice(3)];
      }
      return x;
    });
    const r2 = await run(store, fakeWeb({ ...routes(true), [censusHs10Url(2026, KEY)]: ok(JSON.stringify(korea)) }), { jpYears: [], eu: false });
    expect(r2.sources[0].status).toBe("partial");
    expect(r2.sources[0].note).toContain("2026: no weight for Korea in 2026-08 — the HS10 answer gives it 0 kg against a value");
    expect(store.obs.get("census|US|5800|2026-08")!.kg).toBeNull();
    expect(store.obs.get("census|US|-|2026-08")!.kg).toBeGreaterThan(0);
  });

  it("US: an HS10 answer in which no month passes is a changed answer, not twelve bad months — layout_changed, and every row keeps its stored weight", async () => {
    const store = kgStore(true);
    await run(store, fakeWeb(routes(true)), { jpYears: [], eu: false });
    const before = new Map([...store.obs.entries()].map(([k, o]) => [k, o.kg]));
    const rows = JSON.parse(readImportFixture(censusHs10FixtureName(2026))) as string[][];
    for (const bent of [
      // Every month at 0 kg, as before 2020.
      rows.map((r, k) => (k > 0 ? [r[0], r[1], "0", ...r.slice(3)] : r)),
      // Every month's CIF values off the HS4 values.
      rows.map((r, k) => (k > 0 && r[0] === "5800" && r[1] !== "0" ? [r[0], String(Number(r[1]) + 500_000), ...r.slice(2)] : r)),
    ]) {
      const r = await run(store, fakeWeb({ ...routes(true), [censusHs10Url(2026, KEY)]: ok(JSON.stringify(bent)) }), { jpYears: [], eu: false });
      expect(r.sources[0].status).toBe("layout_changed");
      expect(r.sources[0].note).toMatch(/2026 weight: no month of the HS10 answer passes \(2026-01, .*2026-08: .*\) — each row keeps its stored weight/);
      // 2025, read whole, is named; 2026 is read again next run.
      expect(r.sources[0].files).toEqual(["census:2025@2025-12"]);
      for (const [k, kg] of before) expect(store.obs.get(k)!.kg, k).toBe(kg);
    }
  });

  it("US: once the run has used its budget for US calls (the cron's 200 s), no further HS10 call — the year's values are written with the stored weight, and it is read again next run", async () => {
    const store = kgStore(true);
    await run(store, fakeWeb(routes(true)), { jpYears: [], eu: false });
    const kgAug = store.obs.get("census|US|5800|2026-08")!.kg;
    for (const k of [...store.obs.keys()]) if (k.endsWith("|2026-08")) store.obs.delete(k);
    // Each call takes 90 s: the 2026 HS4 call starts at 180 s, inside 200; its HS10 call would start at 270 s.
    let t = 0;
    const web = fakeWeb(routes(true));
    const slow = async (url: string) => {
      t += 90_000;
      return web.fetchText(url);
    };
    const r = await run(store, web, { jpYears: [], eu: false, fetchText: slow, clock: () => t, kgBudgetMs: 200_000 });
    expect(web.calls.map((c) => c.url)).toEqual([censusUrl(2025, KEY), censusHs10Url(2025, KEY), censusUrl(2026, KEY)]);
    expect(r.sources[0].status).toBe("partial");
    expect(r.sources[0].note).toContain("2026 weight: not asked — the run had used 270 s, past its 200 s for US calls");
    expect(r.sources[0].files).toEqual(["census:2025@2025-12"]);
    // Aug 2026's values are banked, with no weight yet (none was stored); the next run reads the year again.
    expect(store.obs.get("census|US|5800|2026-08")).toMatchObject({ value: 222_774_111 });
    expect(store.obs.get("census|US|5800|2026-08")!.kg ?? null).toBeNull();
    const again = await run(store, fakeWeb(routes(true)), { jpYears: [], eu: false });
    expect(again.sources[0].status).toBe("ok");
    expect(store.obs.get("census|US|5800|2026-08")!.kg).toBe(kgAug);
    // Without a budget (the backfill), every call is made, however long the run.
    t = 0;
    const web2 = fakeWeb(routes(true));
    await run(kgStore(true), web2, { jpYears: [], eu: false, fetchText: async (url: string) => ((t += 120_000), web2.fetchText(url)), clock: () => t });
    expect(web2.calls.map((c) => c.url)).toEqual([censusUrl(2025, KEY), censusHs10Url(2025, KEY), censusUrl(2026, KEY), censusHs10Url(2026, KEY)]);
  });

  it("US: past the budget no HS4 call starts either — one that timed out would end past the cron's 300 s — so the US stops there, and the year is read next run", async () => {
    const store = kgStore(true);
    // Each call takes 120 s: the 2025 HS10 call starts at 120 s, inside 200, and ends at 240 s; the 2026 HS4 call is not made.
    let t = 0;
    const web = fakeWeb(routes(true));
    const r = await run(store, web, { jpYears: [], eu: false, fetchText: async (url: string) => ((t += 120_000), web.fetchText(url)), clock: () => t, kgBudgetMs: 200_000 });
    expect(web.calls.map((c) => c.url)).toEqual([censusUrl(2025, KEY), censusHs10Url(2025, KEY)]);
    expect(r.sources[0].status).toBe("partial");
    expect(r.sources[0].note).toContain("2026: not asked — the run had used 240 s, past its 200 s for US calls — stopped");
    expect(r.sources[0].files).toEqual(["census:2025@2025-12"]);
    expect([...store.obs.values()].some((o) => o.source === "census" && o.period.startsWith("2026"))).toBe(false);
    // Without weight (before the SQL) the run is what it was: no budget on the HS4 calls.
    t = 0;
    const web2 = fakeWeb(routes(false));
    await run(kgStore(false), web2, { jpYears: [], eu: false, fetchText: async (url: string) => ((t += 120_000), web2.fetchText(url)), clock: () => t, kgBudgetMs: 200_000 });
    expect(web2.calls.map((c) => c.url)).toEqual([censusUrl(2025, KEY), censusUrl(2026, KEY)]);
  });

  it("EU-27: a month whose weights no longer add up to EXT_EU27_2020's is written with no weight and its values — partial, named — never refused whole", async () => {
    const dropKr = readImportFixture(COMEXT_QTY_FIXTURE)
      .split(/\r?\n/)
      .filter((l) => !/,KR,3304,1,QUANTITY_IN_100KG,2024-06,/.test(l))
      .join("\n");
    const store = kgStore(true);
    const r = await run(store, fakeWeb({ ...routes(true), [comextUrl(undefined, { kg: true })]: ok(dropKr) }), { jpYears: [], usYears: [] });
    expect(r.sources[0]).toMatchObject({ source: "comext", status: "partial", newestPeriod: "2026-07" });
    expect(r.sources[0].note).toContain("no weight for 2024-06 — the partners' weights do not add up to EXT_EU27_2020's");
    const eu = [...store.obs.values()].filter((o) => o.source === "comext");
    expect(eu.filter((o) => o.period === "2024-06").every((o) => o.kg === null)).toBe(true);
    expect(eu.find((o) => o.partner === "KR" && o.period === "2024-06")!.value).toBeGreaterThan(0);
    expect(eu.find((o) => o.partner === "KR" && o.period === "2024-07")!.kg).toBeGreaterThan(0);
  });

  it("US: no HS10 call for a year before 2020 — every month stored with no weight", async () => {
    const store = kgStore(true);
    const web = fakeWeb({ [censusUrl(2019, KEY)]: census(2019) });
    const r = await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2019], censusKey: KEY, now: NOW, fetchText: web.fetchText, sleep: web.sleep });
    expect(web.calls.map((c) => c.url)).toEqual([censusUrl(2019, KEY)]);
    expect(r.sources[0].status).toBe("ok");
    expect([...store.obs.values()].every((o) => o.kg === null)).toBe(true);
  });

  it("the US weight alone (the backfill's --kg): the HS10 call only, checked against the stored values, which are not changed", async () => {
    const store = kgStore(false);
    const values = fakeWeb({ [censusUrl(2025, KEY)]: census(2025), [censusUrl(2026, KEY)]: census(2026) });
    await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2025, 2026], censusKey: KEY, now: NOW, fetchText: values.fetchText, sleep: values.sleep });
    const stored = new Map([...store.obs.entries()].map(([k, o]) => [k, o.value]));
    // Before the SQL: nothing to write weight into — not configured, and no call.
    const early = fakeWeb(routes(true));
    const r0 = await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2025, 2026], censusKey: KEY, now: NOW, usKgOnly: true, force: true, fetchText: early.fetchText, sleep: early.sleep });
    expect(early.calls).toEqual([]);
    expect(r0.sources[0]).toMatchObject({ status: "not_configured", note: expect.stringContaining("scripts/kbeauty-imports-koreas-share.sql") });
    store.column.on = true;
    const web = fakeWeb(routes(true));
    const r = await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2019, 2025, 2026], censusKey: KEY, now: NOW, usKgOnly: true, force: true, fetchText: web.fetchText, sleep: web.sleep });
    expect(web.calls.map((c) => c.url)).toEqual([censusHs10Url(2025, KEY), censusHs10Url(2026, KEY)]);
    expect(r.sources[0].status).toBe("ok");
    expect(r.toWrite).toBe(stored.size);
    for (const [k, o] of store.obs) {
      expect(o.value).toBe(stored.get(k));
      expect(typeof o.kg, k).toBe("number");
    }
    // A bad answer for one year never stops the later ones: the --kg backfill reads every year it is given.
    store.column.on = true;
    for (const k of [...store.obs.keys()]) store.obs.get(k)!.kg = null;
    const rows = JSON.parse(readImportFixture(censusHs10FixtureName(2025))) as string[][];
    const web2 = fakeWeb({ ...routes(true), [censusHs10Url(2025, KEY)]: ok(JSON.stringify(rows.filter((r) => !(r[0] === "5800" && r[8] === "2025-03")))) });
    const r2 = await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2025, 2026], censusKey: KEY, now: NOW, usKgOnly: true, force: true, fetchText: web2.fetchText, sleep: web2.sleep });
    expect(r2.sources[0].status).toBe("partial");
    expect([...store.obs.values()].filter((o) => o.period === "2025-03").every((o) => o.kg === null)).toBe(true);
    expect([...store.obs.values()].filter((o) => o.period !== "2025-03").every((o) => typeof o.kg === "number")).toBe(true);
    const web3 = fakeWeb({ ...routes(true), [censusHs10Url(2025, KEY)]: ok("<html>gone</html>") });
    const r3 = await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2025, 2026], censusKey: KEY, now: NOW, usKgOnly: true, force: true, fetchText: web3.fetchText, sleep: web3.sleep });
    expect(web3.calls.map((c) => c.url)).toEqual([censusHs10Url(2025, KEY), censusHs10Url(2026, KEY)]);
    expect(r3.sources[0]).toMatchObject({ status: "layout_changed", files: ["census:2026@2026-08"] });
  });

  it("the US weight alone reads a final year whose values are already stored, without --force: the year's tag says its values were read, not its weight", async () => {
    const store = kgStore(true);
    const values = fakeWeb({ [censusUrl(2025, KEY)]: census(2025), [censusUrl(2026, KEY)]: census(2026) });
    await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2025, 2026], censusKey: KEY, now: NOW, kg: false, fetchText: values.fetchText, sleep: values.sleep });
    const later = new Date("2030-01-15T00:00:00Z");
    expect(censusYearFinal(2025, later)).toBe(true);
    // A value run skips it as final and stored …
    const plain = fakeWeb(routes(true));
    const r0 = await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2025], censusKey: KEY, now: later, fetchText: plain.fetchText, sleep: plain.sleep });
    expect(plain.calls).toEqual([]);
    expect(r0.sources[0].note).toContain("2025: final, already stored");
    // … a weight-only run does not.
    const web = fakeWeb(routes(true));
    const r = await runImportRefresh({ store, jpYears: [], eu: false, usYears: [2025], censusKey: KEY, now: later, usKgOnly: true, fetchText: web.fetchText, sleep: web.sleep });
    expect(web.calls.map((c) => c.url)).toEqual([censusHs10Url(2025, KEY)]);
    expect(r.sources[0].status).toBe("ok");
    expect([...store.obs.values()].filter((o) => o.period.startsWith("2025")).every((o) => typeof o.kg === "number")).toBe(true);
  });
});

describe("planImportWrites — with weight", () => {
  const base = { source: "census" as const, reporter: "US" as const, hs: "3304" as const, currency: "USD" as const };
  it("writes a key whose weight differs — null against a number included — keeps the stored weight where none is given only beside the value it was checked with, and weighs a dropped origin's zero by its month", () => {
    const plan = planImportWrites(
      base,
      [
        { partner: "5800", period: "2026-01", value: 10, kg: 2 },
        { partner: "4279", period: "2026-01", value: 7, kg: 1 },
        { partner: "1220", period: "2026-01", value: 5, kg: 3 },
        { partner: "5700", period: "2026-02", value: 4 },
        { partner: "5800", period: "2026-02", value: 6 },
      ],
      ["2026-01", "2026-02"],
      [
        { partner: "5800", period: "2026-01", value: 10, kg: 2 },
        { partner: "4279", period: "2026-01", value: 7, kg: null },
        { partner: "1220", period: "2026-01", value: 5 },
        { partner: "5700", period: "2026-02", value: 3, kg: 9 },
        { partner: "5800", period: "2026-02", value: 6, kg: 4 },
        { partner: "4120", period: "2026-01", value: 2, kg: 1 },
        { partner: "4120", period: "2026-02", value: 2, kg: 1 },
      ],
      { kg: true },
    );
    // 5800 in Feb: no weight given, its value as stored — its stored weight stands, unchanged.
    expect(plan.unchanged).toBe(2);
    // 5700 in Feb: no weight given and a new value — written with none, never beside the 9 kg checked against its old 3.
    expect(plan.rows.map((r) => [r.partner, r.period, r.value, r.kg])).toEqual([
      ["1220", "2026-01", 5, 3],
      ["4120", "2026-01", 0, 0],
      ["4279", "2026-01", 7, 1],
      ["4120", "2026-02", 0, null],
      ["5700", "2026-02", 4, null],
    ]);
    // Without weight: no row carries the field at all — PostgREST would refuse it before the SQL.
    const plain = planImportWrites(base, [{ partner: "5800", period: "2026-01", value: 11, kg: 2 }], ["2026-01"], [{ partner: "4120", period: "2026-01", value: 2 }]);
    expect(plain.rows.some((r) => "kg" in r)).toBe(false);
    expect(yearsStatus(["skipped", "kg_partial" as never])).toBe("partial");
    // An HS10 layout change is red whatever the other years did.
    for (const others of [["ok"], ["skipped"], ["ok", "throttled"], ["refused"], ["ok", "kg_partial"]] as const)
      expect(yearsStatus([...others, "kg_layout_changed"] as never), others.join()).toBe("layout_changed");
  });
});
