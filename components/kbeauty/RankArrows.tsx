"use client";

import { useMemo, useState } from "react";
import { diffShelf, marketWideTurnover, type ShelfCapture, type ShelfRow } from "@/lib/kbeauty/shelf";
import { buildIndex, exposureOf, resolveBrand } from "@/lib/kbeauty/bridge";
import { KBEAUTY_COMPANIES } from "@/lib/kbeauty/universe";
import { MARKET_LABEL, productUrl } from "@/lib/kbeauty/marketplaces";
import type { BrandResolution } from "@/lib/kbeauty/types";
import { EXPRESSION_CHIP, ownerEstablished } from "@/lib/kbeauty/signal";
import { poolablePair } from "@/lib/kbeauty/shelfLede";
import { dayMonthLabel } from "@/lib/kbeauty/tradePeriods";
import { SHELF_NODE } from "@/lib/kbeauty/overview";
import { ownPairTurnover } from "@/lib/kbeauty/overviewText";
import { useMarketEvents } from "@/lib/kbeauty/useShelfHistory";
import { keepTogetherIn } from "@/lib/kbeauty/keepTogether";
import { MOVE_CAVEAT, atLeast } from "@/lib/kbeauty/amazonTerms";
import { ExposureTicker } from "./ExposureTicker";
import { BrandName, CompanyName, TurnoverTerm } from "./ReferenceLinks";

/**
 * Rank movement — one row per SKU, the move drawn on a 1→100 track.
 *
 * WHY THIS FORM AND NOT A SLOPE/BUMP CHART. A bump chart puts every SKU on one
 * shared vertical axis, so past roughly eight series the lines cross into an
 * unreadable tangle — and this board tracks ~50. Giving each SKU its own row
 * removes overlap BY CONSTRUCTION rather than by dropping series, and it
 * carries both facts a bump chart does: where the SKU sits (marker position)
 * and how far it moved (bar length and direction). A slope chart and a
 * position-only view were both built and both removed — if a view needs a
 * paragraph to explain, it is not earning its place.
 *
 * Sorted by magnitude of move, so the story is the top of the list rather than
 * something to hunt for. Colour is direction only (diverging, reusing the
 * board's --up/--down), so it encodes exactly one thing.
 *
 * Entries have no tail (no prior position exists to draw from) and exits run
 * off the right edge — neither is faked as a zero-length move.
 *
 * ONE PAIR OF DAYS PER READ. "ALL" pools only the markets whose (prior,
 * latest) captures are the header pair (shelfLede.poolablePair); a market on
 * another pair — Japan 2 Oct → 4 Oct with 3 Oct failed — is read only under
 * its own chip, which carries its own interval, as does the header while it is
 * picked (its rows name the market alone). A market whose capture was
 * rejected, or that has no prior, is left out (the Reference states the rule).
 * A market whose own pair is a recorded market-wide turnover (the root
 * ladder's events, `useMarketEvents`) is read as recorded, not as a reshuffle.
 * When its pair spans one, or includes days within 5 weeks after one, its
 * chip says so under the chips (`ownPairTurnover`); the header pair's is said
 * in the Shelf lede above.
 */

const DEPTH = 100;

interface Move {
  asin: string;
  brand: string;
  title?: string;
  from: number | null;
  to: number | null;
  delta: number | null;
  kind: "up" | "down" | "flat" | "new" | "exit" | "unknown";
  market: string;
}

/** A floored count with its ≥ small and faint, so the count column stays narrow (Today's rail does the same); 0 prints bare. */
function FloorCount({ n }: { n: number }) {
  return (
    <>
      {n > 0 && <span className="text-micro font-normal text-text-faint">≥</span>}
      {n}
    </>
  );
}

export function RankArrows({
  captures,
  priors,
  onSelect,
}: {
  captures: Record<string, ShelfCapture>;
  priors?: Record<string, ShelfCapture>;
  onSelect?: (symbol: string) => void;
}) {
  const [picked, setMarket] = useState<string>("ALL");
  const [brand, setBrand] = useState<string | null>(null);
  const [movedOnly, setMovedOnly] = useState(true);
  const idx = useMemo(() => buildIndex(KBEAUTY_COMPANIES), []);
  const pair = useMemo(() => poolablePair(captures, priors), [captures, priors]);
  const events = useMarketEvents(SHELF_NODE).data;

  const { allMoves, markets } = useMemo(() => {
    const out: Move[] = [];
    const read: string[] = [];
    // A turnover across the Western markets is a market-wide turnover, not a reshuffle: moves are read — on a lagging market's own pair too, from the recorded events.
    const saleDay = marketWideTurnover(captures, priors, events);
    for (const m of Object.keys(captures)) {
      const { diff } = diffShelf(captures[m], priors?.[m] ?? null, {}, { marketEvent: saleDay.has(m) });
      // A rejected capture, or no usable prior: no movement was observed, so the market is left out.
      if (diff.rejected || diff.baseline) continue;
      read.push(m);
      for (const r of diff.rows as ShelfRow[]) {
        if (!r.brand) continue;
        out.push({
          asin: r.asin, brand: r.brand, title: r.title,
          from: r.prevRank, to: r.rank, delta: r.delta, market: m,
          // Take the ENGINE's classification, never re-derive from the raw
          // delta. diffShelf applies MOVE_THRESHOLD so a ±1/±2 wobble is
          // "flat" — chart noise, not an event. Re-deriving here counted
          // those as movers and made this view disagree with its own filter
          // (39 shown against 29 actual movers). The raw delta is still
          // displayed on the row; only the classification is deferred.
          kind:
            r.move === "new" || r.move === "reentry"
              ? "new"
              : r.move === "up"
                ? "up"
                : r.move === "down"
                  ? "down"
                  : r.move === "unknown"
                    ? "unknown"
                    : "flat",
        });
      }
      for (const e of diff.exits) {
        if (!e.brand) continue;
        out.push({
          asin: e.asin, brand: e.brand, title: e.title,
          from: e.prevRank, to: null, delta: null, kind: "exit", market: m,
        });
      }
    }
    return { allMoves: out, markets: read };
  }, [captures, priors, events]);
  const market = picked === "ALL" || markets.includes(picked) ? picked : "ALL";
  /** "2 Oct → 4 Oct" for a market whose own pair is not the header pair; null when it is. */
  const ownPair = (m: string) => {
    const a = priors?.[m]?.date;
    const b = captures[m]?.date;
    if (!a || !b || (a === pair.priorDate && b === pair.latestDate)) return null;
    return `${dayMonthLabel(a)} → ${dayMonthLabel(b)}`;
  };
  const ownTurnover = market !== "ALL" && ownPair(market) ? ownPairTurnover(market, captures, priors, events) : null;
  // ALL pools the header-pair markets only; a chip reads its own market.
  const moves = useMemo(() => allMoves.filter((mv) => (market === "ALL" ? pair.pooled.includes(mv.market) : mv.market === market)), [allMoves, market, pair]);

  /** Brand roster with movement counts — the rail. */
  const roster = useMemo(() => {
    const acc = new Map<
      string,
      { brand: string; res: BrandResolution | null; up: number; down: number; entries: number; exits: number; skus: number; momentum: number }
    >();
    for (const mv of moves) {
      const e =
        acc.get(mv.brand) ??
        {
          brand: mv.brand,
          res: resolveBrand(idx, mv.brand, captures[mv.market].date),
          up: 0, down: 0, entries: 0, exits: 0, skus: 0, momentum: 0,
        };
      if (mv.kind === "exit") e.exits += 1;
      else {
        e.skus += 1;
        if (mv.kind === "up") { e.up += 1; e.momentum += mv.delta ?? 0; }
        else if (mv.kind === "down") { e.down += 1; e.momentum += Math.abs(mv.delta ?? 0); }
        else if (mv.kind === "new") { e.entries += 1; e.momentum += 12; }
      }
      acc.set(mv.brand, e);
    }
    // "Brands moving": a brand whose SKUs all held their ranks is not one.
    return [...acc.values()].filter((e) => e.up + e.down + e.entries + e.exits > 0).sort((a, b) => b.momentum - a.momentum || b.skus - a.skus);
  }, [moves, idx, captures]);

  const shown = useMemo(() => {
    let list = moves;
    if (brand) list = list.filter((m) => m.brand === brand);
    if (movedOnly) list = list.filter((m) => m.kind !== "flat");
    const weight = (m: Move) => (m.kind === "new" || m.kind === "exit" ? 1000 : Math.abs(m.delta ?? 0));
    return [...list].sort((a, b) => weight(b) - weight(a) || (a.to ?? 999) - (b.to ?? 999));
  }, [moves, brand, movedOnly]);

  const counts = useMemo(() => {
    const c = { up: 0, down: 0, new: 0, exit: 0 };
    for (const m of shown) {
      if (m.kind === "up") c.up++;
      else if (m.kind === "down") c.down++;
      else if (m.kind === "new") c.new++;
      else if (m.kind === "exit") c.exit++;
    }
    return c;
  }, [shown]);
  const moveTotal = counts.up + counts.down + counts.new + counts.exit;

  const selected = roster.find((r) => r.brand === brand);

  return (
    <div className="flex h-full overflow-hidden">
      {/* ── Brand rail — same navigation as Today ──────────────────────── */}
      {/* 224px was over half a 375px phone, leaving ~150px for the SKU rows
          and clipping them by 61px. Narrower rail on small screens, and
          narrower again under 360px, where a row's brand was cut to two letters. */}
      <aside className="flex w-36 shrink-0 flex-col border-r border-border max-[359px]:w-28 sm:w-56">
        {keepTogetherIn(<div className="shrink-0 border-b border-border px-3 py-2">
          <h3 className="text-label font-semibold uppercase tracking-wider text-text-dim">
            Brands moving
          </h3>
          {/* Floors (≥), as Today's rail: K-brands and their listings' moves, untitled slots never counted. */}
          <p className="mt-0.5 text-label text-text-faint">
            {atLeast(roster.length)} K-brands · {atLeast(moves.filter((m) => m.kind !== "flat").length)} moves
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
            {/* Faint falls under 4.5:1 on the selected row's panel-2: dim there. The floor mark small, as on Today's rail: at 320 a full-size "≥43" put "All brands" on two lines. */}
            <span className={`num shrink-0 text-data ${brand === null ? "text-text-dim" : "text-text-faint"}`}>
              <FloorCount n={moves.filter((m) => m.kind !== "flat").length} />
            </span>
          </button>
          {roster.map((r) => {
            const { ticker, via } = exposureOf(r.res);
            const active = brand === r.brand;
            const movers = r.up + r.down + r.entries + r.exits;
            return (
              <button
                key={r.brand}
                type="button"
                onClick={() => setBrand(active ? null : r.brand)}
                aria-current={active ? "true" : undefined}
                // Under 360px a tighter gap and right edge, as on Today's rail, so a name fits beside its floored count.
                className={`flex w-full items-start gap-2 border-b border-border/30 px-3 py-1.5 text-left max-[359px]:gap-1 max-[359px]:pr-2 ${active ? "bg-panel-2" : "hover:bg-panel-2/50"}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-data font-semibold text-text">{r.brand}</span>
                  {ownerEstablished(r.res) && r.res && <span className="mt-px block truncate text-meta text-text-dim">{r.res.company.nameEn}</span>}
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
                    {r.up > 0 && <span className="text-up">▲{r.up}</span>}
                    {r.down > 0 && <span className="text-down">▼{r.down}</span>}
                    {r.entries > 0 && <span className="text-up">+{r.entries}</span>}
                  </span>
                </span>
                {/* A brand's moves are a floor too (its untitled or missed listings are not counted): ≥, small, as Today's rail marks each brand. */}
                <span className="num shrink-0 text-sm font-semibold text-text">
                  <FloorCount n={movers} />
                </span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* ── Movement rows ────────────────────────────────────────────────── */}
      {/* Below sm the header scrolls away with the rows, as on Today: fixed, the legend and the rank caveat left 45px of
          list at 390x844 and none at 390x664. From sm the header stays put and the list scrolls under it. */}
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto sm:overflow-hidden">
        {/* The header's prose — the dates, the counts, a turnover, the rank caveat — with its breaks held (keepTogether). */}
        {keepTogetherIn(<header className="shrink-0 border-b border-border px-4 py-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="text-sm font-semibold text-text">
              {brand ? `${brand} · rank movement` : "Rank movement"}
            </h2>
            <span className="text-label uppercase tracking-wider text-text-faint">
              {market === "ALL"
                ? pair.priorDate && pair.latestDate
                  ? `${dayMonthLabel(pair.priorDate)} → ${dayMonthLabel(pair.latestDate)}`
                  : ""
                : `${market} ${priors?.[market] ? dayMonthLabel(priors[market].date) : ""} → ${dayMonthLabel(captures[market].date)}`}
            </span>
          </div>

          {selected && ownerEstablished(selected.res) && selected.res && (
            <p className="mt-0.5 text-data text-text-dim">
              <CompanyName id={selected.res.company.id}>{selected.res.company.nameEn}</CompanyName>
              {(() => {
                const { ticker, via } = exposureOf(selected.res);
                if (!ticker) return null;
                return (
                  <>
                    {" "}
                    <ExposureTicker ticker={ticker} via={via} />
                  </>
                );
              })()}
            </p>
          )}

          {/* The moves' total is a floor (≥), as on the rail ("All brands ≥43"); its parts print bare beside it, as each rail row's ▲/▼ do. */}
          <p className="mt-0.5 text-data text-text-dim">
            Each row is one listing on a <b className="text-text">#1 → #100</b> track. Sorted by size of
            move.{" "}
            {/* Each count kept with its word: at 320 "6" ended a line and "dropped" began the next. Each "·" is held to the item
                before it by a no-break space, so a line can end on "·" but never start with one ("· 6 dropped" did at 320). */}
            {moveTotal > 0 && (
              <>
                <span className="whitespace-nowrap">
                  {atLeast(moveTotal)} {moveTotal === 1 ? "move" : "moves"}:
                </span>{" "}
              </>
            )}
            <span className="whitespace-nowrap text-up">{counts.up} climbing</span>{"\u00a0·"}{" "}
            <span className="whitespace-nowrap text-down">{counts.down} falling</span>{"\u00a0·"}{" "}
            <span className="whitespace-nowrap text-up">{counts.new} new</span>
            {counts.exit > 0 && (
              <>
                {"\u00a0·"}{" "}
                <span className="whitespace-nowrap text-down">{counts.exit} dropped</span>
              </>
            )}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-label text-text-faint">
            <span className="flex items-center gap-1">
              <span aria-hidden className="inline-block size-1.5 rounded-full border border-faint-mark bg-bg" />
              where it was
            </span>
            <span className="flex items-center gap-1">
              <span aria-hidden className="inline-block h-3 w-1 rounded-sm bg-text-dim" />
              where it is now
            </span>
            <span>· climbing moves leftward, toward #1</span>
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {["ALL", ...markets].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMarket(m)}
                aria-current={m === market ? "true" : undefined}
                title={m === "ALL" ? `The markets read on ${pair.priorDate ? dayMonthLabel(pair.priorDate) : ""} and ${pair.latestDate ? dayMonthLabel(pair.latestDate) : ""}` : undefined}
                className={`rounded border px-2 py-0.5 text-label uppercase tracking-wider ${m === market ? "border-accent-2/50 bg-panel-2 text-text" : "border-border text-text-faint hover:text-text-dim"}`}
              >
                {m}
                {m !== "ALL" && ownPair(m) && <span className="num normal-case tracking-normal"> · {ownPair(m)}</span>}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setMovedOnly((v) => !v)}
              className={`ml-2 rounded border px-2 py-0.5 text-label uppercase tracking-wider ${movedOnly ? "border-accent-2/50 bg-panel-2 text-text" : "border-border text-text-faint hover:text-text-dim"}`}
            >
              {movedOnly ? "Movers only" : "All listings"}
            </button>

          </div>
          {ownTurnover && (
            <p className="mt-1 text-label text-text-dim">
              <span className="num">
                {market} {ownPair(market)}
              </span>
              : <TurnoverTerm text={ownTurnover} />.
            </p>
          )}
          {/* Framing points 1–2 (amazonTerms): what a move between two daily reads is, and is not — under the controls, so the market chips come first. */}
          <p className="mt-1 text-label text-text-faint">{MOVE_CAVEAT}</p>
        </header>)}

        <div className="sm:min-h-0 sm:flex-1 sm:overflow-y-auto">
          {shown.length === 0 ? (
            <p className="px-4 py-6 text-xs text-text-dim">
              No movement in the visible slots
              {brand ? ` for ${brand}` : ""}
              {market !== "ALL" ? ` in ${market}` : ""}.
            </p>
          ) : (
            <ul className="divide-y divide-border/30">
              {shown.map((m) => {
                const res = resolveBrand(idx, m.brand, captures[m.market].date, m.market);
                const { ticker } = exposureOf(res, m.market);
                const href = productUrl(m.market, m.asin);
                return (
                  // Below sm the track takes a row of its own under the title and the move, so neither is cut at 390 or 320.
                  // From sm the move's column is 112px: the move stays on one line, and "OUT from #100" (109px) ran 13px past 96.
                  <li
                    key={`${m.market}-${m.asin}`}
                    className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-3 py-1.5 sm:grid-cols-[150px_minmax(0,1fr)_112px] sm:gap-2 sm:px-4 ${ticker && onSelect ? "cursor-pointer hover:bg-panel-2/40" : ""}`}
                    onClick={ticker && onSelect ? () => onSelect(ticker) : undefined}
                  >
                    <div className="min-w-0">
                      {/* The market only: a row on a market's own pair is only ever listed under that
                          market's chip, whose pair the chip and the header already print — repeated on
                          every row it squeezed the brand to "medic…" at 1440 and wrapped on phones. */}
                      <div className="flex items-baseline gap-1">
                        <span className="text-meta font-semibold uppercase text-text-faint">{m.market}</span>
                        {!brand && (
                          <BrandName brand={m.brand} asOf={captures[m.market]?.date} className="truncate text-data font-semibold text-text" />
                        )}
                      </div>
                      {/* Links to the listing this move was measured on.
                          stopPropagation so it does not also fire the row's
                          jump-to-ticker handler. */}
                      {href ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title={`${m.title ?? m.asin} — open on ${MARKET_LABEL[m.market] ?? m.market}`}
                          className="block truncate text-meta text-text-faint underline-offset-2 hover:text-accent-2 hover:underline"
                        >
                          {m.title ?? m.asin}
                        </a>
                      ) : (
                        <p className="truncate text-meta text-text-faint" title={m.title}>
                          {m.title ?? m.asin}
                        </p>
                      )}
                    </div>

                    <ArrowTrack move={m} className="order-last col-span-2 sm:order-none sm:col-span-1" />

                    <div className="whitespace-nowrap text-right">
                      {m.kind === "new" ? (
                        <span className="num text-data font-semibold text-up">NEW #{m.to}</span>
                      ) : m.kind === "exit" ? (
                        <span className="num text-data font-semibold text-down">OUT from #{m.from}</span>
                      ) : (
                        <span className="num text-data">
                          <span className="text-text-faint">{m.from}→</span>
                          <span className="font-semibold text-text">{m.to}</span>
                          {m.delta ? (
                            <span className={m.delta > 0 ? "text-up" : "text-down"}>
                              {" "}
                              {m.delta > 0 ? "▲" : "▼"}
                              {Math.abs(m.delta)}
                            </span>
                          ) : null}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

/** The 1→100 track with the move drawn on it. */
function ArrowTrack({ move, className = "" }: { move: Move; className?: string }) {
  const pct = (r: number) => ((r - 0.5) / DEPTH) * 100;
  const color =
    move.kind === "up"
      ? "var(--up-mark)"
      : move.kind === "down" || move.kind === "exit"
        ? "var(--down-mark)"
        : move.kind === "new"
          ? "var(--up-mark)"
          : "var(--faint-mark)";

  const label =
    move.kind === "new"
      ? `entered at rank ${move.to} of 100`
      : move.kind === "exit"
        ? `dropped out from rank ${move.from}`
        : `moved from rank ${move.from} to ${move.to} of 100`;

  return (
    <div className={`relative h-5 rounded-sm bg-panel-2/60 ${className}`} role="img" aria-label={`${move.brand}: ${label}`}>
      {[25, 50, 75].map((q) => (
        <span key={q} aria-hidden className="absolute top-0 h-full w-px bg-border/50" style={{ left: `${q}%` }} />
      ))}
      <span aria-hidden className="absolute inset-y-0 left-0 w-[10%] rounded-l-sm bg-text/[0.05]" />

      {move.from != null && move.to != null && move.from !== move.to && (
        <span
          aria-hidden
          className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full"
          style={{
            left: `${Math.min(pct(move.from), pct(move.to))}%`,
            width: `${Math.abs(pct(move.to) - pct(move.from))}%`,
            background: color,
            opacity: 0.55,
          }}
        />
      )}
      {move.from != null && (
        <span
          aria-hidden
          className="absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border"
          style={{ left: `${pct(move.from)}%`, borderColor: color, background: "var(--bg)" }}
        />
      )}
      {move.to != null && (
        <span
          aria-hidden
          className="absolute top-1/2 h-[13px] w-[4px] -translate-x-1/2 -translate-y-1/2 rounded-sm ring-1 ring-black/60"
          style={{ left: `${pct(move.to)}%`, background: color }}
        />
      )}
      {move.to == null && move.from != null && (
        <span
          aria-hidden
          className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full"
          style={{ left: `${pct(move.from)}%`, right: 0, background: `linear-gradient(90deg, ${color}, transparent)` }}
        />
      )}
    </div>
  );
}
