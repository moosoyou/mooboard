"use client";

import { useState } from "react";
import { useNews } from "@/lib/hooks";
import { timeAgo } from "@/lib/format";

export function NewsFeed({ symbol }: { symbol: string }) {
  const [scope, setScope] = useState<"market" | "symbol">("market");
  const activeSymbol = scope === "symbol" ? symbol : undefined;
  const { data: news, isLoading, isError } = useNews(activeSymbol);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 border-b border-border px-3 py-2">
        <span className="mr-auto text-[10px] uppercase tracking-wider text-text-faint">
          News
        </span>
        <button
          onClick={() => setScope("market")}
          className={`rounded px-2 py-0.5 text-[11px] font-medium ${
            scope === "market"
              ? "bg-panel-2 text-text"
              : "text-text-faint hover:text-text-dim"
          }`}
        >
          Market
        </button>
        <button
          onClick={() => setScope("symbol")}
          className={`num rounded px-2 py-0.5 text-[11px] font-medium ${
            scope === "symbol"
              ? "bg-panel-2 text-text"
              : "text-text-faint hover:text-text-dim"
          }`}
        >
          {symbol}
        </button>
      </div>
      <div className="flex-1 overflow-y-auto">
        {isLoading && (
          <div className="px-3 py-4 text-xs text-text-faint">Loading news…</div>
        )}
        {isError && (
          <div className="px-3 py-4 text-xs text-down">Failed to load news.</div>
        )}
        {!isLoading && news?.length === 0 && (
          <div className="px-3 py-4 text-xs text-text-faint">
            No recent headlines.
          </div>
        )}
        {news?.map((n, i) => (
          <a
            key={`${n.id}-${i}`}
            href={n.url}
            target="_blank"
            rel="noopener noreferrer"
            className="block border-b border-border/40 px-3 py-2.5 hover:bg-panel-2/60"
          >
            <div className="flex items-center gap-2 text-[10px] text-text-faint">
              <span className="uppercase tracking-wide text-accent-2">
                {n.source}
              </span>
              <span>·</span>
              <span className="num">{timeAgo(n.datetime)}</span>
              {n.related && scope === "market" && (
                <span className="num ml-auto truncate text-text-faint">
                  {n.related.split(",").slice(0, 2).join(" ")}
                </span>
              )}
            </div>
            <div className="mt-1 text-[13px] leading-snug text-text">
              {n.headline}
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}
