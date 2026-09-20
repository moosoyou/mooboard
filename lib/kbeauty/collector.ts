import "server-only";

import type { ShelfCapture, ShelfSlot } from "./shelf";
import { validateCapture } from "./shelf";
import { MARKETS, type MarketConfig } from "./marketplaces";
import { NODES, ROOT_NODE_KEY, type ShelfNode } from "./nodes";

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
 * it is allowed to be banked, and a marketplace that fails twice is reported as
 * unread rather than banked as an empty ladder.
 *
 * POSTURE: direct fetch plus ONE direct retry. No proxy, no unblocker. If
 * Amazon blocks the deploy, the correct outcome is that the lane goes dark and
 * the UI says so — routing around a block would turn a passive ToS breach into
 * deliberate circumvention, and would mean the lane could never honestly fail.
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
export const DEPTH = 100;
const PAGES = [1, 2];
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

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
  const m = RATING_RE.exec(segment);
  if (!m) return null;
  const rating = Number(m[1].replace(",", "."));
  const reviews = Number(m[2].replace(/\D/g, ""));
  if (!Number.isFinite(rating) || !Number.isFinite(reviews)) return null;
  return { rating, reviews };
}

async function fetchPage(cfg: MarketConfig, path: string, pg: number, timeoutMs: number): Promise<string | null> {
  try {
    const res = await fetch(`https://www.${cfg.domain}/gp/bestsellers/${path}/?pg=${pg}`, {
      headers: {
        "User-Agent": UA,
        "Accept-Language": `${cfg.locale},en;q=0.8`,
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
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
  attempts: number;
  /** Raw HTML of the pages read on the final attempt, each with its Amazon
   *  page number — kept so a later parser fix can be replayed against what was
   *  actually served. A page whose fetch failed is simply absent, by number. */
  pages: { page: number; html: string }[];
}

/** Keep the page number with the HTML; a null fetch leaves a hole by number,
 *  never a renumbering of the pages that did arrive. */
function numberPages(pages: (string | null)[]): { page: number; html: string }[] {
  return PAGES.flatMap((page, i) => (pages[i] == null ? [] : [{ page, html: pages[i]! }]));
}

/**
 * Collect one marketplace for one node: fetch both pages, assemble, validate.
 * One retry on an unusable result — the observed failure mode is a 200 with no
 * ladder, which a retry fixes. Two failures means the lane is dark for this run.
 *
 * A node with no path for this marketplace is reported as such and never
 * fetched: an unconfigured market is an honest "not collected", not a failure.
 */
export async function collectMarket(
  cfg: MarketConfig,
  date: string,
  timeoutMs = 25_000,
  node: ShelfNode = ROOT_NODE,
): Promise<CollectResult> {
  const path = node.paths[cfg.marketplace];
  if (!path)
    return { marketplace: cfg.marketplace, node: node.key, capture: null, error: "not configured for this node", attempts: 0, pages: [] };

  let lastPages: { page: number; html: string }[] = [];
  const reasons: string[] = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    const pages = await Promise.all(PAGES.map((pg) => fetchPage(cfg, path, pg, timeoutMs)));
    lastPages = numberPages(pages);
    if (pages.some((p) => p == null)) {
      reasons.push(`attempt ${attempt}: fetch failed (page ${PAGES.filter((_, i) => pages[i] == null).join(", ")})`);
      continue;
    }

    const ladder: [number, string][] = [];
    const detail = new Map<string, Partial<ShelfSlot>>();
    for (const html of pages) {
      const parsed = parsePage(html!);
      ladder.push(...parsed.ladder);
      for (const [k, v] of parsed.detail) if (!detail.has(k)) detail.set(k, v);
    }
    ladder.sort((x, y) => x[0] - y[0]);

    const slots: ShelfSlot[] = ladder.map(([rank, asin]) => ({
      rank,
      asin,
      ...(detail.get(asin) ?? {}),
    }));
    const capture: ShelfCapture = {
      marketplace: cfg.marketplace,
      node: node.key,
      date,
      expectedSlots: DEPTH,
      slots,
    };
    const rejected = validateCapture(capture);
    if (!rejected) return { marketplace: cfg.marketplace, node: node.key, capture, attempts: attempt, pages: lastPages };
    // Retry once; the recorded error names what happened on BOTH attempts.
    reasons.push(`attempt ${attempt}: ${rejected.reason}: ${rejected.detail}`);
  }
  return { marketplace: cfg.marketplace, node: node.key, capture: null, error: reasons.join("; "), attempts: 2, pages: lastPages };
}
