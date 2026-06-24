import type { NewsItem } from "../types";
import { parseGoogleNewsRss } from "./searchFallback";

const OFFICIAL_RSS_CACHE = new Map<string, { exp: number; text: string }>();
const OFFICIAL_RSS_TTL_MS = 15 * 60_000;
const UA = "Mozilla/5.0 (compatible; Mooboard/1.0)";

type OfficialCompanyConfig = {
  domains: string[];
  label?: string;
};

const OFFICIAL_COMPANY_SOURCES: Record<string, OfficialCompanyConfig> = {
  AAPL: { domains: ["apple.com/newsroom", "investor.apple.com"], label: "Apple" },
  MSFT: { domains: ["news.microsoft.com", "microsoft.com/en-us/Investor"], label: "Microsoft" },
  NVDA: { domains: ["nvidianews.nvidia.com", "investor.nvidia.com"], label: "NVIDIA" },
  GOOGL: { domains: ["abc.xyz/investor", "blog.google", "investor.google"], label: "Alphabet" },
  META: { domains: ["investor.fb.com", "about.fb.com/news", "about.meta.com/news"], label: "Meta" },
  AMZN: { domains: ["ir.aboutamazon.com", "aboutamazon.com/news"], label: "Amazon" },
  TSLA: { domains: ["ir.tesla.com"], label: "Tesla" },
  LLY: { domains: ["investor.lilly.com", "lilly.com/news"], label: "Eli Lilly" },
  MRK: { domains: ["merck.com/news", "investors.merck.com"], label: "Merck" },
  PFE: { domains: ["pfizer.com/news", "investors.pfizer.com"], label: "Pfizer" },
  JNJ: { domains: ["jnj.com/media-center", "investor.jnj.com"], label: "Johnson & Johnson" },
  ABBV: { domains: ["news.abbvie.com", "investors.abbvie.com"], label: "AbbVie" },
  UNH: { domains: ["unitedhealthgroup.com/newsroom", "unitedhealthgroup.com/investors"], label: "UnitedHealth Group" },
  JPM: { domains: ["jpmorganchase.com/ir", "jpmorganchase.com/news"], label: "JPMorgan Chase" },
  BAC: { domains: ["newsroom.bankofamerica.com", "investor.bankofamerica.com"], label: "Bank of America" },
  WFC: { domains: ["newsroom.wf.com", "wellsfargo.com/about/investor-relations"], label: "Wells Fargo" },
  GS: { domains: ["goldmansachs.com/pressroom", "goldmansachs.com/investor-relations"], label: "Goldman Sachs" },
  MS: { domains: ["morganstanley.com/press-releases", "morganstanley.com/about-us-ir"], label: "Morgan Stanley" },
};

function normalizeSymbol(symbol: string): string {
  return symbol.replace(/-XYZ$/i, "").replace(/-USD$/i, "").replace(/\.[A-Z]+$/i, "").toUpperCase();
}

function googleNewsUrl(query: string): string {
  return `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
}

function companyTerms(symbol: string, companyName?: string): string[] {
  const terms = new Set<string>([normalizeSymbol(symbol)]);
  if (companyName?.trim()) terms.add(`"${companyName.trim().replace(/\s+/g, " ")}"`);
  return [...terms];
}

function hostPath(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname.replace(/^www\./, "")}${parsed.pathname}`.toLowerCase();
  } catch {
    return "";
  }
}

function domainMatches(url: string, domains: string[]): boolean {
  const path = hostPath(url);
  if (!path) return false;
  return domains.some((domain) => path.startsWith(domain.toLowerCase().replace(/^www\./, "")));
}

function sourceMatchesCompany(source: string, symbol: string, companyName?: string): boolean {
  const config = OFFICIAL_COMPANY_SOURCES[normalizeSymbol(symbol)];
  const needles = [config?.label, companyName]
    .filter((value): value is string => Boolean(value?.trim()))
    .map((value) => value.toLowerCase().replace(/\b(inc\.?|corp\.?|corporation|company|co\.?)\b/g, "").replace(/\s+/g, " ").trim())
    .filter((value) => value.length >= 3);
  const normalizedSource = source.toLowerCase().replace(/\b(inc\.?|corp\.?|corporation|company|co\.?)\b/g, "").replace(/\s+/g, " ").trim();
  return needles.some((needle) => normalizedSource.includes(needle) || needle.includes(normalizedSource));
}

function summaryWithProvenance(summary: string): string {
  const clean = summary.trim();
  return clean ? `Official company source. ${clean}` : "Official company source.";
}

const NON_EVENT_PAGE_RE = /\b(author|archive|tag|category|page \d+ of \d+|search results?|all news|newsroom home)\b/i;
const OFFICIAL_EVENT_RE =
  /\b(announc(?:e|es|ed|ing)|reports?|results?|earnings|quarter|dividend|buyback|guidance|outlook|launch(?:es|ed)?|unveil(?:s|ed)?|introduc(?:e|es|ed|ing)|release(?:s|d)?|complete(?:s|d)?|appoint(?:s|ed)?|ceo|cfo|partnership|collaboration|acquisition|acquire[sd]?|merger|agreement|fda|approval|clearance|clinical|trial|phase [1-3]|data|study|conference|presentation|investor day|capital return)\b/i;

function cleanOfficialHeadline(headline: string, companyName?: string): string {
  const company = companyName?.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const suffixes = ["Microsoft News", company].filter(Boolean).join("|");
  return suffixes ? headline.replace(new RegExp(`\\s+-\\s+(?:${suffixes})$`, "i"), "").trim() : headline;
}

function isOfficialEventItem(item: NewsItem): boolean {
  const text = `${item.headline} ${item.summary} ${item.url}`;
  if (NON_EVENT_PAGE_RE.test(text)) return false;
  return OFFICIAL_EVENT_RE.test(text);
}

export function officialDomainsForSymbol(symbol: string): string[] {
  return [...(OFFICIAL_COMPANY_SOURCES[normalizeSymbol(symbol)]?.domains ?? [])];
}

export function buildOfficialCompanySearchUrl(symbol: string, companyName?: string): string | undefined {
  const domains = officialDomainsForSymbol(symbol);
  if (!domains.length) return undefined;
  const domainClause = domains.map((domain) => `site:${domain}`).join(" OR ");
  const issuerClause = companyTerms(symbol, companyName).join(" OR ");
  return googleNewsUrl(`(${issuerClause}) (${domainClause}) (news OR press release OR investor relations OR results OR announces) when:30d`);
}

export function officialCompanyNewsFromRss(xml: string, symbol: string, companyName?: string): NewsItem[] {
  const domains = officialDomainsForSymbol(symbol);
  if (!domains.length) return [];
  return parseGoogleNewsRss(xml, normalizeSymbol(symbol))
    .map((item) => ({ ...item, headline: cleanOfficialHeadline(item.headline, companyName) }))
    .filter((item) => domainMatches(item.url, domains) || sourceMatchesCompany(item.source, symbol, companyName))
    .filter(isOfficialEventItem)
    .slice(0, 8)
    .map((item) => ({
      ...item,
      id: `official-${String(item.id).replace(/^search-/, "")}`,
      summary: summaryWithProvenance(item.summary),
      source: "Investor Relations",
      related: normalizeSymbol(symbol),
      relevanceScope: "company",
      relevanceScore: 96,
      relevanceReasons: ["official company domain"],
      sourceTier: "official",
      confidence: "high",
    }));
}

async function fetchOfficialRss(url: string): Promise<string> {
  const cached = OFFICIAL_RSS_CACHE.get(url);
  if (cached && cached.exp > Date.now()) return cached.text;
  const res = await fetch(url, {
    next: { revalidate: 0 },
    headers: { "User-Agent": UA },
  });
  if (!res.ok) throw new Error(`Official company RSS ${res.status}`);
  const text = await res.text();
  OFFICIAL_RSS_CACHE.set(url, { exp: Date.now() + OFFICIAL_RSS_TTL_MS, text });
  return text;
}

export async function getOfficialCompanyNews(symbol: string, companyName?: string): Promise<NewsItem[]> {
  try {
    const url = buildOfficialCompanySearchUrl(symbol, companyName);
    if (!url) return [];
    const xml = await fetchOfficialRss(url);
    return officialCompanyNewsFromRss(xml, symbol, companyName);
  } catch {
    return [];
  }
}
