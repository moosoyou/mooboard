"use client";

import { useMemo, useState } from "react";
import { HistoryError, useShelfHistories, type HistoryPayload } from "@/lib/kbeauty/useShelfHistory";
import { bankedDays, historyNodeOffers, MIN_HISTORY_DAYS, pickNode, thinNodesNote, type NodeRead } from "@/lib/kbeauty/historyNodes";
import {
  BARE_TOLERANCE,
  compareWindows,
  coverageSpan,
  type BackdropDay,
  type ListingTenure,
  type MarketCalendar,
  type MarketPresence,
  type OwnerHistory,
} from "@/lib/kbeauty/history";
import { DURABLE_LABEL, heroBoundEstablished, mainMarket, ownerRead } from "@/lib/kbeauty/historyText";
import { MARKET_LABEL, MARKETS, productUrl } from "@/lib/kbeauty/marketplaces";
import { collectedSince, NODES } from "@/lib/kbeauty/nodes";
import { KBEAUTY_COMPANIES } from "@/lib/kbeauty/universe";
import { SILICON2_PERIODS, SILICON2_TOP10 } from "@/lib/kbeauty/silicon2Ranking";
import type { Expression } from "@/lib/kbeauty/types";
import { EXPRESSION_CHIP, markTone, READ_COVERAGE_WARN, UNREAD_HATCH } from "@/lib/kbeauty/signal";
import { BrandList, CompanyName } from "./ReferenceLinks";
import { ShelfConcentration } from "./ShelfConcentration";

/**
 * Shelf history — longevity and trend over the banked window (the last 180
 * banked days).
 *
 * The other tabs read the latest pair; this one reads the window. Three
 * layers, each one answerable from raw ranks: the K-beauty backdrop per market
 * (the tide every name rides on), the owner scorecard (one row per owner that
 * actually charted, laned by how it reaches a ticker), and per-listing tenure
 * ribbons with a templated so-what.
 *
 * WHAT IS DELIBERATELY ABSENT: composite scores, cross-market pooling of ranks,
 * growth percentages, fitted curves, and zero rows for companies the node never
 * reaches. Absent owners are one sentence; a missing day is a hatched gap; a
 * count under bare slots is a floor; a hero share is "≤" only when the bound
 * is established. Coverage is printed on the same row as every comparison.
 */

const LANES: { key: Expression; title: string }[] = [
  { key: "direct", title: "Direct · listed, consolidated" },
  { key: "diluted", title: "Diluted · listed, minority or equity-method" },
  { key: "ipo_pending", title: "IPO pending" },
  { key: "none_private", title: "Private · no tradable expression" },
  { key: "unresolved", title: "Parent not verified" },
];

/** Rank band → opacity. One hue, four lightness steps: sequential by
 *  construction. WHICH hue is the owner's, not the chart's — the tradable blue
 *  where the owner can be bought, neutral where it cannot (see `markTone`) — so
 *  a card for a private brand never borrows the colour that means "buy". */
const BAND_OPACITY = (rank: number) => (rank <= 10 ? 1 : rank <= 30 ? 0.7 : rank <= 50 ? 0.46 : 0.3);

/** The board's marketplace order (US first), not the alphabetical order the
 *  ledger's keys happen to sort into. */
const MARKET_ORDER = new Map(MARKETS.map((m, i) => [m.marketplace, i]));
const orderMarkets = (ms: string[]) => [...ms].sort((a, b) => (MARKET_ORDER.get(a) ?? 99) - (MARKET_ORDER.get(b) ?? 99) || a.localeCompare(b));

const NODE_OPTIONS = NODES.map((n) => ({ key: n.key, label: n.label }));
const NODE_KEYS = NODES.map((n) => n.key);
const RIBBON_ROWS = 8;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const nice = (d: string) => `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]}`;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const label = (m: string) => MARKET_LABEL[m] ?? m;
/** An unread day is a caution — the one place on this chart that must not be read. */
const HATCH = UNREAD_HATCH;

/** A listing's title without its brand prefix, whatever the brand's word count. */
function shortTitle(li: ListingTenure): string {
  const t = li.title ?? li.asin;
  return t.toLowerCase().startsWith(li.brand.toLowerCase()) ? t.slice(li.brand.length).replace(/^[\s·:,-]+/, "") || t : t;
}

export function ShelfHistoryPanel({ onSelect }: { onSelect?: (symbol: string) => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  // Every node is read, because which nodes to OFFER depends on each one's
  // banked days (historyNodes.ts): a ladder under MIN_HISTORY_DAYS is held
  // back from the selector and named beneath it, never silently dropped.
  const all = useShelfHistories(NODE_KEYS);
  const reads: Record<string, NodeRead> = {};
  NODE_KEYS.forEach((k, i) => {
    const r = all[i];
    reads[k] = r.isPending ? { state: "pending" } : r.isError ? { state: "error" } : { state: "ok", days: bankedDays(r.data.calendar) };
  });
  const offers = historyNodeOffers(NODE_OPTIONS, reads);
  const node = pickNode(picked, offers);
  const q = node ? all[NODE_KEYS.indexOf(node)] : null;
  const thinNote = thinNodesNote(offers.thin);
  // Present the ledger's markets in the board's order, once, for every child.
  const data = useMemo(() => (q?.data ? { ...q.data, markets: orderMarkets(q.data.markets) } : undefined), [q?.data]);
  const nodeLabel = NODE_OPTIONS.find((n) => n.key === node)?.label ?? node ?? "";
  const notProvisioned = !!q?.isError && q.error instanceof HistoryError && q.error.kind === "not_provisioned";

  return (
    // `relative`: the scroll root must contain its absolutely positioned
    // (sr-only) labels — see lib/kbeauty/__tests__/scrollRoots.test.ts.
    <div className="relative flex h-full flex-col overflow-y-auto">
      <div className="border-b border-border px-4 py-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="text-label uppercase tracking-wider text-text-faint">Browse node</span>
          <div className="flex flex-wrap gap-1">
            {offers.shown.map((n) => (
              <button
                key={n.key}
                type="button"
                onClick={() => setPicked(n.key)}
                aria-pressed={n.key === node}
                className={`rounded px-2 py-0.5 text-label font-semibold uppercase tracking-wider ${
                  n.key === node ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
                }`}
              >
                {n.label}
              </button>
            ))}
          </div>
          {data && data.window.dates.length > 0 && (
            <span className="num ml-auto text-label uppercase tracking-wider text-text-faint">
              banked {nice(data.window.first)} → {nice(data.window.last)} · {data.markets.reduce((a, m) => a + data.calendar[m].observed.length, 0)} market-days observed
            </span>
          )}
        </div>
        {/* Neutral, not amber: a ladder still accruing days is the collector
            working as declared, not a problem with this read. */}
        {thinNote && <p className="mt-1 max-w-[110ch] text-label text-text-faint">{thinNote}</p>}
      </div>

      {!q ? (
        offers.pending.length > 0 ? (
          <p className="px-4 py-6 text-xs text-text-dim">Folding the banked history…</p>
        ) : (
          <p className="px-4 py-6 text-xs text-text-dim">
            No ladder has {MIN_HISTORY_DAYS} banked days yet, so there is no history to read. History accrues from the first day the collector reads a node.
          </p>
        )
      ) : q.isPending ? (
        <p className="px-4 py-6 text-xs text-text-dim">Folding the banked history…</p>
      ) : notProvisioned ? (
        <div className="px-4 py-6">
          <p className="text-sm font-semibold text-text">Store not provisioned</p>
          <p className="mt-1 max-w-[80ch] text-data text-caution">
            The history tables are not set up yet — this is a configuration state, not an empty shelf. Run <code className="num">scripts/kbeauty-history.sql</code> in Supabase, then reload.
          </p>
          <p className="mt-1 max-w-[80ch] text-label text-text-faint">{q.error?.message}</p>
        </div>
      ) : q.isError ? (
        <div className="px-4 py-6">
          <p className="text-sm font-semibold text-text">Couldn’t load the history</p>
          <p className="mt-1 text-data text-caution">A failed load, not an empty shelf — nothing is shown because nothing could be read.</p>
          <p className="mt-1 max-w-[80ch] text-label text-text-faint">{q.error.message}</p>
        </div>
      ) : !data || data.window.dates.length === 0 ? (
        <p className="px-4 py-6 text-xs text-text-dim">
          No captures banked yet for {nodeLabel}. History accrues from the first day the collector reads this node.
        </p>
      ) : (
        <>
          <Backdrop data={data} />
          <ShelfConcentration data={data} onSelect={onSelect} />
          <Scorecard data={data} nodeLabel={nodeLabel} onSelect={onSelect} />
          <section className="border-b border-border px-4 pb-2 pt-4">
            <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">Longevity by listing</h3>
              <p className="text-label text-text-faint">
                One row per listing (the top {RIBBON_ROWS} by rank-weighted slot-days), one cell per day; fill is the rank band held. Empty = read and absent. Hatched = not read. Titles link to the listing on the marketplace it was read from.
              </p>
            </header>
            <div className="grid gap-3 lg:grid-cols-2">
              {data.owners.map((o) => (
                <TenureCard key={o.id} owner={o} data={data} nodeLabel={nodeLabel} />
              ))}
            </div>
          </section>
          <Stamps data={data} nodeLabel={nodeLabel} />
        </>
      )}
    </div>
  );
}

/* ── backdrop ─────────────────────────────────────────────────────── */

function Backdrop({ data }: { data: HistoryPayload }) {
  const dates = data.window.dates;
  const maxY = Math.max(10, ...data.markets.flatMap((m) => data.backdrop[m].map((b) => b.k + b.bare)));
  return (
    <section className="border-b border-border px-4 pb-3 pt-4">
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">K-beauty backdrop · slots held by mapped Korean brands, per market</h3>
        <p className="text-label text-text-faint">A floor: bare slots (rank + ASIN, no title yet) are the shaded band above the line. Failed captures are hatched, never interpolated.</p>
      </header>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {data.markets.map((m) => (
          <Strip key={m} market={m} dates={dates} days={data.backdrop[m]} calendar={data.calendar[m]} maxY={maxY} since={collectedSince(data.node, m)} />
        ))}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-micro text-text-faint">
        <span><i className="mr-1 inline-block h-0.5 w-3 bg-text-dim align-middle" />attributed K-brand slots (floor)</span>
        <span><i className="mr-1 inline-block h-0.5 w-3 bg-tradable-mark align-middle" />of which a listed owner you can buy</span>
        <span><i className="mr-1 inline-block size-2.5 border border-border-strong bg-text/10 align-middle" />floor + bare (untitled) slots — not a ceiling: brands the map does not know are not counted</span>
        <span><i className="mr-1 inline-block size-2.5 border border-border align-middle" style={{ background: HATCH }} />capture failed or not read</span>
        <span>Top-30 is exact on a day when no slot in ranks 1–30 is bare.</span>
      </p>
    </section>
  );
}

function Strip({ market, dates, days, calendar, maxY, since }: { market: string; dates: string[]; days: BackdropDay[]; calendar: MarketCalendar; maxY: number; since?: string }) {
  const W = 220, H = 64, PADL = 14, PADR = 26, PADT = 8, PADB = 4;
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const calBy = useMemo(() => new Map(calendar.days.map((d) => [d.date, d])), [calendar]);
  // The axis stays shared across markets so strips line up; only the
  // market's own coverage is drawn and counted. See `ShelfNode.since`.
  const span = coverageSpan(dates, since).length;
  const readShare = span ? calendar.observed.length / span : 0;
  const lowCoverage = readShare < READ_COVERAGE_WARN;
  const x = (i: number) => PADL + (i / Math.max(1, dates.length - 1)) * (W - PADR - PADL);
  const y = (v: number) => PADT + (1 - v / maxY) * (H - PADT - PADB);
  const last = days[days.length - 1];
  const li = dates.indexOf(last?.date ?? "");
  // Last 7 vs prior 7 observed days — the same windows the scorecard uses, so
  // the two surfaces cannot disagree; nothing is printed under 14 days.
  const enough = days.length >= 14;
  const prior7 = mean(days.slice(-14, -7).map((b) => b.k));
  const last7 = mean(days.slice(-7).map((b) => b.k));
  const bare0 = mean(days.slice(-14, -7).map((b) => b.bare));
  const bare1 = mean(days.slice(-7).map((b) => b.bare));
  // A break inside the two windows makes them incomparable, exactly as
  // compareWindows rules for the scorecard — this card used to print a 7-vs-7
  // the scorecard beside it withheld, while claiming the two "cannot disagree".
  const inWindow = new Set(days.slice(-14).map((b) => b.date));
  const brk = enough ? calendar.breaks.find((b) => inWindow.has(b.date)) : undefined;
  const bareOk = Math.abs(bare1 - bare0) < BARE_TOLERANCE;
  const comparable = enough && !brk && bareOk;

  let path = "";
  let tradablePath = "";
  let pen = false;
  const hatch: React.ReactNode[] = [];
  const bars: React.ReactNode[] = [];
  const hits: React.ReactNode[] = [];
  dates.forEach((d, i) => {
    const b = byDate.get(d);
    if (!b && since && d < since) {
      pen = false; // before this market joined the ladder — drawn once, below
      return;
    }
    if (!b) {
      const c = calBy.get(d);
      hatch.push(<rect key={d} x={x(i) - 1.5} y={PADT} width={3} height={H - PADT - PADB} fill={`url(#hatch-${market})`}><title>{`${nice(d)} · ${c?.state === "failed" ? `capture failed: ${c.reason ?? ""}` : "not read"}`}</title></rect>);
      pen = false;
      return;
    }
    path += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(b.k).toFixed(1)}`;
    tradablePath += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(b.kt).toFixed(1)}`;
    pen = true;
    if (b.bare) bars.push(<rect key={`b${d}`} x={x(i) - 1.6} y={y(b.k + b.bare)} width={3.2} height={Math.max(0, y(b.k) - y(b.k + b.bare))} className="fill-text/10" />);
    hits.push(
      <rect key={`h${d}`} x={x(i) - 2} y={PADT} width={4} height={H - PADT - PADB} fill="transparent">
        <title>{`${label(market)} · ${nice(d)}\n${b.k} attributed K-brand slots (floor)\n${b.kt} of them with a listed owner you can buy\n${b.bare} bare (untitled) → floor + bare ${b.k + b.bare}, not a ceiling\nTop-30: ${b.k30} attributed${b.top30Complete ? " (exact)" : ` (${b.bare30} untitled in the top 30)`}`}</title>
      </rect>,
    );
  });

  return (
    <div className="rounded-lg border border-border bg-panel p-2.5">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-2">
        <b className="shrink-0 text-data font-semibold text-text">{label(market)}</b>
        <span
          className={`num text-micro ${lowCoverage ? "text-caution" : "text-text-faint"}`}
          title={lowCoverage ? `${Math.round(100 * readShare)}% of days read${since ? ` since ${nice(since)}` : ""} — below ${Math.round(READ_COVERAGE_WARN * 100)}%, and gaps are never interpolated` : undefined}
        >
          {calendar.observed.length} of {span} days read{since && since > dates[0] ? ` · since ${nice(since)}` : ""}
        </span>
      </div>
      {/* Uniform scaling: the viewBox keeps its aspect, so text and the end
          marker are never stretched; the height follows the card's width. */}
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full overflow-visible" aria-label={`${label(market)} K-brand slots per day`}>
        <defs>
          <pattern id={`hatch-${market}`} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="1" height="4" className="fill-caution-mark/50" />
          </pattern>
        </defs>
        <line x1={PADL} x2={W - PADR} y1={y(0)} y2={y(0)} className="stroke-border" strokeWidth={1} />
        <line x1={PADL} x2={W - PADR} y1={y(10)} y2={y(10)} stroke="var(--chart-grid)" strokeWidth={1} />
        {maxY >= 20 && <line x1={PADL} x2={W - PADR} y1={y(20)} y2={y(20)} stroke="var(--chart-grid)" strokeWidth={1} />}
        <text x={0} y={y(10) - 2} fontSize={7} className="fill-text-faint" fontFamily="var(--font-mono), monospace">10</text>
        {maxY >= 20 && <text x={0} y={y(20) - 2} fontSize={7} className="fill-text-faint" fontFamily="var(--font-mono), monospace">20</text>}
        {since && since > dates[0] && (() => {
          // One band for the days before this market joined the ladder: not a
          // failure, so neither hatched nor amber — and not blank either.
          const i = dates.findIndex((d) => d >= since);
          const x1 = i < 0 ? W - PADR : x(i) - 1.5;
          return <rect x={PADL} y={PADT} width={Math.max(0, x1 - PADL)} height={H - PADT - PADB} className="fill-text/[0.06]"><title>{`not yet collected — ${label(market)} joined this ladder on ${nice(since)}`}</title></rect>;
        })()}
        {hatch}
        {bars}
        {/* Every attributed K-brand slot, owned by anyone — neutral. */}
        <path d={path} fill="none" className="stroke-text-dim" strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" />
        {/* The part a reader can buy: listed owners, direct or diluted. */}
        <path d={tradablePath} fill="none" className="stroke-tradable-mark" strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
        {last && li >= 0 && (
          <>
            <circle cx={x(li)} cy={y(last.k)} r={3} className="fill-text-dim stroke-panel" strokeWidth={1.5} />
            <text x={x(li) + 6} y={y(last.k) + 3.5} fontSize={9} className="fill-text" fontFamily="var(--font-mono), monospace">{last.k}</text>
            <circle cx={x(li)} cy={y(last.kt)} r={3} className="fill-tradable-mark stroke-panel" strokeWidth={1.5} />
            {/* Labelled only when there is room below the total's label. */}
            {y(last.kt) - y(last.k) >= 9 && (
              <text x={x(li) + 6} y={y(last.kt) + 3.5} fontSize={9} className="fill-tradable" fontFamily="var(--font-mono), monospace">{last.kt}</text>
            )}
          </>
        )}
        {hits}
      </svg>
      <div className="mt-1.5 flex justify-between text-micro text-text-faint">
        {enough ? (
          <span>
            prior 7 <b className="num text-text">{prior7.toFixed(1)}</b> · last 7 <b className="num text-text">{last7.toFixed(1)}</b>
            {comparable ? "" : brk ? (
              <span className="text-caution"> · not comparable: {brk.kind === "reshuffle" ? `node reshuffled on ${nice(brk.date)}` : `continuity unobservable before ${nice(brk.date)}`}</span>
            ) : (
              <span className="text-caution"> · bare {bare0.toFixed(1)}→{bare1.toFixed(1)}: not comparable</span>
            )}
          </span>
        ) : (
          <span>fewer than 14 days read — no 7-vs-7</span>
        )}
        <span>top-30 <b className="num text-text">{last?.k30 ?? "—"}</b>{last && !last.top30Complete ? <span className="text-caution"> ({last.bare30} untitled)</span> : ""}</span>
      </div>
    </div>
  );
}

/* ── scorecard ────────────────────────────────────────────────────── */

function Scorecard({ data, nodeLabel, onSelect }: { data: HistoryPayload; nodeLabel: string; onSelect?: (symbol: string) => void }) {
  const s2 = useMemo(() => {
    const latest = SILICON2_PERIODS[SILICON2_PERIODS.length - 1];
    return new Map(SILICON2_TOP10[latest].map((b, i) => [b, i + 1]));
  }, []);
  const present = new Set(data.owners.map((o) => o.id));
  const absentListed = KBEAUTY_COMPANIES.filter((c) => c.listed && (c.tier === "brand_owner" || c.tier === "conglomerate") && !present.has(c.id));
  const absentPrivate = KBEAUTY_COMPANIES.filter((c) => !c.listed && c.tier === "brand_owner" && !present.has(c.id)).length;
  const bareNow = data.markets.map((m) => data.backdrop[m][data.backdrop[m].length - 1]?.bare ?? 0);

  return (
    <section className="border-b border-border px-4 pb-3 pt-4">
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">Owner scorecard</h3>
        <p className="text-label text-text-faint">One row per owner with at least one attributed slot-day. Grouped by how the brand reaches a ticker. No composite score, no cross-market pooling of ranks.</p>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] border-collapse text-data">
          <thead>
            <tr className="border-b border-border-strong text-left align-bottom text-micro uppercase tracking-wider text-text-faint">
              <th className="px-2 py-1.5 font-semibold">Owner<small className="block font-normal normal-case tracking-normal">brand · expression</small></th>
              <th className="px-2 py-1.5 font-semibold">Where · how much<small className="block font-normal normal-case tracking-normal">days present / days read · slots on latest day (bare)</small></th>
              <th className="px-2 py-1.5 font-semibold">How durable<small className="block font-normal normal-case tracking-normal">listings {DURABLE_LABEL} / titled listings · top-10 listing-days</small></th>
              <th className="px-2 py-1.5 font-semibold">How concentrated<small className="block font-normal normal-case tracking-normal">top listing’s share of rank-weighted slot-days, main market</small></th>
              <th className="px-2 py-1.5 font-semibold">Did it move<small className="block font-normal normal-case tracking-normal">median of last 7 vs prior 7 observed days, main market</small></th>
              <th className="px-2 py-1.5 font-semibold">Who owns it</th>
            </tr>
          </thead>
          <tbody>
            {LANES.map((lane) => {
              const rows = data.owners.filter((o) => o.expression === lane.key);
              if (!rows.length) return null;
              return (
                <RowGroup key={lane.key} title={lane.title}>
                  {rows.map((o) => (
                    <OwnerRow key={o.id} owner={o} data={data} s2={s2} onSelect={onSelect} />
                  ))}
                </RowGroup>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 max-w-[100ch] text-label text-text-faint">
        <b className="font-medium text-text-dim">No attributed slot on any observed day, all markets, this window:</b>{" "}
        {absentListed.length
          ? absentListed.map((c, i) => (
              <span key={c.id}>
                {i > 0 && " · "}
                <CompanyName id={c.id}>{c.nameEn}</CompanyName>
                {c.ticker ? ` ${c.ticker}` : ""}
              </span>
            ))
          : "none of the listed owners"}
        .
        No titled slot was attributed to them on the {nodeLabel} ladder — a floor, not proof of absence: bare slots ({bareNow.join("/")} on the latest ladders) and titles the map does not match may still hold their listings. {absentPrivate} mapped private owners are likewise unattributed.
      </p>
    </section>
  );
}

function RowGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <tr>
        <td colSpan={6} className="px-2 pb-1 pt-3 text-micro font-semibold uppercase tracking-wider text-text-faint">{title}</td>
      </tr>
      {children}
    </>
  );
}

function MoveCell({ m }: { m: MarketPresence }) {
  const c = compareWindows(m.series, m.breaks);
  if (!c) return <b className="font-semibold text-text">window not readable</b>;
  return (
    <>
      <b className="num font-semibold text-text">{c.slotsPrior} → {c.slotsLast}</b> slots
      <span className="num block text-micro text-text-faint">best #{c.bestPrior ?? "—"} → #{c.bestLast ?? "—"}</span>
      {c.comparable ? (
        <span className="num block text-micro text-text-faint">{label(m.marketplace)} · bare {c.barePrior.toFixed(1)} → {c.bareLast.toFixed(1)}{c.reason ? ` · best withheld: ${c.reason}` : ""}</span>
      ) : (
        <span className="block text-micro text-caution">not comparable: {c.reason}</span>
      )}
    </>
  );
}

function OwnerRow({ owner: o, data, s2, onSelect }: { owner: OwnerHistory; data: HistoryPayload; s2: Map<string, number>; onSelect?: (symbol: string) => void }) {
  const main = mainMarket(o);
  const listings = Object.values(o.markets).reduce((a, m) => a + m.listingCount, 0);
  const durable = Object.values(o.markets).reduce((a, m) => a + m.durable, 0);
  const top10 = Object.values(o.markets).reduce((a, m) => a + m.top10Days, 0);
  const chip = EXPRESSION_CHIP[o.expression];
  const heroUrl = main.heroAsin ? productUrl(main.marketplace, main.heroAsin) : null;
  return (
    <tr className="border-b border-border align-top">
      <td className="px-2 py-2">
        <CompanyName id={o.id} className="block font-semibold text-text">
          {o.name}
        </CompanyName>
        {o.ticker && (
          <>
            {/* A ticker that belongs to a listed ANCESTOR is labelled as such —
                otherwise the row reads as though this owner were the listed one. */}
            {o.viaName && <span className="text-label text-text-faint">via {o.viaName}</span>}
            <button type="button" onClick={() => onSelect?.(o.ticker!)} className="num text-label text-tradable hover:underline">{o.ticker}</button>
          </>
        )}
        <BrandList brands={o.brands} asOf={data.window.last} className="block text-label text-text-faint" />
      </td>
      <td className="px-2 py-2">
        <div className="grid min-w-[300px] grid-cols-5 gap-1.5">
          {data.markets.map((m) => {
            const x = o.markets[m];
            const cal = data.calendar[m];
            if (!x) {
              // Read on every observed day, never attributed: a zero over a
              // known denominator, not a dash that reads as "not read".
              const bare = data.backdrop[m][data.backdrop[m].length - 1]?.bare ?? 0;
              return (
                <div key={m} className="text-micro text-text-faint" title={`${label(m)}: read on ${cal.observed.length} days, no attributed slot on any · ${bare} bare on the latest ladder`}>
                  <span className="font-semibold tracking-wider">{m}</span>
                  <span className="mt-0.5 block h-1 rounded bg-panel-2" />
                  <span className="num">0/{cal.observed.length} · 0<span className="text-text-faint"> ({bare})</span></span>
                </div>
              );
            }
            return (
              <div key={m} className="text-micro text-text-dim" title={`${label(m)}: present ${x.presenceDays} of ${x.observed} days read · latest day ${x.latestSlots} slots${x.latestBest ? `, best #${x.latestBest}` : ""} · ${x.bareLatest} bare · best in window #${x.best}`}>
                <span className="font-semibold tracking-wider text-text">{m}</span>
                <span className="mt-0.5 block h-1 overflow-hidden rounded bg-panel-2"><i className={`block h-full rounded ${markTone(o.expression).bg}`} style={{ width: `${Math.round((100 * x.presenceDays) / x.observed)}%` }} /></span>
                <span className="num">{x.presenceDays}/{x.observed} · {x.latestSlots}<span className="text-text-faint"> ({x.bareLatest})</span></span>
              </div>
            );
          })}
        </div>
      </td>
      <td className="px-2 py-2">
        <b className="num font-semibold text-text">{durable} / {listings}</b>
        <span className="num block text-micro text-text-faint">{top10} top-10 listing-days</span>
      </td>
      <td className="px-2 py-2">
        {main.listingCount < 2 ? (
          <><b className="font-semibold text-text">single visible listing</b><span className="block text-micro text-text-faint">{label(main.marketplace)} · no concentration stated</span></>
        ) : (
          <>
            <b className="num font-semibold text-text">{heroBoundEstablished(main) ? "≤ " : ""}{Math.round((main.heroShare ?? 0) * 100)}%</b>
            <span className="block text-micro text-text-faint">{label(main.marketplace)} · {heroBoundEstablished(main) ? "bound established every observed day" : `among attributed listings · bound on ${main.boundDays} of ${main.observed} days`}</span>
            {heroUrl ? (
              <a href={heroUrl} target="_blank" rel="noopener noreferrer" className="block max-w-[26ch] truncate text-micro text-text-faint hover:text-text hover:underline" title={`${main.heroTitle ?? main.heroAsin} · ${label(main.marketplace)}`}>{main.heroTitle ?? main.heroAsin}</a>
            ) : (
              <span className="block max-w-[26ch] truncate text-micro text-text-faint" title={main.heroTitle}>{main.heroTitle ?? main.heroAsin}</span>
            )}
          </>
        )}
      </td>
      <td className="px-2 py-2"><MoveCell m={main} /></td>
      <td className="px-2 py-2">
        {/* A pending state inherited from a PARENT names the filer: this owner's
            own declared state is not "pending", and a bare chip here would read
            as though it were the one that filed. */}
        <span className={`inline-block rounded border px-1.5 py-0.5 text-micro font-semibold tracking-wider ${chip.cls}`}>
          {chip.label}
          {o.pendingViaName && ` · via ${o.pendingViaName}`}
        </span>{" "}
        {o.brands.map((b) => s2.get(b) && <span key={b} className="inline-block rounded border border-dashed border-border-strong px-1.5 py-0.5 text-micro font-semibold tracking-wider text-text-dim" title={`Silicon2 ${SILICON2_PERIODS[SILICON2_PERIODS.length - 1]} rank — a distributor's book, not an Amazon measure`}>S2 #{s2.get(b)}</span>)}
        {o.ipoStatus && <span className="block text-micro text-text-faint">{o.ipoStatus}</span>}
      </td>
    </tr>
  );
}

/* ── tenure cards ─────────────────────────────────────────────────── */

function TenureCard({ owner: o, data, nodeLabel }: { owner: OwnerHistory; data: HistoryPayload; nodeLabel: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  // The picked market survives a data refresh; an owner that lost that market
  // falls back to its main one rather than rendering a hole.
  const mk = (picked && o.markets[picked]) || mainMarket(o);
  const cal = data.calendar[mk.marketplace];
  const read = ownerRead(o, nodeLabel);
  const chip = EXPRESSION_CHIP[o.expression];
  const tone = markTone(o.expression);
  const since = collectedSince(data.node, mk.marketplace);
  const span = coverageSpan(data.window.dates, since).length;
  const rows = mk.listings.slice(0, RIBBON_ROWS);
  const c = compareWindows(mk.series, mk.breaks);
  const bound = heroBoundEstablished(mk);

  return (
    <article className="flex min-w-0 flex-col gap-2.5 rounded-lg border border-border bg-panel p-3">
      <header className="flex flex-wrap items-center gap-2">
        <h4 className="text-sm font-semibold text-text">
          <CompanyName id={o.id}>{o.name}</CompanyName>
        </h4>
        {o.ticker && (
          <>
            {o.viaName && <span className="text-label text-text-faint">via {o.viaName}</span>}
            <span className="num text-data text-tradable">{o.ticker}</span>
          </>
        )}
        <span className={`rounded border px-1.5 py-0.5 text-micro font-semibold tracking-wider ${chip.cls}`}>
          {chip.label}
          {o.pendingViaName && ` · via ${o.pendingViaName}`}
        </span>
        <BrandList brands={o.brands} asOf={data.window.last} className="text-data text-text-dim" />
        <div className="ml-auto flex gap-0.5">
          {data.markets.filter((m) => o.markets[m]).map((m) => (
            <button key={m} type="button" onClick={() => setPicked(m)} aria-pressed={m === mk.marketplace} className={`rounded px-1.5 py-0.5 text-micro font-semibold tracking-wider ${m === mk.marketplace ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"}`}>{m}</button>
          ))}
        </div>
      </header>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Present" value={<>{mk.presenceDays}<small className="text-label font-normal text-text-faint"> / {mk.observed} days</small></>} sub={`${label(mk.marketplace)} · ${span - mk.observed} not read${since ? ` since ${nice(since)}` : ""}`} />
        <Stat label="Durable listings" value={<>{mk.durable}<small className="text-label font-normal text-text-faint"> / {mk.listingCount}</small></>} sub={`${DURABLE_LABEL} · ${mk.top10Days} top-10 days`} />
        {mk.listingCount < 2 ? (
          <Stat label="Concentration" value={<>single<small className="text-label font-normal text-text-faint"> listing</small></>} sub="no share stated by rule" />
        ) : (
          <Stat label="Hero share" value={<>{bound ? "≤" : ""}{Math.round((mk.heroShare ?? 0) * 100)}%</>} sub={bound ? "bound established every observed day" : `among attributed · bound on ${mk.boundDays}/${mk.observed} days`} />
        )}
        {!c ? (
          <Stat label="Best rank, 7 vs 7" value="—" sub="window not readable" />
        ) : (
          <Stat label="Best rank, 7 vs 7" value={<>#{c.bestPrior ?? "—"} → #{c.bestLast ?? "—"}</>} sub={c.comparable ? `slots ${c.slotsPrior} → ${c.slotsLast} · comparable coverage${c.reason ? ` · best withheld: ${c.reason}` : ""}` : `not comparable: ${c.reason}`} warn={!c.comparable} />
        )}
      </div>

      <Ribbon rows={rows} mk={mk} cal={cal} dates={data.window.dates} tone={tone} since={since} />

      <p className="flex flex-wrap gap-x-3 gap-y-1 text-micro text-text-faint">
        {[["rank 1–10", BAND_OPACITY(1)], ["11–30", BAND_OPACITY(11)], ["31–50", BAND_OPACITY(31)], ["51–100", BAND_OPACITY(51)]].map(([l, op]) => (
          <span key={String(l)}><i className={`mr-1 inline-block size-2.5 rounded-sm align-middle ${tone.swatch}`} style={{ opacity: op as number }} />{l}</span>
        ))}
        <span><i className="mr-1 inline-block size-2.5 border border-border align-middle" style={{ background: HATCH }} />not read</span>
        {since && since > data.window.dates[0] && <span><i className="mr-1 inline-block size-2.5 border border-border bg-text/10 align-middle" />not yet collected — {label(mk.marketplace)} joined this ladder on {nice(since)}</span>}
        {rows.some((li) => li.elsewhere.length > 0) && <span><i className={`mr-1 inline-block size-2.5 rounded-sm border align-middle ${tone.border}`} />on the ladder, credited to a different owner that day</span>}
        <span>count before title = days present (≥ means on the chart since the first read day)</span>
        {mk.listingCount > rows.length && <span className="num">{rows.length} of {mk.listingCount} listings shown, by rank-weighted slot-days</span>}
      </p>

      <dl className="grid grid-cols-[6.5rem_1fr] gap-x-2 gap-y-1 border-t border-border pt-2 text-data">
        <dt className="text-micro font-semibold uppercase tracking-wider text-text-faint">Shows</dt><dd className="max-w-[72ch] text-text-dim">{read.shows}</dd>
        <dt className="text-micro font-semibold uppercase tracking-wider text-text-faint">Cannot say</dt><dd className="max-w-[72ch] text-text-dim">{read.cannot}</dd>
        <dt className="text-micro font-semibold uppercase tracking-wider text-text-faint">Watch</dt><dd className="max-w-[72ch] text-text-dim">{read.watch}</dd>
      </dl>
    </article>
  );
}

function Stat({ label: l, value, sub, warn }: { label: string; value: React.ReactNode; sub: string; warn?: boolean }) {
  return (
    <div className="min-w-0 rounded border border-border px-2 py-1.5">
      <span className="block text-micro uppercase tracking-wider text-text-faint">{l}</span>
      <span className="num block text-base font-semibold leading-tight text-text">{value}</span>
      <span className={`block text-micro ${warn ? "text-caution" : "text-text-faint"}`}>{sub}</span>
    </div>
  );
}

function Ribbon({ rows, mk, cal, dates, tone, since }: { rows: ListingTenure[]; mk: MarketPresence; cal: MarketCalendar; dates: string[]; tone: ReturnType<typeof markTone>; since?: string }) {
  const obsIdx = useMemo(() => new Map(cal.observed.map((d, i) => [d, i])), [cal]);
  const calBy = useMemo(() => new Map(cal.days.map((d) => [d.date, d])), [cal]);
  const breakBy = useMemo(() => new Map(cal.breaks.map((b) => [b.date, b])), [cal]);
  const CW = 9, CH = 12, GAP = 1, AX = 14;
  const W = dates.length * (CW + GAP);
  const H = rows.length * (CH + GAP) + AX;
  const m = mk.marketplace;
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[560px] grid-cols-[200px_1fr] items-start gap-x-2">
        <div className="flex flex-col">
          {rows.map((li) => {
            const url = productUrl(m, li.asin);
            const text = `${li.censored ? "≥" : ""}${li.days} · ${shortTitle(li).slice(0, 34)}`;
            const tip = `${li.brand} ${(li.title ?? "").slice(0, 80)}\npresent ${li.days} of ${mk.observed} observed days · longest run ${li.longest} observed days · peak #${li.peak}${li.censored ? " · on chart since ≤ first read day" : ` · first seen ${nice(li.first)}`}`;
            return url ? (
              <a key={li.asin} href={url} target="_blank" rel="noopener noreferrer" title={tip} className="mb-px block h-3 truncate text-micro leading-3 text-text-dim hover:text-text hover:underline">
                <span className="num">{text}</span>
              </a>
            ) : (
              <span key={li.asin} title={tip} className="num mb-px block h-3 truncate text-micro leading-3 text-text-dim">{text}</span>
            );
          })}
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block overflow-visible" aria-label={`tenure ribbon ${label(m)}`}>
          <defs>
            <pattern id={`hatch2-${m}`} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="1" height="4" className="fill-caution-mark/50" />
            </pattern>
          </defs>
          {dates.map((d, i) => {
            const x = i * (CW + GAP);
            const oi = obsIdx.get(d);
            const nearEnd = i > dates.length - 4;
            const tick = (i === 0 || (d.endsWith("-01") && i >= 3)) ? (
              <text x={nearEnd ? x + CW : x} y={H - 3} fontSize={8} textAnchor={nearEnd ? "end" : "start"} className="fill-text-faint" fontFamily="var(--font-mono), monospace">{nice(d)}</text>
            ) : null;
            // Before the market joined this ladder. NOT blank: a blank cell
            // already means "read, and the listing was absent", so drawing
            // uncollected days blank would claim reads that never happened.
            if (oi == null && since && d < since)
              return (
                <g key={d}>
                  <rect x={x} y={0} width={CW} height={H - AX} className="fill-text/10"><title>{`${nice(d)} · not yet collected — ${label(m)} joined this ladder on ${nice(since)}`}</title></rect>
                  {tick}
                </g>
              );
            if (oi == null) {
              const c = calBy.get(d);
              return (
                <g key={d}>
                  <rect x={x} y={0} width={CW} height={H - AX} fill={`url(#hatch2-${m})`}><title>{`${nice(d)} · ${c?.state === "failed" ? `capture failed: ${c.reason ?? ""}` : "not read"}`}</title></rect>
                  {tick}
                </g>
              );
            }
            const brk = breakBy.get(d);
            return (
              <g key={d}>
                {rows.map((li, r) => {
                  const rk = li.ranks[oi];
                  const y = r * (CH + GAP);
                  if (rk != null)
                    return <rect key={li.asin} x={x} y={y} width={CW} height={CH} rx={1.5} className={tone.fill} fillOpacity={BAND_OPACITY(rk)}><title>{`${li.brand} · ${label(m)} · ${nice(d)} · rank #${rk}${rk === li.peak ? " · peak" : ""}`}</title></rect>;
                  if (li.elsewhere.includes(oi))
                    return <rect key={li.asin} x={x + 0.5} y={y + 0.5} width={CW - 1} height={CH - 1} rx={1.5} fill="transparent" className={tone.stroke} strokeWidth={1}><title>{`${li.brand} · ${nice(d)} · on the ladder, credited to a different owner that day`}</title></rect>;
                  return <rect key={li.asin} x={x} y={y} width={CW} height={CH} fill="transparent"><title>{`${li.brand} · ${nice(d)} · read, not in the Top-100`}</title></rect>;
                })}
                {brk && <line x1={x - 0.5} x2={x - 0.5} y1={0} y2={H - AX} className="stroke-caution-mark" strokeWidth={1}><title>{`${nice(d)} · ${brk.kind === "reshuffle" ? "node reshuffled" : "continuity unobservable across a gap"} (${Math.round(brk.churn * 100)}% turnover) — runs are cut here`}</title></line>}
                {tick}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

/* ── stamps ───────────────────────────────────────────────────────── */

function Stamps({ data, nodeLabel }: { data: HistoryPayload; nodeLabel: string }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 px-4 py-3 text-micro text-text-faint">
      <span><b className="font-medium text-text-dim">Node</b> Amazon Best Sellers · {nodeLabel} · 07:00 KST snapshot · {data.windowDays}-day window</span>
      <span><b className="font-medium text-text-dim">K-mapped share of banked slot-days</b> <span className="num">{data.totalSlotDays ? ((100 * data.attributedSlotDays) / data.totalSlotDays).toFixed(1) : "0.0"}%</span></span>
      <span><b className="font-medium text-text-dim">Untitled by rank band</b> 1–30 <span className="num">{data.blindByBand["1-30"]}%</span> · 31–50 <span className="num">{data.blindByBand["31-50"]}%</span> · 51–80 <span className="num">{data.blindByBand["51-80"]}%</span> · 81–100 <span className="num">{data.blindByBand["81-100"]}%</span></span>
      <span><b className="font-medium text-text-dim">Not captured</b> price, seller of record, coupons</span>
      {data.runsTruncated && <span className="text-caution"><b className="font-medium">Failure reasons truncated</b> — the oldest failed days show as “not read”</span>}
      <span><b className="font-medium text-text-dim">Every figure</b> is arithmetic on raw ranks, attributed at read time against the live universe map</span>
    </p>
  );
}
