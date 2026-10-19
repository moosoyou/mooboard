import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { IMPORTS_CACHE_CONTROL, IMPORTS_EMPTY_CACHE_CONTROL } from "../cachePolicy";
import { COMEXT_FIXTURE, censusFixtureName, importFixtureRows, nfdhFixtureQuarters, readImportFixture } from "../fixtures/importFixture";
import type { ImportObsRow, ImportRunRow } from "../importRefresh";
import { AU_QUARTERS_SHIPPED } from "../importRules";
import { IMPORT_FIXTURE_BANNER, IMPORT_US_FIXTURE_BANNER } from "../importShare";
import { fromWire } from "../importWire";

/**
 * The import-share routes: the read route (/api/kbeauty/imports) and the cron
 * (/api/cron/kbeauty-imports), with the store and the refresh mocked — and the
 * cron's promise that, before the SQL has been run, it calls no source at all.
 */
const store = vi.hoisted(() => ({
  readAllImportObs: vi.fn(),
  readImportQtrs: vi.fn(),
  importTablesReady: vi.fn(),
  importStoreNotProvisioned: (m: string) => /not configured|not provisioned|does not exist|schema cache|42P01/i.test(m),
  supabaseImportStore: {} as Record<string, unknown>,
}));
vi.mock("@/lib/kbeauty/importStore.supabase", () => store);
const refresh = vi.hoisted(() => ({ runImportRefresh: vi.fn(), scheduledJpYears: () => [2026], scheduledUsYears: () => [2026], KG_CALL_BUDGET_MS: 190_000 }));
vi.mock("@/lib/kbeauty/importRefresh", () => refresh);

const ENV = { ...process.env };
const realFetch = globalThis.fetch;
beforeEach(() => {
  for (const f of [store.readAllImportObs, store.readImportQtrs, store.importTablesReady, refresh.runImportRefresh]) f.mockReset();
  store.readImportQtrs.mockResolvedValue(nfdhFixtureQuarters());
  for (const k of Object.keys(store.supabaseImportStore)) delete store.supabaseImportStore[k];
  delete process.env.KB_IMPORTS_FIXTURE;
  delete process.env.KB_IMPORTS_US_FIXTURE;
  delete process.env.CENSUS_API_KEY;
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  process.env.CRON_SECRET = "s3cret";
});
afterEach(() => {
  process.env = { ...ENV };
  globalThis.fetch = realFetch;
});

const read = () => import("@/app/api/kbeauty/imports/route").then((m) => m.GET());
/**
 * The read route as it will be once Australia's quarterly history is shown (importRules.AU_QUARTERS_SHIPPED on): the same
 * route, loaded afresh with the switch turned on, so the path the switch keeps is tested as well as the one it takes.
 */
async function readWithQuarters(): Promise<Response> {
  vi.resetModules();
  vi.doMock("@/lib/kbeauty/importRules", async (orig) => ({ ...(await orig<typeof import("@/lib/kbeauty/importRules")>()), AU_QUARTERS_SHIPPED: true }));
  try {
    return await (await import("@/app/api/kbeauty/imports/route")).GET();
  } finally {
    vi.doUnmock("@/lib/kbeauty/importRules");
    vi.resetModules();
  }
}
const cron = (auth = "Bearer s3cret", qs = "") =>
  import("@/app/api/cron/kbeauty-imports/route").then((m) =>
    m.GET(new NextRequest(`http://localhost/api/cron/kbeauty-imports${qs}`, { headers: auth ? { authorization: auth } : {} })),
  );
const uncached = (res: Response) => expect(res.headers.get("cache-control") ?? "").not.toMatch(/s-maxage|max-age|public/);

describe("read route", () => {
  it("folds the banked rows and caches an answer with markets for six hours", async () => {
    store.readAllImportObs.mockResolvedValue(importFixtureRows());
    store.readImportQtrs.mockResolvedValue(nfdhFixtureQuarters());
    const res = await read();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.source).toBe("banked");
    expect(body.provisioned).toBe(true);
    expect(body.banner).toBeUndefined();
    // On the wire (importWire): Japan, the EU-27 and the US in `markets`, the field main's page code since step 1 maps through its
    // own list of markets; Australia apart, in `addedMarkets`, which that code never reads. The page joins them back in order.
    expect(body.markets.map((m: { reporter: string }) => m.reporter)).toEqual(["JP", "EU27", "US"]);
    expect(body.addedMarkets.map((m: { reporter: string }) => m.reporter)).toEqual(["AU"]);
    expect(fromWire(body).markets.map((m) => m.reporter)).toEqual(["JP", "EU27", "US", "AU"]);
    // Its quarterly history is not shown (importRules.AU_QUARTERS_SHIPPED off: five quarters fail the ABS total check), so the
    // route never reads kb_import_qtr: Australia's block stands on its months, its calendar years from the first whole one.
    expect(AU_QUARTERS_SHIPPED).toBe(false);
    expect(store.readImportQtrs).not.toHaveBeenCalled();
    const au = body.addedMarkets[0] as { years: { label: string }[]; prior: { label: string } };
    expect(au.years.map((y) => y.label)).toEqual(["2024", "2025"]);
    expect(au.prior.label).toBe("12 months to Apr 2025");
    expect(res.headers.get("cache-control")).toBe(IMPORTS_CACHE_CONTROL);
    // So a quarters table that is empty or failing changes nothing: every block, cached as ever.
    store.readImportQtrs.mockRejectedValue(new Error("Could not find the table 'public.kb_import_qtr' in the schema cache"));
    const failing = await read();
    expect(fromWire(await failing.json()).markets.map((m) => m.reporter)).toEqual(["JP", "EU27", "US", "AU"]);
    expect(failing.headers.get("cache-control")).toBe(IMPORTS_CACHE_CONTROL);
  });

  it("once the quarterly history is shown (AU_QUARTERS_SHIPPED on): its quarters reach Australia's calendar years, and without them Australia's block alone is left out", async () => {
    store.readAllImportObs.mockResolvedValue(importFixtureRows());
    store.readImportQtrs.mockResolvedValue(nfdhFixtureQuarters());
    const res = await readWithQuarters();
    const body = await res.json();
    // Australia's stored quarters reach its calendar years (2019, from the quarterly fixture), never a window.
    const au = body.addedMarkets[0] as { years: { label: string }[]; prior: { label: string } };
    expect(au.years.map((y) => y.label)).toEqual(["2019", "2024", "2025"]);
    expect(au.prior.label).toBe("12 months to Apr 2025");
    expect(res.headers.get("cache-control")).toBe(IMPORTS_CACHE_CONTROL);
    // Australian months with no quarter beside them (kb_import_qtr empty — the monthly cron ran before the quarterly backfill):
    // Australia's block alone is left out, never drawn with a long run that silently starts later — and briefly cached.
    store.readImportQtrs.mockResolvedValue([]);
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const bareRes = await readWithQuarters();
    const bare = await bareRes.json();
    expect(bare.markets.map((m: { reporter: string }) => m.reporter)).toEqual(["JP", "EU27", "US"]);
    expect(bare.addedMarkets).toBeUndefined();
    expect(bareRes.headers.get("cache-control")).toBe(IMPORTS_EMPTY_CACHE_CONTROL);
    expect(err).toHaveBeenCalled();
    // With no Australian month stored, an empty or failed quarters read changes nothing: the other blocks, cached as ever.
    store.readAllImportObs.mockResolvedValue(importFixtureRows().filter((r) => r.reporter !== "AU"));
    store.readImportQtrs.mockRejectedValue(new Error("Could not find the table 'public.kb_import_qtr' in the schema cache"));
    const noAu = await readWithQuarters();
    expect((await noAu.json()).markets.map((m: { reporter: string }) => m.reporter)).toEqual(["JP", "EU27", "US"]);
    expect(noAu.headers.get("cache-control")).toBe(IMPORTS_CACHE_CONTROL);
    err.mockRestore();
  });

  it("before scripts/kbeauty-imports-koreas-share.sql (a bank with no weight): 200, every block, cached as ever — and no Value and weight row", async () => {
    const withKg = await (async () => {
      store.readAllImportObs.mockResolvedValue(importFixtureRows());
      return (await read()).json();
    })();
    store.readAllImportObs.mockResolvedValue(importFixtureRows().map(({ kg: _kg, ...r }) => r));
    const res = await read();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(IMPORTS_CACHE_CONTROL);
    const body = await res.json();
    expect(body.provisioned).toBe(true);
    expect(fromWire(body).markets.map((m) => [m.reporter, m.weight])).toEqual([
      ["JP", null],
      ["EU27", null],
      ["US", null],
      ["AU", null],
    ]);
    // Every value figure, rank and sentence as with weight — but the US source line, which names growth rates only beside row C.
    const strip = (x: unknown) => JSON.parse(JSON.stringify(x, (k, v) => (k === "weight" || k === "generatedAt" ? undefined : k === "notice" ? v.replace("CIF value and in kilograms; shares and growth rates computed", "CIF value; shares computed") : v)));
    expect(strip(body)).toEqual(strip(withKg));
    expect(body.markets[2].notice).toMatch(/; shares computed by Mooboard\. /);
    expect(withKg.markets[2].notice).toMatch(/; shares and growth rates computed by Mooboard\. /);
    // Every block but Australia's, whose weight is never read.
    expect(fromWire(withKg).markets.map((m) => [m.reporter, Boolean(m.weight)])).toEqual([
      ["JP", true],
      ["EU27", true],
      ["US", true],
      ["AU", false],
    ]);
  });

  describe("the US preview (KB_IMPORTS_US_FIXTURE=1, never on Vercel)", () => {
    const jpEu = () => importFixtureRows().filter((r) => r.reporter === "JP" || r.reporter === "EU27");

    it("adds the captured US answers to the stored Japan and EU-27 rows while no US row is stored — banner, uncached", async () => {
      process.env.KB_IMPORTS_US_FIXTURE = "1";
      store.readAllImportObs.mockResolvedValue(jpEu());
      const res = await read();
      const body = await res.json();
      expect(body.markets.map((m: { reporter: string }) => m.reporter)).toEqual(["JP", "EU27", "US"]);
      expect(body.source).toBe("banked");
      expect(body.banner).toBe(IMPORT_US_FIXTURE_BANNER);
      expect(res.headers.get("cache-control")).toBe("no-store");
    });

    it("is ignored on Vercel, and once a US row is stored", async () => {
      process.env.KB_IMPORTS_US_FIXTURE = "1";
      process.env.VERCEL = "1";
      store.readAllImportObs.mockResolvedValue(jpEu());
      const onVercel = await (await read()).json();
      expect(onVercel.markets.map((m: { reporter: string }) => m.reporter)).toEqual(["JP", "EU27"]);
      expect(onVercel.banner).toBeUndefined();
      delete process.env.VERCEL;
      store.readAllImportObs.mockResolvedValue(importFixtureRows());
      const stored = await read();
      expect((await stored.json()).banner).toBeUndefined();
      expect(stored.headers.get("cache-control")).toBe(IMPORTS_CACHE_CONTROL);
    });

    it("without the flag, a store with no US row simply has no US block", async () => {
      store.readAllImportObs.mockResolvedValue(jpEu());
      const body = await (await read()).json();
      expect(body.markets.map((m: { reporter: string }) => m.reporter)).toEqual(["JP", "EU27"]);
    });
  });

  it("answers 200 with no markets — briefly cached, and never the fixture — while the tables do not exist", async () => {
    store.readAllImportObs.mockRejectedValue(new Error('kb_import_obs read failed: relation "public.kb_import_obs" does not exist — import tables not provisioned'));
    const res = await read();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.provisioned).toBe(false);
    expect(body.markets).toEqual([]);
    expect(body.source).toBe("banked");
    expect(res.headers.get("cache-control")).toBe(IMPORTS_EMPTY_CACHE_CONTROL);
  });

  it("once the quarterly history is shown, leaves out Australia's block alone when its quarters cannot be read — Japan, the EU-27 and the US still served, briefly cached", async () => {
    store.readAllImportObs.mockResolvedValue(importFixtureRows());
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    // A refusal, and a transient schema-cache answer (PostgREST's PGRST002), alike: never read as "no quarters".
    for (const message of [
      "kb_import_qtr read failed: permission denied for table kb_import_qtr",
      "Could not query the database for the schema cache. Retrying.",
    ]) {
      store.readImportQtrs.mockRejectedValue(new Error(message));
      const res = await readWithQuarters();
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.markets.map((m: { reporter: string }) => m.reporter)).toEqual(["JP", "EU27", "US"]);
      expect(res.headers.get("cache-control")).toBe(IMPORTS_EMPTY_CACHE_CONTROL);
    }
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it("answers an uncached 500 when the store is down", async () => {
    store.readAllImportObs.mockRejectedValue(new Error("kb_import_obs read failed: connection reset"));
    const res = await read();
    expect(res.status).toBe(500);
    uncached(res);
    expect((await res.json()).kind).toBe("failed");
  });

  it("serves the captured files, with their banner and no-store, only under the dev fixture flag", async () => {
    process.env.KB_IMPORTS_FIXTURE = "1";
    const res = await read();
    const body = await res.json();
    expect(body.source).toBe("fixture");
    expect(body.banner).toBe(IMPORT_FIXTURE_BANNER);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(store.readAllImportObs).not.toHaveBeenCalled();
    // Production never: the flag is ignored there, and the store is read.
    vi.stubEnv("NODE_ENV", "production");
    store.readAllImportObs.mockResolvedValue([]);
    const prod = await (await read()).json();
    vi.unstubAllEnvs();
    expect(prod.source).toBe("banked");
  });
});

describe("cron", () => {
  it("refuses without the cron secret", async () => {
    expect((await cron("")).status).toBe(401);
    expect((await cron("Bearer nope")).status).toBe(401);
  });

  it("answers 200 'not_configured' until the tables exist — and calls no source", async () => {
    const spy = vi.fn();
    globalThis.fetch = spy as unknown as typeof fetch;
    store.importTablesReady.mockResolvedValue(false);
    const res = await cron();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("not_configured");
    expect(body.ok).toBe(true);
    expect(refresh.runImportRefresh).not.toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
  });

  it("is a loud 500 when the store answers anything else", async () => {
    store.importTablesReady.mockRejectedValue(new Error("kb_import_runs probe failed: permission denied"));
    const res = await cron();
    expect(res.status).toBe(500);
    expect(refresh.runImportRefresh).not.toHaveBeenCalled();
  });

  it("runs both sources once the tables exist; 502 when neither could be read or a layout changed; 500 on a store failure", async () => {
    store.importTablesReady.mockResolvedValue(true);
    refresh.runImportRefresh.mockResolvedValue({ sources: [{ source: "estat", status: "ok" }, { source: "comext", status: "up_to_date" }], calls: 3, upserted: 5, dry: false });
    let res = await cron();
    expect(res.status).toBe(200);
    expect(refresh.runImportRefresh.mock.calls[0][0]).toMatchObject({ jpYears: [2026], eu: true, usYears: [2026], dry: false });
    // No HS10 call once the run has used 190 s of its 300: a slow run still ends inside maxDuration, with time for its writes.
    expect(refresh.runImportRefresh.mock.calls[0][0].kgBudgetMs).toBe(190_000);
    // No key in the environment: the refresh is told so, and leaves the US not_configured.
    expect(refresh.runImportRefresh.mock.calls[0][0].censusKey).toBeUndefined();
    process.env.CENSUS_API_KEY = "k3y";
    await cron();
    expect(refresh.runImportRefresh.mock.calls.at(-1)![0].censusKey).toBe("k3y");
    delete process.env.CENSUS_API_KEY;
    // A source that is not set up is neither read nor failed: Japan and the EU-27 read, the US not configured, is a 200.
    refresh.runImportRefresh.mockResolvedValue({ sources: [{ source: "estat", status: "ok" }, { source: "comext", status: "ok" }, { source: "census", status: "not_configured" }], calls: 2, upserted: 0, dry: false });
    res = await cron();
    expect(res.status).toBe(200);
    // …and Japan and the EU-27 both unreachable is still a 502, whatever the US.
    refresh.runImportRefresh.mockResolvedValue({ sources: [{ source: "estat", status: "error" }, { source: "comext", status: "throttled" }, { source: "census", status: "not_configured" }], calls: 2, upserted: 0, dry: false });
    res = await cron();
    expect(res.status).toBe(502);
    refresh.runImportRefresh.mockResolvedValue({ sources: [{ source: "estat", status: "ok" }, { source: "comext", status: "up_to_date" }], calls: 3, upserted: 5, dry: false });
    refresh.runImportRefresh.mockResolvedValue({ sources: [{ source: "estat", status: "throttled" }, { source: "comext", status: "error" }], calls: 2, upserted: 0, dry: false });
    res = await cron();
    expect(res.status).toBe(502);
    // A file the parser no longer knows: the bank is kept, and the cron goes red.
    refresh.runImportRefresh.mockResolvedValue({ sources: [{ source: "estat", status: "layout_changed" }, { source: "comext", status: "ok" }], calls: 3, upserted: 4, dry: false });
    res = await cron();
    expect(res.status).toBe(502);
    // A key or query the Census API refuses is lasting: red too, though Japan and the EU-27 were read — never a quietly stale US block.
    refresh.runImportRefresh.mockResolvedValue({ sources: [{ source: "estat", status: "ok" }, { source: "comext", status: "up_to_date" }, { source: "census", status: "refused" }], calls: 3, upserted: 4, dry: false });
    res = await cron();
    expect(res.status).toBe(502);
    // A passing US failure beside a good Japan and EU-27 stays green; its run row names it.
    refresh.runImportRefresh.mockResolvedValue({ sources: [{ source: "estat", status: "ok" }, { source: "comext", status: "up_to_date" }, { source: "census", status: "error" }], calls: 3, upserted: 4, dry: false });
    res = await cron();
    expect(res.status).toBe(200);
    refresh.runImportRefresh.mockResolvedValue({ sources: [], calls: 0, upserted: 0, dry: false, storeError: "kb_import_runs read failed" });
    res = await cron();
    expect(res.status).toBe(500);
    await cron("Bearer s3cret", "?dry=1");
    expect(refresh.runImportRefresh.mock.calls.at(-1)![0].dry).toBe(true);
  });

  it("runs Australia on its own (?source=nfdh): the monthly NFDH file only, no other source, the same status rules", async () => {
    store.importTablesReady.mockResolvedValue(true);
    refresh.runImportRefresh.mockResolvedValue({ sources: [{ source: "nfdh", status: "up_to_date" }], calls: 2, upserted: 0, dry: false });
    let res = await cron("Bearer s3cret", "?source=nfdh");
    expect(res.status).toBe(200);
    const opts = refresh.runImportRefresh.mock.calls[0][0];
    expect(opts).toMatchObject({ jpYears: [], eu: false, au: true, dry: false });
    expect(opts.usYears ?? []).toEqual([]);
    expect(opts.auQuarterly).toBeUndefined();
    // A layout the parser does not know is red, as for every source; so is a file that could not be read at all.
    refresh.runImportRefresh.mockResolvedValue({ sources: [{ source: "nfdh", status: "layout_changed" }], calls: 3, upserted: 0, dry: false });
    expect((await cron("Bearer s3cret", "?source=nfdh")).status).toBe(502);
    refresh.runImportRefresh.mockResolvedValue({ sources: [{ source: "nfdh", status: "error" }], calls: 1, upserted: 0, dry: false });
    expect((await cron("Bearer s3cret", "?source=nfdh")).status).toBe(502);
    // Before its SQL: not configured, never red.
    refresh.runImportRefresh.mockResolvedValue({ sources: [{ source: "nfdh", status: "not_configured" }], calls: 3, upserted: 0, dry: false });
    expect((await cron("Bearer s3cret", "?source=nfdh")).status).toBe(200);
    // The default run never reads Australia; an unknown source is refused before any call.
    await cron();
    expect(refresh.runImportRefresh.mock.calls.at(-1)![0].au).toBeUndefined();
    const calls = refresh.runImportRefresh.mock.calls.length;
    res = await cron("Bearer s3cret", "?source=census");
    expect(res.status).toBe(400);
    expect(refresh.runImportRefresh.mock.calls.length).toBe(calls);
    // Scheduled half an hour after the main run, on the same days.
    const crons = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../../vercel.json"), "utf8")).crons as { path: string; schedule: string }[];
    expect(crons.find((c) => c.path === "/api/cron/kbeauty-imports?source=nfdh")?.schedule).toBe("30 12 1,8,15,22 * *");
  });

  describe("a source that cannot be reached (the real refresh, the network stubbed)", () => {
    /** The real refresh against an in-memory store, through the route; `fetch` answers per host or throws. */
    async function runReal(byHost: Record<string, () => Promise<Response>>) {
      const real = await vi.importActual<typeof import("@/lib/kbeauty/importRefresh")>("@/lib/kbeauty/importRefresh");
      const runs: ImportRunRow[] = [];
      const obs: ImportObsRow[] = [];
      Object.assign(store.supabaseImportStore, {
        readMonths: async () => [],
        readRuns: async () => runs,
        upsertObs: async (rows: ImportObsRow[]) => void obs.push(...rows),
        putRun: async (r: ImportRunRow) => void runs.unshift(r),
      });
      store.importTablesReady.mockResolvedValue(true);
      refresh.runImportRefresh.mockImplementation(real.runImportRefresh);
      const hosts: string[] = [];
      globalThis.fetch = (async (url: string) => {
        const host = new URL(url).host;
        hosts.push(host);
        return byHost[host]();
      }) as unknown as typeof fetch;
      const res = await cron();
      return { res, body: await res.json(), runs, obs, hosts };
    }
    const reset = () => Promise.reject(new TypeError("fetch failed", { cause: Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" }) }));
    const timeout = () => Promise.reject(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
    const comext = () => Promise.resolve(new Response(readImportFixture(COMEXT_FIXTURE), { status: 200 }));
    const census2026 = () => Promise.resolve(new Response(readImportFixture(censusFixtureName(2026)), { status: 200 }));

    it("e-Stat reset: the EU-27 is still read and banked, both run rows are written, and the cron answers 200 JSON", async () => {
      const { res, body, runs, obs, hosts } = await runReal({ "www.e-stat.go.jp": reset, "ec.europa.eu": comext });
      expect(hosts).toEqual(["www.e-stat.go.jp", "ec.europa.eu"]);
      expect(res.status).toBe(200);
      expect(body.ok).toBe(true);
      expect(body.sources.map((x: { source: string; status: string }) => [x.source, x.status])).toEqual([
        ["estat", "error"],
        ["comext", "ok"],
        ["census", "not_configured"],
      ]);
      expect(body.sources[0].note).toContain("not reached (fetch failed (ECONNRESET))");
      expect(runs.map((r) => [r.source, r.status])).toEqual([
        ["comext", "ok"],
        ["estat", "error"],
      ]);
      expect(obs.length).toBeGreaterThan(0);
    });

    it("both unreachable: each failure recorded in its own run row, and a structured 502 — nothing new could be recorded", async () => {
      const { res, body, runs } = await runReal({ "www.e-stat.go.jp": timeout, "ec.europa.eu": reset });
      expect(res.status).toBe(502);
      expect(body.ok).toBe(false);
      expect(body.sources.map((x: { status: string }) => x.status)).toEqual(["error", "error", "not_configured"]);
      expect(runs).toHaveLength(2);
      expect(body.runsRecorded).toBe(2);
    });

    it("with the key, the US is read from the Census API after the EU-27, stored, and its run row written", async () => {
      process.env.CENSUS_API_KEY = "k3y";
      const { res, body, runs, obs, hosts } = await runReal({ "www.e-stat.go.jp": reset, "ec.europa.eu": comext, "api.census.gov": census2026 });
      expect(hosts).toEqual(["www.e-stat.go.jp", "ec.europa.eu", "api.census.gov"]);
      expect(res.status).toBe(200);
      expect(body.sources.map((x: { source: string; status: string }) => [x.source, x.status])).toEqual([
        ["estat", "error"],
        ["comext", "ok"],
        ["census", "ok"],
      ]);
      expect(runs.map((r) => r.source)).toEqual(["census", "comext", "estat"]);
      expect(obs.some((o) => o.reporter === "US" && o.currency === "USD")).toBe(true);
      expect(JSON.stringify(body)).not.toContain("k3y");
    });

    it("anything the refresh throws still answers JSON, never a bare 500", async () => {
      store.importTablesReady.mockResolvedValue(true);
      refresh.runImportRefresh.mockRejectedValue(new Error("boom"));
      const res = await cron();
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ ok: false, dry: false, status: "error", note: "boom" });
    });
  });

  it("tells a store that is not set up from a store that is down (the real matcher)", async () => {
    const real = await vi.importActual<typeof import("@/lib/kbeauty/importStore.supabase")>("@/lib/kbeauty/importStore.supabase");
    expect(real.importStoreNotProvisioned('relation "public.kb_import_obs" does not exist')).toBe(true);
    expect(real.importStoreNotProvisioned("Could not find the table 'public.kb_import_runs' in the schema cache")).toBe(true);
    expect(real.importStoreNotProvisioned("Supabase is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)")).toBe(true);
    expect(real.importStoreNotProvisioned("connection reset")).toBe(false);
    expect(real.importStoreNotProvisioned("permission denied for table kb_import_obs")).toBe(false);
  });

  it("is scheduled so a mid-month Comext release waits a week at most — with one run a week", () => {
    const crons = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../../vercel.json"), "utf8")).crons as { path: string; schedule: string }[];
    const schedule = crons.find((c) => c.path === "/api/cron/kbeauty-imports")!.schedule;
    const [min, hour, dom, mon, dow] = schedule.split(" ");
    expect([mon, dow]).toEqual(["*", "*"]);
    const days = dom.split(",").map(Number);
    const at = Number(hour) * 60 + Number(min);
    // Few requests: about one run a week, every run ~2 calls.
    expect(days.length).toBeLessThanOrEqual(4);
    // Comext's release lands mid-month (15 Sep 2026, 11:00); allow the 13th-21st, at any minute of the day.
    // The wait is to the first run after it — in the same month, or on the 1st of the next.
    const MIN_PER_DAY = 24 * 60;
    for (let day = 13; day <= 21; day++) {
      for (let t = 0; t < MIN_PER_DAY; t += 30) {
        const release = day * MIN_PER_DAY + t;
        const next = days.map((d) => d * MIN_PER_DAY + at).find((r) => r >= release) ?? (31 + 1) * MIN_PER_DAY + at;
        expect((next - release) / MIN_PER_DAY, `release on the ${day}th at ${t} min`).toBeLessThanOrEqual(7);
      }
    }
    // Japan's file lands near the end of the month: the 1st reads it.
    expect(days).toContain(1);
  });
});
