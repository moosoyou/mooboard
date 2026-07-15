"use client";

import type { CSSProperties } from "react";
import { useWatchlistSignals } from "./useWatchlistSignals";
import { SEVERITY_DOT, timeAgo } from "@/components/biopharma/trialChange/changeFormat";
import { formatEarningsTiming, formatEpsEstimate } from "@/lib/calendarDisplay";
import { EARNINGS_AHEAD_DAYS, GAP_NOTE_PCT } from "@/lib/watchlistSignals";
import type { WatchlistSignal } from "@/lib/watchlistSignals";

/**
 * Home-cockpit tile: signals on the names the user actually tracks (holdings
 * ∪ active equity watchlist, both local-only) — earnings approaching, fresh
 * beat/miss results, sharp session moves. Twin of the regime/trial tiles:
 * factual deltas, materiality-ranked, no buy/sell framing. Deliberately NOT
 * shown: ADR/new listings, analyst chatter, small drift.
 *
 * Honest states: skeleton until localStorage hydrates (never flash "nothing
 * watched"); empty-scope invite ≠ quiet day; a failed source contributes NO
 * rows (the hook drops its data), so "…not checked" warnings are literally
 * true; the quiet line only claims what was actually checked; and move-scan
 * truncation (see MOVE_SCAN_CAP) is disclosed in every state it affects.
 */
export function WatchlistSignalsTile({
  onSelect,
  className,
}: {
  onSelect?: (symbol: string) => void;
  className?: string;
}) {
  const {
    signals,
    scopeSize,
    moveScanned,
    moveTruncatedBy,
    hydrated,
    loading,
    earningsError,
    quotesError,
  } = useWatchlistSignals();

  const highCount = signals.filter((s) => s.severity === "high").length;
  const topRows = signals.slice(0, 3);
  const bothFailed = earningsError && quotesError;
  const oneFailed = earningsError !== quotesError;

  const state: "skeleton" | "no-scope" | "error" | "loading" | "quiet" | "signals" = !hydrated
    ? "skeleton"
    : scopeSize === 0
      ? "no-scope"
      : bothFailed
        ? "error"
        : loading && signals.length === 0
          ? "loading"
          : signals.length > 0
            ? "signals"
            : "quiet";

  const accentVar =
    state === "signals"
      ? highCount > 0
        ? "--accent-3"
        : "--accent-2"
      : state === "error"
        ? "--accent-2"
        : "--text-faint";

  const partialWarning = earningsError
    ? "Earnings feed unavailable — reports not checked."
    : "Quotes unavailable — sharp moves not checked.";
  const truncationNote =
    moveTruncatedBy > 0 ? `moves scanned on first ${moveScanned} of ${scopeSize} watched` : null;

  // The quiet line claims ONLY what was actually checked.
  const quietLine = earningsError
    ? `No sharp moves across your ${moveScanned} scanned name${moveScanned === 1 ? "" : "s"}.`
    : quotesError
      ? `No reports within ${EARNINGS_AHEAD_DAYS}d among your ${scopeSize} name${scopeSize === 1 ? "" : "s"}.`
      : `Quiet — no reports within ${EARNINGS_AHEAD_DAYS}d, no sharp moves across your ${scopeSize} name${scopeSize === 1 ? "" : "s"}.`;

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
            Watchlist signals
          </h3>
          {state === "signals" && (
            <span
              className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-px text-[9px] font-semibold ${
                highCount > 0 ? "border-accent-3/50 text-accent-3" : "border-accent-2/50 text-accent-2"
              }`}
            >
              ▲ {signals.length}
            </span>
          )}
        </div>
        <span className="shrink-0 text-[10px] uppercase tracking-wider text-text-faint">
          Earnings · sharp moves
        </span>
      </header>

      <div className="relative z-[1] min-h-0 flex-1">
        {state === "skeleton" && <Body line="Reading your lists…" />}
        {state === "no-scope" && (
          <Body
            line="No equity names tracked yet."
            sub="Add tickers to a watchlist or holdings — upcoming earnings, beat/miss results, and sharp moves will surface here."
          />
        )}
        {state === "error" && (
          <Body
            tone="warn"
            line="Couldn’t check — earnings and quotes unavailable."
            sub="This isn’t “quiet” — neither source loaded."
          />
        )}
        {state === "loading" && <Body line={`Scanning ${scopeSize} tracked name${scopeSize === 1 ? "" : "s"}…`} />}
        {state === "quiet" && (
          <Body
            line={quietLine}
            sub={[oneFailed ? partialWarning : null, truncationNote ? `Note: ${truncationNote}.` : null]
              .filter(Boolean)
              .join(" ") || undefined}
            subTone={oneFailed ? "warn" : undefined}
          />
        )}
        {state === "signals" && (
          <div className="flex h-full flex-col gap-1.5">
            <p className="text-[12px] leading-snug text-text">
              <b className="num font-semibold">{signals.length}</b> signal{signals.length === 1 ? "" : "s"} across your{" "}
              <b className="num font-semibold">{scopeSize}</b> tracked name{scopeSize === 1 ? "" : "s"}
              {highCount > 0 ? (
                <>
                  {" "}
                  · <span className="font-semibold text-accent-3">{highCount} high</span>
                </>
              ) : null}
              .
            </p>
            <ul className="space-y-1">
              {topRows.map((s, i) => (
                <SignalRow key={`${s.kind}-${s.symbol}-${i}`} s={s} onSelect={onSelect} />
              ))}
            </ul>
            {(signals.length > topRows.length || oneFailed || loading || truncationNote) && (
              <p className="text-[10px] text-text-faint">
                {[
                  signals.length > topRows.length ? `+${signals.length - topRows.length} more` : null,
                  loading ? "still scanning…" : null,
                  truncationNote,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                {oneFailed && (
                  <>
                    {(signals.length > topRows.length || loading || truncationNote) && " · "}
                    <span className="text-accent-2">{partialWarning}</span>
                  </>
                )}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function Body({
  line,
  sub,
  tone = "muted",
  subTone,
}: {
  line: string;
  sub?: string;
  tone?: "muted" | "warn";
  subTone?: "warn";
}) {
  return (
    <div className="flex h-full flex-col justify-center">
      <p className={`text-[12px] leading-snug ${tone === "warn" ? "text-text" : "text-text-dim"}`}>{line}</p>
      {sub && (
        <p className={`mt-0.5 text-[11px] leading-snug ${subTone === "warn" ? "text-accent-2" : "text-text-faint"}`}>
          {sub}
        </p>
      )}
    </div>
  );
}

function fmtSignedPct(v: number, digits = 1): string {
  return `${v > 0 ? "+" : ""}${v.toFixed(digits)}%`;
}

/** Factual per-kind row: SYMBOL · what happened · when. No interpretation. */
function SignalRow({ s, onSelect }: { s: WatchlistSignal; onSelect?: (symbol: string) => void }) {
  let detail: React.ReactNode;
  let when: string;

  if (s.kind === "earnings_ahead") {
    const timing = formatEarningsTiming(s.hour).shortLabel;
    const rel =
      s.daysUntil === -1
        ? "Reported · numbers pending"
        : s.daysUntil === 0
          ? "Reports today"
          : s.daysUntil === 1
            ? "Reports tomorrow"
            : `Reports in ${s.daysUntil}d`;
    detail = (
      <>
        {rel} · {timing} · {formatEpsEstimate(s.epsEstimate)}
      </>
    );
    when = s.date.slice(5); // MM-DD
  } else if (s.kind === "earnings_result") {
    const label =
      s.direction === "beat"
        ? "Beat est"
        : s.direction === "miss"
          ? "Missed est"
          : s.direction === "inline"
            ? "In line with est"
            : "Reported";
    detail = (
      <>
        <span className={s.direction === "beat" ? "text-up" : s.direction === "miss" ? "text-down" : undefined}>
          {label}
          {s.surprisePct != null && <> {fmtSignedPct(s.surprisePct)}</>}
        </span>
        {" · "}EPS {s.epsActual.toFixed(2)}
        {s.epsEstimate != null && <> vs {s.epsEstimate.toFixed(2)}</>}
      </>
    );
    when = s.daysAgo === 0 ? "today" : `${s.daysAgo}d ago`;
  } else {
    const gapNote =
      s.gapPct != null && Math.abs(s.gapPct) >= GAP_NOTE_PCT ? ` · gap ${fmtSignedPct(s.gapPct)}` : "";
    detail = (
      <>
        <span className={s.changePct > 0 ? "text-up" : "text-down"}>{fmtSignedPct(s.changePct)}</span> latest session
        {gapNote}
      </>
    );
    when = timeAgo(new Date(s.t * 1000).toISOString());
  }

  const inner = (
    <>
      <span aria-hidden className={`mt-1 size-1.5 shrink-0 rounded-full ${SEVERITY_DOT[s.severity]}`} />
      <span className="sr-only">{s.severity} severity:</span>
      <span className="shrink-0 font-semibold text-text">{s.symbol}</span>
      <span className="min-w-0 flex-1 truncate text-text-dim">{detail}</span>
      <span className="shrink-0 font-mono text-[10px] text-text-faint">{when}</span>
    </>
  );

  return (
    <li className="text-[11px]">
      {onSelect ? (
        <button
          type="button"
          onClick={() => onSelect(s.symbol)}
          className="flex w-full items-baseline gap-1.5 rounded text-left hover:bg-panel-2/60"
        >
          {inner}
        </button>
      ) : (
        <span className="flex items-baseline gap-1.5">{inner}</span>
      )}
    </li>
  );
}
