import "server-only";

import { createHash } from "node:crypto";
import http from "node:http";
import https from "node:https";
import { brotliDecompressSync, gunzipSync, inflateRawSync, inflateSync } from "node:zlib";
import type { FetchedPage } from "./badge";
import { FETCH_TIMEOUT_MS, type MarketConfig } from "./collector";
import { productUrl } from "./marketplaces";

/** The pilot's User-Agent: it names the pilot and where to read about it, and never imitates a browser (owner decision, 27 Oct). */
export const BADGE_USER_AGENT = "MooboardBot/1.0 (+https://mooboard.xyz)";

/**
 * The pilot's request headers, all three of them: `BADGE_USER_AGENT`, and the
 * collector's Accept and Accept-Language for that market (the same values its
 * `amazonRequestHeaders` sends, written out here so this module never reaches
 * for the collector's browser User-Agent). Nothing is added to them.
 */
export function badgeRequestHeaders(cfg: MarketConfig): Record<string, string> {
  return {
    "User-Agent": BADGE_USER_AGENT,
    "Accept-Language": `${cfg.locale},en;q=0.8`,
    Accept: "text/html,application/xhtml+xml",
  };
}

/**
 * "Bought in past month" badge pilot (PRIVATE) — the ONE place a product page
 * is requested (build spec §2). Server-only.
 *
 * Exactly one HTTP request per call, to https://www.{domain}/dp/{ASIN} with no
 * query string, carrying the pilot's own three headers (`badgeRequestHeaders`):
 * a User-Agent that names the pilot, `BADGE_USER_AGENT`, and never a
 * browser's; the collector's Accept and Accept-Language for that market; and
 * nothing else — no cookies, no sign-in, no session, no header that imitates a
 * browser (no Sec-*, no client hints).
 *
 * WHO ASKS (owner decision, 27 Oct). The pilot names itself:
 * `MooboardBot/1.0 (+https://mooboard.xyz)`. robots.txt on amazon.com and
 * amazon.co.jp names no MooboardBot group, so the group for every other
 * robot (`*`) governs it, and that group allows /dp/{ASIN} (it disallows only /dp/
 * shipping, twister-update, manual-submit, e-mail-friend, product-availability
 * and rate-this-item). Amazon may refuse a bot so named; a refusal is
 * classified as any other (badge.ts) and, like every answer but a product
 * page, stops the run and halts the pilot. There is no fallback to a
 * browser's User-Agent — ever. The daily best-seller collector is not part of
 * this decision: its own headers (`amazonRequestHeaders`, collector.ts) are
 * unchanged, and this module neither imports nor calls them.
 *
 * Redirects are NEVER followed: a 3xx comes back as itself, its body unread,
 * and the run stops on it. There is no retry, no rotation of any header, no
 * added delay or variation, no route around anything Amazon answers with:
 * every answer but a product page stops the run and halts the pilot until the
 * owner has reviewed it (badgeRun.ts).
 *
 * WHY node:https AND NOT fetch, from review round 2. Node's built-in fetch
 * follows the fetch standard, which sends a request a second time, on a new
 * connection and with no pause, when the answer is HTTP 421 (verified locally
 * against a 127.0.0.1 server on Node 24: one fetch call, two requests
 * received). One ASIN must be exactly one request, so the pilot uses Node's
 * plain HTTP client, which has no such rule and never follows a redirect: the
 * status, the headers and the body come back as Amazon sent them. It keeps no
 * cookie and uses no HTTP cache, and Next's patched fetch is not involved. The
 * request carries exactly `badgeRequestHeaders(cfg)` (fetch would have added
 * its own Accept-Encoding and Sec-Fetch-Mode; this asks for nothing more), so
 * Amazon answers uncompressed — a compressed body is decoded all the same, and
 * one that cannot be decoded is an unread body (an error, a stop).
 *
 * The answer is handed over uninterpreted (`FetchedPage`): what it means is
 * `classifyResponse`'s call (badge.ts). Any Set-Cookie header is dropped here.
 * The body's length in bytes and its sha256 are taken over the bytes as
 * received; the body itself is read, never kept (badge.ts: no page text is
 * kept).
 */
export async function fetchProductPage(cfg: MarketConfig, asin: string, timeoutMs: number = FETCH_TIMEOUT_MS): Promise<FetchedPage> {
  const url = productUrl(cfg.marketplace, asin);
  // An ASIN that is not one never reaches the network (the attempt row's own check refuses it first).
  if (!url) return { requestUrl: `https://www.${cfg.domain}/dp/${asin}`, failed: "error", failedDetail: "not a product address" };
  return requestOnce(url, badgeRequestHeaders(cfg), timeoutMs);
}

/** Plain http is allowed to this machine only: the module's own test, against a local server (badgeFetch.test.ts). */
const THIS_MACHINE = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

/**
 * One GET, sent once: https (or plain http to this machine only), `headers`
 * as given, a timeout of `timeoutMs` over the whole answer. Never retried,
 * never redirected. Exported for the module's test against a local server;
 * the pilot calls it only through `fetchProductPage`.
 */
export function requestOnce(url: string, headers: Readonly<Record<string, string>>, timeoutMs: number): Promise<FetchedPage> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return Promise.resolve({ requestUrl: url, failed: "error", failedDetail: "not an address" });
  }
  const client = u.protocol === "https:" ? https : u.protocol === "http:" && THIS_MACHINE.has(u.hostname) ? http : null;
  if (!client) return Promise.resolve({ requestUrl: url, failed: "error", failedDetail: "not an https address" });
  const signal = AbortSignal.timeout(timeoutMs);
  const timedOut = (e?: unknown) => signal.aborted || isTimeout(e);

  return new Promise<FetchedPage>((resolve) => {
    let settled = false;
    const done = (p: FetchedPage) => {
      if (settled) return;
      settled = true;
      resolve(p);
    };
    /** The answer once its status and headers are in; null before. */
    let page: FetchedPage | null = null;
    const bodyBroken = (e?: unknown) => {
      // Nothing changes an answer already handed over (a 3xx's own close, or a close after the body's end).
      if (!page || settled) return;
      page.bodyFailed = timedOut(e) ? "timeout" : "error";
      done(page);
    };
    const onError = (e: unknown) => {
      // After the status arrived, a failure is a body that could not be read (its status kept for the reason only).
      if (page) bodyBroken(e);
      else done({ requestUrl: url, failed: timedOut(e) ? "timeout" : "error", failedDetail: timedOut(e) ? "TimeoutError" : errorName(e) });
    };

    let req: http.ClientRequest;
    try {
      req = client.request(u, { method: "GET", headers: { ...headers }, signal }, (res) => {
        const kept: Record<string, string> = {};
        for (const [name, value] of Object.entries(res.headers)) {
          if (value == null || name.toLowerCase() === "set-cookie") continue;
          kept[name.toLowerCase()] = Array.isArray(value) ? value.join(", ") : value;
        }
        const status = res.statusCode ?? 0;
        page = { requestUrl: url, status, headers: kept, url };
        if (status >= 300 && status < 400) {
          // Not followed, and its body not read.
          const answered = page;
          res.destroy();
          done(answered);
          return;
        }
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => {
          const answered = page!;
          const raw = Buffer.concat(chunks);
          answered.bodyBytes = raw.length;
          answered.bodySha256 = createHash("sha256").update(raw).digest("hex");
          try {
            answered.body = decodeBody(raw, kept["content-encoding"]);
          } catch {
            answered.bodyFailed = "error";
          }
          done(answered);
        });
        res.on("error", bodyBroken);
        res.on("close", () => {
          if (!res.complete) bodyBroken();
        });
      });
    } catch (e) {
      onError(e);
      return;
    }
    req.on("error", onError);
    req.end();
  });
}

/** A body as text: any content coding undone (gzip, deflate, br), then UTF-8, as fetch's text() reads it. */
export function decodeBody(raw: Buffer, contentEncoding: string | undefined): string {
  let b = raw;
  const codings = (contentEncoding ?? "")
    .toLowerCase()
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s && s !== "identity");
  for (const c of codings.reverse()) {
    if (c === "gzip" || c === "x-gzip") b = gunzipSync(b);
    else if (c === "br") b = brotliDecompressSync(b);
    else if (c === "deflate") {
      try {
        b = inflateSync(b);
      } catch {
        b = inflateRawSync(b);
      }
    } else throw new Error(`unknown content coding: ${c}`);
  }
  return new TextDecoder("utf-8").decode(b);
}

function isTimeout(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  const cause = (e as { cause?: unknown }).cause;
  return e.name === "TimeoutError" || (e.name === "AbortError" && (/time/i.test(e.message) || (cause instanceof Error && cause.name === "TimeoutError")));
}

/** The thrown error's name only — never a message that might carry an address or a body. */
function errorName(e: unknown): string {
  return e instanceof Error ? e.name : "error";
}
