"use client";

import { useMemo } from "react";
import type { CSSProperties } from "react";
import { usePortfolio } from "@/lib/usePortfolio";
import { useUniverseChanges } from "@/components/biopharma/trialChange/useUniverseChanges";
import { useUniversePositioning } from "@/lib/hooks";
import { crossHoldingsWithChanges } from "@/lib/biopharma/holdingsCross";
import { SEVERITY_DOT, fieldLabel, deltaText, timeAgo } from "@/components/biopharma/trialChange/changeFormat";
import { PositioningChip } from "@/components/biopharma/trialChange/PositioningChip";
import { isPlainUsTicker } from "@/lib/biopharma/positioningStats";
import type { HoldingCrossRow } from "@/lib/biopharma/holdingsCross";
import type { CompactPositioning } from "@/lib/biopharma/positioningStats";

/**
 * Home-cockpit tile: "Trials in your holdings" — material universe changes that
 * touch a ticker the user holds. PRIVACY: holdings are read from localStorage
 * and intersected with the universe feed ENTIRELY in the browser; the held
 * tickers are never sent anywhere. It piggybacks the same universe-changes query
 * the biopharma feed uses (no extra changes fetch), and the positioning chip is
 * fed by the FULL universe positioning set (not the held subset), so the server
 * sees identical, non-personalized requests whether or not you hold anything.
 *
 * Honest states (a false "nothing among your names" is worse than no tile):
 *   not-hydrated → skeleton (never flash "no holdings" before localStorage reads)
 *   no-holdings  → invite (add holdings), distinct from "no matches"
 *   loading      → "checking", reusing the feed's load state
 *   couldn't-load→ honest "couldn't check" (≠ "no matches")
 *   no-matches   → "none of your N holdings changed among recent updates"
 *   matches      → the crossed rows
 */
export function HoldingsChangeTile({ onOpen, className }: { onOpen: () => void; className?: string }) {
  const { holdings, loaded } = usePortfolio();
  const { changes, loading, error } = useUniverseChanges();

  // Universe-wide positioning key (all US leads across the feed) — identical to
  // the biopharma feed's, so it never reveals the held subset to the server.
  const usTickers = useMemo(() => {
    const s = new Set<string>();
    for (const c of changes) {
      const lead = c.symbols[0];
      if (lead && isPlainUsTicker(lead)) s.add(lead);
    }
    return [...s];
  }, [changes]);
  const { data: positioning } = useUniversePositioning(usTickers);

  const cross = useMemo(() => crossHoldingsWithChanges(holdings, changes), [holdings, changes]);
  const highCount = cross.filter((r) => r.change.severity === "high").length;
  const topRows = cross.slice(0, 3);

  const accentVar =
    cross.length > 0 ? (highCount > 0 ? "--accent-3" : "--accent-2") : holdings.length === 0 ? "--text-faint" : "--up";

  return (
    <section
      style={{ "--card-accent": `var(${accentVar})` } as CSSProperties}
      className={`relative flex min-h-[120px] flex-col gap-2 overflow-hidden rounded-xl border border-border bg-panel/60 p-4 backdrop-blur-md ${className ?? ""}`}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 z-0 w-[3px] bg-[var(--card-accent)] opacity-50" />

      <header className="relative z-[1] flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-[var(--card-accent)]" />
          <h3 className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-wider text-text-dim">
            Trials in your holdings
          </h3>
          {cross.length > 0 && (
            <span
              className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-px text-[9px] font-semibold ${
                highCount > 0 ? "border-accent-3/50 text-accent-3" : "border-accent-2/50 text-accent-2"
              }`}
            >
              ▲ {cross.length}
            </span>
          )}
        </div>
        {loaded && holdings.length > 0 && (
          <span className="shrink-0 text-[10px] uppercase tracking-wider text-text-faint">among recent updates</span>
        )}
      </header>

      <div className="relative z-[1] min-h-0 flex-1">
        {!loaded ? (
          <div className="flex h-full flex-col justify-center gap-1.5" aria-hidden>
            <div className="h-2.5 w-2/3 animate-pulse rounded bg-border/60" />
            <div className="h-2.5 w-1/2 animate-pulse rounded bg-border/40" />
          </div>
        ) : holdings.length === 0 ? (
          <Body line="Add holdings to see trials in your names." sub="Your portfolio stays on this device — the match happens locally." />
        ) : loading && changes.length === 0 ? (
          <Body line="Checking your holdings against recent changes…" />
        ) : error && changes.length === 0 ? (
          <Body
            tone="warn"
            line="Couldn’t check — registry unavailable."
            sub="This isn’t “no changes” — the banked-history store didn’t load."
          />
        ) : cross.length === 0 ? (
          <Body
            tone="ok"
            line={`No material changes among your ${holdings.length} holding${holdings.length === 1 ? "" : "s"}.`}
            sub="Among recent updates — not an all-time scan."
          />
        ) : (
          <div className="flex h-full flex-col gap-1.5">
            <p className="text-[12px] leading-snug text-text">
              <b className="num font-semibold">{cross.length}</b> change{cross.length === 1 ? "" : "s"}
              {highCount > 0 ? <> · <span className="font-semibold text-accent-3">{highCount} high</span></> : null} among
              your holdings.
            </p>
            <ul className="space-y-1.5">
              {topRows.map((r, i) => (
                <CrossRow
                  key={`${r.change.nctId}-${r.change.field}-${r.change.detectedAt}-${i}`}
                  row={r}
                  pos={r.change.symbols[0] ? positioning?.[r.change.symbols[0]] : undefined}
                />
              ))}
            </ul>
            {cross.length > topRows.length && (
              <p className="text-[10px] text-text-faint">+{cross.length - topRows.length} more — open to view all</p>
            )}
          </div>
        )}
      </div>

      <footer className="relative z-[1] flex items-center justify-end">
        <button
          onClick={onOpen}
          className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-text-faint transition-colors hover:text-[var(--card-accent)]"
        >
          <span aria-hidden className="h-px w-3 bg-current opacity-60" />
          <span>Open universe feed</span>
          <span aria-hidden>→</span>
        </button>
      </footer>
    </section>
  );
}

function Body({ line, sub, tone = "muted" }: { line: string; sub?: string; tone?: "muted" | "ok" | "warn" }) {
  const lineCls = tone === "muted" ? "text-text-dim" : "text-text";
  return (
    <div className="flex h-full flex-col justify-center">
      <p className={`text-[12px] leading-snug ${lineCls}`}>{line}</p>
      {sub && <p className="mt-0.5 text-[11px] leading-snug text-text-faint">{sub}</p>}
    </div>
  );
}

/** A crossed row — the held ticker(s) bold, then the factual delta + chip, with
 * the CT.gov source + severity + age below (the universe-feed row grammar). */
function CrossRow({ row, pos }: { row: HoldingCrossRow; pos: CompactPositioning | undefined }) {
  const { change: c, matchedSymbols } = row;
  return (
    <li className="text-[11px]">
      <div className="flex flex-wrap items-baseline gap-x-1.5">
        <span aria-hidden className={`mt-1 size-1.5 shrink-0 self-start rounded-full ${SEVERITY_DOT[c.severity]}`} />
        <span className="num font-bold text-text">{matchedSymbols.join(" / ")}</span>
        <span className="font-semibold text-text">{fieldLabel(c)}</span>
        <span className="min-w-0 text-text-dim">{deltaText(c)}</span>
        <PositioningChip lead={c.symbols[0]} pos={pos} />
      </div>
      <div className="mt-0.5 flex items-center gap-1.5 pl-3 font-mono text-[10px] text-text-faint">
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
    </li>
  );
}
