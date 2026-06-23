import type { BiopharmaEvent, EventType, Impact } from "./types";

export type CatalystCategory =
  | "regulatory"
  | "clinical-readout"
  | "conference"
  | "deal-close"
  | "corporate";

export type CatalystUrgency = "overdue" | "next-30d" | "next-90d" | "later" | "timing-tba";
export type CatalystPriority = "high" | "medium" | "low";
export type CatalystTimingKind = "date" | "quarter" | "window" | "tba";

export interface CatalystTiming {
  kind: CatalystTimingKind;
  label: string;
  /** Epoch ms at start of the expected window, when known. */
  startMs: number | null;
  /** Epoch ms at end of the expected window, when known. */
  endMs: number | null;
  source: "explicit-date" | "quarter" | "half" | "month" | "relative" | "not-stated";
}

export interface CatalystItem {
  id: string;
  event: BiopharmaEvent;
  category: CatalystCategory;
  timing: CatalystTiming;
  urgency: CatalystUrgency;
  priority: CatalystPriority;
  label: string;
  insight: string;
  evidence: string;
}

export interface CatalystStats {
  total: number;
  next30: number;
  next90: number;
  highPriority: number;
  timingTba: number;
}

const MONTHS: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const MATERIAL_FUTURE_RE =
  /\b(pdufa|target action date|adcom|advisory committee|fda decision|decision expected|regulatory decision|chmp opinion|readout|data expected|expects? (?:phase\s*(?:1|2|3|i{1,3})\s+)?(?:data|results|readout)|topline (?:data|results) expected|expected (?:data|results|readout)|to present|will present|scheduled|upcoming|anticipat\w+|expects? to|plans? to|set to|conference|symposium|investor day|r&d day|deal close|closing expected)\b/i;

const DELIVERED_RE =
  /\b(approved|approval|cleared|clearance|granted|received|announced topline|reported topline|met (?:the|its)|failed|missed|complete response letter|\bcrl\b)\b/i;

function textFor(event: BiopharmaEvent): string {
  return [event.headline, ...event.facts].join(" ");
}

export function isCatalystCandidate(event: BiopharmaEvent): boolean {
  const text = textFor(event);
  if (event.type === "catalyst") return true;
  if (!MATERIAL_FUTURE_RE.test(text)) return false;
  // If it only looks like a completed regulatory/clinical event, keep it in the
  // normal feed rather than pretending it is an upcoming catalyst.
  if (!/\b(expected|upcoming|scheduled|will|to present|anticipat|plans?|set to|target action date|pdufa|adcom|conference|symposium|closing expected)\b/i.test(text) && DELIVERED_RE.test(text)) {
    return false;
  }
  return true;
}

function categoryFor(event: BiopharmaEvent): CatalystCategory {
  const text = textFor(event);
  if (/\b(pdufa|fda|ema|chmp|adcom|advisory committee|regulatory decision|target action date)\b/i.test(text)) {
    return "regulatory";
  }
  if (/\b(readout|topline|data expected|clinical trial|phase\s*(?:1|2|3|i{1,3}))\b/i.test(text)) {
    return "clinical-readout";
  }
  if (/\b(conference|symposium|congress|asco|esmo|ash|aacr|ada|aha|easl|ats)\b/i.test(text)) {
    return "conference";
  }
  if (/\b(deal close|closing expected|tender offer expires|shareholder vote)\b/i.test(text)) {
    return "deal-close";
  }
  return "corporate";
}

function eventTypeLabel(type: EventType): string {
  return type === "clinical"
    ? "clinical"
    : type === "regulatory"
      ? "regulatory"
      : type === "deal"
        ? "deal"
        : type === "commercial"
          ? "commercial"
          : "catalyst";
}

function impactWord(impact: Impact): string {
  if (impact === "positive") return "positive setup";
  if (impact === "negative") return "downside risk";
  if (impact === "mixed") return "mixed setup";
  return "binary setup";
}

function normalizeYear(raw: string | undefined, now: Date, month: number, day: number): number {
  if (raw) return Number(raw);
  let year = now.getUTCFullYear();
  const candidate = Date.UTC(year, month, day);
  // Undated month/day mentions in a feed are usually the next occurrence.
  if (candidate < now.getTime() - 7 * 86400_000) year += 1;
  return year;
}

function dateLabel(ms: number): string {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(ms));
}

function monthEndMs(year: number, month: number): number {
  return Date.UTC(year, month + 1, 0, 23, 59, 59, 999);
}

export function extractCatalystTiming(text: string, nowMs = Date.now()): CatalystTiming {
  const now = new Date(nowMs);

  const md = text.match(
    /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})(?:,?\s+(20\d{2}))?\b/i,
  );
  if (md) {
    const month = MONTHS[md[1].toLowerCase().replace(/\.$/, "")];
    const day = Number(md[2]);
    const year = normalizeYear(md[3], now, month, day);
    const startMs = Date.UTC(year, month, day);
    return { kind: "date", label: dateLabel(startMs), startMs, endMs: startMs, source: "explicit-date" };
  }

  const q = text.match(/\bQ([1-4])\s*(20\d{2})\b|\b(20\d{2})\s*Q([1-4])\b/i);
  if (q) {
    const quarter = Number(q[1] ?? q[4]);
    const year = Number(q[2] ?? q[3]);
    const startMonth = (quarter - 1) * 3;
    return {
      kind: "quarter",
      label: `Q${quarter} ${year}`,
      startMs: Date.UTC(year, startMonth, 1),
      endMs: monthEndMs(year, startMonth + 2),
      source: "quarter",
    };
  }

  const half = text.match(/\b(H[12])\s*(20\d{2})\b|\b(20\d{2})\s*(H[12])\b/i);
  if (half) {
    const h = (half[1] ?? half[4]).toUpperCase();
    const year = Number(half[2] ?? half[3]);
    const startMonth = h === "H1" ? 0 : 6;
    const endMonth = h === "H1" ? 5 : 11;
    return {
      kind: "window",
      label: `${h} ${year}`,
      startMs: Date.UTC(year, startMonth, 1),
      endMs: monthEndMs(year, endMonth),
      source: "half",
    };
  }

  const monthOnly = text.match(
    /\b(?:in|by|during|expected in|scheduled for)\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s+(20\d{2}))?\b/i,
  );
  if (monthOnly) {
    const month = MONTHS[monthOnly[1].toLowerCase().replace(/\.$/, "")];
    const year = monthOnly[2]
      ? Number(monthOnly[2])
      : normalizeYear(undefined, now, month, 1);
    return {
      kind: "window",
      label: new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month, 1))),
      startMs: Date.UTC(year, month, 1),
      endMs: monthEndMs(year, month),
      source: "month",
    };
  }

  if (/\bnear[- ]term|coming weeks|next few weeks\b/i.test(text)) {
    return {
      kind: "window",
      label: "Near term",
      startMs: nowMs,
      endMs: nowMs + 45 * 86400_000,
      source: "relative",
    };
  }

  return { kind: "tba", label: "Timing TBA", startMs: null, endMs: null, source: "not-stated" };
}

function urgencyFor(timing: CatalystTiming, nowMs: number): CatalystUrgency {
  if (timing.startMs == null) return "timing-tba";
  const days = Math.floor((timing.startMs - nowMs) / 86400_000);
  if (days < 0) return "overdue";
  if (days <= 30) return "next-30d";
  if (days <= 90) return "next-90d";
  return "later";
}

function priorityFor(category: CatalystCategory, text: string, timing: CatalystTiming, event: BiopharmaEvent): CatalystPriority {
  if (
    /\b(pdufa|adcom|phase\s*3|pivotal|topline|primary endpoint|fda decision|target action date)\b/i.test(text)
  ) {
    return "high";
  }
  if (category === "regulatory" || category === "clinical-readout") return "medium";
  if (timing.kind === "date" && event.impact !== "unclear") return "medium";
  return "low";
}

function labelFor(category: CatalystCategory): string {
  switch (category) {
    case "regulatory":
      return "Regulatory catalyst";
    case "clinical-readout":
      return "Clinical readout";
    case "conference":
      return "Conference catalyst";
    case "deal-close":
      return "Deal-close catalyst";
    case "corporate":
      return "Corporate catalyst";
  }
}

function insightFor(item: { category: CatalystCategory; timing: CatalystTiming; event: BiopharmaEvent }): string {
  const { category, timing, event } = item;
  const timingPhrase = timing.kind === "tba" ? "timing is not pinned" : `timing is pinned to ${timing.label}`;
  if (category === "regulatory") {
    return `${timingPhrase}; watch label scope, review risk, and whether this validates a broader franchise read-through.`;
  }
  if (category === "clinical-readout") {
    return `${timingPhrase}; watch endpoint quality, safety, and whether the result changes PoS or competitive positioning.`;
  }
  if (category === "conference") {
    return `${timingPhrase}; watch whether the presentation contains incremental data rather than a recycled abstract.`;
  }
  if (category === "deal-close") {
    return `${timingPhrase}; watch closing conditions, antitrust/review risk, and capital-allocation read-through.`;
  }
  return `${timingPhrase}; ${eventTypeLabel(event.type)} item with ${impactWord(event.impact)} for ${event.company}.`;
}

export function deriveCatalystItems(events: BiopharmaEvent[], nowMs = Date.now()): CatalystItem[] {
  return events
    .filter(isCatalystCandidate)
    .map((event) => {
      const text = textFor(event);
      const category = categoryFor(event);
      const timing = extractCatalystTiming(text, nowMs);
      const urgency = urgencyFor(timing, nowMs);
      const priority = priorityFor(category, text, timing, event);
      const base = {
        id: `${event.id}:catalyst`,
        event,
        category,
        timing,
        urgency,
        priority,
        label: labelFor(category),
        evidence: event.facts[0] ?? event.headline,
      };
      return { ...base, insight: insightFor(base) };
    })
    .sort((a, b) => {
      const at = a.timing.startMs ?? Number.MAX_SAFE_INTEGER;
      const bt = b.timing.startMs ?? Number.MAX_SAFE_INTEGER;
      if (at !== bt) return at - bt;
      const prio = { high: 0, medium: 1, low: 2 } as const;
      if (prio[a.priority] !== prio[b.priority]) return prio[a.priority] - prio[b.priority];
      return b.event.source.datetime - a.event.source.datetime;
    });
}

export function catalystStats(items: CatalystItem[]): CatalystStats {
  return {
    total: items.length,
    next30: items.filter((i) => i.urgency === "next-30d").length,
    next90: items.filter((i) => i.urgency === "next-90d").length,
    highPriority: items.filter((i) => i.priority === "high").length,
    timingTba: items.filter((i) => i.urgency === "timing-tba").length,
  };
}
