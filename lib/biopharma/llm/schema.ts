/**
 * Strict JSON schema for OpenAI Structured Outputs + a defensive coercing
 * validator (used as a backstop and for non-strict providers later).
 */
import type {
  Confidence,
  EnrichmentOutput,
  LlmClinical,
  LlmDealTerms,
  LlmPeer,
  LlmReadThrough,
  LlmRegulatory,
  LlmSoWhat,
} from "./types";

const nullableStr = { type: ["string", "null"] } as const;
const nullableStrArr = { type: ["array", "null"], items: { type: "string" } } as const;

function obj(properties: Record<string, unknown>) {
  return {
    type: ["object", "null"],
    additionalProperties: false,
    required: Object.keys(properties),
    properties,
  };
}

/** OpenAI strict mode requires every property listed in `required`. */
export const ENRICHMENT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "eventType",
    "eventTags",
    "asset",
    "diseaseArea",
    "modality",
    "dealTerms",
    "clinicalData",
    "regulatoryData",
    "soWhat",
    "readThrough",
    "caveats",
    "fieldConfidence",
    "overallConfidence",
  ],
  properties: {
    eventType: nullableStr,
    eventTags: nullableStrArr,
    asset: nullableStr,
    diseaseArea: nullableStr,
    modality: nullableStr,
    dealTerms: obj({
      perShare: nullableStr,
      transactionValue: nullableStr,
      upfront: nullableStr,
      milestones: nullableStr,
      royalty: nullableStr,
      premium: nullableStr,
      territory: nullableStr,
      optionRights: nullableStr,
    }),
    clinicalData: obj({
      phase: nullableStr,
      population: nullableStr,
      endpoint: nullableStr,
      efficacy: nullableStr,
      safety: nullableStr,
      comparator: nullableStr,
    }),
    regulatoryData: obj({
      agency: nullableStr,
      decision: nullableStr,
      date: nullableStr,
      labelScope: nullableStr,
    }),
    soWhat: obj({
      whyItMatters: nullableStr,
      whoBenefits: nullableStr,
      whoIsHurt: nullableStr,
      watchNext: nullableStr,
    }),
    readThrough: obj({
      directImpact: nullableStr,
      themeImpact: nullableStr,
      peerReadThrough: {
        type: ["array", "null"],
        items: obj({ symbol: nullableStr, direction: nullableStr, rationale: nullableStr }),
      },
    }),
    caveats: nullableStrArr,
    fieldConfidence: { type: ["object", "null"], additionalProperties: { type: "string" } },
    overallConfidence: { type: ["string", "null"], enum: ["low", "medium", "high", null] },
  },
} as const;

// ---- defensive coercion (robust to any provider) ----
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const strArr = (v: unknown): string[] | null =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()) : null;
const conf = (v: unknown): Confidence | null =>
  v === "low" || v === "medium" || v === "high" ? v : null;

function dealTerms(v: unknown): LlmDealTerms | null {
  if (!isObj(v)) return null;
  return {
    perShare: str(v.perShare),
    transactionValue: str(v.transactionValue),
    upfront: str(v.upfront),
    milestones: str(v.milestones),
    royalty: str(v.royalty),
    premium: str(v.premium),
    territory: str(v.territory),
    optionRights: str(v.optionRights),
  };
}
function clinical(v: unknown): LlmClinical | null {
  if (!isObj(v)) return null;
  return {
    phase: str(v.phase),
    population: str(v.population),
    endpoint: str(v.endpoint),
    efficacy: str(v.efficacy),
    safety: str(v.safety),
    comparator: str(v.comparator),
  };
}
function regulatory(v: unknown): LlmRegulatory | null {
  if (!isObj(v)) return null;
  return {
    agency: str(v.agency),
    decision: str(v.decision),
    date: str(v.date),
    labelScope: str(v.labelScope),
  };
}
function soWhat(v: unknown): LlmSoWhat | null {
  if (!isObj(v)) return null;
  return {
    whyItMatters: str(v.whyItMatters),
    whoBenefits: str(v.whoBenefits),
    whoIsHurt: str(v.whoIsHurt),
    watchNext: str(v.watchNext),
  };
}
function readThrough(v: unknown): LlmReadThrough | null {
  if (!isObj(v)) return null;
  const peers = Array.isArray(v.peerReadThrough)
    ? v.peerReadThrough.filter(isObj).map(
        (p): LlmPeer => ({
          symbol: str(p.symbol),
          direction: str(p.direction),
          rationale: str(p.rationale),
        }),
      )
    : null;
  return { directImpact: str(v.directImpact), themeImpact: str(v.themeImpact), peerReadThrough: peers };
}

/** Coerce arbitrary parsed JSON into a typed EnrichmentOutput, or null if it
 * isn't even an object. Missing fields become null rather than throwing. */
export function coerceOutput(raw: unknown): EnrichmentOutput | null {
  if (!isObj(raw)) return null;
  const fc = isObj(raw.fieldConfidence)
    ? Object.fromEntries(
        Object.entries(raw.fieldConfidence).filter(([, val]) => typeof val === "string"),
      ) as Record<string, string>
    : null;
  return {
    eventType: str(raw.eventType),
    eventTags: strArr(raw.eventTags),
    asset: str(raw.asset),
    diseaseArea: str(raw.diseaseArea),
    modality: str(raw.modality),
    dealTerms: dealTerms(raw.dealTerms),
    clinicalData: clinical(raw.clinicalData),
    regulatoryData: regulatory(raw.regulatoryData),
    soWhat: soWhat(raw.soWhat),
    readThrough: readThrough(raw.readThrough),
    caveats: strArr(raw.caveats),
    fieldConfidence: fc,
    overallConfidence: conf(raw.overallConfidence),
  };
}
