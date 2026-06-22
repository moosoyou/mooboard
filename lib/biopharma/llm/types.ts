/**
 * Types for the optional, source-grounded LLM enrichment layer (P1).
 * Provider-neutral: OpenAI is implemented first; Anthropic can slot behind the
 * same `LlmProvider` interface later without changing callers.
 */

export type Confidence = "low" | "medium" | "high";

export interface LlmProvider {
  readonly id: "openai" | "anthropic";
  readonly model: string;
  /**
   * Return a parsed JSON object conforming to the supplied JSON schema, or
   * throw. Implementations must not log or expose the API key.
   */
  complete(system: string, user: string, schema: object): Promise<unknown>;
}

/** The grounding payload assembled server-side from a deterministic event. */
export interface EnrichmentSource {
  headline: string;
  /** Verbatim source text the deterministic event was built from. */
  factsText: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: number;
  eventType: string;
  symbol: string;
  company: string;
  diseaseArea: string | null;
  modality: string | null;
  eventTags: string[];
  companyExposure: string[];
  detailKind: string | null;
}

// ---- strict structured output (every field nullable) ----
export interface LlmDealTerms {
  perShare: string | null;
  transactionValue: string | null;
  upfront: string | null;
  milestones: string | null;
  royalty: string | null;
  premium: string | null;
  territory: string | null;
  optionRights: string | null;
}
export interface LlmClinical {
  phase: string | null;
  population: string | null;
  endpoint: string | null;
  efficacy: string | null;
  safety: string | null;
  comparator: string | null;
}
export interface LlmRegulatory {
  agency: string | null;
  decision: string | null;
  date: string | null;
  labelScope: string | null;
}
export interface LlmSoWhat {
  whyItMatters: string | null;
  whoBenefits: string | null;
  whoIsHurt: string | null;
  watchNext: string | null;
}
export interface LlmPeer {
  symbol: string | null;
  direction: string | null;
  rationale: string | null;
}
export interface LlmReadThrough {
  directImpact: string | null;
  themeImpact: string | null;
  peerReadThrough: LlmPeer[] | null;
}

export interface EnrichmentOutput {
  eventType: string | null;
  eventTags: string[] | null;
  asset: string | null;
  diseaseArea: string | null;
  modality: string | null;
  dealTerms: LlmDealTerms | null;
  clinicalData: LlmClinical | null;
  regulatoryData: LlmRegulatory | null;
  soWhat: LlmSoWhat | null;
  readThrough: LlmReadThrough | null;
  caveats: string[] | null;
  fieldConfidence: Record<string, string> | null;
  overallConfidence: Confidence | null;
}
