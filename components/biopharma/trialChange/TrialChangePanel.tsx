"use client";

import { useState } from "react";
import { usePinnedTrials } from "./usePinnedTrials";
import { useTrialChangeDetection } from "./useTrialChangeDetection";
import { useTrialChanges } from "./useTrialChanges";
import { TrialChangeFeed } from "./TrialChangeFeed";

/**
 * Detect-on-view + surface for pinned trials. Lives inside SnapshotStoreProvider.
 * Runs the change-detector when the biopharma layer loads the pinned set, then
 * shows a collapsible "What changed" feed with a count. Hidden entirely when
 * nothing is pinned (nothing to watch yet).
 */
export function TrialChangePanel() {
  const pins = usePinnedTrials();
  const { detecting, ranAt } = useTrialChangeDetection(pins);
  const { changes } = useTrialChanges({ nctIds: pins }, ranAt);
  const [open, setOpen] = useState(false);

  if (pins.length === 0) return null;

  // Low signals are quiet by design — only high/medium count toward the badge.
  const material = changes.filter((c) => c.severity !== "low");
  const high = material.some((c) => c.severity === "high");

  return (
    <div className="border-b border-border bg-panel/40">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-4 py-2 text-left hover:bg-panel-2/40"
      >
        <span className="text-[10px] font-semibold uppercase tracking-wider text-text-faint">Trial changes</span>
        {material.length > 0 && (
          <span
            className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-px text-[9px] font-semibold ${
              high ? "border-accent-3/50 text-accent-3" : "border-accent-2/50 text-accent-2"
            }`}
          >
            ▲ {material.length}
          </span>
        )}
        {detecting && <span className="text-[10px] text-text-faint">checking…</span>}
        <span className="ml-auto text-[10px] text-text-faint">{pins.length} pinned</span>
        <span aria-hidden className="text-text-faint">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="max-h-72 overflow-y-auto border-t border-border/60">
          <TrialChangeFeed nctIds={pins} refreshKey={ranAt} />
        </div>
      )}
    </div>
  );
}
