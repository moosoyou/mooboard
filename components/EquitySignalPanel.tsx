"use client";

import { useMemo } from "react";
import { useCandles, useQuotes } from "@/lib/hooks";
import { buildEquitySignalSummary, type SignalTone } from "@/lib/equitySignals";
import { colorClass, fmtChange, fmtPair, fmtPct, fmtPrice, fmtVolume } from "@/lib/format";

function toneClass(tone: SignalTone): string {
  if (tone === "up") return "border-up/30 bg-up/10 text-up";
  if (tone === "down") return "border-down/30 bg-down/10 text-down";
  return "border-border bg-panel-2/60 text-text-dim";
}

function MetricCard({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: string;
  detail?: string;
  tone: SignalTone;
}) {
  return (
    <div className={`rounded-lg border px-3 py-2 ${toneClass(tone)}`}>
      <div className="text-label uppercase tracking-wider opacity-75">{label}</div>
      <div className="num mt-1 text-lg font-semibold leading-none">{value}</div>
      {detail && <div className="mt-1 text-label leading-snug opacity-75">{detail}</div>}
    </div>
  );
}

import { ShortPositioningCard } from "@/components/equity/ShortPositioningCard";
import { ShortConcentration } from "@/components/equity/ShortConcentration";

export function EquitySignalPanel({
  symbol,
  watchlist = [],
  onSelect,
  showShortPositioning = false,
}: {
  symbol: string;
  /** Names the concentration lens ranks. Empty renders nothing rather than an
   *  empty table — an unpopulated watchlist is not a positioning read. */
  watchlist?: string[];
  onSelect?: (symbol: string) => void;
  /** Short positioning is an EQUITY concept. This panel is shared with the
   *  crypto and commodity tabs, where every symbol would correctly but uselessly
   *  report "not covered" — so those tabs opt out rather than render the notice. */
  showShortPositioning?: boolean;
}) {
  const quotes = useQuotes([symbol]);
  const candles = useCandles(symbol, "1day");
  const quote = quotes.data?.[0];
  const summary = useMemo(
    () => buildEquitySignalSummary(candles.data ?? [], quote),
    [candles.data, quote],
  );

  const price = quote?.price ?? null;
  const dayRangePct =
    quote && quote.high > quote.low && price != null
      ? ((price - quote.low) / (quote.high - quote.low)) * 100
      : null;

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-label uppercase tracking-wider text-text-faint">
              Setup cockpit
            </div>
            <div className="mt-0.5 text-sm font-semibold text-text">
              {fmtPair(symbol)} signal panel
            </div>
            <div className="mt-0.5 text-label uppercase tracking-wide text-text-faint">
              Daily setup · live quote overlay
            </div>
          </div>
          <div className="rounded border border-border bg-panel-2 px-2 py-1 text-meta uppercase tracking-wide text-text-faint">
            EMA + ATR · OHLCV only
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3">
        {quotes.isLoading || candles.isLoading ? (
          <div className="text-xs text-text-faint">Loading price-action signals…</div>
        ) : quotes.isError || candles.isError ? (
          <div className="text-xs text-down">Failed to load signal data.</div>
        ) : !summary ? (
          <div className="rounded-lg border border-border bg-panel-2/50 px-3 py-4 text-xs text-text-faint">
            Not enough daily candle history to build a deterministic setup panel for{" "}
            <span className="num text-text-dim">{symbol}</span>.
          </div>
        ) : (
          <div className="space-y-3">
            <section className={`rounded-xl border px-3 py-2 ${toneClass(summary.statusTone)}`}>
              <div className="flex items-center gap-1.5 text-label uppercase tracking-wider opacity-75">
                <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
                {summary.statusLabel}
              </div>
              <div className="mt-1 text-sm font-semibold leading-snug">{summary.primaryLine}</div>
              <div className="mt-1 text-label leading-snug opacity-75">{summary.confirmationLine}</div>
            </section>

            {quote && (
              <section className="rounded-xl border border-border bg-panel-2/40 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-label uppercase tracking-wider text-text-faint">Live tape</div>
                    <div className="num mt-1 text-2xl font-semibold text-text">{fmtPrice(price)}</div>
                    {quote.currency && quote.currency !== "USD" && (
                      <div className="mt-0.5 text-label uppercase tracking-wide text-text-faint">
                        {quote.currency}
                      </div>
                    )}
                  </div>
                  <div className={`num text-right text-sm font-medium ${colorClass(quote.change)}`}>
                    <div>{fmtChange(quote.change)}</div>
                    <div>{fmtPct(quote.changePct)}</div>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-data text-text-dim">
                  <div>
                    <div className="text-meta uppercase tracking-wide text-text-faint">Open</div>
                    <div className="num">{fmtPrice(quote.open > 0 ? quote.open : undefined)}</div>
                  </div>
                  <div>
                    <div className="text-meta uppercase tracking-wide text-text-faint">Day high</div>
                    <div className="num">{fmtPrice(quote.high)}</div>
                  </div>
                  <div>
                    <div className="text-meta uppercase tracking-wide text-text-faint">Day low</div>
                    <div className="num">{fmtPrice(quote.low)}</div>
                  </div>
                </div>
                {dayRangePct != null && (
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-meta uppercase tracking-wide text-text-faint">
                      <span>Intraday range</span>
                      <span className="num">{Math.max(0, Math.min(100, dayRangePct)).toFixed(0)}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-border">
                      <div
                        className="h-full rounded-full bg-accent"
                        style={{ width: `${Math.max(0, Math.min(100, dayRangePct))}%` }}
                      />
                    </div>
                  </div>
                )}
              </section>
            )}

            <section className="grid grid-cols-2 gap-2">
              <MetricCard {...summary.trend} />
              <MetricCard {...summary.momentum} />
              <MetricCard {...summary.range} />
              <MetricCard {...summary.volume} />
              <MetricCard {...summary.volatility} />
            </section>

            <section className="rounded-xl border border-border bg-panel-2/40 p-3">
              <div className="mb-2 flex items-center justify-between">
                <div className="text-label uppercase tracking-wider text-text-faint">EMA stack</div>
                <div className="text-meta uppercase tracking-wide text-text-faint">Daily</div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-data">
                <div className="rounded border border-border bg-panel px-2 py-2">
                  <div className="text-meta uppercase tracking-wide text-text-faint">EMA20</div>
                  <div className="num mt-1 text-sm text-text">{fmtPrice(summary.movingAverages.ema20)}</div>
                </div>
                <div className="rounded border border-border bg-panel px-2 py-2">
                  <div className="text-meta uppercase tracking-wide text-text-faint">EMA50</div>
                  <div className="num mt-1 text-sm text-text">{fmtPrice(summary.movingAverages.ema50)}</div>
                </div>
                <div className="rounded border border-border bg-panel px-2 py-2">
                  <div className="text-meta uppercase tracking-wide text-text-faint">EMA200</div>
                  <div className="num mt-1 text-sm text-text">{fmtPrice(summary.movingAverages.ema200)}</div>
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-border bg-panel-2/40 p-3">
              <div className="mb-2 flex items-center justify-between">
                <div className="text-label uppercase tracking-wider text-text-faint">Reference levels</div>
                <div className="text-meta uppercase tracking-wide text-text-faint">20D window</div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-data">
                <div className="rounded border border-border bg-panel px-2 py-2">
                  <div className="text-meta uppercase tracking-wide text-text-faint">Support</div>
                  <div className="num mt-1 text-sm text-text">{fmtPrice(summary.levels.support)}</div>
                  <div className="num mt-0.5 text-label text-down">
                    {summary.levels.downsideToSupportPct != null ? fmtPct(summary.levels.downsideToSupportPct) : "—"}
                  </div>
                </div>
                <div className="rounded border border-border bg-panel px-2 py-2">
                  <div className="text-meta uppercase tracking-wide text-text-faint">Resistance</div>
                  <div className="num mt-1 text-sm text-text">{fmtPrice(summary.levels.resistance)}</div>
                  <div className="num mt-0.5 text-label text-up">
                    {summary.levels.upsideToResistancePct != null ? fmtPct(summary.levels.upsideToResistancePct) : "—"}
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-border bg-panel-2/40 p-3">
              <div className="mb-2 flex items-center justify-between">
                <div className="text-label uppercase tracking-wider text-text-faint">Decision checklist</div>
                <div className="num text-meta uppercase tracking-wide text-text-faint">
                  {summary.dataPoints} daily bars
                </div>
              </div>
              <ul className="space-y-2">
                {summary.checklist.map((item) => (
                  <li key={item} className="flex gap-2 text-xs leading-snug text-text-dim">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>

            {/* Short positioning — POSITIONS, not daily short volume. The two
                are routinely conflated; volume alone is ~50% for liquid names
                and carries no signal on its own. */}
            {showShortPositioning && (
              <>
                <ShortPositioningCard symbol={symbol} />
                <ShortConcentration symbols={watchlist} onSelect={onSelect} />
              </>
            )}

            <div className="text-label leading-snug text-text-faint">
              Data note: signals are computed from available quote and daily OHLCV data only. Trend uses chart-aligned daily EMAs; ATR14 uses daily true range. No news inference or generated company narrative is used.
              {quote?.t ? ` Last quote timestamp: ${new Date(quote.t * 1000).toLocaleString()}.` : ""}
              {summary.volume.value !== "—" ? ` Latest volume: ${fmtVolume((candles.data ?? []).at(-1)?.volume)}.` : ""}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
