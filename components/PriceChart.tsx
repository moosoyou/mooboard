"use client";

import { useEffect, useId, useRef } from "react";
import { useQuotes } from "@/lib/hooks";
import { colorClass, fmtChange, fmtPct, fmtPrice } from "@/lib/format";
import { LightweightChart } from "./LightweightChart";

declare global {
  interface Window {
    TradingView?: { widget: new (config: Record<string, unknown>) => unknown };
  }
}

/** Map our symbols (e.g. "2269.HK") to TradingView exchange-prefixed symbols
 * (e.g. "HKEX:2269") so the chart resolves international listings. */
const TV_EXCHANGE: Record<string, string> = {
  HK: "HKEX", T: "TSE", SS: "SSE", SZ: "SZSE", L: "LSE", TW: "TWSE",
  KS: "KRX", PA: "EURONEXT", DE: "XETR", SW: "SIX", AS: "EURONEXT",
  TO: "TSX", NS: "NSE", BO: "BSE", MI: "MIL", MC: "BME", AX: "ASX",
  SI: "SGX",
};

function tvSymbol(symbol: string): string {
  const dot = symbol.lastIndexOf(".");
  if (dot === -1) return symbol;
  const base = symbol.slice(0, dot);
  const exchange = TV_EXCHANGE[symbol.slice(dot + 1).toUpperCase()];
  if (!exchange) return symbol;
  // HKEX tickers drop leading zeros (0700 -> 700).
  const code = exchange === "HKEX" ? String(parseInt(base, 10)) : base;
  return `${exchange}:${code}`;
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

  // International symbols (e.g. .HK) can't render in the free TradingView
  // widget, so we draw them ourselves from Yahoo candles.
  const international = symbol.includes(".");

  const rawId = useId().replace(/[:]/g, "");
  const containerId = `tv_${rawId}`;
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (international) return;
    let cancelled = false;
    loadTradingView().then(() => {
      if (cancelled || !containerRef.current || !window.TradingView) return;
      containerRef.current.innerHTML = "";
      new window.TradingView.widget({
        container_id: containerId,
        autosize: true,
        symbol: tvSymbol(symbol),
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
  }, [symbol, containerId, international]);

  return (
    <div className="flex h-full flex-col">
      {/* Header — live quote from Finnhub, consistent with the watchlist */}
      <div className="flex flex-wrap items-baseline gap-3 border-b border-border px-4 py-2.5">
        <span className="num text-lg font-bold text-text">{symbol}</span>
        {quote?.name && (
          <span className="max-w-[220px] truncate text-xs text-text-dim">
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

      {/* Chart body: TradingView for US, self-hosted for international */}
      {international ? (
        <div className="relative flex-1">
          <LightweightChart symbol={symbol} />
        </div>
      ) : (
        <div className="relative flex-1">
          <div id={containerId} ref={containerRef} className="absolute inset-0" />
        </div>
      )}
    </div>
  );
}
