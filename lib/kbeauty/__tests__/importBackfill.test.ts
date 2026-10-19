import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { COMEXT_FIXTURE, NFDH_MONTHLY_FIXTURE, NFDH_MONTHLY_FIXTURE_FROM, NFDH_QUARTERLY_FIXTURE, censusFixtureName, censusFixtureRows, censusHs10FixtureName, nfdhFixtureQuarters, nfdhFixtureRows, readImportFixture } from "../fixtures/importFixture";
import { importBackfillFailed, overlayImportRows, overlayQtrRows, readOnlyImportStore, runImportBackfill } from "../importBackfill";
import { memoryZipHost } from "../importNfdh";
import type { FetchAnswer, ImportObsRow, ImportRefreshSummary, ImportRunRow, ImportStore } from "../importRefresh";
import type { ImportObs } from "../importShare";
import { NFDH_MONTHLY_ENTRY, NFDH_MONTHLY_URL, NFDH_QUARTERLY_ENTRY, NFDH_QUARTERLY_URL, censusHs10Url, censusUrl, comextUrl } from "../importSource";
import { absAnswerFor, absFetch } from "./absApi";
import { makeZip } from "./nfdhZip";

/**
 * The backfill's run (scripts/backfill-kb-imports.mjs is a shell around it):
 * --dry passes dry through, writes nothing, and says so in its summary.
 */

function spyStore(banked: ImportObs[] = []) {
  const runs: ImportRunRow[] = [];
  const store = {
    readMonths: vi.fn(async (q: { reporter: string; periods: string[] }) =>
      banked.filter((r) => r.reporter === q.reporter && q.periods.includes(r.period)).map((r) => ({ partner: r.partner, period: r.period, value: r.value })),
    ),
    readRuns: vi.fn(async () => runs),
    upsertObs: vi.fn(async (_rows: ImportObsRow[]) => {}),
    putRun: vi.fn(async (r: ImportRunRow) => void runs.unshift(r)),
  } satisfies ImportStore;
  return store;
}

const comextOnly = async (url: string): Promise<FetchAnswer> => (url === comextUrl() ? { status: 200, text: readImportFixture(COMEXT_FIXTURE) } : { status: 404, text: "" });
const run = (dry: boolean) => ({ dry, force: false, jpYears: [], eu: true, maxCalls: 60 });

describe("runImportBackfill", () => {
  it("--dry: the refresh runs dry — nothing written, and the summary says dry, 0 upserted, and what would be written", async () => {
    const banked: ImportObs[] = [{ reporter: "EU27", partner: "KR", period: "2021-01", value: 1 }];
    const store = spyStore(banked);
    const r = await runImportBackfill({ run: run(true), ready: true, store, readAll: async () => banked, fetchText: comextOnly, sleep: async () => {} });
    expect(r.summary.dry).toBe(true);
    expect(r.summary.upserted).toBe(0);
    expect(r.summary.sources.map((s) => [s.source, s.status, s.upserted])).toEqual([["comext", "ok", 0]]);
    expect(r.summary.toWrite).toBeGreaterThan(0);
    expect(r.summary.runsRecorded).toBe(0);
    expect(store.upsertObs).not.toHaveBeenCalled();
    expect(store.putRun).not.toHaveBeenCalled();
    // It still compared with the bank.
    expect(store.readMonths).toHaveBeenCalled();
    expect(r.closing).toBe(`DRY RUN — nothing was written. ${r.summary.toWrite.toLocaleString("en-US")} rows differ from the bank and would be written (EU-27 ${r.summary.toWrite.toLocaleString("en-US")}).`);
    // The bank as it would be: the banked row, replaced by the file's value for that key.
    const after = await r.bankAfter();
    const kr = after.filter((x) => x.partner === "KR" && x.period === "2021-01");
    expect(kr).toHaveLength(1);
    expect(kr[0].value).not.toBe(1);
    expect(after.length).toBeGreaterThanOrEqual(r.summary.toWrite);
  });

  it("--dry before the tables exist: compares with an empty bank and never touches the store", async () => {
    const store = spyStore();
    const readAll = vi.fn(async () => []);
    const r = await runImportBackfill({ run: run(true), ready: false, store, readAll, fetchText: comextOnly, sleep: async () => {} });
    expect(r.summary.dry).toBe(true);
    expect(r.summary.upserted).toBe(0);
    expect(r.closing).toMatch(/^DRY RUN — nothing was written\. [\d,]+ rows differ from the bank and would be written \(EU-27 [\d,]+\); the tables do not exist yet, so every row was compared with an empty bank\.$/);
    expect(Object.values(store).every((f) => f.mock.calls.length === 0)).toBe(true);
    expect((await r.bankAfter()).length).toBe(r.summary.toWrite);
    expect(readAll).not.toHaveBeenCalled();
  });

  it("a real run writes through and records its run row", async () => {
    const store = spyStore();
    const readAll = vi.fn(async () => []);
    const r = await runImportBackfill({ run: run(false), ready: true, store, readAll, fetchText: comextOnly, sleep: async () => {} });
    expect(r.summary.dry).toBe(false);
    expect(r.summary.upserted).toBe(r.summary.toWrite);
    expect(r.summary.upserted).toBeGreaterThan(0);
    expect(store.upsertObs).toHaveBeenCalled();
    expect(store.putRun).toHaveBeenCalledTimes(1);
    expect(r.closing).toMatch(/^[\d,]+ rows written \(EU-27 [\d,]+\); 1 run row recorded\.$/);
    expect(r.bankAfter).toBe(readAll);
  });

  it("the dry store reads but refuses every write", async () => {
    const base = spyStore([{ reporter: "JP", partner: "103", period: "2026-01", value: 5 }]);
    const ro = readOnlyImportStore(base);
    expect(await ro.readMonths({ source: "estat", reporter: "JP", periods: ["2026-01"] })).toEqual([{ partner: "103", period: "2026-01", value: 5 }]);
    await expect(ro.upsertObs([])).rejects.toThrow(/read-only/);
    await expect(ro.putRun({ source: "estat", status: "ok", newestPeriod: null, calls: 0, files: [], upserted: 0, note: null })).rejects.toThrow(/read-only/);
    expect(await readOnlyImportStore(null).readRuns()).toEqual([]);
    // The tag lookup reads through, as readRuns does; a base without it has banked nothing it can name.
    expect(await readOnlyImportStore({ ...base, fileBanked: async (s, t) => s === "nfdh" && t === "nfdh:imports.csv@2026-07-07/0000abcd" }).fileBanked!("nfdh", "nfdh:imports.csv@2026-07-07/0000abcd")).toBe(true);
    expect(await readOnlyImportStore(base).fileBanked!("nfdh", "nfdh:imports.csv@2026-07-07/0000abcd")).toBe(false);
  });

  it("overlays planned writes on the bank, a planned row replacing its key", () => {
    const banked: ImportObs[] = [
      { reporter: "JP", partner: "103", period: "2026-01", value: 5 },
      { reporter: "JP", partner: "210", period: "2026-01", value: 7 },
    ];
    const planned: ImportObsRow[] = [
      { source: "estat", reporter: "JP", partner: "103", hs: "3304", period: "2026-01", value: 6, currency: "JPY" },
      { source: "estat", reporter: "JP", partner: "105", hs: "3304", period: "2026-01", value: 2, currency: "JPY" },
    ];
    expect(overlayImportRows(banked, planned).map((r) => [r.partner, r.value])).toEqual([
      ["103", 6],
      ["210", 7],
      ["105", 2],
    ]);
  });

  it("--only us --dry: reads the Census API year by year, writes nothing, and says what the US would add", async () => {
    const KEY = "0123456789abcdef0123456789abcdef01234567";
    const store = spyStore();
    const fetchText = async (url: string): Promise<FetchAnswer> =>
      url === censusUrl(2025, KEY) ? { status: 200, text: readImportFixture(censusFixtureName(2025)) } : url === censusUrl(2026, KEY) ? { status: 200, text: readImportFixture(censusFixtureName(2026)) } : { status: 404, text: "" };
    const r = await runImportBackfill({ run: { dry: true, force: false, jpYears: [], eu: false, usYears: [2025, 2026], maxCalls: 60 }, ready: true, store, readAll: async () => [], censusKey: KEY, fetchText, sleep: async () => {} });
    expect(r.summary.sources.map((x) => [x.source, x.status, x.toWrite])).toEqual([["census", "ok", 1529]]);
    expect(r.closing).toBe("DRY RUN — nothing was written. 1,529 rows differ from the bank and would be written (US 1,529).");
    expect(store.upsertObs).not.toHaveBeenCalled();
    expect(store.putRun).not.toHaveBeenCalled();
    expect((await r.bankAfter()).filter((x) => x.reporter === "US")).toHaveLength(1529);
    // Without the key the US is not set up, and the closing line says why.
    const nokey = await runImportBackfill({ run: { dry: true, force: false, jpYears: [], eu: false, usYears: [2025], maxCalls: 60 }, ready: true, store, readAll: async () => [], fetchText, sleep: async () => {} });
    expect(nokey.closing).toBe("DRY RUN — nothing was written. 0 rows differ from the bank and would be written (US 0). US not set up: CENSUS_API_KEY is not set — no call made.");
  });

  it("exits 1 when the US is refused by the store with a key set, not when a plain run without a key skips it", () => {
    const KEY = "0123456789abcdef0123456789abcdef01234567";
    const summary = (...statuses: [string, string][]) =>
      ({ sources: statuses.map(([source, status]) => ({ source, status })) }) as unknown as ImportRefreshSummary;
    const jpEuOk: [string, string][] = [["estat", "ok"], ["comext", "up_to_date"]];
    // No key: the US skipped, no call made — Japan and the EU-27 banked, so the run succeeds.
    expect(importBackfillFailed(summary(...jpEuOk, ["census", "not_configured"]), { dry: false })).toBe(false);
    // A key, but the store refused the US rows (scripts/kbeauty-imports-us.sql not run): nothing of it stored.
    expect(importBackfillFailed(summary(...jpEuOk, ["census", "not_configured"]), { dry: false, censusKey: KEY })).toBe(true);
    // A dry run never fails on set-up.
    expect(importBackfillFailed(summary(...jpEuOk, ["census", "not_configured"]), { dry: true, censusKey: KEY })).toBe(false);
    // Lasting answers and errors fail it, key or not.
    for (const bad of ["error", "layout_changed", "refused"]) expect(importBackfillFailed(summary(...jpEuOk, ["census", bad]), { dry: false }), bad).toBe(true);
    expect(importBackfillFailed({ ...summary(...jpEuOk), storeError: "boom" } as ImportRefreshSummary, { dry: true })).toBe(true);
    expect(importBackfillFailed(summary(...jpEuOk, ["census", "throttled"]), { dry: false, censusKey: KEY })).toBe(false);
  });

  it("--only au --dry: both NFDH files read, nothing written; the months and the quarters each overlaid on their own table as it would be", async () => {
    const store = { ...spyStore(), readQuarters: vi.fn(async () => [{ partner: "RKOR", quarter: "2019-Q1", value: 1 }]), upsertQtr: vi.fn(async () => {}) } satisfies ImportStore;
    const zipHost = memoryZipHost({
      [NFDH_MONTHLY_URL]: makeZip([{ name: NFDH_MONTHLY_ENTRY, text: readImportFixture(NFDH_MONTHLY_FIXTURE) }]),
      [NFDH_QUARTERLY_URL]: makeZip([{ name: NFDH_QUARTERLY_ENTRY, text: readImportFixture(NFDH_QUARTERLY_FIXTURE) }]),
    });
    const r = await runImportBackfill({
      run: { dry: true, force: false, jpYears: [], eu: false, au: true, auQuarterly: true, maxCalls: 60 },
      ready: true,
      store,
      readAll: async () => [],
      readQtrs: async () => [{ reporter: "AU", partner: "RKOR", quarter: "2019-Q1", value: 1 }],
      zipHost,
      // The trimmed capture starts in Jan 2024, not the file's Jul 2020.
      nfdhMonthlyFrom: NFDH_MONTHLY_FIXTURE_FROM,
      // The ABS API's totals for the two files (the total check), from the files themselves.
      fetchText: absFetch(absAnswerFor({ monthly: readImportFixture(NFDH_MONTHLY_FIXTURE), quarterly: readImportFixture(NFDH_QUARTERLY_FIXTURE) })),
      sleep: async () => {},
    });
    const months = nfdhFixtureRows().length;
    const quarters = nfdhFixtureQuarters().length;
    expect(r.summary.sources.map((x) => [x.source, x.status, x.toWrite])).toEqual([["nfdh", "ok", months + quarters]]);
    expect(r.closing).toBe(`DRY RUN — nothing was written. ${(months + quarters).toLocaleString("en-US")} rows differ from the bank and would be written (Australia ${(months + quarters).toLocaleString("en-US")}).`);
    expect(store.upsertObs).not.toHaveBeenCalled();
    expect(store.upsertQtr).not.toHaveBeenCalled();
    expect(store.putRun).not.toHaveBeenCalled();
    expect(await r.bankAfter()).toHaveLength(months);
    const after = await r.qtrsAfter();
    expect(after).toHaveLength(quarters);
    expect(after.find((q) => q.partner === "RKOR" && q.quarter === "2019-Q1")!.value).not.toBe(1);
    // A store refusing Australia (its SQL not run) fails a real run; a dry one never fails on set-up.
    const summary = { sources: [{ source: "nfdh", status: "not_configured" }] } as unknown as ImportRefreshSummary;
    expect(importBackfillFailed(summary, { dry: false })).toBe(true);
    expect(importBackfillFailed(summary, { dry: true })).toBe(false);
    expect(overlayQtrRows([], [{ source: "nfdh", reporter: "AU", partner: "USA", hs: "3304", quarter: "2020-Q2", value: 3, currency: "AUD" }])).toEqual([{ reporter: "AU", partner: "USA", quarter: "2020-Q2", value: 3 }]);
  });

  it("the script runs through this module, so --dry reaches the refresh", () => {
    const script = fs.readFileSync(path.resolve(__dirname, "../../../scripts/backfill-kb-imports.mjs"), "utf8");
    expect(script).toContain('load("lib/kbeauty/importBackfill.ts")');
    expect(script).toMatch(/runImportBackfill\(\{\s*run: \{\s*dry: args\.dry,/);
    // No second way in: the script never calls the refresh itself.
    expect(script).not.toMatch(/runImportRefresh\(/);
    // Its exit code is this module's rule (importBackfillFailed), not a second one.
    expect(script).toContain("process.exit(m.backfill.importBackfillFailed(summary, { dry: args.dry, censusKey }) ? 1 : 0);");
    // One command loads the US once its SQL has run, documented in the header; the key goes to the run, never to the console.
    expect(script).toContain("npm run backfill:kb-imports -- --only us      the US, 2010 → this year");
    expect(script).toContain("scripts/kbeauty-imports-us.sql");
    expect(script).toMatch(/censusKey,\n\s*log: \(line\) => console\.log\(`\[\$\{new Date\(\)\.toISOString\(\)\.slice\(11, 19\)\}\] \$\{m\.source\.redactKey\(line, censusKey\)\}`\)/);
    expect(script).toContain("console.log(m.source.redactKey(JSON.stringify(summary, null, 2), censusKey));");
    expect(script).not.toMatch(/console\.(log|error)\([^)]*CENSUS_API_KEY\)/);
    // Australia's quarterly file by name only, or with the monthly one while its history is shown (importRules.AU_QUARTERS_SHIPPED);
    // --verify, --fixture and the closing headlines print Australia's block as the read route serves it.
    expect(script).toContain('auQuarterly: (!args.only || args.only === "au") && (args.part === "quarterly" || (args.part === undefined && m.rules.AU_QUARTERS_SHIPPED)),');
    expect(script).toContain("const shown = async (read) => (m.rules.AU_QUARTERS_SHIPPED ? read() : []);");
    expect(script.match(/await shown\(/g)).toHaveLength(3);
    // The header says what a plain run reads — Australia's monthly file, the quarterly one only by name — and its calls.
    expect(script).toContain('au: (!args.only || args.only === "au") && args.part !== "quarterly",');
    expect(script).toContain("then Australia's monthly file (Jul 2020 on)");
    expect(script).toContain("US 17, Australia 4 — 2 once its file is stored)");
    expect(script).not.toMatch(/both of Australia's files|Australia 7\)|two import files/);
  });
});

describe("runImportBackfill — weight", () => {
  const KEY = "0123456789abcdef0123456789abcdef01234567";
  /** A store holding the US values with no weight, whose kg column exists (`on`) or not yet. */
  function usStore(on: boolean) {
    const banked = censusFixtureRows().filter((r) => r.period >= "2025-01").map(({ kg: _kg, ...r }) => r);
    const store = {
      ...spyStore(banked),
      readMonths: vi.fn(async (q: { reporter: string; periods: string[]; kg?: boolean }) =>
        banked.filter((r) => r.reporter === q.reporter && q.periods.includes(r.period)).map((r) => ({ partner: r.partner, period: r.period, value: r.value, ...(q.kg && on ? { kg: null } : {}) })),
      ),
      kgStored: vi.fn(async () => on),
    } satisfies ImportStore;
    return { store, banked };
  }
  const fetchText = vi.fn(async (url: string): Promise<FetchAnswer> => {
    for (const y of [2025, 2026]) if (url === censusHs10Url(y, KEY)) return { status: 200, text: readImportFixture(censusHs10FixtureName(y)) };
    return { status: 404, text: "" };
  });
  const kgRun = (dry: boolean) => ({ dry, force: true, jpYears: [], eu: false, usYears: [2025, 2026], maxCalls: 60, kgOnly: true });

  it("--only us --kg --dry: the HS10 call alone, a year at a time — every stored US row would gain its weight, its value unchanged", async () => {
    const { store, banked } = usStore(true);
    fetchText.mockClear();
    const r = await runImportBackfill({ run: kgRun(true), ready: true, store, readAll: async () => banked, censusKey: KEY, fetchText, sleep: async () => {} });
    expect(fetchText.mock.calls.map(([u]) => u)).toEqual([censusHs10Url(2025, KEY), censusHs10Url(2026, KEY)]);
    expect(r.summary.sources.map((x) => [x.source, x.status, x.toWrite])).toEqual([["census", "ok", banked.length]]);
    expect(store.upsertObs).not.toHaveBeenCalled();
    const after = await r.bankAfter();
    expect(after.map((x) => x.value)).toEqual(banked.map((x) => x.value));
    expect(after.every((x) => typeof x.kg === "number")).toBe(true);
    expect(after.filter((x) => x.partner === "5800" && x.period.startsWith("2025-")).reduce((a, x) => a + x.kg!, 0)).toBe(70_080_202);
  });

  it("before the SQL: --kg makes no call, says why, and fails the real run; a plain run says weight was not read", async () => {
    const { store, banked } = usStore(false);
    fetchText.mockClear();
    const r = await runImportBackfill({ run: kgRun(false), ready: true, store, readAll: async () => banked, censusKey: KEY, fetchText, sleep: async () => {} });
    expect(fetchText).not.toHaveBeenCalled();
    expect(r.summary.sources[0]).toMatchObject({ status: "not_configured", note: expect.stringContaining("scripts/kbeauty-imports-koreas-share.sql") });
    expect(importBackfillFailed(r.summary, { dry: false, censusKey: KEY })).toBe(true);
    expect(r.closing).toContain("Weight not read: kb_import_obs has no kg column yet — run scripts/kbeauty-imports-koreas-share.sql.");
  });

  it("overlays a planned row's weight with its value; a plan made before the SQL carries none", () => {
    const banked: ImportObs[] = [{ reporter: "US", partner: "5800", period: "2026-01", value: 5, kg: 2 }];
    const planned: ImportObsRow[] = [
      { source: "census", reporter: "US", partner: "5800", hs: "3304", period: "2026-01", value: 6, currency: "USD", kg: 3 },
      { source: "census", reporter: "US", partner: "5700", hs: "3304", period: "2026-01", value: 1, currency: "USD" },
    ];
    expect(overlayImportRows(banked, planned)).toEqual([
      { reporter: "US", partner: "5800", period: "2026-01", value: 6, kg: 3 },
      { reporter: "US", partner: "5700", period: "2026-01", value: 1 },
    ]);
  });
});
