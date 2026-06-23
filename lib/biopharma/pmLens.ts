import { deriveCatalystItems, type CatalystItem } from "./catalysts";
import type { BiopharmaEvent, EventType, SourceTier } from "./types";

export type PMLensTone = "constructive" | "caution" | "watch";

export interface PMLensFocusCard {
  id: string;
  title: string;
  kicker: string;
  tone: PMLensTone;
  event: BiopharmaEvent | null;
  catalyst?: CatalystItem;
  takeaway: string;
  question: string;
  sourceLabel: string;
}

export interface SourceMixItem {
  label: string;
  count: number;
  share: number;
}

export interface OfficialSourceLane {
  id: string;
  label: string;
  cadence: string;
  rationale: string;
  currentAnchors: number;
}

export interface PMLensSnapshot {
  totalEvents: number;
  officialAnchors: number;
  highConfidence: number;
  highImpactEvents: number;
  sourceMix: SourceMixItem[];
  focusCards: PMLensFocusCard[];
  officialSourceLanes: OfficialSourceLane[];
}

const OFFICIAL_TIERS: SourceTier[] = ["official-pr", "regulatory-filing", "conference"];
const SOURCE_ORDER: SourceTier[] = [
  "official-pr",
  "regulatory-filing",
  "conference",
  "reputable-media",
  "unverified",
];

function isOfficialAnchor(event: BiopharmaEvent): boolean {
  return OFFICIAL_TIERS.includes(event.source.tier);
}

function sourceLabel(event: BiopharmaEvent | null): string {
  if (!event) return "No current source";
  return `${event.source.name} · ${event.source.tier}`;
}

function highSignalScore(event: BiopharmaEvent): number {
  const typeScore: Record<EventType, number> = {
    clinical: 5,
    regulatory: 5,
    deal: 4,
    catalyst: 4,
    commercial: 2,
  };
  const impactScore = event.impact === "positive" || event.impact === "negative" ? 2 : event.impact === "mixed" ? 1 : 0;
  const sourceScore = isOfficialAnchor(event) ? 2 : event.relevance === "specialist" ? 1 : 0;
  const confidenceScore = event.factualConfidence === "high" ? 1 : 0;
  return typeScore[event.type] + impactScore + sourceScore + confidenceScore + Math.min(event.coverageCount, 3) * 0.25;
}

function pickTop(events: BiopharmaEvent[], predicate: (e: BiopharmaEvent) => boolean): BiopharmaEvent | null {
  return [...events].filter(predicate).sort((a, b) => highSignalScore(b) - highSignalScore(a) || b.source.datetime - a.source.datetime)[0] ?? null;
}

function eventTakeaway(event: BiopharmaEvent | null, fallback: string): string {
  if (!event) return fallback;
  return event.soWhat.whyItMatters ?? event.soWhat.whatChanged ?? event.facts[0] ?? event.headline;
}

function eventQuestion(event: BiopharmaEvent | null, fallback: string): string {
  if (!event) return fallback;
  if (event.type === "clinical") return "Does the data change PoS, label breadth, or competitive share — not just sentiment?";
  if (event.type === "regulatory") return "Is the decision/label scope thesis-validating, or already priced into expectations?";
  if (event.type === "deal") return "Does the deal add durable platform/franchise value after upfront, dilution, and integration risk?";
  if (event.type === "commercial") return "Is this a durable adoption/supply/access inflection or only a short-cycle demand headline?";
  return "Is this catalyst investable enough to change position sizing before the event window?";
}

function upcomingCatalyst(catalysts: CatalystItem[]): CatalystItem | undefined {
  return catalysts.find((c) => c.urgency === "next-30d" || c.urgency === "next-90d") ?? catalysts[0];
}

export function sourceMix(events: BiopharmaEvent[]): SourceMixItem[] {
  const total = events.length || 1;
  const counts = new Map<SourceTier, number>();
  for (const event of events) counts.set(event.source.tier, (counts.get(event.source.tier) ?? 0) + 1);
  return SOURCE_ORDER.map((tier) => ({
    label: tier,
    count: counts.get(tier) ?? 0,
    share: (counts.get(tier) ?? 0) / total,
  })).filter((item) => item.count > 0);
}

export function officialSourceLanes(events: BiopharmaEvent[]): OfficialSourceLane[] {
  const officialEvents = events.filter(isOfficialAnchor);
  const regulatorAnchors = officialEvents.filter((e) => e.source.tier === "regulatory-filing" || e.type === "regulatory").length;
  const trialAnchors = officialEvents.filter((e) => e.type === "clinical" || /clinicaltrials\.gov|trial|phase/i.test(`${e.source.name} ${e.headline}`)).length;
  const conferenceAnchors = officialEvents.filter((e) => e.source.tier === "conference" || /conference|asco|esmo|ash|aacr|aha|ada|easl/i.test(e.headline)).length;
  const irAnchors = officialEvents.filter((e) => e.source.tier === "official-pr" || e.relevance === "official_or_wire").length;

  return [
    {
      id: "company-ir",
      label: "Company IR / PR",
      cadence: "refresh with feed TTL; promote only source-backed events",
      rationale: "Primary anchor for deal terms, topline releases, label language, guidance, and management framing.",
      currentAnchors: irAnchors,
    },
    {
      id: "regulatory",
      label: "FDA / EMA / SEC",
      cadence: "scheduled public-source lane next",
      rationale: "Official decisions, AdCom/PDUFA signals, 8-Ks, and label scope should drive the calendar before media recaps.",
      currentAnchors: regulatorAnchors,
    },
    {
      id: "clinicaltrials",
      label: "ClinicalTrials.gov",
      cadence: "scheduled public-source lane next",
      rationale: "Trial status, primary-completion shifts, enrollment changes, and endpoint updates are often incremental before headlines.",
      currentAnchors: trialAnchors,
    },
    {
      id: "conferences",
      label: "Congress calendars",
      cadence: "scheduled public-source lane next",
      rationale: "ASCO/ESMO/ASH/AACR/AHA/ADA/EASL abstract and late-breaker calendars turn scattered headlines into investable event windows.",
      currentAnchors: conferenceAnchors,
    },
  ];
}

export function buildPMLensSnapshot(events: BiopharmaEvent[], nowMs = Date.now()): PMLensSnapshot {
  const catalysts = deriveCatalystItems(events, nowMs);
  const nextCatalyst = upcomingCatalyst(catalysts);
  const clinicalOrReg = pickTop(events, (e) => e.type === "clinical" || e.type === "regulatory");
  const deal = pickTop(events, (e) => e.type === "deal");
  const official = pickTop(events, isOfficialAnchor);

  const cards: PMLensFocusCard[] = [
    {
      id: "binary-window",
      title: "Binary window",
      kicker: nextCatalyst ? `${nextCatalyst.timing.label} · ${nextCatalyst.priority} priority` : "No pinned catalyst",
      tone: nextCatalyst?.priority === "high" ? "caution" : "watch",
      event: nextCatalyst?.event ?? null,
      catalyst: nextCatalyst,
      takeaway: nextCatalyst?.insight ?? "No source-stated upcoming catalyst is visible in the current feed window.",
      question: nextCatalyst ? eventQuestion(nextCatalyst.event, "") : "Which official calendar lane should be checked first before adding risk?",
      sourceLabel: sourceLabel(nextCatalyst?.event ?? null),
    },
    {
      id: "clinical-reg",
      title: "Clinical / regulatory signal",
      kicker: clinicalOrReg ? `${clinicalOrReg.symbol} · ${clinicalOrReg.type}` : "No current signal",
      tone: clinicalOrReg?.impact === "negative" || clinicalOrReg?.impact === "mixed" ? "caution" : "constructive",
      event: clinicalOrReg,
      takeaway: eventTakeaway(clinicalOrReg, "No clinical/regulatory item is currently strong enough to surface."),
      question: eventQuestion(clinicalOrReg, "Where would new official data most likely change PoS or label assumptions?"),
      sourceLabel: sourceLabel(clinicalOrReg),
    },
    {
      id: "capital-allocation",
      title: "Capital allocation / BD",
      kicker: deal ? `${deal.symbol} · ${deal.coverageCount} source${deal.coverageCount === 1 ? "" : "s"}` : "No current deal",
      tone: deal?.impact === "negative" || deal?.impact === "mixed" ? "caution" : "watch",
      event: deal,
      takeaway: eventTakeaway(deal, "No material deal/M&A item is visible in the current feed window."),
      question: eventQuestion(deal, "Which franchise gap would justify a premium deal from the large-cap universe?"),
      sourceLabel: sourceLabel(deal),
    },
    {
      id: "official-anchor",
      title: "Official anchor",
      kicker: official ? `${official.symbol} · ${official.source.tier}` : "Media-led tape",
      tone: official ? "constructive" : "watch",
      event: official,
      takeaway: eventTakeaway(official, "Current feed has no official/company/conference source anchor; use media items as discovery only."),
      question: official ? "What changed in the primary source language versus prior market expectation?" : "Can the next source refresh verify this through IR, filing, trial registry, or regulator page?",
      sourceLabel: sourceLabel(official),
    },
  ];

  return {
    totalEvents: events.length,
    officialAnchors: events.filter(isOfficialAnchor).length,
    highConfidence: events.filter((e) => e.factualConfidence === "high" || e.confidence === "high").length,
    highImpactEvents: events.filter((e) => ["clinical", "regulatory", "deal"].includes(e.type) && e.impact !== "unclear").length,
    sourceMix: sourceMix(events),
    focusCards: cards,
    officialSourceLanes: officialSourceLanes(events),
  };
}
