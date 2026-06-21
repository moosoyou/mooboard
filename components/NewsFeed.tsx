"use client";

import { useMemo, useState } from "react";
import { useNews } from "@/lib/hooks";
import { timeAgo } from "@/lib/format";
import type { NewsItem } from "@/lib/types";

type Cat = "all" | "macro" | "regional" | "company" | "symbol";

// Explicit single-company signals — checked first so company news about a
// company in a covered region is tagged "company", not "regional".
const COMPANY_RE =
  /\b(inc|incorporated|corp|corporation|ltd|limited|plc|llc|holdings|shares of|earnings|quarterly|q[1-4] (results|earnings)|results beat|results miss|ipo|merger|acquisitions?|takeover|buyback|dividend|guidance|price target|downgrade[sd]?|upgrade[sd]?|analysts?|ceo|cfo|layoffs?|restructuring|unveils?|launches?|recall|lawsuit|fda (approval|clearance)|patent|drug trial|phase [1-3])\b/i;

// Region / specific-market news (foreign markets — US/global stays macro).
const REGION_RE =
  /\b(china|chinese|beijing|shanghai|shenzhen|yuan|renminbi|hang seng|hong kong|korea|korean|kospi|kosdaq|samsung|japan|japanese|nikkei|\byen\b|taiwan|taiwanese|tsmc|india|indian|sensex|nifty|singapore|indonesia|vietnam|thailand|\basia\b|asian|asia.pacific|apac|emerging markets?|europe|european|euro ?zone|euro area|germany|german|\bdax\b|france|french|britain|british|\bftse\b|italy|spain|australia|\basx\b)\b/i;

// World economics & global policy / geopolitics.
const MACRO_RE =
  /\b(fed|federal reserve|fomc|ecb|boj|pboc|bank of england|central bank|interest rates?|rate (cut|hike|decision)s?|basis points?|monetary policy|quantitative (easing|tightening)|hawkish|dovish|inflation|deflation|disinflation|cpi|ppi|pce|gdp|recession|economic (data|growth|outlook|slowdown)|\bpmi\b|\bism\b|unemployment|jobless claims|nonfarm|payrolls?|jobs report|labou?r market|treasur(y|ies)|bond yields?|yield curve|dollar index|\bdxy\b|tariffs?|trade war|trade deal|sanctions?|fiscal|stimulus|debt ceiling|budget deficit|government shutdown|\bopec\b|crude|oil prices?|gold prices?|geopolit\w*|ceasefire|\bwar\b|conflict|summit|election)\b/i;

function classify(item: NewsItem): "macro" | "regional" | "company" {
  const t = `${item.headline} ${item.summary ?? ""}`;
  // A non-empty related-ticker on a *company* news item is a strong signal.
  if (item.related && /^[A-Za-z]/.test(item.related.trim())) return "company";
  if (COMPANY_RE.test(t)) return "company";
  if (REGION_RE.test(t)) return "regional";
  if (MACRO_RE.test(t)) return "macro";
  return "macro"; // world / general news defaults to macro
}

export function NewsFeed({
  symbol,
  assetClass = "equity",
}: {
  symbol: string;
  assetClass?: "equity" | "crypto";
}) {
  const isCrypto = assetClass === "crypto";
  const [cat, setCat] = useState<Cat>("all");
  const market = useNews(undefined, assetClass);
  const company = useNews(symbol, assetClass);

  const usingSymbol = cat === "symbol";
  const { data, isLoading, isError } = usingSymbol ? company : market;

  const items = useMemo(() => {
    const list = data ?? [];
    // Crypto news is already asset-scoped server-side (general / per-coin feed).
    if (isCrypto || usingSymbol || cat === "all") return list;
    return list.filter((n) => classify(n) === cat);
  }, [data, cat, usingSymbol, isCrypto]);

  const shortSym = symbol.replace(/-USD$|-XYZ$/i, "");
  const chips: { id: Cat; label: string }[] = isCrypto
    ? [
        { id: "all", label: "All Crypto" },
        { id: "symbol", label: shortSym },
      ]
    : [
        { id: "all", label: "All" },
        { id: "macro", label: "Macro" },
        { id: "regional", label: "Regional" },
        { id: "company", label: "Company" },
        { id: "symbol", label: shortSym },
      ];

  // Context line under the chips: market-wide feed vs. a single ticker.
  const scopeLabel = usingSymbol
    ? `News for ${shortSym}`
    : isCrypto
      ? "Crypto market news"
      : cat === "all"
        ? "Market-wide news"
        : `${cat[0].toUpperCase()}${cat.slice(1)} news`;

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
      <div className="flex items-center justify-between border-b border-border/60 px-3 py-1">
        <span className="text-[10px] uppercase tracking-wider text-text-dim">
          {scopeLabel}
        </span>
        {usingSymbol && (
          <span className="text-[9px] uppercase tracking-wide text-text-faint">
            ticker-specific
          </span>
        )}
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
              {!usingSymbol && !isCrypto && (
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
