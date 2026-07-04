"use client";

import { useMemo } from "react";
import { useUniverseChanges } from "./useUniverseChanges";
import { useUniversePositioning } from "@/lib/hooks";
import { SEVERITY_DOT, fieldLabel, deltaText, timeAgo } from "./changeFormat";
import { isPlainUsTicker, formatSiPct, formatSpreadPp, type CompactPositioning } from "@/lib/biopharma/positioningStats";
import { colorClass } from "@/lib/format";

/** Covered ticker(s) for a change, echoing EventCard's symbol grammar. Unmapped
 * NCT → "—" (never fabricated); >2 tickers collapse to "A / B +N". */
function tickerText(symbols: string[]): string {
  if (symbols.length === 0) return "—";
  if (symbols.length <= 2) return symbols.join(" / ");
  return `${symbols.slice(0, 2).join(" / ")} +${symbols.length - 2}`;
}

/**
 * Compact inline positioning chip: two facts only — short interest + same-day
 * sector-relative move — for a row's LEAD covered ticker. Renders ONLY for a
 * present, plain-US lead with loaded positioning carrying at least one real fact.
 * Each field independently "—" when its source is null (never a fabricated 0);
 * non-US / unmapped / sponsor-only rows get no chip. Reuses the drawer card's
 * exact SI/spread formatters + colorClass; states facts, no interpretation.
 */
function PositioningChip({ lead, pos }: { lead: string | undefined; pos: CompactPositioning | undefined }) {
  if (!lead || !isPlainUsTicker(lead) || !pos) return null;
  const si = pos.shortInterest?.percentOfFloat ?? null;
  const spread = pos.sectorRelative?.spreadPp ?? null;
  if (si == null && spread == null) return null; // nothing to state → no chip
  return (
    <span className="flex items-baseline gap-1 whitespace-nowrap text-[10px] text-text-faint">
      <span aria-hidden className="opacity-50">·</span>
      <span className="num">SI {si != null ? formatSiPct(si) : "—"}</span>
      <span aria-hidden className="opacity-50">·</span>
      <span className={`num ${colorClass(spread)}`}>{spread != null ? formatSpreadPp(spread) : "—"}</span>
    </span>
  );
}

/**
 * Universe-wide "what changed" feed: material (high+medium) registry changes
 * across the WHOLE banked universe, not just pinned trials. Remote-only (the
 * Supabase cron is the source; no per-browser local half). Adds a symbol column
 * (the covered ticker[s] from the nct_ticker join) and keeps the same severity-
 * dot / delta / timeAgo grammar as the pinned feed. States the delta factually,
 * no interpretation. A failed load is surfaced honestly (couldn't-load ≠ empty),
 * with a retry; an as-yet-unmapped NCT shows "—", never a fabricated ticker.
 */
export function UniverseChangeFeed({ limit = 100 }: { limit?: number }) {
  const { changes, loading, error, refetch } = useUniverseChanges();

  // Distinct US lead tickers across the loaded rows → one batch positioning fetch
  // AFTER the rows load (off the feed's critical path — the universe payload never
  // waits on it). Only plain-US leads are fetched, since only they can be shown.
  const usTickers = useMemo(() => {
    const s = new Set<string>();
    for (const c of changes) {
      const lead = c.symbols[0];
      if (lead && isPlainUsTicker(lead)) s.add(lead);
    }
    return [...s];
  }, [changes]);
  const { data: positioning } = useUniversePositioning(usTickers);

  if (loading && changes.length === 0) {
    return <div className="px-3 py-8 text-center text-[11px] text-text-faint">Loading universe changes…</div>;
  }
  // Failure is NOT emptiness — say so, and offer a retry (mirrors the pinned
  // feed's "couldn't load banked history" discipline).
  if (error && changes.length === 0) {
    return (
      <div className="px-3 py-10 text-center">
        <p className="text-[12px] text-text-dim">Couldn&apos;t load universe changes right now.</p>
        <p className="mt-1 text-[11px] text-text-faint">
          The banked-history store is unavailable — this isn&apos;t &ldquo;no changes&rdquo;.
        </p>
        <button
          onClick={refetch}
          className="mt-3 rounded border border-border px-2.5 py-1 text-[10px] uppercase tracking-wider text-text-dim hover:border-border-strong hover:text-text"
        >
          ↻ Retry
        </button>
      </div>
    );
  }
  if (changes.length === 0) {
    return (
      <div className="px-3 py-10 text-center text-[11px] text-text-faint">
        No material changes across the covered universe yet. High- and medium-severity registry changes
        appear here as the cron banks them.
      </div>
    );
  }

  return (
    <ul className="divide-y divide-border/40">
      {changes.slice(0, limit).map((c, i) => (
        <li key={`${c.nctId}-${c.field}-${c.detectedAt}-${i}`} className="flex items-start gap-2.5 px-3 py-2 text-[11px]">
          <span aria-hidden className={`mt-1.5 size-1.5 shrink-0 rounded-full ${SEVERITY_DOT[c.severity]}`} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2">
              {/* Ticker → sponsor (greyed, secondary) → "—". The sponsor is styled
                  muted + smaller so it never reads like a real covered ticker. */}
              {c.symbols.length > 0 ? (
                <span className="num text-sm font-bold text-text">{tickerText(c.symbols)}</span>
              ) : c.sponsor ? (
                <span className="max-w-[13rem] truncate text-[11px] font-normal text-text-faint" title={c.sponsor}>
                  {c.sponsor}
                </span>
              ) : (
                <span className="num text-sm font-bold text-text-faint">—</span>
              )}
              <span className="font-semibold text-text">{fieldLabel(c)}</span>
              <span className="min-w-0 text-text-dim">{deltaText(c)}</span>
              <PositioningChip lead={c.symbols[0]} pos={c.symbols[0] ? positioning?.[c.symbols[0]] : undefined} />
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
              <span>{timeAgo(c.detectedAt)}</span>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
