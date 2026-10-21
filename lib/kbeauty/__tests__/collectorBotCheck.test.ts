import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { NextRequest } from "next/server";
import { botCheckError, collectMarket, couldStillPass, isBotCheck, MARKETS, parsePage, refusalOf, refusalsByMarket, stoppedError } from "../collector";
import { BATCH_SCHEDULE, isBoardLadder, NODES, nodeByKey, nodesInBatch, readTimeOf } from "../nodes";
import { crossBatchApplies, crossBatchSkip } from "../shelfBatch";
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

  it.each([403, 429, 503])("a page-1 HTTP %i with no bot check is not retried, and ends the lane as \"stopped p1\": page 2 is never asked for", async (status) => {
    const calls: number[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      const pg = pageOf(url);
      calls.push(pg);
      return pg === 1 ? respond("Service Unavailable", status) : respond(ladderPage(51));
    });
    const r = await collectMarket(US, "2026-10-07", 5_000, ROOT);
    // One request, for page 1. The status said "stop asking", and without
    // page 1 no page 2 could have made the ladder whole.
    expect(calls).toEqual([1]);
    expect(r.capture).toBeNull();
    // Not a bot check — but a refusal all the same, recorded as one so the
    // 07:20 run reads it (refusalOf).
    expect(r.botCheck).toBeUndefined();
    expect(r.stopped).toEqual({ page: 1, status });
    expect(r.error).toBe(`stopped p1: HTTP ${status}`);
    expect(r.error).toBe(stoppedError(1, status));
    expect(refusalOf(r.error)).toBe(`HTTP ${status}`);
    expect(r.pages).toEqual([]);
  });

  it("a page-2 HTTP 503 is not retried; page 1 is kept, nothing more is asked, and the lane ends as \"stopped p2\"", async () => {
    const calls: number[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      const pg = pageOf(url);
      calls.push(pg);
      return pg === 1 ? respond(ladderPage(1)) : respond("Service Unavailable", 503);
    });
    const r = await collectMarket(US, "2026-10-07", 5_000, ROOT);
    expect(calls).toEqual([1, 2]);
    expect(r.capture).toBeNull();
    expect(r.stopped).toEqual({ page: 2, status: 503 });
    expect(r.error).toBe("stopped p2: HTTP 503");
    expect(r.pages.map((p) => p.page)).toEqual([1]);
  });

  it("a 503 on a retry ends the lane as the stop, even after a short page (one verdict a lane, as for a bot check)", async () => {
    vi.useFakeTimers();
    const calls: number[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      const pg = pageOf(url);
      calls.push(pg);
      // Page 2 reads 46 ranks, then answers 503: 96 of 100 would have
      // validated, but Amazon has said stop.
      return pg === 1 ? respond(ladderPage(1)) : calls.filter((c) => c === 2).length === 1 ? respond(ladderPage(51, 46)) : respond("Service Unavailable", 503);
    });
    const p = collectMarket(US, "2026-10-07", 5_000, ROOT, Date.now() + 60_000);
    await vi.runAllTimersAsync();
    const r = await p;
    expect(calls).toEqual([1, 2, 2]);
    expect(r.capture).toBeNull();
    expect(r.error).toBe("stopped p2: HTTP 503");
    expect(r.attempts).toBe(2);
  });

  it("a bot check on a retry ends the lane as the bot check, even after a short page (accepted: see collector.ts)", async () => {
    vi.useFakeTimers();
    const bot = read("botcheck-JP-face-2026-10-06-p1.html");
    const calls: number[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(pageOf(url));
      return respond(calls.length === 1 ? ladderPage(1, 49) : bot);
    });
    const p = collectMarket(JP, "2026-10-07", 5_000, ROOT, Date.now() + 60_000);
    await vi.runAllTimersAsync();
    const r = await p;
    expect(calls).toEqual([1, 1]);
    expect(r.capture).toBeNull();
    expect(r.error).toBe("bot_check p1");
    expect(r.attempts).toBe(2);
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

  it("page 1 empty on all three attempts — the banked France page — leaves page 2 unasked: no page 2 could make the ladder whole", async () => {
    vi.useFakeTimers();
    const empty = read(EMPTY_PAGE);
    const calls: number[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      const pg = pageOf(url);
      calls.push(pg);
      return respond(pg === 1 ? empty : ladderPage(51));
    });
    const p = collectMarket(US, "2026-10-07", 5_000, ROOT, Date.now() + 60_000);
    await vi.runAllTimersAsync();
    const r = await p;
    // Three requests, not six: page 1's attempts, and nothing for page 2.
    expect(calls).toEqual([1, 1, 1]);
    expect(r.capture).toBeNull();
    // An empty page is not a refusal: the lane is an ordinary failure, which
    // the 07:20 run does not read as Amazon saying stop.
    expect(r.botCheck).toBeUndefined();
    expect(r.stopped).toBeUndefined();
    expect(refusalOf(r.error)).toBeNull();
    expect(r.error).toMatch(/^empty: /);
    expect(r.error).toContain("page 1: attempt 1: 0 of 50 ranks; attempt 2: 0 of 50 ranks; attempt 3: 0 of 50 ranks");
    expect(r.error).toContain("page 2 not asked: 0 of 100 ranks read, and one more page could not reach the 95 a ladder needs");
    // The empty page is still kept: it is the evidence of why the day is a hole.
    expect(r.pages).toEqual([{ page: 1, html: empty }]);
  });

  it("a short page 1 that a full page 2 could still lift past validation is followed by page 2; one that could not is not", async () => {
    vi.useFakeTimers();
    for (const [short, asked] of [[45, true], [44, false]] as const) {
      const calls: number[] = [];
      vi.stubGlobal("fetch", async (url: string) => {
        const pg = pageOf(url);
        calls.push(pg);
        return respond(pg === 1 ? ladderPage(1, short) : ladderPage(51));
      });
      const p = collectMarket(US, "2026-10-07", 5_000, ROOT, Date.now() + 60_000);
      await vi.runAllTimersAsync();
      const r = await p;
      expect(calls).toEqual(asked ? [1, 1, 1, 2] : [1, 1, 1]);
      // 45 + 50 = 95 of 100 banks; 44 could reach 94 at most.
      expect(r.capture?.slots.length ?? null).toBe(asked ? 95 : null);
    }
  });

  it("couldStillPass is validateCapture's own threshold: 95 of 100", () => {
    expect(couldStillPass(0, 1, 100)).toBe(false);
    expect(couldStillPass(44, 1, 100)).toBe(false);
    expect(couldStillPass(45, 1, 100)).toBe(true);
    expect(couldStillPass(0, 2, 100)).toBe(true);
  });
});

describe("refusals — what the 07:20 run reads off the 07:00 rows", () => {
  it("reads a bot check and a 403/429/503 stop as refusals, and nothing else", () => {
    expect(refusalOf(botCheckError(1))).toBe("bot check");
    expect(refusalOf(botCheckError(2))).toBe("bot check");
    for (const s of [403, 429, 503]) expect(refusalOf(stoppedError(2, s))).toBe(`HTTP ${s}`);
    for (const e of [
      null,
      "empty: capture returned no slots · page 1: attempt 1: 0 of 50 ranks",
      "short_ladder: 50/100 slots parsed — below 95% completeness · page 2: attempt 1: no response",
      "skipped: run budget",
      "skipped: bot check in the 07:00 KST run",
      "skipped: HTTP 503 in the 07:00 KST run",
      "not configured for this node",
    ])
      expect(refusalOf(e)).toBeNull();
  });

  it("names each refused market once, whatever order its rows come in", () => {
    const rows = [
      { marketplace: "JP", error: stoppedError(1, 503) },
      { marketplace: "JP", error: botCheckError(1) },
      { marketplace: "DE", error: stoppedError(2, 429) },
      { marketplace: "DE", error: stoppedError(1, 429) },
      { marketplace: "FR", error: "empty: capture returned no slots" },
      { marketplace: "US", error: null },
    ];
    const want = new Map([["JP", "bot check and HTTP 503"], ["DE", "HTTP 429"]]);
    expect(refusalsByMarket(rows)).toEqual(want);
    expect(refusalsByMarket([...rows].reverse())).toEqual(want);
  });
});

describe("the 07:20 run skips a list it adds in a market Amazon refused at 07:00", () => {
  // A list the 07:20 run would add to the day — not a board ladder. Phase 0
  // has none yet; the category lists are the first.
  const ADDED = { key: "beauty/face-sun" };
  const MAKEUP = nodeByKey("beauty/makeup")!;

  it("never applies inside the 07:00 run", () => {
    for (const n of [ROOT, ADDED]) {
      expect(crossBatchApplies("a", n)).toBe(false);
      expect(crossBatchSkip("a", n, "JP", new Map([["JP", "bot check"]]))).toBeNull();
      expect(crossBatchSkip("a", n, "JP", { unreadable: "timeout" })).toBeNull();
    }
  });

  it("skips an added list in exactly the markets refused at 07:00, naming how", () => {
    const refused = new Map([["JP", "bot check"], ["DE", "HTTP 503"], ["FR", "bot check and HTTP 429"]]);
    expect(crossBatchApplies("b", ADDED)).toBe(true);
    expect(crossBatchSkip("b", ADDED, "JP", refused)).toBe("bot check in the 07:00 KST run");
    expect(crossBatchSkip("b", ADDED, "DE", refused)).toBe("HTTP 503 in the 07:00 KST run");
    expect(crossBatchSkip("b", ADDED, "FR", refused)).toBe("bot check and HTTP 429 in the 07:00 KST run");
    expect(crossBatchSkip("b", ADDED, "US", refused)).toBeNull();
    expect(crossBatchSkip("b", ADDED, "JP", new Map())).toBeNull();
  });

  it("asks no added list when the 07:00 rows could not be read", () => {
    for (const m of MARKETS) expect(crossBatchSkip("b", ADDED, m.marketplace, { unreadable: "kb_run read failed" })).toBe("the 07:00 KST run's rows could not be read");
  });

  it("never skips a board ladder: Japan's Makeup is read at 07:20 whatever 07:00 met, as it was inside that run", () => {
    expect(isBoardLadder(MAKEUP.key)).toBe(true);
    expect(isBoardLadder(ADDED.key)).toBe(false);
    expect(crossBatchApplies("b", MAKEUP)).toBe(false);
    expect(crossBatchSkip("b", MAKEUP, "JP", new Map([["JP", "bot check"]]))).toBeNull();
    expect(crossBatchSkip("b", MAKEUP, "JP", new Map([["JP", "HTTP 503"]]))).toBeNull();
    expect(crossBatchSkip("b", MAKEUP, "JP", { unreadable: "kb_run read failed" })).toBeNull();
    for (const n of NODES) expect(crossBatchApplies("b", n)).toBe(false);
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
    expect(amazon.cadence).toContain("Read once a day at 07:00 KST (Makeup in Japan at 07:20 KST);");
  });
});

/* ── the cron route, wired end to end with the store mocked ─────────── */

const store = vi.hoisted(() => ({
  putCapture: vi.fn(),
  putRun: vi.fn(),
  refusedMarkets: vi.fn(),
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
    // No bot check at 07:00 unless a test says so. (The category lists are in
    // the 07:20 run even before their first day, so the rows are read.)
    store.refusedMarkets.mockResolvedValue(new Map());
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

  const MAKEUP_PAGES = [
    "www.amazon.co.jp /gp/bestsellers/beauty/170191011/ 1",
    "www.amazon.co.jp /gp/bestsellers/beauty/170191011/ 2",
  ];
  const fetched = () => calls.map((u) => `${new URL(u).hostname} ${new URL(u).pathname} ${pageOf(u)}`);

  it("the 07:20 run reads Japan's Makeup ladder, page 1 then page 2, and banks it", async () => {
    const body = await (await run("?batch=b")).json();
    expect(fetched()).toEqual(MAKEUP_PAGES);
    expect(body.batch).toBe("b");
    expect(body.banked).toBe(1);
  });

  it("…even on a morning Japan was bot-checked at 07:00: a board ladder is not skipped", async () => {
    store.refusedMarkets.mockResolvedValue(new Map([["JP", "bot check"]]));
    const body = await (await run("?batch=b")).json();
    expect(fetched()).toEqual(MAKEUP_PAGES);
    expect(body.lanes.find((l: { node: string; marketplace: string }) => l.node === "beauty/makeup" && l.marketplace === "JP")).toMatchObject({ status: "ok" });
    expect(store.putRun).not.toHaveBeenCalledWith(expect.objectContaining({ error: expect.stringMatching(/^skipped/) }));
  });

  it("…and when the 07:00 rows cannot be read: that question governs only the lists the 07:20 run adds", async () => {
    store.refusedMarkets.mockRejectedValue(new Error("kb_run refusal read failed: timeout"));
    const body = await (await run("?batch=b")).json();
    expect(fetched()).toEqual(MAKEUP_PAGES);
    expect(body.refusalReadError).toContain("timeout");
    expect(body.banked).toBe(1);
  });

  it("the 07:00 run never consults the rule, never reads Makeup, and records a bot check as bot_check p1 with the page whole", async () => {
    const bot = read("botcheck-JP-face-2026-10-06-p1.html");
    answer = (url) => (url.includes("amazon.co.jp") ? respond(bot) : respond(ladderPage(pageOf(url) === 1 ? 1 : 51)));
    const res = await run("");
    const body = await res.json();
    expect(store.refusedMarkets).not.toHaveBeenCalled();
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

  it("the 07:00 run records a plain 503 as \"stopped p1: HTTP 503\" after one request, and the 07:20 rule reads that row as a refusal of added lists only", async () => {
    answer = (url) => (url.includes("amazon.co.jp") ? respond("Service Unavailable", 503) : respond(ladderPage(pageOf(url) === 1 ? 1 : 51)));
    const body = await (await run("")).json();
    expect(calls.filter((u) => u.includes("amazon.co.jp")).map(pageOf)).toEqual([1, 1]);
    const jpRoot = body.lanes.find((l: { node: string; marketplace: string }) => l.node === "beauty" && l.marketplace === "JP");
    expect(jpRoot).toMatchObject({ status: "stopped", error: "stopped p1: HTTP 503", attempts: 1 });
    expect(raw.putRawPages).not.toHaveBeenCalledWith("beauty", "JP", expect.anything(), expect.anything(), expect.anything());
    // What the store would hand the 07:20 run, from the rows this run wrote.
    type Row = { marketplace: string; status: string; error?: string };
    const rows = store.putRun.mock.calls
      .map((c) => c[0] as Row)
      .filter((r) => r.status === "error")
      .map((r) => ({ marketplace: r.marketplace, error: r.error ?? null }));
    const refused = refusalsByMarket(rows);
    expect(refused).toEqual(new Map([["JP", "HTTP 503"]]));
    expect(crossBatchSkip("b", { key: "beauty/face-sun" }, "JP", refused)).toBe("HTTP 503 in the 07:00 KST run");
    expect(crossBatchSkip("b", { key: "beauty/face-sun" }, "US", refused)).toBeNull();
    expect(crossBatchSkip("b", nodeByKey("beauty/makeup")!, "JP", refused)).toBeNull();
  });

  it("the 07:00 run asks no page 2 after page 1 came back empty on every attempt", async () => {
    // The date alone is faked in this block; fake the page's backoff waits too
    // (a second useFakeTimers would not reinstall the clock).
    vi.useRealTimers();
    vi.useFakeTimers({ now: new Date("2026-10-08T22:00:00Z") });
    const empty = read(EMPTY_PAGE);
    answer = (url) => (url.includes("amazon.fr") && new URL(url).pathname === "/gp/bestsellers/beauty/" && pageOf(url) === 1 ? respond(empty) : respond(ladderPage(pageOf(url) === 1 ? 1 : 51)));
    const p = run("");
    await vi.runAllTimersAsync();
    const body = await (await p).json();
    vi.useRealTimers();
    expect(calls.filter((u) => u.includes("amazon.fr") && new URL(u).pathname === "/gp/bestsellers/beauty/").map(pageOf)).toEqual([1, 1, 1]);
    const frRoot = body.lanes.find((l: { node: string; marketplace: string }) => l.node === "beauty" && l.marketplace === "FR");
    expect(frRoot.status).toBe("error");
    expect(frRoot.error).toContain("page 2 not asked");
    expect(body.banked).toBe(11);
  });

  it("refuses an unknown batch, and a node asked for in the other batch", async () => {
    expect((await run("?batch=c")).status).toBe(400);
    expect((await run("?node=beauty/makeup&batch=a")).status).toBe(400);
    expect(calls).toEqual([]);
  });

  it("?node= runs that node in its own batch", async () => {
    const body = await (await run("?node=beauty/makeup")).json();
    expect(body.batch).toBe("b");
    expect(fetched()).toEqual(MAKEUP_PAGES);
  });
});
