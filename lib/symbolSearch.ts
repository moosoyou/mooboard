import type { SearchResult } from "./types";

/** Exchange suffixes we can quote via Yahoo. Keeps US tickers plus the major
 * global exchanges (HK first-class) and drops noisy minor cross-listings. */
export const INTL_SUFFIXES = new Set([
  "HK", "T", "SS", "SZ", "TW", "KS", "KQ", "L", "PA", "DE", "SW", "AS", "MI",
  "MC", "TO", "V", "NS", "BO", "SI", "AX", "HE", "ST", "CO", "OL", "BR", "LS",
]);

export function isSearchableSymbol(symbol: string | undefined): boolean {
  if (!symbol) return false;
  const dot = symbol.lastIndexOf(".");
  if (dot === -1) return true; // US-listed
  return INTL_SUFFIXES.has(symbol.slice(dot + 1).toUpperCase());
}

export function isTickerLikeQuery(q: string): boolean {
  const trimmed = q.trim();
  return /^[A-Za-z0-9.^=\-]{1,16}$/.test(trimmed);
}

type YahooQuote = {
  symbol?: string;
  shortname?: string;
  longname?: string;
  quoteType?: string;
  typeDisp?: string;
  exchange?: string;
  exchDisp?: string;
};

/** Yahoo exchange codes for OTC / pink-sheet venues. These surface foreign
 * companies as redundant US "foreign ordinary"/ADR lines (e.g. WXIBF, TCEHY,
 * NSRGY) that duplicate the real exchange listing we already cover
 * (2269.HK, 0700.HK, NESN.SW), so we drop them from search. */
const OTC_EXCHANGES = new Set([
  "PNK", "PNQ", "OID", "OTC", "OTCBB", "OQB", "OQX", "OOTC", "GREY", "EXPM", "YHD",
]);

function isOtcListing(q: YahooQuote): boolean {
  const code = String(q.exchange ?? "").toUpperCase();
  const disp = String(q.exchDisp ?? "").toLowerCase();
  return OTC_EXCHANGES.has(code) || /\botc\b|pink|grey|gray|expert market/.test(disp);
}

function yahooType(q: YahooQuote): string {
  const quoteType = String(q.quoteType ?? "").toUpperCase();
  if (quoteType === "EQUITY") return "Common Stock";
  if (quoteType === "ETF") return "ETF";
  return q.typeDisp || q.quoteType || "";
}

function isYahooEquityLike(q: YahooQuote): boolean {
  const quoteType = String(q.quoteType ?? "").toUpperCase();
  const typeDisp = String(q.typeDisp ?? "").toLowerCase();
  return quoteType === "EQUITY" || quoteType === "ETF" || typeDisp === "equity" || typeDisp === "etf";
}

export function mapYahooSearchQuotes(
  quotes: YahooQuote[],
  seen: Set<string> = new Set(),
): SearchResult[] {
  const out: SearchResult[] = [];
  for (const q of quotes) {
    const symbol = String(q.symbol ?? "").trim();
    if (!isSearchableSymbol(symbol)) continue;
    if (!isYahooEquityLike(q)) continue;
    const key = symbol.toUpperCase();
    if (seen.has(key)) continue;
    // Suppress OTC/pink-sheet duplicates — and record them in `seen` so the
    // downstream Finnhub merge skips the same ticker on an exact-symbol query.
    if (isOtcListing(q)) {
      seen.add(key);
      continue;
    }
    seen.add(key);
    out.push({
      symbol,
      description: q.longname || q.shortname || symbol,
      type: yahooType(q),
    });
  }
  return out;
}
