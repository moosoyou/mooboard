import "server-only";

import type { ShelfCapture, ShelfSlot } from "./shelf";
import { validateCapture } from "./shelf";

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
 */

export interface MarketConfig {
  marketplace: string;
  domain: string;
  locale: string;
}

/** The five marketplaces, all reading the `beauty` browse node. Verified that
 *  /gp/bestsellers/beauty and the canonical /Best-Sellers-.../zgbs/beauty form
 *  return byte-identical ladders (100/100 rank+ASIN matches), so the short path
 *  is used — the canonical form has a localised slug per market. */
export const MARKETS: MarketConfig[] = [
  { marketplace: "US", domain: "amazon.com", locale: "en-US" },
  { marketplace: "UK", domain: "amazon.co.uk", locale: "en-GB" },
  { marketplace: "DE", domain: "amazon.de", locale: "de-DE" },
  { marketplace: "FR", domain: "amazon.fr", locale: "fr-FR" },
  { marketplace: "ES", domain: "amazon.es", locale: "es-ES" },
];

export const NODE = "beauty";
export const DEPTH = 100;
const PAGES = [1, 2];
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

/** Rating + review count, across the locales we collect. */
const RATING_RE =
  /aria-label="([\d.,]+) (?:out of 5 stars|sur 5 étoiles|von 5 Sternen|de 5 estrellas|su 5 stelle)[,\s]+([\d.,]+)/;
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

async function fetchPage(cfg: MarketConfig, pg: number, timeoutMs: number): Promise<string | null> {
  try {
    const res = await fetch(`https://www.${cfg.domain}/gp/bestsellers/${NODE}/?pg=${pg}`, {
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

/** Parse one page into (rank → ASIN) plus whatever detail was server-rendered. */
function parsePage(html: string): { ladder: [number, string][]; detail: Map<string, Partial<ShelfSlot>> } {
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
  let a: RegExpExecArray | null;
  while ((a = asinRe.exec(html))) {
    const asin = a[1];
    if (detail.has(asin)) continue;
    const seg = html.slice(a.index, a.index + 9000);
    const t = TITLE_RE.exec(seg);
    if (!t) continue;
    const ar = RATING_RE.exec(seg);
    const im = IMAGE_RE.exec(seg);
    detail.set(asin, {
      title: decodeEntities(t[1]).trim(),
      rating: ar ? Number(ar[1].replace(",", ".")) : undefined,
      reviews: ar ? Number(ar[2].replace(/[^\d]/g, "")) : undefined,
      image: im ? im[1] : undefined,
    });
  }
  return { ladder, detail };
}

export interface CollectResult {
  marketplace: string;
  capture: ShelfCapture | null;
  /** Populated when the capture could not be trusted. */
  error?: string;
  attempts: number;
}

/**
 * Collect one marketplace: fetch both pages, assemble, validate. One retry on
 * an unusable result — the observed failure mode is a 200 with no ladder, which
 * a retry fixes. Two failures means the lane is dark for this run.
 */
export async function collectMarket(
  cfg: MarketConfig,
  date: string,
  timeoutMs = 25_000,
): Promise<CollectResult> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const pages = await Promise.all(PAGES.map((pg) => fetchPage(cfg, pg, timeoutMs)));
    if (pages.some((p) => p == null)) continue;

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
      node: NODE,
      date,
      expectedSlots: DEPTH,
      slots,
    };
    const rejected = validateCapture(capture);
    if (!rejected) return { marketplace: cfg.marketplace, capture, attempts: attempt };
    // Retry once; if the second attempt also fails, report the reason.
    if (attempt === 2)
      return {
        marketplace: cfg.marketplace,
        capture: null,
        error: `${rejected.reason}: ${rejected.detail}`,
        attempts: attempt,
      };
  }
  return { marketplace: cfg.marketplace, capture: null, error: "fetch failed twice", attempts: 2 };
}
