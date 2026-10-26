"use client";

import { useMemo, useState } from "react";
import { diffShelf, floorLines, marketWideTurnover, type ShelfCapture, type ShelfRow } from "@/lib/kbeauty/shelf";
import { MOVE_SHORT, RATINGS_TITLE, atLeast, snapshotLine } from "@/lib/kbeauty/amazonTerms";
import { buildIndex, exposureOf, resolveBrand } from "@/lib/kbeauty/bridge";
import { KBEAUTY_COMPANIES } from "@/lib/kbeauty/universe";
import { MARKET_LABEL, productUrl } from "@/lib/kbeauty/marketplaces";
import type { BrandResolution } from "@/lib/kbeauty/types";
import { EXPRESSION_CHIP, isTradable, ownerEstablished } from "@/lib/kbeauty/signal";
import { dayMonthLabel } from "@/lib/kbeauty/tradePeriods";
import { nodeByKey, readTimeOf } from "@/lib/kbeauty/nodes";
import { SHELF_NODE } from "@/lib/kbeauty/overview";
import { ownPairTurnover } from "@/lib/kbeauty/overviewText";
import { poolablePair } from "@/lib/kbeauty/shelfLede";
import { useMarketEvents } from "@/lib/kbeauty/useShelfHistory";
import { keepTogetherIn } from "@/lib/kbeauty/keepTogether";
import { ExposureTicker } from "./ExposureTicker";
import { BrandName, CompanyName, TurnoverTerm } from "./ReferenceLinks";

/**
 * Today — pick a brand, see its listings on the latest read of each list.
 *
 * Left rail is the brand roster with its listing count (the same "브랜드별 품목 수"
 * roll-up a desk analyst reads first). A listing is one ASIN on one
 * marketplace, so a product in two stores is two listings; every count is a
 * floor (≥), and the read is one day's snapshot (amazonTerms). Selecting a brand shows ITS products
 * grouped by marketplace, because a brand's story is cross-market: d'Alba owns
 * Spain and barely registers in the US, and that only shows when its markets
 * sit next to each other.
 *
 * "All brands" falls back to a single-market view, since an unfiltered
 * cross-market list would imply a comparability between a #1 in ES and a #1 in
 * US that does not exist.
 *
 * FACTS ONLY: a market whose capture was rejected is left out of the chips and
 * the groups; a brand's view leaves out the markets it does not chart in; a
 * brand whose owner is not established shows no owner, chip or ticker. A
 * market on its own pair of days — not the header pair the lede reads —
 * carries that pair on its chip and its group ("FR 8 Oct → 12 Oct"), so its
 * moves are dated, as in Movement; one with no usable prior, its newest date
 * when that is older. When its own pair spans a market-wide turnover, or
 * includes days within 5 weeks after one, its moves are read as recorded and
 * one line says so (as in Movement).
 */

/** The list the ladders route reads (the root node), by its board name. */
const LADDER_LABEL = nodeByKey(SHELF_NODE)?.label ?? "Beauty · top 100";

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
  const [brand, setBrand] = useState<string | null>(null);
  const idx = useMemo(() => buildIndex(KBEAUTY_COMPANIES), []);
  const events = useMarketEvents(SHELF_NODE).data;
  const pair = useMemo(() => poolablePair(captures, priors), [captures, priors]);

  const perMarket = useMemo(
    () => {
      // A turnover across the Western markets is a market-wide turnover, not a reshuffle — on a lagging market's own pair too, from the recorded events.
      const saleDay = marketWideTurnover(captures, priors, events);
      return Object.fromEntries(Object.keys(captures).map((m) => [m, diffShelf(captures[m], priors?.[m] ?? null, {}, { marketEvent: saleDay.has(m) }).diff]));
    },
    [captures, priors, events],
  );
  /**
   * A market's own dates, where they are not the header pair's: "8 Oct → 12 Oct"
   * for a market whose moves are read on its own pair; with no usable prior, its
   * newest date when that is older than the newest; null on the header pair.
   * `short` drops a month both days share ("8 → 12 Oct"), for a chip under
   * 360 px, where the full pair and the count ran past the column.
   */
  const ownDates = (m: string): { full: string; short: string } | null => {
    const a = priors?.[m]?.date;
    const b = captures[m]?.date;
    if (!b) return null;
    if (a && !perMarket[m].baseline) {
      if (pair.pooled.includes(m)) return null;
      const full = `${dayMonthLabel(a)} → ${dayMonthLabel(b)}`;
      return { full, short: a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8))} → ${dayMonthLabel(b)}` : full };
    }
    return pair.latestDate && b !== pair.latestDate ? { full: dayMonthLabel(b), short: dayMonthLabel(b) } : null;
  };
  // A rejected capture is left out of the chips and the groups.
  const markets = useMemo(() => Object.keys(captures).filter((m) => !perMarket[m].rejected), [captures, perMarket]);
  const [picked, setMarket] = useState<string>(markets[0]);
  const market = markets.includes(picked) ? picked : markets[0];

  /** Every attributed SKU across every marketplace. */
  const all = useMemo<Item[]>(
    () =>
      markets.flatMap((m) =>
        perMarket[m].rows
          .filter((r) => r.brand)
          .map((r) => ({ row: r, res: resolveBrand(idx, r.brand!, captures[m].date, m), market: m })),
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
      // Only the markets the brand charts in: an empty group carries no fact.
      return markets
        .map((m) => ({
          market: m,
          items: items.filter((i) => i.market === m).sort((a, b) => a.row.rank - b.row.rank),
        }))
        .filter((g) => g.items.length > 0);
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
      {/* 224px was over half a 375px phone, leaving ~150px for the listing rows
          and clipping them by 61px. Narrower rail on small screens, and
          narrower again under 360px, where a row's brand was cut to two letters. */}
      <aside className="flex w-36 shrink-0 flex-col border-r border-border max-[359px]:w-28 sm:w-56">
        {keepTogetherIn(<div className="shrink-0 border-b border-border px-3 py-2">
          <h3 className="text-label font-semibold uppercase tracking-wider text-text-dim">
            Brands charting
          </h3>
          {/* Floors (≥): a listing is one ASIN on one marketplace, so the total counts each market's list. "List" is the category (Beauty); the markets are its lanes. */}
          <p className="mt-0.5 text-label text-text-faint">
            {atLeast(roster.length)} K-brands · {atLeast(all.length)} listings in {markets.length} {markets.length === 1 ? "market" : "markets"}
          </p>
        </div>)}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <button
            type="button"
            onClick={() => setBrand(null)}
            aria-current={brand === null ? "true" : undefined}
            className={`flex w-full items-baseline gap-2 border-b border-border/30 px-3 py-1.5 text-left max-[359px]:gap-1 max-[359px]:pr-2 ${brand === null ? "bg-panel-2" : "hover:bg-panel-2/50"}`}
          >
            <span className="flex-1 text-data font-semibold text-text">All brands</span>
            {/* Faint falls under 4.5:1 on the selected row's panel-2: dim there. The floor mark small, as on each brand's row. */}
            <span className={`num shrink-0 text-data ${brand === null ? "text-text-dim" : "text-text-faint"}`}>
              {all.length > 0 && <span className="text-micro">≥</span>}
              {all.length}
            </span>
          </button>
          {roster.map((r) => {
            const { ticker, via } = exposureOf(r.res);
            const active = brand === r.brand;
            // A name whose only break is before its number ("Centellian 24"): see the name's span.
            const numbered = /^\S+ \d+$/.test(r.brand);
            return (
              <button
                key={r.brand}
                type="button"
                onClick={() => setBrand(r.brand)}
                aria-current={active ? "true" : undefined}
                // Under 360px a tighter gap and right edge, so a one-word name ("medicube", "numbuzin") fits beside its floored count.
                className={`flex w-full items-start gap-2 border-b border-border/30 px-3 py-1.5 text-left max-[359px]:gap-1 max-[359px]:pr-2 ${active ? "bg-panel-2" : "hover:bg-panel-2/50"}`}
              >
                <span className="min-w-0 flex-1">
                  {/* Two lines before an ellipsis: at 320px the floor mark beside the count cut "medicube" to "medic…". But one line
                      for a name whose only break is before its number: "Centellian" / "24" left the number alone on the second
                      line, where it reads as a count; a no-break space cannot hold it, as the pair is wider than the rail at 320. */}
                  <span
                    className={`block text-data font-semibold text-text ${numbered ? "truncate" : "line-clamp-2 break-words"}`}
                    title={numbered ? r.brand : undefined}
                  >
                    {r.brand}
                  </span>
                  <span className="mt-px flex flex-wrap items-baseline gap-1 text-meta">
                    {ticker ? (
                      <ExposureTicker ticker={ticker} via={via} />
                    ) : ownerEstablished(r.res) && r.res ? (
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
                    ) : null}
                    <span className="num text-text-faint">best #{r.best}</span>
                  </span>
                </span>
                {/* The floor mark light and small, so the count column stays narrow; the header's "≥ K-brands · ≥ listings" says it too. */}
                <span className="num shrink-0 text-sm font-semibold text-text">
                  <span className="text-micro font-normal text-text-faint">≥</span>
                  {r.total}
                </span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* ── Products ─────────────────────────────────────────────────────── */}
      {/* Below sm the header scrolls away with the listings: the page does not scroll, and a fixed header holding the
          floors, the snapshot line and a market's turnover line left 46px of list at 390x844 (not one 136px row) and none
          at 320x800. From sm the header stays put and the list scrolls under it. */}
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto sm:overflow-hidden">
        {/* The header's prose — the floors, dates, the snapshot line, a turnover — with its breaks held (keepTogether). */}
        {keepTogetherIn(<header className="shrink-0 border-b border-border px-4 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="text-sm font-semibold text-text">
              {brand ? `${brand} · listings` : "K-brand listings in the Amazon Best Sellers top 100"}
            </h2>
            <span className="text-label uppercase tracking-wider text-text-faint">
              {LADDER_LABEL}
              {/* The market and its date as one unit: at 320 "DE 21" / "OCT" split the date. */}
              {!brand && captures[market] ? (
                <>
                  {" · "}
                  <span className="whitespace-nowrap">
                    {market} {dayMonthLabel(captures[market].date)}
                  </span>
                </>
              ) : null}
            </span>
          </div>

          {selected ? (
            <p className="mt-0.5 text-data text-text-dim">
              <b className="num text-text">≥{selected.total}</b> {selected.total === 1 ? "listing" : "listings"} across{" "}
              <b className="num text-text">{Object.keys(selected.byMarket).length}</b> {Object.keys(selected.byMarket).length === 1 ? "market" : "markets"}
              {ownerEstablished(selected.res) && selected.res && (
                <>
                  {" · "}
                  <CompanyName id={selected.res.company.id}>{selected.res.company.nameEn}</CompanyName>
                </>
              )}
              {(() => {
                // `via` is printed, never swallowed: the ticker belongs to a
                // listed GROUP above an unlisted owner, and a bare ticker here
                // would read as the owner itself being listed.
                const { ticker, via } = exposureOf(selected.res);
                if (!ticker) return null;
                return (
                  <>
                    {" "}
                    <ExposureTicker ticker={ticker} via={via} />
                  </>
                );
              })()}
              {" · "}
              {markets
                .filter((m) => selected.byMarket[m])
                .map((m) => `${m} ≥${selected.byMarket[m]}`)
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
                  className={`whitespace-nowrap rounded border px-2 py-0.5 text-label uppercase tracking-wider ${
                    m === market
                      ? "border-accent-2/50 bg-panel-2 text-text"
                      : "border-border text-text-faint hover:text-text-dim"
                  }`}
                >
                  {m}
                  {ownDates(m) && (
                    <span className="num normal-case tracking-normal">
                      {" "}
                      <span className="max-[359px]:hidden">{ownDates(m)!.full}</span>
                      <span className="hidden max-[359px]:inline">{ownDates(m)!.short}</span>
                    </span>
                  )}{" "}
                  · {atLeast(perMarket[m].rows.filter((r) => r.brand).length)}
                </button>
              ))}
            </div>
          )}

          {/* A market on its own pair of days whose pair spans a market-wide turnover, or includes days within 5 weeks after one: one line, as in Movement. */}
          {(brand ? shown.map((g) => g.market) : [market]).map((m) => {
            const own = captures[m] && priors?.[m] && !pair.pooled.includes(m) && !perMarket[m].baseline ? ownPairTurnover(m, captures, priors, events) : null;
            return own ? (
              <p key={m} className="mt-1 text-label text-text-dim">
                <span className="num">
                  {m} {dayMonthLabel(priors![m].date)} → {dayMonthLabel(captures[m].date)}
                </span>
                : <TurnoverTerm text={own} />.
              </p>
            ) : null;
          })}

          {(() => {
            // Generated from each list's own coverage (shelf.floorLines): one market's, or one line for the brand's markets. Always a floor.
            const line = floorLines((brand ? shown.map((g) => g.market) : [market]).filter((m) => perMarket[m]).map((m) => perMarket[m].coverage));
            return line ? <p className="mt-1 text-label text-text-dim">{line}</p> : null;
          })()}
          {/* Framing point 3: one read is a snapshot; the track record is in Shelf · Track record. Point 2 where rows carry a coloured move. */}
          <p className="mt-1 text-label text-text-faint">
            {snapshotLine(readTimeOf(SHELF_NODE))}
            {priors && Object.keys(priors).length > 0 && ` ${MOVE_SHORT}`}
          </p>
        </header>)}

        <div className="sm:min-h-0 sm:flex-1 sm:overflow-y-auto">
          {shown.map((group) => (
            <section key={group.market}>
              {brand && (
                <h3 className="sticky top-0 z-[1] flex items-baseline gap-2 border-y border-border bg-panel-2 px-4 py-1">
                  <span className="text-label font-semibold uppercase tracking-wider text-text-dim">
                    {group.market}
                    {ownDates(group.market) && <span className="num font-normal normal-case tracking-normal"> · {ownDates(group.market)!.full}</span>}
                  </span>
                  <span className="num text-label text-text-dim">
                    ≥{group.items.length} {group.items.length === 1 ? "listing" : "listings"}
                  </span>
                </h3>
              )}
              {group.items.length === 0 ? null : (
                <ul className="divide-y divide-border/30">
                  {group.items.map(({ row, res }) => {
                    const tone = rankTone(row.rank);
                    // `via` too: BIOHEAL BOH's row read "CJ Olive Young · 001040.KS", as if the retailer were listed.
                    const { ticker, via } = exposureOf(res, group.market);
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
                            className="h-10 w-10 shrink-0 rounded bg-white object-contain p-0.5 max-[359px]:hidden sm:h-14 sm:w-14"
                          />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-panel-2 text-meta text-text-dim max-[359px]:hidden sm:h-14 sm:w-14">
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
                              className="line-clamp-2 break-words text-xs leading-snug text-text underline-offset-2 hover:text-accent-2 hover:underline"
                            >
                              {row.title}
                              <span aria-hidden className="ml-1 text-meta text-text-faint">
                                ↗
                              </span>
                            </a>
                          ) : (
                            <p className="line-clamp-2 break-words text-xs leading-snug text-text">
                              {row.title}
                            </p>
                          )}
                          <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-label">
                            {!brand && <BrandName brand={row.brand!} asOf={captures[group.market]?.date} className="font-semibold text-text" />}
                            {ownerEstablished(res) && res && (
                              <CompanyName id={res.company.id} className="text-text-dim">
                                {res.company.nameEn}
                              </CompanyName>
                            )}
                            {ticker ? (
                              <ExposureTicker ticker={ticker} via={via} />
                            ) : ownerEstablished(res) && res ? (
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
                        {/* Framing point 6: Amazon's global count for the listing's variation family — never this market's sales. */}
                        <div
                          className="hidden shrink-0 text-right sm:block"
                          title={row.rating != null || row.reviews != null ? RATINGS_TITLE : undefined}
                          aria-label={
                            row.rating != null || row.reviews != null
                              ? `${row.rating != null ? `Rating ${row.rating.toFixed(1)} of 5` : "No rating"}${row.reviews != null ? `, ${row.reviews.toLocaleString()} global ratings` : ""}, Amazon's count for its variation family as this store shows it`
                              : undefined
                          }
                        >
                          {row.rating != null && (
                            <div className="num text-data text-text-dim">★ {row.rating.toFixed(1)}</div>
                          )}
                          {row.reviews != null && (
                            <>
                              <div className="num text-label text-text-faint">{row.reviews.toLocaleString()}</div>
                              <div className="text-micro text-text-faint">global ratings</div>
                            </>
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
