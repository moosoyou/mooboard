import { deriveCatalystItems, type CatalystItem } from "./catalysts";
import type { CatalystCalendarRow } from "./catalystCalendarTypes";
import { filterForwardCalendarRows, isForwardDatedCalendarRow } from "./catalystCalendarStats";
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
  /** Catalyst rows that are official/public-source anchored in this lane. */
  calendarAnchors: number;
  /** Catalyst rows that still need an official/public timing or event check. */
  verificationQueue: number;
}

export interface CalendarGradeStats {
  totalCatalysts: number;
  calendarGradeReady: number;
  officialAnchoredCatalysts: number;
  mediaDiscoveredCatalysts: number;
  timingToVerify: number;
}

export interface VerificationQueueItem {
  id: string;
  label: string;
  symbol: string;
  timing: string;
  lane: string;
  reason: string;
}

export interface PMLensSnapshot {
  totalEvents: number;
  officialAnchors: number;
  highConfidence: number;
  highImpactEvents: number;
  sourceMix: SourceMixItem[];
  focusCards: PMLensFocusCard[];
  officialSourceLanes: OfficialSourceLane[];
  calendarGradeStats: CalendarGradeStats;
  verificationQueue: VerificationQueueItem[];
}

export interface BiopharmaTapeSummary {
  newToday: number;
  highMaterialToday: number;
  officialPrToday: number;
  regulatoryToday: number;
  clinicalToday: number;
  dealToday: number;
  timingToVerify: number;
  statusLabel: string;
  primaryLine: string;
  chips: string[];
}

export interface CatalystDeckSummary {
  total: number;
  next30: number;
  calendarGrade: number;
  officialVerify: number;
  timingToVerify: number;
  statusLabel: string;
  primaryLine: string;
  chips: string[];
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

function isFresh(event: BiopharmaEvent, nowMs: number): boolean {
  const eventMs = event.source.datetime * 1000;
  return eventMs <= nowMs && nowMs - eventMs <= 24 * 60 * 60 * 1000;
}

function isHighMaterial(event: BiopharmaEvent): boolean {
  return ["clinical", "regulatory", "deal"].includes(event.type) && event.impact !== "unclear";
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

function upcomingCalendarRow(rows: CatalystCalendarRow[], nowMs = Date.now()): CatalystCalendarRow | undefined {
  return [...rows]
    .filter((row) => isForwardDatedCalendarRow(row, nowMs))
    .sort((a, b) => (a.timingStartMs ?? Number.MAX_SAFE_INTEGER) - (b.timingStartMs ?? Number.MAX_SAFE_INTEGER))[0]
}

function calendarRowTakeaway(row: CatalystCalendarRow): string {
  return `${row.company}${row.asset ? ` · ${row.asset}` : ""}: ${row.eventLabel}. ${row.watchNext}`;
}

function laneIdForCatalyst(catalyst: CatalystItem): string {
  if (catalyst.category === "regulatory") return "regulatory";
  if (catalyst.category === "clinical-readout") return "clinicaltrials";
  if (catalyst.category === "conference") return "conferences";
  if (catalyst.category === "deal-close") return "company-ir";
  return catalyst.event.source.tier === "regulatory-filing" ? "regulatory" : "company-ir";
}

function laneIdForCalendarRow(row: CatalystCalendarRow): string {
  if (row.sourceLane === "clinicaltrials") return "clinicaltrials";
  if (row.sourceLane === "fda-ema-sec") return "regulatory";
  if (row.sourceLane === "congress") return "conferences";
  return "company-ir";
}

function verificationReason(catalyst: CatalystItem): string | null {
  const needsOfficial = !isOfficialAnchor(catalyst.event);
  const needsTiming = catalyst.timing.kind === "tba";
  if (needsOfficial && needsTiming) return "media-discovered; official anchor and timing still needed";
  if (needsOfficial) return "media-discovered; verify against official/public source";
  if (needsTiming) return "official anchor present; timing still not pinned";
  return null;
}

function calendarRowVerificationReason(row: CatalystCalendarRow): string | null {
  if (row.sourceStatus === "calendar-grade") return null;
  if (row.sourceStatus === "timing-to-verify" || row.timingStartMs == null) {
    return "timing still not pinned to a source-stated date/window";
  }
  if (row.sourceStatus === "official-verify") {
    return "official/public row needs final source verification before calendar-grade use";
  }
  return "row needs official/public verification before calendar-grade use";
}

function isCalendarGradeReady(catalyst: CatalystItem): boolean {
  return isOfficialAnchor(catalyst.event) && catalyst.timing.kind !== "tba";
}

function calendarGradeStats(catalysts: CatalystItem[], calendarRows: CatalystCalendarRow[] = []): CalendarGradeStats {
  const rowCalendarGrade = calendarRows.filter((row) => row.sourceStatus === "calendar-grade").length;
  const rowOfficialVerify = calendarRows.filter((row) => row.sourceStatus === "official-verify").length;
  const rowTimingToVerify = calendarRows.filter((row) => row.sourceStatus === "timing-to-verify" || row.timingStartMs == null).length;
  return {
    totalCatalysts: catalysts.length + calendarRows.length,
    calendarGradeReady: catalysts.filter(isCalendarGradeReady).length + rowCalendarGrade,
    officialAnchoredCatalysts: catalysts.filter((c) => isOfficialAnchor(c.event)).length + rowCalendarGrade + rowOfficialVerify,
    mediaDiscoveredCatalysts: catalysts.filter((c) => !isOfficialAnchor(c.event)).length,
    timingToVerify: catalysts.filter((c) => c.timing.kind === "tba").length + rowTimingToVerify,
  };
}

function verificationQueue(catalysts: CatalystItem[], calendarRows: CatalystCalendarRow[] = []): VerificationQueueItem[] {
  const catalystItems = catalysts
    .map((catalyst) => {
      const reason = verificationReason(catalyst);
      if (!reason) return null;
      return {
        id: catalyst.id,
        label: catalyst.label,
        symbol: catalyst.event.symbol,
        timing: catalyst.timing.label,
        lane: laneIdForCatalyst(catalyst),
        reason,
      } satisfies VerificationQueueItem;
    })
    .filter((item): item is VerificationQueueItem => !!item);

  const calendarItems = calendarRows
    .map((row) => {
      const reason = calendarRowVerificationReason(row);
      if (!reason) return null;
      return {
        id: row.id,
        label: row.eventLabel,
        symbol: row.symbol,
        timing: row.timingLabel,
        lane: laneIdForCalendarRow(row),
        reason,
      } satisfies VerificationQueueItem;
    })
    .filter((item): item is VerificationQueueItem => !!item);

  return [...catalystItems, ...calendarItems];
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

export function officialSourceLanes(events: BiopharmaEvent[], catalysts = deriveCatalystItems(events), calendarRows: CatalystCalendarRow[] = []): OfficialSourceLane[] {
  const officialEvents = events.filter(isOfficialAnchor);
  const regulatorAnchors = officialEvents.filter((e) => e.source.tier === "regulatory-filing" || e.type === "regulatory").length;
  const trialAnchors = officialEvents.filter((e) => e.type === "clinical" || /clinicaltrials\.gov|trial|phase/i.test(`${e.source.name} ${e.headline}`)).length;
  const conferenceAnchors = officialEvents.filter((e) => e.source.tier === "conference" || /conference|asco|esmo|ash|aacr|aha|ada|easl/i.test(e.headline)).length;
  const irAnchors = officialEvents.filter((e) => e.source.tier === "official-pr" || e.relevance === "official_or_wire").length;

  const laneCalendarAnchors = (laneId: string) =>
    catalysts.filter((c) => laneIdForCatalyst(c) === laneId && isOfficialAnchor(c.event)).length +
    calendarRows.filter((row) => laneIdForCalendarRow(row) === laneId && row.sourceStatus === "calendar-grade").length;
  const laneQueue = (laneId: string) =>
    catalysts.filter((c) => laneIdForCatalyst(c) === laneId && !!verificationReason(c)).length +
    calendarRows.filter((row) => laneIdForCalendarRow(row) === laneId && row.sourceStatus !== "calendar-grade").length;

  return [
    {
      id: "company-ir",
      label: "Company IR / PR",
      cadence: "active via official PR/wire feed refresh",
      rationale: "Primary anchor for deal terms, topline releases, label language, guidance, and management framing.",
      currentAnchors: irAnchors,
      calendarAnchors: laneCalendarAnchors("company-ir"),
      verificationQueue: laneQueue("company-ir"),
    },
    {
      id: "regulatory",
      label: "FDA / EMA / SEC",
      cadence: "verify PDUFA/AdCom/filing rows before calendar-grade",
      rationale: "Official decisions, AdCom/PDUFA signals, 8-Ks, and label scope should drive the calendar before media recaps.",
      currentAnchors: regulatorAnchors,
      calendarAnchors: laneCalendarAnchors("regulatory"),
      verificationQueue: laneQueue("regulatory"),
    },
    {
      id: "clinicaltrials",
      label: "ClinicalTrials.gov",
      cadence: "verify readout/status rows before calendar-grade",
      rationale: "Trial status, primary-completion shifts, enrollment changes, and endpoint updates are often incremental before headlines.",
      currentAnchors: trialAnchors,
      calendarAnchors: laneCalendarAnchors("clinicaltrials"),
      verificationQueue: laneQueue("clinicaltrials"),
    },
    {
      id: "conferences",
      label: "Congress calendars",
      cadence: "verify abstract/late-breaker windows before calendar-grade",
      rationale: "ASCO/ESMO/ASH/AACR/AHA/ADA/EASL abstract and late-breaker calendars turn scattered headlines into investable event windows.",
      currentAnchors: conferenceAnchors,
      calendarAnchors: laneCalendarAnchors("conferences"),
      verificationQueue: laneQueue("conferences"),
    },
  ];
}

export function buildCatalystDeckSummary(rows: CatalystCalendarRow[], nowMs = Date.now()): CatalystDeckSummary {
  const forwardRows = filterForwardCalendarRows(rows, nowMs);
  const total = forwardRows.length;
  const next30 = forwardRows.filter(
    (row) => row.timingStartMs != null && row.timingStartMs - nowMs <= 30 * 86400_000,
  ).length;
  const calendarGrade = forwardRows.filter((row) => row.sourceStatus === "calendar-grade").length;
  const officialVerify = forwardRows.filter((row) => row.sourceStatus === "official-verify").length;
  const timingToVerify = forwardRows.filter((row) => row.sourceStatus === "timing-to-verify" || row.timingStartMs == null).length;

  const chips: string[] = [];
  if (calendarGrade > 0) chips.push(`${calendarGrade} calendar-grade`);
  if (officialVerify > 0) chips.push(`${officialVerify} official check`);
  if (timingToVerify > 0) chips.push(`${timingToVerify} timing verify`);
  if (chips.length === 0 && total > 0) chips.push("Public-source calendar");
  if (chips.length === 0) chips.push("Source pending");

  const statusLabel =
    timingToVerify > 0
      ? "Verification queue"
      : officialVerify > 0
        ? "Official check"
        : calendarGrade > 0
          ? "Calendar-grade"
          : "Calendar pending";

  const primaryLine =
    timingToVerify > 0
      ? `${timingToVerify} timing row${timingToVerify === 1 ? "" : "s"} need${timingToVerify === 1 ? "s" : ""} verification before calendar-grade use`
      : next30 > 0
        ? `${next30} source-anchored catalyst${next30 === 1 ? "" : "s"} in the next 30 days`
        : total > 0
          ? `${total} public-source catalyst row${total === 1 ? "" : "s"} tracked`
          : "No upcoming catalysts resolved yet";

  return {
    total,
    next30,
    calendarGrade,
    officialVerify,
    timingToVerify,
    statusLabel,
    primaryLine,
    chips: chips.slice(0, 3),
  };
}

export function buildBiopharmaTapeSummary(
  events: BiopharmaEvent[],
  nowMs = Date.now(),
  calendarRows: CatalystCalendarRow[] = [],
): BiopharmaTapeSummary {
  const freshEvents = events.filter((event) => isFresh(event, nowMs));
  const highMaterialToday = freshEvents.filter(isHighMaterial).length;
  const officialPrToday = freshEvents.filter((event) => event.source.tier === "official-pr").length;
  const regulatoryToday = freshEvents.filter((event) => event.type === "regulatory" || event.source.tier === "regulatory-filing").length;
  const clinicalToday = freshEvents.filter((event) => event.type === "clinical").length;
  const dealToday = freshEvents.filter((event) => event.type === "deal").length;
  const timingToVerify = calendarGradeStats(deriveCatalystItems(events, nowMs), calendarRows).timingToVerify;

  const chips: string[] = [];
  if (officialPrToday > 0) chips.push("Official PR detected");
  if (regulatoryToday > 0) chips.push("Regulatory update");
  if (clinicalToday > 0 && officialPrToday === 0) chips.push("Clinical signal");
  if (dealToday > 0) chips.push("BD / M&A signal");
  if (timingToVerify > 0) chips.push("Timing to verify");
  if (chips.length === 0 && freshEvents.length > 0) chips.push("Updated intraday");
  if (chips.length === 0 && events.length > 0) chips.push("No high-materiality updates since last refresh");
  if (chips.length === 0) chips.push("Source pending");

  const primaryLine = highMaterialToday > 0
    ? `${highMaterialToday} new high-materiality event${highMaterialToday === 1 ? "" : "s"} today`
    : freshEvents.length > 0
      ? `${freshEvents.length} new source-backed item${freshEvents.length === 1 ? "" : "s"} today`
      : events.length > 0
        ? "No high-materiality updates since last refresh"
        : "No biopharma events in the current window";

  return {
    newToday: freshEvents.length,
    highMaterialToday,
    officialPrToday,
    regulatoryToday,
    clinicalToday,
    dealToday,
    timingToVerify,
    statusLabel: highMaterialToday > 0 ? "Active tape" : freshEvents.length > 0 ? "Updated intraday" : "Quiet tape",
    primaryLine,
    chips: chips.slice(0, 3),
  };
}

export function buildPMLensSnapshot(events: BiopharmaEvent[], nowMs = Date.now(), calendarRows: CatalystCalendarRow[] = []): PMLensSnapshot {
  const catalysts = deriveCatalystItems(events, nowMs);
  const forwardCalendarRows = filterForwardCalendarRows(calendarRows, nowMs);
  const nextCatalyst = upcomingCatalyst(catalysts);
  const nextCalendarRow = upcomingCalendarRow(forwardCalendarRows, nowMs);
  const clinicalOrReg = pickTop(events, (e) => e.type === "clinical" || e.type === "regulatory");
  const deal = pickTop(events, (e) => e.type === "deal");
  const official = pickTop(events, isOfficialAnchor);

  const cards: PMLensFocusCard[] = [
    {
      id: "binary-window",
      title: "Binary window",
      kicker: nextCalendarRow
        ? `${nextCalendarRow.timingLabel} · ${nextCalendarRow.priority} priority`
        : nextCatalyst ? `${nextCatalyst.timing.label} · ${nextCatalyst.priority} priority` : "No pinned catalyst",
      tone: (nextCalendarRow?.priority ?? nextCatalyst?.priority) === "high" ? "caution" : "watch",
      event: nextCalendarRow ? null : nextCatalyst?.event ?? null,
      catalyst: nextCalendarRow ? undefined : nextCatalyst,
      takeaway: nextCalendarRow ? calendarRowTakeaway(nextCalendarRow) : nextCatalyst?.insight ?? "No source-stated upcoming catalyst is visible in the current feed window.",
      question: nextCalendarRow ? "Does this public-source event window change pre-event risk sizing or required evidence checks?" : nextCatalyst ? eventQuestion(nextCatalyst.event, "") : "Which official calendar lane should be checked first before adding risk?",
      sourceLabel: nextCalendarRow ? `${nextCalendarRow.sourceName} · ${nextCalendarRow.sourceStatus}` : sourceLabel(nextCatalyst?.event ?? null),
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

  const stats = calendarGradeStats(catalysts, forwardCalendarRows);
  const queue = verificationQueue(catalysts, forwardCalendarRows);

  return {
    totalEvents: events.length,
    officialAnchors: events.filter(isOfficialAnchor).length + forwardCalendarRows.filter((row) => row.sourceStatus === "calendar-grade" || row.sourceStatus === "official-verify").length,
    highConfidence: events.filter((e) => e.factualConfidence === "high" || e.confidence === "high").length + forwardCalendarRows.filter((row) => row.sourceStatus === "calendar-grade").length,
    highImpactEvents: events.filter((e) => ["clinical", "regulatory", "deal"].includes(e.type) && e.impact !== "unclear").length,
    sourceMix: sourceMix(events),
    focusCards: cards,
    officialSourceLanes: officialSourceLanes(events, catalysts, forwardCalendarRows),
    calendarGradeStats: stats,
    verificationQueue: queue,
  };
}
