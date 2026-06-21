"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

interface Status {
  quotes: string;
  news: string;
  live: boolean;
}

/** NYSE regular-session state from the wall clock (Eastern time). */
function usSession(now: Date): { label: string; tone: "open" | "ext" | "closed" } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const wd = get("weekday");
  const mins = (Number(get("hour")) % 24) * 60 + Number(get("minute"));
  if (wd === "Sat" || wd === "Sun") return { label: "US market closed", tone: "closed" };
  if (mins >= 570 && mins < 960) return { label: "US market open", tone: "open" }; // 9:30–16:00
  if (mins >= 240 && mins < 570) return { label: "US pre-market", tone: "ext" }; // 4:00–9:30
  if (mins >= 960 && mins < 1200) return { label: "US after-hours", tone: "ext" }; // 16:00–20:00
  return { label: "US market closed", tone: "closed" };
}

function ago(ms: number): string {
  if (!ms) return "";
  const s = Math.floor((Date.now() - ms) / 1000);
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
}: {
  streaming: boolean;
  lastUpdate: number;
  pollSeconds?: number;
}) {
  const { data } = useQuery<Status>({
    queryKey: ["status"],
    queryFn: () => fetch("/api/status").then((r) => r.json()),
    staleTime: Infinity,
  });
  // Re-render each second so the session badge + freshness stay current.
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const demo = data ? !data.live : false;
  const session = usSession(new Date());
  const sessionColor =
    session.tone === "open" ? "var(--up)" : session.tone === "ext" ? "var(--accent)" : "var(--text-faint)";

  // "LIVE" only when the socket is actually delivering recent ticks — a
  // connected-but-idle stream (e.g. market closed) reads as DELAYED/polling,
  // so the badge never contradicts the session indicator.
  const recentTick = lastUpdate > 0 && Date.now() - lastUpdate < 60_000;
  const live = streaming && recentTick;
  const mode = demo
    ? { label: "DEMO", color: "var(--accent-2)", title: "Simulated data — no API key configured." }
    : live
      ? { label: "LIVE", color: "var(--up)", title: "Real-time streaming via WebSocket." }
      : { label: "DELAYED", color: "var(--text-faint)", title: `Polling quotes every ${pollSeconds}s (no live ticks right now).` };

  const freshness = demo
    ? "simulated"
    : live
      ? `updated ${ago(lastUpdate)}`
      : `polling ${pollSeconds}s`;

  return (
    <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider">
      {/* Market session */}
      <span className="hidden items-center gap-1.5 xl:flex" title="US (NYSE) regular trading session">
        <span
          className="inline-block h-1.5 w-1.5 rounded-full"
          style={{ background: sessionColor, boxShadow: session.tone === "open" ? `0 0 6px ${sessionColor}` : "none" }}
        />
        <span className="text-text-faint">{session.label}</span>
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
