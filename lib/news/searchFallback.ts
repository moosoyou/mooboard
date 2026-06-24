import type { NewsItem } from "../types";

const RSS_CACHE = new Map<string, { exp: number; text: string }>();
const RSS_TTL_MS = 10 * 60_000;
const UA = "Mozilla/5.0 (compatible; Mooboard/1.0)";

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

export function buildCompanyNewsSearchUrl(symbol: string, companyName?: string): string {
  const terms = companyName && companyName.trim() ? `"${companyName.trim()}" OR ${symbol}` : symbol;
  const query = `${terms} stock when:14d`;
  return `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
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
