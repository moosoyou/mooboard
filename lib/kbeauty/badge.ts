import { createHash } from "node:crypto";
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
 *    (§4.3), the verdicts of §4.4 (`badgeVerdict`). Any text the patterns do
 *    not match exactly is "unparsed", never a guessed number.
 *
 * NO PAGE TEXT IS KEPT (replacing §4.5's evidence copy). Four review rounds
 * each found a markup shape in which a trimmed copy of the page could still
 * hold a person's words or name (a review, a Q&A answer and its answerer, a
 * video's creator), so the pilot keeps no HTML, no context and no copy of the
 * product block at all, and uploads nothing to Storage. What it keeps of an
 * answer is the observation row alone (`Classified`): the status, the final
 * address's host and path, the body's length and sha256, the verdict and its
 * reason code, the counts the parser check needs, read from the page as it
 * came back — and two pieces of text only: on a product page (or another
 * variation's), the product title (the seller's, as the board keeps a
 * listing's title), and on a shown badge, the strict pattern's own match
 * ("10K+ bought in past month"; Japan's up to its verb). A badge string is
 * never kept with any other verdict.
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
  /** The body's length in bytes and its sha256 (hex), over the bytes as received (badgeFetch.ts); never the body itself. */
  bodyBytes?: number;
  bodySha256?: string;
}

/**
 * Why an answer is what it is (`reason_code`): the §4.1 row that classified
 * it, or — on a product page or another variation's — the §4.4 branch that
 * gave its verdict. A closed list (the owner SQL holds each page state to its
 * own codes); never a word of the page.
 */
export const CLASSIFIER_REASONS = [
  "no_response", // rows 1, 2: no response arrived (an error or a timeout)
  "waf", // row 3: an AWS WAF answer (its header, or HTTP 202 / 405)
  "redirect", // row 4: a 3xx, never followed
  "body_unread", // row 5: a status arrived, its body could not be read
  "status_marker", // row 6: a non-2xx carrying a bot-check marker
  "refusal_status", // row 7: 403 / 429 / 503
  "not_found", // row 8: 404
  "other_status", // row 9: any other non-2xx
  "off_site", // row 10: answered from another host
  "body_marker", // rows 11, 13: a 2xx with a bot-check marker and no product title, or no served ASIN
  "no_product_title", // row 12
  "no_served_asin", // row 13
] as const;
export const VERDICT_REASONS = [
  "canonical_only", // unparsed: the served ASIN read from the canonical link only
  "canonical_differs", // unparsed: the canonical link names another ASIN than the buy box
  "other_locale", // unparsed: another locale's badge text in the block
  "unread_text", // unparsed: a badge-like text the strict pattern does not read
  "not_whole", // unparsed: a strict hit whose minimum is not a whole number ≥ 1
  "one_floor", // shown: one or more strict hits, one minimum
  "floors_differ", // unparsed: strict hits with different minimums
  "no_hit", // absent: no hit, the ratings anchor in the block, the block not cut at review markup
  "no_ratings_anchor", // unparsed: no hit, no ratings anchor
  "cut_at_reviews", // unparsed: no hit, the block cut at review markup
] as const;
export type ClassifierReason = (typeof CLASSIFIER_REASONS)[number];
export type VerdictReason = (typeof VERDICT_REASONS)[number];
export type ReasonCode = ClassifierReason | VerdictReason;
/** How the product block ended: at a price-block marker, at the 60,000-character cap, or before review markup. */
export type RegionEnd = "price" | "cap" | "reviews";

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
  /** The strict pattern's match, on a shown badge only; never any other text of the page. */
  badge_text: string | null;
  badge_floor: number | null;
  region_hits: number | null;
  page_hits: number | null;
  /** The answer's final address (with redirects never followed, the request's): host and path only; null with no response. */
  final_host: string | null;
  final_path: string | null;
  /** The body's length in bytes and its sha256 (hex); null when no body was read (no response, a 3xx, a body that failed). */
  body_length: number | null;
  body_sha256: string | null;
  /** The product title (the seller's), on a product page or another variation's only. */
  page_title: string | null;
  reason_code: ReasonCode;
  /** The parse's counts, on a product page or another variation's only (null otherwise): for the report's parser check. */
  unread_hits: number | null;
  other_locale: boolean | null;
  ratings_anchor: boolean | null;
  region_end: RegionEnd | null;
  /** What came back, in words, for the end row's reason ("bot check (waf, HTTP 202)"): not stored in the observation. */
  detail: string;
}

const ASIN_RE = /^[A-Z0-9]{10}$/;

/* ── §4.1 Classifying the response ───────────────────────────────────── */

const NONE = {
  bot_marker: null, redirect_to: null, served_asin: null, served_from: null, canonical_asin: null,
  badge_state: null, badge_text: null, badge_floor: null, region_hits: null, page_hits: null,
  page_title: null, unread_hits: null, other_locale: null, ratings_anchor: null, region_end: null,
} as const;

/** What the owner SQL accepts as a final host and path (its v3.8 address rule). */
const HOST_RE = /^[a-z0-9.-]+(?::[0-9]{1,5})?$/;
const PATH_RE = /^\/[A-Za-z0-9/._~%!$&'()*+,;=:@-]*$/;

/**
 * What is kept of an answer besides its verdict: its final address (host and
 * path, no query or fragment; with redirects never followed, the request's)
 * and its body's length and sha256 — the bytes as received when badgeFetch
 * counted them, else the body's UTF-8 bytes. Never the body. All null with no
 * response; the body's two null when no body was read.
 */
export function answerFacts(page: FetchedPage): Pick<Classified, "final_host" | "final_path" | "body_length" | "body_sha256"> {
  if (page.failed || page.status == null) return { final_host: null, final_path: null, body_length: null, body_sha256: null };
  let final_host: string | null = null;
  let final_path: string | null = null;
  try {
    const u = new URL(page.url || page.requestUrl);
    if (HOST_RE.test(u.host) && u.host.length <= 255 && PATH_RE.test(u.pathname) && u.pathname.length <= 300) {
      final_host = u.host;
      final_path = u.pathname;
    }
  } catch {
    // An unreadable address: neither is kept.
  }
  if (page.bodyBytes != null && page.bodySha256 != null) return { final_host, final_path, body_length: page.bodyBytes, body_sha256: page.bodySha256 };
  if (page.body == null || page.bodyFailed) return { final_host, final_path, body_length: null, body_sha256: null };
  const bytes = Buffer.from(page.body, "utf8");
  return { final_host, final_path, body_length: bytes.length, body_sha256: createHash("sha256").update(bytes).digest("hex") };
}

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
 * Since the pilot names itself (MooboardBot, badgeFetch.ts; owner decision,
 * 27 Oct) nothing here has changed: a refusal of the named bot — a WAF answer,
 * a bot-check page, a 403 / 429 / 503 — is classified by the same rows, and
 * every answer but a product page still stops the run and halts the pilot.
 */
export function classifyResponse(page: FetchedPage, market: BadgeMarket, asin: string): Classified {
  const facts = answerFacts(page);
  // 1, 2 — no response at all.
  if (page.failed === "timeout") return { ...NONE, ...facts, page_state: "timeout", http_status: null, reason_code: "no_response", detail: "no response within the time limit" };
  if (page.failed || page.status == null) return { ...NONE, ...facts, page_state: "error", http_status: null, reason_code: "no_response", detail: `no response (${page.failedDetail ?? "network error"})` };
  const status = page.status;
  const headers = page.headers ?? {};
  // 3 — an AWS WAF challenge or CAPTCHA, whatever else the answer holds.
  if (headers["x-amzn-waf-action"] != null || status === 202 || status === 405) {
    const action = headers["x-amzn-waf-action"];
    return { ...NONE, ...facts, page_state: "bot_check", http_status: status, bot_marker: "waf", reason_code: "waf", detail: `bot check (waf${action ? ` ${action}` : ""}, HTTP ${status})` };
  }
  // 4 — a redirect: recorded, never followed.
  if (status >= 300 && status < 400) {
    const to = redirectTarget(headers.location, page.requestUrl);
    return { ...NONE, ...facts, page_state: "redirect", http_status: status, redirect_to: to, reason_code: "redirect", detail: `redirect (HTTP ${status}${to ? ` to ${to}` : ", no Location"})` };
  }
  // 5 — an answer whose body could not be read: the status is kept for the reason only.
  if (page.bodyFailed || page.body == null) {
    const how = page.bodyFailed === "timeout" ? "timeout" : "error";
    return { ...NONE, ...facts, page_state: how, http_status: null, reason_code: "body_unread", detail: `HTTP ${status} answered, then its body could not be read (${how})` };
  }
  const body = page.body;
  const ok = status >= 200 && status < 300;
  if (!ok) {
    // 6 — a refusal page carrying the bot check's markers.
    const marker = bodyMarker(body);
    if (marker) return { ...NONE, ...facts, page_state: "bot_check", http_status: status, bot_marker: marker, reason_code: "status_marker", detail: `bot check (${marker}, HTTP ${status})` };
    // 7, 8, 9
    if (status === 403 || status === 429 || status === 503) return { ...NONE, ...facts, page_state: "http_refusal", http_status: status, reason_code: "refusal_status", detail: `HTTP ${status}` };
    if (status === 404) return { ...NONE, ...facts, page_state: "not_found", http_status: 404, reason_code: "not_found", detail: "HTTP 404" };
    return { ...NONE, ...facts, page_state: "error", http_status: status, reason_code: "other_status", detail: `HTTP ${status}` };
  }
  // 10 — a guard: with redirects never followed, the answer comes from the request's own host.
  let host = "";
  try {
    host = new URL(page.url || page.requestUrl).host;
  } catch {
    host = "";
  }
  if (host !== badgeHost(market)) return { ...NONE, ...facts, page_state: "off_site", http_status: status, reason_code: "off_site", detail: `answered from ${host || "an unreadable address"}` };
  // 11–15 — the page itself.
  const p = parseBadge(body, market, asin);
  const base = {
    ...facts,
    http_status: status,
    bot_marker: p.bot_marker,
    redirect_to: null,
    served_asin: p.served_asin,
    served_from: p.served_from,
    canonical_asin: p.canonical_asin,
    reason_code: p.reason_code,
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
    page_title: p.page_title,
    unread_hits: p.unread_hits,
    other_locale: p.other_locale,
    ratings_anchor: p.ratings_anchor,
    region_end: p.region_end,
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
  /** The product title (product and other_asin pages only). */
  page_title: string | null;
  reason_code: Extract<ClassifierReason, "body_marker" | "no_product_title" | "no_served_asin"> | VerdictReason;
  /** The block's counts (product and other_asin pages only). */
  unread_hits: number | null;
  other_locale: boolean | null;
  ratings_anchor: boolean | null;
  region_end: RegionEnd | null;
  /** Why a page is short. */
  shortWhy?: "no product title" | "no served ASIN";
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
 * any of it: it is not the product block (and when a copy of the block was
 * kept, it had to hold no review). A block cut here can never read "absent" (see
 * `parseBadge`). A bare "customerReviews" does not end it: the star summary's
 * own link, `href="#customerReviews"`, carries it inside the block. (Nothing
 * of the block is kept either way: only its counts.)
 */
const REVIEW_MARKUP_RE = /\bid\s*=\s*["']customerReviews["']|cm-cr|customer_review|data-hook\s*=\s*["']review|a-profile-name|review-text/;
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
export function badgeRegion(html: string): { start: number; end: number; how: RegionEnd } | null {
  const t = PRODUCT_TITLE_RE.exec(html);
  if (!t) return null;
  const start = tagStart(html, t.index);
  const after = html.slice(start);
  let end = start + REGION_CAP;
  let how: RegionEnd = "cap";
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

/** The product title's text, as the board keeps a listing's title, at most this many characters. */
export const TITLE_MAX = 400;

/**
 * The product title (the seller's words, not a person's): the text right
 * after the tag carrying id="productTitle", up to the next tag — so no other
 * element can be read into it — normalised (entities decoded, NFKC,
 * whitespace collapsed) and cut to 400 characters. Null when there is none.
 */
export function productTitleText(html: string): string | null {
  const t = PRODUCT_TITLE_RE.exec(html);
  if (!t) return null;
  const gt = html.indexOf(">", t.index);
  if (gt < 0) return null;
  const lt = html.indexOf("<", gt + 1);
  const raw = html.slice(gt + 1, lt < 0 ? html.length : lt).slice(0, 4 * TITLE_MAX);
  const text = Array.from(normalizeText(raw)).slice(0, TITLE_MAX).join("").trim();
  return text || null;
}

/** What §4.4's verdict reads: the variation's confirmation, the block's counts and how the block ended. */
export interface VerdictInput {
  served_from: ServedFrom | null;
  served_asin: string | null;
  canonical_asin: string | null;
  other_locale: boolean;
  unread_hits: number;
  region_hits: number;
  /** How the strict hits' minimums read: one minimum, different ones, or one that is not a whole number; null with no hit. */
  floors: "one" | "differ" | "not_whole" | null;
  ratings_anchor: boolean;
  region_end: RegionEnd;
}

/**
 * §4.4's verdict and its reason, from the counts alone — the one rule both
 * the parse (`parseBadge`) and the report's parser check (over the stored
 * counts) apply, first match wins:
 *   · served from the canonical link only, or canonical ≠ buy-box → unparsed;
 *   · another locale's badge text in the block, a badge-like text the
 *     pattern does not read, or a minimum that is not a whole number → unparsed;
 *   · ≥ 1 hit, one minimum → shown; hits with different minimums → unparsed;
 *   · no hit, the ratings anchor in the block, and a block that did not stop
 *     at review markup → absent; otherwise unparsed.
 */
export function badgeVerdict(v: VerdictInput): { badge_state: BadgeState; reason: VerdictReason } {
  const unparsed = (reason: VerdictReason) => ({ badge_state: "unparsed" as const, reason });
  if (v.served_from !== "buy_box") return unparsed("canonical_only");
  if (v.canonical_asin != null && v.canonical_asin !== v.served_asin) return unparsed("canonical_differs");
  if (v.other_locale) return unparsed("other_locale");
  if (v.unread_hits > 0) return unparsed("unread_text");
  if (v.region_hits > 0) {
    if (v.floors === "one") return { badge_state: "shown", reason: "one_floor" };
    return unparsed(v.floors === "differ" ? "floors_differ" : "not_whole");
  }
  if (!v.ratings_anchor) return unparsed("no_ratings_anchor");
  if (v.region_end === "reviews") return unparsed("cut_at_reviews");
  return { badge_state: "absent", reason: "no_hit" };
}

/**
 * A stored badge string read again by today's strict pattern: its minimum
 * when the pattern reads the WHOLE string as one hit, else null — the
 * report's parser check, which has no page to read.
 */
export function rereadBadgeText(text: string, market: BadgeMarket): number | null {
  const hits = badgeHits(text, market);
  return hits.length === 1 && hits[0].text === text ? hits[0].floor : null;
}

/**
 * A 2xx body read (§4.1 rows 11–15, §4.2–4.4): a bot check or a short page
 * when there is no product title; a short page with no served ASIN; another
 * variation, or the product, with its verdict (`badgeVerdict`). Of the page's
 * text only the product title and, on a shown badge, the strict match come
 * back; everything else is a count.
 */
export function parseBadge(html: string, market: BadgeMarket, asin: string): ParsedPage {
  const marker = bodyMarker(html);
  const served = servedAsin(html);
  const empty = {
    badge_state: null, badge_text: null, badge_floor: null, region_hits: null, page_hits: null,
    page_title: null, unread_hits: null, other_locale: null, ratings_anchor: null, region_end: null,
  } as const;
  const region = badgeRegion(html);
  if (!region) {
    // 11, 12 — no product title.
    return marker
      ? { page_state: "bot_check", bot_marker: marker, ...served, ...empty, reason_code: "body_marker" }
      : { page_state: "short_page", bot_marker: null, ...served, ...empty, reason_code: "no_product_title", shortWhy: "no product title" };
  }
  // 13 — no served ASIN. (A marker here makes the page a bot check: a marker never sits on a short page.)
  if (!served.served_asin) {
    return marker
      ? { page_state: "bot_check", bot_marker: marker, ...served, ...empty, reason_code: "body_marker" }
      : { page_state: "short_page", bot_marker: null, ...served, ...empty, reason_code: "no_served_asin", shortWhy: "no served ASIN" };
  }
  const page_state = served.served_asin === asin ? "product" : "other_asin";

  const blockHtml = stripScripts(html.slice(region.start, region.end));
  const text = normalizeText(blockHtml);
  const hits = badgeHits(text, market);
  const other: BadgeMarket = market === "US" ? "JP" : "US";
  const other_locale = OTHER_LOCALES.test(text) || looseCount(text, other) > 0;
  const unread_hits = Math.max(0, looseCount(text, market) - hits.length);
  const ratings_anchor = RATINGS_ANCHOR_RE.test(blockHtml);
  const floors = !hits.length ? null : hits.some((h) => h.floor == null) ? "not_whole" : hits.every((h) => h.floor === hits[0].floor) ? "one" : "differ";
  const v = badgeVerdict({ ...served, other_locale, unread_hits, region_hits: hits.length, floors, ratings_anchor, region_end: region.how });
  const shown = v.badge_state === "shown";

  return {
    page_state,
    bot_marker: marker,
    ...served,
    badge_state: v.badge_state,
    // The strict match only, and only on a shown badge: no other verdict keeps any badge-like text.
    badge_text: shown ? hits[0].text.slice(0, 200) : null,
    badge_floor: shown ? hits[0].floor : null,
    region_hits: hits.length,
    page_hits: badgeHits(normalizeText(html), market).length,
    page_title: productTitleText(html),
    reason_code: v.reason,
    unread_hits,
    other_locale,
    ratings_anchor,
    region_end: region.how,
  };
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
