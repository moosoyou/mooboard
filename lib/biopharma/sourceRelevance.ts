/**
 * Source / relevance scoring for biopharma events. Deterministic and pure — no
 * network, no model knowledge. Combines three signals:
 *   1. source tier (specialist trade press > official/wire > reputable media >
 *      general financial > low-signal opinion),
 *   2. a biopharma-relevance boost (clinical / regulatory / deal keywords),
 *   3. an opinion penalty (stock-opinion headline patterns: "buy now",
 *      price-target/rating/estimate-only pieces).
 *
 * The score orders the feed; `shouldDrop` hides pure stock-opinion noise that
 * carries no biopharma substance. Materially relevant articles are NEVER
 * dropped on source alone — a Seeking Alpha piece with real clinical/deal
 * content is kept (just ranked lower).
 */
import type { RelevanceTier } from "./types";

export interface RelevanceInput {
  headline: string;
  summary?: string | null;
  source?: string | null;
}

export interface RelevanceResult {
  tier: RelevanceTier;
  /** Higher = higher priority in the feed. */
  score: number;
  /** Headline reads like stock opinion (rating / price target / "is X a buy"). */
  opinionLike: boolean;
  /** Contains material biopharma substance (clinical / regulatory / deal). */
  biopharmaRelevant: boolean;
}

// ---- source classification (matched against the feed's source name) ----
const SPECIALIST_RE =
  /biopharma ?dive|fierce ?biotech|fierce ?pharma|endpoints|\bstat\b|stat ?news|biospace|biopharma[- ]?reporter|pharmavoice|scrip|pink ?sheet/i;
const OFFICIAL_WIRE_RE =
  /pr ?newswire|business ?wire|globe ?newswire|access ?wire|newsfile|news ?wire|\bsec\b|edgar|8-?k|10-?k|10-?q|6-?k|fda\.gov|ema\.europa/i;
const REPUTABLE_RE =
  /reuters|bloomberg|cnbc|wall street journal|\bwsj\b|financial times|\bft\b|barron'?s|marketwatch|associated press|\bap\b|new york times|nytimes|nikkei|forbes|axios|politico|the globe and mail/i;
const OPINION_SRC_RE =
  /seeking ?alpha|motley ?fool|fool\.com|\bzacks\b|investorplace|tipranks|simply ?wall ?st|gurufocus|stocktwits|insider ?monkey|validea|kiplinger|24\/?7 ?wall/i;
const GENERAL_FIN_RE =
  /yahoo|investing\.com|benzinga|thestreet|the street|finbold|markets? ?insider|business ?insider|fortune|quartz|cnn ?business/i;

function classifySource(name: string): RelevanceTier {
  const n = name.trim();
  if (!n) return "general_financial";
  if (SPECIALIST_RE.test(n)) return "specialist";
  if (OFFICIAL_WIRE_RE.test(n)) return "official_or_wire";
  if (REPUTABLE_RE.test(n)) return "reputable_media";
  if (OPINION_SRC_RE.test(n)) return "opinion_low_signal";
  if (GENERAL_FIN_RE.test(n)) return "general_financial";
  // Named but unrecognized → treat as general financial (lower priority than
  // recognized quality sources, but not opinion).
  return "general_financial";
}

// ---- biopharma relevance boost (each concept counts once) ----
const BOOST_PATTERNS: RegExp[] = [
  /\bfda\b/i,
  /\bema\b/i,
  /\bchmp\b/i,
  /approv/i,
  /\bcrl\b|complete response letter/i,
  /pdufa/i,
  /phase\s*(1|2|3|i{1,3})/i,
  /clinical trial|pivotal (trial|study)/i,
  /\bdata\b|readout|top-?line/i,
  /endpoint/i,
  /\borr\b|\bpfs\b|\bos\b|overall survival|progression-free/i,
  /safety|adverse event|tolerab/i,
  /licens|collaborat|partnership/i,
  /acquisition|acquir|merger|buyout|takeover/i,
  /upfront|milestone|royalt/i,
  /antibody|\badc\b|bispecific|\bglp-?1\b/i,
  /oncology|cancer|tumou?r/i,
  /alzheimer|obesity|diabetes/i,
  /regulatory|\blabel\b|launch/i,
  /\bbla\b|\bnda\b|\bsbla\b|marketing authoriz/i,
  /designation|fast track|breakthrough/i,
  /biosimilar|\bvaccine\b|indication/i,
  /drug pricing|reimbursement|formulary|\bpatent\b/i,
];

// ---- stock-opinion headline patterns (low signal) ----
const OPINION_RE = new RegExp(
  [
    /strong buy/,
    /buy now/,
    /sell now/,
    /buy or sell/,
    /stocks? to buy/,
    /should you buy/,
    /better buy/,
    /worth buying/,
    /time to buy/,
    /\bbest (stock|pick)/,
    /top (stock|pick)s?/,
    /stock pick/,
    /under-?valued/,
    /over-?valued/,
    /price target/,
    /\bpt\b (raised|cut|lowered|boosted)/,
    /analyst (rating|day)/,
    /analysts? (rate|raise|raised|cut|lower|lowered|boost|boosted|maintain|reiterat\w+)/,
    /(buy|hold|sell|overweight|underweight|outperform|neutral) rating/,
    /reiterat\w+ (buy|hold|sell|overweight|outperform)/,
    /earnings estimate|\beps estimate|estimate (raised|cut)/,
    /is\s+[\w.&'-]+(\s+\w+){0,3}\s+a\s+(buy|sell|good (buy|stock|investment))/,
    /dividend (king|aristocrat)/,
    /zacks rank/,
  ]
    .map((r) => r.source)
    .join("|"),
  "i",
);

const BASE_SCORE: Record<RelevanceTier, number> = {
  specialist: 100,
  official_or_wire: 90,
  reputable_media: 70,
  general_financial: 40,
  opinion_low_signal: 10,
};

const OPINION_PENALTY = 50;
const BOOST_PER = 8;
const BOOST_CAP = 5; // up to +40

export function scoreRelevance(input: RelevanceInput): RelevanceResult {
  const headline = input.headline ?? "";
  const text = `${headline} ${input.summary ?? ""}`;
  const tier = classifySource(input.source ?? "");

  const boostCount = BOOST_PATTERNS.reduce((n, re) => (re.test(text) ? n + 1 : n), 0);
  const biopharmaRelevant = boostCount >= 1;
  // Opinion is a headline shape; testing the headline (not the summary) avoids
  // flagging substantive articles that merely mention an analyst in passing.
  const opinionLike = OPINION_RE.test(headline);

  let score = BASE_SCORE[tier] + Math.min(boostCount, BOOST_CAP) * BOOST_PER;
  if (opinionLike) score -= OPINION_PENALTY;
  score = Math.max(0, score);

  return { tier, score, opinionLike, biopharmaRelevant };
}

/**
 * Feed filter. Specialist trade press and official/wire releases are
 * biopharma-native, so they are always kept. Every other source — including
 * reputable general media (Reuters/CNBC/Bloomberg) — must carry biopharma
 * substance to appear in the lens; this drops off-topic general news that
 * merely happened to be tagged to the ticker (e.g. "how to trade the SpaceX
 * dip") and pure stock-opinion pieces. A low-signal source WITH real biopharma
 * content (e.g. a Seeking Alpha clinical-data piece) is kept, just ranked low.
 */
export function shouldDrop(r: RelevanceResult): boolean {
  if (r.tier === "specialist" || r.tier === "official_or_wire") return false;
  return !r.biopharmaRelevant;
}

// ---- recency ----------------------------------------------------------------

/** Hard feed window — items older than this are hidden (matches the Finnhub
 * company-news lookback). */
export const MAX_AGE_HOURS = 24 * 7;
/** Items at/under this age belong to the primary ("fresh") feed zone; older
 * ones render under an "Earlier this week" divider. */
export const FRESH_HOURS = 72;
/** Lookback window label exposed in the API metadata. */
export const FEED_WINDOW = "7d";

export function ageHours(datetimeSec: number, nowSec: number): number {
  return (nowSec - datetimeSec) / 3600;
}

/** Age-based score penalty: <24h none, 24–72h mild, 3–7d stronger, >7d hidden. */
export function recencyPenalty(ageH: number): number {
  if (ageH < 24) return 0;
  if (ageH < 72) return 12;
  if (ageH <= MAX_AGE_HOURS) return 30;
  return Number.POSITIVE_INFINITY;
}

/**
 * Final feed rank = relevance − recency penalty. Fresh meaningful events
 * outrank stale ones; a very high-relevance older item can still place well,
 * but loses ground to a fresh high-quality clinical/regulatory/deal event.
 */
export function rankScore(relevanceScore: number, ageH: number): number {
  return relevanceScore - recencyPenalty(ageH);
}

export function isWithinWindow(ageH: number): boolean {
  return ageH <= MAX_AGE_HOURS;
}

/** Pure feed metadata used by the engine (testable without the network). */
export function feedMeta(now: number): { updatedAt: number; window: string } {
  return { updatedAt: now, window: FEED_WINDOW };
}
