import { BOT_CHECK_RE } from "./collector";
import { MARKETS } from "./marketplaces";

/**
 * "Bought in past month" badge pilot (PRIVATE) — what one product-page answer
 * is, and what its badge says. Pure: no request, no store, no clock.
 *
 * WHAT THE BADGE IS. Amazon's own rounded figure, shown on the page of one
 * variation (the one the page displays), on one Amazon store, over a month it
 * does not define. Third parties report it as per variation (child ASIN) and
 * across all sellers; Amazon does not say whether it covers the variation or
 * its family (an owner question). "A broad estimate" is Amazon's word for the
 * US figure only (a Seller Central reply, read as a search snippet); Japan's
 * is Amazon Japan's own rounded figure, worded in 点 (items) bought, the
 * lowest value of its bucket, never a count of units sold. Never units sold,
 * never summed, never multiplied by a price, and a US figure is never set
 * beside a Japanese one. Every value is the MINIMUM Amazon's text gives
 * ("1K+" → 1,000), printed as a floor (≥1,000) — the lowest value of Amazon's
 * bucket, a floor of Amazon's figure, not of purchases — with the badge text
 * as matched quoted beside it. An ASIN with no badge is "absent", never
 * "under 50".
 *
 * Nothing here is public: the pilot's results go to a private maintainer
 * report only (scripts/kbeauty-badge-report.mjs). No component and no public
 * route imports this module (pinned by badgePins.test.ts).
 *
 * The rules are the pilot's build spec's (v3, kept with the owner, not in the
 * repo; §4 is its parse rules, §4.1 the classification table):
 *  · `classifyResponse` — the 15 rows of §4.1, in order, first match wins.
 *    Every answer but a product page (or another variation's) STOPS the run
 *    and halts the pilot until the owner reviews it.
 *  · `parseBadge` — the product block only (§4.2), per-locale patterns
 *    (§4.3), the verdicts of §4.4. Any text the patterns do not match exactly
 *    is "unparsed", never a guessed number.
 *  · `trimProductPage` — the evidence kept for a product page (§4.5): the
 *    title, the canonical link, the ASIN input, the product block and a little
 *    context around each badge-like text. No reviews, nothing personal. A
 *    re-parse of the trimmed page agrees with the parse of the whole page.
 *  · `evidenceDocument` — what is kept for any answer: a product page trimmed;
 *    any other page that carries a product title trimmed the same way; any
 *    other body whole, but never past the first review markup.
 */

/* ── Vocabulary ──────────────────────────────────────────────────────── */

/** The two stores the pilot reads. */
export const BADGE_MARKETS = ["US", "JP"] as const;
export type BadgeMarket = (typeof BADGE_MARKETS)[number];

export function isBadgeMarket(m: string | null | undefined): m is BadgeMarket {
  return m === "US" || m === "JP";
}

/** What came back (`page_state`). Only the first two let a run go on. */
export type PageState =
  | "product"
  | "other_asin"
  | "redirect"
  | "bot_check"
  | "http_refusal"
  | "not_found"
  | "short_page"
  | "timeout"
  | "error"
  | "off_site";

export const PAGE_STATES: readonly PageState[] = [
  "product", "other_asin", "redirect", "bot_check", "http_refusal", "not_found", "short_page", "timeout", "error", "off_site",
];

/** The two answers a run continues after; every other answer stops it. */
export function continuesRun(state: PageState): boolean {
  return state === "product" || state === "other_asin";
}

export type BadgeState = "shown" | "absent" | "unparsed";
/** Which bot-check marker matched: the collector's two body markers, or an AWS WAF answer. */
export type BotMarker = "validateCaptcha" | "automated-access" | "waf";
/** Where the displayed variation's ASIN was read: the buy-box / add-to-cart input, or (only without it) the canonical link. */
export type ServedFrom = "buy_box" | "canonical";

/* ── One answer, as the request made it (badgeFetch.ts) ──────────────── */

/**
 * What one request came back with, uninterpreted. `failed` when no response
 * arrived at all; otherwise the status, the headers (lower-case names, any
 * Set-Cookie already dropped), the response URL and — except for a 3xx, whose
 * body is never read — the body, or `bodyFailed` when reading it failed.
 */
export interface FetchedPage {
  requestUrl: string;
  /** No response: the request threw ("error") or timed out ("timeout") before one arrived. */
  failed?: "error" | "timeout";
  /** The thrown error's name, for the stop's reason (never a key or a body). */
  failedDetail?: string;
  status?: number;
  headers?: Record<string, string>;
  /** The response URL; with redirects never followed it is the request URL. */
  url?: string;
  body?: string;
  bodyFailed?: "error" | "timeout";
}

/** One answer, classified: the observation row's response columns, and a reason for a stop. */
export interface Classified {
  page_state: PageState;
  http_status: number | null;
  bot_marker: BotMarker | null;
  redirect_to: string | null;
  served_asin: string | null;
  served_from: ServedFrom | null;
  canonical_asin: string | null;
  badge_state: BadgeState | null;
  badge_text: string | null;
  badge_floor: number | null;
  region_hits: number | null;
  page_hits: number | null;
  /** What came back, in words, for the end row's reason ("bot check (waf, HTTP 202)"). */
  detail: string;
}

const ASIN_RE = /^[A-Z0-9]{10}$/;

/* ── §4.1 Classifying the response ───────────────────────────────────── */

const NONE = {
  bot_marker: null, redirect_to: null, served_asin: null, served_from: null, canonical_asin: null,
  badge_state: null, badge_text: null, badge_floor: null, region_hits: null, page_hits: null,
} as const;

/** The host a market's pages must come from: www.{domain}. */
export function badgeHost(market: BadgeMarket): string {
  const cfg = MARKETS.find((m) => m.marketplace === market);
  if (!cfg) throw new Error(`no marketplace ${market}`);
  return `www.${cfg.domain}`;
}

/** Which body marker a page carries — the collector's own two (BOT_CHECK_RE) — or null. */
export function bodyMarker(html: string): Exclude<BotMarker, "waf"> | null {
  const m = BOT_CHECK_RE.exec(html);
  if (!m) return null;
  return m[0].toLowerCase() === "validatecaptcha" ? "validateCaptcha" : "automated-access";
}

/** A 3xx's Location, resolved against the request: host and path only, no query or fragment, at most 300 characters. */
export function redirectTarget(location: string | undefined, requestUrl: string): string | null {
  if (!location) return null;
  try {
    const u = new URL(location, requestUrl);
    return `${u.host}${u.pathname}`.slice(0, 300);
  } catch {
    return null;
  }
}

/**
 * One answer, classified by §4.1's rows in order (first match wins):
 *   1 threw before any response → error · 2 timed out before any → timeout ·
 *   3 an `x-amzn-waf-action` header, or HTTP 202 / 405 → bot_check (waf) ·
 *   4 any 3xx → redirect (never followed; its body never read) ·
 *   5 the body could not be read → error / timeout, with no status ·
 *   6 any other non-2xx carrying a bot-check marker → bot_check ·
 *   7 403 / 429 / 503 → http_refusal · 8 404 → not_found · 9 any other
 *   non-2xx → error · 10 answered from another host → off_site · 11–15 a 2xx
 *   body (`parseBadge`): a bot check, a short page, another variation, or the
 *   product.
 */
export function classifyResponse(page: FetchedPage, market: BadgeMarket, asin: string): Classified {
  // 1, 2 — no response at all.
  if (page.failed === "timeout") return { ...NONE, page_state: "timeout", http_status: null, detail: "no response within the time limit" };
  if (page.failed || page.status == null) return { ...NONE, page_state: "error", http_status: null, detail: `no response (${page.failedDetail ?? "network error"})` };
  const status = page.status;
  const headers = page.headers ?? {};
  // 3 — an AWS WAF challenge or CAPTCHA, whatever else the answer holds.
  if (headers["x-amzn-waf-action"] != null || status === 202 || status === 405) {
    const action = headers["x-amzn-waf-action"];
    return { ...NONE, page_state: "bot_check", http_status: status, bot_marker: "waf", detail: `bot check (waf${action ? ` ${action}` : ""}, HTTP ${status})` };
  }
  // 4 — a redirect: recorded, never followed.
  if (status >= 300 && status < 400) {
    const to = redirectTarget(headers.location, page.requestUrl);
    return { ...NONE, page_state: "redirect", http_status: status, redirect_to: to, detail: `redirect (HTTP ${status}${to ? ` to ${to}` : ", no Location"})` };
  }
  // 5 — an answer whose body could not be read: the status is kept for the reason only.
  if (page.bodyFailed || page.body == null) {
    const how = page.bodyFailed === "timeout" ? "timeout" : "error";
    return { ...NONE, page_state: how, http_status: null, detail: `HTTP ${status} answered, then its body could not be read (${how})` };
  }
  const body = page.body;
  const ok = status >= 200 && status < 300;
  if (!ok) {
    // 6 — a refusal page carrying the bot check's markers.
    const marker = bodyMarker(body);
    if (marker) return { ...NONE, page_state: "bot_check", http_status: status, bot_marker: marker, detail: `bot check (${marker}, HTTP ${status})` };
    // 7, 8, 9
    if (status === 403 || status === 429 || status === 503) return { ...NONE, page_state: "http_refusal", http_status: status, detail: `HTTP ${status}` };
    if (status === 404) return { ...NONE, page_state: "not_found", http_status: 404, detail: "HTTP 404" };
    return { ...NONE, page_state: "error", http_status: status, detail: `HTTP ${status}` };
  }
  // 10 — a guard: with redirects never followed, the answer comes from the request's own host.
  let host = "";
  try {
    host = new URL(page.url || page.requestUrl).host;
  } catch {
    host = "";
  }
  if (host !== badgeHost(market)) return { ...NONE, page_state: "off_site", http_status: status, detail: `answered from ${host || "an unreadable address"}` };
  // 11–15 — the page itself.
  const p = parseBadge(body, market, asin);
  const base = {
    http_status: status,
    bot_marker: p.bot_marker,
    redirect_to: null,
    served_asin: p.served_asin,
    served_from: p.served_from,
    canonical_asin: p.canonical_asin,
  };
  if (p.page_state === "bot_check") return { ...NONE, ...base, page_state: "bot_check", detail: `bot check (${p.bot_marker}, HTTP ${status})` };
  if (p.page_state === "short_page") return { ...NONE, ...base, page_state: "short_page", detail: `short page (${p.shortWhy}, HTTP ${status})` };
  return {
    ...base,
    page_state: p.page_state,
    badge_state: p.badge_state,
    badge_text: p.badge_text,
    badge_floor: p.badge_floor,
    region_hits: p.region_hits,
    page_hits: p.page_hits,
    detail: p.page_state === "other_asin" ? `another variation (${p.served_asin}) served` : "product page",
  };
}

/* ── §4.1 rows 11–15, §4.2–4.4: the page ─────────────────────────────── */

/** A 2xx body, read (§4.1 rows 11–15 and §4.4). */
export interface ParsedPage {
  page_state: "product" | "other_asin" | "short_page" | "bot_check";
  /** A body marker: what makes a page without a title a bot check; on a product page, a diagnostic only. */
  bot_marker: Exclude<BotMarker, "waf"> | null;
  served_asin: string | null;
  served_from: ServedFrom | null;
  canonical_asin: string | null;
  /** The buy-box input's ASIN, when there is one. */
  buy_box_asin: string | null;
  badge_state: BadgeState | null;
  badge_text: string | null;
  badge_floor: number | null;
  region_hits: number | null;
  page_hits: number | null;
  /** Why a page is short. */
  shortWhy?: "no product title" | "no served ASIN";
  /** Diagnostics for the report's parser check. */
  region?: RegionRead;
}

/** What the product block held, for the report's parser check. */
export interface RegionRead {
  /** How the block ended: at a price-block marker, at the 60,000-character cap, or before review markup. */
  end: "price" | "cap" | "reviews";
  ratingsAnchor: boolean;
  otherLocale: boolean;
  /** Badge-like texts the strict pattern did not read (each makes the verdict "unparsed"). */
  unread: number;
  /** Each strict hit's minimum, in order. */
  floors: number[];
}

const PRODUCT_TITLE_RE = /\bid\s*=\s*["']productTitle["']/;

/** The buy-box / add-to-cart input's ASIN: the first `id="ASIN"` input, else the first `name="ASIN"` one; null when its value is not an ASIN. */
export function buyBoxInput(html: string): { tag: string; asin: string | null } | null {
  let byName: string | null = null;
  for (const m of html.matchAll(/<input\b[^>]*>/gi)) {
    const tag = m[0];
    if (/\bid\s*=\s*["']ASIN["']/.test(tag)) return { tag, asin: inputValue(tag) };
    if (byName == null && /\bname\s*=\s*["']ASIN["']/.test(tag)) byName = tag;
  }
  return byName == null ? null : { tag: byName, asin: inputValue(byName) };
}

function inputValue(tag: string): string | null {
  const v = /\bvalue\s*=\s*["']([^"']*)["']/.exec(tag)?.[1] ?? null;
  return v != null && ASIN_RE.test(v) ? v : null;
}

/** The first canonical link, and the ASIN its /dp/ path names (null when it names none). */
export function canonicalLink(html: string): { tag: string; asin: string | null } | null {
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/\brel\s*=\s*["']canonical["']/i.test(tag)) continue;
    const href = /\bhref\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1] ?? "";
    const asin = /\/dp\/([A-Z0-9]{10})(?![A-Za-z0-9])/.exec(href)?.[1] ?? null;
    return { tag, asin };
  }
  return null;
}

/**
 * The served ASIN (§4.1): the buy-box input first; only without it, the
 * canonical link. The canonical ASIN is recorded whenever there is one.
 */
export function servedAsin(html: string): { served_asin: string | null; served_from: ServedFrom | null; canonical_asin: string | null; buy_box_asin: string | null } {
  const box = buyBoxInput(html)?.asin ?? null;
  const canonical = canonicalLink(html)?.asin ?? null;
  if (box) return { served_asin: box, served_from: "buy_box", canonical_asin: canonical, buy_box_asin: box };
  if (canonical) return { served_asin: canonical, served_from: "canonical", canonical_asin: canonical, buy_box_asin: null };
  return { served_asin: null, served_from: null, canonical_asin: null, buy_box_asin: null };
}

/** The ids that end the product block: the price block's (§4.2). */
export const REGION_END_IDS = ["corePriceDisplay_desktop_feature_div", "corePrice_desktop", "corePrice_feature_div", "apex_desktop"] as const;
/** Without one, the block ends this many characters after its start. */
export const REGION_CAP = 60_000;
/**
 * Review markup and the names on reviews — the reviews section's id, the
 * `cm-cr` prefix its elements carry, a review's hooks and text, and a
 * profile name (review round 2: a block with no price marker ran on to its
 * 60,000-character cap and kept a reviewer's name). The block never runs into
 * any of it: it is not the product block, and the evidence must never hold a
 * review or a reviewer's name. A block cut here can never read "absent" (see
 * `parseBadge`). The trim's context windows end at it too (`trimProductPage`).
 * Narrower than the private markup below (`PRIVATE_IDS_RE`,
 * `PRIVATE_HOOKS_RE`), which also reads a bare "customerReviews" (the star
 * summary's own link, `href="#customerReviews"`, carries it inside the block),
 * a video card's and a Q&A block's ids, and the hooks in any case: none of
 * those ends the block.
 */
const REVIEW_MARKUP_RE = /\bid\s*=\s*["']customerReviews["']|cm-cr|customer_review|data-hook\s*=\s*["']review|a-profile-name|review-text/;
/** Where a trimmed page's copy of the block ends, and how the whole page's block ended. */
const TRIM_END_RE = /<div id="mooboard-region-end" data-end="(price|cap|reviews)"><\/div>/;
const RATINGS_ANCHOR_RE = /\bid\s*=\s*["'](?:averageCustomerReviews|acrCustomerReviewText)["']/;

/** The start of the tag holding `index` (the `<` before it), or `index` itself. */
function tagStart(html: string, index: number): number {
  const lt = html.lastIndexOf("<", index);
  const gt = html.lastIndexOf(">", index);
  return lt > gt ? lt : index;
}

/**
 * The product block (§4.2): from the tag carrying `id="productTitle"` to the
 * first price-block marker after it — or 60,000 characters on — and never
 * into review markup. Null on a page with no product title.
 */
export function badgeRegion(html: string): { start: number; end: number; how: RegionRead["end"] } | null {
  const t = PRODUCT_TITLE_RE.exec(html);
  if (!t) return null;
  const start = tagStart(html, t.index);
  const after = html.slice(start);
  // A trimmed page (`trimProductPage`) closes its copy of the block with a marker saying how the whole page's block ended.
  const own = TRIM_END_RE.exec(after);
  let end = start + REGION_CAP;
  let how: RegionRead["end"] = "cap";
  for (const id of REGION_END_IDS) {
    const m = new RegExp(`\\bid\\s*=\\s*["']${id}["']`).exec(after);
    if (m) {
      const at = tagStart(html, start + m.index);
      if (at > start && at < end) {
        end = at;
        how = "price";
      }
    }
  }
  const rv = REVIEW_MARKUP_RE.exec(after);
  if (rv) {
    const at = tagStart(html, start + rv.index);
    if (at > start && at < end) {
      end = at;
      how = "reviews";
    }
  }
  if (own && start + own.index <= end) {
    end = start + own.index;
    how = own[1] as RegionRead["end"];
  }
  return { start, end: Math.min(end, html.length), how };
}

/**
 * Script and style elements out, until none is left (so it is the same on a
 * page already stripped). A script or style left open — a block whose end
 * fell inside one — runs to the end of the text, as a browser reads it
 * (final round 4), so no part of its code is read or kept.
 */
export function stripScripts(html: string): string {
  let prev = "";
  let s = html;
  while (s !== prev) {
    prev = s;
    s = s.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, " ").replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, " ");
  }
  return s.replace(/<(?:script|style)\b[^>]*>[\s\S]*$/i, " ");
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decode(s: string): string {
  return s.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED[body.toLowerCase()] ?? whole;
  });
}

/** §4.2's text normalisation: scripts and styles out, every tag a space, entities decoded, NFKC, whitespace collapsed. */
export function normalizeText(html: string): string {
  return decode(stripScripts(html).replace(/<[^>]*>/g, " "))
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim();
}

/** §4.3 — the strict pattern per locale. Capture 1: the number; capture 2: its unit (K / M, or 万). */
const NUMBER = String.raw`(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)`;
const STRICT: Record<BadgeMarket, () => RegExp> = {
  US: () => new RegExp(String.raw`${NUMBER}\s?([KkMm])?\s?\+\s*bought\s+in\s+(?:the\s+)?past\s+month`, "g"),
  JP: () => new RegExp(String.raw`過去\s*1\s*[かヶヵカケ]\s*月\s*で?\s*${NUMBER}\s*(万)?\s*点以上\s*(?:購入|お買い上げ|売れ)`, "g"),
};
/**
 * A badge-like text, loosely: any that the strict pattern does not read makes the verdict "unparsed" — never "absent".
 * The US's takes any period, not the month alone (final review round 1): an archived amazon.com page also prints
 * "10K+ bought in past week" (in its quick view, outside the block); inside the block, a week's or a number of days'
 * wording is a badge the pattern does not read — unparsed, never read as no badge.
 */
const LOOSE: Record<BadgeMarket, () => RegExp> = {
  US: () => /bought\s+in\s+(?:the\s+)?(?:past|last)\s+(?:month|week|\d+\s+days?)/gi,
  JP: () => /過去\s*\S{0,3}\s*[かヶヵカケ]\s*月/g,
};
/** Other locales' badge texts (§4.3): any of them in the block makes the verdict "unparsed". */
const OTHER_LOCALES = /comprados el mes pasado|im letzten Monat gekauft|achetés au cours du mois dernier|gekocht in de afgelopen maand/i;

/** A strict hit's minimum: the number × its unit, when that is a whole number of at least 1; else null. */
function floorOf(market: BadgeMarket, num: string, unit: string | undefined): number | null {
  const n = Number(num.replace(/,/g, ""));
  const mult = market === "US" ? (unit == null ? 1 : /k/i.test(unit) ? 1_000 : 1_000_000) : unit === "万" ? 10_000 : 1;
  const v = n * mult;
  const r = Math.round(v);
  return Number.isFinite(v) && Math.abs(v - r) < 1e-6 && r >= 1 ? r : null;
}

/** The strict hits in normalised text: each match's text and its minimum (null when not a whole number ≥ 1). */
export function badgeHits(text: string, market: BadgeMarket): { text: string; floor: number | null }[] {
  return [...text.matchAll(STRICT[market]())].map((m) => ({ text: m[0], floor: floorOf(market, m[1], m[2]) }));
}

function looseCount(text: string, market: BadgeMarket): number {
  return [...text.matchAll(LOOSE[market]())].length;
}

/**
 * A 2xx body read (§4.1 rows 11–15, §4.2–4.4): a bot check or a short page
 * when there is no product title; a short page with no served ASIN; another
 * variation, or the product, with its verdict:
 *   · served from the canonical link only, or canonical ≠ buy-box → unparsed;
 *   · another locale's badge text in the block, a badge-like text the
 *     pattern does not read, or a minimum that is not a whole number → unparsed;
 *   · ≥ 1 hit, one minimum → shown; hits with different minimums → unparsed;
 *   · no hit, the ratings anchor in the block, and a block that did not stop
 *     at review markup → absent; otherwise unparsed.
 */
export function parseBadge(html: string, market: BadgeMarket, asin: string): ParsedPage {
  const marker = bodyMarker(html);
  const served = servedAsin(html);
  const empty = { badge_state: null, badge_text: null, badge_floor: null, region_hits: null, page_hits: null } as const;
  const region = badgeRegion(html);
  if (!region) {
    // 11, 12 — no product title.
    return marker
      ? { page_state: "bot_check", bot_marker: marker, ...served, ...empty }
      : { page_state: "short_page", bot_marker: null, ...served, ...empty, shortWhy: "no product title" };
  }
  // 13 — no served ASIN. (A marker here makes the page a bot check: a marker never sits on a short page.)
  if (!served.served_asin) {
    return marker
      ? { page_state: "bot_check", bot_marker: marker, ...served, ...empty }
      : { page_state: "short_page", bot_marker: null, ...served, ...empty, shortWhy: "no served ASIN" };
  }
  const page_state = served.served_asin === asin ? "product" : "other_asin";

  const blockHtml = stripScripts(html.slice(region.start, region.end));
  const text = normalizeText(blockHtml);
  const hits = badgeHits(text, market);
  const other: BadgeMarket = market === "US" ? "JP" : "US";
  const otherLocale = OTHER_LOCALES.test(text) || looseCount(text, other) > 0;
  const unread = Math.max(0, looseCount(text, market) - hits.length);
  const ratingsAnchor = RATINGS_ANCHOR_RE.test(blockHtml);
  const floors = hits.map((h) => h.floor ?? NaN);
  const pageHits = badgeHits(normalizeText(html), market).length;

  const unconfirmed = served.served_from === "canonical" || (served.canonical_asin != null && served.buy_box_asin != null && served.canonical_asin !== served.buy_box_asin);
  let badge_state: BadgeState;
  let badge_text: string | null = null;
  let badge_floor: number | null = null;
  if (unconfirmed || otherLocale || unread > 0 || hits.some((h) => h.floor == null)) badge_state = "unparsed";
  else if (hits.length >= 1) {
    if (hits.every((h) => h.floor === hits[0].floor)) {
      badge_state = "shown";
      badge_text = hits[0].text.slice(0, 200);
      badge_floor = hits[0].floor;
    } else badge_state = "unparsed";
  } else badge_state = ratingsAnchor && region.how !== "reviews" ? "absent" : "unparsed";

  return {
    page_state,
    bot_marker: marker,
    ...served,
    badge_state,
    badge_text,
    badge_floor,
    region_hits: hits.length,
    page_hits: pageHits,
    region: { end: region.how, ratingsAnchor, otherLocale, unread, floors },
  };
}

/* ── §4.5 Evidence ───────────────────────────────────────────────────── */

export const TRIMMED_MARK = "<!-- mooboard: trimmed product page -->";
/** Context kept around each badge-like text on the whole page, and how many. */
export const TRIM_CONTEXT = 1_500;
export const TRIM_SNIPPETS = 10;
/**
 * Where a snippet's context starts: badge-like text only — the whole-page hits
 * of §4.5 — never any "bought" (final round 3: a customer's "I bought this" in
 * a video card or a Q&A answer above the reviews opened a window and kept the
 * name beside it). US: a "+" then "bought", with only tags, entities or
 * whitespace between ("2K+ bought", `2K<span>+</span> <span>bought`,
 * "5K&#43; bought", the full-width, small and superscript pluses that NFKC
 * reads as "+"), which nearly every strict hit carries; Japan: 点以上, tags
 * allowed between 点 and 以上. Evidence only: the parse of the whole page
 * decides every field (B5).
 */
const SNIPPET_ANCHOR_RE = /(?:[+\uFF0B\uFE62\u207A]|&#0*43;|&#[xX]0*2[bB];|&plus;|&#0*65291;|&#[xX]0*[fF][fF]0[bB];)(?:\s|&[#\w]{1,8};|<[^<>]{0,300}>)*bought|点(?:<[^<>]{0,300}>)*以上/gi;
/**
 * Review markup, a customer's video card or Q&A block, and the names on
 * reviews: never kept in any evidence. A trim window touching any of it is
 * left out whole; any other body is cut before it. The ids are case-sensitive
 * on purpose — the star summary (averageCustomerReviews, acrCustomerReviewText)
 * is not a review, and the Q&A link beside it (askATF…) holds nothing
 * personal; a review's hooks, its text and a profile name are read in any case.
 */
const PRIVATE_IDS_RE = /cm-cr|customerReviews|vse-|ask-btf|askTeaserQuestions/;
const PRIVATE_HOOKS_RE = /customer_review|data-hook\s*=\s*["']review|a-profile-name|review-text/i;
/** Where the first private markup (`PRIVATE_IDS_RE`, `PRIVATE_HOOKS_RE`) starts in `s`, or -1. */
function privateMarkupAt(s: string): number {
  const at = [PRIVATE_IDS_RE.exec(s)?.index, PRIVATE_HOOKS_RE.exec(s)?.index].filter((i): i is number => i != null);
  return at.length ? Math.min(...at) : -1;
}
const hasPrivateMarkup = (s: string) => privateMarkupAt(s) >= 0;
/**
 * Where the kept copy of the product block is cut (final round 4): a video
 * card's or a Q&A block's ids, a review's hooks or text, a profile name. Not
 * a bare "customerReviews": the star summary's own `href="#customerReviews"`
 * sits above the badge. The block itself is not shortened — the parse of the
 * whole page reads it as before — only its copy in the evidence.
 */
const BLOCK_COPY_CUT_RE = /vse-|ask-btf|askTeaserQuestions/;
function blockCopyCutAt(s: string): number {
  const at = [BLOCK_COPY_CUT_RE.exec(s)?.index, PRIVATE_HOOKS_RE.exec(s)?.index].filter((i): i is number => i != null);
  return at.length ? Math.min(...at) : -1;
}

/**
 * The page with every whole script and style element turned into spaces of
 * the same length, so an index into it is an index into the page: what the
 * context windows read. A stylesheet or a script naming review markup is not
 * review markup, and a window that starts inside a script keeps none of it.
 */
function blankScripts(html: string): string {
  const blank = (m: string) => " ".repeat(m.length);
  // A script or style left open runs to the end of the page, as a browser reads it (final round 3).
  return html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, blank).replace(/<(script|style)\b[^>]*>[\s\S]*$/i, blank);
}

/**
 * A product page as it is kept (§4.5): the `<title>`, the canonical link and
 * the ASIN input; the product block, scripts and styles removed, its copy
 * cut before a video card, a Q&A block or review markup (`blockCopyCutAt`,
 * with a note of how much was left out), closed by a marker saying how the
 * whole page's block ended; and ±1,500 characters
 * around each badge-like text on the page, scripts and styles not read, above
 * the first review markup of any kind (`REVIEW_MARKUP_RE`: the reviews
 * section's id, a review's hooks or text, a reviewer's name — final round 2:
 * a reviews section need not carry id="customerReviews", and a window inside
 * one long review would hold no marker to drop it by), overlapping windows
 * merged, at most 10. A window opens at badge-like text only
 * (`SNIPPET_ANCHOR_RE`), never at a customer's "bought". A window that
 * touches review markup, a customer's video card or a Q&A block is left out
 * whole — nothing personal is kept — and in the others the tags the parse reads
 * are renamed (a link, the title, the product title) or emptied (an input
 * keeps no value: a form's hidden fields are not kept), so a window can never
 * stand in for them. `parseBadge` of the result agrees with `parseBadge` of
 * the page on every field but `page_hits` and the diagnostic marker
 * (badgeParse.test.ts, B5) — except where the block's copy was cut and what
 * was left out held badge-like text, another locale's text or the ratings
 * anchor: the evidence then shows the cut, and the run's own reading stands.
 */
export function trimProductPage(html: string): string {
  const parts: string[] = [TRIMMED_MARK];
  const title = /<title\b[^>]*>[\s\S]*?<\/title\s*>/i.exec(html)?.[0];
  if (title) parts.push(title);
  const canonical = canonicalLink(html)?.tag;
  if (canonical) parts.push(canonical);
  const box = buyBoxInput(html)?.tag;
  if (box) parts.push(box);
  const region = badgeRegion(html);
  if (region) {
    // Final round 4: with no price marker the block can run on to a video card or a Q&A block; its copy stops before either.
    const block = stripScripts(html.slice(region.start, region.end));
    const i = blockCopyCutAt(block);
    const cut = i < 0 ? -1 : tagStart(block, i);
    parts.push(cut < 0 ? block : block.slice(0, cut));
    parts.push(`<div id="mooboard-region-end" data-end="${region.how}"></div>`);
    if (cut >= 0) parts.push(`<!-- mooboard: product block's copy cut before a video card, a Q&A block or review markup (${block.length - cut} characters left out) -->`);
  }
  // Context windows, read with scripts and styles blanked, above the first review markup only.
  const view = blankScripts(html);
  const rv = REVIEW_MARKUP_RE.exec(view);
  const limit = rv ? tagStart(view, rv.index) : html.length;
  const windows: [number, number][] = [];
  for (const m of view.matchAll(SNIPPET_ANCHOR_RE)) {
    if (m.index >= limit) break;
    const w: [number, number] = [Math.max(0, m.index - TRIM_CONTEXT), Math.min(limit, m.index + TRIM_CONTEXT)];
    const last = windows.at(-1);
    if (last && w[0] <= last[1]) last[1] = Math.max(last[1], w[1]);
    else if (windows.length < TRIM_SNIPPETS) windows.push(w);
    else break;
  }
  windows.forEach(([from, to], i) => {
    const snippet = stripScripts(view.slice(from, to)).replace(/ {2,}/g, " ");
    parts.push(
      hasPrivateMarkup(snippet)
        ? `<!-- mooboard: context ${i + 1} left out (review markup) -->`
        : `<!-- mooboard: context ${i + 1}, characters ${from}–${to} -->\n${snippet
            .replace(/<!--|-->/g, " ")
            .replace(/<input\b[^>]*>/gi, "<x-input>")
            .replace(/<(link|title)\b/gi, "<x-$1")
            .replace(/productTitle/g, "x-productTitle")}`,
    );
  });
  return parts.join("\n");
}

/** The evidence object's path in kb-raw: badge/{market}/{run date}/{seq:02}-{asin}{.failed}.html.gz. */
export function evidencePath(market: BadgeMarket, runDate: string, seq: number, asin: string, ok: boolean): string {
  return `badge/${market}/${runDate}/${String(seq).padStart(2, "0")}-${asin}${ok ? "" : ".failed"}.html.gz`;
}

/**
 * What is kept for one answer, under a comment naming the request, the status,
 * what came back and the headers (Set-Cookie never kept):
 *  · a product page (or another variation's): trimmed (`trimProductPage`);
 *  · a 3xx: the comment alone, its body never having been read;
 *  · any other body (`keptBody`): a page carrying a product title — a short
 *    page with no served ASIN, a bot check on a product page — trimmed the
 *    same way, with the bot-check marker's own context; any other WHOLE (a bot
 *    check is about 3.7 KB), but cut before the first review markup, so no
 *    review and no reviewer's name is ever kept, whatever the page turned out
 *    to be.
 */
export function evidenceDocument(page: FetchedPage, c: Classified): string {
  if (continuesRun(c.page_state) && page.body != null) return trimProductPage(page.body);
  const head = [
    `mooboard: ${c.page_state}`,
    `request: GET ${page.requestUrl}`,
    page.status != null ? `status: ${page.status}` : `no response: ${page.failed ?? "error"}${page.failedDetail ? ` (${page.failedDetail})` : ""}`,
    ...(page.bodyFailed ? [`body not read: ${page.bodyFailed}`] : []),
    `what came back: ${c.detail}`,
    ...(c.bot_marker ? [`bot-check marker: ${c.bot_marker}`] : []),
    ...Object.entries(page.headers ?? {})
      .filter(([k]) => k.toLowerCase() !== "set-cookie")
      .map(([k, v]) => `${k}: ${v}`),
  ];
  const comment = `<!--\n${head.join("\n").replace(/--/g, "- -")}\n-->`;
  return page.body != null && !(page.status != null && page.status >= 300 && page.status < 400) ? `${comment}\n${keptBody(page.body)}` : comment;
}

/** Context kept around a bot-check marker on a trimmed page (its script is not kept). */
export const MARKER_CONTEXT = 200;

/**
 * A non-product answer's body as kept. A page with a product title is a
 * product page however it was classified, so it is trimmed as one — plus, as
 * a comment, the text around its bot-check marker when that is not near
 * review markup. Any other body is kept whole up to the first review markup.
 */
export function keptBody(body: string): string {
  if (PRODUCT_TITLE_RE.test(body)) {
    const parts = [trimProductPage(body)];
    const m = BOT_CHECK_RE.exec(body);
    if (m) {
      const from = Math.max(0, m.index - MARKER_CONTEXT);
      const to = Math.min(body.length, m.index + m[0].length + MARKER_CONTEXT);
      const around = body.slice(from, to);
      parts.push(
        hasPrivateMarkup(around)
          ? `<!-- mooboard: the bot-check marker's context left out (review markup) -->`
          : `<!-- mooboard: the bot-check marker in context, characters ${from}–${to}:\n${around.replace(/--/g, "- -").replace(/</g, "&lt;").replace(/productTitle/g, "x-productTitle")}\n-->`,
      );
    }
    return parts.join("\n");
  }
  const i = privateMarkupAt(body);
  if (i < 0) return body;
  const at = tagStart(body, i);
  return `${body.slice(0, at)}\n<!-- mooboard: cut before review markup (${body.length - at} characters left out) -->`;
}

/* ── Buckets ─────────────────────────────────────────────────────────── */

const steps = (from: number, to: number, by: number) => Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => from + i * by);

/**
 * The minimums Amazon has been observed to print (third-party observation,
 * §1): the US 50, then by 100 to 900, by 1K to 9K, by 10K to 100K; Japan
 * reportedly from 10 (earlier 50), by 100 to 1,000, then by 1,000, then 万.
 * A minimum outside these is stored as read and flagged "bucket not seen
 * before" in the report — never adjusted.
 */
export const BADGE_LADDERS: Record<BadgeMarket, readonly number[]> = {
  US: [50, ...steps(100, 900, 100), ...steps(1_000, 9_000, 1_000), ...steps(10_000, 100_000, 10_000)],
  JP: [10, 50, ...steps(100, 1_000, 100), ...steps(2_000, 9_000, 1_000), ...steps(10_000, 100_000, 10_000)],
};

export function bucketSeen(market: BadgeMarket, floor: number): boolean {
  return BADGE_LADDERS[market].includes(floor);
}

/**
 * A minimum as the private report prints it: a floor, with the badge text the
 * parser matched quoted beside it — `≥1,000 ("1K+ bought in past month")`.
 * That text is normalised (NFKC: full-width digits read as plain ones) and is
 * the strict pattern's match — the whole US badge, Japan's up to its verb
 * (購入, お買い上げ or 売れ; what follows it, such as されました, is not matched).
 * Never "units", never a ceiling, never a sum.
 */
export function badgeFloorText(floor: number, text: string | null): string {
  return `≥${floor.toLocaleString("en-US")}${text ? ` ("${text}")` : ""}`;
}

/* ── ISO week ────────────────────────────────────────────────────────── */

/**
 * The ISO week of a Seoul calendar date, "YYYY-Www" — the SQL's
 * run-week check (its isoyear and week), so 30 Dec 2026 and 2 Jan
 * 2027 are both 2026-W53.
 */
export function isoWeek(seoulDate: string): string {
  const t = Date.parse(`${seoulDate}T00:00:00Z`);
  if (!Number.isFinite(t)) throw new Error(`not a date: ${seoulDate}`);
  const d = new Date(t);
  const dow = (d.getUTCDay() + 6) % 7; // Monday 0 … Sunday 6
  const thursday = new Date(t + (3 - dow) * 86_400_000);
  const year = thursday.getUTCFullYear();
  const ordinal = Math.round((thursday.getTime() - Date.UTC(year, 0, 1)) / 86_400_000) + 1;
  return `${year}-W${String(Math.floor((ordinal - 1) / 7) + 1).padStart(2, "0")}`;
}
