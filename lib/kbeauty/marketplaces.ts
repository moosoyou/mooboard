/**
 * The marketplaces the shelf is read from — and how to get back to the source.
 *
 * Client-safe ON PURPOSE. The collector is `server-only`, so a component that
 * wants to link a ranked SKU to its Amazon listing cannot import from it. This
 * module holds the marketplace table both sides need; `collector.ts` imports
 * MARKETS from here so the domain list has exactly one definition and a market
 * added to the collector can never disagree with the links the UI renders.
 *
 * WHY THE LINKS MATTER. Every number on this board is scraped, and a scraped
 * number nobody can check is indistinguishable from a fabricated one. An ASIN
 * is Amazon's own primary key: showing it, and linking to /dp/{ASIN} on the
 * marketplace the rank was read from, makes every row falsifiable in one click.
 */

export interface MarketConfig {
  marketplace: string;
  domain: string;
  locale: string;
}

/**
 * The marketplaces the collector reads.
 *
 * JAPAN IS THE OUTLIER AND IS HERE ON PURPOSE. It is the largest export market
 * for Korean cosmetics, and a K-beauty board without it invites the reader to
 * treat five Western ladders as the whole Amazon story — VT's Reedle Shot and
 * rom&nd, to name two, live there and nowhere in this set. It also costs more
 * than a row in this table: Japanese listings write Korean brands in KATAKANA
 * (メディキューブ, イニスフリー) or as "LATIN(カタカナ)", so `attribution.ts`
 * matches katakana and `universe.ts` carries the Japanese trade names. Adding
 * the market without those would have rendered Japan as nearly empty, which
 * reads as "K-beauty is absent there" — the fabrication this board exists to
 * refuse.
 */
export const MARKETS: MarketConfig[] = [
  { marketplace: "US", domain: "amazon.com", locale: "en-US" },
  { marketplace: "UK", domain: "amazon.co.uk", locale: "en-GB" },
  { marketplace: "DE", domain: "amazon.de", locale: "de-DE" },
  { marketplace: "FR", domain: "amazon.fr", locale: "fr-FR" },
  { marketplace: "ES", domain: "amazon.es", locale: "es-ES" },
  { marketplace: "JP", domain: "amazon.co.jp", locale: "ja-JP" },
];

const DOMAIN_BY_MARKET: Record<string, string> = Object.fromEntries(
  MARKETS.map((m) => [m.marketplace, m.domain]),
);

/** Amazon's ASIN format. Anything else is not an identifier we can link. */
const ASIN_RE = /^[A-Z0-9]{10}$/;

/** Human label for a marketplace, for link titles and screen readers. */
export const MARKET_LABEL: Record<string, string> = {
  US: "Amazon US",
  UK: "Amazon UK",
  DE: "Amazon Germany",
  FR: "Amazon France",
  ES: "Amazon Spain",
  JP: "Amazon Japan",
};

const IN_PROSE: Record<string, string> = { US: "the US", UK: "the UK", DE: "Germany", FR: "France", ES: "Spain", JP: "Japan" };

/**
 * A market named in running prose, as the Reference names it: "the US", "the
 * UK", "Germany" … "Japan" — never a bare code as a noun ("rose in US", "the
 * comparisons in US and Spain"). Takes a code or a short name (overview's
 * MARKET_NAME: "US", "Germany"); anything else ("Amazon US") comes back as
 * given. A label in parentheses or a column keeps its short form.
 */
export function marketInProse(m: string): string {
  return IN_PROSE[m] ?? m;
}

/**
 * Canonical product URL for a ranked slot, or null.
 *
 * Returns NULL for an unknown marketplace or a malformed ASIN rather than
 * guessing a domain — a link that 404s is worse than no link here, because the
 * entire point of the link is to prove the row is real.
 */
export function productUrl(marketplace: string, asin: string): string | null {
  const domain = DOMAIN_BY_MARKET[marketplace];
  if (!domain) return null;
  if (!ASIN_RE.test(asin)) return null;
  return `https://www.${domain}/dp/${asin}`;
}
