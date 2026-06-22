/**
 * Deterministic, rule-based classification. Pure functions over text only —
 * no network, no model knowledge, no synthesized data. Extraction helpers
 * (phase / agency / decision) return values ONLY when literally present in the
 * supplied text, so they are source-backed by construction.
 */
import type { EventType, Impact } from "./types";

/** Keyword rules per event type. Precedence (for ties) is the array order. */
const TYPE_RULES: { type: EventType; re: RegExp }[] = [
  {
    type: "regulatory",
    re: /\b(fda|ema|mhra|pmda|nmpa|approv\w+|clearance|cleared|complete response letter|\bcrl\b|pdufa|breakthrough therapy|fast track|priority review|orphan drug|accelerated approval|marketing authoriz\w+|marketing authoris\w+|\bbla\b|\bnda\b|\bsnda\b|warning letter|recall|regulatory designation|advisory committee|adcom|label expansion)\b/i,
  },
  {
    type: "deal",
    re: /\b(?:acquir\w+|acquisition|merger|to buy|buyout|takeover|licen[sc]\w+|licensing|partnership|partner with|collaborat\w+|joint venture|definitive agreement|option to|milestone payment|upfront payment|royalt\w+|divest\w+|stake in|tender offer|deal for|deal to)\b|(?:\$|usd\s?)[\d.,]+\s*(?:billion|bn|million|mn|trillion|tn)\s+(?:deal|takeover|acquisition|merger)|\bstrikes?\s+(?:a\s+)?[\w$.,\s]{0,20}?\bdeal\b/i,
  },
  {
    type: "clinical",
    re: /\b(phase\s*(1|2|3|i{1,3})|topline|top-line|primary endpoint|secondary endpoint|met (its|the)[\w\s]*endpoint|data readout|readout|interim (analysis|data|results)|clinical trial|pivotal (trial|study)|cohort|enrollment|dosing|efficacy|overall survival|progression-free|statistically significant)\b/i,
  },
  {
    type: "commercial",
    re: /\b(launch\w*|net sales|sales (of|growth|decline)|revenue|prescriptions|\bscripts?\b|market share|pricing|price (cut|hike|increase)|reimbursement|formulary|guidance|quarterly (results|earnings)|q[1-4] (results|earnings)|demand)\b/i,
  },
  {
    type: "catalyst",
    re: /\b(to present|will present|to report|investor day|r&d day|upcoming|data expected|expected (in|by|during)|anticipat\w+|scheduled|set to|symposium|outlook for)\b/i,
  },
];

export interface TypeResult {
  type: EventType;
  /** True when at least one keyword matched; false → conservative default. */
  certain: boolean;
}

/**
 * Classify an event's type. Scores each rule by match and picks the highest;
 * ties break by precedence (TYPE_RULES order). No keyword match → conservative
 * "commercial" default with `certain: false` (caller sets low confidence).
 */
export function classifyType(text: string): TypeResult {
  let best: EventType | null = null;
  let bestScore = 0;
  for (const { type, re } of TYPE_RULES) {
    const matches = text.match(new RegExp(re.source, "gi"));
    const score = matches ? matches.length : 0;
    if (score > bestScore) {
      bestScore = score;
      best = type;
    }
  }
  if (!best || bestScore === 0) return { type: "commercial", certain: false };
  return { type: best, certain: true };
}

const POSITIVE_RE =
  /\b(approv\w+|positive|met (its|the)|meets|beat\w*|success\w*|grant\w+|wins?|won|breakthrough|cleared|strong\w*|tops?|expand\w+|favorable|favourable|surpass\w*|improv\w+|encouraging)\b/i;
const NEGATIVE_RE =
  /\b(fail\w+|miss\w+|missed|negative|reject\w+|halt\w+|discontinu\w+|complete response letter|\bcrl\b|warning letter|recall|safety concern|deaths?|terminat\w+|disappoint\w+|lawsuit|declin\w+|setback|delay\w+|cut\w*|weak\w*|drop\w*)\b/i;

/** Infer impact direction from sentiment cues. Both → mixed; neither → unclear. */
export function classifyImpact(text: string): Impact {
  const pos = POSITIVE_RE.test(text);
  const neg = NEGATIVE_RE.test(text);
  if (pos && neg) return "mixed";
  if (pos) return "positive";
  if (neg) return "negative";
  return "unclear";
}

const ROMAN: Record<string, string> = { i: "1", ii: "2", iii: "3" };

/** Trial phase, only if explicitly stated. Normalizes roman numerals. */
export function extractPhase(text: string): string | null {
  const m = text.match(/\bphase\s*(1\/2|2\/3|1|2|3|iii|ii|i)\b/i);
  if (!m) return null;
  const raw = m[1].toLowerCase();
  const norm = ROMAN[raw] ?? raw;
  return `Phase ${norm}`;
}

/** Regulatory agency, only if explicitly named. */
export function extractAgency(text: string): string | null {
  const m = text.match(/\b(fda|ema|mhra|pmda|nmpa)\b/i);
  return m ? m[1].toUpperCase() : null;
}

export interface DealTerms {
  upfront: string | null;
  milestones: string | null;
  royalty: string | null;
  perShare: string | null;
  transactionValue: string | null;
  premium: string | null;
}

// A monetary amount: "$2.5 billion", "USD 30 million", "US$1bn", "€400m".
// AMT allows a bare amount; AMT_MAG requires a magnitude word (for looser
// "worth $X" / "for $X" phrasings, to avoid matching trivial figures).
const AMT = String.raw`(?:\$|US\$|USD\s?|€|EUR\s?)[\d,.]+\s*(?:billion|bn|million|mn|trillion|tn|[mbt])?`;
const AMT_MAG = String.raw`(?:\$|US\$|USD\s?|€|EUR\s?)[\d,.]+\s*(?:billion|bn|million|mn|trillion|tn)`;

const DEAL_TERM_RES: Record<keyof DealTerms, RegExp> = {
  perShare: new RegExp(
    String.raw`(?:\$|US\$|USD\s?)[\d,]+(?:\.\d+)?\s*(?:per share|a share|\/\s?share)`,
    "i",
  ),
  transactionValue: new RegExp(
    String.raw`(?:transaction|equity|enterprise|deal)\s+valu\w*(?:\s+(?:of|at))?\s+${AMT}` +
      String.raw`|valu\w+\s+(?:at|of)\s+${AMT}` +
      String.raw`|(?:deal\s+)?worth\s+(?:up to\s+)?${AMT_MAG}` +
      String.raw`|\bfor\s+(?:up to\s+|approximately\s+|about\s+|around\s+|~)?${AMT_MAG}`,
    "i",
  ),
  upfront: new RegExp(
    `${AMT}` + String.raw`\s+(?:in\s+)?upfront|upfront(?:\s+payment)?\s+(?:of\s+)?${AMT}`,
    "i",
  ),
  milestones: new RegExp(
    `${AMT}` +
      String.raw`\s+(?:in\s+)?(?:development\s+|regulatory\s+|sales\s+|commercial\s+)?milestones?` +
      String.raw`|milestone\s+payments?\s+(?:of\s+|up to\s+)?${AMT}`,
    "i",
  ),
  royalty: /(?:tiered\s+)?royalt\w*\s+(?:of\s+|up to\s+)?[\d.]+\s*%|[\d.]+\s*%\s+(?:tiered\s+)?royalt/i,
  premium: /[\d.]+\s*%\s+premium|premium\s+of\s+[\d.]+\s*%/i,
};

/**
 * Extract deal economics — ONLY where the term literally appears in the source
 * text. Returns the verbatim matched phrase (no computation, no invention).
 */
export function extractDealTerms(text: string): DealTerms {
  const out = {} as DealTerms;
  for (const key of Object.keys(DEAL_TERM_RES) as (keyof DealTerms)[]) {
    const m = text.match(DEAL_TERM_RES[key]);
    out[key] = m ? m[0].trim() : null;
  }
  return out;
}

/** Regulatory decision label, only from explicit cues (never a date/timeline). */
export function extractDecision(text: string): string | null {
  if (/\bcomplete response letter\b|\bcrl\b/i.test(text)) return "Complete Response Letter (CRL)";
  if (/\bapprov\w+\b/i.test(text)) return "Approval";
  if (/\bclearance|cleared\b/i.test(text)) return "Clearance";
  if (/\bbreakthrough therapy\b/i.test(text)) return "Breakthrough Therapy designation";
  if (/\bfast track\b/i.test(text)) return "Fast Track designation";
  if (/\borphan drug\b/i.test(text)) return "Orphan Drug designation";
  if (/\bpriority review\b/i.test(text)) return "Priority Review";
  if (/\bwarning letter\b/i.test(text)) return "Warning Letter";
  if (/\brecall\b/i.test(text)) return "Recall";
  return null;
}
