"use client";

import { useQuotes } from "@/lib/hooks";
import { colorClass, fmtChange, fmtMktCap, fmtPair, fmtPct, fmtPrice } from "@/lib/format";
import { LightweightChart } from "./LightweightChart";

export function PriceChart({
  symbol,
  livePrice,
}: {
  symbol: string;
  livePrice?: number;
}) {
  const { data: quoteData } = useQuotes([symbol]);
  const base = quoteData?.[0];
  const quote =
    base && livePrice && livePrice > 0 && base.prevClose > 0
      ? {
          ...base,
          price: livePrice,
          change: livePrice - base.prevClose,
          changePct: ((livePrice - base.prevClose) / base.prevClose) * 100,
        }
      : base;

  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden">
      {/* Header — live quote (Finnhub for US, Yahoo for international) */}
      <div className="flex min-w-0 flex-wrap items-baseline gap-3 overflow-hidden border-b border-border px-4 py-2.5">
        <span className="num shrink-0 text-lg font-bold text-text">{fmtPair(symbol)}</span>
        {quote?.name && (
          <span className="min-w-0 max-w-[220px] truncate text-xs text-text-dim">
            {quote.name}
          </span>
        )}
        {quote && quote.price > 0 && (
          <>
            <span className="num text-lg text-text">{fmtPrice(quote.price)}</span>
            {quote.currency && quote.currency !== "USD" && (
              <span className="text-[11px] font-medium text-text-faint">
                {quote.currency}
              </span>
            )}
            <span className={`num text-sm ${colorClass(quote.change)}`}>
              {fmtChange(quote.change)} ({fmtPct(quote.changePct)})
            </span>
            <span className="num ml-auto hidden gap-4 text-[11px] text-text-dim sm:flex">
              {quote.open > 0 && (
                <span>
                  <span className="text-text-faint">O</span> {fmtPrice(quote.open)}
                </span>
              )}
              <span>
                <span className="text-text-faint">H</span> {fmtPrice(quote.high)}
              </span>
              <span>
                <span className="text-text-faint">L</span> {fmtPrice(quote.low)}
              </span>
              <span>
                <span className="text-text-faint">Prev</span>{" "}
                {fmtPrice(quote.prevClose)}
              </span>
            </span>
          </>
        )}
      </div>

      {/* Crypto perp extras (Hyperliquid) */}
      {quote?.venue === "Hyperliquid" && (
        <div className="num flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-1 text-[11px] text-text-dim">
          {quote.funding != null && (
            <span>
              <span className="text-text-faint">Funding</span>{" "}
              <span className={colorClass(quote.funding)}>
                {(quote.funding * 100).toFixed(4)}%
              </span>
            </span>
          )}
          {quote.openInterestUsd != null && quote.openInterestUsd > 0 && (
            <span>
              <span className="text-text-faint">OI</span>{" "}
              {fmtMktCap(quote.openInterestUsd)}
            </span>
          )}
          {quote.volumeUsd != null && quote.volumeUsd > 0 && (
            <span>
              <span className="text-text-faint">24h Vol</span>{" "}
              {fmtMktCap(quote.volumeUsd)}
            </span>
          )}
          <span className="ml-auto text-[10px] uppercase tracking-wider text-accent-2">
            Hyperliquid
          </span>
        </div>
      )}

      {/* Unified chart engine for all symbols (US + international) */}
      <div className="relative min-w-0 flex-1 overflow-hidden">
        <LightweightChart symbol={symbol} />
      </div>
    </div>
  );
}
