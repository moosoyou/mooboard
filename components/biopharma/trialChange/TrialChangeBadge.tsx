"use client";

import { useTrialChanges } from "./useTrialChanges";

/**
 * Count badge for pinned trials — number of tracked material changes for one NCT
 * (or all pinned, if no nctId). Reads via the SnapshotStore interface only.
 * Renders nothing when there are no changes (no empty noise).
 */
export function TrialChangeBadge({
  nctId,
  refreshKey,
  className = "",
}: {
  nctId?: string;
  refreshKey?: number;
  className?: string;
}) {
  const { changes } = useTrialChanges(nctId ? { nctIds: [nctId] } : {}, refreshKey);
  // Low signals (e.g. a precision narrowing) are quiet by design: they appear in
  // the feed but never escalate the badge — only high/medium count toward emphasis.
  const material = changes.filter((c) => c.severity !== "low");
  if (material.length === 0) return null;
  const high = material.some((c) => c.severity === "high");
  return (
    <span
      title={`${material.length} material change${material.length === 1 ? "" : "s"}`}
      className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-px text-[9px] font-semibold ${
        high ? "border-accent-3/50 text-accent-3" : "border-accent-2/50 text-accent-2"
      } ${className}`}
    >
      ▲ {material.length}
    </span>
  );
}
