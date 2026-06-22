/**
 * Curated demo events for when no live data is available (no Finnhub key).
 * Clearly labeled "Demo data" in the UI. These are illustrative SAMPLES, not
 * real events — the board shows a banner saying so. Demo seeds may include
 * disclosed terms/figures (that's allowed for seed data) so the populated and
 * empty drawer states can both be demonstrated.
 */
import type { BiopharmaEvent, EventType, Impact } from "./types";
import { BIO_BY_SYMBOL, resolvePeers } from "./universe";
import { buildReadThrough, buildSoWhat } from "./sowhat";
import { scoreRelevance } from "./sourceRelevance";
import { companyExposure, deriveEventTags } from "./eventTags";

const now = Math.floor(Date.now() / 1000);
const hrs = (h: number) => now - h * 3600;

interface Seed {
  id: string;
  symbol: string;
  type: EventType;
  impact: Impact;
  headline: string;
  facts: string[];
  source: { name: string; tier: BiopharmaEvent["source"]["tier"] };
  datetime: number;
  asset?: string;
  detail: BiopharmaEvent["detail"];
  confidence: BiopharmaEvent["confidence"];
}

const SEEDS: Seed[] = [
  {
    id: "demo-reg-lly",
    symbol: "LLY",
    type: "regulatory",
    impact: "positive",
    headline: "[Sample] FDA approves Eli Lilly therapy for expanded obesity indication",
    facts: [
      "[Sample] FDA approves Eli Lilly therapy for expanded obesity indication",
      "Approval covers adults with obesity and at least one weight-related condition.",
      "Company plans a commercial rollout in the coming weeks.",
    ],
    source: { name: "Demo Newswire", tier: "official-pr" },
    datetime: hrs(3),
    asset: "Demo GLP-1 (sample)",
    confidence: "high",
    detail: {
      kind: "regulatory",
      agency: "FDA",
      decision: "Approval",
      date: "Disclosed in release (sample)",
      labelScope: "Adults with obesity + ≥1 weight-related comorbidity",
    },
  },
  {
    id: "demo-clin-mrk",
    symbol: "MRK",
    type: "clinical",
    impact: "positive",
    headline: "[Sample] Merck Phase 3 trial meets primary endpoint in lung cancer",
    facts: [
      "[Sample] Merck Phase 3 trial meets primary endpoint in lung cancer",
      "Statistically significant improvement in overall survival vs. chemotherapy.",
      "Safety profile consistent with the known class profile.",
    ],
    source: { name: "Demo Conference Abstract", tier: "conference" },
    datetime: hrs(9),
    asset: "Demo PD-1 (sample)",
    confidence: "medium",
    detail: {
      kind: "clinical",
      drug: "Demo PD-1 (sample)",
      indication: "Oncology",
      phase: "Phase 3",
      population: "Previously untreated advanced NSCLC",
      endpoint: "Overall survival",
      efficacy: "Significant OS improvement (sample figure withheld)",
      safety: "Consistent with class profile",
      comparator: "Chemotherapy",
      evidenceQuality: "medium",
      crossTrialCaveat:
        "Cross-trial comparisons are not like-for-like; populations and endpoints differ.",
      posDirection: null,
    },
  },
  {
    id: "demo-deal-pfe",
    symbol: "PFE",
    type: "deal",
    impact: "neutral",
    headline: "[Sample] Pfizer to acquire oncology biotech in pipeline-expanding deal",
    facts: [
      "[Sample] Pfizer to acquire oncology biotech in pipeline-expanding deal",
      "Transaction adds a clinical-stage ADC program to the oncology pipeline.",
      "Closing expected subject to customary regulatory approvals.",
    ],
    source: { name: "Demo Business Wire", tier: "official-pr" },
    datetime: hrs(14),
    confidence: "medium",
    detail: {
      kind: "deal",
      dealType: "Acquisition",
      upfront: "$400 million upfront (sample)",
      milestones: "Up to $1 billion in milestones (sample)",
      royalty: null,
      perShare: "$90.00 per share (sample)",
      transactionValue: "Transaction value of $2.5 billion (sample)",
      premium: "40% premium (sample)",
      territory: null,
      optionRights: null,
      asset: "Clinical-stage ADC (sample)",
      stage: "Clinical",
      buyerRationale: "Expands oncology pipeline",
      sellerRationale: null,
      economicSubstance: null,
      keyRisk: "Integration and clinical execution risk",
      readThrough: null,
    },
  },
  {
    id: "demo-clin-biib",
    symbol: "BIIB",
    type: "clinical",
    impact: "mixed",
    headline: "[Sample] Biogen reports Phase 2 readout with mixed results",
    facts: [
      "[Sample] Biogen reports Phase 2 readout with mixed results",
      "Trial showed a numerical benefit on a secondary measure.",
      "Primary endpoint did not reach statistical significance.",
    ],
    source: { name: "Demo Reuters", tier: "reputable-media" },
    datetime: hrs(20),
    confidence: "medium",
    detail: {
      kind: "clinical",
      drug: null,
      indication: "Alzheimer's",
      phase: "Phase 2",
      population: "Early-stage patients",
      endpoint: "Cognitive decline measure",
      efficacy: "Numerical benefit on a secondary measure (sample)",
      safety: null,
      comparator: null,
      evidenceQuality: "medium",
      crossTrialCaveat:
        "Cross-trial comparisons are not like-for-like; populations and endpoints differ.",
      posDirection: null,
    },
  },
  {
    id: "demo-cat-vrtx",
    symbol: "VRTX",
    type: "catalyst",
    impact: "unclear",
    headline: "[Sample] Vertex to present pivotal data at upcoming medical conference",
    facts: [
      "[Sample] Vertex to present pivotal data at upcoming medical conference",
      "Presentation is scheduled during the conference's late-breaker session.",
    ],
    source: { name: "Demo Newswire", tier: "official-pr" },
    datetime: hrs(28),
    confidence: "low",
    detail: {
      kind: "catalyst",
      expectedTiming: "Upcoming conference (sample)",
      whyItMatters: "Scheduled events are potential volatility drivers worth positioning around.",
      relatedNames: resolvePeers(BIO_BY_SYMBOL.get("VRTX")?.peers ?? []).map((p) => p.name),
      expectationRisk: null,
    },
  },
  {
    id: "demo-comm-nvo",
    symbol: "NVO",
    type: "commercial",
    impact: "positive",
    headline: "[Sample] Novo Nordisk launches expanded supply for obesity franchise",
    facts: [
      "[Sample] Novo Nordisk launches expanded supply for obesity franchise",
      "Company cites improving manufacturing capacity to meet demand.",
    ],
    source: { name: "Demo MarketWatch", tier: "reputable-media" },
    datetime: hrs(34),
    confidence: "medium",
    detail: null,
  },
];

export function demoEvents(): BiopharmaEvent[] {
  return SEEDS.map((s) => {
    const entry = BIO_BY_SYMBOL.get(s.symbol);
    const company = entry?.company ?? s.symbol;
    const text = `${s.headline} ${s.facts.join(" ")}`;
    const derived = deriveEventTags(text, entry);
    const diseaseArea = derived.diseaseArea;
    const modality = derived.modality;
    const exposure = companyExposure(entry, derived.tags);
    const peers = entry ? resolvePeers(entry.peers) : [];
    const rel = scoreRelevance({
      headline: s.headline,
      summary: s.facts.join(" "),
      source: s.source.name,
    });
    const swInput = {
      type: s.type,
      impact: s.impact,
      company,
      diseaseArea,
      modality,
      certainType: true,
      peers,
    };
    return {
      id: s.id,
      symbol: s.symbol,
      company,
      asset: s.asset ?? null,
      type: s.type,
      diseaseArea,
      modality,
      eventTags: derived.tags,
      companyExposure: exposure,
      impact: s.impact,
      facts: s.facts.slice(0, 3),
      soWhat: buildSoWhat(swInput),
      readThrough: buildReadThrough(swInput),
      source: { name: s.source.name, url: "#", tier: s.source.tier, datetime: s.datetime },
      relevance: rel.tier,
      opinionLike: rel.opinionLike,
      provenance: "demo" as const,
      factualConfidence: s.confidence,
      confidence: s.confidence,
      headline: s.headline,
      detail: s.detail,
      coverageCount: 1,
    } satisfies BiopharmaEvent;
  });
}
