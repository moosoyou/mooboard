import type { DigestData } from "@/lib/biopharma/digestGroup";
import { SEVERITY_DOT } from "@/components/biopharma/trialChange/changeFormat";

/**
 * Server-rendered, crawlable weekly digest: last-7-day material trial changes
 * grouped by sponsor, each row stating the delta and linking its public
 * ClinicalTrials.gov source. Pure SSR (no client JS) so the facts are in the
 * initial HTML. States the delta only — no framing, no interpretation. An empty
 * week is said plainly, not hidden.
 */
export function WeeklyDigest({ data }: { data: DigestData }) {
  if (data.totalChanges === 0) {
    return (
      <p className="rounded-lg border border-border bg-panel px-4 py-6 text-sm text-text-faint">
        No material trial changes across the covered universe in the past 7 days. High- and medium-severity
        registry changes appear here as they are banked.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {data.groups.map((g) => (
        <section key={g.key}>
          <h2 className="mb-2 flex items-baseline gap-2 text-sm">
            <span className="font-semibold text-text">{g.label}</span>
            {g.symbols.length > 0 && g.sponsor && (
              <span className="num text-xs text-text-faint">{g.symbols.join(" / ")}</span>
            )}
            <span className="num ml-auto text-xs text-text-faint">
              {g.count} change{g.count === 1 ? "" : "s"}
            </span>
          </h2>
          <ul className="flex flex-col divide-y divide-border/60 overflow-hidden rounded-lg border border-border">
            {g.rows.map((r, i) => (
              <li
                key={`${r.nctId}-${r.fieldLabel}-${r.detectedAt}-${i}`}
                className="flex items-start gap-2.5 bg-panel px-4 py-2.5 text-[13px]"
              >
                <span aria-hidden className={`mt-1.5 size-1.5 shrink-0 rounded-full ${SEVERITY_DOT[r.severity]}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-semibold text-text">{r.fieldLabel}</span>
                    <span className="text-text-dim">{r.delta}</span>
                  </div>
                  <div className="mt-0.5">
                    <a
                      href={r.sourceUrl}
                      target="_blank"
                      rel="nofollow noopener noreferrer"
                      className="num text-[11px] text-accent-2 hover:underline"
                    >
                      {r.nctId} ↗
                    </a>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
