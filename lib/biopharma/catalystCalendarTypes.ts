export type CatalystCalendarMode = "public-data" | "demo";
export type CatalystCalendarPriority = "high" | "medium" | "low";
export type CatalystCalendarSourceLane =
  | "clinicaltrials"
  | "company-ir"
  | "fda-ema-sec"
  | "congress"
  | "news-discovery";
export type CatalystCalendarStatus = "calendar-grade" | "timing-to-verify" | "official-verify";
export type CatalystCalendarEventType =
  | "pdufa"
  | "adcom"
  | "regulatory-decision"
  | "clinical-readout"
  | "conference"
  | "deal-close";

export interface CatalystCalendarRow {
  id: string;
  symbol: string;
  company: string;
  asset: string | null;
  indication: string | null;
  phase: string | null;
  eventType: CatalystCalendarEventType;
  eventLabel: string;
  timingLabel: string;
  timingStartMs: number | null;
  timingEndMs: number | null;
  priority: CatalystCalendarPriority;
  sourceLane: CatalystCalendarSourceLane;
  sourceStatus: CatalystCalendarStatus;
  sourceName: string;
  sourceUrl: string;
  lastVerified: number;
  evidence: string;
  watchNext: string;
}

export interface CatalystCalendarStats {
  total: number;
  next30: number;
  next90: number;
  highPriority: number;
  calendarGrade: number;
  timingToVerify: number;
  officialVerify: number;
}

export interface CatalystSourceLaneStatus {
  id: CatalystCalendarSourceLane;
  label: string;
  status: "active" | "planned" | "discovery-only";
  rows: number;
  cadence: string;
  note: string;
}

export interface CatalystCalendarResponse {
  rows: CatalystCalendarRow[];
  stats: CatalystCalendarStats;
  lanes: CatalystSourceLaneStatus[];
  mode: CatalystCalendarMode;
  /** True when rows were resolved from the user's watchlist; false when we fell
   * back to the featured large-cap set (empty/non-biopharma watchlist). */
  personalized: boolean;
  /** How many watchlist symbols resolved to at least one catalyst (pre display
   * cap, so it never under-counts). */
  coveredSymbols: number;
  /** The symbols that resolved to at least one catalyst — lets the UI mark
   * tracked names with/without catalysts independent of the row display cap. */
  covered: string[];
  updatedAt: number;
  window: string;
}
