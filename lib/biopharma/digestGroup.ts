import type { MaterialChange, MaterialChangeKind } from "./trialDiff";
import { fieldLabel, deltaText, severityRank } from "../../components/biopharma/trialChange/changeFormat";
import type { UniverseChange } from "../../components/biopharma/trialChange/changeFormat";

/**
 * Pure grouping for the weekly biopharma digest. Turns a flat list of last-7-day
 * high+medium universe changes into a sponsor → change list structure with
 * counts, reusing the feed's exact display formatters (fieldLabel/deltaText/
 * severityRank). No I/O, no dates, no editorial: it states the delta and groups
 * it, nothing more. The caller supplies the already-windowed, already-active-
 * filtered changes (see digestData.ts); this file never fetches or interprets.
 */

/** Coarse change bucket for the digest summary + within-sponsor labeling. */
export type DigestKind = "status" | "enrollment" | "date" | "phase" | "arm" | "results";

const KIND_LABEL: Record<DigestKind, string> = {
  status: "Status",
  enrollment: "Enrollment",
  date: "Date shift",
  phase: "Phase",
  arm: "Arm",
  results: "Results",
};

/** Stable summary order (most-common signal first). */
const KIND_ORDER: DigestKind[] = ["status", "enrollment", "date", "phase", "arm", "results"];

/** Map a raw MaterialChangeKind onto a coarse digest bucket. The three date
 * kinds (shift / type-flip / precision) collapse to one "Date shift" bucket. */
export function digestKind(kind: MaterialChangeKind): DigestKind {
  switch (kind) {
    case "status":
      return "status";
    case "enrollment":
      return "enrollment";
    case "date_shift":
    case "date_type_flip":
    case "precision_increase":
      return "date";
    case "phase":
      return "phase";
    case "arm":
      return "arm";
    case "results_posted":
      return "results";
  }
}

export interface DigestRow {
  nctId: string;
  kind: DigestKind;
  /** Feed label for the changed field, e.g. "Status", "Enrollment". */
  fieldLabel: string;
  /** Factual delta, e.g. "RECRUITING → COMPLETED" (no interpretation). */
  delta: string;
  severity: MaterialChange["severity"];
  detectedAt: string;
  symbols: string[];
  /** Public ClinicalTrials.gov source for the trial. */
  sourceUrl: string;
}

export interface DigestSponsorGroup {
  /** Grouping key (lead ticker, else sponsor name, else the unmapped bucket). */
  key: string;
  /** Human heading: sponsor name if known, else lead ticker, else fallback. */
  label: string;
  /** Lead-sponsor name for the group when banked, else null. */
  sponsor: string | null;
  /** Distinct covered tickers across the group (may be empty). */
  symbols: string[];
  rows: DigestRow[];
  count: number;
  highCount: number;
  kindCounts: Partial<Record<DigestKind, number>>;
}

export interface DigestData {
  groups: DigestSponsorGroup[];
  totalChanges: number;
  sponsorCount: number;
  /** Whole-digest count per bucket (all six keys present, zero-filled). */
  kindTotals: Record<DigestKind, number>;
}

const UNMAPPED_KEY = "__unmapped__";
const UNMAPPED_LABEL = "Unmapped trials";

function ctgovUrl(nctId: string): string {
  return `https://clinicaltrials.gov/study/${nctId}`;
}

/** Group key: cover the trial by its lead ticker when known (so all of a
 * company's trials group together regardless of sponsor-name banking), else the
 * lead-sponsor name, else a single honest "unmapped" bucket. */
function groupKeyOf(c: UniverseChange): string {
  if (c.symbols.length) return `t:${c.symbols[0].toUpperCase()}`;
  const s = c.sponsor?.trim();
  if (s) return `s:${s.toLowerCase()}`;
  return UNMAPPED_KEY;
}

/**
 * Group the digest changes by sponsor/issuer. Groups are ordered by materiality
 * (high-severity count, then total count, then label) — a factual volume/severity
 * sort, not a judgment. Rows within a group are severity-desc then newest-first.
 */
export function groupDigest(changes: UniverseChange[]): DigestData {
  const kindTotals: Record<DigestKind, number> = {
    status: 0,
    enrollment: 0,
    date: 0,
    phase: 0,
    arm: 0,
    results: 0,
  };
  const byKey = new Map<string, DigestSponsorGroup>();

  for (const c of changes) {
    const key = groupKeyOf(c);
    const kind = digestKind(c.kind);
    kindTotals[kind]++;

    let g = byKey.get(key);
    if (!g) {
      g = { key, label: "", sponsor: null, symbols: [], rows: [], count: 0, highCount: 0, kindCounts: {} };
      byKey.set(key, g);
    }
    // First banked sponsor name for the group wins; collect distinct tickers.
    if (!g.sponsor && c.sponsor?.trim()) g.sponsor = c.sponsor.trim();
    for (const s of c.symbols) if (!g.symbols.includes(s)) g.symbols.push(s);

    g.rows.push({
      nctId: c.nctId,
      kind,
      fieldLabel: fieldLabel(c),
      delta: deltaText(c),
      severity: c.severity,
      detectedAt: c.detectedAt,
      symbols: c.symbols,
      sourceUrl: ctgovUrl(c.nctId),
    });
    g.count++;
    if (c.severity === "high") g.highCount++;
    g.kindCounts[kind] = (g.kindCounts[kind] ?? 0) + 1;
  }

  const groups = [...byKey.values()];
  for (const g of groups) {
    g.label = g.sponsor ?? g.symbols[0] ?? (g.key === UNMAPPED_KEY ? UNMAPPED_LABEL : g.key);
    g.rows.sort(
      (a, b) =>
        severityRank(b.severity) - severityRank(a.severity) ||
        (a.detectedAt < b.detectedAt ? 1 : a.detectedAt > b.detectedAt ? -1 : 0),
    );
  }
  // Unmapped bucket always sinks to the bottom; otherwise most-material first.
  groups.sort((a, b) => {
    if (a.key === UNMAPPED_KEY) return 1;
    if (b.key === UNMAPPED_KEY) return -1;
    return b.highCount - a.highCount || b.count - a.count || a.label.localeCompare(b.label);
  });

  return {
    groups,
    totalChanges: changes.length,
    sponsorCount: groups.length,
    kindTotals,
  };
}

/** Ordered, non-zero bucket summary for the OG card / header, e.g.
 * [{label:"Status",count:5}, {label:"Enrollment",count:4}]. */
export function summarizeKinds(kindTotals: Record<DigestKind, number>): { label: string; count: number }[] {
  return KIND_ORDER.filter((k) => kindTotals[k] > 0).map((k) => ({ label: KIND_LABEL[k], count: kindTotals[k] }));
}

const SHARE_MAX_GROUPS = 8;
const SHARE_MAX_ROWS = 3;
const plural = (n: number) => (n === 1 ? "" : "s");

/**
 * Factual, source-tagged, sponsor-grouped share block for X/threads. States the
 * delta only; caps length with honest "+N more" markers and points back to the
 * full digest. `rangeLabel` (e.g. "Jun 27–Jul 4") is supplied by the caller so
 * this stays date-free and pure.
 */
export function buildShareText(data: DigestData, rangeLabel: string): string {
  if (data.totalChanges === 0) {
    return `Biopharma weekly digest — ${rangeLabel}\nNo material trial changes in the past 7 days.\nmooboard.xyz/digest`;
  }
  const lines: string[] = [];
  lines.push(`Biopharma weekly digest — ${rangeLabel}`);
  lines.push(`${data.totalChanges} material trial change${plural(data.totalChanges)} · ${data.sponsorCount} sponsor${plural(data.sponsorCount)}`);
  lines.push("");

  for (const g of data.groups.slice(0, SHARE_MAX_GROUPS)) {
    // Ticker tag only when the heading is a sponsor NAME (else it's already the
    // ticker — no "REGN (REGN)").
    const tag = g.sponsor && g.symbols.length ? ` (${g.symbols.slice(0, 2).join(", ")})` : "";
    lines.push(`${g.label}${tag} — ${g.count} change${plural(g.count)}`);
    for (const r of g.rows.slice(0, SHARE_MAX_ROWS)) {
      lines.push(`· ${r.fieldLabel} ${r.delta} [${r.nctId}]`);
    }
    const shownRows = Math.min(g.rows.length, SHARE_MAX_ROWS);
    if (g.count > shownRows) lines.push(`· +${g.count - shownRows} more`);
    lines.push("");
  }

  const extraGroups = data.groups.length - SHARE_MAX_GROUPS;
  if (extraGroups > 0) lines.push(`+${extraGroups} more sponsor${plural(extraGroups)} at mooboard.xyz/digest`);
  lines.push("Source: ClinicalTrials.gov · mooboard.xyz/digest");
  return lines.join("\n").trim();
}
