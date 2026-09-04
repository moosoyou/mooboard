import { PHASE_RANK, type PipelineData, type PipelinePhase } from "./pipelineStats";

/**
 * Pipeline diff — what changed in a company's registered programs between two
 * banked captures.
 *
 * The trial-change engine diffs individual registrations. This diffs one level
 * up: the asset × indication × phase matrix the Pipeline tab renders. A program
 * advancing to Phase 3, an asset quietly disappearing from the active registry,
 * a new indication opening — none of those is a single trial's field flipping,
 * and none of them was surfaced anywhere before this.
 *
 * Pure. Snapshots go in, changes come out; nothing here touches a store or a
 * network, so every rule below is unit-tested against fixed inputs.
 *
 * IDENTITY. A program is (assetKey, indication). The same pair with a different
 * phase is a phase move; a pair that exists on one side only is a program
 * appearing or disappearing; an assetKey with no programs left is an asset gone.
 * Trial ids are carried for provenance but are NOT part of identity — a sponsor
 * re-registering the same program under a new NCT is not a pipeline change.
 *
 * COLLAPSE GUARD. CT.gov answering with a fraction of yesterday's programs is
 * far more often a partial read than a company halving its pipeline overnight.
 * Diffing that would emit a wall of "asset gone" that is simply false. So a
 * capture retaining under COLLAPSE_RETENTION of the prior program count, on a
 * pipeline big enough for the ratio to mean something, is reported as
 * `collapsed` and yields no changes — the cron declines to bank it and the
 * prior capture stands. The same discipline as the ChEMBL snapshot floor.
 */

export interface ProgramRow {
  symbol: string;
  assetKey: string;
  asset: string;
  indication: string;
  phase: PipelinePhase;
  nctIds: string[];
}

export type PipelineChangeKind =
  | "asset_new"
  | "asset_gone"
  | "program_new"
  | "program_gone"
  | "phase_up"
  | "phase_down";

export type PipelineSeverity = "high" | "medium" | "low";

export interface PipelineChange {
  symbol: string;
  kind: PipelineChangeKind;
  assetKey: string;
  asset: string;
  /** Null for asset-level changes, which summarise every indication at once. */
  indication: string | null;
  prevPhase: PipelinePhase | null;
  nextPhase: PipelinePhase | null;
  severity: PipelineSeverity;
  /** Trial ids on the `next` side (or `prev` for a disappearance) — provenance. */
  nctIds: string[];
}

export interface PipelineDiffResult {
  changes: PipelineChange[];
  /** No prior capture — nothing to compare, and NOT the same as "no changes". */
  baseline: boolean;
  /** Prior existed but `next` retained too little of it to trust. */
  collapsed: boolean;
}

export const COLLAPSE_RETENTION = 0.5;
/** Below this many prior programs a 50% drop is one or two trials completing,
 *  not a failed read — so the guard only applies above it. */
export const COLLAPSE_MIN_PROGRAMS = 8;

const key = (r: { assetKey: string; indication: string }) =>
  `${r.assetKey} ${r.indication.toLowerCase().trim()}`;

/** Flatten a live PipelineData into bankable rows. */
export function flattenPipeline(symbol: string, data: PipelineData): ProgramRow[] {
  const out: ProgramRow[] = [];
  for (const a of data.assets) {
    for (const p of a.programs) {
      out.push({
        symbol,
        assetKey: a.assetKey,
        asset: a.asset,
        indication: p.indication,
        phase: p.phase,
        nctIds: p.trials.map((t) => t.nctId).sort(),
      });
    }
  }
  return out;
}

/**
 * Severity, and the reasoning behind it:
 *   asset appears / disappears        -> high   (a whole line of development)
 *   phase move crossing Phase 3       -> high   (the pivotal boundary)
 *   other phase move between 1/2/3    -> medium
 *   program appears / disappears      -> medium (an indication, asset unchanged)
 *   anything involving "Other"/Ph4    -> low    (registry housekeeping, mostly)
 */
function severityOf(
  kind: PipelineChangeKind,
  prev: PipelinePhase | null,
  next: PipelinePhase | null,
): PipelineSeverity {
  const touchesNoise =
    prev === "Other" || next === "Other" || prev === "Phase 4" || next === "Phase 4";
  if (kind === "asset_new" || kind === "asset_gone") return touchesNoise ? "medium" : "high";
  if (kind === "phase_up" || kind === "phase_down") {
    if (touchesNoise) return "low";
    return prev === "Phase 3" || next === "Phase 3" ? "high" : "medium";
  }
  return touchesNoise ? "low" : "medium";
}

/** Furthest-along phase across a set of programs, for asset-level changes. */
function topPhase(rows: ProgramRow[]): PipelinePhase | null {
  let best: PipelinePhase | null = null;
  for (const r of rows) if (best == null || PHASE_RANK[r.phase] > PHASE_RANK[best]) best = r.phase;
  return best;
}

function group(rows: ProgramRow[]): Map<string, ProgramRow[]> {
  const m = new Map<string, ProgramRow[]>();
  for (const r of rows) {
    const list = m.get(r.assetKey);
    if (list) list.push(r);
    else m.set(r.assetKey, [r]);
  }
  return m;
}

export function diffPipeline(
  symbol: string,
  prev: ProgramRow[] | null,
  next: ProgramRow[],
): PipelineDiffResult {
  if (prev == null) return { changes: [], baseline: true, collapsed: false };

  if (prev.length >= COLLAPSE_MIN_PROGRAMS && next.length < prev.length * COLLAPSE_RETENTION) {
    return { changes: [], baseline: false, collapsed: true };
  }

  const prevByKey = new Map(prev.map((r) => [key(r), r]));
  const nextByKey = new Map(next.map((r) => [key(r), r]));
  const prevAssets = group(prev);
  const nextAssets = group(next);

  const changes: PipelineChange[] = [];

  // Asset-level first: an asset appearing or vanishing wholesale is ONE change,
  // not one per indication — a reader wants "LY-1234 is gone", not five rows.
  for (const [assetKey, rows] of nextAssets) {
    if (prevAssets.has(assetKey)) continue;
    const nextPhase = topPhase(rows);
    changes.push({
      symbol,
      kind: "asset_new",
      assetKey,
      asset: rows[0].asset,
      indication: null,
      prevPhase: null,
      nextPhase,
      severity: severityOf("asset_new", null, nextPhase),
      nctIds: [...new Set(rows.flatMap((r) => r.nctIds))].sort(),
    });
  }
  for (const [assetKey, rows] of prevAssets) {
    if (nextAssets.has(assetKey)) continue;
    const prevPhase = topPhase(rows);
    changes.push({
      symbol,
      kind: "asset_gone",
      assetKey,
      asset: rows[0].asset,
      indication: null,
      prevPhase,
      nextPhase: null,
      severity: severityOf("asset_gone", prevPhase, null),
      nctIds: [...new Set(rows.flatMap((r) => r.nctIds))].sort(),
    });
  }

  // Program-level, only for assets present on BOTH sides.
  for (const [k, n] of nextByKey) {
    if (!prevAssets.has(n.assetKey)) continue;
    const p = prevByKey.get(k);
    if (!p) {
      changes.push({
        symbol,
        kind: "program_new",
        assetKey: n.assetKey,
        asset: n.asset,
        indication: n.indication,
        prevPhase: null,
        nextPhase: n.phase,
        severity: severityOf("program_new", null, n.phase),
        nctIds: n.nctIds,
      });
      continue;
    }
    if (p.phase !== n.phase) {
      const kind: PipelineChangeKind = PHASE_RANK[n.phase] > PHASE_RANK[p.phase] ? "phase_up" : "phase_down";
      changes.push({
        symbol,
        kind,
        assetKey: n.assetKey,
        asset: n.asset,
        indication: n.indication,
        prevPhase: p.phase,
        nextPhase: n.phase,
        severity: severityOf(kind, p.phase, n.phase),
        nctIds: n.nctIds,
      });
    }
  }
  for (const [k, p] of prevByKey) {
    if (!nextAssets.has(p.assetKey) || nextByKey.has(k)) continue;
    changes.push({
      symbol,
      kind: "program_gone",
      assetKey: p.assetKey,
      asset: p.asset,
      indication: p.indication,
      prevPhase: p.phase,
      nextPhase: null,
      severity: severityOf("program_gone", p.phase, null),
      nctIds: p.nctIds,
    });
  }

  const rank: Record<PipelineSeverity, number> = { high: 2, medium: 1, low: 0 };
  changes.sort(
    (a, b) =>
      rank[b.severity] - rank[a.severity] ||
      a.asset.localeCompare(b.asset) ||
      (a.indication ?? "").localeCompare(b.indication ?? ""),
  );
  return { changes, baseline: false, collapsed: false };
}

/** Human line for one change — factual, no interpretation. */
export function describePipelineChange(c: PipelineChange): string {
  switch (c.kind) {
    case "asset_new":
      return `${c.asset} entered the active pipeline${c.nextPhase ? ` (${c.nextPhase})` : ""}`;
    case "asset_gone":
      return `${c.asset} left the active pipeline${c.prevPhase ? ` (was ${c.prevPhase})` : ""}`;
    case "program_new":
      return `${c.asset} · new indication: ${c.indication}${c.nextPhase ? ` (${c.nextPhase})` : ""}`;
    case "program_gone":
      return `${c.asset} · ${c.indication} no longer active${c.prevPhase ? ` (was ${c.prevPhase})` : ""}`;
    case "phase_up":
    case "phase_down":
      return `${c.asset} · ${c.indication}: ${c.prevPhase} → ${c.nextPhase}`;
  }
}
