import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { NextRequest } from "next/server";
import { collectMarket, MARKETS, parsePage, refusalsByMarket } from "../collector";
import {
  CATEGORY_LISTS, CATEGORY_LISTS_FROM, COLLECTED_NODES, NODES, collectedSince, nodeByKey, nodesInBatch, pagesOf,
} from "../nodes";
import { navChildren, TRIM_MARK, trimBestsellerPage } from "../rawPage";
import { crossBatchSkip, daysBefore, PAUSE_BELOW, pauseGuard, WESTERN_MARKETS } from "../shelfBatch";
import { validateCapture } from "../shelf";
import { SHELF_LANES } from "../aboutData";

/**
 * Batch B of the Amazon category plan: twelve category best-seller lists,
 * page 1 only, read at 07:20 KST — collected, never shown, until the
 * Categories view is built on their real data.
 *
 * THE PARENT PAGES ARE BANKED PAGES. Each category list's ID was confirmed in
 * the sidebar of the Facial skin care page the collector already reads in that
 * market — banked in kb-raw as beauty/face/<market>/2026-10-06/p1.html.gz (and
 * the same IDs, with the same names, on that market's pages of 2026-09-20 and
 * of 27–29 September). The fixtures:
 *   face-US-2026-10-06-p1.html.gz, face-DE-2026-10-06-p1.html.gz — whole pages
 *   face-<market>-2026-10-06-p1.trimmed.html.gz — the same pages as the
 *     collector would bank a category page: trimBestsellerPage(whole)
 * Category pages share the parent's template (one `data-client-recs-list`
 * ladder of 50, ~30 server-rendered cards, the sidebar), so parsing the
 * parents is the closest a test can get to a category page without asking
 * Amazon for one.
 */
const FIX = path.resolve(__dirname, "../fixtures/amazon");
const read = (f: string) => (f.endsWith(".gz") ? gunzipSync(fs.readFileSync(path.join(FIX, f))) : fs.readFileSync(path.join(FIX, f))).toString("utf8");
const FACE = nodeByKey("beauty/face")!;
const faceId = (m: string) => FACE.paths[m].split("/")[1];
const trimmedParent = (m: string) => read(`face-${m}-2026-10-06-p1.trimmed.html.gz`);
const WHOLE = ["US", "DE"] as const;

/** Every (list, market) pair the collector reads, with its numeric ID. */
const SITE_LISTS = CATEGORY_LISTS.flatMap((n) => Object.entries(n.paths).map(([m, p]) => ({ node: n, market: m, id: p.split("/")[1] })));

describe("the category lists", () => {
  it("are the twelve confirmed site lists, in four categories", () => {
    expect(SITE_LISTS.map((l) => `${l.market} ${l.id}`).sort()).toEqual(
      [
        // Face sun care
        "UK 2805370031", "DE 591316031", "ES 6398007031",
        // Serums
        "DE 2987387031", "ES 20623706031",
        // Treatments & masks (serums + masks)
        "US 11062031", "UK 18918424031",
        // Moisturisers
        "US 11061301", "UK 2805291031", "DE 2987384031", "FR 2953196031", "ES 6397971031",
      ].sort(),
    );
    expect(new Set(CATEGORY_LISTS.map((n) => n.category)).size).toBe(4);
  });

  it("are page-1, 07:20, unreviewed category lists with a name and a start date for every site", () => {
    for (const n of CATEGORY_LISTS) {
      expect(n).toMatchObject({ kind: "category", batch: "b", expectedSlots: 50, reviewed: false });
      expect(pagesOf(n)).toEqual([1]);
      expect(n.category).toBeTruthy();
      expect(Object.keys(n.siteLabel ?? {}).sort()).toEqual(Object.keys(n.paths).sort());
      for (const m of Object.keys(n.paths)) expect(collectedSince(n.key, m)).toBe(CATEGORY_LISTS_FROM);
      expect(n.paths.JP).toBeUndefined(); // no Japanese list until Japan banks 70% of its lane-days
    }
  });

  it("never enter NODES — the lists every board view reads", () => {
    expect(NODES.map((n) => n.key)).toEqual(["beauty", "beauty/face", "beauty/makeup"]);
    for (const n of NODES) expect(n).toMatchObject({ kind: "broad", expectedSlots: 100 });
    for (const n of CATEGORY_LISTS) expect(NODES.some((b) => b.key === n.key)).toBe(false);
    expect(COLLECTED_NODES).toEqual([...NODES, ...CATEGORY_LISTS]);
    expect(SHELF_LANES).toBe(13);
  });

  it("are read in the 07:20 run, after Japan's Makeup ladder", () => {
    expect(nodesInBatch("b").map((n) => n.key)).toEqual(["beauty/makeup", ...CATEGORY_LISTS.map((n) => n.key)]);
    // 14 requests: Makeup's two pages, one page a list — at most 3 a marketplace.
    const requests = nodesInBatch("b").reduce((t, n) => t + Object.keys(n.paths).length * pagesOf(n).length, 0);
    expect(requests).toBe(14);
    for (const m of MARKETS.map((x) => x.marketplace)) {
      const perMarket = nodesInBatch("b").reduce((t, n) => t + (n.paths[m] ? pagesOf(n).length : 0), 0);
      expect(perMarket, m).toBeLessThanOrEqual(3);
    }
  });
});

describe("every ID is confirmed in the banked parent page's sidebar", () => {
  it.each(SITE_LISTS.map((l) => [`${l.market} ${l.node.category} ${l.id}`, l] as const))("%s", (_, l) => {
    const kids = navChildren(trimmedParent(l.market));
    const link = kids.find((k) => k.id === l.id);
    // A child of the very Facial skin care node the collector reads there.
    expect(link?.parent).toBe(faceId(l.market));
    // And Amazon's own name for it — except where the sidebar is ambiguous.
    if (l.market === "UK" && l.node.key === "beauty/face-sun") {
      expect(link?.label).toBe("Face");
      expect(link?.slug).toBe("Best-Sellers-Beauty-Face-Sunscreens");
    } else expect(link?.label).toBe(l.node.siteLabel?.[l.market]);
  });

  it("France's two 'Visage' children stay out: the sidebar cannot say which is sun care", () => {
    const visage = navChildren(trimmedParent("FR")).filter((k) => k.label === "Visage");
    expect(visage.map((k) => k.id).sort()).toEqual(["2953226031", "2953229031"]);
    for (const k of visage) expect(SITE_LISTS.some((l) => l.id === k.id)).toBe(false);
  });

  it("the US and UK serum lists are not in any banked sidebar yet, so they are not collected", () => {
    for (const m of ["US", "UK"]) expect(navChildren(trimmedParent(m)).some((k) => /serum/i.test(k.label))).toBe(false);
  });
});

describe("the parent pages parse — the template the category pages share", () => {
  it.each(["US", "UK", "DE", "FR", "ES"])("%s: a full page 1 of 50 ranks, 30 of them titled", (m) => {
    const { ladder, detail } = parsePage(trimmedParent(m));
    expect(ladder.map(([r]) => r)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
    expect(detail.size).toBe(30);
    const cap = { marketplace: m, node: "beauty/face-moisturisers", date: "2026-10-11", expectedSlots: 50, slots: ladder.map(([rank, asin]) => ({ rank, asin })) };
    expect(validateCapture(cap)).toBeNull();
    // The same read against a broad list's depth is half a ladder.
    expect(validateCapture({ ...cap, expectedSlots: 100 })?.reason).toBe("short_ladder");
  });
});

describe("trimmed pages — about 9 KB banked instead of ~117 KB", () => {
  it.each(WHOLE)("%s: the trimmed page parses exactly as the whole one, sidebar included", (m) => {
    const whole = read(`face-${m}-2026-10-06-p1.html.gz`);
    const trimmed = trimBestsellerPage(whole);
    expect(trimmed).toBe(trimmedParent(m));
    const a = parsePage(whole);
    const b = parsePage(trimmed);
    expect(b.ladder).toEqual(a.ladder);
    expect([...b.detail]).toEqual([...a.detail]);
    expect(navChildren(trimmed)).toEqual(navChildren(whole));
    expect(trimmed.startsWith("<!doctype html>\n" + TRIM_MARK)).toBe(true);
    expect(trimmed).not.toMatch(/<script\b/i);
    expect(gzipSync(trimmed).length).toBeLessThan(15_000);
    expect(gzipSync(whole).length).toBeGreaterThan(100_000);
  });

  it("a bot check and an empty page are never cut", () => {
    for (const f of ["botcheck-JP-face-2026-10-06-p1.html", "botcheck-ES-face-2026-10-04-p2.html", "empty-FR-beauty-2026-09-21-p2.html.gz"]) {
      const html = read(f);
      expect(trimBestsellerPage(html)).toBe(html);
    }
  });
});

describe("collectMarket on a category list", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks for page 1 only and banks 50 ranks", async () => {
    const page = trimmedParent("UK");
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(url);
      return new Response(page, { status: 200 });
    });
    const node = nodeByKey("beauty/face-sun")!;
    const r = await collectMarket(MARKETS.find((m) => m.marketplace === "UK")!, "2026-10-11", 5_000, node);
    expect(urls).toEqual(["https://www.amazon.co.uk/gp/bestsellers/beauty/2805370031/?pg=1"]);
    expect(r.capture).toMatchObject({ node: "beauty/face-sun", expectedSlots: 50 });
    expect(r.capture?.slots).toHaveLength(50);
    expect(r.capture?.slots.filter((s) => s.title)).toHaveLength(30);
  });
});

describe("the 07:20 rule over the category lists", () => {
  const SUN = nodeByKey("beauty/face-sun")!;
  const MAKEUP = nodeByKey("beauty/makeup")!;

  it("skips a list in a market refused earlier in the 07:20 run, naming how; the 07:00 reason wins when both hold", () => {
    expect(crossBatchSkip("b", SUN, "UK", new Map(), new Map([["UK", "bot check"]]))).toBe("bot check earlier in the 07:20 KST run");
    expect(crossBatchSkip("b", SUN, "UK", new Map(), new Map([["UK", "HTTP 503"]]))).toBe("HTTP 503 earlier in the 07:20 KST run");
    expect(crossBatchSkip("b", SUN, "DE", new Map(), new Map([["UK", "bot check"]]))).toBeNull();
    expect(crossBatchSkip("b", SUN, "UK", new Map([["UK", "HTTP 429"]]), new Map([["UK", "bot check"]]))).toBe("HTTP 429 in the 07:00 KST run");
  });

  it("never skips Makeup, a board ladder, on either", () => {
    expect(crossBatchSkip("b", MAKEUP, "JP", new Map([["JP", "bot check"]]), new Map([["JP", "bot check"]]))).toBeNull();
    expect(crossBatchSkip("b", MAKEUP, "JP", new Map([["JP", "HTTP 503"]]), new Map([["JP", "HTTP 503"]]))).toBeNull();
  });
});

describe("the 07:20 run's pause guard", () => {
  const lanes = nodesInBatch("a").flatMap((n) => WESTERN_MARKETS.map((m) => ({ node: n.key, marketplace: m })));
  const week = (date: string, failed = 0) => {
    const rows: { captureDate: string; node: string; marketplace: string; status: string }[] = [];
    for (let d = 0; d < 7; d++) for (const l of lanes) rows.push({ captureDate: daysBefore(date, d), ...l, status: "ok" });
    for (let i = 0; i < failed; i++) rows[i].status = "error";
    return rows;
  };

  it("counts the 07:00 run's ten Western lanes over the seven days to today", () => {
    expect(lanes).toHaveLength(10);
    expect(pauseGuard(week("2026-10-12"), lanes, "2026-10-12")).toEqual({ banked: 70, expected: 70, pause: null });
  });

  it("runs at 90% and pauses below it, saying why", () => {
    expect(PAUSE_BELOW).toBe(0.9);
    expect(pauseGuard(week("2026-10-12", 7), lanes, "2026-10-12").pause).toBeNull(); // 63 of 70
    expect(pauseGuard(week("2026-10-12", 8), lanes, "2026-10-12")).toEqual({
      banked: 62,
      expected: 70,
      pause: "the 07:00 KST run banked 62 of 70 Western lane-days over the last 7 days, under 90%",
    });
  });

  it("a lane-day with an ok row after a failed attempt counts once; rows outside the window or the lanes do not count", () => {
    const rows = week("2026-10-12");
    rows.push({ ...rows[0], status: "error" }, { ...rows[0] });
    rows.push({ captureDate: "2026-10-01", node: "beauty", marketplace: "US", status: "ok" });
    rows.push({ captureDate: "2026-10-12", node: "beauty", marketplace: "JP", status: "ok" });
    expect(pauseGuard(rows, lanes, "2026-10-12")).toMatchObject({ banked: 70, expected: 70 });
  });

  it("counts a lane only from its own start", () => {
    const late = [{ node: "beauty", marketplace: "US", since: "2026-10-11" }];
    expect(pauseGuard([], late, "2026-10-12")).toMatchObject({ banked: 0, expected: 2 });
  });
});

/* ── the cron route ─────────────────────────────────────────────────── */

const store = vi.hoisted(() => ({
  putCapture: vi.fn(),
  putRun: vi.fn(),
  refusedMarkets: vi.fn(),
  laneRunsSince: vi.fn(),
  getHistory: vi.fn(),
}));
const raw = vi.hoisted(() => ({ putRawPages: vi.fn() }));
vi.mock("@/lib/kbeauty/shelfStore.supabase", () => ({ ...store, HISTORY_WINDOW_DAYS: 180 }));
vi.mock("@/lib/kbeauty/rawStore.supabase", () => raw);

describe("cron route — the 07:20 run with the category lists", () => {
  const env = { ...process.env };
  const calls: string[] = [];
  const PAGE = trimmedParent("UK");
  /** 2026-10-12 07:20 KST. */
  const NOW = new Date("2026-10-11T22:20:00Z");
  const cleanWeek = (date: string) =>
    nodesInBatch("a").flatMap((n) =>
      WESTERN_MARKETS.flatMap((m) => Array.from({ length: 7 }, (_, d) => ({ captureDate: daysBefore(date, d), node: n.key, marketplace: m, status: "ok" }))),
    );
  const run = (qs: string) =>
    import("@/app/api/cron/kbeauty-shelf/route").then((m) =>
      m.GET(new NextRequest(`http://localhost/api/cron/kbeauty-shelf${qs}`, { headers: { authorization: "Bearer test-secret" } })),
    );

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    process.env.CRON_SECRET = "test-secret";
    for (const f of [...Object.values(store), ...Object.values(raw)]) f.mockReset();
    store.putCapture.mockResolvedValue({});
    store.putRun.mockResolvedValue({});
    store.refusedMarkets.mockResolvedValue(new Map());
    store.laneRunsSince.mockResolvedValue(cleanWeek("2026-10-12"));
    raw.putRawPages.mockImplementation(async (_n: string, _m: string, _d: string, pages: unknown[]) => ({ stored: pages.length }));
    calls.length = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      return new Response(PAGE, { status: 200 });
    });
  });
  afterEach(() => {
    process.env = { ...env };
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("reads Makeup's two pages, then page 1 of each of the twelve lists", async () => {
    const body = await (await run("?batch=b")).json();
    const asked = calls.map((u) => `${new URL(u).hostname.replace("www.amazon.", "")} ${new URL(u).pathname.split("/")[4]} p${new URL(u).searchParams.get("pg")}`);
    expect(asked).toEqual([
      "co.jp 170191011 p1", "co.jp 170191011 p2",
      "co.uk 2805370031 p1", "de 591316031 p1", "es 6398007031 p1",
      "de 2987387031 p1", "es 20623706031 p1",
      "com 11062031 p1", "co.uk 18918424031 p1",
      "com 11061301 p1", "co.uk 2805291031 p1", "de 2987384031 p1", "fr 2953196031 p1", "es 6397971031 p1",
    ]);
    expect(body.date).toBe("2026-10-12");
    expect(body.westernLaneDays0700).toEqual({ banked: 70, expected: 70 });
    // Makeup's 100-rank read fails on a 50-rank page; every category list banks.
    expect(body.banked).toBe(12);
  });

  it("keeps the category lists' titles out of the shared ASIN cache, and the broad lists' in it", async () => {
    store.refusedMarkets.mockResolvedValue(new Map());
    let pg = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      // Makeup gets a full two-page ladder; the lists get the 50-rank page.
      if (url.includes("170191011")) {
        pg = Number(new URL(url).searchParams.get("pg"));
        const items = Array.from({ length: 50 }, (_, i) => ({ id: `B${String((pg - 1) * 50 + i + 1).padStart(9, "0")}`, metadataMap: { "render.zg.rank": String((pg - 1) * 50 + i + 1) } }));
        return new Response(`<div data-client-recs-list="${JSON.stringify(items).replace(/"/g, "&quot;")}"></div>`, { status: 200 });
      }
      return new Response(PAGE, { status: 200 });
    });
    await run("?batch=b");
    const byNode = new Map(store.putCapture.mock.calls.map(([cap, opts]) => [cap.node + " " + cap.marketplace, opts]));
    expect(byNode.get("beauty/makeup JP")).toEqual({ cacheTitles: true });
    for (const l of SITE_LISTS) expect(byNode.get(`${l.node.key} ${l.market}`)).toEqual({ cacheTitles: false });
  });

  it("banks a category list's page trimmed — parse-identical — and a broad list's whole", async () => {
    const whole = read("face-US-2026-10-06-p1.html.gz");
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      return new Response(whole, { status: 200 });
    });
    await run("?node=beauty/face-treatments");
    const stored = raw.putRawPages.mock.calls.find(([n, m]) => n === "beauty/face-treatments" && m === "US")!;
    const [{ html }] = stored[3] as { page: number; html: string }[];
    expect(stored[4]).toBe(true);
    expect(html).toBe(trimBestsellerPage(whole));
    expect(parsePage(html).ladder).toEqual(parsePage(whole).ladder);
  });

  it("reads no list before its declared first day", async () => {
    vi.setSystemTime(new Date(`${daysBefore(CATEGORY_LISTS_FROM, 1)}T22:20:00Z`)); // the 07:20 run of CATEGORY_LISTS_FROM
    store.laneRunsSince.mockResolvedValue(cleanWeek(CATEGORY_LISTS_FROM));
    let body = await (await run("?batch=b")).json();
    expect(body.date).toBe(CATEGORY_LISTS_FROM);
    expect(calls.filter((u) => !u.includes("170191011"))).toHaveLength(12);

    calls.length = 0;
    store.putRun.mockClear();
    vi.setSystemTime(new Date(`${daysBefore(CATEGORY_LISTS_FROM, 2)}T22:20:00Z`)); // the day before
    store.laneRunsSince.mockResolvedValue(cleanWeek(daysBefore(CATEGORY_LISTS_FROM, 1)));
    body = await (await run("?batch=b")).json();
    expect(body.date).toBe(daysBefore(CATEGORY_LISTS_FROM, 1));
    expect(calls.filter((u) => !u.includes("170191011"))).toEqual([]);
    const lists = body.lanes.filter((l: { node: string; status: string }) => l.node !== "beauty/makeup" && l.status !== "not_configured");
    expect(lists).toHaveLength(12);
    for (const l of lists) expect(l).toMatchObject({ status: "not_started", since: CATEGORY_LISTS_FROM });
    expect(store.putRun.mock.calls.filter(([r]) => r.node !== "beauty/makeup")).toEqual([]);
  });

  const MAKEUP_ONLY = ["co.jp 170191011 p1", "co.jp 170191011 p2"];
  const asked = () => calls.map((u) => `${new URL(u).hostname.replace("www.amazon.", "")} ${new URL(u).pathname.split("/")[4]} p${new URL(u).searchParams.get("pg")}`);

  it("stands the twelve lists down, with the reason on each, when the 07:00 run's Western lanes are struggling — and still reads Makeup", async () => {
    const rows = cleanWeek("2026-10-12");
    for (let i = 0; i < 8; i++) rows[i].status = "error";
    store.laneRunsSince.mockResolvedValue(rows);
    const body = await (await run("?batch=b")).json();
    // A Western slump says nothing about Japan: the board's Makeup ladder is
    // read as it always was.
    expect(asked()).toEqual(MAKEUP_ONLY);
    expect(body.paused).toBe("the 07:00 KST run banked 62 of 70 Western lane-days over the last 7 days, under 90%");
    const skipped = body.lanes.filter((l: { status: string }) => l.status === "skipped");
    expect(skipped).toHaveLength(12);
    for (const l of skipped) expect(l).toMatchObject({ reason: body.paused });
    expect(skipped.some((l: { node: string }) => l.node === "beauty/makeup")).toBe(false);
    expect(store.putRun.mock.calls.filter(([r]) => r.error === `skipped: ${body.paused}`)).toHaveLength(12);
    expect(store.laneRunsSince).toHaveBeenCalledWith(["beauty", "beauty/face"], ["US", "UK", "DE", "FR", "ES"], "2026-10-06");
  });

  it("stands the lists down when the 07:00 lane rows cannot be read — and still reads Makeup", async () => {
    store.laneRunsSince.mockRejectedValue(new Error("kb_run lane read failed: timeout"));
    const body = await (await run("?batch=b")).json();
    expect(asked()).toEqual(MAKEUP_ONLY);
    expect(body.paused).toMatch(/could not be read/);
  });

  it("reads Makeup on a morning Japan was bot-checked at 07:00, and the lists as usual", async () => {
    store.refusedMarkets.mockResolvedValue(new Map([["JP", "bot check"]]));
    const body = await (await run("?batch=b")).json();
    expect(asked().slice(0, 2)).toEqual(MAKEUP_ONLY);
    expect(asked()).toHaveLength(14);
    expect(body.lanes.filter((l: { status: string }) => l.status === "skipped")).toEqual([]);
  });

  it("a bot check met in the 07:20 run stops that market's later lists, and only that market's", async () => {
    const bot = read("botcheck-FR-beauty-2026-09-27-p1.html");
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      // UK's face sun care list — the run's first UK request — is the bot check.
      return new Response(url.includes("2805370031") ? bot : PAGE, { status: 200 });
    });
    const body = await (await run("?batch=b")).json();
    expect(asked()).toEqual([
      "co.jp 170191011 p1", "co.jp 170191011 p2",
      "co.uk 2805370031 p1", "de 591316031 p1", "es 6398007031 p1",
      "de 2987387031 p1", "es 20623706031 p1",
      "com 11062031 p1",
      "com 11061301 p1", "de 2987384031 p1", "fr 2953196031 p1", "es 6397971031 p1",
    ]);
    const uk = body.lanes.filter((l: { marketplace: string; status: string }) => l.marketplace === "UK" && l.status !== "not_configured");
    expect(uk).toEqual([
      expect.objectContaining({ node: "beauty/face-sun", status: "bot_check", error: "bot_check p1" }),
      expect.objectContaining({ node: "beauty/face-treatments", status: "skipped", reason: "bot check earlier in the 07:20 KST run" }),
      expect.objectContaining({ node: "beauty/face-moisturisers", status: "skipped", reason: "bot check earlier in the 07:20 KST run" }),
    ]);
    expect(store.putRun).toHaveBeenCalledWith(
      expect.objectContaining({ node: "beauty/face-moisturisers", marketplace: "UK", error: "skipped: bot check earlier in the 07:20 KST run" }),
    );
    expect(body.banked).toBe(9);
  });

  it.each([403, 429, 503])("a plain HTTP %i on a list's page 1 in the 07:20 run stops that market's later lists, as a bot check does", async (status) => {
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      // UK's face sun care list — the run's first UK request — answers with
      // the status alone: no bot-check body.
      return url.includes("2805370031") ? new Response("Service Unavailable", { status }) : new Response(PAGE, { status: 200 });
    });
    const body = await (await run("?batch=b")).json();
    // UK Treatments (18918424031) and UK Moisturisers (2805291031) are never asked.
    expect(asked()).toEqual([
      "co.jp 170191011 p1", "co.jp 170191011 p2",
      "co.uk 2805370031 p1", "de 591316031 p1", "es 6398007031 p1",
      "de 2987387031 p1", "es 20623706031 p1",
      "com 11062031 p1",
      "com 11061301 p1", "de 2987384031 p1", "fr 2953196031 p1", "es 6397971031 p1",
    ]);
    const uk = body.lanes.filter((l: { marketplace: string; status: string }) => l.marketplace === "UK" && l.status !== "not_configured");
    expect(uk).toEqual([
      expect.objectContaining({ node: "beauty/face-sun", status: "stopped", error: `stopped p1: HTTP ${status}`, attempts: 1 }),
      expect.objectContaining({ node: "beauty/face-treatments", status: "skipped", reason: `HTTP ${status} earlier in the 07:20 KST run` }),
      expect.objectContaining({ node: "beauty/face-moisturisers", status: "skipped", reason: `HTTP ${status} earlier in the 07:20 KST run` }),
    ]);
    expect(store.putRun).toHaveBeenCalledWith(
      expect.objectContaining({ node: "beauty/face-sun", marketplace: "UK", status: "error", error: `stopped p1: HTTP ${status}` }),
    );
    expect(store.putRun).toHaveBeenCalledWith(
      expect.objectContaining({ node: "beauty/face-treatments", marketplace: "UK", error: `skipped: HTTP ${status} earlier in the 07:20 KST run` }),
    );
    expect(body.banked).toBe(9);
  });

  it("an empty page or a timeout on a list is not a refusal: that market's later lists are still read", async () => {
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      if (url.includes("2805370031")) throw new TypeError("fetch failed");
      return new Response(PAGE, { status: 200 });
    });
    // Fake the page's backoff waits as well as the date (a second
    // useFakeTimers would not reinstall the clock).
    vi.useRealTimers();
    vi.useFakeTimers({ now: NOW });
    const p = run("?batch=b");
    await vi.runAllTimersAsync();
    const body = await (await p).json();
    expect(asked().filter((a) => a.startsWith("co.uk"))).toEqual([
      "co.uk 2805370031 p1", "co.uk 2805370031 p1", "co.uk 2805370031 p1", "co.uk 18918424031 p1", "co.uk 2805291031 p1",
    ]);
    expect(body.lanes.filter((l: { status: string }) => l.status === "skipped")).toEqual([]);
  });

  it("a plain 503 in the 07:00 run skips that market's lists at 07:20 — the rows the 07:00 run writes are the ones the 07:20 run reads — and Makeup is still read", async () => {
    // 07:00: Germany's Beauty page 1 answers 503, no bot-check body.
    vi.setSystemTime(new Date("2026-10-11T22:00:00Z"));
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      return url.includes("amazon.de/gp/bestsellers/beauty/?") ? new Response("Service Unavailable", { status: 503 }) : new Response(PAGE, { status: 200 });
    });
    await run("");
    expect(calls.filter((u) => u.includes("amazon.de/gp/bestsellers/beauty/?"))).toHaveLength(1);
    const rows = store.putRun.mock.calls.map(([r]) => r as { marketplace: string; status: string; error?: string });
    expect(rows).toContainEqual(expect.objectContaining({ node: "beauty", marketplace: "DE", status: "error", error: "stopped p1: HTTP 503" }));
    // What refusedMarkets would classify those rows as.
    const refused = refusalsByMarket(rows.filter((r) => r.status === "error").map((r) => ({ marketplace: r.marketplace, error: r.error ?? null })));
    expect(refused).toEqual(new Map([["DE", "HTTP 503"]]));

    // 07:20.
    calls.length = 0;
    store.putRun.mockClear();
    store.refusedMarkets.mockResolvedValue(refused);
    vi.setSystemTime(NOW);
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      return new Response(PAGE, { status: 200 });
    });
    const body = await (await run("?batch=b")).json();
    expect(asked().slice(0, 2)).toEqual(MAKEUP_ONLY);
    expect(calls.some((u) => u.includes("amazon.de"))).toBe(false);
    const de = body.lanes.filter((l: { marketplace: string; status: string }) => l.marketplace === "DE" && l.status !== "not_configured");
    expect(de).toHaveLength(3);
    for (const l of de) expect(l).toMatchObject({ status: "skipped", reason: "HTTP 503 in the 07:00 KST run" });
    expect(calls.filter((u) => !u.includes("amazon.co.jp"))).toHaveLength(9);
  });

  it("a run with no added list (?node=beauty/makeup) asks none of the 07:00 questions", async () => {
    store.refusedMarkets.mockRejectedValue(new Error("must not be read"));
    store.laneRunsSince.mockRejectedValue(new Error("must not be read"));
    const body = await (await run("?node=beauty/makeup")).json();
    expect(store.refusedMarkets).not.toHaveBeenCalled();
    expect(store.laneRunsSince).not.toHaveBeenCalled();
    expect(asked()).toEqual(MAKEUP_ONLY);
    expect(body.paused).toBeUndefined();
    expect(body.refusalReadError).toBeUndefined();
  });

  it("skips only the bot-checked market's lists, and still reads the rest", async () => {
    store.refusedMarkets.mockResolvedValue(new Map([["DE", "bot check"]]));
    const body = await (await run("?batch=b")).json();
    expect(calls.some((u) => u.includes("amazon.de"))).toBe(false);
    expect(calls.filter((u) => !u.includes("amazon.co.jp"))).toHaveLength(9);
    const de = body.lanes.filter((l: { marketplace: string; status: string }) => l.marketplace === "DE" && l.status !== "not_configured");
    expect(de.map((l: { node: string }) => l.node)).toEqual(["beauty/face-sun", "beauty/face-serums", "beauty/face-moisturisers"]);
    for (const l of de) expect(l.status).toBe("skipped");
  });

  it("the 07:00 run is unchanged: Beauty and Facial skin care, no list, no 07:20 reads", async () => {
    await run("");
    expect(store.laneRunsSince).not.toHaveBeenCalled();
    expect(store.refusedMarkets).not.toHaveBeenCalled();
    const ids = new Set(calls.map((u) => new URL(u).pathname));
    for (const l of SITE_LISTS) expect([...ids].some((p) => p.includes(l.id))).toBe(false);
    expect(calls).toHaveLength(24);
  });
});

describe("the board does not read the category lists", () => {
  it("the History route refuses a category list", async () => {
    const { GET } = await import("@/app/api/kbeauty/history/route");
    for (const n of CATEGORY_LISTS) {
      const res = await GET(new NextRequest(`http://localhost/api/kbeauty/history?node=${encodeURIComponent(n.key)}`));
      expect(res.status, n.key).toBe(400);
    }
    expect(store.getHistory).not.toHaveBeenCalled();
  });

  it("every board surface that lists ladders reads NODES or names its own broad ones", () => {
    const src = (f: string) => fs.readFileSync(path.resolve(__dirname, "../../..", f), "utf8");
    // History's selector and the History route offer NODES only.
    expect(src("components/kbeauty/ShelfHistoryPanel.tsx")).toMatch(/NODES\.map\(\(n\) => n\.key\)/);
    expect(src("app/api/kbeauty/history/route.ts")).toMatch(/!NODES\.some\(\(n\) => n\.key === node\)/);
    // On Amazon reads Beauty and Facial skin care, by name — one constant, which the card and the Reference both read.
    expect(src("lib/kbeauty/companyShelf.ts")).toMatch(/COMPANY_SHELF_NODES = \[ROOT_NODE_KEY, "beauty\/face"\] as const/);
    expect(src("components/kbeauty/CompanyShelf.tsx")).toMatch(/import \{ COMPANY_SHELF_NODES, [^}]*\} from "@\/lib\/kbeauty\/companyShelf"/);
    // Nothing outside the collector, the cron route and the store reaches the
    // category lists or the full collected set.
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(path.resolve(__dirname, "../../..", dir), { withFileTypes: true })) {
        const rel = `${dir}/${e.name}`;
        if (e.isDirectory()) {
          if (e.name !== "__tests__" && e.name !== "node_modules") walk(rel);
        } else if (/\.tsx?$/.test(e.name) && /import\s*(?:type\s*)?\{[^}]*\b(?:CATEGORY_LISTS|COLLECTED_NODES)\b[^}]*\}\s*from/.test(src(rel))) offenders.push(rel);
      }
    };
    walk("app");
    walk("components");
    walk("lib");
    expect(offenders).toEqual([]);
  });
});
