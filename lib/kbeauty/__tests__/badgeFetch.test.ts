import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { classifyResponse, type FetchedPage } from "../badge";
import { BADGE_USER_AGENT, badgeRequestHeaders, decodeBody, fetchProductPage, requestOnce } from "../badgeFetch";
import { amazonRequestHeaders, FETCH_TIMEOUT_MS, MARKETS } from "../collector";
import { ASIN, JP_ASIN, productPage } from "./badgeFixtures";

/**
 * B4/B9 — the one request (badgeFetch.ts), never sent to Amazon:
 *  · `fetchProductPage` with node:https MOCKED: the address, the headers, one
 *    call, and no call at all for an ASIN that is not one;
 *  · `requestOnce` against a server on 127.0.0.1 (plain http, which the module
 *    allows to this machine only): exactly one request reaches the server for
 *    each call — a 421 included, which Node's fetch would have sent twice — a
 *    3xx is not followed and its body not read, Set-Cookie is dropped, the
 *    headers sent are the pilot's three (its own User-Agent, MooboardBot; the
 *    collector's Accept and Accept-Language) and nothing more, a compressed body is
 *    decoded, and a timeout, a reset before the answer and a body cut short
 *    each come back as what they are.
 * Every socket is fenced to this machine besides (test/setup/noNetwork.ts).
 */

/* ── node:https, mocked: what fetchProductPage asks for ─────────────────── */

const sent = vi.hoisted(() => ({ calls: [] as { url: string; options: Record<string, unknown> }[] }));
vi.mock("node:https", () => {
  const request = (url: URL, options: Record<string, unknown>) => {
    sent.calls.push({ url: url.href, options });
    const req = new EventEmitter() as EventEmitter & { end: () => void };
    // No answer: the request fails as a reset would, so nothing waits on a timer.
    req.end = () => queueMicrotask(() => req.emit("error", Object.assign(new Error("socket hang up"), { name: "Error" })));
    return req;
  };
  return { default: { request }, request };
});
afterEach(() => {
  sent.calls = [];
});

const US = MARKETS.find((m) => m.marketplace === "US")!;
const JP = MARKETS.find((m) => m.marketplace === "JP")!;

describe("badgeRequestHeaders — the pilot names itself (owner decision, 27 Oct)", () => {
  it("is exactly three headers: User-Agent MooboardBot/1.0 (+https://mooboard.xyz), and the collector's Accept and Accept-Language for that market", () => {
    expect(BADGE_USER_AGENT).toBe("MooboardBot/1.0 (+https://mooboard.xyz)");
    for (const m of [US, JP]) {
      const h = badgeRequestHeaders(m);
      const collector = amazonRequestHeaders(m);
      expect(h).toEqual({ "User-Agent": "MooboardBot/1.0 (+https://mooboard.xyz)", "Accept-Language": collector["Accept-Language"], Accept: collector.Accept });
      // Never a browser's User-Agent: not the collector's, nothing a browser sends.
      expect(h["User-Agent"]).not.toBe(collector["User-Agent"]);
      expect(h["User-Agent"]).not.toMatch(/Mozilla|Chrome|Safari|AppleWebKit|Gecko|Firefox|Edg/i);
      expect(Object.keys(h).filter((k) => /^sec-|^dnt$|^upgrade-insecure|^cookie$/i.test(k))).toEqual([]);
    }
    expect(badgeRequestHeaders(US)["Accept-Language"]).toBe("en-US,en;q=0.8");
    expect(badgeRequestHeaders(JP)["Accept-Language"]).toBe("ja-JP,en;q=0.8");
  });
});

describe("fetchProductPage — one https GET to www.{domain}/dp/{ASIN}, the pilot's own headers, a timeout (node:https mocked)", () => {
  it("asks once, for exactly the product address, with exactly badgeRequestHeaders and a timeout signal", async () => {
    const page = await fetchProductPage(US, ASIN);
    expect(sent.calls).toHaveLength(1);
    expect(sent.calls[0].url).toBe("https://www.amazon.com/dp/B0TESTUS01");
    expect(sent.calls[0].options.method).toBe("GET");
    expect(sent.calls[0].options.headers).toEqual(badgeRequestHeaders(US));
    expect((sent.calls[0].options.headers as Record<string, string>)["User-Agent"]).toBe(BADGE_USER_AGENT);
    expect(sent.calls[0].options.signal).toBeInstanceOf(AbortSignal);
    // Nothing that would change who answers or how: no agent, no proxy, no redirect option.
    expect(Object.keys(sent.calls[0].options).sort()).toEqual(["headers", "method", "signal"]);
    expect(page).toMatchObject({ requestUrl: "https://www.amazon.com/dp/B0TESTUS01", failed: "error", failedDetail: "Error" });
    expect(FETCH_TIMEOUT_MS).toBe(20_000);
    await fetchProductPage(JP, JP_ASIN);
    expect(sent.calls[1].url).toBe("https://www.amazon.co.jp/dp/B0TESTJP01");
    expect(sent.calls[1].options.headers).toEqual(badgeRequestHeaders(JP));
    expect((sent.calls[1].options.headers as Record<string, string>)["User-Agent"]).toBe(BADGE_USER_AGENT);
  });

  it("an ASIN that is not one never reaches the network", async () => {
    const page = await fetchProductPage(US, "not-an-asin");
    expect(classifyResponse(page, "US", "not-an-asin")).toMatchObject({ page_state: "error", http_status: null });
    expect(sent.calls).toHaveLength(0);
  });

  it("plain http only to this machine; anything else is refused before any request", async () => {
    expect(await requestOnce("http://example.invalid/dp/B0TESTUS01", {}, 1_000)).toMatchObject({ failed: "error", failedDetail: "not an https address" });
    expect(await requestOnce("ftp://127.0.0.1/x", {}, 1_000)).toMatchObject({ failed: "error", failedDetail: "not an https address" });
    expect(await requestOnce("not a url", {}, 1_000)).toMatchObject({ failed: "error", failedDetail: "not an address" });
    expect(sent.calls).toHaveLength(0);
  });
});

/* ── requestOnce against a server on this machine ────────────────────── */

type Handler = (req: http.IncomingMessage, res: http.ServerResponse) => void;
let handler: Handler = (_req, res) => res.end();
let hits: http.IncomingHttpHeaders[] = [];
let server: http.Server;
let base = "";
beforeAll(async () => {
  server = http.createServer((req, res) => {
    hits.push(req.headers);
    handler(req, res);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
});
const ask = async (h: Handler, timeoutMs = 5_000): Promise<FetchedPage> => {
  hits = [];
  handler = h;
  return requestOnce(`${base}/dp/${ASIN}`, badgeRequestHeaders(US), timeoutMs);
};
/** The answer as it would read from Amazon's own host (the off-site guard reads the address, not the body). */
const asAmazon = (p: FetchedPage) => classifyResponse({ ...p, requestUrl: `https://www.amazon.com/dp/${ASIN}`, url: `https://www.amazon.com/dp/${ASIN}` }, "US", ASIN);

describe("requestOnce — one request per call, whatever the answer (a local server)", () => {
  it("HTTP 421 reaches the server ONCE (Node's fetch would re-send it at once on a new connection) and classifies as an error with its status", async () => {
    const page = await ask((_req, res) => {
      res.writeHead(421, { "content-type": "text/html" });
      res.end("<html>misdirected</html>");
    });
    expect(hits).toHaveLength(1);
    expect(page).toMatchObject({ status: 421, body: "<html>misdirected</html>" });
    expect(asAmazon(page)).toMatchObject({ page_state: "error", http_status: 421 });
  });

  it.each([202, 403, 404, 405, 429, 500, 503])("HTTP %i reaches the server once", async (status) => {
    const page = await ask((_req, res) => {
      res.writeHead(status);
      res.end("x");
    });
    expect(hits).toHaveLength(1);
    expect(page.status).toBe(status);
  });

  it("a 301 (absolute or relative Location) is not followed, its body not read, its Set-Cookie dropped", async () => {
    for (const location of [`${base}/Some-Slug/dp/${ASIN}?th=1`, `/Some-Slug/dp/${ASIN}?th=1`]) {
      const page = await ask((_req, res) => {
        res.writeHead(301, { location, "set-cookie": "session-id=123; Path=/" });
        res.end("<html>moved</html>");
      });
      expect(hits).toHaveLength(1);
      expect(page.status).toBe(301);
      expect(page.body).toBeUndefined();
      expect(page.bodyFailed).toBeUndefined();
      expect(page.headers).not.toHaveProperty("set-cookie");
      expect(page.headers!.location).toBe(location);
      expect(classifyResponse(page, "US", ASIN)).toMatchObject({ page_state: "redirect", http_status: 301, redirect_to: `127.0.0.1:${new URL(base).port}/Some-Slug/dp/${ASIN}` });
    }
  });

  it.each(["US", "JP"] as const)("%s: the server receives exactly the pilot's headers — User-Agent MooboardBot, the collector's Accept and Accept-Language — and nothing of its own: no cookie, no Accept-Encoding, no Sec-*, no client hints", async (market) => {
    const cfg = market === "US" ? US : JP;
    hits = [];
    handler = (_req, res) => res.end("ok");
    await requestOnce(`${base}/dp/${market === "US" ? ASIN : JP_ASIN}`, badgeRequestHeaders(cfg), 5_000);
    expect(hits).toHaveLength(1);
    const h = hits[0];
    expect(h["user-agent"]).toBe("MooboardBot/1.0 (+https://mooboard.xyz)");
    expect(h["accept-language"]).toBe(amazonRequestHeaders(cfg)["Accept-Language"]);
    expect(h.accept).toBe(amazonRequestHeaders(cfg).Accept);
    expect(Object.keys(h).sort()).toEqual(["accept", "accept-language", "connection", "host", "user-agent"]);
  });

  it("a product page comes back whole, as text; Set-Cookie dropped from a 200 too; a compressed body is decoded", async () => {
    const html = productPage();
    const plain = await ask((_req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "set-cookie": ["a=1", "b=2"] });
      res.end(html);
    });
    expect(plain).toMatchObject({ status: 200, body: html });
    expect(plain.headers).not.toHaveProperty("set-cookie");
    expect(asAmazon(plain)).toMatchObject({ page_state: "product", badge_state: "shown", badge_floor: 1000 });
    const jp = productPage({ market: "JP" });
    const zipped = await ask((_req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-encoding": "gzip" });
      res.end(gzipSync(Buffer.from(jp, "utf8")));
    });
    expect(hits).toHaveLength(1);
    expect(zipped.body).toBe(jp);
    // The body's length and sha256 are the bytes as received (compressed here), never the body itself.
    const wire = gzipSync(Buffer.from(jp, "utf8"));
    expect(zipped.bodyBytes).toBe(wire.length);
    expect(zipped.bodySha256).toBe(createHash("sha256").update(wire).digest("hex"));
    expect(plain).toMatchObject({ bodyBytes: Buffer.byteLength(html, "utf8"), bodySha256: createHash("sha256").update(html, "utf8").digest("hex") });
    // A coding it cannot undo is an unread body (an error, a stop), never a guessed text.
    const odd = await ask((_req, res) => {
      res.writeHead(200, { "content-encoding": "zstd" });
      res.end("????");
    });
    expect(odd).toMatchObject({ status: 200, bodyFailed: "error" });
    expect(asAmazon(odd)).toMatchObject({ page_state: "error", http_status: null });
    expect(decodeBody(Buffer.from("plain"), "identity")).toBe("plain");
  });

  it("no answer within the time limit is a timeout; a reset before any answer is an error; a body cut short keeps no status", async () => {
    const slow = await ask(() => undefined, 150);
    expect(hits).toHaveLength(1);
    expect(slow).toMatchObject({ failed: "timeout" });
    expect(classifyResponse(slow, "US", ASIN)).toMatchObject({ page_state: "timeout", http_status: null });
    const reset = await ask((req) => req.socket.destroy());
    expect(hits).toHaveLength(1);
    expect(reset).toMatchObject({ failed: "error" });
    expect(reset.status).toBeUndefined();
    const cut = await ask((req, res) => {
      res.writeHead(200, { "content-type": "text/html", "content-length": "100000" });
      res.write("<html><body>partial");
      setTimeout(() => req.socket.destroy(), 20);
    });
    expect(hits).toHaveLength(1);
    expect(cut).toMatchObject({ status: 200, bodyFailed: "error" });
    expect(cut.body).toBeUndefined();
    expect(asAmazon(cut)).toMatchObject({ page_state: "error", http_status: null });
    const stalled = await ask((_req, res) => {
      res.writeHead(200, { "content-type": "text/html", "content-length": "100000" });
      res.write("<html><body>partial");
    }, 200);
    expect(stalled).toMatchObject({ status: 200, bodyFailed: "timeout" });
    expect(asAmazon(stalled)).toMatchObject({ page_state: "timeout", http_status: null });
  });
});
