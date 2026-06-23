/**
 * Enrichment orchestration. Server-reachable only (imported by the enrich API
 * route). Resolves the provider from env, calls it with a strict grounding
 * prompt, runs defense-in-depth guards, and maps the validated output onto the
 * deterministic event. ANY failure returns the original event unchanged.
 */
import type {
  BiopharmaEvent,
  Confidence,
  EventDetail,
  Impact,
  PeerReadThrough,
} from "../types";
import { OpenAiProvider } from "./openai";
import { AnthropicProvider } from "./anthropic";
import { ENRICHMENT_JSON_SCHEMA, coerceOutput } from "./schema";
import { clampConfidence, hasForbiddenClaim, numericProvenanceGuard } from "./guards";
import type { EnrichmentOutput, EnrichmentSource, LlmProvider } from "./types";

export interface EnrichmentResult {
  event: BiopharmaEvent;
  enriched: boolean;
  /** Sanitized fallback reason for QA/observability; never includes provider secrets or raw prompts. */
  reason?: "no-provider" | "guard-rejection" | "timeout" | "parse-error" | "api-error" | "error";
  http_status?: number;
}

const DEFAULT_OPENAI_MODEL = "gpt-4o-mini";
/** Current Claude Sonnet; override via BIOPHARMA_LLM_MODEL with a valid model
 * from the Anthropic Console if this id is not available to your account. */
const DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-4-5-20250929";
const VALID_ANTHROPIC_MODEL_RE = /^claude-[a-z0-9-]+-(?:\d{8}|latest)$/;
const anthropicModel = (model: string | null) =>
  model && VALID_ANTHROPIC_MODEL_RE.test(model) ? model : DEFAULT_ANTHROPIC_MODEL;

interface ProviderDiag {
  provider_env: "openai" | "anthropic" | "none-or-missing" | "other" | "injected";
  selected: "openai" | "anthropic" | null;
  key_present: boolean;
  model: string | null;
}

/** Resolve the configured provider plus sanitized diagnostics (no secrets). */
function selectProvider(): { provider: LlmProvider | null; diag: ProviderDiag } {
  const raw = process.env.BIOPHARMA_LLM_PROVIDER?.trim().toLowerCase();
  const envModel = process.env.BIOPHARMA_LLM_MODEL?.trim() || null;
  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();
  const autoProvider = !raw && (anthropicKey ? "anthropic" : openAiKey ? "openai" : null);
  const requested = raw || autoProvider;

  if (requested === "openai") {
    const model = envModel || DEFAULT_OPENAI_MODEL;
    if (!openAiKey)
      return { provider: null, diag: { provider_env: "openai", selected: null, key_present: false, model } };
    return {
      provider: new OpenAiProvider(openAiKey, model),
      diag: { provider_env: raw ? "openai" : "none-or-missing", selected: "openai", key_present: true, model },
    };
  }
  if (requested === "anthropic") {
    const model = anthropicModel(envModel);
    if (!anthropicKey)
      return { provider: null, diag: { provider_env: "anthropic", selected: null, key_present: false, model } };
    return {
      provider: new AnthropicProvider(anthropicKey, model),
      diag: { provider_env: raw ? "anthropic" : "none-or-missing", selected: "anthropic", key_present: true, model },
    };
  }
  const category = !raw || raw === "none" ? "none-or-missing" : "other";
  return { provider: null, diag: { provider_env: category, selected: null, key_present: false, model: envModel } };
}

/** Resolve the configured provider, or null (→ deterministic, no-op). */
export function getProvider(): LlmProvider | null {
  return selectProvider().provider;
}

/** Sanitized, server-side diagnostics for provider selection / fallback reason.
 * Never logs secrets or raw errors; silenced under test. */
function logDiag(fields: Record<string, unknown>): void {
  if (process.env.NODE_ENV === "test") return;
  try {
    console.info(`[biopharma-enrich] ${JSON.stringify(fields)}`);
  } catch {
    /* never let logging throw */
  }
}

type EnrichmentFallbackReason = NonNullable<EnrichmentResult["reason"]>;

/** Classify a thrown error into a sanitized reason + optional HTTP status. */
function failureReason(err: unknown): { reason: EnrichmentFallbackReason; http_status?: number } {
  if (err instanceof Error && err.name === "AbortError") return { reason: "timeout" };
  if (err instanceof SyntaxError) return { reason: "parse-error" };
  const msg = err instanceof Error ? err.message : String(err);
  const m = msg.match(/(?:OpenAI|Anthropic)\s+(\d{3})/);
  if (m) return { reason: "api-error", http_status: Number(m[1]) };
  if (/timeout|abort/i.test(msg)) return { reason: "timeout" };
  return { reason: "error" };
}

export const ENRICHMENT_SYSTEM = [
  "You are a biopharma analyst assistant that enriches a single news event into strict JSON.",
  "GROUNDING RULES (critical):",
  "- Use ONLY the provided SOURCE (headline, summary, source name/URL, published date) and the deterministic event fields.",
  "- The METADATA block is curated company context, NOT source evidence — use it only to identify the company, not to assert facts.",
  "- Do NOT use any outside/general knowledge to fill missing facts.",
  "- If a fact is not explicitly stated in the SOURCE, output null. Never guess or estimate.",
  "- Never output numbers (clinical figures, deal values, per-share prices, dates) unless they appear verbatim in the SOURCE.",
  "- FORBIDDEN entirely: target prices, price targets, buy/sell/hold recommendations or ratings, valuation impact, probability of success (PoS), rNPV, invented PDUFA/readout dates.",
  "- Interpretation is allowed ONLY in soWhat, readThrough, and caveats; keep it conservative and concise.",
  "- Facts (dealTerms, clinicalData, regulatoryData, asset) must be source-grounded or null.",
  "QUALITY BAR:",
  "- Prefer one incremental insight that is SPECIFIC to this event over a generic correct statement.",
  "- Be concrete: name the asset, indication, mechanism, target, or franchise when the SOURCE supports it.",
  "- Do NOT pad. One sharp, specific line beats three vague ones. Use null rather than filler.",
  "- AVOID boilerplate such as 'Deals reshape the pipeline, capital allocation, and the competitive map', 'Watch for disclosed terms, closing conditions, and integration details', or 'Regulatory decisions gate market access and launch timing' — UNLESS the SOURCE truly offers nothing more specific.",
].join("\n");

const TYPE_GUIDANCE: Record<string, string[]> = {
  deal: [
    "DEAL focus (only what the SOURCE supports):",
    "- whyItMatters: the buyer's strategic rationale specific to the asset/target; what is incremental vs the existing portfolio; mechanism/franchise/indication fit.",
    "- whoBenefits/whoIsHurt: buyer vs seller rationale if inferable; competitors only via readThrough and only if event-supported.",
    "- watchNext: something beyond generic closing conditions (e.g. a named pipeline readout, integration risk, or regulatory step).",
    "- caveats: the key integration or development risk.",
  ],
  clinical: [
    "CLINICAL focus (only what the SOURCE supports):",
    "- whyItMatters: what changed versus prior uncertainty; endpoint/population/line of therapy if stated; magnitude ONLY if stated.",
    "- watchNext: what data are still missing and what would change the investment debate next.",
    "- caveats: cross-trial / single-readout limitations.",
  ],
  regulatory: [
    "REGULATORY focus (only what the SOURCE supports):",
    "- whyItMatters: label scope and market-access / launch implications.",
    "- watchNext: the next decision point.",
    "- caveats: constraints or label limitations.",
  ],
};

function buildUser(src: EnrichmentSource): string {
  const guidance = TYPE_GUIDANCE[src.eventType] ?? [];
  return [
    "SOURCE (the only evidence you may use for facts):",
    `Headline: ${src.headline}`,
    `Summary: ${src.factsText || "(none)"}`,
    `Source: ${src.sourceName}`,
    `URL: ${src.sourceUrl}`,
    `Published (epoch s): ${src.publishedAt}`,
    "",
    "DETERMINISTIC EVENT (already extracted; refine, do not contradict):",
    `eventType: ${src.eventType}`,
    `tags: ${src.eventTags.join(", ") || "(none)"}`,
    `diseaseArea: ${src.diseaseArea ?? "null"}; modality: ${src.modality ?? "null"}; detail: ${src.detailKind ?? "null"}`,
    "",
    "METADATA (company context only — NOT source evidence):",
    `company: ${src.company} (${src.symbol})`,
    `companyExposure: ${src.companyExposure.join(", ") || "(none)"}`,
    ...(guidance.length ? ["", ...guidance] : []),
    "",
    "Return the JSON object per the schema. Prefer one event-specific incremental insight; use null for anything not stated in the SOURCE.",
  ].join("\n");
}

/** Exposed for tests: the exact system + user prompt for an event. */
export function buildPrompt(event: BiopharmaEvent): { system: string; user: string } {
  return { system: ENRICHMENT_SYSTEM, user: buildUser(buildSource(event)) };
}

function buildSource(event: BiopharmaEvent): EnrichmentSource {
  return {
    headline: event.headline,
    factsText: event.facts.join(" "),
    sourceName: event.source.name,
    sourceUrl: event.source.url,
    publishedAt: event.source.datetime,
    eventType: event.type,
    symbol: event.symbol,
    company: event.company,
    diseaseArea: event.diseaseArea,
    modality: event.modality,
    eventTags: event.eventTags,
    companyExposure: event.companyExposure,
    detailKind: event.detail?.kind ?? null,
  };
}

const pick = (llm: string | null, fallback: string | null): string | null => llm ?? fallback;
const toImpact = (d: string | null): Impact => {
  const v = (d ?? "").toLowerCase();
  if (v === "positive" || v === "negative" || v === "mixed" || v === "neutral") return v;
  return "unclear";
};

/** Merge validated LLM output onto the deterministic event (facts stay verbatim). */
function mapToEvent(event: BiopharmaEvent, o: EnrichmentOutput): BiopharmaEvent {
  const overall: Confidence = o.overallConfidence ?? "low";

  const soWhat = {
    ...event.soWhat,
    whyItMatters: pick(o.soWhat?.whyItMatters ?? null, event.soWhat.whyItMatters),
    whoBenefits: pick(o.soWhat?.whoBenefits ?? null, event.soWhat.whoBenefits),
    whoIsHurt: pick(o.soWhat?.whoIsHurt ?? null, event.soWhat.whoIsHurt),
    watchNext: pick(o.soWhat?.watchNext ?? null, event.soWhat.watchNext),
    confidence: overall,
    inferred: true,
  };

  const peers: PeerReadThrough[] =
    o.readThrough?.peerReadThrough && o.readThrough.peerReadThrough.length
      ? o.readThrough.peerReadThrough
          .filter((p) => p.symbol)
          .map((p) => ({
            symbol: p.symbol as string,
            name: p.symbol as string,
            direction: toImpact(p.direction),
            rationale: p.rationale ?? "Peer read-through.",
          }))
      : event.readThrough.peers;
  const readThrough = {
    directImpact: pick(o.readThrough?.directImpact ?? null, event.readThrough.directImpact),
    themeImpact: pick(o.readThrough?.themeImpact ?? null, event.readThrough.themeImpact),
    peers,
    confidence: overall,
  };

  // Merge type-specific detail (override only with non-null source-grounded LLM values).
  let detail: EventDetail | null = event.detail;
  if (detail?.kind === "deal" && o.dealTerms) {
    const d = o.dealTerms;
    detail = {
      ...detail,
      perShare: pick(d.perShare, detail.perShare),
      transactionValue: pick(d.transactionValue, detail.transactionValue),
      upfront: pick(d.upfront, detail.upfront),
      milestones: pick(d.milestones, detail.milestones),
      royalty: pick(d.royalty, detail.royalty),
      premium: pick(d.premium, detail.premium),
      territory: pick(d.territory, detail.territory),
      optionRights: pick(d.optionRights, detail.optionRights),
    };
  } else if (detail?.kind === "clinical" && o.clinicalData) {
    const c = o.clinicalData;
    detail = {
      ...detail,
      phase: pick(c.phase, detail.phase),
      population: pick(c.population, detail.population),
      endpoint: pick(c.endpoint, detail.endpoint),
      efficacy: pick(c.efficacy, detail.efficacy),
      safety: pick(c.safety, detail.safety),
      comparator: pick(c.comparator, detail.comparator),
    };
  } else if (detail?.kind === "regulatory" && o.regulatoryData) {
    const r = o.regulatoryData;
    detail = {
      ...detail,
      agency: pick(r.agency, detail.agency),
      decision: pick(r.decision, detail.decision),
      date: pick(r.date, detail.date),
      labelScope: pick(r.labelScope, detail.labelScope),
    };
  }

  const eventTags =
    o.eventTags && o.eventTags.length ? o.eventTags.slice(0, 4) : event.eventTags;

  return {
    ...event,
    provenance: "llm",
    eventTags,
    asset: pick(o.asset, event.asset),
    diseaseArea: pick(o.diseaseArea, event.diseaseArea),
    modality: pick(o.modality, event.modality),
    soWhat,
    readThrough,
    detail,
    caveats: o.caveats && o.caveats.length ? o.caveats.slice(0, 4) : undefined,
  };
}

/**
 * Pure validation + guard + map pipeline (no network). Exported for tests.
 * Returns the enriched event, or the original on any validation/guard failure.
 */
export function applyEnrichment(
  event: BiopharmaEvent,
  raw: unknown,
  sourceText: string,
): EnrichmentResult {
  const coerced = coerceOutput(raw);
  if (!coerced) return { event, enriched: false, reason: "parse-error" };
  if (hasForbiddenClaim(coerced)) return { event, enriched: false, reason: "guard-rejection" };
  const guarded = numericProvenanceGuard(coerced, sourceText);
  const clamped = clampConfidence(guarded, sourceText);
  return { event: mapToEvent(event, clamped), enriched: true };
}

// ---- in-memory TTL cache ----
const TTL = 30 * 60_000;
const cache = new Map<string, { exp: number; val: EnrichmentResult }>();
const cacheKey = (e: BiopharmaEvent, p: LlmProvider) =>
  `${e.id}|${e.source.url}|${e.headline}|${p.id}|${p.model}`;

/**
 * Enrich one event on demand. Falls back to the deterministic event on any
 * failure or when no provider is configured. Pass `provider` explicitly (incl.
 * `null`) in tests; omit it in production to resolve from env + emit diagnostics.
 */
export async function enrichEvent(
  event: BiopharmaEvent,
  provider?: LlmProvider | null,
): Promise<EnrichmentResult> {
  const resolved = provider === undefined ? selectProvider() : null;
  const p = provider === undefined ? resolved!.provider : provider;
  const diag: ProviderDiag = resolved
    ? resolved.diag
    : { provider_env: "injected", selected: p?.id ?? null, key_present: !!p, model: p?.model ?? null };

  if (!p) {
    logDiag({ ...diag, enriched: false, cache_hit: false, reason: "no-provider" });
    return { event, enriched: false, reason: "no-provider" };
  }

  const key = cacheKey(event, p);
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) {
    logDiag({ ...diag, enriched: hit.val.enriched, cache_hit: true });
    return hit.val;
  }

  const src = buildSource(event);
  try {
    const raw = await p.complete(ENRICHMENT_SYSTEM, buildUser(src), ENRICHMENT_JSON_SCHEMA);
    const result = applyEnrichment(event, raw, `${src.headline} ${src.factsText}`);
    if (result.enriched) cache.set(key, { exp: Date.now() + TTL, val: result });
    logDiag({
      ...diag,
      enriched: result.enriched,
      cache_hit: false,
      ...(result.enriched ? {} : { reason: result.reason ?? "guard-rejection" }),
    });
    return result;
  } catch (err) {
    const reason = failureReason(err);
    logDiag({ ...diag, enriched: false, cache_hit: false, ...reason });
    return { event, enriched: false, ...reason };
  }
}
