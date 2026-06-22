/**
 * Biopharma Specialist Layer — data model.
 *
 * P0 is deterministic ("rule" provenance) or seeded ("demo"). The schema is
 * intentionally Tier-B ready: an LLM enrichment step (later) can populate the
 * same fields with provenance "llm" without any shape change. Every term /
 * number / date field is nullable so "not disclosed" is always representable —
 * we never fabricate a value to fill a gap.
 */

export type EventType =
  | "catalyst"
  | "clinical"
  | "deal"
  | "regulatory"
  | "commercial";

export type Confidence = "low" | "medium" | "high";

/** Direction of the event's impact on the named company (not a price call). */
export type Impact = "positive" | "negative" | "mixed" | "neutral" | "unclear";

export type Provenance = "rule" | "llm" | "demo";

/** Source/relevance class used to prioritize the feed (see sourceRelevance.ts). */
export type RelevanceTier =
  | "specialist"
  | "official_or_wire"
  | "reputable_media"
  | "general_financial"
  | "opinion_low_signal";

export type SourceTier =
  | "official-pr"
  | "regulatory-filing"
  | "conference"
  | "reputable-media"
  | "unverified";

export interface SourceRef {
  /** Source name, verbatim from the feed. */
  name: string;
  /** Real article URL ("#" for demo seeds). */
  url: string;
  tier: SourceTier;
  /** epoch seconds */
  datetime: number;
}

/** An additional article clustered into the same underlying event. */
export interface CoverageSource {
  name: string;
  url: string;
  headline: string;
  tier: SourceTier;
  datetime: number;
}

/**
 * Structured "So What" — interpretation, kept separate from `facts`. In P0 this
 * is a deterministic, templated scaffold (no synthesized numbers); `inferred`
 * is always true and `confidence` is the interpretation confidence (≤ medium
 * for rule-based).
 */
export interface SoWhat {
  whatChanged: string | null;
  whyItMatters: string | null;
  whoBenefits: string | null;
  whoIsHurt: string | null;
  watchNext: string | null;
  confidence: Confidence;
  inferred: boolean;
}

export interface PeerReadThrough {
  symbol: string;
  name: string;
  direction: Impact;
  rationale: string;
}

export interface ReadThrough {
  directImpact: string | null;
  themeImpact: string | null;
  peers: PeerReadThrough[];
  confidence: Confidence;
}

/** Deal / partnership / M&A detail. All economic terms nullable — populated
 * only from disclosed source text (or demo seed), never synthesized. */
export interface DealDetail {
  kind: "deal";
  dealType: string | null;
  upfront: string | null;
  milestones: string | null;
  royalty: string | null;
  /** M&A terms — populated only from explicit source text. */
  perShare: string | null;
  transactionValue: string | null;
  premium: string | null;
  territory: string | null;
  optionRights: string | null;
  asset: string | null;
  stage: string | null;
  buyerRationale: string | null;
  sellerRationale: string | null;
  economicSubstance: string | null;
  keyRisk: string | null;
  readThrough: string | null;
}

/** Clinical-data detail. P0 never computes a comparator or PoS direction; those
 * stay null unless the source states them. */
export interface ClinicalDetail {
  kind: "clinical";
  drug: string | null;
  indication: string | null;
  phase: string | null;
  population: string | null;
  endpoint: string | null;
  efficacy: string | null;
  safety: string | null;
  comparator: string | null;
  evidenceQuality: Confidence;
  crossTrialCaveat: string;
  /** Probability-of-success direction — always null in P0 (never fabricated). */
  posDirection: string | null;
}

export interface RegulatoryDetail {
  kind: "regulatory";
  agency: string | null;
  decision: string | null;
  date: string | null;
  labelScope: string | null;
}

export interface CatalystDetail {
  kind: "catalyst";
  expectedTiming: string | null;
  whyItMatters: string | null;
  relatedNames: string[];
  expectationRisk: string | null;
}

export type EventDetail =
  | DealDetail
  | ClinicalDetail
  | RegulatoryDetail
  | CatalystDetail;

export interface BiopharmaEvent {
  id: string;
  symbol: string;
  company: string;
  /** Drug / program if identifiable from source; else null. */
  asset: string | null;
  type: EventType;
  diseaseArea: string | null;
  modality: string | null;
  /** Event tags shown on the card — derived from the event text, not the
   * company's whole business. May be empty (we never pad with company tags). */
  eventTags: string[];
  /** Company's broader focus areas not specific to this event — labeled
   * secondary context (drawer only). */
  companyExposure: string[];
  impact: Impact;
  /** ≤3 verbatim-derived facts. Never contains synthesized numbers. */
  facts: string[];
  soWhat: SoWhat;
  readThrough: ReadThrough;
  source: SourceRef;
  /** Source/relevance class (prioritization axis, distinct from source quality). */
  relevance: RelevanceTier;
  /** Headline reads like stock opinion — shown subtly so the UI can flag it. */
  opinionLike: boolean;
  provenance: Provenance;
  /** Factual confidence — driven by source reliability + classification certainty. */
  factualConfidence: Confidence;
  /** Overall confidence shown on the card. */
  confidence: Confidence;
  headline: string;
  detail: EventDetail | null;
  /** Source-grounded caveats — only set by validated LLM enrichment (Tier-B). */
  caveats?: string[];
  /** Number of articles clustered into this event (1 = single article). */
  coverageCount: number;
  /** Additional articles (beyond the primary `source`) covering this event. */
  coverage?: CoverageSource[];
}

export type BoardMode = "live" | "demo";

export interface BiopharmaEventsResponse {
  events: BiopharmaEvent[];
  mode: BoardMode;
  /** Epoch ms when this feed was assembled server-side (for "Updated Xm ago"). */
  updatedAt: number;
  /** Lookback window label, e.g. "7d". */
  window: string;
}
