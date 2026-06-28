import type { TrialSnapshot } from "./trialSnapshot";

/**
 * Material change detection for ClinicalTrials.gov records. Pure: given two
 * snapshots it returns the list of material field changes. No I/O, no storage —
 * a server-backed store can sit in front of this with zero changes here.
 *
 * Calibration discipline (kept strict — see severity tiers below):
 *  - A type flip Estimated→Actual is material even if the date value is unchanged.
 *  - Direction is never collapsed: "earlier" vs "later", "up" vs "down" are
 *    distinct outputs.
 *  - Admin-only updates (lastUpdatePostDate advanced, no watched field moved)
 *    and sub-threshold wobble (date < 30d, enrollment < 10%) emit nothing.
 */

export type MaterialChangeKind =
  | "status"
  | "date_shift"
  | "date_type_flip"
  | "precision_increase"
  | "enrollment"
  | "arm"
  | "results_posted"
  | "phase";

export interface MaterialChange {
  nctId: string;
  field: string;
  kind: MaterialChangeKind;
  prev: string | number | null;
  next: string | number | null;
  direction?: "earlier" | "later" | "up" | "down";
  magnitudeDays?: number;
  severity: "high" | "medium" | "low";
  detectedAt: string;
}

/** Statuses that halt a trial — always high; carry whyStopped into the change. */
const STOPPED = new Set(["TERMINATED", "SUSPENDED", "WITHDRAWN"]);
/** Movement toward a readout/conclusion — medium. Recruiting/enrolling
 * transitions aren't catalyst-relevant here, so they fall to the low branch. */
const ADVANCED = new Set(["COMPLETED", "ACTIVE_NOT_RECRUITING"]);

const DATE_SHIFT_MIN_DAYS = 30;
const ENROLLMENT_MIN_PCT = 10;

/**
 * Parse a CT.gov date to a UTC epoch-ms anchor across all three real precisions:
 * "YYYY" → Jan 1, "YYYY-MM" → 1st of month, "YYYY-MM-DD" → that day. Always UTC
 * (never timezone-dependent); returns null for unparseable input.
 */
export function parseDateMs(d: string | undefined | null): number | null {
  if (!d) return null;
  const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(d.trim());
  if (m) return Date.UTC(Number(m[1]), m[2] ? Number(m[2]) - 1 : 0, m[3] ? Number(m[3]) : 1);
  const t = Date.parse(d);
  return Number.isNaN(t) ? null : t;
}
function dayDiff(aMs: number, bMs: number): number {
  return Math.round(Math.abs(aMs - bMs) / 86_400_000);
}

/** Date precision rank: 1 = year (YYYY), 2 = month (YYYY-MM), 3 = day (YYYY-MM-DD). */
function datePrecision(d: string): number {
  return d.split("-").length;
}
/** True when `fine` falls within the calendar span `coarse` represents
 * (e.g. "2026-06" is inside "2026"; "2026-04-14" is inside "2026-04"). */
function finerWithinCoarser(coarse: string, fine: string): boolean {
  return fine === coarse || fine.startsWith(`${coarse}-`);
}

export function diffTrial(prev: TrialSnapshot, next: TrialSnapshot): MaterialChange[] {
  const out: MaterialChange[] = [];
  const detectedAt = next.capturedAt;
  const emit = (c: Omit<MaterialChange, "nctId" | "detectedAt">) =>
    out.push({ nctId: next.nctId, detectedAt, ...c });

  // ── Status ──────────────────────────────────────────────────────────────
  if (prev.overallStatus !== next.overallStatus) {
    if (STOPPED.has(next.overallStatus)) {
      emit({
        field: "overallStatus",
        kind: "status",
        severity: "high",
        prev: prev.overallStatus || null,
        next: next.whyStopped ? `${next.overallStatus} — ${next.whyStopped}` : next.overallStatus,
      });
    } else if (ADVANCED.has(next.overallStatus)) {
      emit({ field: "overallStatus", kind: "status", severity: "medium", prev: prev.overallStatus || null, next: next.overallStatus });
    } else {
      emit({ field: "overallStatus", kind: "status", severity: "low", prev: prev.overallStatus || null, next: next.overallStatus });
    }
  }

  // ── Phase (any change = high) ─────────────────────────────────────────────
  const prevPhase = prev.phases.join(", ");
  const nextPhase = next.phases.join(", ");
  if (prevPhase !== nextPhase) {
    emit({ field: "phases", kind: "phase", severity: "high", prev: prevPhase || null, next: nextPhase || null });
  }

  // Deliberate non-watches (documented intent — no behavior emitted for these):
  //  (a) the overall `completion` date is intentionally NOT diffed — only
  //      primaryCompletion is catalyst-relevant.
  //  (b) an Actual→Estimated date regression (a settled date un-settling — rare,
  //      correction-only) currently emits nothing; accepted for now.

  // ── Primary completion ────────────────────────────────────────────────────
  // A type flip Estimated→Actual is high and takes precedence; it's material
  // even when the date value didn't change. Otherwise, an estimated date that
  // shifts ≥30d is a medium, with distinct earlier/later direction.
  const pPrev = prev.primaryCompletion;
  const pNext = next.primaryCompletion;
  if (pPrev.type === "Estimated" && pNext.type === "Actual") {
    emit({
      field: "primaryCompletion",
      kind: "date_type_flip",
      severity: "high",
      prev: `${pPrev.date} · Estimated`,
      next: `${pNext.date} · Actual`,
    });
  } else if (pPrev.type === "Estimated" && pNext.type === "Estimated" && pPrev.date !== pNext.date) {
    const prevPrec = datePrecision(pPrev.date);
    const nextPrec = datePrecision(pNext.date);
    const coarse = prevPrec <= nextPrec ? pPrev.date : pNext.date;
    const fine = prevPrec <= nextPrec ? pNext.date : pPrev.date;
    if (prevPrec !== nextPrec && finerWithinCoarser(coarse, fine)) {
      // Same period, just a narrower public estimate — a precision change, not a
      // schedule shift. A sponsor narrowing the estimate within the same period
      // (e.g. 2026 → 2026-06) is a soft timeline-firming signal that precedes the
      // Estimated→Actual flip — worth capturing, but LOW so it never escalates the
      // badge or demands attention. (Widening within the same span emits nothing.)
      if (nextPrec > prevPrec) {
        emit({ field: "primaryCompletion", kind: "precision_increase", severity: "low", prev: pPrev.date, next: pNext.date });
      }
    } else {
      // Genuinely different periods (e.g. 2026 → 2027, 2026-04 → 2026-09) — the
      // existing medium date_shift, with distinct earlier/later + magnitude.
      const a = parseDateMs(pPrev.date);
      const b = parseDateMs(pNext.date);
      if (a != null && b != null) {
        const magnitudeDays = dayDiff(a, b);
        if (magnitudeDays >= DATE_SHIFT_MIN_DAYS) {
          emit({
            field: "primaryCompletion",
            kind: "date_shift",
            severity: "medium",
            prev: pPrev.date,
            next: pNext.date,
            direction: b > a ? "later" : "earlier",
            magnitudeDays,
          });
        }
        // sub-threshold wobble → no emit (noise)
      }
    }
  }

  // ── Enrollment (≥10% move, or an estimate becoming actual = crossing target) ─
  if (prev.enrollment.count !== next.enrollment.count) {
    const a = prev.enrollment.count;
    const b = next.enrollment.count;
    const pct = a > 0 ? (Math.abs(b - a) / a) * 100 : b > 0 ? Infinity : 0;
    const crossingTarget = prev.enrollment.type === "Estimated" && next.enrollment.type === "Actual";
    if (pct >= ENROLLMENT_MIN_PCT || crossingTarget) {
      emit({ field: "enrollment", kind: "enrollment", severity: "medium", prev: a, next: b, direction: b > a ? "up" : "down" });
    }
    // sub-10% same-type drift → no emit (noise)
  }

  // ── Arms added / removed (medium) ─────────────────────────────────────────
  const prevArms = new Set(prev.arms);
  const nextArms = new Set(next.arms);
  for (const arm of next.arms) if (!prevArms.has(arm)) emit({ field: "arms", kind: "arm", severity: "medium", prev: null, next: arm });
  for (const arm of prev.arms) if (!nextArms.has(arm)) emit({ field: "arms", kind: "arm", severity: "medium", prev: arm, next: null });

  // ── Results first posted (high) ───────────────────────────────────────────
  // Collapse CT.gov's two signals (hasResults flag + resultsFirstPostedDate) into
  // a single "crossed into having results" transition, so a poll that populates
  // one field before the other can't emit twice across consecutive diffs.
  const hadResults = prev.hasResults || !!prev.resultsFirstPostedDate;
  const hasResultsNow = next.hasResults || !!next.resultsFirstPostedDate;
  if (!hadResults && hasResultsNow) {
    emit({ field: "results", kind: "results_posted", severity: "high", prev: null, next: next.resultsFirstPostedDate ?? "posted" });
  }

  return out;
}
