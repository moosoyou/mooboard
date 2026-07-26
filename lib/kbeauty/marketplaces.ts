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

/** The five marketplaces, all reading the `beauty` browse node. */
export const MARKETS: MarketConfig[] = [
  { marketplace: "US", domain: "amazon.com", locale: "en-US" },
  { marketplace: "UK", domain: "amazon.co.uk", locale: "en-GB" },
  { marketplace: "DE", domain: "amazon.de", locale: "de-DE" },
  { marketplace: "FR", domain: "amazon.fr", locale: "fr-FR" },
  { marketplace: "ES", domain: "amazon.es", locale: "es-ES" },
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
};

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
