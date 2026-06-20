"use client";

import { useEffect, useId, useRef } from "react";
import { useQuotes } from "@/lib/hooks";
import { colorClass, fmtChange, fmtPct, fmtPrice } from "@/lib/format";

declare global {
  interface Window {
    TradingView?: { widget: new (config: Record<string, unknown>) => unknown };
  }
}

let tvScriptPromise: Promise<void> | null = null;
function loadTradingView(): Promise<void> {
  if (tvScriptPromise) return tvScriptPromise;
  tvScriptPromise = new Promise((resolve) => {
    if (window.TradingView) return resolve();
    const script = document.createElement("script");
    script.src = "https://s3.tradingview.com/tv.js";
    script.async = true;
    script.onload = () => resolve();
    document.head.appendChild(script);
  });
  return tvScriptPromise;
}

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

  const rawId = useId().replace(/[:]/g, "");
  const containerId = `tv_${rawId}`;
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    loadTradingView().then(() => {
      if (cancelled || !containerRef.current || !window.TradingView) return;
      containerRef.current.innerHTML = "";
      new window.TradingView.widget({
        container_id: containerId,
        autosize: true,
        symbol,
        interval: "D",
        timezone: "America/New_York",
        theme: "dark",
        style: "1", // candlesticks
        locale: "en",
        enable_publishing: false,
        allow_symbol_change: true,
        hide_side_toolbar: false,
        backgroundColor: "#07090d",
        gridColor: "rgba(28,36,48,0.5)",
        toolbar_bg: "#0d1117",
        studies: ["STD;SMA"],
        withdateranges: true,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [symbol, containerId]);

  return (
    <div className="flex h-full flex-col">
      {/* Header — live quote from Finnhub, consistent with the watchlist */}
      <div className="flex flex-wrap items-baseline gap-3 border-b border-border px-4 py-2.5">
        <span className="num text-lg font-bold text-text">{symbol}</span>
        {quote && quote.price > 0 && (
          <>
            <span className="num text-lg text-text">{fmtPrice(quote.price)}</span>
            <span className={`num text-sm ${colorClass(quote.change)}`}>
              {fmtChange(quote.change)} ({fmtPct(quote.changePct)})
            </span>
            <span className="num ml-auto hidden gap-4 text-[11px] text-text-dim sm:flex">
              <span>
                <span className="text-text-faint">O</span> {fmtPrice(quote.open)}
              </span>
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

      {/* TradingView Advanced Chart */}
      <div className="relative flex-1">
        <div id={containerId} ref={containerRef} className="absolute inset-0" />
      </div>
    </div>
  );
}
