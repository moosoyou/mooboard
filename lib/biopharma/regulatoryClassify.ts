/**
 * Deterministic regulatory-event classification. Pure and templated: an event
 * is classified ONLY from fields the source actually carries (openFDA class
 * codes, RSS headline keywords), never inferred from outside knowledge. If a
 * headline can't be classified deterministically it returns null (skipped) or
 * the lowest-severity bucket with its raw title — never an invented one.
 *
 * Noise blocklists (veterinary, tobacco, devices, manufacturing-rule items)
 * reflect what the official feeds publish that is NOT a biopharma therapeutic
 * decision; each rule is covered by a unit test.
 */
import type {
  OpenFdaSubmissionInput,
  RegulatoryActionType,
  RegulatorySeverity,
  RssClassifyInput,
} from "./regulatoryTypes";

export interface ClassifiedAction {
  actionType: RegulatoryActionType;
  severity: RegulatorySeverity;
}

/* ------------------------------------------------------------------ */
/* openFDA drugsfda submissions                                        */
/* ------------------------------------------------------------------ */

/** ANDAs are generic applications — skipped wholesale in the openFDA stream.
 * First generics (the only high-signal generic event) arrive via the FDA press
 * RSS, whose headline carries the "first generic" framing the API lacks. */
export function isAndaApplication(applicationNumber: string): boolean {
  return applicationNumber.toUpperCase().startsWith("ANDA");
}

/** True when the submission is an efficacy-type supplement (new indication /
 * new population), as opposed to a labeling-only or manufacturing supplement.
 * Detection uses the FDA submission class code/description verbatim. */
export function isEfficacySupplement(input: OpenFdaSubmissionInput): boolean {
  const hay = `${input.submissionClassCode ?? ""} ${input.submissionClassCodeDescription ?? ""}`.toLowerCase();
  return (
    hay.includes("efficacy") ||
    hay.includes("new indication") ||
    hay.includes("type 6") ||
    hay.includes("type 9")
  );
}

/** True for labeling/manufacturing-only supplements — kept as `low` severity
 * (they are official actions, but rarely decision-grade for a biopharma lens). */
export function isLabelingOnlySupplement(input: OpenFdaSubmissionInput): boolean {
  if (input.submissionType?.toUpperCase() !== "SUPPL") return false;
  const hay = `${input.submissionClassCode ?? ""} ${input.submissionClassCodeDescription ?? ""}`.toLowerCase();
  return !isEfficacySupplement(input) && (hay.includes("label") || hay.includes("manufactur") || hay.trim() !== "");
}

/** True when the ORIG approval is flagged a new molecular entity / new BLA. */
export function isNewMolecularEntity(input: OpenFdaSubmissionInput): boolean {
  const hay = `${input.submissionClassCode ?? ""} ${input.submissionClassCodeDescription ?? ""}`.toLowerCase();
  return hay.includes("type 1") || hay.includes("new molecular entity");
}

/**
 * Classify one openFDA submission. Returns null when the submission is out of
 * scope for the tracker: not approved (`TA` tentative, etc. — an honest gap,
 * tentative approvals are not final actions), an ANDA, or an unrecognised
 * submission type.
 */
export function classifyOpenFdaSubmission(input: OpenFdaSubmissionInput): ClassifiedAction | null {
  if ((input.submissionStatus ?? "").toUpperCase() !== "AP") return null;
  if (isAndaApplication(input.applicationNumber)) return null;
  const type = (input.submissionType ?? "").toUpperCase();
  if (type === "ORIG") {
    return { actionType: "new-approval", severity: "high" };
  }
  if (type === "SUPPL") {
    if (isEfficacySupplement(input)) return { actionType: "label-expansion", severity: "medium" };
    if (isLabelingOnlySupplement(input)) return { actionType: "label-expansion", severity: "low" };
    return { actionType: "label-expansion", severity: "low" };
  }
  return null;
}

/** Natural key for an openFDA submission — stable across reruns. */
export function openFdaNaturalKey(input: OpenFdaSubmissionInput): string {
  return `fda:drugsfda:${input.applicationNumber}:${(input.submissionType ?? "UNK").toUpperCase()}-${input.submissionNumber ?? "0"}`;
}

/* ------------------------------------------------------------------ */
/* RSS headlines (FDA press releases, EMA news)                          */
/* ------------------------------------------------------------------ */

/**
 * Non-therapeutic items the official feeds publish. Anything matching is NOT a
 * biopharma decision event. Keep each pattern literal and test-covered.
 */
const RSS_BLOCKLIST: RegExp[] = [
  /\b(veterinary|animal health|horses?|screwworm|cvmp)\b/i,
  /\b(tobacco|cigarette|e-?cigaret|vaping)\b/i,
  /\b(medical device|device manufacturers?|510\(k\))\b/i,
  /\b(proposes rule|final rule|draft guidance|registration and listing|pilot program|precheck)\b/i,
  /\b(compounding|outsourcing facilit|wholesale distribut)/i,
  /\b(sunscreen|hand sanitizer|infant formula|dietary supplement)/i,
];

/** FDA-press framing that maps to a tracked action. Order matters: the first
 * matching rule wins, so specific rules precede generic "approves". */
const FDA_PRESS_RULES: { re: RegExp; action: ClassifiedAction }[] = [
  { re: /\bnew indication\b|\bbroadens? (?:the )?(?:approved )?(?:use|indication)|\bexpands? (?:the )?(?:approved )?(?:use|indication)/i, action: { actionType: "label-expansion", severity: "medium" } },
  { re: /\bfirst (?:single-?dose )?generic\b/i, action: { actionType: "first-generic", severity: "medium" } },
  { re: /\b(warns?|safety communication|recall|withdraw(?:s|n)?(?: from market)?|restricts? use)\b/i, action: { actionType: "safety-action", severity: "medium" } },
  { re: /\b(approves?|authorizes?|grants? (?:traditional )?approval)\b/i, action: { actionType: "new-approval", severity: "high" } },
];

/** EMA framing that maps to a tracked action. */
const EMA_RULES: { re: RegExp; action: ClassifiedAction }[] = [
  { re: /\b(recommend(?:s|ed|ing)? (?:granting|approval|the granting)|opinion (?:recommending|in favour)|granting of a marketing authori[sz]ation|fast tracks? review)\b/i, action: { actionType: "chmp-opinion", severity: "high" } },
  { re: /\b(meeting highlights?)\b/i, action: { actionType: "committee-highlight", severity: "low" } },
  { re: /\b(recommend(?:s|ed)? (?:new )?indication|extension of indication|new (?:therapeutic )?indication)\b/i, action: { actionType: "label-expansion", severity: "medium" } },
];

/** Classify one RSS item. Returns null for blocklisted/non-actionable items. */
export function classifyRssItem(input: RssClassifyInput): ClassifiedAction | null {
  const text = `${input.title} ${input.description ?? ""}`;
  if (RSS_BLOCKLIST.some((re) => re.test(text))) return null;
  const rules = input.agency === "FDA" ? FDA_PRESS_RULES : EMA_RULES;
  for (const { re, action } of rules) {
    if (re.test(text)) return action;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* FDA press description helpers                                         */
/* ------------------------------------------------------------------ */

/**
 * Extract the approved brand name from an FDA press description's first
 * sentence ("...approved Lipfendra (enlicitide) tablets..."). Returns null when
 * the pattern isn't present — the UI then falls back to the headline, never a
 * guessed name.
 */
export function extractApprovedName(description: string | null): { brand: string | null; generic: string | null } {
  if (!description) return { brand: null, generic: null };
  const m = description.match(/\b(?:approved|authorized)\s+(?:the\s+)?(?:[\w-]+\s+){0,2}?([A-Z][A-Za-z0-9]{2,}(?:\s[A-Z][A-Za-z0-9]{2,})?)\s*\(([\w-]+)\)/);
  if (!m) return { brand: null, generic: null };
  return { brand: m[1], generic: m[2] };
}

/* ------------------------------------------------------------------ */
/* Sponsor → covered-ticker resolution                                   */
/* ------------------------------------------------------------------ */

/** Curated sponsor aliases → covered tickers (mirrors the catalyst calendar's
 * hand-verified FEATURED + SPONSOR_ALIASES universe; duplicated here so this
 * module stays pure/dependency-free — the list is small and stable). */
const SPONSOR_TICKER_MAP: { names: string[]; ticker: string }[] = [
  { names: ["eli lilly", "lilly"], ticker: "LLY" },
  { names: ["novo nordisk"], ticker: "NVO" },
  { names: ["merck sharp", "merck"], ticker: "MRK" },
  { names: ["astrazeneca"], ticker: "AZN" },
  { names: ["pfizer"], ticker: "PFE" },
  { names: ["abbvie"], ticker: "ABBV" },
  { names: ["amgen"], ticker: "AMGN" },
  { names: ["bristol myers", "bristol-myers"], ticker: "BMY" },
  { names: ["regeneron"], ticker: "REGN" },
  { names: ["vertex"], ticker: "VRTX" },
  { names: ["janssen", "johnson & johnson", "johnson and johnson"], ticker: "JNJ" },
  { names: ["modernatx", "moderna"], ticker: "MRNA" },
  { names: ["hoffmann-la roche", "hoffmann la roche", "roche", "genentech"], ticker: "RO.SW" },
  { names: ["takeda"], ticker: "TAK" },
  { names: ["bayer"], ticker: "BAYN.DE" },
  { names: ["ucb"], ticker: "UCB.BR" },
  { names: ["chugai"], ticker: "4519.T" },
  { names: ["eisai"], ticker: "4523.T" },
  { names: ["hengrui", "jiangsu hengrui"], ticker: "600276.SS" },
  { names: ["cspc"], ticker: "1093.HK" },
  { names: ["chia tai tianqing", "sino biopharm"], ticker: "1177.HK" },
  { names: ["teva"], ticker: "TEVA" },
];

/** Normalize a sponsor/company string for matching: lowercase, strip
 * punctuation and corporate suffixes (Inc/Corp/Ltd/SA/AG/...). */
function normalizeSponsor(name: string): string {
  return name
    .toLowerCase()
    .replace(/[.,&'’()-]/g, " ")
    .replace(/\b(inc|corp|corporation|ltd|llc|sa|ag|nv|plc|co|company|pharmaceuticals?|pharma|hlthcare|healthcare|therapeutics|holdings?|group)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Resolve an FDA/EMA sponsor string to a covered-universe ticker. Deterministic
 * substring containment over the curated alias map; null when unresolved — the
 * UI shows the sponsor with no ticker chip rather than guessing.
 */
export function resolveSponsorTicker(sponsorName: string | null): string | null {
  if (!sponsorName) return null;
  const norm = normalizeSponsor(sponsorName);
  if (!norm) return null;
  let best: { ticker: string; len: number } | null = null;
  for (const entry of SPONSOR_TICKER_MAP) {
    for (const alias of entry.names) {
      const a = normalizeSponsor(alias);
      if (!a) continue;
      if (norm === a || norm.startsWith(a) || norm.includes(a)) {
        if (!best || a.length > best.len) best = { ticker: entry.ticker, len: a.length };
      }
    }
  }
  return best?.ticker ?? null;
}

/* ------------------------------------------------------------------ */
/* Cross-stream dedupe                                                   */
/* ------------------------------------------------------------------ */

const DAY_MS = 86_400_000;

/**
 * Drop FDA-press rows that duplicate a structured openFDA row (same drug,
 * decision dates within ±3 days). The openFDA row wins — it carries sponsor,
 * generic name, and the approval-letter link. Matching is case-insensitive on
 * EITHER name field in both directions: openFDA's products.brand_name is
 * inconsistent (the PCSK9 approval came through as "ENLICITIDE" while the
 * press item named "Lipfendra (enlicitide)"), so a press brand can match an
 * openFDA generic and vice versa. Deterministic; both input lists are
 * returned unmodified apart from the filtered press rows.
 */
export function dedupePressAgainstOpenFda<
  T extends { drugName: string | null; genericName: string | null; decisionDate: string; label: string },
>(openFda: T[], press: T[]): T[] {
  const names = new Set<string>();
  for (const e of openFda) {
    for (const n of [e.drugName, e.genericName]) {
      const v = (n ?? "").toLowerCase();
      if (v) names.add(v);
    }
  }
  if (names.size === 0) return press;
  return press.filter((e) => {
    const eNames = [e.drugName, e.genericName]
      .map((n) => (n ?? "").toLowerCase())
      .filter((n) => n.length > 0);
    const match = eNames.find((n) => names.has(n));
    if (!match) return true;
    const t = Date.parse(e.decisionDate);
    if (Number.isNaN(t)) return true;
    return !openFda.some((o) => {
      const oNames = [o.drugName, o.genericName].map((n) => (n ?? "").toLowerCase());
      return oNames.includes(match) && Math.abs(Date.parse(o.decisionDate) - t) <= 3 * DAY_MS;
    });
  });
}
