import "server-only";

import type { FetchedPage } from "./badge";
import { amazonRequestHeaders, FETCH_TIMEOUT_MS, type MarketConfig } from "./collector";
import { productUrl } from "./marketplaces";

/**
 * "Bought in past month" badge pilot (PRIVATE) — the ONE place a product page
 * is requested (build spec §2). Server-only.
 *
 * Exactly one HTTP request per call, to https://www.{domain}/dp/{ASIN} with no
 * query string, carrying the collector's own headers (`amazonRequestHeaders`,
 * unchanged), no cookies, no sign-in, no session. Redirects are NEVER
 * followed: with `redirect: "manual"` a 3xx comes back as itself, its body
 * unread, and the run stops on it. There is no retry, no rotation of any
 * header, no added delay or variation, no route around anything Amazon
 * answers with: every answer but a product page stops the run and halts the
 * pilot until the owner has reviewed it (badgeRun.ts).
 *
 * The answer is handed over uninterpreted (`FetchedPage`): what it means is
 * `classifyResponse`'s call (badge.ts). Any Set-Cookie header is dropped here,
 * so it is never kept.
 */
export async function fetchProductPage(cfg: MarketConfig, asin: string, timeoutMs: number = FETCH_TIMEOUT_MS): Promise<FetchedPage> {
  const url = productUrl(cfg.marketplace, asin);
  // An ASIN that is not one never reaches the network (the attempt row's own check refuses it first).
  if (!url) return { requestUrl: `https://www.${cfg.domain}/dp/${asin}`, failed: "error", failedDetail: "not a product address" };
  let res: Response;
  try {
    res = await fetch(url, {
      headers: amazonRequestHeaders(cfg),
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    return { requestUrl: url, failed: isTimeout(e) ? "timeout" : "error", failedDetail: errorName(e) };
  }
  const headers: Record<string, string> = {};
  res.headers.forEach((value, name) => {
    if (name.toLowerCase() !== "set-cookie") headers[name.toLowerCase()] = value;
  });
  const page: FetchedPage = { requestUrl: url, status: res.status, headers, url: res.url };
  if (res.status >= 300 && res.status < 400) {
    // Not followed, and its body not read.
    await res.body?.cancel().catch(() => undefined);
    return page;
  }
  try {
    page.body = await res.text();
  } catch (e) {
    page.bodyFailed = isTimeout(e) ? "timeout" : "error";
  }
  return page;
}

function isTimeout(e: unknown): boolean {
  return e instanceof Error && (e.name === "TimeoutError" || (e.name === "AbortError" && /time/i.test(e.message)));
}

/** The thrown error's name only — never a message that might carry an address or a body. */
function errorName(e: unknown): string {
  return e instanceof Error ? e.name : "error";
}
