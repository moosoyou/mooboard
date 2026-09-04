"use client";

import { useEffect, useMemo, useState } from "react";
import { useUniverseChanges } from "./useUniverseChanges";
import { useUniversePositioning } from "@/lib/hooks";
import { SEVERITY_DOT, fieldLabel, deltaText, timeAgo, severityRank } from "./changeFormat";
import { isPlainUsTicker } from "@/lib/biopharma/positioningStats";
import { PositioningChip } from "./PositioningChip";
import { usePortfolio } from "@/lib/usePortfolio";
import { heldSymbolSet, matchedHeldSymbols } from "@/lib/biopharma/holdingsCross";

/** Covered ticker(s) for a change, echoing EventCard's symbol grammar. Unmapped
 * NCT → "—" (never fabricated); >2 tickers collapse to "A / B +N". */
function tickerText(symbols: string[]): string {
  if (symbols.length === 0) return "—";
  if (symbols.length <= 2) return symbols.join(" / ");
  return `${symbols.slice(0, 2).join(" / ")} +${symbols.length - 2}`;
}

type SeverityFilter = "all" | "high" | "medium";
type TickerFilter = "all" | "has-ticker";
type HoldingsFilter = "all" | "held";
/** Whole banked universe, or only the names in the user's Biopharma watchlist. */
type UniverseFilter = "global" | "mine";
type SortMode = "newest" | "severity";

/** Compact segmented control (borderless pills, bg-on-active) matching the
 * pure-black grammar used by the capital-flow window toggle. Client-only UI. */
function Seg<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { v: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-1">
      <span className="text-meta uppercase tracking-wider text-text-faint">{label}</span>
      <div className="flex items-center gap-0.5 rounded border border-border bg-panel p-0.5">
        {options.map((o) => (
          <button
            key={o.v}
            type="button"
            aria-pressed={value === o.v}
            onClick={() => onChange(o.v)}
            className={`rounded px-1.5 py-0.5 text-label uppercase tracking-wider transition ${
              value === o.v ? "bg-panel-2 text-text" : "text-text-faint hover:text-text"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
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
export function UniverseChangeFeed({
  limit = 100,
  universe,
  defaultScope = "global",
}: {
  /** Board-wide scope; sets the Universe control's default and follows it. */
  defaultScope?: UniverseFilter;
  limit?: number;
  /** The user's Biopharma watchlist. When provided, a Universe control lets the
   *  feed be narrowed to changes tagged with one of these names — client-side
   *  over rows already loaded, exactly like the holdings cross, so the list is
   *  never sent to the server. */
  universe?: string[];
}) {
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

  // Client-only scan controls over the rows already in hand (no new fetch): the
  // batch positioning above keys off the FULL `changes`, not this filtered view,
  // so toggling never churns the positioning query.
  // Holdings are read from localStorage (client-only) and intersected here — the
  // "held" filter narrows the already-loaded rows; the held tickers are never
  // sent anywhere. The positioning query above keys off the FULL universe set,
  // not the held subset, so enabling "held" reveals nothing to the server.
  const { holdings } = usePortfolio();
  const heldSet = useMemo(() => heldSymbolSet(holdings), [holdings]);

  const [severity, setSeverity] = useState<SeverityFilter>("all");
  const [hasTicker, setHasTicker] = useState<TickerFilter>("all");
  const [holdingsFilter, setHoldingsFilter] = useState<HoldingsFilter>("all");
  const [universeFilter, setUniverseFilter] = useState<UniverseFilter>(defaultScope);
  useEffect(() => setUniverseFilter(defaultScope), [defaultScope]);
  const universeSet = useMemo(
    () => new Set((universe ?? []).map((x) => x.trim().toUpperCase())),
    [universe],
  );
  const [sort, setSort] = useState<SortMode>("newest");

  const visible = useMemo(() => {
    const filtered = changes.filter((c) => {
      if (severity !== "all" && c.severity !== severity) return false;
      if (hasTicker === "has-ticker" && c.symbols.length === 0) return false;
      if (holdingsFilter === "held" && matchedHeldSymbols(c, heldSet).length === 0) return false;
      if (universeFilter === "mine" && !c.symbols.some((x) => universeSet.has(x.trim().toUpperCase()))) return false;
      return true;
    });
    // detectedAt desc is both the "newest" order and the tiebreak under "severity".
    return filtered.sort((a, b) => {
      if (sort === "severity") {
        const d = severityRank(b.severity) - severityRank(a.severity);
        if (d !== 0) return d;
      }
      return a.detectedAt < b.detectedAt ? 1 : a.detectedAt > b.detectedAt ? -1 : 0;
    });
  }, [changes, severity, hasTicker, holdingsFilter, heldSet, universeFilter, universeSet, sort]);

  if (loading && changes.length === 0) {
    return <div className="px-3 py-8 text-center text-data text-text-faint">Loading universe changes…</div>;
  }
  // Failure is NOT emptiness — say so, and offer a retry (mirrors the pinned
  // feed's "couldn't load banked history" discipline).
  if (error && changes.length === 0) {
    return (
      <div className="px-3 py-10 text-center">
        <p className="text-xs text-text-dim">Couldn&apos;t load universe changes right now.</p>
        <p className="mt-1 text-data text-text-faint">
          The banked-history store is unavailable — this isn&apos;t &ldquo;no changes&rdquo;.
        </p>
        <button
          onClick={refetch}
          className="mt-3 rounded border border-border px-2.5 py-1 text-label uppercase tracking-wider text-text-dim hover:border-border-strong hover:text-text"
        >
          ↻ Retry
        </button>
      </div>
    );
  }
  if (changes.length === 0) {
    return (
      <div className="px-3 py-10 text-center text-data text-text-faint">
        No material changes across the covered universe yet. High- and medium-severity registry changes
        appear here as the cron banks them.
      </div>
    );
  }

  // "high · tagged · 12 of 100" — scope prefix + visible/loaded counts, so it
  // never reads as an all-time total (the route caps the loaded set at 100).
  const scope: string[] = [];
  if (severity !== "all") scope.push(severity);
  if (hasTicker === "has-ticker") scope.push("tagged");
  if (holdingsFilter === "held") scope.push("held");
  if (universeFilter === "mine") scope.push("mine");
  const countLabel = `${scope.length ? `${scope.join(" · ")} · ` : ""}${visible.length} of ${changes.length}`;

  const controls = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border/40 px-3 py-2">
      <Seg
        label="Sev"
        value={severity}
        onChange={setSeverity}
        options={[
          { v: "all", label: "All" },
          { v: "high", label: "High" },
          { v: "medium", label: "Med" },
        ]}
      />
      <Seg
        label="Ticker"
        value={hasTicker}
        onChange={setHasTicker}
        options={[
          { v: "all", label: "Any" },
          { v: "has-ticker", label: "Tagged" },
        ]}
      />
      <Seg
        label="Holdings"
        value={holdingsFilter}
        onChange={setHoldingsFilter}
        options={[
          { v: "all", label: "All" },
          { v: "held", label: "Held" },
        ]}
      />
      {universe && (
        <Seg
          label="Universe"
          value={universeFilter}
          onChange={setUniverseFilter}
          options={[
            { v: "global", label: "Global" },
            { v: "mine", label: "Mine" },
          ]}
        />
      )}
      <Seg
        label="Sort"
        value={sort}
        onChange={setSort}
        options={[
          { v: "newest", label: "Newest" },
          { v: "severity", label: "Severity" },
        ]}
      />
      <span className="num ml-auto text-label text-text-faint">{countLabel}</span>
    </div>
  );

  // Filtered-to-zero is NOT "no changes yet" and NOT "couldn't load" — its own
  // message, plus a one-tap clear so the user isn't stuck on an empty view.
  if (visible.length === 0) {
    // "held" with an empty portfolio is its own honest state — an invite, not a
    // "nothing matched" that could read as "no changes".
    const noHoldings = holdingsFilter === "held" && heldSet.size === 0;
    // "mine" with an empty universe is likewise its own state — an invite to set
    // one, not a "nothing matched" that reads as "no changes among your names".
    const noUniverse = universeFilter === "mine" && universeSet.size === 0;
    return (
      <div>
        {controls}
        <div className="px-3 py-10 text-center">
          <p className="text-xs text-text-dim">
            {noHoldings
              ? "You have no holdings to match."
              : noUniverse
                ? "Your universe is empty."
                : "No changes match this filter."}
          </p>
          <p className="mt-1 text-data text-text-faint">
            {noHoldings
              ? "Add holdings in Portfolio to see trials among your names."
              : noUniverse
                ? "Add names above, or load a preset, to scope the feed to your universe."
                : `${changes.length} banked change${changes.length === 1 ? "" : "s"} loaded — none match the current filters.`}
          </p>
          <button
            onClick={() => {
              setSeverity("all");
              setHasTicker("all");
              setHoldingsFilter("all");
              setUniverseFilter("global");
            }}
            className="mt-3 rounded border border-border px-2.5 py-1 text-label uppercase tracking-wider text-text-dim hover:border-border-strong hover:text-text"
          >
            Clear filters
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      {controls}
      <ul className="divide-y divide-border/40">
        {visible.slice(0, limit).map((c, i) => (
          <li key={`${c.nctId}-${c.field}-${c.detectedAt}-${i}`} className="flex items-start gap-2.5 px-3 py-2 text-data">
            <span aria-hidden className={`mt-1.5 size-1.5 shrink-0 rounded-full ${SEVERITY_DOT[c.severity]}`} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                {/* Ticker → sponsor (greyed, secondary) → "—". The sponsor is styled
                    muted + smaller so it never reads like a real covered ticker. */}
                {c.symbols.length > 0 ? (
                  <span className="num text-sm font-bold text-text">{tickerText(c.symbols)}</span>
                ) : c.sponsor ? (
                  <span className="max-w-[13rem] truncate text-data font-normal text-text-faint" title={c.sponsor}>
                    {c.sponsor}
                  </span>
                ) : (
                  <span className="num text-sm font-bold text-text-faint">—</span>
                )}
                <span className="font-semibold text-text">{fieldLabel(c)}</span>
                <span className="min-w-0 text-text-dim">{deltaText(c)}</span>
                <PositioningChip lead={c.symbols[0]} pos={c.symbols[0] ? positioning?.[c.symbols[0]] : undefined} />
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 font-mono text-label text-text-faint">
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
    </div>
  );
}
