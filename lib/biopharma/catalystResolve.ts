import type { CatalystCalendarPriority } from "./catalystCalendarTypes";

/**
 * Pure helpers for the watchlist-driven catalyst engine. Kept free of
 * `server-only` and network so they can be unit-tested directly.
 *
 * The hard problem the catalyst engine solves is ticker → ClinicalTrials.gov
 * lead-sponsor name. We resolve a company name from the quote provider, turn it
 * into a sponsor query (`sponsorQuery`), then *verify* the trials we get back
 * actually belong to that company (`sponsorMatches`) so a fuzzy name can't
 * attribute another sponsor's pipeline to the user's ticker.
 */

// Legal-entity suffixes and corporate-form words stripped from a company name
// before it becomes a sponsor query. Global coverage: US, UK, EU, JP, KR forms.
const LEGAL_SUFFIX_RE =
  /\b(incorporated|inc|corporation|corp|company|companies|co|limited|ltd|llc|lp|plc|holdings?|group|ag|a\/s|n\.?v|s\.?a|s\.?p\.?a|spa|gmbh|kabushiki|k\.?k|kk|oyj|ab|asa|bv|se|sas|pte|berhad|bhd|public|enterprises?)\b/gi;

// Domain-generic descriptors that, on their own, must NOT be treated as a match
// anchor — "Pharmaceuticals" alone shouldn't link two unrelated sponsors.
const GENERIC_TOKENS = new Set([
  "pharmaceuticals",
  "pharmaceutical",
  "pharma",
  "pharmaceutica",
  "therapeutics",
  "therapeutic",
  "biopharmaceuticals",
  "biopharma",
  "biosciences",
  "bioscience",
  "biotechnology",
  "biotech",
  "biologics",
  "sciences",
  "science",
  "laboratories",
  "laboratory",
  "labs",
  "lab",
  "medical",
  "medicine",
  "medicines",
  "health",
  "healthcare",
  "diagnostics",
  "genetics",
  "genomics",
  "oncology",
  "international",
  "global",
  "industries",
  "industry",
  "and",
  "the",
  "of",
  "for",
  "group",
]);

// Geographic prefixes (Chinese provinces + major pharma-hub cities). Many Chinese
// sponsors are "<Place> <Brand> Pharmaceutical", so a place name must NOT act as
// a brand anchor — otherwise "Jiangsu Hengrui" would falsely match "Jiangsu
// Simcere"/"Jiangsu Hansoh". Used to keep matching/anchoring brand-specific.
const GEO_TOKENS = new Set<string>([
  "jiangsu", "zhejiang", "guangdong", "shandong", "sichuan", "jiangxi", "hubei", "hunan",
  "fujian", "anhui", "liaoning", "hebei", "henan", "shaanxi", "shanxi", "yunnan", "guangxi",
  "gansu", "jilin", "heilongjiang", "hainan", "qinghai", "guizhou", "ningxia", "xinjiang",
  "shanghai", "beijing", "tianjin", "chongqing", "shenzhen", "guangzhou", "suzhou", "hangzhou",
  "nanjing", "chengdu", "wuhan", "qingdao", "dalian", "xiamen", "ningbo", "wuxi", "taizhou",
  "lianyungang", "china", "chinese",
]);
const isGeo = (t: string) => GEO_TOKENS.has(t);

const HEALTH_INDUSTRY_RE =
  /pharmaceutical|biotechnology|drug|health|medical|life science|diagnostic|therapeutic|genomic|hospital|clinical|medtech/i;

// Common company-name abbreviations expanded to the full form ClinicalTrials.gov
// indexes, so a Yahoo name like "Hanmi Pharm. Co., Ltd." resolves against the
// registry's "Hanmi Pharmaceutical Company Limited". Whole-word only — never
// matches inside "Pharmaceutical"/"Pharma".
const ABBREVIATIONS: Record<string, string> = {
  pharm: "pharmaceutical",
  pharms: "pharmaceuticals",
  labs: "laboratories",
  lab: "laboratory",
  mfg: "manufacturing",
  intl: "international",
  natl: "national",
};
const ABBREV_RE = /\b(pharms|pharm|labs|lab|mfg|intl|natl)\b/gi;
export function expandAbbreviations(name: string): string {
  return name.replace(ABBREV_RE, (m) => {
    const full = ABBREVIATIONS[m.toLowerCase()];
    if (!full) return m;
    return /^[A-Z]/.test(m) ? full[0].toUpperCase() + full.slice(1) : full; // preserve case
  });
}

function tokenize(name: string): string[] {
  return expandAbbreviations(name)
    .toLowerCase()
    .replace(LEGAL_SUFFIX_RE, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Normalize a company name into a ClinicalTrials.gov LeadSponsorName query
 * phrase: drop legal suffixes and trailing punctuation, collapse whitespace.
 * Returns "" when nothing meaningful remains.
 */
export function sponsorQuery(name: string | undefined | null): string {
  if (!name) return "";
  return expandAbbreviations(name)
    .replace(LEGAL_SUFFIX_RE, " ")
    .replace(/[.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    // Drop a connector word orphaned by suffix removal ("Eli Lilly and
    // Company" → "Eli Lilly and" → "Eli Lilly").
    .replace(/\s+(and|of|the|for|&)$/i, "")
    .trim();
}

/** Significant (non-generic, length ≥ 2) tokens used as match anchors. */
function anchorTokens(name: string): Set<string> {
  return new Set(tokenize(name).filter((t) => t.length >= 2 && !GENERIC_TOKENS.has(t)));
}

/**
 * The single most distinctive (longest, ≥4-char, non-generic) token of a company
 * name — a fallback CT.gov LeadSponsorName query used only when the full-name
 * query returns nothing (e.g. unforeseen name-format mismatches). Returns "" when
 * no token is distinctive enough to query safely. The `sponsorMatches` guard
 * still verifies every returned study, so a broad anchor can't misattribute.
 */
export function distinctiveAnchor(name: string | undefined | null): string {
  if (!name) return "";
  const toks = tokenize(name).filter((t) => t.length >= 4 && !GENERIC_TOKENS.has(t));
  // Prefer a brand token over a geographic one ("Jiangsu Hengrui" → "hengrui",
  // not the province "jiangsu" which would over-fetch same-region companies).
  toks.sort((a, b) => (isGeo(a) ? 1 : 0) - (isGeo(b) ? 1 : 0) || b.length - a.length);
  return toks[0] ?? "";
}

/**
 * Guard against fuzzy false positives: a returned study's lead sponsor must
 * share at least one significant (brand) token with the resolved company name.
 * "Vertex Pharmaceuticals" ↔ "Vertex Pharmaceuticals Incorporated" → match on
 * {vertex}; "Apple" ↔ "Apple Tree Partners" would match, which is why the
 * engine also gates on industry before ever querying.
 */
export function sponsorMatches(resolvedName: string | undefined | null, leadSponsorName: string | undefined | null): boolean {
  if (!resolvedName || !leadSponsorName) return false;
  const a = anchorTokens(resolvedName);
  const b = anchorTokens(leadSponsorName);
  if (a.size === 0 || b.size === 0) return false;
  const shared = [...a].filter((t) => b.has(t));
  if (shared.length === 0) return false;
  // A shared brand (non-geographic) token is a real match.
  if (shared.some((t) => !isGeo(t))) return true;
  // Only a geographic token is shared (e.g. "Jiangsu") → accept ONLY if both
  // names are place-only (no brand token at all); otherwise it's a same-region
  // false positive between different companies.
  const aHasBrand = [...a].some((t) => !isGeo(t));
  const bHasBrand = [...b].some((t) => !isGeo(t));
  return !aHasBrand && !bHasBrand;
}

/**
 * Whether to spend a CT.gov call on this ticker. Unknown industry → attempt
 * (international names often lack industry data, and the match guard still
 * protects attribution); a known non-healthcare industry → skip.
 */
export function shouldQueryCatalysts(industry: string | undefined | null): boolean {
  if (!industry) return true;
  return HEALTH_INDUSTRY_RE.test(industry);
}

/**
 * Phase-aware priority so the agenda surfaces the highest-signal events first
 * even as Phase 2 volume comes in: Phase 3 → high, Phase 2 → medium, otherwise
 * fall back to recruitment status.
 */
export function priorityForPhase(
  phase: string | null | undefined,
  status?: string | null,
): CatalystCalendarPriority {
  if (phase?.includes("3")) return "high";
  if (phase?.includes("2")) return "medium";
  if (/recruiting|active/i.test(status ?? "")) return "medium";
  return "low";
}
