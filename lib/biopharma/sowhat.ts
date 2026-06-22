/**
 * Deterministic "So What" + read-through scaffold. Pure and templated: it
 * restates the event TYPE and known TAGS in plain language and never introduces
 * a number, date, price, probability, or any value not present upstream. This
 * is interpretation (inferred: true), kept separate from `facts`.
 */
import type {
  Confidence,
  EventType,
  Impact,
  PeerReadThrough,
  ReadThrough,
  SoWhat,
} from "./types";
import { interpretationConfidence } from "./confidence";

export interface SoWhatInput {
  type: EventType;
  impact: Impact;
  company: string;
  diseaseArea: string | null;
  modality: string | null;
  certainType: boolean;
  peers: { symbol: string; name: string }[];
  /** Deal value (source-derived display string, e.g. "$10.9 Billion"). */
  dealAmount?: string | null;
  /** Acquisition / partner target (source-derived display name). */
  target?: string | null;
  /** True only when the event's company is the acquirer (not merely mentioned).
   * Gates the specific deal So What so we never misattribute another firm's deal. */
  isAcquirer?: boolean;
}

const WHAT_CHANGED: Record<EventType, string> = {
  catalyst: "An upcoming event has been flagged for {company}.",
  clinical: "A clinical update has been reported for {company}.",
  deal: "Potential deal or partnership activity involving {company} was reported.",
  regulatory: "A regulatory development has been reported for {company}.",
  commercial: "A commercial or corporate update has been reported for {company}.",
};

const WHY_MATTERS: Record<EventType, string> = {
  catalyst: "Scheduled events are potential volatility drivers worth positioning around.",
  clinical: "Trial outcomes can reshape the asset's risk profile and competitive standing{area}.",
  deal: "Deals reshape the pipeline, capital allocation, and the competitive map.",
  regulatory: "Regulatory decisions gate market access and launch timing.",
  commercial: "Commercial trends signal underlying demand and execution.",
};

const WATCH_NEXT: Record<EventType, string> = {
  catalyst: "Watch for the confirmed event date and any pre-announcement positioning.",
  clinical: "Watch for full data, a peer-reviewed presentation, and regulatory next steps.",
  deal: "Watch for disclosed terms, closing conditions, and integration details.",
  regulatory: "Watch for label scope, launch timing, and payer response.",
  commercial: "Watch for the sales trajectory and any updated guidance.",
};

function fill(t: string, company: string, area: string | null): string {
  return t
    .replace("{company}", company)
    .replace("{area}", area ? ` in ${area.toLowerCase()}` : "");
}

/** A deal whyItMatters/watchNext anchored on the actual target/value/theme,
 * rather than the generic "deals reshape the pipeline" boilerplate. Uses only
 * source-derived facts (amount/target extracted upstream); interpretation framing
 * stays high-level. */
function dealSoWhat(input: SoWhatInput): { whatChanged: string; whyItMatters: string; watchNext: string } | null {
  // Only assert "{company} is paying…" when the company is actually the acquirer.
  if (input.type !== "deal" || !input.isAcquirer) return null;
  const area = input.diseaseArea ?? input.modality ?? null;
  const amt = input.dealAmount?.trim() || null;
  const tgt = input.target?.trim() || null;
  if (!amt && !tgt && !area) return null; // nothing specific → use generic template
  const areaLc = area ? area.toLowerCase() : null;
  const whatChanged = `${input.company} ${tgt ? `is set to acquire ${tgt}` : "announced deal activity"}${amt ? ` for ${amt}` : ""}.`;
  const whyItMatters = amt
    ? `${input.company} is paying ${amt}${areaLc ? ` to deepen ${areaLc} exposure` : ""}; the question is whether ${tgt ? `${tgt}'s` : "the"} pipeline is incremental enough to justify the premium.`
    : `${input.company} is expanding${areaLc ? ` its ${areaLc} position` : " its pipeline"}; the question is whether the asset is incremental to what it already owns.`;
  const watchNext = `Watch for ${tgt ? `${tgt}'s ` : ""}pipeline readouts, the deal close${areaLc ? `, and integration into the ${areaLc} franchise` : ", and integration"}.`;
  return { whatChanged, whyItMatters, watchNext };
}

export function buildSoWhat(input: SoWhatInput): SoWhat {
  const { type, impact, company, diseaseArea, peers } = input;
  const confidence = interpretationConfidence({ certainType: input.certainType, impact });
  const deal = dealSoWhat(input);

  // Beneficiary / loser framing is only asserted when direction is clear, and
  // even then it stays high-level (no quantification).
  let whoBenefits: string | null = null;
  let whoIsHurt: string | null = null;
  const peerNames = peers.slice(0, 2).map((p) => p.name).join(", ");
  if (impact === "positive") {
    whoBenefits = `${company} and its shareholders.`;
    whoIsHurt = peerNames ? `Potentially competing programs (${peerNames}).` : null;
  } else if (impact === "negative") {
    whoBenefits = peerNames ? `Competitors may benefit (${peerNames}).` : null;
    whoIsHurt = `${company} and its shareholders.`;
  }

  return {
    whatChanged: deal?.whatChanged ?? fill(WHAT_CHANGED[type], company, diseaseArea),
    whyItMatters: deal?.whyItMatters ?? fill(WHY_MATTERS[type], company, diseaseArea),
    whoBenefits,
    whoIsHurt,
    watchNext: deal?.watchNext ?? fill(WATCH_NEXT[type], company, diseaseArea),
    confidence,
    inferred: true,
  };
}

export function buildReadThrough(input: SoWhatInput): ReadThrough {
  const { company, impact, diseaseArea, modality, peers } = input;
  const tag = diseaseArea ?? modality ?? null;

  const directImpact =
    impact === "positive"
      ? `Reads positively for ${company} on the headline.`
      : impact === "negative"
        ? `Reads negatively for ${company} on the headline.`
        : null;

  const themeImpact = tag
    ? `Relevant to the ${tag.toLowerCase()} theme.`
    : null;

  // Peer direction is genuinely ambiguous from a headline (validation vs.
  // competition), so it is reported as "unclear" with an honest rationale and
  // low confidence — never a fabricated directional call.
  const peerReadThrough: PeerReadThrough[] = peers.slice(0, 3).map((p) => ({
    symbol: p.symbol,
    name: p.name,
    direction: "unclear" as Impact,
    rationale: tag
      ? `Shares ${tag.toLowerCase()} exposure; direction not determinable from the headline.`
      : "Sector peer; direction not determinable from the headline.",
  }));

  const confidence: Confidence = "low";
  return { directImpact, themeImpact, peers: peerReadThrough, confidence };
}
