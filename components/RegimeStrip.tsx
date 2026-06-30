"use client";

import type { ReactNode } from "react";
import { useQuotes } from "@/lib/hooks";
import { TAPE_SYMBOLS } from "@/components/TickerTape";
import { fmtPct, colorClass } from "@/lib/format";
import type { Quote } from "@/lib/types";

const SPX = "^GSPC";
const TNX = "^TNX";
const DXY = "DX-Y.NYB";
const VIX = "^VIX";
const NBI = "^NBI";

/** A quote is usable only with a real positive level and a finite day move —
 * otherwise the cell shows "—", never a fabricated zero. */
function valid(q: Quote | undefined): q is Quote {
  return !!q && Number.isFinite(q.price) && q.price > 0 && Number.isFinite(q.changePct);
}

/**
 * Slim, quiet macro-context band framing the Equity and Biopharma views.
 *
 * Pure re-presentation of already-fetched quotes: it subscribes to the SAME
 * `useQuotes(TAPE_SYMBOLS)` key the always-mounted TickerTape uses, so TanStack
 * serves it from the shared cache and it adds ZERO network fetches (^NBI is kept
 * warm by the tape). Five factual cells — rates / USD / risk / broad market /
 * biotech-vs-market (a same-day NBI−SPX spread in pp). It STATES the regime and
 * never interprets it: no directional or advice language, and no rolling
 * relative-strength (that would need candles and is out of scope). Deliberately
 * thin and quiet — this is context framing, not a signal.
 */
export function RegimeStrip({ className = "" }: { className?: string }) {
  const { data } = useQuotes(TAPE_SYMBOLS);
  const bySymbol = new Map((data ?? []).map((q) => [q.symbol, q]));
  const get = (s: string): Quote | undefined => {
    const q = bySymbol.get(s);
    return valid(q) ? q : undefined;
  };

  const tnx = get(TNX);
  const dxy = get(DXY);
  const vix = get(VIX);
  const spx = get(SPX);
  const nbi = get(NBI);
  // Same-day biotech-vs-market spread (percentage points). Both legs required.
  // Round first, then present a sub-0.05pp move as a neutral flat "0.0pp" rather
  // than a misleading signed near-zero (e.g. red "-0.0pp"). ASCII sign to match
  // fmtPct in the percent cells.
  const spreadRaw = nbi && spx ? nbi.changePct - spx.changePct : null;
  const spread = spreadRaw != null ? Number(spreadRaw.toFixed(1)) : null;
  const spreadText =
    spread == null ? null : spread === 0 ? "0.0pp" : `${spread > 0 ? "+" : "-"}${Math.abs(spread).toFixed(1)}pp`;

  return (
    <section
      aria-label="Macro regime context"
      className={`flex items-center gap-x-2.5 overflow-x-auto border-b border-border/60 bg-panel/30 px-3 py-1.5 text-[10px] sm:px-4 ${className}`}
    >
      <span className="flex shrink-0 items-center gap-1.5 text-text-faint">
        <span aria-hidden className="size-1 rounded-full bg-text-faint/60" />
        <span className="font-semibold uppercase tracking-[0.16em]">Macro</span>
      </span>

      {/* Rates — 10Y level + basis-point day move */}
      <Cell label="US 10Y">
        {tnx ? (
          <>
            <span className="num text-text-dim">{tnx.price.toFixed(2)}%</span>
            <span className={`num ${colorClass(tnx.change)}`}>
              {tnx.change >= 0 ? "▲" : "▼"} {Math.abs(tnx.change * 100).toFixed(1)}bp
            </span>
          </>
        ) : (
          <Dash />
        )}
      </Cell>

      {/* USD */}
      <Cell label="DXY">
        {dxy ? <span className={`num ${colorClass(dxy.changePct)}`}>{fmtPct(dxy.changePct)}</span> : <Dash />}
      </Cell>

      {/* Risk */}
      <Cell label="VIX">
        {vix ? <span className={`num ${colorClass(vix.changePct)}`}>{fmtPct(vix.changePct)}</span> : <Dash />}
      </Cell>

      {/* Broad market */}
      <Cell label="S&P 500">
        {spx ? <span className={`num ${colorClass(spx.changePct)}`}>{fmtPct(spx.changePct)}</span> : <Dash />}
      </Cell>

      {/* Biotech relative to broad market — same-day spread, pp */}
      <Cell label="Biotech vs SPX">
        {spreadText != null ? <span className={`num ${colorClass(spread)}`}>{spreadText}</span> : <Dash />}
      </Cell>
    </section>
  );
}

/** One factual cell: a faint divider, an uppercase label, then the value(s). */
function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="flex shrink-0 items-baseline gap-1.5">
      <span aria-hidden className="h-3 w-px self-center bg-border/60" />
      <span className="uppercase tracking-wider text-text-faint">{label}</span>
      {children}
    </span>
  );
}

function Dash() {
  return <span className="num text-text-dim">—</span>;
}
