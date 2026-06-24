import type { NewsItem } from "../types";

const RSS_CACHE = new Map<string, { exp: number; text: string }>();
const RSS_TTL_MS = 10 * 60_000;
const UA = "Mozilla/5.0 (compatible; Mooboard/1.0)";

type MarketLocale = { hl: string; gl: string; ceid: string; exchangeTerms: string[] };

const MARKET_LOCALES: Record<string, MarketLocale> = {
  HK: { hl: "en-HK", gl: "HK", ceid: "HK:en", exchangeTerms: ["HKEX", "Hong Kong Stock Exchange"] },
  T: { hl: "en-JP", gl: "JP", ceid: "JP:en", exchangeTerms: ["Tokyo Stock Exchange", "JPX"] },
  KS: { hl: "en-KR", gl: "KR", ceid: "KR:en", exchangeTerms: ["Korea Exchange", "KRX"] },
  KQ: { hl: "en-KR", gl: "KR", ceid: "KR:en", exchangeTerms: ["KOSDAQ", "KRX"] },
  SS: { hl: "en-CN", gl: "CN", ceid: "CN:en", exchangeTerms: ["Shanghai Stock Exchange"] },
  SZ: { hl: "en-CN", gl: "CN", ceid: "CN:en", exchangeTerms: ["Shenzhen Stock Exchange"] },
  L: { hl: "en-GB", gl: "GB", ceid: "GB:en", exchangeTerms: ["London Stock Exchange", "RNS"] },
  PA: { hl: "en-FR", gl: "FR", ceid: "FR:en", exchangeTerms: ["Euronext Paris", "AMF"] },
  AS: { hl: "en-NL", gl: "NL", ceid: "NL:en", exchangeTerms: ["Euronext Amsterdam"] },
  BR: { hl: "en-BE", gl: "BE", ceid: "BE:en", exchangeTerms: ["Euronext Brussels"] },
  DE: { hl: "en-DE", gl: "DE", ceid: "DE:en", exchangeTerms: ["Deutsche Boerse", "Xetra"] },
  SW: { hl: "en-CH", gl: "CH", ceid: "CH:en", exchangeTerms: ["SIX Swiss Exchange"] },
  TO: { hl: "en-CA", gl: "CA", ceid: "CA:en", exchangeTerms: ["TSX", "SEDAR"] },
  V: { hl: "en-CA", gl: "CA", ceid: "CA:en", exchangeTerms: ["TSXV", "SEDAR"] },
  AX: { hl: "en-AU", gl: "AU", ceid: "AU:en", exchangeTerms: ["ASX", "Australian Securities Exchange"] },
  SI: { hl: "en-SG", gl: "SG", ceid: "SG:en", exchangeTerms: ["SGX", "Singapore Exchange"] },
  NS: { hl: "en-IN", gl: "IN", ceid: "IN:en", exchangeTerms: ["NSE", "National Stock Exchange"] },
  BO: { hl: "en-IN", gl: "IN", ceid: "IN:en", exchangeTerms: ["BSE", "Bombay Stock Exchange"] },
  TW: { hl: "en-TW", gl: "TW", ceid: "TW:en", exchangeTerms: ["Taiwan Stock Exchange", "TWSE"] },
  TWO: { hl: "en-TW", gl: "TW", ceid: "TW:en", exchangeTerms: ["Taipei Exchange", "TPEx"] },
  ST: { hl: "en-SE", gl: "SE", ceid: "SE:en", exchangeTerms: ["Nasdaq Stockholm"] },
  OL: { hl: "en-NO", gl: "NO", ceid: "NO:en", exchangeTerms: ["Oslo Bors"] },
  CO: { hl: "en-DK", gl: "DK", ceid: "DK:en", exchangeTerms: ["Nasdaq Copenhagen"] },
  MI: { hl: "en-IT", gl: "IT", ceid: "IT:en", exchangeTerms: ["Borsa Italiana"] },
  MC: { hl: "en-ES", gl: "ES", ceid: "ES:en", exchangeTerms: ["Bolsa de Madrid", "CNMV"] },
  SA: { hl: "en-BR", gl: "BR", ceid: "BR:en", exchangeTerms: ["B3", "CVM"] },
};

function marketLocale(symbol: string): MarketLocale | undefined {
  const suffix = symbol.toUpperCase().match(/\.([A-Z]+)$/)?.[1];
  return suffix ? MARKET_LOCALES[suffix] : undefined;
}

function localTicker(symbol: string): string {
  return symbol.replace(/\.[A-Z]+$/i, "");
}

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .trim();
}

function stripTags(value: string): string {
  return decodeXml(value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " "));
}

function firstTag(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? decodeXml(match[1]) : "";
}

function sourceName(block: string, fallbackTitle: string): string {
  const source = firstTag(block, "source");
  if (source) return source;
  const suffix = fallbackTitle.match(/ - ([^-]+)$/);
  return suffix?.[1]?.trim() || "Google News";
}

function cleanTitle(title: string, source: string): string {
  return title.replace(new RegExp(`\\s+-\\s+${source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"), "").trim();
}

function tickerTerms(symbol: string): string[] {
  return Array.from(new Set([symbol.toUpperCase(), localTicker(symbol).toUpperCase()])).filter(Boolean);
}

function companyNameTerms(companyName?: string): string[] {
  if (!companyName?.trim()) return [];
  const raw = companyName.trim().replace(/\s+/g, " ");
  const simplified = raw
    .replace(/\b(class|cl)\s+[a-z]\b/gi, "")
    .replace(/\b[AB]\s*\/\s*S\b/gi, "")
    .replace(/\b(plc|limited|ltd|inc\.?|corp\.?|corporation|co\.?|company|holdings?|holding|group|ag|sa|se|nv|spa|kk|kabushiki kaisha)\b/gi, "")
    .replace(/\b[A-Z]\b(?=\s*(?:$|\/))/, "")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(new Set([raw, simplified].filter((name) => name.length >= 3)));
}

function googleNewsUrl(query: string, locale?: MarketLocale): string {
  return `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=${locale?.hl ?? "en-US"}&gl=${locale?.gl ?? "US"}&ceid=${locale?.ceid ?? "US:en"}`;
}

export function buildCompanyNewsSearchUrl(symbol: string, companyName?: string): string {
  const locale = marketLocale(symbol);
  const tickers = tickerTerms(symbol).join(" OR ");
  const names = companyNameTerms(companyName).map((name) => `"${name}"`);
  const terms = [...names, tickers].join(" OR ");
  return googleNewsUrl(`${terms} stock when:14d`, locale);
}

export function buildCompanyDisclosureSearchUrl(symbol: string, companyName?: string): string {
  const locale = marketLocale(symbol);
  const tickers = tickerTerms(symbol).join(" OR ");
  const names = companyNameTerms(companyName).map((name) => `"${name}"`);
  const issuer = names.length ? names.join(" OR ") : tickers;
  const exchangeTerms = locale?.exchangeTerms?.length ? ` OR "${locale.exchangeTerms.join('" OR "')}"` : "";
  const query = `${issuer} (${tickers}) (filing OR disclosure OR announcement OR results OR report${exchangeTerms}) when:30d`;
  return googleNewsUrl(query, locale);
}

export function parseGoogleNewsRss(xml: string, symbol: string): NewsItem[] {
  const now = Math.floor(Date.now() / 1000);
  const blocks = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map((m) => m[1]);
  return blocks.slice(0, 30).map((block, index) => {
    const rawTitle = firstTag(block, "title");
    const source = sourceName(block, rawTitle);
    const headline = cleanTitle(rawTitle, source);
    const link = firstTag(block, "link");
    const guid = firstTag(block, "guid") || link || `${symbol}-search-${index}`;
    const description = stripTags(firstTag(block, "description"));
    const pubDate = firstTag(block, "pubDate");
    const parsedTime = pubDate ? Math.floor(new Date(pubDate).getTime() / 1000) : NaN;
    return {
      id: `search-${guid}`,
      headline,
      summary: description,
      source,
      url: link || "#",
      datetime: Number.isFinite(parsedTime) ? parsedTime : now - index * 60,
      related: symbol,
    } satisfies NewsItem;
  }).filter((item) => item.headline && item.url);
}

async function fetchRss(url: string): Promise<string> {
  const cached = RSS_CACHE.get(url);
  if (cached && cached.exp > Date.now()) return cached.text;
  const res = await fetch(url, {
    next: { revalidate: 0 },
    headers: { "User-Agent": UA },
  });
  if (!res.ok) throw new Error(`Google News RSS ${res.status}`);
  const text = await res.text();
  RSS_CACHE.set(url, { exp: Date.now() + RSS_TTL_MS, text });
  return text;
}

export async function searchCompanyNews(symbol: string, companyName?: string): Promise<NewsItem[]> {
  try {
    const url = buildCompanyNewsSearchUrl(symbol, companyName);
    const xml = await fetchRss(url);
    return parseGoogleNewsRss(xml, symbol);
  } catch {
    return [];
  }
}

export async function searchCompanyDisclosures(symbol: string, companyName?: string): Promise<NewsItem[]> {
  try {
    const url = buildCompanyDisclosureSearchUrl(symbol, companyName);
    const xml = await fetchRss(url);
    return parseGoogleNewsRss(xml, symbol).map((item) => ({
      ...item,
      id: `disclosure-${item.id}`,
      relevanceReasons: [...(item.relevanceReasons ?? []), "disclosure search"],
    }));
  } catch {
    return [];
  }
}
