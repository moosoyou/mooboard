"use client";

import { useMemo, useState } from "react";
import { diffShelf, type ShelfCapture, type ShelfRow } from "@/lib/kbeauty/shelf";
import { buildIndex, exposureOf, resolveBrand } from "@/lib/kbeauty/bridge";
import { KBEAUTY_COMPANIES } from "@/lib/kbeauty/universe";
import { silicon2Universe } from "@/lib/kbeauty/silicon2Ranking";
import { MARKET_LABEL, productUrl } from "@/lib/kbeauty/marketplaces";
import type { BrandResolution } from "@/lib/kbeauty/types";
import { EXPRESSION_CHIP, isTradable } from "@/lib/kbeauty/signal";
import { BrandName, CompanyName } from "./ReferenceLinks";

/**
 * Charting SKUs — pick a brand, see its products.
 *
 * Left rail is the brand roster with its SKU count (the same "브랜드별 품목 수"
 * roll-up a desk analyst reads first). Selecting a brand shows ITS products
 * grouped by marketplace, because a brand's story is cross-market: d'Alba owns
 * Spain and barely registers in the US, and that only shows when its markets
 * sit next to each other.
 *
 * "All brands" falls back to a single-market view, since an unfiltered
 * cross-market list would imply a comparability between a #1 in ES and a #1 in
 * US that does not exist.
 */

/**
 * Rank band as a NEUTRAL ramp — prominent = high rank.
 *
 * This used to be a hard-coded blue ramp, identical in both themes, on every
 * SKU. With blue now meaning "you can buy it", a blue badge on every row would
 * say that about Biodance and Anua too, and drown out the SKUs it is true of.
 * The rank band stays readable in lightness alone; the blue ring is reserved for
 * the ones that are actually tradable.
 */
function rankTone(rank: number): string {
  if (rank <= 10) return "bg-text text-panel";
  if (rank <= 50) return "bg-text-dim text-panel";
  return "bg-panel-2 text-text-dim";
}

interface Item {
  row: ShelfRow;
  res: BrandResolution | null;
  market: string;
}

export function ShelfGallery({
  captures,
  priors,
  onSelect,
}: {
  captures: Record<string, ShelfCapture>;
  priors?: Record<string, ShelfCapture>;
  onSelect?: (symbol: string) => void;
}) {
  const markets = useMemo(() => Object.keys(captures), [captures]);
  const [market, setMarket] = useState<string>(markets[0]);
  const [brand, setBrand] = useState<string | null>(null);
  const idx = useMemo(() => buildIndex(KBEAUTY_COMPANIES), []);
  const coverage = useMemo(() => new Set(silicon2Universe()), []);

  const perMarket = useMemo(
    () => Object.fromEntries(markets.map((m) => [m, diffShelf(captures[m], priors?.[m] ?? null).diff])),
    [captures, priors, markets],
  );

  /** Every attributed SKU across every marketplace. */
  const all = useMemo<Item[]>(
    () =>
      markets.flatMap((m) =>
        perMarket[m].rows
          .filter((r) => r.brand)
          .map((r) => ({ row: r, res: resolveBrand(idx, r.brand!, captures[m].date), market: m })),
      ),
    [markets, perMarket, idx, captures],
  );

  /** Brand roster: total SKUs and per-market breakdown. */
  const roster = useMemo(() => {
    const acc = new Map<string, { brand: string; res: BrandResolution | null; total: number; byMarket: Record<string, number>; best: number }>();
    for (const it of all) {
      const b = it.row.brand!;
      const e = acc.get(b) ?? { brand: b, res: it.res, total: 0, byMarket: {}, best: 999 };
      e.total += 1;
      e.byMarket[it.market] = (e.byMarket[it.market] ?? 0) + 1;
      e.best = Math.min(e.best, it.row.rank);
      acc.set(b, e);
    }
    return [...acc.values()].sort((a, b) => b.total - a.total || a.best - b.best);
  }, [all]);

  /** What the right pane shows. */
  const shown = useMemo(() => {
    if (brand) {
      const items = all.filter((i) => i.row.brand === brand);
      // Keep EVERY market, including ones where this brand has no rows: absence
      // is information ("not in ES's visible slots") and is different again from
      // a market that failed to read. Filtering them out made that honest state
      // unreachable dead code.
      return markets.map((m) => ({
        market: m,
        items: items.filter((i) => i.market === m).sort((a, b) => a.row.rank - b.row.rank),
      }));
    }
    return [
      {
        market,
        items: all.filter((i) => i.market === market).sort((a, b) => a.row.rank - b.row.rank),
      },
    ];
  }, [brand, all, markets, market, perMarket]);

  const selected = roster.find((r) => r.brand === brand);

  return (
    <div className="flex h-full overflow-hidden">
      {/* ── Brand rail ───────────────────────────────────────────────────── */}
      {/* 224px was over half a 375px phone, leaving ~150px for the SKU rows
          and clipping them by 61px. Narrower rail on small screens. */}
      <aside className="flex w-36 shrink-0 flex-col border-r border-border sm:w-56">
        <div className="shrink-0 border-b border-border px-3 py-2">
          <h3 className="text-label font-semibold uppercase tracking-wider text-text-dim">
            Brands charting
          </h3>
          <p className="mt-0.5 text-label text-text-faint">
            {roster.length} brands · {all.length} SKUs
          </p>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <button
            type="button"
            onClick={() => setBrand(null)}
            aria-current={brand === null ? "true" : undefined}
            className={`flex w-full items-baseline gap-2 border-b border-border/30 px-3 py-1.5 text-left ${brand === null ? "bg-panel-2" : "hover:bg-panel-2/50"}`}
          >
            <span className="flex-1 text-data font-semibold text-text">All brands</span>
            <span className="num text-data text-text-faint">{all.length}</span>
          </button>
          {roster.map((r) => {
            const { ticker } = exposureOf(r.res);
            const active = brand === r.brand;
            return (
              <button
                key={r.brand}
                type="button"
                onClick={() => setBrand(r.brand)}
                aria-current={active ? "true" : undefined}
                className={`flex w-full items-start gap-2 border-b border-border/30 px-3 py-1.5 text-left ${active ? "bg-panel-2" : "hover:bg-panel-2/50"}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-data font-semibold text-text">
                    {r.brand}
                  </span>
                  <span className="mt-px flex flex-wrap items-baseline gap-1 text-meta">
                    {ticker ? (
                      <span className="num text-tradable">{ticker}</span>
                    ) : r.res ? (
                      <span
                        className={`rounded-full border px-1 ${EXPRESSION_CHIP[r.res.expression].cls}`}
                        // An inherited pending state names whose filing it is.
                        // Without it a brand read IPO PENDING while its own
                        // owner correctly read "listing reported" one tab away.
                        title={
                          r.res.pendingVia
                            ? `${r.res.pendingVia.nameEn} is the entity preparing to list, not ${r.res.company.nameEn}.`
                            : EXPRESSION_CHIP[r.res.expression].title
                        }
                      >
                        {EXPRESSION_CHIP[r.res.expression].short}
                        {r.res.pendingVia && ` · via ${r.res.pendingVia.nameEn}`}
                      </span>
                    ) : (
                      <span className="text-caution">unmapped</span>
                    )}
                    <span className="num text-text-faint">best #{r.best}</span>
                  </span>
                </span>
                <span className="num shrink-0 text-sm font-semibold text-text">{r.total}</span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* ── Products ─────────────────────────────────────────────────────── */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="shrink-0 border-b border-border px-4 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="text-sm font-semibold text-text">
              {brand ? `${brand} · charting SKUs` : "K-beauty SKUs in the Amazon Top 100"}
            </h2>
            <span className="text-label uppercase tracking-wider text-text-faint">
              Beauty &amp; Personal Care · {captures[markets[0]]?.date}
            </span>
          </div>

          {selected ? (
            <p className="mt-0.5 text-data text-text-dim">
              <b className="num text-text">{selected.total}</b> SKUs across{" "}
              <b className="num text-text">{Object.keys(selected.byMarket).length}</b> markets ·{" "}
              {selected.res ? (
                <CompanyName id={selected.res.company.id}>{selected.res.company.nameEn}</CompanyName>
              ) : (
                "parent not verified"
              )}
              {(() => {
                // `via` is printed, never swallowed: the ticker belongs to a
                // listed GROUP above an unlisted owner, and a bare ticker here
                // would read as the owner itself being listed.
                const { ticker, via } = exposureOf(selected.res);
                if (!ticker) return null;
                return (
                  <>
                    {via && <span className="text-text-faint"> via</span>}
                    <span className="num text-tradable"> {ticker}</span>
                  </>
                );
              })()}
              {" · "}
              {markets
                .map((m) => `${m} ${selected.byMarket[m] ?? 0}`)
                .join(" · ")}
            </p>
          ) : (
            <div className="mt-2 flex flex-wrap items-center gap-1">
              {markets.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMarket(m)}
                  aria-current={m === market ? "true" : undefined}
                  className={`rounded border px-2 py-0.5 text-label uppercase tracking-wider ${
                    m === market
                      ? "border-accent-2/50 bg-panel-2 text-text"
                      : "border-border text-text-faint hover:text-text-dim"
                  }`}
                >
                  {m} · {perMarket[m].rejected ? "?" : perMarket[m].rows.filter((r) => r.brand).length}
                </button>
              ))}
            </div>
          )}

          <p className="mt-1 text-label text-text-dim">
            Counts are lower bounds — ranks 31–50 and 81–100 arrive without product detail, so a SKU
            sitting there is invisible here.
          </p>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {shown.map((group) => (
            <section key={group.market}>
              {brand && (
                <h3 className="sticky top-0 z-[1] flex items-baseline gap-2 border-y border-border bg-panel-2 px-4 py-1">
                  <span className="text-label font-semibold uppercase tracking-wider text-text-dim">
                    {group.market}
                  </span>
                  <span className="num text-label text-text-faint">
                    {group.items.length} SKU{group.items.length === 1 ? "" : "s"}
                  </span>
                </h3>
              )}
              {perMarket[group.market].rejected ? (
                <p className="px-4 py-3 text-data text-caution">
                  Couldn’t check {group.market} — unread, not empty.
                </p>
              ) : group.items.length === 0 ? (
                <p className="px-4 py-3 text-data text-text-faint">
                  Not in {group.market}’s visible slots.
                </p>
              ) : (
                <ul className="divide-y divide-border/30">
                  {group.items.map(({ row, res }) => {
                    const tone = rankTone(row.rank);
                    const { ticker } = exposureOf(res);
                    // Back to the source listing this rank was read from.
                    const href = productUrl(group.market, row.asin);
                    return (
                      <li
                        key={`${row.asin}-${group.market}`}
                        className={`flex items-start gap-3 px-4 py-2.5 ${ticker && onSelect ? "cursor-pointer hover:bg-panel-2/40" : ""}`}
                        onClick={ticker && onSelect ? () => onSelect(ticker) : undefined}
                      >
                        <span className="mt-0.5 flex w-9 shrink-0 flex-col items-center gap-0.5">
                          <span
                            className={`num flex h-7 w-9 items-center justify-center rounded text-sm font-semibold tabular-nums ${tone} ${
                              isTradable(res?.expression) ? "ring-2 ring-tradable-mark ring-offset-1 ring-offset-panel" : ""
                            }`}
                            title={isTradable(res?.expression) ? `Rank ${row.rank} · tradable via ${ticker}` : undefined}
                          >
                            {row.rank}
                          </span>
                          {/* Movement vs the prior capture. On a baseline there
                              is no prior, so nothing is drawn — an absent arrow
                              means "unknown", never "unchanged". */}
                          {/* Classification comes from the engine, which
                              applies MOVE_THRESHOLD — so a ±1/±2 wobble reads
                              flat here exactly as it does in Rank movement,
                              and the two views can never disagree about what
                              counts as a move. The exact delta stays in the
                              title for anyone who wants it. */}
                          {row.move === "new" ? (
                            <span className="text-micro font-semibold uppercase text-up">new</span>
                          ) : row.move === "reentry" ? (
                            <span className="text-micro font-semibold uppercase text-up">re</span>
                          ) : (row.move === "up" || row.move === "down") && row.delta != null ? (
                            <span
                              className={`num text-meta font-semibold ${row.delta > 0 ? "text-up" : "text-down"}`}
                            >
                              {row.delta > 0 ? "▲" : "▼"}
                              {Math.abs(row.delta)}
                            </span>
                          ) : row.prevRank != null ? (
                            <span
                              className="text-meta text-text-faint"
                              title={row.delta ? `moved ${row.delta > 0 ? "+" : ""}${row.delta} — below the move threshold` : "unchanged"}
                            >
                              –
                            </span>
                          ) : null}
                        </span>
                        {row.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={row.image}
                            alt=""
                            loading="lazy"
                            className="h-10 w-10 shrink-0 rounded bg-white object-contain p-0.5 sm:h-14 sm:w-14"
                          />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-panel-2 text-meta text-text-faint sm:h-14 sm:w-14">
                            no image
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          {/* The title links to the listing this rank came
                              from. stopPropagation because the row itself
                              jumps to the ticker — without it, one click would
                              fire both. */}
                          {href ? (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              title={`Open on ${MARKET_LABEL[group.market] ?? group.market}`}
                              className="line-clamp-2 text-xs leading-snug text-text underline-offset-2 hover:text-accent-2 hover:underline"
                            >
                              {row.title}
                              <span aria-hidden className="ml-1 text-meta text-text-faint">
                                ↗
                              </span>
                            </a>
                          ) : (
                            <p className="line-clamp-2 text-xs leading-snug text-text">
                              {row.title}
                            </p>
                          )}
                          <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-label">
                            {!brand && <BrandName brand={row.brand!} asOf={captures[group.market]?.date} className="font-semibold text-text" />}
                            {!coverage.has(row.brand!) && (
                              <span className="text-text-faint">outside coverage</span>
                            )}
                            {res ? (
                              <CompanyName id={res.company.id} className="text-text-dim">
                                {res.company.nameEn}
                              </CompanyName>
                            ) : (
                              <span className="text-caution">parent not verified</span>
                            )}
                            {ticker ? (
                              <span className="num text-tradable">{ticker}</span>
                            ) : res ? (
                              <span
                                className={`rounded-full border px-1 text-micro font-semibold tracking-wider ${EXPRESSION_CHIP[res.expression].cls}`}
                                title={
                                  res.pendingVia
                                    ? `${res.pendingVia.nameEn} is the entity preparing to list, not ${res.company.nameEn}.`
                                    : EXPRESSION_CHIP[res.expression].title
                                }
                              >
                                {EXPRESSION_CHIP[res.expression].label}
                                {res.pendingVia && ` · via ${res.pendingVia.nameEn}`}
                              </span>
                            ) : null}
                            {/* Amazon's own primary key, shown so the row can be
                                checked without trusting anything rendered here. */}
                            <span className="num text-text-faint">{row.asin}</span>
                          </div>
                        </div>
                        <div className="hidden shrink-0 text-right sm:block">
                          {row.rating != null && (
                            <div className="num text-data text-text-dim">★ {row.rating.toFixed(1)}</div>
                          )}
                          {row.reviews != null && (
                            <div className="num text-label text-text-faint">
                              {row.reviews.toLocaleString()}
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
