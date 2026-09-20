"use client";

import { useMemo, useState } from "react";
import { diffShelf, type ShelfCapture, type ShelfRow } from "@/lib/kbeauty/shelf";
import { buildIndex, exposureOf, resolveBrand } from "@/lib/kbeauty/bridge";
import { KBEAUTY_COMPANIES } from "@/lib/kbeauty/universe";
import { MARKET_LABEL, productUrl } from "@/lib/kbeauty/marketplaces";
import type { BrandResolution, Expression } from "@/lib/kbeauty/types";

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
 */

const DEPTH = 100;

const EXPRESSION_CHIP: Record<Expression, { label: string; cls: string }> = {
  direct: { label: "DIRECT", cls: "border-accent-2/50 text-accent-2" },
  diluted: { label: "DILUTED", cls: "border-accent-2/30 text-accent-2/80" },
  none_private: { label: "PRIVATE", cls: "border-border text-text-faint" },
  ipo_pending: { label: "IPO", cls: "border-accent-3/40 text-accent-3" },
  unresolved: { label: "?", cls: "border-accent-3/50 text-accent-3" },
};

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

export function RankArrows({
  captures,
  priors,
  onSelect,
}: {
  captures: Record<string, ShelfCapture>;
  priors?: Record<string, ShelfCapture>;
  onSelect?: (symbol: string) => void;
}) {
  const markets = useMemo(() => Object.keys(captures), [captures]);
  const [market, setMarket] = useState<string>("ALL");
  const [brand, setBrand] = useState<string | null>(null);
  const [movedOnly, setMovedOnly] = useState(true);
  const idx = useMemo(() => buildIndex(KBEAUTY_COMPANIES), []);

  const { moves, unread, noPrior } = useMemo(() => {
    const out: Move[] = [];
    const dark: string[] = [];
    const noPrior: string[] = [];
    for (const m of markets) {
      const { diff } = diffShelf(captures[m], priors?.[m] ?? null);
      if (diff.rejected) {
        dark.push(m);
        continue;
      }
      // No usable prior: movement is unobserved for this whole marketplace.
      // Drawing its rows would assert moves nobody witnessed, so the market is
      // named in the notice strip and contributes nothing to the counts.
      if (diff.baseline) {
        noPrior.push(m);
        continue;
      }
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
    return { moves: out, unread: dark, noPrior };
  }, [markets, captures, priors]);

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
          res: resolveBrand(idx, mv.brand, captures[markets[0]].date),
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
    return [...acc.values()].sort((a, b) => b.momentum - a.momentum || b.skus - a.skus);
  }, [moves, idx, captures, markets]);

  const shown = useMemo(() => {
    let list = moves;
    if (market !== "ALL") list = list.filter((m) => m.market === market);
    if (brand) list = list.filter((m) => m.brand === brand);
    if (movedOnly) list = list.filter((m) => m.kind !== "flat");
    const weight = (m: Move) => (m.kind === "new" || m.kind === "exit" ? 1000 : Math.abs(m.delta ?? 0));
    return [...list].sort((a, b) => weight(b) - weight(a) || (a.to ?? 999) - (b.to ?? 999));
  }, [moves, market, brand, movedOnly]);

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

  const selected = roster.find((r) => r.brand === brand);

  return (
    <div className="flex h-full overflow-hidden">
      {/* ── Brand rail — same navigation as Charting SKUs ───────────────── */}
      {/* 224px was over half a 375px phone, leaving ~150px for the SKU rows
          and clipping them by 61px. Narrower rail on small screens. */}
      <aside className="flex w-36 shrink-0 flex-col border-r border-border sm:w-56">
        <div className="shrink-0 border-b border-border px-3 py-2">
          <h3 className="text-label font-semibold uppercase tracking-wider text-text-dim">
            Brands moving
          </h3>
          <p className="mt-0.5 text-label text-text-faint">
            {roster.length} brands · {moves.filter((m) => m.kind !== "flat").length} moves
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
            <span className="num text-data text-text-faint">
              {moves.filter((m) => m.kind !== "flat").length}
            </span>
          </button>
          {roster.map((r) => {
            const { ticker } = exposureOf(r.res);
            const active = brand === r.brand;
            const movers = r.up + r.down + r.entries + r.exits;
            return (
              <button
                key={r.brand}
                type="button"
                onClick={() => setBrand(active ? null : r.brand)}
                aria-current={active ? "true" : undefined}
                className={`flex w-full items-start gap-2 border-b border-border/30 px-3 py-1.5 text-left ${active ? "bg-panel-2" : "hover:bg-panel-2/50"}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-data font-semibold text-text">{r.brand}</span>
                  <span className="mt-px block truncate text-meta text-text-dim">
                    {r.res?.company.nameEn ?? "parent not verified"}
                  </span>
                  <span className="mt-px flex flex-wrap items-baseline gap-1 text-meta">
                    {ticker ? (
                      <span className="num text-accent-2">{ticker}</span>
                    ) : r.res ? (
                      <span
                        className={`rounded-full border px-1 ${EXPRESSION_CHIP[r.res.expression].cls}`}
                        // An inherited pending state names whose filing it is.
                        // Without it a brand read IPO PENDING while its own
                        // owner correctly read "listing reported" one tab away.
                        title={
                          r.res.pendingVia
                            ? `${r.res.pendingVia.nameEn} is the entity preparing to list, not ${r.res.company.nameEn}.`
                            : undefined
                        }
                      >
                        {EXPRESSION_CHIP[r.res.expression].label}
                        {r.res.pendingVia && ` · via ${r.res.pendingVia.nameEn}`}
                      </span>
                    ) : null}
                    {r.up > 0 && <span className="text-up">▲{r.up}</span>}
                    {r.down > 0 && <span className="text-down">▼{r.down}</span>}
                    {r.entries > 0 && <span className="text-accent-3">+{r.entries}</span>}
                  </span>
                </span>
                <span className="num shrink-0 text-sm font-semibold text-text">{movers}</span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* ── Movement rows ────────────────────────────────────────────────── */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="shrink-0 border-b border-border px-4 py-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="text-sm font-semibold text-text">
              {brand ? `${brand} · rank movement` : "Rank movement"}
            </h2>
            <span className="text-label uppercase tracking-wider text-text-faint">
              {priors?.[markets[0]]?.date} → {captures[markets[0]]?.date}
            </span>
          </div>

          {selected && (
            <p className="mt-0.5 text-data text-text-dim">
              {selected.res?.company.nameEn ?? "parent not verified"}
              {(() => {
                const { ticker, via } = exposureOf(selected.res);
                if (!ticker) return null;
                return (
                  <>
                    {via && <span className="text-text-faint"> via</span>}
                    <span className="num text-accent-2"> {ticker}</span>
                  </>
                );
              })()}
            </p>
          )}

          <p className="mt-0.5 text-data text-text-dim">
            Each row is one SKU on a <b className="text-text">#1 → #100</b> track. Sorted by size of
            move. <span className="text-up">{counts.up} climbing</span> ·{" "}
            <span className="text-down">{counts.down} falling</span> ·{" "}
            <span className="text-accent-3">{counts.new} new</span>
            {counts.exit > 0 && <span className="text-down"> · {counts.exit} dropped</span>}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-label text-text-faint">
            <span className="flex items-center gap-1">
              <span aria-hidden className="inline-block size-1.5 rounded-full border border-text-faint bg-bg" />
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
                className={`rounded border px-2 py-0.5 text-label uppercase tracking-wider ${m === market ? "border-accent-2/50 bg-panel-2 text-text" : "border-border text-text-faint hover:text-text-dim"}`}
              >
                {m}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setMovedOnly((v) => !v)}
              className={`ml-2 rounded border px-2 py-0.5 text-label uppercase tracking-wider ${movedOnly ? "border-accent-2/50 bg-panel-2 text-text" : "border-border text-text-faint hover:text-text-dim"}`}
            >
              {movedOnly ? "Movers only" : "All SKUs"}
            </button>
            {unread.length > 0 && (
              <span className="ml-2 text-label text-down">{unread.join(", ")} unread — excluded</span>
            )}
            {noPrior.length > 0 && (
              <span className="ml-2 text-label text-accent-3">
                {noPrior.join(", ")} — no prior capture, movement not shown
              </span>
            )}
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {shown.length === 0 ? (
            market !== "ALL" && unread.includes(market) ? (
              // "We could not read this market" is not "nothing moved here".
              <div className="px-4 py-6">
                <p className="text-sm font-semibold text-text">Couldn’t check {market}</p>
                <p className="mt-1 text-data text-accent-2">
                  This capture failed — unread, not unchanged. No movement is shown because none
                  could be observed.
                </p>
              </div>
            ) : market !== "ALL" && noPrior.includes(market) ? (
              <div className="px-4 py-6">
                <p className="text-sm font-semibold text-text">No prior capture for {market}</p>
                <p className="mt-1 text-data text-accent-3">
                  Movement needs two captures to compare — this market has only one.
                </p>
              </div>
            ) : (
              <p className="px-4 py-6 text-xs text-text-dim">
                No movement in the visible slots
                {brand ? ` for ${brand}` : ""}
                {market !== "ALL" ? ` in ${market}` : ""}.
              </p>
            )
          ) : (
            <ul className="divide-y divide-border/30">
              {shown.map((m) => {
                const res = resolveBrand(idx, m.brand, captures[markets[0]].date);
                const { ticker } = exposureOf(res);
                const href = productUrl(m.market, m.asin);
                return (
                  <li
                    key={`${m.market}-${m.asin}`}
                    className={`grid grid-cols-[150px_minmax(0,1fr)_96px] items-center gap-2 px-4 py-1.5 ${ticker && onSelect ? "cursor-pointer hover:bg-panel-2/40" : ""}`}
                    onClick={ticker && onSelect ? () => onSelect(ticker) : undefined}
                  >
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-1">
                        <span className="text-meta font-semibold uppercase text-text-faint">
                          {m.market}
                        </span>
                        {!brand && (
                          <span className="truncate text-data font-semibold text-text">{m.brand}</span>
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

                    <ArrowTrack move={m} />

                    <div className="text-right">
                      {m.kind === "new" ? (
                        <span className="num text-data font-semibold text-accent-3">NEW #{m.to}</span>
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
function ArrowTrack({ move }: { move: Move }) {
  const pct = (r: number) => ((r - 0.5) / DEPTH) * 100;
  const color =
    move.kind === "up"
      ? "var(--up)"
      : move.kind === "down" || move.kind === "exit"
        ? "var(--down)"
        : move.kind === "new"
          ? "var(--accent-3)"
          : "var(--text-faint)";

  const label =
    move.kind === "new"
      ? `entered at rank ${move.to} of 100`
      : move.kind === "exit"
        ? `dropped out from rank ${move.from}`
        : `moved from rank ${move.from} to ${move.to} of 100`;

  return (
    <div className="relative h-5 rounded-sm bg-panel-2/60" role="img" aria-label={`${move.brand}: ${label}`}>
      {[25, 50, 75].map((q) => (
        <span key={q} aria-hidden className="absolute top-0 h-full w-px bg-border/50" style={{ left: `${q}%` }} />
      ))}
      <span aria-hidden className="absolute inset-y-0 left-0 w-[10%] rounded-l-sm bg-accent-2/[0.07]" />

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
