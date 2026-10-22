import { afterEach, describe, expect, it, vi } from "vitest";
import { bodyMarker, classifyResponse, continuesRun, type Classified, type FetchedPage } from "../badge";
import { fetchProductPage } from "../badgeFetch";
import { BOT_CHECK_RE, FETCH_TIMEOUT_MS, MARKETS, amazonRequestHeaders } from "../collector";
import { ASIN, BOT_CHECK_FIXTURES, botCheckFixture, fetched, JP_ASIN, productPage } from "./badgeFixtures";

/**
 * B4 — every row of §4.1, in order (badge.ts `classifyResponse`), and the one
 * request that produces the answer (badgeFetch.ts), with fetch stubbed: no
 * test reaches Amazon (test/setup/noNetwork.ts).
 */
afterEach(() => vi.unstubAllGlobals());

const US = MARKETS.find((m) => m.marketplace === "US")!;
const JP = MARKETS.find((m) => m.marketplace === "JP")!;
const cls = (p: FetchedPage, market: "US" | "JP" = "US", asin = market === "US" ? ASIN : JP_ASIN) => classifyResponse(p, market, asin);
const stops = (c: Classified) => !continuesRun(c.page_state);

describe("B4 — §4.1, row by row (first match wins)", () => {
  it("1, 2 — no response: error / timeout, no status; both stop", () => {
    expect(cls({ requestUrl: "https://www.amazon.com/dp/B0TESTUS01", failed: "error", failedDetail: "TypeError" })).toMatchObject({ page_state: "error", http_status: null });
    expect(cls({ requestUrl: "https://www.amazon.com/dp/B0TESTUS01", failed: "timeout" })).toMatchObject({ page_state: "timeout", http_status: null });
  });

  it("3 — an AWS WAF answer: the x-amzn-waf-action header, or HTTP 202 / 405, is a bot check marked waf, whatever the body", () => {
    expect(cls(fetched("", { status: 202, headers: { "x-amzn-waf-action": "challenge" } }))).toMatchObject({ page_state: "bot_check", bot_marker: "waf", http_status: 202 });
    expect(cls(fetched("<html>captcha</html>", { status: 405, headers: { "x-amzn-waf-action": "captcha" } }))).toMatchObject({ page_state: "bot_check", bot_marker: "waf", http_status: 405 });
    expect(cls(fetched("", { status: 202 }))).toMatchObject({ page_state: "bot_check", bot_marker: "waf" });
    expect(cls(fetched("", { status: 405 }))).toMatchObject({ page_state: "bot_check", bot_marker: "waf" });
    // A 200 product page carrying the header is a bot check all the same.
    const c = cls(fetched(productPage(), { headers: { "x-amzn-waf-action": "challenge" } }));
    expect(c).toMatchObject({ page_state: "bot_check", bot_marker: "waf", http_status: 200, badge_state: null, served_asin: null });
    expect(c.detail).toBe("bot check (waf challenge, HTTP 200)");
    // A redirect carrying it too: row 3 comes before row 4.
    expect(cls(fetched(undefined, { status: 302, headers: { "x-amzn-waf-action": "challenge", location: "/x" } }))).toMatchObject({ page_state: "bot_check", bot_marker: "waf" });
  });

  it("4 — a 3xx is a redirect, never followed: host and path only (absolute or relative Location), no query or fragment", () => {
    const abs = cls(fetched(undefined, { status: 301, headers: { location: "https://www.amazon.com/Brand-Product/dp/B0TESTUS01?ref=abc&th=1#x" } }));
    expect(abs).toMatchObject({ page_state: "redirect", http_status: 301, redirect_to: "www.amazon.com/Brand-Product/dp/B0TESTUS01" });
    const rel = cls(fetched(undefined, { status: 302, headers: { location: "/Brand-Product/dp/B0TESTUS01/ref=x?psc=1" } }));
    expect(rel).toMatchObject({ page_state: "redirect", http_status: 302, redirect_to: "www.amazon.com/Brand-Product/dp/B0TESTUS01/ref=x" });
    expect(cls(fetched(undefined, { status: 307, headers: {} }))).toMatchObject({ page_state: "redirect", redirect_to: null });
    const long = cls(fetched(undefined, { status: 301, headers: { location: `/${"a".repeat(400)}` } }));
    expect(long.redirect_to!.length).toBe(300);
  });

  it("5 — a body that could not be read: error / timeout, with NO status (the status goes into the reason)", () => {
    const e = cls(fetched(undefined, { status: 200, bodyFailed: "error" }));
    expect(e).toMatchObject({ page_state: "error", http_status: null });
    expect(e.detail).toContain("HTTP 200");
    expect(cls(fetched(undefined, { status: 503, bodyFailed: "timeout" }))).toMatchObject({ page_state: "timeout", http_status: null });
  });

  it("6 — a non-2xx carrying a bot-check marker is a bot check, with the marker: the banked interstitials as 503, and a 404 carrying validateCaptcha", () => {
    for (const name of BOT_CHECK_FIXTURES) {
      const c = cls(fetched(botCheckFixture(name), { status: 503 }));
      expect(c, name).toMatchObject({ page_state: "bot_check", http_status: 503 });
      expect(["validateCaptcha", "automated-access"]).toContain(c.bot_marker);
    }
    expect(cls(fetched(`<form action="/errors/validateCaptcha"></form>`, { status: 404 }))).toMatchObject({ page_state: "bot_check", bot_marker: "validateCaptcha", http_status: 404 });
    expect(cls(fetched("<!-- To discuss automated access to Amazon data please contact api-services-support@amazon.com. -->", { status: 403 }))).toMatchObject({
      page_state: "bot_check", bot_marker: "automated-access", http_status: 403,
    });
  });

  it("7, 8, 9 — 403 / 429 / 503 a refusal; 404 not found; any other non-2xx an error with its status (a 500, a 401)", () => {
    for (const s of [403, 429, 503]) expect(cls(fetched("Service Unavailable", { status: s }))).toMatchObject({ page_state: "http_refusal", http_status: s });
    expect(cls(fetched("Not Found", { status: 404 }))).toMatchObject({ page_state: "not_found", http_status: 404 });
    expect(cls(fetched("oops", { status: 500 }))).toMatchObject({ page_state: "error", http_status: 500 });
    expect(cls(fetched("no", { status: 401 }))).toMatchObject({ page_state: "error", http_status: 401 });
  });

  it("10 — a page answered from another host is off_site (a guard: with manual redirects it is the request's own)", () => {
    expect(cls(fetched(productPage(), { url: "https://smile.amazon.com/dp/B0TESTUS01" }))).toMatchObject({ page_state: "off_site", http_status: 200 });
    expect(cls(fetched(productPage({ market: "JP" }), { market: "JP", url: "https://www.amazon.com/dp/B0TESTJP01" }), "JP")).toMatchObject({ page_state: "off_site" });
  });

  it("11, 12 — a 2xx with no product title: a bot check when it carries a marker (the banked interstitials as 200), else a short page", () => {
    for (const name of BOT_CHECK_FIXTURES) {
      const c = cls(fetched(botCheckFixture(name)));
      expect(c, name).toMatchObject({ page_state: "bot_check", http_status: 200 });
      expect(c.bot_marker).toBe(bodyMarker(botCheckFixture(name)));
    }
    expect(cls(fetched(productPage({ title: false })))).toMatchObject({ page_state: "short_page", http_status: 200, bot_marker: null, badge_state: null });
    expect(cls(fetched(""))).toMatchObject({ page_state: "short_page", http_status: 200 });
  });

  it("13 — no served ASIN: a short page", () => {
    expect(cls(fetched(productPage({ buyBox: null, canonical: null })))).toMatchObject({ page_state: "short_page", served_asin: null });
  });

  it("14 — another variation served: other_asin, and the run goes on; the badge is recorded against the served ASIN", () => {
    const c = cls(fetched(productPage({ buyBox: "B0OTHERVAR", canonical: "B0OTHERVAR" })));
    expect(c).toMatchObject({ page_state: "other_asin", served_asin: "B0OTHERVAR", served_from: "buy_box", badge_state: "shown", badge_floor: 1_000 });
    expect(stops(c)).toBe(false);
  });

  it("15 — the product page; a validateCaptcha in one of its scripts is recorded, as a diagnostic only", () => {
    expect(cls(fetched(productPage()))).toMatchObject({ page_state: "product", http_status: 200, served_from: "buy_box", badge_state: "shown", bot_marker: null });
    const c = cls(fetched(productPage({ scriptMarker: true })));
    expect(c).toMatchObject({ page_state: "product", bot_marker: "validateCaptcha", badge_state: "shown" });
    expect(cls(fetched(productPage({ market: "JP" }), { market: "JP" }), "JP")).toMatchObject({ page_state: "product", badge_floor: 2_000 });
  });

  it("canonical ≠ buy-box → unparsed; canonical only → served_from 'canonical', unparsed", () => {
    expect(cls(fetched(productPage({ canonical: "B0CANONIC1" })))).toMatchObject({ page_state: "product", canonical_asin: "B0CANONIC1", badge_state: "unparsed", badge_floor: null });
    expect(cls(fetched(productPage({ buyBox: null })))).toMatchObject({ page_state: "product", served_from: "canonical", badge_state: "unparsed" });
  });

  it("every answer but a product page (or another variation's) stops; a marker never sits on not_found, error or short_page", () => {
    const answers: FetchedPage[] = [
      { requestUrl: "https://www.amazon.com/dp/B0TESTUS01", failed: "error" },
      fetched(undefined, { status: 301, headers: { location: "/x" } }),
      fetched("x", { status: 503 }),
      fetched("x", { status: 404 }),
      fetched("x", { status: 500 }),
      fetched(productPage({ title: false })),
      fetched(productPage({ title: false, buyBox: null, canonical: null, extraBlock: "validateCaptcha" })),
    ];
    for (const a of answers) {
      const c = cls(a);
      expect(stops(c)).toBe(true);
      if (["not_found", "error", "short_page", "timeout", "redirect", "http_refusal", "off_site"].includes(c.page_state)) expect(c.bot_marker).toBeNull();
    }
  });

  it("names the marker the collector's own pattern matched", () => {
    expect(BOT_CHECK_RE.test("validateCaptcha")).toBe(true);
    expect(bodyMarker("<form action='/errors/validateCaptcha'>")).toBe("validateCaptcha");
    expect(bodyMarker("To discuss automated access to Amazon data")).toBe("automated-access");
    expect(bodyMarker("<p>hello</p>")).toBeNull();
  });
});

describe("the one request (badgeFetch.ts), fetch stubbed", () => {
  type Call = { url: string; init: RequestInit };
  const stub = (answer: (url: string, init: RequestInit) => Promise<Response> | Response) => {
    const calls: Call[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return answer(url, init);
    });
    return calls;
  };

  it("asks https://www.{domain}/dp/{ASIN} once, with the collector's headers, redirect manual, no-store and a timeout", async () => {
    const calls = stub(() => new Response(productPage(), { status: 200 }));
    const page = await fetchProductPage(US, ASIN);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://www.amazon.com/dp/B0TESTUS01");
    expect(calls[0].init).toMatchObject({ redirect: "manual", cache: "no-store", headers: amazonRequestHeaders(US) });
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
    expect(page.status).toBe(200);
    expect(cls(page)).toMatchObject({ page_state: "product" });
    expect(FETCH_TIMEOUT_MS).toBe(20_000);
    const jp = stub(() => new Response(productPage({ market: "JP" }), { status: 200 }));
    await fetchProductPage(JP, JP_ASIN);
    expect(jp[0].url).toBe("https://www.amazon.co.jp/dp/B0TESTJP01");
    expect(jp[0].init.headers).toEqual(amazonRequestHeaders(JP));
  });

  it("a 301 (absolute or relative Location) comes back as itself: fetch called once, the body never read, Set-Cookie dropped", async () => {
    for (const location of ["https://www.amazon.com/Some-Slug/dp/B0TESTUS01?th=1", "/Some-Slug/dp/B0TESTUS01?th=1"]) {
      let bodyRead = false;
      let cancelled = false;
      const body = new ReadableStream(
        {
          pull(c) {
            bodyRead = true;
            c.enqueue(new TextEncoder().encode("<html>moved</html>"));
            c.close();
          },
          cancel() {
            cancelled = true;
          },
        },
        { highWaterMark: 0 },
      );
      const calls = stub(() => new Response(body, { status: 301, headers: { location, "set-cookie": "session-id=123" } }));
      const page = await fetchProductPage(US, ASIN);
      expect(calls).toHaveLength(1);
      expect(page.body).toBeUndefined();
      expect(page.headers).not.toHaveProperty("set-cookie");
      expect(bodyRead).toBe(false);
      expect(cancelled).toBe(true);
      expect(cls(page)).toMatchObject({ page_state: "redirect", redirect_to: "www.amazon.com/Some-Slug/dp/B0TESTUS01" });
    }
  });

  it("a throw before any answer is an error; a timeout is a timeout; a body that fails mid-read leaves the status out", async () => {
    stub(() => {
      throw new TypeError("fetch failed");
    });
    expect(cls(await fetchProductPage(US, ASIN))).toMatchObject({ page_state: "error", http_status: null });
    stub(() => {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    });
    expect(cls(await fetchProductPage(US, ASIN))).toMatchObject({ page_state: "timeout", http_status: null });
    stub(
      () =>
        new Response(
          new ReadableStream({
            start(c) {
              c.error(new Error("reset"));
            },
          }),
          { status: 200 },
        ),
    );
    const broken = await fetchProductPage(US, ASIN);
    expect(broken.bodyFailed).toBe("error");
    expect(cls(broken)).toMatchObject({ page_state: "error", http_status: null });
  });

  it("an ASIN that is not one never reaches the network", async () => {
    const calls = stub(() => new Response("x"));
    expect(cls(await fetchProductPage(US, "not-an-asin"), "US", "not-an-asin")).toMatchObject({ page_state: "error" });
    expect(calls).toHaveLength(0);
  });
});
