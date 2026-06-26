import { groupByHorizon, HORIZON_LABELS } from "@/lib/biopharma/catalystGrouping";
import { tickerToSlug } from "@/lib/biopharma/seo";
import type { CatalystCalendarRow, CatalystCalendarEventType } from "@/lib/biopharma/catalystCalendarTypes";

const TYPE_LABEL: Record<CatalystCalendarEventType, string> = {
  pdufa: "PDUFA",
  adcom: "FDA Advisory Committee",
  "regulatory-decision": "Regulatory decision",
  "clinical-readout": "Phase 2/3 readout",
  conference: "Conference",
  "deal-close": "Deal close",
};

/** Server-rendered, crawlable catalyst list grouped by time horizon. Pure SSR
 * (no client JS) so the content is in the initial HTML for indexing. */
export function CatalystList({
  rows,
  linkCompanies = false,
}: {
  rows: CatalystCalendarRow[];
  linkCompanies?: boolean;
}) {
  const groups = groupByHorizon(
    [...rows].sort(
      (a, b) => (a.timingStartMs ?? Number.MAX_SAFE_INTEGER) - (b.timingStartMs ?? Number.MAX_SAFE_INTEGER),
    ),
  );
  if (groups.length === 0) {
    return (
      <p className="text-sm text-text-faint">
        No upcoming catalysts in the public data lanes right now.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-7">
      {groups.map((g) => (
        <section key={g.horizon}>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-dim">
            {HORIZON_LABELS[g.horizon]}
            <span className="num ml-2 text-text-faint">{g.rows.length}</span>
          </h2>
          <ul className="flex flex-col divide-y divide-border/60 overflow-hidden rounded-lg border border-border">
            {g.rows.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 bg-panel px-4 py-3 sm:flex-row sm:items-baseline sm:gap-4">
                <div className="num shrink-0 text-sm font-semibold text-text sm:w-32">{r.timingLabel}</div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm">
                    {linkCompanies ? (
                      <a href={`/catalysts/${tickerToSlug(r.symbol)}`} className="font-semibold text-text hover:text-accent">
                        {r.company}
                      </a>
                    ) : (
                      <span className="font-semibold text-text">{r.company}</span>
                    )}
                    <span className="num ml-1.5 text-text-faint">({r.symbol})</span>
                    <span className="ml-2 rounded border border-border-strong px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-text-dim">
                      {TYPE_LABEL[r.eventType]}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[13px] text-text-dim">
                    {r.asset ?? r.eventLabel}
                    {r.phase ? ` · ${r.phase}` : ""}
                    {r.indication ? ` · ${r.indication}` : ""}
                  </div>
                  <div className="mt-1 text-xs leading-snug text-text-faint">{r.evidence}</div>
                </div>
                <a
                  href={r.sourceUrl}
                  target="_blank"
                  rel="nofollow noopener noreferrer"
                  className="shrink-0 text-xs text-accent-2 hover:underline"
                >
                  {r.sourceName} ↗
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
