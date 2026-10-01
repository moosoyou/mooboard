"use client";

/**
 * Overview — the board's default tab: one screen across every source (exports,
 * shelf, brands, stocks), each tile with its own as-of date, a templated
 * "reads as" line with its limit, and no composite score.
 *
 * A STUB in this commit. The information-architecture step only puts the tab
 * in place; the Overview step fills it. It renders a heading and nothing else
 * rather than a placeholder figure, so nothing on it can be read as a finding.
 */
export function OverviewPanel() {
  return (
    <div className="h-full overflow-y-auto px-4 py-4">
      <h2 className="text-sm font-semibold text-text">Overview</h2>
    </div>
  );
}
