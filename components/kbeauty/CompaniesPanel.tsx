"use client";

/**
 * Companies — each listed name against its own exchange index (.KS vs KOSPI,
 * .KQ vs KOSDAQ), with its disclosed revenue by region beside those regions'
 * exports in its own category. Replaces the Equity index tab.
 *
 * A STUB in this commit. The information-architecture step only puts the tab
 * in place; the Companies step fills it. It renders a heading and nothing else
 * rather than a placeholder figure, so nothing on it can be read as a finding.
 */
export function CompaniesPanel() {
  return (
    <div className="h-full overflow-y-auto px-4 py-4">
      <h2 className="text-sm font-semibold text-text">Companies</h2>
    </div>
  );
}
