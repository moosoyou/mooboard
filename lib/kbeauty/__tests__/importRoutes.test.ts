import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { IMPORTS_CACHE_CONTROL, IMPORTS_EMPTY_CACHE_CONTROL } from "../cachePolicy";
import { importFixtureRows } from "../fixtures/importFixture";
import { IMPORT_FIXTURE_BANNER } from "../importShare";

/**
 * The import-share routes: the read route (/api/kbeauty/imports) and the cron
 * (/api/cron/kbeauty-imports), with the store and the refresh mocked — and the
 * cron's promise that, before the SQL has been run, it calls no source at all.
 */
const store = vi.hoisted(() => ({
  readAllImportObs: vi.fn(),
  importTablesReady: vi.fn(),
  importStoreNotProvisioned: (m: string) => /not configured|not provisioned|does not exist|schema cache|42P01/i.test(m),
  supabaseImportStore: {},
}));
vi.mock("@/lib/kbeauty/importStore.supabase", () => store);
const refresh = vi.hoisted(() => ({ runImportRefresh: vi.fn(), scheduledJpYears: () => [2026] }));
vi.mock("@/lib/kbeauty/importRefresh", () => refresh);

const ENV = { ...process.env };
const realFetch = globalThis.fetch;
beforeEach(() => {
  for (const f of [store.readAllImportObs, store.importTablesReady, refresh.runImportRefresh]) f.mockReset();
  delete process.env.KB_IMPORTS_FIXTURE;
  process.env.CRON_SECRET = "s3cret";
});
afterEach(() => {
  process.env = { ...ENV };
  globalThis.fetch = realFetch;
});

const read = () => import("@/app/api/kbeauty/imports/route").then((m) => m.GET());
const cron = (auth = "Bearer s3cret", qs = "") =>
  import("@/app/api/cron/kbeauty-imports/route").then((m) =>
    m.GET(new NextRequest(`http://localhost/api/cron/kbeauty-imports${qs}`, { headers: auth ? { authorization: auth } : {} })),
  );
const uncached = (res: Response) => expect(res.headers.get("cache-control") ?? "").not.toMatch(/s-maxage|max-age|public/);

describe("read route", () => {
  it("folds the banked rows and caches an answer with markets for six hours", async () => {
    store.readAllImportObs.mockResolvedValue(importFixtureRows());
    const res = await read();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.source).toBe("banked");
    expect(body.provisioned).toBe(true);
    expect(body.banner).toBeUndefined();
    expect(body.markets.map((m: { reporter: string }) => m.reporter)).toEqual(["JP", "EU27"]);
    expect(res.headers.get("cache-control")).toBe(IMPORTS_CACHE_CONTROL);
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
    expect(refresh.runImportRefresh.mock.calls[0][0]).toMatchObject({ jpYears: [2026], eu: true, dry: false });
    refresh.runImportRefresh.mockResolvedValue({ sources: [{ source: "estat", status: "throttled" }, { source: "comext", status: "error" }], calls: 2, upserted: 0, dry: false });
    res = await cron();
    expect(res.status).toBe(502);
    // A file the parser no longer knows: the bank is kept, and the cron goes red.
    refresh.runImportRefresh.mockResolvedValue({ sources: [{ source: "estat", status: "layout_changed" }, { source: "comext", status: "ok" }], calls: 3, upserted: 4, dry: false });
    res = await cron();
    expect(res.status).toBe(502);
    refresh.runImportRefresh.mockResolvedValue({ sources: [], calls: 0, upserted: 0, dry: false, storeError: "kb_import_runs read failed" });
    res = await cron();
    expect(res.status).toBe(500);
    await cron("Bearer s3cret", "?dry=1");
    expect(refresh.runImportRefresh.mock.calls.at(-1)![0].dry).toBe(true);
  });

  it("tells a store that is not set up from a store that is down (the real matcher)", async () => {
    const real = await vi.importActual<typeof import("@/lib/kbeauty/importStore.supabase")>("@/lib/kbeauty/importStore.supabase");
    expect(real.importStoreNotProvisioned('relation "public.kb_import_obs" does not exist')).toBe(true);
    expect(real.importStoreNotProvisioned("Could not find the table 'public.kb_import_runs' in the schema cache")).toBe(true);
    expect(real.importStoreNotProvisioned("Supabase is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)")).toBe(true);
    expect(real.importStoreNotProvisioned("connection reset")).toBe(false);
    expect(real.importStoreNotProvisioned("permission denied for table kb_import_obs")).toBe(false);
  });

  it("is scheduled weekly from the 1st to the 21st, in the evening after Comext's mid-month release", () => {
    const crons = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../../vercel.json"), "utf8")).crons as { path: string; schedule: string }[];
    expect(crons.find((c) => c.path === "/api/cron/kbeauty-imports")?.schedule).toBe("0 12 1,8,15 * *");
  });
});
