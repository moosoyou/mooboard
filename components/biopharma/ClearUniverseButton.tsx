"use client";

import { useEffect, useState } from "react";

/**
 * Clear the whole Biopharma universe in one go.
 *
 * "Clear watchlist" already existed — as a line inside the preset dropdown,
 * which nobody found, so the list was being emptied one ✕ at a time. This puts
 * the action where the chips are, on every surface that edits the list.
 *
 * Two-step on purpose: the first click arms it ("Clear 12 names?"), the second
 * confirms, and it disarms itself after a few seconds. A single-click wipe of a
 * curated list is exactly the kind of irreversible slip a stray tap should not
 * be able to cause; a modal would be heavier than the action deserves.
 */
const ARM_MS = 5000;

export function ClearUniverseButton({
  count,
  onClear,
  className,
}: {
  count: number;
  onClear: () => void;
  className?: string;
}) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), ARM_MS);
    return () => clearTimeout(t);
  }, [armed]);

  if (count === 0) return null;

  if (!armed) {
    return (
      <button
        type="button"
        onClick={() => setArmed(true)}
        title="Remove every name from your Biopharma universe"
        className={`rounded border border-border px-1.5 py-0.5 text-micro uppercase tracking-wider text-text-faint hover:border-border-strong hover:text-text-dim ${className ?? ""}`}
      >
        Clear all
      </button>
    );
  }

  return (
    <span
      role="group"
      aria-label="Confirm clearing the universe"
      className={`inline-flex items-center gap-1 rounded border border-down/50 bg-panel px-1.5 py-0.5 text-micro uppercase tracking-wider ${className ?? ""}`}
    >
      <span className="text-text-dim">
        Clear {count} name{count === 1 ? "" : "s"}?
      </span>
      <button
        type="button"
        onClick={() => {
          setArmed(false);
          onClear();
        }}
        className="rounded px-1 font-semibold text-down hover:bg-down/10"
      >
        Confirm
      </button>
      <button
        type="button"
        onClick={() => setArmed(false)}
        className="rounded px-1 text-text-faint hover:text-text-dim"
      >
        Cancel
      </button>
    </span>
  );
}
