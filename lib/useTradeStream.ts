"use client";

import { useEffect, useRef, useState } from "react";

interface StreamState {
  /** Latest streamed price per symbol. */
  prices: Record<string, number>;
  /** Whether the server reported an active upstream socket. */
  streaming: boolean;
  /** epoch ms of the last applied tick (0 until the first tick). */
  lastUpdate: number;
}

/**
 * Subscribes to the SSE trade stream for the given symbols and returns the
 * latest price per symbol. Reconnects on symbol changes. Purely additive — if
 * the stream is idle (market closed / no key), callers fall back to polling.
 */
export function useTradeStream(symbols: string[]): StreamState {
  const key = symbols.join(",");
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [streaming, setStreaming] = useState(false);
  const [lastUpdate, setLastUpdate] = useState(0);
  const bufferRef = useRef<Record<string, number>>({});

  useEffect(() => {
    if (!key) return;
    const es = new EventSource(`/api/stream?symbols=${encodeURIComponent(key)}`);

    es.addEventListener("status", (e) => {
      try {
        const d = JSON.parse((e as MessageEvent).data);
        setStreaming(!!d.streaming);
      } catch {
        /* ignore */
      }
    });

    es.addEventListener("trade", (e) => {
      try {
        const d = JSON.parse((e as MessageEvent).data);
        if (d.symbol && typeof d.price === "number") {
          bufferRef.current[d.symbol] = d.price;
        }
      } catch {
        /* ignore */
      }
    });

    es.onerror = () => setStreaming(false);

    // Flush buffered ticks to state at a steady cadence (avoids re-render storms).
    const flush = setInterval(() => {
      if (Object.keys(bufferRef.current).length) {
        setPrices((prev) => ({ ...prev, ...bufferRef.current }));
        bufferRef.current = {};
        setLastUpdate(Date.now());
      }
    }, 1000);

    return () => {
      clearInterval(flush);
      es.close();
    };
  }, [key]);

  return { prices, streaming, lastUpdate };
}
