"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

interface Status {
  quotes: string;
  news: string;
  charts: string;
  live: boolean;
}

export function StatusBanner() {
  const [dismissed, setDismissed] = useState(false);
  const { data } = useQuery<Status>({
    queryKey: ["status"],
    queryFn: () => fetch("/api/status").then((r) => r.json()),
    staleTime: Infinity,
  });

  if (!data || dismissed) return null;
  // Only quotes/news depend on the key; charts are keyless (Yahoo Finance /
  // Hyperliquid via /api/candles), so the banner hides once quotes go live.
  if (data.quotes === "live") return null;

  return (
    <div className="flex items-center gap-2 border-b border-accent/30 bg-accent/10 px-4 py-1.5 text-data text-accent">
      <span className="font-semibold">DEMO DATA</span>
      <span className="text-accent/80">
        Quotes &amp; news are simulated. Add a free{" "}
        <code className="rounded bg-black/30 px-1">FINNHUB_API_KEY</code> in{" "}
        <code className="rounded bg-black/30 px-1">.env.local</code> and restart to
        go live. (Charts need no key — they already use real Yahoo Finance /
        Hyperliquid candles.)
      </span>
      <button
        onClick={() => setDismissed(true)}
        className="ml-auto text-accent/60 hover:text-accent"
      >
        ✕
      </button>
    </div>
  );
}
