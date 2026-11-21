import "server-only";

import type { ShelfCapture, ShelfSlot } from "./shelf";
import { MIN_LADDER_COMPLETENESS, validateCapture } from "./shelf";
import { MARKETS, type MarketConfig } from "./marketplaces";
import { NODES, pagesOf, RANKS_PER_PAGE, ROOT_NODE_KEY, type ShelfNode } from "./nodes";

/**
 * Amazon Best Sellers collector.
 *
 * Reads the bestseller ladder straight out of the page's own
 * `data-client-recs-list` attribute — a JSON array of 50 (rank, ASIN) pairs per
 * page — so two requests per marketplace yield an exact 100-slot ladder. The
 * ~30 server-rendered faceout cards per page additionally give title, rating,
 * review count and a thumbnail; the remaining slots arrive as rank+ASIN only.
 *
 * COLLECTION REALITY, measured over two days of manual runs: a marketplace
 * returning HTTP 200 with a body containing ZERO ranks happened three times
 * (FR and ES on one day, UK the next) and succeeded on retry. Status code is
 * never proof — the parsed slot count is. So every capture is validated before
 * it is allowed to be banked, and a marketplace whose pages will not yield a
 * ladder is reported as unread rather than banked as an empty one.
 *
 * WHY THE RETRY IS PER PAGE. The first version retried the whole CAPTURE, which
 * refetches both pages together — useless against the failure that actually
 * dominates the log. Over 57 banked days, Germany lost 16 days and France 18,
 * and 27 of those 34 are "short_ladder: 50/100": page one returned its fifty
 * ranks and page two returned HTTP 200 with no ladder in the body, so a whole
 * day of that market was thrown away because of one bad page. Retrying the page
 * that failed, and only that page, costs one request instead of two and is
 * aimed at the thing that breaks. A page that returns no ladder answers fast
 * (it is a valid response, merely empty), so the retries are cheap in
 * wall-clock; the lane deadline bounds them anyway.
 *
 * POSTURE: direct fetch, retried only for the failure a retry can fix. No
 * proxy, no unblocker, no added delay or jitter. If Amazon blocks the deploy,
 * the correct outcome is that the lane goes dark and the UI says so — routing
 * around a block would turn a passive ToS breach into deliberate
 * circumvention, and would mean the lane could never honestly fail.
 *
 * A BOT CHECK IS THE END OF THE LANE. Amazon's answer to an automated client
 * is a ~3.8 KB interstitial: a `validateCaptcha` form under a comment that
 * begins "To discuss automated access to Amazon data". 39 of them were banked
 * between 2026-09-20 and 2026-10-06 (33 in Japan, 3 in Germany, 2 in France,
 * 1 in Spain), and in every lane that failed in that time the failed page came
 * back empty on all three attempts: a retry never recovered one. So a bot
 * check is never retried, the lane's next page is never asked for, the page is
 * kept whole as evidence, and the run row says "bot_check p1" or
 * "bot_check p2". The two pages of a lane are read one after the other, never
 * at once, for the same reason: a page-1 bot check must be seen before page 2
 * is requested. A 403, 429 or 503 stops the lane the same way, bot check or
 * not — those statuses mean "stop asking" too — and the run row says
 * "stopped p1: HTTP 503" (or p2, and the status met). The 07:20 run reads
 * both kinds of row as Amazon refusing that market (`refusalOf`).
 *
 * A PAGE THE LADDER CANNOT USE IS NOT ASKED FOR. Once page 1 has spent its
 * attempts, page 2 is asked only if a full page 2 could still lift the lane
 * past validation (95 of 100 ranks). Page 1 empty on all three attempts — as
 * France's was on 2026-09-21, a whole best-seller page with no ladder in it —
 * leaves at most 50, so page 2 would be three more requests for a lane that
 * cannot bank.
 *
 * A REFUSAL ON A RETRY ENDS THE LANE AS WELL, even when an earlier attempt
 * had read a short page: the lane is recorded as the bot check (or the
 * status) and banks nothing, though a page of 49 ranks before it (or 50 + 46
 * on a broad list) would have passed validation. Accepted, not overlooked: of
 * the kb_run rows from 2026-09-01 to 10-07, no short page read anything but 0
 * of 50 ranks, so there was no partial page to keep; and one verdict per lane
 * keeps the row the 07:20 run reads unambiguous.
 *
 * RAW PAGES ARE RETURNED, not only the parse. The parser has been wrong before
 * (hex entities, the French rating label) and a parse that is wrong on the day
 * is wrong forever unless the page it read is kept. The cron stores each page
 * gzipped so any later parser fix can be applied to the whole history.
 */

/** The marketplace table lives in `./marketplaces` (client-safe) so the UI can
 *  build /dp/{ASIN} links against the SAME domains this collector read from.
 *  Re-exported here because every existing importer expects it on the collector.
 *
 *  Verified that /gp/bestsellers/beauty and the canonical
 *  /Best-Sellers-.../zgbs/beauty form return byte-identical ladders (100/100
 *  rank+ASIN matches), so the short path is used — the canonical form has a
 *  localised slug per market. */
export { MARKETS, type MarketConfig };

/** The root node key — what every pre-existing view reads. */
export const NODE = ROOT_NODE_KEY;
export const ROOT_NODE: ShelfNode = NODES[0];
/** A broad list's depth: two pages of fifty. A category list reads page 1
 *  only — its depth is its node's `expectedSlots`. */
export const DEPTH = 100;
/** Attempts per PAGE — the unit that actually fails. */
export const PAGE_ATTEMPTS = 3;
/** Waits before the 2nd and 3rd attempt at a page. Short: the failure is a
 *  partial body returned quickly, not a timeout, and a moment is usually
 *  enough. Measured locally, FR recovered on attempt 2 and ES on attempt 3. */
const PAGE_BACKOFF_MS = [500, 1500];
/** Ceiling on one lane's collection, so a market that will not answer cannot
 *  starve the markets after it. Below the arithmetic worst case (3 attempts ×
 *  20s + 2s of backoff = 62s) ON PURPOSE: past this the lane has already spent
 *  more than its share of the run, and the deadline clamps the fetch in
 *  flight rather than waiting for it. */
export const LANE_DEADLINE_MS = 55_000;
/** One request's ceiling, for the shelf cron's lanes and the badge pilot's
 *  product pages alike (moved here from the shelf cron route, which a route
 *  file cannot export from). */
export const FETCH_TIMEOUT_MS = 20_000;
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

/**
 * The headers every Amazon request carries — the collector's best-seller
 * pages and the badge pilot's product pages (badgeFetch.ts) alike: the one
 * fixed desktop browser string, the market's language, and HTML. Fixed: no
 * rotation, no variation, nothing changed in answer to a check.
 */
export function amazonRequestHeaders(cfg: MarketConfig): Record<string, string> {
  return {
    "User-Agent": UA,
    "Accept-Language": `${cfg.locale},en;q=0.8`,
    Accept: "text/html,application/xhtml+xml",
  };
}

/**
 * Rating + ratings count from the faceout's aria-label, across the locales we
 * collect. Real labels, copied from live pages on 2026-09-19:
 *   US/UK  4.6 out of 5 stars, 32,392 ratings
 *   DE     4,4 von 5 Sternen, 45.095 Bewertungen
 *   ES     4,4 de 5 estrellas, 9.233 calificaciones
 *   FR     4,4 sur 5 étoiles, 45 064 évaluations   ← the spaces are U+00A0
 *
 * THE FRENCH TRAP. Amazon.fr writes NO-BREAK SPACES both inside the label
 * ("5 étoiles") and as the thousands separator ("45 064"). An earlier version
 * matched a literal space before "étoiles", so it never matched a French card:
 * 55 days of French captures banked a null rating on every row, and the count
 * for those days cannot be recovered from the parsed rows. Any whitespace
 * class is accepted between tokens, and the count may contain spaces.
 */
const WS = "[\\s\\u00a0\\u202f]";
/** The count is digit groups of exactly three joined by ONE separator (dot,
 *  comma, any space), or a plain run of digits, and it must be followed by the
 *  locale's count word (or the end of the label) — so an unexpected format
 *  yields null rather than a truncated or joined integer. */
const COUNT = `(\\d{1,3}(?:[.,\\s\\u00a0\\u202f]\\d{3})+|\\d+)(?=${WS}+(?:\\p{L}|&)|"|$)`;
const RATING_RE = new RegExp(
  `aria-label="([\\d.,]+)${WS}+(?:out of 5 stars|sur 5${WS}+(?:é|&eacute;|&#233;|&#xe9;)toiles|von 5${WS}+Sternen|de 5${WS}+estrellas|su 5${WS}+stelle)[,${WS.slice(1, -1)}]+${COUNT}`,
  "u",
);
/**
 * Japan puts the rating AFTER the phrase and separates the count with an
 * ideographic comma, so it cannot share the pattern above:
 *   aria-label="5つ星のうち4.5、2,662件のレーティング"
 * The trailing noun varies by page (レーティング / 評価 / 件のカスタマーレビュー),
 * so only the 件 counter is required. A label carrying the stars but no count
 * yields null, exactly like every other locale.
 */
const RATING_RE_JA = /aria-label="5つ星のうち([\d.]+)[、,]\s*([\d,]+)\s*件/u;
/** Any Amazon regional image CDN — EU markets serve from images-eu, US from
 *  images-na, and some slots from m.media-amazon. Missing one silently drops
 *  every thumbnail for those marketplaces. */
const IMAGE_RE =
  /src="(https:\/\/(?:images-[a-z]{2}\.ssl-images-amazon\.com|m\.media-amazon\.com)\/images\/I\/[^"]+)"/;
const TITLE_RE = /_cDEzb_p13n-sc-css-line-clamp[^>]*>([^<]+)/;
const LADDER_RE = /data-client-recs-list="([^"]+)"/;

/**
 * Decode HTML entities in scraped markup.
 *
 * MUST handle NUMERIC entities, both decimal and hex — Amazon writes an
 * apostrophe as `&#x27;`, so a title arrives as "d&#x27;alba Piedmont…". An
 * earlier version listed only a handful of named entities plus decimal `&#39;`,
 * which left `&#x27;` intact; normalisation then turned it into "d x27 alba"
 * and EVERY d'Alba SKU went unattributed — including #1, #4 and #8 in ES.
 * Anything apostrophised is affected, so decode generally rather than by list.
 */
const NAMED_ENTITIES: Record<string, string> = {
  quot: '"', amp: "&", lt: "<", gt: ">", nbsp: " ", apos: "'",
};

function decodeEntities(s: string): string {
  return s.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body.startsWith("#x") || body.startsWith("#X")) {
      const code = parseInt(body.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    if (body.startsWith("#")) {
      const code = parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

/**
 * Rating and ratings count from one card's markup. Exported so the per-locale
 * fixtures in `__tests__/collectorRatings.test.ts` pin the contract: a locale
 * whose label this cannot parse must yield `null`, never a truncated integer.
 */
export function parseRating(segment: string): { rating: number; reviews: number } | null {
  const m = RATING_RE.exec(segment) ?? RATING_RE_JA.exec(segment);
  if (!m) return null;
  const rating = Number(m[1].replace(",", "."));
  const reviews = Number(m[2].replace(/\D/g, ""));
  if (!Number.isFinite(rating) || !Number.isFinite(reviews)) return null;
  return { rating, reviews };
}

/** HTTP statuses that mean "stop asking", not "try again": retrying a block or
 *  a rate-limit is how a passive read turns into hammering. */
const DO_NOT_RETRY = new Set([403, 429, 503]);

/** The interstitial's two markers: its form posts to /errors_page/validateCaptcha
 *  (older captcha pages: /errors/validateCaptcha), and it carries Amazon's
 *  "To discuss automated access to Amazon data" comment. */
export const BOT_CHECK_RE = /validateCaptcha|To discuss automated access to Amazon data/i;

/**
 * True when Amazon answered with its bot check rather than a best-seller page.
 *
 * A page that carries a ladder is never a bot check, whatever else it says:
 * the test must not be able to throw away a page of real ranks. And an empty
 * page is not one unless it carries the interstitial's markers — the other
 * kind of empty page (HTTP 200, a whole best-seller page with no ladder in it,
 * as France served on 2026-09-21) is the one a retry exists for, and it is
 * still retried.
 */
export function isBotCheck(html: string): boolean {
  return !LADDER_RE.test(html) && BOT_CHECK_RE.test(html);
}

interface Fetched {
  /** The body, when there is one to keep: any 2xx body, and a non-2xx body
   *  only when it is the bot check (Amazon may serve it as a 503). */
  html: string | null;
  /** HTTP status, or null when the request never completed. */
  status: number | null;
  ok: boolean;
}

async function fetchPage(cfg: MarketConfig, path: string, pg: number, timeoutMs: number): Promise<Fetched> {
  try {
    const res = await fetch(`https://www.${cfg.domain}/gp/bestsellers/${path}/?pg=${pg}`, {
      headers: amazonRequestHeaders(cfg),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    if (!res.ok) {
      const body = await res.text().catch(() => null);
      return { html: body != null && isBotCheck(body) ? body : null, status: res.status, ok: false };
    }
    return { html: await res.text(), status: res.status, ok: true };
  } catch {
    return { html: null, status: null, ok: false };
  }
}

/**
 * Parse one page into (rank → ASIN) plus whatever detail was server-rendered.
 *
 * Each card's detail is read from ITS OWN segment: the slice from its
 * `data-asin` marker to the next card's. An earlier version scanned a fixed
 * 9,000-character window, which spans about three cards, so a card with no
 * rating label inherited the next card's rating and count. Exported for the
 * adjacent-card fixture in the tests.
 */
export function parsePage(html: string): { ladder: [number, string][]; detail: Map<string, Partial<ShelfSlot>> } {
  const ladder: [number, string][] = [];
  const m = LADDER_RE.exec(html);
  if (m) {
    try {
      const arr = JSON.parse(decodeEntities(m[1])) as {
        id: string;
        metadataMap: Record<string, string>;
      }[];
      for (const e of arr) {
        const rank = Number(e.metadataMap?.["render.zg.rank"]);
        if (Number.isFinite(rank) && e.id) ladder.push([rank, e.id]);
      }
    } catch {
      /* malformed attribute — treated as zero ranks, which fails validation */
    }
  }

  const detail = new Map<string, Partial<ShelfSlot>>();
  const asinRe = /data-asin="([A-Z0-9]{10})"/g;
  const marks: { asin: string; at: number }[] = [];
  let a: RegExpExecArray | null;
  while ((a = asinRe.exec(html))) marks.push({ asin: a[1], at: a.index });
  for (const [i, { asin, at }] of marks.entries()) {
    if (detail.has(asin)) continue;
    const end = Math.min(marks[i + 1]?.at ?? html.length, at + 9000);
    const seg = html.slice(at, end);
    const t = TITLE_RE.exec(seg);
    if (!t) continue;
    const ar = parseRating(seg);
    const im = IMAGE_RE.exec(seg);
    detail.set(asin, {
      title: decodeEntities(t[1]).trim(),
      rating: ar?.rating,
      reviews: ar?.reviews,
      image: im ? im[1] : undefined,
    });
  }
  return { ladder, detail };
}

export interface CollectResult {
  marketplace: string;
  node: string;
  capture: ShelfCapture | null;
  /** Populated when the capture could not be trusted. */
  error?: string;
  /** The page that came back as Amazon's bot check, when one did. The lane
   *  stopped there: that page was not retried and no later page was asked for. */
  botCheck?: number;
  /** The page and the HTTP status (403/429/503) that stopped the lane, when
   *  one did and it was not a bot check. Like a bot check, it ends the lane. */
  stopped?: { page: number; status: number };
  /** Most attempts any single page needed. */
  attempts: number;
  /** Raw HTML of each page as last served, with its Amazon page number — kept
   *  so a later parser fix can be replayed against what was actually served. A
   *  page that never answered is simply absent, by number. */
  pages: { page: number; html: string }[];
}

interface PageRead {
  page: number;
  html: string | null;
  ladder: [number, string][];
  detail: Map<string, Partial<ShelfSlot>>;
  attempts: number;
  /** The page was Amazon's bot check; `html` is that page, whole. */
  botCheck?: boolean;
  /** The HTTP status (403/429/503) that stopped this page — "stop asking". */
  stopped?: number;
  error?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* A page short of RANKS_PER_PAGE (nodes.ts) is retried — see collectPage for
 * why "non-empty" is the wrong success test. */

/**
 * One page, retried until it yields a FULL page of ranks, or the attempts (or
 * the lane deadline) run out.
 *
 * WHY THE SUCCESS TEST IS A FULL PAGE, NOT A NON-EMPTY ONE. Returning on the
 * first parse with any ranks at all would give exactly one failure mode a
 * retry — the page that yields zero — while a page that yields thirty would be
 * accepted instantly and sink the whole capture at validation, with no retry
 * left anywhere now that the whole-capture loop is gone. The partial page is a
 * likelier shape than the empty one, so it is the one that must be retried.
 *
 * The BEST attempt is kept rather than the last: a page that never reaches a
 * full fifty still contributes the most ranks it managed, so a node that
 * genuinely holds fewer than a hundred products degrades to its real depth
 * instead of to nothing. The last body seen is returned either way — a failed
 * page's HTML is the only evidence of why a day is a hole.
 *
 * A 403/429/503 is not retried. Those mean "stop asking", and retrying them is
 * how a passive read becomes hammering; the page comes back marked `stopped`,
 * and its lane asks for no later page. Nor is a bot check retried, whatever
 * status it came with: it is returned at once, marked, with the page kept
 * whole.
 */
async function collectPage(
  cfg: MarketConfig,
  path: string,
  page: number,
  timeoutMs: number,
  deadline: number,
): Promise<PageRead> {
  const reasons: string[] = [];
  let html: string | null = null;
  let best: { ladder: [number, string][]; detail: Map<string, Partial<ShelfSlot>> } = { ladder: [], detail: new Map() };
  let attempt = 0;
  let truncated = false;
  let stopped: number | undefined;

  while (attempt < PAGE_ATTEMPTS) {
    if (Date.now() >= deadline) {
      truncated = true;
      break;
    }
    if (attempt > 0) {
      const wait = PAGE_BACKOFF_MS[attempt - 1] ?? PAGE_BACKOFF_MS[PAGE_BACKOFF_MS.length - 1];
      if (Date.now() + wait >= deadline) {
        truncated = true;
        break;
      }
      await sleep(wait);
    }
    attempt += 1;
    // Never let one attempt outlive the lane: clamp it to the time remaining.
    const budget = Math.max(1, Math.min(timeoutMs, deadline - Date.now()));
    const { html: body, status, ok } = await fetchPage(cfg, path, page, budget);
    if (body != null && isBotCheck(body)) {
      reasons.push(`attempt ${attempt}: bot check${ok ? "" : ` (HTTP ${status})`}`);
      return {
        page, html: body, ladder: best.ladder, detail: best.detail, attempts: attempt, botCheck: true,
        error: `page ${page}: ${reasons.join("; ")}`,
      };
    }
    if (!ok || body == null) {
      reasons.push(`attempt ${attempt}: ${status == null ? "no response" : `HTTP ${status}`}`);
      if (status != null && DO_NOT_RETRY.has(status)) {
        stopped = status;
        break;
      }
      continue;
    }
    html = body;
    const parsed = parsePage(body);
    if (parsed.ladder.length >= RANKS_PER_PAGE) return { page, html, ...parsed, attempts: attempt };
    if (parsed.ladder.length > best.ladder.length) best = parsed;
    reasons.push(`attempt ${attempt}: ${parsed.ladder.length} of ${RANKS_PER_PAGE} ranks`);
  }

  if (truncated) reasons.push(`lane deadline reached after ${attempt} attempt${attempt === 1 ? "" : "s"}`);
  return {
    page,
    html,
    ladder: best.ladder,
    detail: best.detail,
    attempts: attempt,
    ...(stopped != null ? { stopped } : {}),
    error: `page ${page}: ${reasons.join("; ")}`,
  };
}

/**
 * Collect one marketplace for one node: read page 1, then page 2 (each
 * retrying on its own) — page 1 alone for a category list — assemble,
 * validate against the node's own depth.
 *
 * ONE AFTER THE OTHER, NOT AT ONCE. Both pages used to be requested together,
 * so a page-1 bot check could never stop the page-2 request already in
 * flight. Sequential reads cost a few seconds a lane and buy the rule that
 * matters: once Amazon has answered with its bot check — or a page has come
 * back 403/429/503 — nothing more is asked of that lane. No delay or jitter is
 * added between the pages. Nor is a page asked for that could not make the
 * ladder whole (`couldStillPass`): page 1 read empty on every attempt leaves
 * page 2 unasked.
 *
 * A node with no path for this marketplace is reported as such and never
 * fetched: an unconfigured market is an honest "not collected", not a failure.
 */
export async function collectMarket(
  cfg: MarketConfig,
  date: string,
  timeoutMs = 25_000,
  node: ShelfNode = ROOT_NODE,
  deadline = Date.now() + LANE_DEADLINE_MS,
): Promise<CollectResult> {
  const path = node.paths[cfg.marketplace];
  if (!path)
    return { marketplace: cfg.marketplace, node: node.key, capture: null, error: "not configured for this node", attempts: 0, pages: [] };

  const want = pagesOf(node);
  const expected = node.expectedSlots;
  const reads: PageRead[] = [];
  let unusable: string | undefined;
  for (const [i, pg] of want.entries()) {
    const read = await collectPage(cfg, path, pg, timeoutMs, deadline);
    reads.push(read);
    if (read.botCheck || read.stopped != null) break;
    const left = want.slice(i + 1);
    const have = reads.reduce((n, r) => n + r.ladder.length, 0);
    if (left.length && !couldStillPass(have, left.length, expected)) {
      unusable = `page ${left.join(", ")} not asked: ${have} of ${expected} ranks read, and ${left.length === 1 ? "one more page" : `${left.length} more pages`} could not reach the ${Math.ceil(expected * MIN_LADDER_COMPLETENESS)} a ladder needs`;
      break;
    }
  }
  const botCheck = reads.find((r) => r.botCheck)?.page;
  const stoppedAt = reads.find((r) => r.stopped != null);
  const pages = reads.flatMap((r) => (r.html == null ? [] : [{ page: r.page, html: r.html }]));
  const attempts = Math.max(...reads.map((r) => r.attempts), 0);
  const pageErrors = reads.filter((r) => r.error).map((r) => r.error!);
  if (unusable) pageErrors.push(unusable);

  // A refusal is recorded as exactly that, and nothing else: "bot_check p1"
  // or "stopped p1: HTTP 503" is what the 07:20 run looks for in kb_run
  // (`refusalOf`), and a bot check's page itself (kept whole in kb-raw) is the
  // detail. One verdict per lane — see "A REFUSAL ON A RETRY" above.
  if (botCheck != null)
    return { marketplace: cfg.marketplace, node: node.key, capture: null, error: botCheckError(botCheck), botCheck, attempts, pages };
  if (stoppedAt) {
    const stopped = { page: stoppedAt.page, status: stoppedAt.stopped! };
    return { marketplace: cfg.marketplace, node: node.key, capture: null, error: stoppedError(stopped.page, stopped.status), stopped, attempts, pages };
  }

  const ladder: [number, string][] = [];
  const detail = new Map<string, Partial<ShelfSlot>>();
  for (const r of reads) {
    ladder.push(...r.ladder);
    for (const [k, v] of r.detail) if (!detail.has(k)) detail.set(k, v);
  }
  ladder.sort((x, y) => x[0] - y[0]);

  const capture: ShelfCapture = {
    marketplace: cfg.marketplace,
    node: node.key,
    date,
    expectedSlots: expected,
    slots: ladder.map(([rank, asin]) => ({ rank, asin, ...(detail.get(asin) ?? {}) })),
  };
  const rejected = validateCapture(capture);
  if (!rejected) return { marketplace: cfg.marketplace, node: node.key, capture, attempts, pages };
  // Name the page that failed as well as the ladder-level verdict: "which page
  // did not answer" is the actionable half, and it was previously lost.
  const error = [`${rejected.reason}: ${rejected.detail}`, ...pageErrors].join(" · ");
  return { marketplace: cfg.marketplace, node: node.key, capture: null, error, attempts, pages };
}

/**
 * True while the pages still to come could lift `have` ranks past
 * validation: each later page carries at most RANKS_PER_PAGE ranks, and
 * `validateCapture` rejects a ladder under MIN_LADDER_COMPLETENESS of
 * `expected`. The same comparison, so a lane that could still bank is never
 * cut short.
 */
export function couldStillPass(have: number, pagesLeft: number, expected: number): boolean {
  return have + pagesLeft * RANKS_PER_PAGE >= expected * MIN_LADDER_COMPLETENESS;
}

/** The run-row error for a lane stopped by a bot check on `page`. */
export const BOT_CHECK_ERROR_PREFIX = "bot_check";
export function botCheckError(page: number): string {
  return `${BOT_CHECK_ERROR_PREFIX} p${page}`;
}

/** The run-row error for a lane stopped by an HTTP 403, 429 or 503 on `page`
 *  that was not a bot check: "stopped p1: HTTP 503". */
export const STOPPED_ERROR_PREFIX = "stopped";
export function stoppedError(page: number, status: number): string {
  return `${STOPPED_ERROR_PREFIX} p${page}: HTTP ${status}`;
}

const STOPPED_RE = new RegExp(`^${STOPPED_ERROR_PREFIX} p\\d+: (HTTP \\d{3})$`);
const BOT_CHECK_RE_ROW = new RegExp(`^${BOT_CHECK_ERROR_PREFIX} p\\d+$`);

/**
 * What Amazon refused a lane with, read back off its run-row error: "bot
 * check", "HTTP 503" (403, 429), or null for any other failure — an empty or
 * short page, a timeout, "skipped: …" — which says nothing about whether
 * Amazon wants the collector to stop asking.
 */
export function refusalOf(error: string | null | undefined): string | null {
  if (!error) return null;
  if (BOT_CHECK_RE_ROW.test(error)) return "bot check";
  return STOPPED_RE.exec(error)?.[1] ?? null;
}

/**
 * Marketplace → what Amazon refused it with, from a run's rows: "bot check",
 * "HTTP 503", or both kinds joined ("bot check and HTTP 429"), in a fixed
 * order so the reason a later lane is skipped with does not depend on row
 * order. Markets with no refusal are absent.
 */
export function refusalsByMarket(rows: { marketplace: string; error: string | null }[]): Map<string, string> {
  const kinds = new Map<string, Set<string>>();
  for (const r of rows) {
    const k = refusalOf(r.error);
    if (!k) continue;
    const seen = kinds.get(r.marketplace) ?? new Set<string>();
    seen.add(k);
    kinds.set(r.marketplace, seen);
  }
  const order = (k: string) => (k === "bot check" ? "" : k);
  return new Map([...kinds].map(([m, ks]) => [m, [...ks].sort((a, b) => order(a).localeCompare(order(b))).join(" and ")]));
}
