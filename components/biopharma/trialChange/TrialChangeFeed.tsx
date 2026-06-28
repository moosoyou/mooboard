"use client";

import type { MaterialChange } from "@/lib/biopharma/trialDiff";
import { useTrialChanges } from "./useTrialChanges";

const FIELD_LABEL: Record<string, string> = {
  overallStatus: "Status",
  primaryCompletion: "Primary completion",
  enrollment: "Enrollment",
  phases: "Phase",
  arms: "Arm",
  results: "Results",
};

const SEV_DOT: Record<MaterialChange["severity"], string> = {
  high: "bg-accent-3",
  medium: "bg-accent-2",
  low: "bg-text-faint",
};

function ago(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "just now";
  const m = Math.floor(ms / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/** Factual delta string — state what moved, nothing interpretive. */
function deltaText(c: MaterialChange): string {
  if (c.kind === "arm") {
    return c.next != null ? `added · ${c.next}` : `removed · ${c.prev}`;
  }
  if (c.kind === "results_posted") {
    return `first posted${c.next && c.next !== "posted" ? ` · ${c.next}` : ""}`;
  }
  const arrow = `${c.prev ?? "—"} → ${c.next ?? "—"}`;
  if (c.kind === "date_shift") {
    return `${arrow}${c.magnitudeDays != null ? ` · ${c.magnitudeDays}d ${c.direction}` : ""}`;
  }
  if (c.kind === "enrollment") {
    return `${arrow}${c.direction ? ` · ${c.direction}` : ""}`;
  }
  return arrow; // status, date_type_flip, phase
}

/**
 * "What changed" feed for pinned trials. Reads from the SnapshotStore via the
 * interface only — states the delta (field, prev→next, direction, severity,
 * when) with a CT.gov source link. No interpretation, no buy/sell framing.
 */
export function TrialChangeFeed({
  nctIds,
  refreshKey,
  limit = 30,
}: {
  nctIds: string[];
  refreshKey?: number;
  limit?: number;
}) {
  const { changes, loading } = useTrialChanges({ nctIds }, refreshKey);

  if (loading && changes.length === 0) {
    return <div className="px-3 py-6 text-center text-[11px] text-text-faint">Checking pinned trials for changes…</div>;
  }
  if (changes.length === 0) {
    return (
      <div className="px-3 py-6 text-center text-[11px] text-text-faint">
        No tracked changes yet. Pin a trial to watch it; material registry changes will appear here.
      </div>
    );
  }

  return (
    <ul className="divide-y divide-border/40">
      {changes.slice(0, limit).map((c, i) => (
        <li key={`${c.nctId}-${c.field}-${c.detectedAt}-${i}`} className="flex items-start gap-2 px-3 py-2 text-[11px]">
          <span aria-hidden className={`mt-1 size-1.5 shrink-0 rounded-full ${SEV_DOT[c.severity]}`} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-1.5">
              <span className="font-semibold text-text">{FIELD_LABEL[c.field] ?? c.field}</span>
              <span className="text-text-dim">{deltaText(c)}</span>
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-text-faint">
              <a
                href={`https://clinicaltrials.gov/study/${c.nctId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-accent-2 hover:underline"
              >
                {c.nctId} ↗
              </a>
              <span>·</span>
              <span className="uppercase tracking-wider">{c.severity}</span>
              <span>·</span>
              <span>{ago(c.detectedAt)}</span>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
