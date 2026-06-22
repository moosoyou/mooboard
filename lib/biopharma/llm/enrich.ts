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
import { ENRICHMENT_JSON_SCHEMA, coerceOutput } from "./schema";
import { clampConfidence, hasForbiddenClaim, numericProvenanceGuard } from "./guards";
import type { EnrichmentOutput, EnrichmentSource, LlmProvider } from "./types";

export interface EnrichmentResult {
  event: BiopharmaEvent;
  enriched: boolean;
}

/** Resolve the configured provider, or null (→ deterministic, no-op). */
export function getProvider(): LlmProvider | null {
  if (process.env.BIOPHARMA_LLM_PROVIDER?.trim() !== "openai") return null;
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return null;
  const model = process.env.BIOPHARMA_LLM_MODEL?.trim() || "gpt-4o-mini";
  return new OpenAiProvider(key, model);
}

const SYSTEM = [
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
].join("\n");

function buildUser(src: EnrichmentSource): string {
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
    "",
    "Return the JSON object per the schema. Use null for anything not stated in the SOURCE.",
  ].join("\n");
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
  if (!coerced) return { event, enriched: false };
  if (hasForbiddenClaim(coerced)) return { event, enriched: false };
  const guarded = numericProvenanceGuard(coerced, sourceText);
  const clamped = clampConfidence(guarded, sourceText);
  return { event: mapToEvent(event, clamped), enriched: true };
}

// ---- in-memory TTL cache ----
const TTL = 30 * 60_000;
const cache = new Map<string, { exp: number; val: EnrichmentResult }>();
const cacheKey = (e: BiopharmaEvent, p: LlmProvider) =>
  `${e.id}|${e.source.url}|${e.headline}|${p.id}|${p.model}`;

/** Enrich one event on demand. Falls back to the deterministic event on any
 * failure or when no provider is configured. */
export async function enrichEvent(
  event: BiopharmaEvent,
  provider: LlmProvider | null = getProvider(),
): Promise<EnrichmentResult> {
  if (!provider) return { event, enriched: false };
  const key = cacheKey(event, provider);
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.val;

  const src = buildSource(event);
  try {
    const raw = await provider.complete(SYSTEM, buildUser(src), ENRICHMENT_JSON_SCHEMA);
    const result = applyEnrichment(event, raw, `${src.headline} ${src.factsText}`);
    if (result.enriched) cache.set(key, { exp: Date.now() + TTL, val: result });
    return result;
  } catch {
    return { event, enriched: false };
  }
}
