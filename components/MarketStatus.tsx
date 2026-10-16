"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { contextSession, marketOfContext, type BoardContext } from "@/lib/marketSession";

interface Status {
  quotes: string;
  news: string;
  live: boolean;
}

function ago(ms: number, now: number): string {
  if (!ms) return "";
  const s = Math.floor((now - ms) / 1000);
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  return `${Math.floor(s / 60)}m ago`;
}

/**
 * Header status cluster. Separates three independent facts that were previously
 * conflated: (1) market session, (2) how data is being delivered (live stream /
 * delayed polling / demo), and (3) quote freshness.
 */
export function MarketStatus({
  streaming,
  lastUpdate,
  pollSeconds = 15,
  context,
}: {
  streaming: boolean;
  lastUpdate: number;
  pollSeconds?: number;
  /** Current board/symbol/region — drives the contextual session label. */
  context: BoardContext;
}) {
  const { data } = useQuery<Status>({
    queryKey: ["status"],
    queryFn: () => fetch("/api/status").then((r) => r.json()),
    staleTime: Infinity,
  });
  // The clock is read only after mount, then each second, so the session
  // badge and freshness stay current. The page is prerendered at build time:
  // a session read on the server is the build's, and a label that differs in
  // the browser fails hydration (React #418), which re-renders the whole page
  // and drops <html data-theme>. Until mount the session is left out (as the
  // header Clock does).
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const demo = data ? !data.live : false;
  const session = now ? contextSession(context, now) : null;
  const nowMs = now?.getTime() ?? 0;
  const sessionColor =
    session?.state === "open" ? "var(--up)" : session?.state === "closed" ? "var(--text-faint)" : "var(--text-dim)";

  // The live stream is US-equity only (Finnhub WS). "LIVE" therefore applies
  // solely when the current context is US equities AND ticks are flowing —
  // every other context (crypto, intl, FX, heatmap, mixed) is honestly DELAYED
  // (polled). This keeps the global data badge truthful per asset class.
  const recentTick = now != null && lastUpdate > 0 && nowMs - lastUpdate < 60_000;
  const live = !demo && streaming && recentTick && marketOfContext(context) === "us";
  const mode = demo
    ? { label: "DEMO", color: "var(--accent-2)", title: "Simulated data — no API key configured." }
    : live
      ? { label: "LIVE", color: "var(--up)", title: "Real-time streaming via WebSocket." }
      : { label: "DELAYED", color: "var(--text-faint)", title: `Polling quotes every ${pollSeconds}s (no live ticks right now).` };

  const freshness = demo
    ? "simulated"
    : live
      ? `updated ${ago(lastUpdate, nowMs)}`
      : `polling ${pollSeconds}s`;

  return (
    <div className="flex items-center gap-2 text-label uppercase tracking-wider">
      {/* Market session — scoped to the current board/symbol/region */}
      <span className="hidden items-center gap-1.5 xl:flex" title="Trading session for the current context">
        {session && session.state !== "na" && (
          <span
            className="inline-block h-1.5 w-1.5 rounded-full"
            style={{ background: sessionColor, boxShadow: session.state === "open" ? `0 0 6px ${sessionColor}` : "none" }}
          />
        )}
        {session && <span className="text-text-faint normal-case">{session.label}</span>}
      </span>
      {/* Data mode */}
      <span className="flex items-center gap-1.5" title={mode.title}>
        <span
          className="inline-block h-1.5 w-1.5 rounded-full"
          style={{ background: mode.color, boxShadow: live ? `0 0 6px ${mode.color}` : "none" }}
        />
        <span style={{ color: mode.color }}>{mode.label}</span>
      </span>
      {/* Freshness */}
      <span className="hidden text-text-faint normal-case lg:inline">· {freshness}</span>
    </div>
  );
}
