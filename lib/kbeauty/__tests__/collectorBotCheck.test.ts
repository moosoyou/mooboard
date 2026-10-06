import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { NextRequest } from "next/server";
import { botCheckError, collectMarket, isBotCheck, MARKETS, parsePage } from "../collector";
import { BATCH_SCHEDULE, NODES, nodeByKey, nodesInBatch, readTimeOf } from "../nodes";
import { crossBatchSkip } from "../shelfBatch";
import { ABOUT_THE_DATA } from "../aboutData";

/**
 * Phase 0 of the Amazon category plan: the collector stops when Amazon blocks
 * it, and never asks again around the block.
 *
 * THE FIXTURES ARE BANKED PAGES, byte for byte, from the private `kb-raw`
 * bucket (gunzipped):
 *   botcheck-JP-face-2026-10-06-p1.html   beauty/face/JP/2026-10-06/p1.failed.html.gz
 *   botcheck-DE-beauty-2026-09-28-p2.html beauty/DE/2026-09-28/p2.failed.html.gz
 *   botcheck-FR-beauty-2026-09-27-p1.html beauty/FR/2026-09-27/p1.failed.html.gz
 *   botcheck-ES-face-2026-10-04-p2.html   beauty/face/ES/2026-10-04/p2.failed.html.gz
 *   empty-FR-beauty-2026-09-21-p2.html.gz beauty/FR/2026-09-21/p2.failed.html.gz
 * The first four are Amazon's bot check in four locales; the last is the OTHER
 * kind of empty page — a whole best-seller page, HTTP 200, with no ladder in
 * it — which a retry exists for and which must not be mistaken for a block.
 */
const FIX = path.resolve(__dirname, "../fixtures/amazon");
const read = (f: string) => (f.endsWith(".gz") ? gunzipSync(fs.readFileSync(path.join(FIX, f))) : fs.readFileSync(path.join(FIX, f))).toString("utf8");
const BOT_CHECKS = ["botcheck-JP-face-2026-10-06-p1.html", "botcheck-DE-beauty-2026-09-28-p2.html", "botcheck-FR-beauty-2026-09-27-p1.html", "botcheck-ES-face-2026-10-04-p2.html"];
const EMPTY_PAGE = "empty-FR-beauty-2026-09-21-p2.html.gz";

/** A synthetic best-seller page carrying `n` ranks starting at `from`. */
function ladderPage(from: number, n = 50): string {
  const items = Array.from({ length: n }, (_, i) => ({ id: `B${String(from + i).padStart(9, "0")}`, metadataMap: { "render.zg.rank": String(from + i) } }));
  const attr = JSON.stringify(items).replace(/"/g, "&quot;");
  const cards = items.slice(0, 30).map((it) => `<div data-asin="${it.id}"><span class="_cDEzb_p13n-sc-css-line-clamp-3_g3dy1">Title ${it.id}</span></div>`).join("");
  return `<html><body><div data-client-recs-list="${attr}"><ol>${cards}</ol></div></body></html>`;
}

const pageOf = (url: string) => Number(new URL(url).searchParams.get("pg"));
const respond = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html" } });

const JP = MARKETS.find((m) => m.marketplace === "JP")!;
const US = MARKETS.find((m) => m.marketplace === "US")!;
const ROOT = NODES[0];

describe("isBotCheck — read off the banked pages", () => {
  it.each(BOT_CHECKS)("%s is Amazon's bot check", (f) => {
    const html = read(f);
    expect(isBotCheck(html)).toBe(true);
    expect(parsePage(html).ladder).toEqual([]);
  });

  it("the banked empty best-seller page is NOT a bot check, so it is still retried", () => {
    const html = read(EMPTY_PAGE);
    expect(parsePage(html).ladder).toEqual([]);
    expect(html.length).toBeGreaterThan(200_000);
    expect(isBotCheck(html)).toBe(false);
  });

  it("a page carrying a ladder is never a bot check, whatever its text says", () => {
    const html = ladderPage(1).replace("</body>", "<!-- To discuss automated access to Amazon data --><form action=\"/errors/validateCaptcha\"></form></body>");
    expect(isBotCheck(html)).toBe(false);
  });
});

describe("collectMarket — the two pages are read one after the other", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("asks for page 1, waits for it, then asks for page 2", async () => {
    const log: string[] = [];
    let inFlight = 0;
    let maxInFlight = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      const pg = pageOf(url);
      log.push(`start ${pg}`);
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
      log.push(`end ${pg}`);
      return respond(ladderPage(pg === 1 ? 1 : 51));
    });
    const r = await collectMarket(US, "2026-10-07", 5_000, ROOT);
    expect(log).toEqual(["start 1", "end 1", "start 2", "end 2"]);
    expect(maxInFlight).toBe(1);
    expect(r.capture?.slots).toHaveLength(100);
    expect(r.botCheck).toBeUndefined();
  });

  it("a page-1 bot check ends the lane: not retried, page 2 never asked for, the page kept whole", async () => {
    const bot = read("botcheck-JP-face-2026-10-06-p1.html");
    const calls: number[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(pageOf(url));
      return respond(bot);
    });
    const r = await collectMarket(JP, "2026-10-07", 5_000, ROOT);
    expect(calls).toEqual([1]);
    expect(r.capture).toBeNull();
    expect(r.botCheck).toBe(1);
    expect(r.error).toBe("bot_check p1");
    expect(r.error).toBe(botCheckError(1));
    expect(r.attempts).toBe(1);
    expect(r.pages).toEqual([{ page: 1, html: bot }]);
  });

  it("a page-2 bot check is not retried either, and both pages are kept", async () => {
    const bot = read("botcheck-ES-face-2026-10-04-p2.html");
    const calls: number[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      const pg = pageOf(url);
      calls.push(pg);
      return respond(pg === 1 ? ladderPage(1) : bot);
    });
    const r = await collectMarket(JP, "2026-10-07", 5_000, ROOT);
    expect(calls).toEqual([1, 2]);
    expect(r.capture).toBeNull();
    expect(r.botCheck).toBe(2);
    expect(r.error).toBe("bot_check p2");
    expect(r.pages.map((p) => p.page)).toEqual([1, 2]);
    expect(r.pages[1].html).toBe(bot);
  });

  it("a bot check served with HTTP 503 is still recognised, kept and not retried", async () => {
    const bot = read("botcheck-DE-beauty-2026-09-28-p2.html");
    const calls: number[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(pageOf(url));
      return respond(bot, 503);
    });
    const r = await collectMarket(JP, "2026-10-07", 5_000, ROOT);
    expect(calls).toEqual([1]);
    expect(r.botCheck).toBe(1);
    expect(r.pages).toEqual([{ page: 1, html: bot }]);
  });

  it.each([403, 429, 503])("HTTP %i with no bot check is not retried (and nothing is banked from it)", async (status) => {
    const calls: number[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      const pg = pageOf(url);
      calls.push(pg);
      return pg === 1 ? respond("Service Unavailable", status) : respond(ladderPage(51));
    });
    const r = await collectMarket(US, "2026-10-07", 5_000, ROOT);
    // One request for page 1 — never a second — and page 2 is still read: a
    // status is not a bot check, and the plan stops a lane only on the page.
    expect(calls).toEqual([1, 2]);
    expect(r.botCheck).toBeUndefined();
    expect(r.error).toMatch(/^short_ladder: 50\/100/);
    expect(r.error).toContain(`page 1: attempt 1: HTTP ${status}`);
    expect(r.pages.map((p) => p.page)).toEqual([2]);
  });

  it("the empty best-seller page is still retried — up to three attempts — because a retry recovers it", async () => {
    vi.useFakeTimers();
    const empty = read(EMPTY_PAGE);
    const calls: number[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      const pg = pageOf(url);
      calls.push(pg);
      // Page 2 comes back empty twice, then whole — as France's did.
      const seenPage2 = calls.filter((c) => c === 2).length;
      return respond(pg === 1 ? ladderPage(1) : seenPage2 < 3 ? empty : ladderPage(51));
    });
    const p = collectMarket(US, "2026-10-07", 5_000, ROOT, Date.now() + 60_000);
    await vi.runAllTimersAsync();
    const r = await p;
    expect(calls).toEqual([1, 2, 2, 2]);
    expect(r.capture?.slots).toHaveLength(100);
    expect(r.attempts).toBe(3);
  });
});

describe("the 07:20 run skips a market bot-checked at 07:00", () => {
  it("never applies inside the 07:00 run", () => {
    expect(crossBatchSkip("a", "JP", new Set(["JP"]))).toBeNull();
    expect(crossBatchSkip("a", "JP", { unreadable: "timeout" })).toBeNull();
  });

  it("skips exactly the markets that served one at 07:00", () => {
    const blocked = new Set(["JP", "DE"]);
    expect(crossBatchSkip("b", "JP", blocked)).toBe("bot check in the 07:00 KST run");
    expect(crossBatchSkip("b", "DE", blocked)).toBe("bot check in the 07:00 KST run");
    expect(crossBatchSkip("b", "US", blocked)).toBeNull();
    expect(crossBatchSkip("b", "JP", new Set())).toBeNull();
  });

  it("asks nobody when the 07:00 rows could not be read", () => {
    for (const m of MARKETS) expect(crossBatchSkip("b", m.marketplace, { unreadable: "kb_run read failed" })).toBe("the 07:00 KST run's rows could not be read");
  });
});

describe("the two runs", () => {
  const crons = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../../vercel.json"), "utf8")).crons as { path: string; schedule: string }[];

  it("are scheduled in vercel.json exactly as nodes.ts declares them (22:00 and 22:20 UTC = 07:00 and 07:20 KST)", () => {
    for (const b of Object.values(BATCH_SCHEDULE)) expect(crons.find((c) => c.path === b.path)?.schedule).toBe(b.cron);
    expect(BATCH_SCHEDULE.a.cron).toBe("0 22 * * *");
    expect(BATCH_SCHEDULE.b.cron).toBe("20 22 * * *");
  });

  it("the 07:00 run reads Beauty and Facial skin care; Japan's Makeup ladder moved to 07:20, first in that run", () => {
    expect(nodesInBatch("a").map((n) => n.key)).toEqual(["beauty", "beauty/face"]);
    expect(nodesInBatch("b")[0].key).toBe("beauty/makeup");
    expect(readTimeOf("beauty")).toBe("07:00 KST");
    expect(readTimeOf("beauty/makeup")).toBe("07:20 KST");
    expect(nodeByKey("beauty/makeup")?.paths).toEqual({ JP: "beauty/170191011" });
  });

  it("the Reference states both read times", () => {
    const amazon = ABOUT_THE_DATA.find((s) => s.id === "amazon")!;
    expect(amazon.cadence).toContain("Read once a day at 07:00 KST (Makeup in JP at 07:20 KST);");
  });
});

/* ── the cron route, wired end to end with the store mocked ─────────── */

const store = vi.hoisted(() => ({
  putCapture: vi.fn(),
  putRun: vi.fn(),
  botCheckedMarkets: vi.fn(),
  laneRunsSince: vi.fn(),
}));
const raw = vi.hoisted(() => ({ putRawPages: vi.fn() }));
vi.mock("@/lib/kbeauty/shelfStore.supabase", () => store);
vi.mock("@/lib/kbeauty/rawStore.supabase", () => raw);

describe("cron route — batches and bot checks", () => {
  const env = { ...process.env };
  const calls: string[] = [];
  let answer: (url: string) => Response;

  const run = (qs: string) =>
    import("@/app/api/cron/kbeauty-shelf/route").then((m) =>
      m.GET(new NextRequest(`http://localhost/api/cron/kbeauty-shelf${qs}`, { headers: { authorization: "Bearer test-secret" } })),
    );

  beforeEach(() => {
    // 2026-10-09 07:20 KST: before the category lists' first day, so the 07:20
    // run is Japan's Makeup ladder alone, as it is in Phase 0.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-08T22:20:00Z") });
    process.env.CRON_SECRET = "test-secret";
    for (const f of [...Object.values(store), ...Object.values(raw)]) f.mockReset();
    store.putCapture.mockResolvedValue({});
    store.putRun.mockResolvedValue({});
    // A clean week of 07:00 Western lane-days: the pause guard lets the run go.
    store.laneRunsSince.mockResolvedValue(
      ["beauty", "beauty/face"].flatMap((node) =>
        ["US", "UK", "DE", "FR", "ES"].flatMap((marketplace) =>
          ["03", "04", "05", "06", "07", "08", "09"].map((d) => ({ captureDate: `2026-10-${d}`, node, marketplace, status: "ok" })),
        ),
      ),
    );
    raw.putRawPages.mockImplementation(async (_n: string, _m: string, _d: string, pages: unknown[]) => ({ stored: pages.length }));
    calls.length = 0;
    answer = (url) => respond(ladderPage(pageOf(url) === 1 ? 1 : 51));
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      return answer(url);
    });
  });
  afterEach(() => {
    process.env = { ...env };
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("the 07:20 run asks Japan nothing after a 07:00 bot check there, and records why", async () => {
    store.botCheckedMarkets.mockResolvedValue(new Set(["JP"]));
    const res = await run("?batch=b");
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(store.botCheckedMarkets).toHaveBeenCalledWith(expect.any(String), ["beauty", "beauty/face"]);
    expect(calls.filter((u) => u.includes("amazon.co.jp"))).toEqual([]);
    expect(body.lanes.find((l: { node: string; marketplace: string }) => l.node === "beauty/makeup" && l.marketplace === "JP")).toMatchObject({
      status: "skipped",
      reason: "bot check in the 07:00 KST run",
    });
    expect(store.putRun).toHaveBeenCalledWith(expect.objectContaining({ node: "beauty/makeup", marketplace: "JP", status: "error", error: "skipped: bot check in the 07:00 KST run" }));
  });

  it("the 07:20 run reads Japan's Makeup ladder when 07:00 was clean", async () => {
    store.botCheckedMarkets.mockResolvedValue(new Set(["DE"]));
    const body = await (await run("?batch=b")).json();
    expect(calls.map((u) => `${new URL(u).hostname} ${new URL(u).pathname} ${pageOf(u)}`)).toEqual([
      "www.amazon.co.jp /gp/bestsellers/beauty/170191011/ 1",
      "www.amazon.co.jp /gp/bestsellers/beauty/170191011/ 2",
    ]);
    expect(body.batch).toBe("b");
    expect(body.banked).toBe(1);
  });

  it("the 07:20 run asks nobody when the 07:00 rows cannot be read", async () => {
    store.botCheckedMarkets.mockRejectedValue(new Error("kb_run bot-check read failed: timeout"));
    const body = await (await run("?batch=b")).json();
    expect(calls).toEqual([]);
    expect(body.botCheckReadError).toContain("timeout");
    // Every lane that would have been read is skipped (the category lists have
    // not started on this date).
    expect(body.lanes.every((l: { status: string }) => ["skipped", "not_configured", "not_started"].includes(l.status))).toBe(true);
    expect(body.lanes.filter((l: { status: string }) => l.status === "skipped").map((l: { node: string }) => l.node)).toEqual(["beauty/makeup"]);
  });

  it("the 07:00 run never consults the rule, never reads Makeup, and records a bot check as bot_check p1 with the page whole", async () => {
    const bot = read("botcheck-JP-face-2026-10-06-p1.html");
    answer = (url) => (url.includes("amazon.co.jp") ? respond(bot) : respond(ladderPage(pageOf(url) === 1 ? 1 : 51)));
    const res = await run("");
    const body = await res.json();
    expect(store.botCheckedMarkets).not.toHaveBeenCalled();
    expect(body.batch).toBe("a");
    expect(calls.some((u) => u.includes("170191011"))).toBe(false);
    // Japan: one request per lane (page 1, the bot check), never page 2.
    expect(calls.filter((u) => u.includes("amazon.co.jp")).map(pageOf)).toEqual([1, 1]);
    const jpRoot = body.lanes.find((l: { node: string; marketplace: string }) => l.node === "beauty" && l.marketplace === "JP");
    expect(jpRoot).toMatchObject({ status: "bot_check", error: "bot_check p1", attempts: 1 });
    expect(store.putRun).toHaveBeenCalledWith(expect.objectContaining({ node: "beauty", marketplace: "JP", status: "error", error: "bot_check p1" }));
    expect(raw.putRawPages).toHaveBeenCalledWith("beauty", "JP", expect.any(String), [{ page: 1, html: bot }], false);
    expect(body.banked).toBe(10);
  });

  it("refuses an unknown batch, and a node asked for in the other batch", async () => {
    expect((await run("?batch=c")).status).toBe(400);
    expect((await run("?node=beauty/makeup&batch=a")).status).toBe(400);
    expect(calls).toEqual([]);
  });

  it("?node= runs that node in its own batch, so the 07:20 rule still applies to it", async () => {
    store.botCheckedMarkets.mockResolvedValue(new Set(["JP"]));
    const body = await (await run("?node=beauty/makeup")).json();
    expect(body.batch).toBe("b");
    expect(calls).toEqual([]);
  });
});
