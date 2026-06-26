import type { ReactionProfile as Data } from "@/lib/biopharma/reactionStats";

function moveColor(pct: number): string {
  return pct > 0 ? "text-up" : pct < 0 ? "text-down" : "text-text-dim";
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-border bg-panel px-2.5 py-1.5">
      <div className="num text-sm font-semibold text-text">{value}</div>
      <div className="text-[9px] uppercase tracking-wider text-text-faint">{label}</div>
    </div>
  );
}

/**
 * Presentational price-reaction profile (pure — no hooks), so it renders in both
 * the server-side catalyst pages and the in-app client card. Moves are real,
 * dated price changes; a same-day catalyst headline is shown as a *possible*
 * driver where one was found.
 */
export function ReactionProfile({ data, dense = false }: { data: Data; dense?: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Stat label={`typical day (${data.window})`} value={`${data.medianAbsMove}%`} />
        <Stat label="±10% days" value={String(data.bigMoveDays)} />
        <Stat label="annualized vol" value={`${data.annualizedVol}%`} />
        <Stat label="trading days" value={String(data.sampleDays)} />
      </div>

      <div>
        <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-text-dim">
          Largest single-day moves
        </div>
        <ul className="flex flex-col divide-y divide-border/60 overflow-hidden rounded-md border border-border">
          {data.topMoves.map((m) => (
            <li key={`${m.date}-${m.pct}`} className="flex items-baseline gap-3 bg-panel px-3 py-2">
              <span className={`num w-16 shrink-0 text-sm font-semibold ${moveColor(m.pct)}`}>
                {m.pct > 0 ? "+" : ""}
                {m.pct}%
              </span>
              <span className="num shrink-0 text-xs text-text-faint">{m.date}</span>
              {m.headline ? (
                <span className="min-w-0 flex-1 truncate text-xs text-text-dim" title={m.headline}>
                  {m.headline}
                  {m.source ? <span className="text-text-faint"> · {m.source}</span> : null}
                </span>
              ) : (
                <span className="flex-1 text-xs text-text-faint">{dense ? "" : "no matched headline"}</span>
              )}
            </li>
          ))}
        </ul>
      </div>

      <p className="text-[10px] leading-snug text-text-faint">
        Real daily price moves over the past year — not every move is a catalyst, and headlines (where shown) are a
        possible same-day driver, not confirmed causation.
      </p>
    </div>
  );
}
