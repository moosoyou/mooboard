/**
 * Source / relevance scoring for biopharma events. Deterministic and pure — no
 * network, no model knowledge.
 *
 * Opinion detection inspects source name, URL/domain, headline AND summary —
 * because aggregators (e.g. Finnhub reporting "Yahoo") mask the real publisher
 * (Motley Fool / Seeking Alpha / Zacks). Two distinct signals drive filtering:
 *   - `opinionLike`            — reads like stock opinion / narrative.
 *   - `materialEventSubstance` — a real biopharma EVENT (FDA/CHMP action,
 *                                Phase 1/2/3 data, deal, launch, safety).
 * `biopharmaRelevant` is the broader TOPIC signal (mentions oncology, patent…)
 * and is intentionally weaker than event substance.
 *
 * Rule: a generic stock-opinion piece with no material event substance is
 * dropped even if it mentions biopharma topics; an opinion-like piece WITH a
 * real event is kept, but heavily downranked and labeled.
 */
import type { RelevanceTier } from "./types";

export interface RelevanceInput {
  headline: string;
  summary?: string | null;
  source?: string | null;
  /** Article URL — used to unmask the real publisher behind an aggregator. */
  url?: string | null;
}

export interface RelevanceResult {
  tier: RelevanceTier;
  /** Higher = higher priority in the feed. */
  score: number;
  /** Reads like stock opinion (rating / price target / "better buy" / "vs."). */
  opinionLike: boolean;
  /** Mentions biopharma topics (broad relevance, not necessarily an event). */
  biopharmaRelevant: boolean;
  /** Contains a real biopharma EVENT (regulatory / clinical / deal / launch). */
  materialEventSubstance: boolean;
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

// ---- URL / domain classification (unmasks aggregator-reported publishers) ----
const OPINION_DOMAIN_RE =
  /fool\.com|motleyfool|seekingalpha|zacks\.com|investorplace|tipranks|simplywall|gurufocus|stocktwits|247wallst|insidermonkey|kiplinger|valuewalk/i;
const SPECIALIST_DOMAIN_RE =
  /fiercebiotech|fiercepharma|biopharmadive|statnews|endpts|biospace|pharmavoice|pharmexec/i;
const OFFICIAL_DOMAIN_RE =
  /prnewswire|businesswire|globenewswire|accesswire|newsfilecorp|sec\.gov|fda\.gov|ema\.europa/i;
const REPUTABLE_DOMAIN_RE =
  /reuters\.com|bloomberg\.com|cnbc\.com|wsj\.com|ft\.com|barrons\.com|marketwatch\.com|apnews\.com|nytimes\.com|nikkei\.com|forbes\.com/i;

function hostname(url: string | null | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    const m = url.toLowerCase().match(/[a-z0-9.-]+\.[a-z]{2,}/);
    return m ? m[0] : "";
  }
}

/** Tier implied by the article's domain, or null when the domain is unknown
 * (so the source-name tier stands). A recognized publisher domain overrides an
 * aggregator name like "Yahoo". */
function classifyDomain(url: string | null | undefined): RelevanceTier | null {
  const h = hostname(url);
  if (!h) return null;
  if (OPINION_DOMAIN_RE.test(h)) return "opinion_low_signal";
  if (SPECIALIST_DOMAIN_RE.test(h)) return "specialist";
  if (OFFICIAL_DOMAIN_RE.test(h)) return "official_or_wire";
  if (REPUTABLE_DOMAIN_RE.test(h)) return "reputable_media";
  return null;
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

// ---- material EVENT substance (narrower than topic relevance) ----
// A real biopharma event, not just a biopharma topic. Used to rescue an
// opinion-like article from being dropped (it is then kept but downranked).
const MATERIAL_PATTERNS: RegExp[] = [
  /\b(fda|ema|mhra|pmda)\b[\s\S]{0,40}(approv|reject|clearance|decision|review|filing|submission|authoriz|panel|committee)/i,
  /approv(e|ed|es|al)|complete response letter|\bcrl\b|pdufa|\badcom\b|advisory committee|priority review|breakthrough therapy|fast track|orphan drug|marketing authoriz|accelerated approval/i,
  /\bchmp\b/i,
  /phase\s*(1|2|3|i{1,3})\b/i,
  /met (its|the)[\w\s]*endpoint|primary endpoint|secondary endpoint|top-?line (data|results)|data readout|\breadout\b|interim (analysis|results|data)|pivotal (trial|study|data)|trial results/i,
  /\b(announces?|reports?|presents?|presented|shares?)\b[\s\S]{0,80}\b(new|positive|long-?term|three-?year|two-?year|one-?year)?\s*(clinical |pediatric |extension )?(data|results?)\b/i,
  /\bpfs\b|overall survival|progression-free|objective response|\borr\b/i,
  /acquisition|acquir(e|ed|es|ing)|merger|buyout|takeover|tender offer/i,
  /collaborat|licens(e|ed|ing)|licensing|partnership|joint venture/i,
  /upfront|milestone|royalt/i,
  /\blaunche[sd]\b|product launch|commercial launch|label expansion|expanded (use|approval|indication)/i,
  /safety (issue|signal|concern)|adverse event|trial (hold|halt|pause)|clinical hold|discontinu(e|ed|ing|ation)|warning letter|\brecall(s|ed|ing)?\b/i,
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
    /is\s+[\w.&'’-]+(\s+\w+){0,4}\s+a\s+(buy|sell|good (buy|stock|investment))/,
    /dividend (king|aristocrat)/,
    /zacks rank/,
    // narrative / comparison / valuation framing
    /which\s+[\w.&'’\- ]+?\s+stocks?\b[\s\S]*?\b(better buy|to buy|a buy|is a buy)/,
    /\b(?:vs\.?|versus)\b[^.?!]*\bstock\b/,
    /growth engine/,
    /patent (worries|cliff|concerns|problem)/,
    /millionaire-?maker/,
    /could\s+[\w.&'’-]+(?:\s+\w+){0,3}\s+(?:stock|shares)\b/,
    /where will\s+[\w.&'’-]+(?:\s+\w+){0,3}\s+(?:stock|shares)\b/,
    /\bbull case\b|\bbear case\b/,
    /what if\s+[\w.&'’\- ]+?\bstock/,
    /hidden (gem|growth|value)/,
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
  const summary = input.summary ?? "";
  const text = `${headline} ${summary}`;

  // The publisher domain (when present) overrides an aggregator name like Yahoo.
  const tier = classifyDomain(input.url) ?? classifySource(input.source ?? "");

  const boostCount = BOOST_PATTERNS.reduce((n, re) => (re.test(text) ? n + 1 : n), 0);
  const biopharmaRelevant = boostCount >= 1;
  const materialEventSubstance = MATERIAL_PATTERNS.some((re) => re.test(text));

  // Opinion is detected across source/domain/headline/summary so aggregator-
  // masked opinion (e.g. a Motley Fool piece reported as "Yahoo") is still caught.
  const opinionLike =
    tier === "opinion_low_signal" ||
    OPINION_RE.test(headline) ||
    OPINION_RE.test(summary);

  let score = BASE_SCORE[tier] + Math.min(boostCount, BOOST_CAP) * BOOST_PER;
  if (opinionLike) score -= OPINION_PENALTY;
  score = Math.max(0, score);

  return { tier, score, opinionLike, biopharmaRelevant, materialEventSubstance };
}

/**
 * Feed filter.
 *  - Pure stock opinion / narrative with NO material event substance is dropped,
 *    regardless of source (so aggregator-masked Motley Fool / Seeking Alpha
 *    "better buy", "growth engine", "patent worries" pieces don't appear even
 *    when they mention biopharma topics).
 *  - Specialist trade press and official/wire releases are biopharma-native and
 *    otherwise always kept.
 *  - Every other source must carry biopharma topic relevance to appear (drops
 *    off-topic general news tagged to the ticker, e.g. "how to trade the SpaceX
 *    dip"). An opinion-like piece WITH a real event survives here and is kept
 *    but heavily downranked + labeled.
 */
export function shouldDrop(r: RelevanceResult): boolean {
  if (r.opinionLike && !r.materialEventSubstance) return true;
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
