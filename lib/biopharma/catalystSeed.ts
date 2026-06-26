import type {
  CatalystCalendarEventType,
  CatalystCalendarPriority,
  CatalystCalendarRow,
  CatalystCalendarSourceLane,
  CatalystCalendarStatus,
} from "./catalystCalendarTypes";

/**
 * Curated, source-linked catalyst rows for the covered universe.
 *
 * INTEGRITY RULE — read before adding a row:
 *  - Every entry MUST carry a real, official `sourceUrl` (FDA AdCom calendar,
 *    a company IR/PR PDUFA disclosure, an SEC filing, a conference program,
 *    etc.) and `verifiedISO`, the date a human transcribed it from that page.
 *  - Dates are NEVER inferred, estimated, or recalled from memory — only
 *    transcribed from the cited official page. If a date cannot be verified
 *    against an official source, it does not belong here.
 *
 * This lane is how genuine PDUFA / AdCom / regulatory-decision / conference
 * dates enter the calendar. The automated ClinicalTrials.gov lane (registry
 * primary-completion watch) stays separate; the two are merged at load time.
 *
 * Stale rows (event date already in the past, with a small grace window) are
 * dropped by `seedRows`, so this file can be pruned lazily.
 */
export interface CatalystSeed {
  symbol: string;
  company: string;
  asset: string | null;
  indication: string | null;
  phase: string | null;
  eventType: CatalystCalendarEventType;
  eventLabel: string;
  /** Event date as ISO `yyyy-mm-dd`, or `yyyy-mm` for month-level windows. */
  dateISO: string;
  /** Optional human window label when timing is a range/quarter (e.g. "1H 2026"). */
  windowLabel?: string;
  priority: CatalystCalendarPriority;
  sourceLane: CatalystCalendarSourceLane;
  sourceStatus: CatalystCalendarStatus;
  sourceName: string;
  sourceUrl: string;
  /** ISO date a human verified this row against `sourceUrl`. */
  verifiedISO: string;
  evidence: string;
  watchNext: string;
}

/**
 * Verified curated rows. Empty until dates are transcribed from official
 * sources — see the INTEGRITY RULE above. An empty seed is a no-op: the
 * calendar simply shows the automated ClinicalTrials.gov lane only.
 */
export const CATALYST_SEED: CatalystSeed[] = [];

const GRACE_MS = 86400_000; // keep an event visible until ~1 day after it passes

function parseSeedDate(raw: string): number | null {
  const iso = raw.length === 7 ? `${raw}-01T00:00:00Z` : `${raw}T00:00:00Z`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function seedTimingLabel(raw: string, windowLabel?: string): string {
  if (windowLabel) return windowLabel;
  const ms = parseSeedDate(raw);
  if (ms == null) return raw;
  const monthOnly = raw.length === 7;
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: monthOnly ? undefined : "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(ms));
}

/**
 * Maps the curated seed to `CatalystCalendarRow`s, dropping any whose event
 * date is already in the past (beyond a 1-day grace). Pure — `nowMs` is
 * injectable for tests.
 */
export function seedRows(nowMs = Date.now(), seed: CatalystSeed[] = CATALYST_SEED): CatalystCalendarRow[] {
  const rows: CatalystCalendarRow[] = [];
  for (const s of seed) {
    const startMs = parseSeedDate(s.dateISO);
    if (startMs == null) continue;
    if (startMs < nowMs - GRACE_MS) continue;
    const verifiedMs = Date.parse(`${s.verifiedISO}T00:00:00Z`);
    rows.push({
      id: `seed:${s.symbol}:${s.eventType}:${s.dateISO}`,
      symbol: s.symbol,
      company: s.company,
      asset: s.asset,
      indication: s.indication,
      phase: s.phase,
      eventType: s.eventType,
      eventLabel: s.eventLabel,
      timingLabel: seedTimingLabel(s.dateISO, s.windowLabel),
      timingStartMs: startMs,
      timingEndMs: startMs,
      priority: s.priority,
      sourceLane: s.sourceLane,
      sourceStatus: s.sourceStatus,
      sourceName: s.sourceName,
      sourceUrl: s.sourceUrl,
      lastVerified: Number.isFinite(verifiedMs) ? verifiedMs : nowMs,
      evidence: s.evidence,
      watchNext: s.watchNext,
    });
  }
  return rows;
}

/** Source lanes that the curated seed currently feeds (for lane-status wiring). */
export function seededLanes(rows: CatalystCalendarRow[]): Set<CatalystCalendarSourceLane> {
  return new Set(rows.map((r) => r.sourceLane));
}
