import type { NewsConfidence, NewsItem, NewsRelevanceScope, NewsSourceTier } from "../types";
import { UNIVERSE_MAP } from "../universe";

export interface CompanyNewsRelevance {
  scope: NewsRelevanceScope;
  score: number;
  confidence: NewsConfidence;
  reasons: string[];
  sourceTier: NewsSourceTier;
}

const CURATED_ALIASES: Record<string, string[]> = {
  AAPL: ["Apple", "Apple Inc", "iPhone", "iPad", "Mac", "App Store", "Tim Cook"],
  MSFT: ["Microsoft", "Azure", "OpenAI", "Satya Nadella"],
  NVDA: ["Nvidia", "NVIDIA", "Blackwell", "CUDA", "Jensen Huang"],
  AMD: ["AMD", "Advanced Micro Devices", "Instinct", "Ryzen", "EPYC"],
  AVGO: ["Broadcom", "VMware"],
  GOOGL: ["Alphabet", "Google", "YouTube", "Waymo", "Sundar Pichai"],
  META: ["Meta", "Meta Platforms", "Facebook", "Instagram", "WhatsApp", "Reality Labs", "Mark Zuckerberg"],
  AMZN: ["Amazon", "AWS", "Amazon Web Services", "Andy Jassy"],
  TSLA: ["Tesla", "Model Y", "Model 3", "Cybertruck", "Elon Musk"],
  LLY: ["Eli Lilly", "Lilly", "Mounjaro", "Zepbound", "tirzepatide", "orforglipron"],
  MRK: ["Merck", "Keytruda", "pembrolizumab"],
  PFE: ["Pfizer", "Comirnaty", "Paxlovid"],
  JNJ: ["Johnson & Johnson", "J&J", "Janssen", "Stelara", "Darzalex"],
  ABBV: ["AbbVie", "Humira", "Skyrizi", "Rinvoq"],
  UNH: ["UnitedHealth", "UnitedHealthcare", "Optum"],
  JPM: ["JPMorgan", "JPMorgan Chase", "Jamie Dimon"],
  BAC: ["Bank of America", "BofA"],
  WFC: ["Wells Fargo"],
  GS: ["Goldman Sachs"],
  MS: ["Morgan Stanley"],
  V: ["Visa"],
  MA: ["Mastercard"],
};

const AMBIGUOUS_TICKERS = new Set([
  "A", "AI", "ARE", "CAT", "FOR", "GE", "IT", "KEY", "NOW", "ON", "OR", "SO", "T", "TO", "V",
]);

const EXCLUDED_SOURCE_RE =
  /\b(yahoo(?: finance)?|benzinga|motley fool|zacks|investorplace|seeking\s*alpha|thestreet|marketbeat|stocknews\.com|barchart|simply\s*wall|simplywall|stocktwits|quiver quantitative|gurufocus|moomoo|techstock|tipranks|msn|inkl)\b/i;

const OFFICIAL_SOURCE_RE =
  /\b(sec|investor relations|company website|businesswire|business wire|globenewswire|pr newswire|accesswire|london stock exchange|\brns\b|hkex|hong kong stock exchange|jpx|japan exchange|tokyo stock exchange|korea exchange|\bkrx\b|shanghai stock exchange|shenzhen stock exchange|euronext|amf|deutsche boerse|xetra|six swiss exchange|tsx|tsxv|sedar|asx|australian securities exchange|sgx|singapore exchange|nse india|national stock exchange|bse india|bombay stock exchange|taiwan stock exchange|twse|taipei exchange|tpex|nasdaq stockholm|oslo bors|nasdaq copenhagen|borsa italiana|bolsa de madrid|cnmv|\bb3\b|\bcvm\b)\b/i;
const WIRE_SOURCE_RE = /\b(reuters|associated press|\bap\b|dow jones|mt newswires)\b/i;
const MAINSTREAM_SOURCE_RE = /\b(bloomberg|wall street journal|wsj|financial times|\bft\b|cnbc|marketwatch|barron'?s|fortune|axios|business insider|cnn|new york times|nytimes|washington post|the guardian|techcrunch|the verge|forbes|investing\.com|the globe and mail|nikkei|nikkei asia|south china morning post|scmp|japan times|korea herald|caixin)\b/i;
const SPECIALIST_SOURCE_RE = /\b(fierce|biopharma dive|endpoints|stat|firstword pharma|the information|semianalysis|digits to dollars|marketscreener)\b/i;

const OPINION_HEADLINE_RE =
  /\b(is .* (a )?(buy|sell)|should you (buy|sell)|[0-9]+ stocks? to (buy|watch|avoid)|better buy|why i'?m (buying|selling)|my top stock|stock to own|could .* make you rich|millionaire-maker|undervalued stocks?|boring stock story|investor rights alert|room to run|has made .* investors .* fortune|shares are (sliding|trading lower|trading higher)|why .* shares are (sliding|trading lower|trading higher)|price target|stock rating|analyst calls|analysts? .*upgrad(?:e|ed|es)|analysts? .*downgrad(?:e|ed|es)|analysts? offer insights|(?:reiterates?|keeps?|sticks to|maintains?) .*\bstock\b.*\b(buy|hold|sell|neutral|outperform|underperform|overweight|underweight)\b|(?:reiterates?|keeps?|sticks to|maintains?) .*\b(buy|hold|sell|neutral|outperform|underperform|overweight|underweight)\b.*\brating\b|\b(buy|hold|sell|neutral|outperform|underperform|overweight|underweight)\b rating|upgrad(?:e|ed|es) .*to (buy|hold|sell|neutral|overweight|underweight)|downgrad(?:e|ed|es) .*to (buy|hold|sell|neutral|overweight|underweight)|put money to work|adding to (our|my) position|club'?s top|top [0-9]+ things to watch|highly successful people|good luck isn'?t random)\b/i;

const MATERIALITY_RE =
  /\b(earnings|quarterly results|guidance|outlook|revenue|profit|margin|dividend|buyback|merger|acquisition|acquire[sd]?|takeover|deal|partnership|launch|unveil[sd]?|recall|lawsuit|antitrust|probe|investigation|settlement|ceo|cfo|layoffs?|restructuring|fda|approval|clearance|clinical|trial|phase [1-3]|patent|bankruptcy|warning)\b/i;

const MARKET_BACKDROP_RE =
  /\b(fed|federal reserve|fomc|rates?|cpi|inflation|treasury|yields?|nasdaq|s&p 500|dow|futures|stocks (rise|fall|drop|climb)|market|oil|dollar|tariff|geopolitical)\b/i;

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeSymbol(symbol: string) {
  return symbol.replace(/-XYZ$/i, "").replace(/-USD$/i, "").toUpperCase();
}

function baseTicker(symbol: string) {
  return normalizeSymbol(symbol).replace(/\.[A-Z]+$/i, "");
}

function sourceTier(source: string): NewsSourceTier {
  if (EXCLUDED_SOURCE_RE.test(source)) return "excluded-opinion";
  if (OFFICIAL_SOURCE_RE.test(source)) return "official";
  if (WIRE_SOURCE_RE.test(source)) return "wire";
  if (MAINSTREAM_SOURCE_RE.test(source)) return "mainstream";
  if (SPECIALIST_SOURCE_RE.test(source)) return "specialist";
  return "unknown";
}

function normalizedCompanyAliases(companyName?: string): string[] {
  if (!companyName?.trim()) return [];
  const raw = companyName.trim().replace(/\s+/g, " ");
  const simplified = raw
    .replace(/\b(class|cl)\s+[a-z]\b/gi, "")
    .replace(/\b[AB]\s*\/\s*S\b/gi, "")
    .replace(/\b(plc|limited|ltd|inc\.?|corp\.?|corporation|co\.?|company|holdings?|holding|group|ag|sa|se|nv|spa|kk|kabushiki kaisha)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(new Set([raw, simplified].filter((name) => name.length >= 3)));
}

function aliasesFor(symbol: string, companyName?: string): string[] {
  const sym = baseTicker(symbol);
  const base = new Set<string>();
  const universeName = UNIVERSE_MAP.get(sym)?.name;
  for (const value of [...normalizedCompanyAliases(companyName), universeName, ...(CURATED_ALIASES[sym] ?? [])]) {
    if (value && value.trim()) base.add(value.trim());
  }
  return [...base].filter((a) => a.length >= 2);
}

function hasAlias(text: string, aliases: string[]) {
  return aliases.find((alias) => {
    const escaped = escapeRegex(alias);
    return new RegExp(`(^|[^A-Za-z0-9])${escaped}([^A-Za-z0-9]|$)`, "i").test(text);
  });
}

function hasExplicitTicker(text: string, symbol: string) {
  const full = normalizeSymbol(symbol);
  const base = baseTicker(symbol);
  const marketPrefix = "NASDAQ|NYSE|AMEX|LSE|HKEX|TSE|JPX|KRX|SSE|SZSE|ASX|TSX|TSXV|SGX|NSE|BSE|TWSE|EURONEXT|XETRA|SIX";
  const patterns = [`\\$${escapeRegex(base)}\\b`, `\\(${escapeRegex(full)}\\)`, `\\(${escapeRegex(base)}\\)`, `\\b(${marketPrefix}):${escapeRegex(base)}\\b`];
  if (!AMBIGUOUS_TICKERS.has(base)) patterns.push(`\\b${escapeRegex(full)}\\b`, `\\b${escapeRegex(base)}\\b`);
  return new RegExp(`(${patterns.join("|")})`, "i").test(text);
}

export function classifyCompanyNews(
  item: NewsItem,
  context: { symbol: string; companyName?: string },
): CompanyNewsRelevance {
  const symbol = normalizeSymbol(context.symbol);
  const text = `${item.headline ?? ""} ${item.summary ?? ""}`.trim();
  const tier = sourceTier(item.source ?? "");
  const reasons: string[] = [];

  if (tier === "excluded-opinion") {
    return { scope: "rejected", score: -100, confidence: "high", reasons: ["excluded source"], sourceTier: tier };
  }
  if (OPINION_HEADLINE_RE.test(text)) {
    return { scope: "rejected", score: -80, confidence: "high", reasons: ["stock-picking opinion"], sourceTier: tier };
  }

  let score = 0;
  const alias = hasAlias(text, aliasesFor(symbol, context.companyName));
  const explicitTicker = hasExplicitTicker(text, symbol);
  const material = MATERIALITY_RE.test(text);
  const backdrop = MARKET_BACKDROP_RE.test(text);

  if (alias) {
    score += 55;
    reasons.push(`company mention: ${alias}`);
  }
  if (explicitTicker) {
    score += 45;
    reasons.push("explicit ticker");
  }
  if (material) {
    score += 20;
    reasons.push("material event cue");
  }

  if (tier === "official") score += 25;
  else if (tier === "wire") score += 20;
  else if (tier === "mainstream" || tier === "specialist") score += 14;
  else score += 2;

  if (backdrop && !alias && !explicitTicker) {
    return { scope: "market", score: Math.max(score - 20, 0), confidence: "medium", reasons: ["market backdrop"], sourceTier: tier };
  }

  if (alias || explicitTicker) {
    return {
      scope: "company",
      score,
      confidence: score >= 75 ? "high" : "medium",
      reasons,
      sourceTier: tier,
    };
  }

  return {
    scope: "rejected",
    score: -20,
    confidence: "medium",
    reasons: [item.related ? "provider related ticker without text evidence" : "no company evidence"],
    sourceTier: tier,
  };
}

function rankingScore(item: NewsItem): number {
  const score = item.relevanceScore ?? 0;
  const ageDays = Math.max(0, (Date.now() / 1000 - item.datetime) / 86400);
  const recencyPenalty = Math.min(60, ageDays * 2);
  return score - recencyPenalty;
}

export function annotateCompanyNews(
  items: NewsItem[],
  context: { symbol: string; companyName?: string },
): NewsItem[] {
  return items
    .map((item) => {
      const relevance = classifyCompanyNews(item, context);
      return {
        ...item,
        relevanceScope: relevance.scope,
        relevanceScore: relevance.score,
        relevanceReasons: relevance.reasons,
        sourceTier: relevance.sourceTier,
        confidence: relevance.confidence,
      } satisfies NewsItem;
    })
    .filter((item) => item.relevanceScope === "company" || item.relevanceScope === "adjacent")
    .sort((a, b) => rankingScore(b) - rankingScore(a) || b.datetime - a.datetime);
}

export function isExcludedNewsSource(source: string): boolean {
  return sourceTier(source) === "excluded-opinion";
}

export function isLowQualityNewsItem(item: Pick<NewsItem, "headline" | "summary" | "source">): boolean {
  const text = `${item.headline ?? ""} ${item.summary ?? ""}`;
  return sourceTier(item.source ?? "") === "excluded-opinion" || OPINION_HEADLINE_RE.test(text);
}

export function isTrustedNewsSource(source: string): boolean {
  const tier = sourceTier(source);
  return tier === "official" || tier === "wire" || tier === "mainstream" || tier === "specialist";
}
