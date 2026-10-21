"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { HistoryError, useShelfHistories, type HistoryPayload } from "@/lib/kbeauty/useShelfHistory";
import { bankedDays, historyNodeOffers, MIN_HISTORY_DAYS, pickNode, type NodeRead } from "@/lib/kbeauty/historyNodes";
import {
  BARE_TOLERANCE,
  compareWindows,
  sevenSevenWindows,
  spansTurnover,
  type BackdropDay,
  type ListingTenure,
  type MarketCalendar,
  type MarketPresence,
  type OwnerHistory,
} from "@/lib/kbeauty/history";
import {
  DURABLE_LABEL,
  TURNOVER_CARD_NOTE,
  TURNOVER_RULE,
  churnText,
  heroBoundEstablished,
  mainMarket,
  ownerRead,
  readWindowsText,
  shownMove,
  turnoverCards,
  turnoverSentence,
  turnoverText,
  turnoversWithin,
  type TurnoverSubject,
} from "@/lib/kbeauty/historyText";
import { SALE_QUORUM_MARKETS } from "@/lib/kbeauty/shelf";
import { K_BRAND_SHORT, SLOT_CHANGE_CAVEAT, atLeast, partOfFloor } from "@/lib/kbeauty/amazonTerms";
import { MARKET_LABEL, MARKETS, productUrl } from "@/lib/kbeauty/marketplaces";
import { collectedSince, NODES, readTimeOf } from "@/lib/kbeauty/nodes";
import { MARKET_NAME } from "@/lib/kbeauty/overview";
import { SILICON2_PERIODS, SILICON2_TOP10 } from "@/lib/kbeauty/silicon2Ranking";
import type { Expression } from "@/lib/kbeauty/types";
import { EXPRESSION_CHIP, markTone } from "@/lib/kbeauty/signal";
import { AboutLink, BrandList, CompanyName, TurnoverTerm } from "./ReferenceLinks";
import { ShelfConcentration } from "./ShelfConcentration";
import { HISTORY_UNAVAILABLE } from "@/lib/kbeauty/unavailable";
import { keepTogetherIn } from "@/lib/kbeauty/keepTogether";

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
 * growth percentages, fitted curves, zero rows for companies the node never
 * reaches, and owners whose parent is not established. FACTS ONLY: a day not
 * read is a plain gap (a strip starts at the day its market joined the
 * list); every K-brand count is a floor, marked ≥ (untitled slots, brands
 * outside the map and matcher misses are never counted); a top listing's share
 * is shown only as an established bound ("≤"); a 7-vs-7 change only where its
 * windows pass the gates, with the dates of its two read-count windows. The gates, the owners not on the board and the
 * coverage stats are stated in the Reference.
 *
 * A MARKET-WIDE TURNOVER (history.ts rule 2) is drawn as recorded and dated
 * on a card of its own; the 7-vs-7 readings that span its date say so in ONE
 * clause per section — under the strips, in the scorecard's header, above the
 * owner cards, under Who holds (`spansTurnover`, `turnoverText`) — not once
 * per card — and is drawn as a dashed rule on the strips and the tenure
 * ribbons of every Western market, so a window that holds it can be read in
 * two halves. Nothing is adjusted for it.
 */

/** Lanes by how the brand reaches a ticker. Owners whose parent is not established have no lane (and no row, no card). */
const LANES: { key: Expression; title: string }[] = [
  { key: "direct", title: "Direct · listed, consolidated" },
  { key: "diluted", title: "Diluted · listed, minority or equity-method" },
  { key: "ipo_pending", title: "IPO pending" },
  { key: "none_private", title: "Private · no tradable expression" },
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

const SHOW_SETUP = process.env.NODE_ENV !== "production";

/** A listing's title without its brand prefix, whatever the brand's word count. */
function shortTitle(li: ListingTenure): string {
  const t = li.title ?? li.asin;
  return t.toLowerCase().startsWith(li.brand.toLowerCase()) ? t.slice(li.brand.length).replace(/^[\s·:,-]+/, "") || t : t;
}

export function ShelfHistoryPanel({ onSelect }: { onSelect?: (symbol: string) => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  // Every node is read, because which nodes to OFFER depends on each one's
  // banked days (historyNodes.ts): a ladder under MIN_HISTORY_DAYS is left out
  // of the selector; the rule is stated once, in the Reference.
  const all = useShelfHistories(NODE_KEYS);
  const reads: Record<string, NodeRead> = {};
  NODE_KEYS.forEach((k, i) => {
    const r = all[i];
    reads[k] = r.isPending ? { state: "pending" } : r.isError ? { state: "error" } : { state: "ok", days: bankedDays(r.data.calendar) };
  });
  const offers = historyNodeOffers(NODE_OPTIONS, reads);
  const node = pickNode(picked, offers);
  const q = node ? all[NODE_KEYS.indexOf(node)] : null;
  // Present the ledger's markets in the board's order, once, for every child.
  const data = useMemo(() => (q?.data ? { ...q.data, markets: orderMarkets(q.data.markets) } : undefined), [q?.data]);
  const nodeLabel = NODE_OPTIONS.find((n) => n.key === node)?.label ?? node ?? "";
  const notProvisioned = !!q?.isError && q.error instanceof HistoryError && q.error.kind === "not_provisioned";

  // Every section's prose with its breaks held (keepTogether): its dates, marks and "top-10" / "K-brand" never split. Each
  // section below that builds its own text is a render point of its own, and holds its own.
  return keepTogetherIn(
    // `relative`: the scroll root must contain its absolutely positioned
    // (sr-only) labels — see lib/kbeauty/__tests__/scrollRoots.test.ts.
    <div className="relative flex h-full flex-col overflow-y-auto">
      <div className="border-b border-border px-4 py-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="text-label uppercase tracking-wider text-text-faint">List</span>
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
              banked {nice(data.window.first)} → {nice(data.window.last)} · {data.markets.reduce((a, m) => a + data.calendar[m].observed.length, 0)} market-days read
            </span>
          )}
        </div>
      </div>

      {(!q && offers.pending.length > 0) || q?.isPending ? (
        <p className="px-4 py-6 text-xs text-text-dim">Folding the banked history…</p>
      ) : !q && !offers.shown.length && offers.pending.length === 0 && Object.values(reads).every((r) => r.state === "ok") ? (
        // A standing count, not a failure: no list has banked enough days to read yet.
        <p className="px-4 py-6 text-data text-text-dim">No list has {MIN_HISTORY_DAYS} banked days yet.</p>
      ) : !q || q.isError || !data || data.window.dates.length === 0 ? (
        <div className="px-4 py-6">
          <p className="text-data text-text-dim">{HISTORY_UNAVAILABLE}</p>
          {SHOW_SETUP && notProvisioned && (
            <p className="mt-1 max-w-[80ch] text-label text-text-faint">
              Development: the history tables are not set up. Run <code className="num">scripts/kbeauty-history.sql</code> in Supabase, then reload.
            </p>
          )}
        </div>
      ) : (
        <>
          <Backdrop data={data} />
          <TurnoverCards data={data} />
          <ShelfConcentration data={data} onSelect={onSelect} />
          <Scorecard data={data} nodeLabel={nodeLabel} onSelect={onSelect} />
          <section className="border-b border-border px-4 pb-2 pt-4">
            <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">Longevity by listing</h3>
              <p className="text-label text-text-faint">
                One row per listing (the top {RIBBON_ROWS} by rank-weighted slot-days), one cell per day read; fill is the rank band held, an empty cell on the track is read and absent. Titles link to the listing on the marketplace it was read from.
                <CardsTurnover data={data} />
              </p>
            </header>
            <div className="grid gap-3 lg:grid-cols-2">
              {data.owners
                .filter((o) => o.expression !== "unresolved")
                .map((o) => (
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

/** The market-wide turnovers a market's 7-vs-7 label names (the strips', the scorecard's and the owner cards' — the same days). */
const sevenSevenTurnovers = (data: HistoryPayload, m: string) => spansTurnover(sevenSevenWindows(data.calendar[m]?.observed ?? []), data.marketEvents, m);

/** One section's clause over the 7-vs-7 readings it shows (`markets`), the date named once: "the comparisons of the 7 reads before the last 7 with the last 7 in US and UK span …", or null — earlier window first, as the arrows and dates run. */
function sevenSevenText(data: HistoryPayload, markets: Iterable<string>, sentence = false): string | null {
  const spans = orderMarkets([...new Set(markets)]).map((m) => ({ who: MARKET_NAME[m] ?? m, ...sevenSevenTurnovers(data, m) }));
  return (sentence ? turnoverSentence : turnoverText)(spans, spans.length, SEVEN_SEVEN);
}

/** A 7-vs-7 reading's name in every label of it — the strips', the scorecard's, the cards' header and a picked market's Best rank stat — so one comparison is never named two ways. */
const SEVEN_SEVEN: TurnoverSubject = ["the comparison of the 7 reads before the last 7 with the last 7", "the comparisons of the 7 reads before the last 7 with the last 7"];

/**
 * The market-wide turnover dates a market's strip and ribbon mark (framing
 * point 4): every recorded event, on every Western market — the label applies
 * "read that day or not" (aboutData.MARKET_WIDE_TURNOVER_RULE) — and never on
 * Japan, which no event counts or labels.
 */
const turnoverDates = (data: Pick<HistoryPayload, "marketEvents">, m: string): string[] =>
  (SALE_QUORUM_MARKETS as readonly string[]).includes(m) ? [...new Set((data.marketEvents ?? []).map((e) => e.date))].sort() : [];

/** The owners' main markets whose 7 vs 7 is shown — the scorecard's "Did it move", each card's Watch line and Best rank. */
const sevenSevenShown = (owners: OwnerHistory[]) =>
  owners
    .map(mainMarket)
    .filter((m) => shownMove(m))
    .map((m) => m.marketplace);

/**
 * The whole-window figures' scope (framing point 4): a figure counted over
 * every day read — the scorecard's days present, durable and concentrated, and
 * every figure on the owner cards but their 7 vs 7 readings (Shows, the Watch
 * line's top listing and residency, Present, Durable listings, Top listing, the
 * count before each title) — spans the market-wide turnovers from the Western markets' first read
 * to the window's last day. Western only: no turnover counts or labels Japan
 * (aboutData.MARKET_WIDE_TURNOVER_RULE), whose own first read is named so its
 * figures are not read under the Western dates. Null when no turnover falls in.
 */
function wholeWindow(data: HistoryPayload): { from: string; spans: string; jpFrom: string | null } | null {
  const western = data.markets.filter((m) => (SALE_QUORUM_MARKETS as readonly string[]).includes(m));
  const from = western.map((m) => data.calendar[m]?.observed[0]).filter((d): d is string => !!d).sort()[0];
  const spans = from ? turnoversWithin(data.marketEvents, from, data.window.last) : null;
  if (!from || !spans) return null;
  return { from, spans, jpFrom: data.markets.includes("JP") ? (data.calendar.JP?.observed[0] ?? null) : null };
}

/** "; Japan's, read from 20 Sep, are not labelled" — after a whole-window clause, where Japan is on the list; its date only where it differs from the clause's own. */
const jpUnlabelled = (w: { from: string; jpFrom: string | null }) =>
  !w.jpFrom ? "" : w.jpFrom === w.from ? "; Japan’s are not labelled" : `; Japan’s, read from ${nice(w.jpFrom)}, are not labelled`;

/**
 * The owner cards' clauses, in their section's header, so no card repeats them:
 * the whole-window stats that span a turnover (Western markets), then the
 * cards' 7 vs 7 readings (Watch, Best rank) that span one.
 */
function CardsTurnover({ data }: { data: HistoryPayload }) {
  const t = useMemo(() => sevenSevenText(data, sevenSevenShown(data.owners.filter((o) => o.expression !== "unresolved"))), [data]);
  const whole = useMemo(() => wholeWindow(data), [data]);
  return keepTogetherIn(
    <>
      {whole && (
        <span className="text-text-dim">
          {" "}In the Western markets, every figure on the cards but the 7 vs 7 readings (the Best rank stat, and the Watch line’s slots a day and median best rank) is counted over every day read from {nice(whole.from)}, so it spans <TurnoverTerm text={whole.spans} />
          {jpUnlabelled(whole)}.
        </span>
      )}
      {t && (
        <span className="text-text-dim">
          {" "}On the cards, <TurnoverTerm text={t} />.
        </span>
      )}
    </>
  );
}

function Backdrop({ data }: { data: HistoryPayload }) {
  const dates = data.window.dates;
  const hasTurnover = data.markets.some((m) => turnoverDates(data, m).some((d) => d >= dates[0] && d <= dates[dates.length - 1]));
  const maxY = Math.max(10, ...data.markets.flatMap((m) => data.backdrop[m].map((b) => b.k + b.bare)));
  // One clause for the strip pairs shown, the date named once.
  const turnover = sevenSevenText(
    data,
    data.markets.filter((m) => stripPair(data.backdrop[m], data.calendar[m]).comparable),
    true,
  );
  return keepTogetherIn(
    <section className="border-b border-border px-4 pb-3 pt-4">
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">K-beauty backdrop · K-brand slots per market</h3>
        <p className="text-label text-text-faint">A floor: untitled slots (rank and ASIN, no title yet) are the shaded band above the line. A day without a read is a gap, never filled in.</p>
      </header>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {data.markets.map((m) => (
          <Strip key={m} market={m} dates={dates} days={data.backdrop[m]} calendar={data.calendar[m]} maxY={maxY} since={collectedSince(data.node, m)} turnovers={turnoverDates(data, m)} />
        ))}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-micro text-text-faint">
        <span><i className="mr-1 inline-block h-0.5 w-3 bg-text-dim align-middle" />attributed K-brand slots (floor)</span>
        <span><i className="mr-1 inline-block h-0.5 w-3 bg-tradable-mark align-middle" />of which a listed owner you can buy</span>
        <span><i className="mr-1 inline-block size-2.5 border border-border-strong bg-text/10 align-middle" />floor + untitled slots — not a ceiling: brands outside the map and titles the matcher misses are not counted</span>
        {hasTurnover && (
          <span>
            <i className="mr-1 inline-block h-2.5 w-0 border-l border-dashed border-faint-mark align-middle" />
            market-wide turnover: K-brand slots can sit at another level on each side, so a window that holds it is read in two halves
          </span>
        )}
        <span>Top-30: K-brand slots in ranks 1–30, a floor too.</span>
        <span>Prior 7 · last 7: K-brand slots a day, the mean over the 7 reads before the last 7 and over the last 7 reads, dated under each market — a count of reads, so the dates differ by market. {SLOT_CHANGE_CAVEAT}</span>
        {/* Framing point 5: what "K-brand" means, where the counts are drawn — the Reference definition's own first sentence (amazonTerms.K_BRAND_SHORT), so the two cannot drift. */}
        <span>{K_BRAND_SHORT}</span>
        {turnover && (
          <span className="text-text-dim">
            <TurnoverTerm text={turnover} />
          </span>
        )}
      </p>
    </section>
  );
}

function Strip({
  market,
  dates: allDates,
  days,
  calendar,
  maxY,
  since,
  turnovers = [],
}: {
  market: string;
  dates: string[];
  days: BackdropDay[];
  calendar: MarketCalendar;
  maxY: number;
  since?: string;
  /** Market-wide turnover dates to mark (`turnoverDates`). */
  turnovers?: string[];
}) {
  // PADB holds the first and last date under the plot; PADT a turnover's date above it.
  const W = 220, H = 74, PADL = 14, PADR = 26, PADT = 10, PADB = 12;
  // The strip starts on the day its market joined the ladder (`ShelfNode.since`): the days before are not on it.
  const dates = useMemo(() => (since ? allDates.filter((d) => d >= since) : allDates), [allDates, since]);
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const x = (i: number) => PADL + (i / Math.max(1, dates.length - 1)) * (W - PADR - PADL);
  const y = (v: number) => PADT + (1 - v / maxY) * (H - PADT - PADB);
  const last = days[days.length - 1];
  const li = dates.indexOf(last?.date ?? "");
  const { prior7, last7, comparable } = stripPair(days, calendar);
  const windows = readWindowsText(days.map((b) => b.date));
  const marks = turnovers.filter((d) => dates.includes(d));

  let path = "";
  let tradablePath = "";
  let pen = false;
  const bars: React.ReactNode[] = [];
  const hits: React.ReactNode[] = [];
  dates.forEach((d, i) => {
    const b = byDate.get(d);
    if (!b) {
      pen = false; // a day not read: a plain gap
      return;
    }
    path += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(b.k).toFixed(1)}`;
    tradablePath += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(b.kt).toFixed(1)}`;
    pen = true;
    if (b.bare) bars.push(<rect key={`b${d}`} x={x(i) - 1.6} y={y(b.k + b.bare)} width={3.2} height={Math.max(0, y(b.k) - y(b.k + b.bare))} className="fill-text/10" />);
    hits.push(
      <rect key={`h${d}`} x={x(i) - 2} y={PADT} width={4} height={H - PADT - PADB} fill="transparent">
        <title>{`${label(market)} · ${nice(d)}${marks.includes(d) ? " · market-wide turnover (its card, below)" : ""}\n${atLeast(b.k)} attributed K-brand slots\n${atLeast(b.kt)} of them with a listed owner you can buy\n${b.bare} untitled slots\nTop-30: ${atLeast(b.k30)} attributed`}</title>
      </rect>,
    );
  });
  const ownDate = last && last.date !== allDates[allDates.length - 1] ? nice(last.date) : null;

  return keepTogetherIn(
    <div className="rounded-lg border border-border bg-panel p-2.5">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-2">
        <b className="shrink-0 text-data font-semibold text-text">{label(market)}</b>
        {/* A market whose newest read is older than the others' prints its own date. */}
        <span className="num text-micro text-text-faint">{ownDate ? `to ${ownDate}` : since && since > allDates[0] ? `since ${nice(since)}` : ""}</span>
      </div>
      {/* Uniform scaling: the viewBox keeps its aspect, so text and the end
          marker are never stretched; the height follows the card's width. */}
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full overflow-visible" aria-label={`${label(market)} K-brand slots per day`}>
        <line x1={PADL} x2={W - PADR} y1={y(0)} y2={y(0)} className="stroke-border" strokeWidth={1} />
        <line x1={PADL} x2={W - PADR} y1={y(10)} y2={y(10)} stroke="var(--chart-grid)" strokeWidth={1} />
        {maxY >= 20 && <line x1={PADL} x2={W - PADR} y1={y(20)} y2={y(20)} stroke="var(--chart-grid)" strokeWidth={1} />}
        <text x={0} y={y(10) - 2} fontSize={7} className="fill-text-faint" fontFamily="var(--font-mono), monospace">10</text>
        {maxY >= 20 && <text x={0} y={y(20) - 2} fontSize={7} className="fill-text-faint" fontFamily="var(--font-mono), monospace">20</text>}
        {/* A market-wide turnover: a neutral dashed rule, dated above the plot (framing point 4 — labelled, never excluded). */}
        {marks.map((d) => {
          const xi = x(dates.indexOf(d));
          return (
            <g key={`t${d}`}>
              <line x1={xi} x2={xi} y1={PADT} y2={H - PADB} className="stroke-faint-mark" strokeWidth={0.8} strokeDasharray="2 2" />
              <text x={xi} y={PADT - 2} fontSize={7} textAnchor="middle" className="fill-text-faint" fontFamily="var(--font-mono), monospace">{nice(d)}</text>
            </g>
          );
        })}
        {/* The strip's first and last day: cards start on different days (a market that joined late), so each carries its own scale. */}
        {dates.length > 1 && (
          <>
            <text x={PADL} y={H - 2} fontSize={7} className="fill-text-faint" fontFamily="var(--font-mono), monospace">{nice(dates[0])}</text>
            <text x={W - PADR} y={H - 2} fontSize={7} textAnchor="end" className="fill-text-faint" fontFamily="var(--font-mono), monospace">{nice(dates[dates.length - 1])}</text>
          </>
        )}
        {bars}
        {/* Every attributed K-brand slot, owned by anyone — neutral. */}
        <path d={path} fill="none" className="stroke-text-dim" strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" />
        {/* The part a reader can buy: listed owners, direct or diluted. */}
        <path d={tradablePath} fill="none" className="stroke-tradable-mark" strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
        {last && li >= 0 && (
          <>
            <circle cx={x(li)} cy={y(last.k)} r={3} className="fill-text-dim stroke-panel" strokeWidth={1.5} />
            <text x={x(li) + 6} y={y(last.k) + 3.5} fontSize={9} className="fill-text" fontFamily="var(--font-mono), monospace">{atLeast(last.k)}</text>
            <circle cx={x(li)} cy={y(last.kt)} r={3} className="fill-tradable-mark stroke-panel" strokeWidth={1.5} />
            {/* Labelled only when there is room below the total's label. */}
            {y(last.kt) - y(last.k) >= 9 && (
              <text x={x(li) + 6} y={y(last.kt) + 3.5} fontSize={9} className="fill-tradable" fontFamily="var(--font-mono), monospace">{atLeast(last.kt)}</text>
            )}
          </>
        )}
        {hits}
      </svg>
      <div className="mt-1.5 flex justify-between gap-x-2 text-micro text-text-faint">
        {comparable ? (
          <span>
            prior 7 <b className="num text-text">{atLeast(prior7, 1)}</b> · last 7 <b className="num text-text">{atLeast(last7, 1)}</b>
            {/* The two windows' dates: counted in reads, so a turnover can fall in either, and on different days by market. */}
            {windows && <span className="num block">{windows}</span>}
          </span>
        ) : (
          <span />
        )}
        {last && (
          <span className="shrink-0">
            top-30 <b className="num text-text">{atLeast(last.k30)}</b>
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * The 7 reads before the last 7 vs the last 7 — the same windows the scorecard uses, so
 * the two surfaces cannot disagree. Shown only where the windows pass the
 * gates (14 days read, no break inside them, steady untitled slots).
 */
function stripPair(days: BackdropDay[], calendar: MarketCalendar): { prior7: number; last7: number; comparable: boolean } {
  const enough = days.length >= 14;
  const prior7 = mean(days.slice(-14, -7).map((b) => b.k));
  const last7 = mean(days.slice(-7).map((b) => b.k));
  const bare0 = mean(days.slice(-14, -7).map((b) => b.bare));
  const bare1 = mean(days.slice(-7).map((b) => b.bare));
  const inWindow = new Set(days.slice(-14).map((b) => b.date));
  const brk = enough ? calendar.breaks.find((b) => inWindow.has(b.date)) : undefined;
  return { prior7, last7, comparable: enough && !brk && Math.abs(bare1 - bare0) < BARE_TOLERANCE };
}

/* ── market-wide turnovers ─────────────────────────────────────────── */

/** A K-brand count on the card: always a floor (≥), whatever the untitled slots that day (amazonTerms, point 5). */
const floorCount = (c: { k: number; floor: boolean } | null) => (c ? atLeast(c.k) : "");

/** One dated card per market-wide turnover on this list (historyText `turnoverCards`), newest first; none, no section. Counts only, so neutral. */
function TurnoverCards({ data }: { data: HistoryPayload }) {
  const cards = useMemo(() => turnoverCards(data), [data]);
  if (!cards.length) return null;
  return keepTogetherIn(
    <section className="border-b border-border px-4 pb-3 pt-4">
      <div className="grid gap-3 lg:grid-cols-2">
        {cards.map((c) => (
          <article key={c.date} className="min-w-0 rounded-lg border border-border bg-panel p-3">
            <h3 className="text-data font-semibold text-text">{c.title}</h3>
            <p className="mt-0.5 max-w-[80ch] text-label leading-snug text-text-dim">
              {TURNOVER_RULE} <AboutLink entry="amazon" />
            </p>
            <table className="mt-2 w-full border-collapse text-left text-data">
              <caption className="sr-only">Each market that turned over: the share of the listings on its previous read gone from the top 100, and its attributed K-brand slots on the read before and on the day</caption>
              <thead>
                <tr className="border-b border-border align-bottom text-micro uppercase tracking-wider text-text-faint">
                  <th scope="col" className="py-1 pr-3 font-semibold">Market</th>
                  <th scope="col" className="py-1 pr-3 text-right font-semibold">
                    Turned over
                    <small className="block font-normal normal-case tracking-normal">of the previous top 100</small>
                  </th>
                  <th scope="col" className="py-1 text-right font-semibold">
                    K-brand slots
                    <small className="num block font-normal normal-case tracking-normal">
                      {nice(c.from)} → {nice(c.date)}
                    </small>
                  </th>
                </tr>
              </thead>
              <tbody>
                {c.rows.map((r) => (
                  <tr key={r.market} className="border-b border-border/50 last:border-0">
                    <th scope="row" className="py-1 pr-3 font-normal text-text-dim">{MARKET_NAME[r.market] ?? r.market}</th>
                    <td className="num py-1 pr-3 text-right text-text">{churnText(r.churn)}</td>
                    <td className="num py-1 text-right text-text">
                      {floorCount(r.before)} → {floorCount(r.on)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* The list's other Western markets, so one missing from the rows is never read as one that held still. */}
            {c.note && <p className="mt-1.5 text-label leading-snug text-text-dim">{c.note}</p>}
            {/* Framing points 2 and 4: what the jump on the day is not, and how a window that holds it is read. */}
            <p className="mt-1.5 max-w-[80ch] text-label leading-snug text-text-faint">{TURNOVER_CARD_NOTE}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

/* ── scorecard ────────────────────────────────────────────────────── */

function Scorecard({ data, onSelect }: { data: HistoryPayload; nodeLabel: string; onSelect?: (symbol: string) => void }) {
  // One clause for the "Did it move" cells shown (each owner's main market), the date named once.
  const turnover = useMemo(() => sevenSevenText(data, sevenSevenShown(data.owners.filter((o) => LANES.some((l) => l.key === o.expression)))), [data]);
  // Days present, How durable and How concentrated count every day read in the window: a turnover in it is spanned, and said so —
  // in the Western markets, from their first read; Japan's figures, read from its own first day, carry no label (wholeWindow).
  // The latest day's slots, one read's snapshot, are never labelled, so the clause leaves them out.
  const whole = useMemo(() => wholeWindow(data), [data]);
  const s2 = useMemo(() => {
    const latest = SILICON2_PERIODS[SILICON2_PERIODS.length - 1];
    return new Map(SILICON2_TOP10[latest].map((b, i) => [b, i + 1]));
  }, []);

  return keepTogetherIn(
    <section className="border-b border-border px-4 pb-3 pt-4">
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">Owner scorecard</h3>
        <p className="text-label text-text-faint">
          One row per owner with at least one attributed slot-day. Grouped by how the brand reaches a ticker. No composite score, no cross-market pooling of ranks.
          {whole && (
            <span className="text-text-dim">
              {" "}In the Western markets, days present, how durable and how concentrated count every day read from {nice(whole.from)}, so they span <TurnoverTerm text={whole.spans} />
              {jpUnlabelled(whole)}.
            </span>
          )}
          {turnover && (
            <span className="text-text-dim">
              {" "}Did it move: <TurnoverTerm text={turnover} />.
            </span>
          )}{" "}
          {SLOT_CHANGE_CAVEAT}
        </p>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] border-collapse text-data">
          <thead>
            <tr className="border-b border-border-strong text-left align-bottom text-micro uppercase tracking-wider text-text-faint">
              <th className="px-2 py-1.5 font-semibold">Owner<small className="block font-normal normal-case tracking-normal">brand · expression</small></th>
              <th className="px-2 py-1.5 font-semibold">Where · how much<small className="block font-normal normal-case tracking-normal">days present / days read · slots on latest day (≥ a floor)</small></th>
              <th className="px-2 py-1.5 font-semibold">How durable<small className="block font-normal normal-case tracking-normal">listings {DURABLE_LABEL} / titled listings · top-10 listing-days</small></th>
              <th className="px-2 py-1.5 font-semibold">How concentrated<small className="block font-normal normal-case tracking-normal">top listing’s bounded share of rank-weighted slot-days, main market</small></th>
              <th className="px-2 py-1.5 font-semibold">Did it move<small className="block font-normal normal-case tracking-normal">slots a day (medians), the 7 reads before vs the last 7, main market</small></th>
              <th className="px-2 py-1.5 font-semibold">Who owns it</th>
            </tr>
          </thead>
          <tbody>
            {LANES.map((lane) => {
              // An owner whose parent is not established has no lane and no row (LANES has none for it).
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

/** The 7-vs-7 change where its windows pass the gates; otherwise a blank cell. */
function MoveCell({ m }: { m: MarketPresence }) {
  const c = shownMove(m);
  if (!c) return null;
  const when = readWindowsText(m.series.map((s) => s.date));
  return keepTogetherIn(
    <>
      {/* The pair kept whole: at 320 a "≥" figure after the arrow could start a line of its own. */}
      <b className="num whitespace-nowrap font-semibold text-text">{atLeast(c.slotsPrior ?? 0)} → {atLeast(c.slotsLast ?? 0)}</b> slots
      {c.bestPrior != null && c.bestLast != null && <span className="num block text-micro text-text-faint">best #{c.bestPrior} → #{c.bestLast}</span>}
      <span className="num block text-micro text-text-faint">{label(m.marketplace)}</span>
      {/* The two read-count windows, each kept whole on its line. */}
      {when && <Windows text={when} className="text-micro text-text-faint" />}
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
  return keepTogetherIn(
    <tr className="border-b border-border align-top">
      <td className="px-2 py-2">
        <CompanyName id={o.id} className="block font-semibold text-text">
          {o.name}
        </CompanyName>
        {o.ticker && (
          <>
            {/* A ticker that belongs to a listed ANCESTOR is labelled as such —
                otherwise the row reads as though this owner were the listed one. */}
            {/* A space after "via CJ Corp": inline in a block cell, the ticker ran into the parent's name ("via CJ Corp001040.KS").
                The ticker held to the words before it (keepTogether's rule), in one no-wrap span: a no-break space does not hold a
                button, and "001040.KS" sat alone on the cell's last line at 320 and 1440. */}
            <span className="whitespace-nowrap">
              {o.viaName && <span className="text-label text-text-faint">via {o.viaName}</span>}
              {o.viaName && " "}
              <button type="button" onClick={() => onSelect?.(o.ticker!)} className="num text-label text-tradable hover:underline">{o.ticker}</button>
            </span>
          </>
        )}
        <BrandList brands={o.brands} asOf={data.window.last} className="block text-label text-text-faint" />
      </td>
      <td className="px-2 py-2">
        <div className="grid min-w-[300px] gap-1.5" style={{ gridTemplateColumns: `repeat(${data.markets.length}, minmax(0, 1fr))` }}>
          {data.markets.map((m) => {
            const x = o.markets[m];
            const cal = data.calendar[m];
            if (!x) {
              // Read on every day read, never attributed: a zero over a
              // known denominator, not a dash that reads as "not read".
              return (
                <div key={m} className="text-micro text-text-faint" title={`${label(m)}: read on ${cal.observed.length} days, no attributed slot on any`}>
                  <span className="font-semibold tracking-wider">{m}</span>
                  <span className="mt-0.5 block h-1 rounded bg-panel-2" />
                  <span className="num block">0/{cal.observed.length}</span>
                  <span className="num block">0</span>
                </div>
              );
            }
            return (
              <div key={m} className="text-micro text-text-dim" title={`${label(m)}: present ${x.presenceDays} of ${x.observed} days read · latest day ${atLeast(x.latestSlots)} slots${x.latestBest ? `, best #${x.latestBest}` : ""} · best in window #${x.best}`}>
                <span className="font-semibold tracking-wider text-text">{m}</span>
                <span className="mt-0.5 block h-1 overflow-hidden rounded bg-panel-2"><i className={`block h-full rounded ${markTone(o.expression).bg}`} style={{ width: `${Math.round((100 * x.presenceDays) / x.observed)}%` }} /></span>
                {/* Every count is a floor (≥), and a floor of 0 says nothing: the latest day's count is printed above 0 only. */}
                {/* Days present over days read, then the latest day's slots — a line each, so "≥" never breaks from its figure. */}
                <span className="num block">
                  {x.presenceDays}/{x.observed}
                </span>
                {x.latestSlots > 0 && <span className="num block">≥{x.latestSlots}</span>}
              </div>
            );
          })}
        </div>
      </td>
      <td className="px-2 py-2">
        {/* The titled-listings total is a floor (≥), as on the owner card's stat and its SHOWS line; durable, a part of it, bare — or "all ≥N" when it is all of them, never "1 / ≥1". */}
        {/* Kept on one line: in the 81px cell at 320, "50 /" ended a line and "≥100" began the next ("all" / "≥1" too). */}
        <b className="num whitespace-nowrap font-semibold text-text">{partOfFloor(durable, listings, { sep: " / " })}</b>
        <span className="num block text-micro text-text-faint">{top10} top-10 listing-days</span>
      </td>
      <td className="px-2 py-2">
        {main.listingCount < 2 ? (
          <><b className="font-semibold text-text">one titled listing seen</b><span className="block text-micro text-text-faint">{label(main.marketplace)}</span></>
        ) : !heroBoundEstablished(main) ? null : (
          <>
            <b className="num font-semibold text-text">≤{"\u00a0"}{Math.round((main.heroShare ?? 0) * 100)}%</b>
            <span className="block text-micro text-text-faint">{label(main.marketplace)}</span>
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
  const main = mainMarket(o);
  const read = ownerRead(o, nodeLabel, readTimeOf(data.node));
  const chip = EXPRESSION_CHIP[o.expression];
  const tone = markTone(o.expression);
  const since = collectedSince(data.node, mk.marketplace);
  const lastRead = cal.observed[cal.observed.length - 1];
  const rows = mk.listings.slice(0, RIBBON_ROWS);
  const c = compareWindows(mk.series, mk.breaks);
  const bound = heroBoundEstablished(mk);
  // The section's header labels the main market's 7 vs 7 (Watch, Best rank); a picked market's stat carries its own clause.
  const turnover = mk.marketplace !== main.marketplace ? turnoverText([{ who: "", ...sevenSevenTurnovers(data, mk.marketplace) }], 1, SEVEN_SEVEN) : null;
  const when = readWindowsText(mk.series.map((s) => s.date));

  return keepTogetherIn(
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

      {/* Only the stats that pass their gates: a top listing's share only as an established bound, a 7-vs-7 only where comparable. */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Present" value={<>{mk.presenceDays}<small className="text-label font-normal text-text-faint"> / {mk.observed} days read</small></>} sub={`${label(mk.marketplace)}${lastRead ? ` · to ${nice(lastRead)}` : ""}`} />
        {/* Durable, a part of the floored titled listings, bare — or "all ≥N" when it is all of them, never "1 / ≥1". */}
        <Stat
          label="Durable listings"
          value={
            mk.listingCount > 0 && mk.durable === mk.listingCount ? (
              <>all<small className="text-label font-normal text-text-faint"> {atLeast(mk.listingCount)}</small></>
            ) : (
              <>{mk.durable}<small className="text-label font-normal text-text-faint"> / {atLeast(mk.listingCount)}</small></>
            )
          }
          // Listing-days, the scorecard's term: a sum over listings (243 on 84 days read), so "top-10 days" — which means days everywhere else it is printed — could exceed the days read.
          sub={`${DURABLE_LABEL} · ${mk.top10Days} top-10 listing-days`}
        />
        {mk.listingCount < 2 ? (
          <Stat label="Concentration" value={<>one<small className="text-label font-normal text-text-faint"> titled listing seen</small></>} sub={label(mk.marketplace)} />
        ) : (
          bound && <Stat label="Top listing" value={<>≤{Math.round((mk.heroShare ?? 0) * 100)}%</>} sub="of rank-weighted slot-days, not sales" />
        )}
        {c && c.comparable && c.bestPrior != null && c.bestLast != null && (
          <Stat
            label="Best rank, 7 vs 7 reads"
            value={<>#{c.bestPrior} → #{c.bestLast}</>}
            sub={
              <>
                {/* The pair kept whole: at 320 "slots ≥17 →" ended a line and "≥10" began the next. */}
                medians · slots{" "}
                <span className="whitespace-nowrap">
                  {atLeast(c.slotsPrior ?? 0)} → {atLeast(c.slotsLast ?? 0)}
                </span>
                {when && <Windows text={when} />}
                {turnover && <span className="text-text-dim">; <TurnoverTerm text={turnover} /></span>}
              </>
            }
          />
        )}
      </div>

      <Ribbon rows={rows} mk={mk} cal={cal} dates={data.window.dates} since={since} tone={tone} turnovers={turnoverDates(data, mk.marketplace)} />

      <p className="flex flex-wrap gap-x-3 gap-y-1 text-micro text-text-faint">
        {[["rank 1–10", BAND_OPACITY(1)], ["11–30", BAND_OPACITY(11)], ["31–50", BAND_OPACITY(31)], ["51–100", BAND_OPACITY(51)]].map(([l, op]) => (
          <span key={String(l)}><i className={`mr-1 inline-block size-2.5 rounded-sm align-middle ${tone.swatch}`} style={{ opacity: op as number }} />{l}</span>
        ))}
        <span><i className="mr-1 inline-block size-2.5 rounded-sm bg-panel-2 align-middle" />read, not on the list{since && since > data.window.dates[0] ? ` (read from ${nice(since)})` : ""}</span>
        {rows.some((li) => li.elsewhere.length > 0) && <span><i className={`mr-1 inline-block size-2.5 rounded-sm border align-middle ${tone.border}`} />on the list, credited to a different owner that day</span>}
        {turnoverDates(data, mk.marketplace).some((d) => data.window.dates.includes(d)) && (
          <span>
            <i className="mr-1 inline-block h-2.5 w-0 border-l border-dashed border-faint-mark align-middle" />
            market-wide turnover
          </span>
        )}
        <span>count before title = days present (≥: on the list since the first read day, so possibly longer)</span>
        {mk.listingCount > rows.length && <span className="num">{rows.length} of {atLeast(mk.listingCount)} listings shown, by rank-weighted slot-days</span>}
      </p>

      <dl className="grid grid-cols-[6.5rem_1fr] gap-x-2 gap-y-1 border-t border-border pt-2 text-data">
        <dt className="text-micro font-semibold uppercase tracking-wider text-text-faint">Shows</dt><dd className="max-w-[72ch] text-text-dim">{read.shows}</dd>
        <dt className="text-micro font-semibold uppercase tracking-wider text-text-faint">Cannot say</dt><dd className="max-w-[72ch] text-text-dim">{read.cannot}</dd>
        {read.watch && (
          <>
            <dt className="text-micro font-semibold uppercase tracking-wider text-text-faint">Watch</dt><dd className="max-w-[72ch] text-text-dim">{read.watch}</dd>
          </>
        )}
      </dl>
    </article>
  );
}

/** "8–14 Oct vs 15–21 Oct" on its own line, breaking only between the two windows, never inside a date span. */
function Windows({ text, className = "" }: { text: string; className?: string }) {
  const [a, b] = text.split(" vs ");
  return (
    <span className={`num block ${className}`}>
      <span className="whitespace-nowrap">{a}</span> vs <span className="whitespace-nowrap">{b}</span>
    </span>
  );
}

function Stat({ label: l, value, sub }: { label: string; value: React.ReactNode; sub: React.ReactNode }) {
  return keepTogetherIn(
    <div className="min-w-0 rounded border border-border px-2 py-1.5">
      <span className="block text-micro uppercase tracking-wider text-text-faint">{l}</span>
      <span className="num block text-base font-semibold leading-tight text-text">{value}</span>
      <span className="block text-micro text-text-faint">{sub}</span>
    </div>
  );
}

/** A layout effect in the browser, a plain effect on the server (where it never runs). */
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The tenure ribbon keeps its calendar axis, but its track is drawn only on
 * the days read — so a blank cell ON the track still means "read, and the
 * listing was absent", and a day not read has no track at all (a plain gap).
 *
 * It starts on the day its market joined the ladder (`since`), as the strips
 * do, and opens on the NEWEST day: only the track scrolls, the titles stay in
 * view, and the scroller is set to its right edge on mount and whenever the
 * market or its days change, and keeps its place from that edge on a resize. It opened on the oldest day, so at 1440 the last
 * month — today's state — was off-screen, and a Japan-only card (collected
 * from 20 Sep) showed titles beside an empty track.
 */
function Ribbon({
  rows,
  mk,
  cal,
  dates: allDates,
  since,
  tone,
  turnovers = [],
}: {
  rows: ListingTenure[];
  mk: MarketPresence;
  cal: MarketCalendar;
  dates: string[];
  since?: string;
  tone: ReturnType<typeof markTone>;
  /** Market-wide turnover dates to mark (`turnoverDates`). */
  turnovers?: string[];
}) {
  const dates = useMemo(() => (since ? allDates.filter((d) => d >= since) : allDates), [allDates, since]);
  const obsIdx = useMemo(() => new Map(cal.observed.map((d, i) => [d, i])), [cal]);
  const breakBy = useMemo(() => new Map(cal.breaks.map((b) => [b.date, b])), [cal]);
  const track = useRef<HTMLDivElement>(null);
  const CW = 9, CH = 12, GAP = 1, AX = 14;
  const W = dates.length * (CW + GAP);
  const H = rows.length * (CH + GAP) + AX;
  const m = mk.marketplace;
  useIsoLayoutEffect(() => {
    const el = track.current;
    if (!el) return;
    // Anchored to the right: a resize (a phone turned, a window narrowed) keeps the reader's distance from the newest day.
    let fromEnd = 0;
    const place = () => {
      el.scrollLeft = el.scrollWidth - el.clientWidth - fromEnd;
    };
    const onScroll = () => {
      fromEnd = Math.max(0, el.scrollWidth - el.clientWidth - el.scrollLeft);
    };
    place();
    el.addEventListener("scroll", onScroll, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    ro?.observe(el);
    return () => {
      el.removeEventListener("scroll", onScroll);
      ro?.disconnect();
    };
  }, [m, dates.length, rows.length]);
  return (
    <div className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)] items-start gap-x-2 sm:grid-cols-[200px_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col">
        {rows.map((li) => {
          const url = productUrl(m, li.asin);
          const text = `${li.censored ? "≥" : ""}${li.days} · ${shortTitle(li).slice(0, 34)}`;
          const tip = `${li.brand} ${(li.title ?? "").slice(0, 80)}\npresent ${li.days} of ${mk.observed} days read · longest run ${li.longest} reads · peak #${li.peak}${li.censored ? " · on the list since ≤ first read day" : ` · first seen ${nice(li.first)}`}`;
          return url ? (
            <a key={li.asin} href={url} target="_blank" rel="noopener noreferrer" title={tip} className="mb-px block h-3 truncate text-micro leading-3 text-text-dim hover:text-text hover:underline">
              <span className="num">{text}</span>
            </a>
          ) : (
            <span key={li.asin} title={tip} className="num mb-px block h-3 truncate text-micro leading-3 text-text-dim">{text}</span>
          );
        })}
      </div>
      <div ref={track} className="min-w-0 overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block overflow-visible" aria-label={`tenure ribbon ${label(m)}`}>
          {dates.map((d, i) => {
            const x = i * (CW + GAP);
            const oi = obsIdx.get(d);
            const nearEnd = i > dates.length - 4;
            const turn = turnovers.includes(d);
            const tick = (i === 0 || (d.endsWith("-01") && i >= 3)) ? (
              <text x={nearEnd ? x + CW : x} y={H - 3} fontSize={8} textAnchor={nearEnd ? "end" : "start"} className="fill-text-faint" fontFamily="var(--font-mono), monospace">{nice(d)}</text>
            ) : null;
            // A market-wide turnover: a neutral dashed rule before its day, read that day or not (framing point 4).
            const rule = turn ? (
              <line x1={x - 0.5} x2={x - 0.5} y1={0} y2={H - AX} className="stroke-faint-mark" strokeWidth={1} strokeDasharray="2 2">
                <title>{`${nice(d)} · market-wide turnover — a window that holds it is read in two halves`}</title>
              </line>
            ) : null;
            // A day not read: no track, no mark — a plain gap.
            if (oi == null) return <g key={d}>{tick}{rule}</g>;
            const brk = breakBy.get(d);
            return (
              <g key={d}>
                {rows.map((li, r) => {
                  const rk = li.ranks[oi];
                  const y = r * (CH + GAP);
                  if (rk != null)
                    return <rect key={li.asin} x={x} y={y} width={CW} height={CH} rx={1.5} className={tone.fill} fillOpacity={BAND_OPACITY(rk)}><title>{`${li.brand} · ${label(m)} · ${nice(d)} · rank #${rk}${rk === li.peak ? " · peak" : ""}`}</title></rect>;
                  if (li.elsewhere.includes(oi))
                    return <rect key={li.asin} x={x + 0.5} y={y + 0.5} width={CW - 1} height={CH - 1} rx={1.5} fill="transparent" className={tone.stroke} strokeWidth={1}><title>{`${li.brand} · ${nice(d)} · on the list, credited to a different owner that day`}</title></rect>;
                  return <rect key={li.asin} x={x} y={y} width={CW} height={CH} rx={1.5} className="fill-panel-2"><title>{`${li.brand} · ${nice(d)} · read, not in the top 100`}</title></rect>;
                })}
                {brk && <line x1={x - 0.5} x2={x - 0.5} y1={0} y2={H - AX} className="stroke-faint-mark" strokeWidth={1}><title>{`${nice(d)} · ${brk.kind === "reshuffle" ? "list reshuffled" : "continuity unobservable across a gap"} (${Math.round(brk.churn * 100)}% turnover) — runs are cut here`}</title></line>}
                {!brk && rule}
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
  return keepTogetherIn(
    <p className="flex flex-wrap gap-x-4 gap-y-1 px-4 py-3 text-micro text-text-faint">
      <span>
        <b className="font-medium text-text-dim">List</b> Amazon Best Sellers · {nodeLabel} · read once a day at {readTimeOf(data.node)} (each read a snapshot of a ranking Amazon recalculates about hourly) · {data.windowDays}-day window
      </span>
      <span><b className="font-medium text-text-dim">Outside the read</b> price, seller of record, coupons</span>
      {/* Every banked day is hydrated from the current title cache (shelfStore getHistory), so a later read's title re-attributes an earlier day's slot too (Reference › Amazon, limits). Map changes are dated in the filings entry's cadence. */}
      <span><b className="font-medium text-text-dim">Every figure</b> is arithmetic on raw ranks, attributed against the live universe map each time the board is opened, so a map change, or a title read later, re-attributes earlier reads (Reference › About the data › Company filings, which dates each map change)</span>
    </p>
  );
}
