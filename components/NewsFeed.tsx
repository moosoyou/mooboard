"use client";

import { useMemo, useState } from "react";
import { useNews } from "@/lib/hooks";
import { timeAgo } from "@/lib/format";
import type { NewsItem } from "@/lib/types";

type Cat = "all" | "macro" | "regional" | "company" | "symbol";

const MACRO_RE =
  /\b(fed|federal reserve|inflation|interest rate|rate cut|rate hike|rate decision|central bank|gdp|recession|cpi|ppi|unemployment|payrolls?|jobs report|tariffs?|trade war|treasur(y|ies)|bond yields?|monetary|fiscal|stimulus|the economy|economic (data|growth|outlook)|dollar index|crude|oil prices?|opec|ecb|boj|sanctions?|geopolit|war\b|ceasefire|election|summit)\b/i;
const REGION_RE =
  /\b(china|chinese|hong kong|korea|korean|japan|japanese|asia|asian|europe|european|eurozone|germany|france|britain|u\.?k\.?|india|taiwan|singapore|brazil|russia|middle east|emerging markets?)\b/i;
const COMPANY_RE =
  /\b(inc|incorporated|corp|corporation|ltd|limited|plc|holdings|shares|earnings|quarterly|q[1-4] (results|earnings)|stock|ipo|merger|acquisition|buyback|dividend|ceo|cfo|guidance|profit|revenue|launches?|unveils?|recall)\b/i;

function classify(item: NewsItem): "macro" | "regional" | "company" {
  const t = `${item.headline} ${item.summary ?? ""}`;
  if (MACRO_RE.test(t)) return "macro";
  if (REGION_RE.test(t)) return "regional";
  if ((item.related && /[A-Za-z]/.test(item.related)) || COMPANY_RE.test(t))
    return "company";
  return "macro"; // world / general news defaults to macro, not company
}

export function NewsFeed({ symbol }: { symbol: string }) {
  const [cat, setCat] = useState<Cat>("all");
  const market = useNews(undefined);
  const company = useNews(symbol);

  const usingSymbol = cat === "symbol";
  const { data, isLoading, isError } = usingSymbol ? company : market;

  const items = useMemo(() => {
    const list = data ?? [];
    if (usingSymbol || cat === "all") return list;
    return list.filter((n) => classify(n) === cat);
  }, [data, cat, usingSymbol]);

  const chips: { id: Cat; label: string }[] = [
    { id: "all", label: "All" },
    { id: "macro", label: "Macro" },
    { id: "regional", label: "Regional" },
    { id: "company", label: "Company" },
    { id: "symbol", label: symbol },
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-1 border-b border-border px-3 py-2">
        <span className="mr-1 text-[10px] uppercase tracking-wider text-text-faint">
          News
        </span>
        {chips.map((c) => (
          <button
            key={c.id}
            onClick={() => setCat(c.id)}
            className={`num rounded px-2 py-0.5 text-[11px] font-medium ${
              cat === c.id
                ? "bg-panel-2 text-text"
                : "text-text-faint hover:text-text-dim"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto">
        {isLoading && (
          <div className="px-3 py-4 text-xs text-text-faint">Loading news…</div>
        )}
        {isError && (
          <div className="px-3 py-4 text-xs text-down">Failed to load news.</div>
        )}
        {!isLoading && items.length === 0 && (
          <div className="px-3 py-4 text-xs text-text-faint">
            No {cat === "all" ? "" : cat + " "}headlines right now.
          </div>
        )}
        {items.map((n, i) => (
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
              {!usingSymbol && (
                <span className="ml-auto rounded bg-panel-2 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-text-faint">
                  {classify(n)}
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
