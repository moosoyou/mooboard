"use client";

import { useMemo, useState } from "react";
import { useQuotes } from "@/lib/hooks";
import { KBEAUTY_COMPANIES, UNIVERSE_REVIEWED_ON } from "@/lib/kbeauty/universe";
import { allBrandsAsOf, buildIndex, staleCompanies } from "@/lib/kbeauty/bridge";
import type { BrandResolution, Confidence, Expression, Tier } from "@/lib/kbeauty/types";

/**
 * K-Beauty · Universe — the brand -> company -> ticker map, rendered honestly.
 *
 * This is the join key the rest of the K-beauty work hangs off: shelf and
 * registration signals are only actionable once you know whose P&L they land
 * in, or that they land in nobody's you can buy. So tradability is rendered as
 * a first-class badge, evidence strength is always visible, and an
 * unestablished parent says so rather than showing a plausible guess.
 */

const EXPRESSION_LABEL: Record<Expression, string> = {
  direct: "DIRECT",
  diluted: "DILUTED",
  none_private: "NO TRADABLE EXPRESSION",
  ipo_pending: "IPO PENDING",
  unresolved: "PARENT NOT VERIFIED",
};

const EXPRESSION_CLASS: Record<Expression, string> = {
  direct: "border-accent-2/50 text-accent-2",
  diluted: "border-accent-2/30 text-accent-2/80",
  none_private: "border-border text-text-faint",
  ipo_pending: "border-accent-3/40 text-accent-3",
  unresolved: "border-accent-3/50 text-accent-3",
};

const CONFIDENCE_DOT: Record<Confidence, string> = {
  verified: "bg-accent-2",
  likely: "bg-accent-2/50",
  uncertain: "bg-accent-3",
  unresolved: "bg-text-faint",
};

const TIER_LABEL: Record<Tier, string> = {
  brand_owner: "Brand owners",
  odm_oem: "ODM / OEM",
  distributor: "Distribution / export",
  retailer: "Retail",
  packaging: "Packaging & components",
  conglomerate: "Holding companies",
};

const TIER_ORDER: Tier[] = [
  "brand_owner",
  "odm_oem",
  "distributor",
  "retailer",
  "packaging",
  "conglomerate",
];

type Filter = "all" | "tradable" | "private" | "unverified";

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function KBeautyUniversePanel({ onSelect }: { onSelect?: (symbol: string) => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const today = todayIso();

  const index = useMemo(() => buildIndex(KBEAUTY_COMPANIES), []);
  const rows = useMemo(() => allBrandsAsOf(index, today), [index, today]);
  const stale = useMemo(() => staleCompanies(KBEAUTY_COMPANIES, today), [today]);

  // Live prices for every listed name in the map — reuses the existing
  // first-party batch endpoint, which already handles .KS/.KQ via Yahoo.
  const tickers = useMemo(
    () => [...new Set(KBEAUTY_COMPANIES.map((c) => c.ticker).filter((t): t is string => !!t))],
    [],
  );
  const quotesQ = useQuotes(tickers.slice(0, 30));
  const quoteBy = useMemo(() => {
    const m = new Map<string, { changePct: number; price: number }>();
    for (const q of quotesQ.data ?? []) m.set(q.symbol, { changePct: q.changePct, price: q.price });
    return m;
  }, [quotesQ.data]);

  const filtered = useMemo(
    () =>
      rows.filter((r) =>
        filter === "all"
          ? true
          : filter === "tradable"
            ? r.expression === "direct" || r.expression === "diluted"
            : filter === "private"
              ? r.expression === "none_private" || r.expression === "ipo_pending"
              : r.confidence === "uncertain" || r.expression === "unresolved",
      ),
    [rows, filter],
  );

  const byTier = useMemo(() => {
    const m = new Map<Tier, BrandResolution[]>();
    for (const r of filtered) {
      const list = m.get(r.company.tier) ?? [];
      list.push(r);
      m.set(r.company.tier, list);
    }
    return m;
  }, [filtered]);

  const counts = useMemo(
    () => ({
      brands: rows.length,
      companies: new Set(rows.map((r) => r.company.id)).size,
      tradable: rows.filter((r) => r.expression === "direct" || r.expression === "diluted").length,
      private: rows.filter((r) => r.expression === "none_private" || r.expression === "ipo_pending").length,
      unverified: rows.filter((r) => r.confidence === "uncertain" || r.expression === "unresolved").length,
    }),
    [rows],
  );

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <header className="shrink-0 border-b border-border px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="text-sm font-semibold text-text">K-Beauty · Universe</h2>
          <span className="text-[10px] uppercase tracking-wider text-text-faint">
            {counts.brands} brands · {counts.companies} companies · map reviewed {UNIVERSE_REVIEWED_ON}
          </span>
        </div>
        <p className="mt-1 text-[11px] leading-snug text-text-dim">
          Brand → owning company → ticker, effective-dated. A brand only matters to a position once
          you know whose P&amp;L it lands in — or that it lands in none you can buy.
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-1">
          {(
            [
              ["all", `All ${counts.brands}`],
              ["tradable", `Tradable ${counts.tradable}`],
              ["private", `Private ${counts.private}`],
              ["unverified", `Needs verify ${counts.unverified}`],
            ] as [Filter, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`rounded border px-2 py-0.5 text-[10px] uppercase tracking-wider transition-colors ${
                filter === id
                  ? "border-accent-2/50 bg-panel-2 text-text"
                  : "border-border text-text-faint hover:text-text-dim"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {(stale.length > 0 || quotesQ.isError) && (
          <p className="mt-2 text-[10px] text-accent-3">
            {stale.length > 0 && `${stale.length} mapping${stale.length === 1 ? "" : "s"} past review date — confidence downgraded. `}
            {quotesQ.isError && "Quotes unavailable — prices not shown (the map itself is unaffected)."}
          </p>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {TIER_ORDER.filter((t) => byTier.has(t)).map((tier) => (
          <section key={tier}>
            <h3 className="sticky top-0 z-[1] border-y border-border bg-panel-2 px-4 py-1 text-[10px] font-semibold uppercase tracking-wider text-text-dim">
              {TIER_LABEL[tier]}
            </h3>
            <ul>
              {byTier.get(tier)!.map((r) => {
                const q = r.company.ticker ? quoteBy.get(r.company.ticker) : undefined;
                const clickable = !!(onSelect && r.company.ticker);
                return (
                  <li
                    key={`${r.company.id}-${r.brand}`}
                    className={`grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 border-b border-border/40 px-4 py-2 ${
                      clickable ? "cursor-pointer hover:bg-panel-2/50" : ""
                    }`}
                    onClick={clickable ? () => onSelect!(r.company.ticker!) : undefined}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span
                          aria-hidden
                          className={`mt-1 size-1.5 shrink-0 rounded-full ${CONFIDENCE_DOT[r.confidence]}`}
                        />
                        <span className="sr-only">{r.confidence} confidence:</span>
                        <span className="text-[13px] font-semibold text-text">{r.brand}</span>
                        {r.ownership.brandKo && (
                          <span className="text-[10px] text-text-faint">{r.ownership.brandKo}</span>
                        )}
                        <span className="text-[11px] text-text-dim">
                          {r.company.nameEn}
                          {r.company.ticker ? ` · ${r.company.ticker}` : ""}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-3.5 text-[10px] text-text-faint">
                        <span
                          className={`rounded-full border px-1.5 py-px font-semibold ${EXPRESSION_CLASS[r.expression]}`}
                        >
                          {EXPRESSION_LABEL[r.expression]}
                        </span>
                        <span>{ownershipText(r)}</span>
                        {r.readThrough?.map((rt) => {
                          const via = KBEAUTY_COMPANIES.find((c) => c.id === rt.companyId);
                          if (!via) return null;
                          return (
                            <span key={rt.companyId} className="text-text-dim">
                              via {via.nameEn}
                              {via.ticker ? ` ${via.ticker}` : ""} ({rt.relation}
                              {rt.disclosed ? "" : ", reported"})
                            </span>
                          );
                        })}
                        {r.ownership.source && (
                          <a
                            href={r.ownership.source}
                            target="_blank"
                            rel="noreferrer noopener"
                            onClick={(e) => e.stopPropagation()}
                            className="underline decoration-dotted hover:text-text-dim"
                          >
                            source
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      {q ? (
                        <span
                          className={`num text-[11px] ${q.changePct > 0 ? "text-up" : q.changePct < 0 ? "text-down" : "text-text-dim"}`}
                        >
                          {q.changePct > 0 ? "+" : ""}
                          {q.changePct.toFixed(2)}%
                        </span>
                      ) : (
                        <span className="text-[11px] text-text-faint">—</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        {filtered.length === 0 && (
          <p className="px-4 py-6 text-[12px] text-text-dim">No brands match this filter.</p>
        )}
      </div>
    </div>
  );
}

/** Plain-language ownership line — states the stake and whether it consolidates,
 *  because that is what decides if the brand reaches reported revenue. */
function ownershipText(r: BrandResolution): string {
  const o = r.ownership;
  const parts: string[] = [];
  if (o.stakePct != null) {
    parts.push(`${o.stakePct}% stake`);
    parts.push(o.consolidated ? "consolidated" : "equity-method");
  } else if (r.company.listed) {
    parts.push("wholly owned");
  }
  if (o.from) parts.push(`since ${o.from}`);
  if (!r.company.listed && r.company.ipoStatus) parts.push(r.company.ipoStatus);
  return parts.join(" · ") || "—";
}
