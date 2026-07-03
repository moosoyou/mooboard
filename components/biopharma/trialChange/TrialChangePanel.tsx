"use client";

import { useEffect, useState } from "react";
import { usePinnedTrials } from "./usePinnedTrials";
import { useTrialChangeDetection } from "./useTrialChangeDetection";
import { useMergedPinnedChanges } from "./usePinnedTrialChanges";
import { TrialChangeFeed } from "./TrialChangeFeed";

/**
 * Detect-on-view + surface for pinned trials. Lives under the hoisted
 * SnapshotStoreProvider. Runs the change-detector when the biopharma layer loads
 * the pinned set (auto), then shows a collapsible "What changed" feed with a
 * count. A manual Recheck forces a fresh pass on demand, so a board left open
 * isn't stuck on the mount-time check. Hidden entirely when nothing is pinned.
 */
export function TrialChangePanel() {
  const { pins } = usePinnedTrials();
  const { detecting, ranAt, recheck } = useTrialChangeDetection(pins);
  // Count reflects the local feed merged with the Supabase-banked backfill.
  const { changes } = useMergedPinnedChanges(pins, ranAt);
  const [open, setOpen] = useState(false);

  // Auto-expand when arriving from the home cockpit's "open changes" link.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("changes") === "open") setOpen(true);
  }, []);

  if (pins.length === 0) return null;

  // Low signals are quiet by design — only high/medium count toward the badge.
  const material = changes.filter((c) => c.severity !== "low");
  const high = material.some((c) => c.severity === "high");

  return (
    <div className="border-b border-border bg-panel/40">
      <div className="flex w-full items-center gap-2 px-4 py-2">
        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex flex-1 items-center gap-2 text-left hover:opacity-90"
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
        </button>
        <button
          onClick={recheck}
          disabled={detecting}
          title="Check pinned trials for changes now"
          className="shrink-0 rounded border border-border px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-text-faint hover:border-border-strong hover:text-text-dim disabled:opacity-50"
        >
          {detecting ? "Checking…" : "↻ Recheck"}
        </button>
        <button
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? "Collapse trial changes" : "Expand trial changes"}
          className="shrink-0 text-text-faint hover:text-text-dim"
        >
          {open ? "▲" : "▼"}
        </button>
      </div>
      {open && (
        <div className="max-h-72 overflow-y-auto border-t border-border/60">
          <TrialChangeFeed nctIds={pins} refreshKey={ranAt} />
        </div>
      )}
    </div>
  );
}
