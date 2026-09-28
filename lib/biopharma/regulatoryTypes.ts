/**
 * Regulatory tracker types — shared between the pure classifier, the server
 * ingest/store, the read routes, and the client UI. No I/O, no server-only
 * imports: this module is the client-safe contract.
 */

export type RegulatoryAgency = "FDA" | "EMA";

export type RegulatoryActionType =
  | "new-approval" // ORIG + AP (NDA/BLA), or FDA-press "approves" headline
  | "label-expansion" // efficacy supplement, or press "new indication" headline
  | "first-generic" // press "first generic" headline (openFDA ANDAs are skipped)
  | "safety-action" // press warn/recall/withdraw headline
  | "chmp-opinion" // EMA item with a named-medicine opinion
  | "committee-highlight"; // EMA CHMP/PRAC meeting highlights (no named action)

export type RegulatorySeverity = "high" | "medium" | "low";

/** Deterministic classification input from one openFDA drugsfda submission. */
export interface OpenFdaSubmissionInput {
  applicationNumber: string; // e.g. "NDA218141", "ANDA090121" (type is the prefix)
  submissionType: string | null; // "ORIG" | "SUPPL" | ...
  submissionNumber: string | null;
  submissionStatus: string | null; // "AP" approved | "TA" tentative | ...
  submissionStatusDate: string | null; // yyyymmdd
  reviewPriority: string | null; // "PRIORITY" | "STANDARD" | ...
  submissionClassCode: string | null; // "TYPE 1" | "LABELING" | ...
  submissionClassCodeDescription: string | null; // "Type 1 - New Molecular Entity"
}

/** Deterministic classification input from one FDA-press / EMA-news RSS item. */
export interface RssClassifyInput {
  agency: RegulatoryAgency;
  title: string;
  description: string | null;
}

export interface RegulatoryEvent {
  naturalKey: string;
  agency: RegulatoryAgency;
  actionType: RegulatoryActionType;
  severity: RegulatorySeverity;
  /** Brand name when the source names one; null → UI falls back to the title. */
  drugName: string | null;
  genericName: string | null;
  /** Sponsor/company when the source carries one; null → shown without a chip. */
  sponsor: string | null;
  /** Covered-universe ticker when the sponsor resolves; null = no guessing. */
  ticker: string | null;
  /** Source-derived headline/label, always present — the honest display text. */
  label: string;
  indicationText: string | null;
  /** ISO yyyy-mm-dd decision date. */
  decisionDate: string;
  sourceName: string;
  sourceUrl: string | null;
}

/** Per-source ingestion run status, surfaced by the meta route for freshness. */
export interface RegulatoryRunMeta {
  source: string;
  ranAt: string;
  status: "ok" | "error";
  fetched: number;
  new: number;
  error: string | null;
}

export interface RegulatoryResponse {
  /** Newest first (decision_date desc, natural_key asc), at most the window's
   * server cap — see `regulatoryWindow.ts`. */
  events: RegulatoryEvent[];
  /** True only when the window holds more rows than were served: `events` is
   * then the most recent slice, and the UI must say so. */
  truncated: boolean;
  /** Exact number of banked rows in the window before the cap; null when the
   * store couldn't report one. */
  total: number | null;
}

export interface RegulatoryMetaResponse {
  sources: RegulatoryRunMeta[];
}
