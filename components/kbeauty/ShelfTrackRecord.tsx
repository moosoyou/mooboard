"use client";

import { useEffect, useState, type ReactNode } from "react";
import { historyNodeOffers, pickNode, type NodeRead } from "@/lib/kbeauty/historyNodes";
import { MARKET_NAME } from "@/lib/kbeauty/overview";
import { NODES } from "@/lib/kbeauty/nodes";
import { ownerEstablished } from "@/lib/kbeauty/signal";
import { keepTogetherIn } from "@/lib/kbeauty/keepTogether";
import type { TrackLane, TrackRecordPayload, TrackRow } from "@/lib/kbeauty/trackRecord";
import {
  BRAND_TABLE_SUB,
  brandCells,
  brandClassLabel,
  brandColumns,
  brandTableHeading,
  classLabel,
  FLOORS_NOTE,
  GLANCE_CAPTION,
  GLANCE_COLUMNS,
  glanceHeading,
  glanceTable,
  glanceTurnover,
  K_CARD_HEADING,
  K_CARD_NOTE,
  K_EMPTY,
  kColumns,
  kRows,
  laneHeading,
  laneSentence,
  laneTurnover,
  latestMeta,
  LEGEND,
  LIST_LABEL,
  MARKET_PICKER_LABEL,
  NO_LANE,
  OUT_EMPTY,
  OUT_HEADING,
  outLine,
  partsHeading,
  RECORD_SUB,
  recordHeading,
  RECORD_RANK,
  recordMeta,
  SHOW_LESS,
  SHOW_MORE,
  snapshotHeading,
  snapshotSub,
  SPIKERS_EMPTY,
  SPIKERS_HEADING,
  spikerLine,
  TABLE_HEADS,
  tiles,
  titleOf,
  TRACK_LEDE,
  TRACK_LOADING,
  TRACK_UNAVAILABLE,
} from "@/lib/kbeauty/trackRecordText";
import { HistoryError } from "@/lib/kbeauty/useShelfHistory";
import { useTrackRecords } from "@/lib/kbeauty/useTrackRecord";
import { ClassGlyph } from "./ClassGlyph";
import { OwnerTag } from "./OwnerTag";
import { AboutLink, BrandName, TurnoverTerm } from "./ReferenceLinks";

/**
 * Shelf · Track record — each list's latest read set beside its last 30 days
 * of reads, per market: which listings keep a slot (stayers), which come and
 * go (occasional), which are spikers, and what the snapshot misses. Every
 * figure is a count over the board's once-a-day reads of Amazon's rank; the
 * lede says, in the board's own sentences, that neither the snapshot nor the
 * track record is sales.
 *
 * FACT-ONLY: a lane (one market on one list) under 14 reads in its 30 days,
 * three or more days behind the newest read, or with a continuity break in
 * its 30 days is not shown at all — no row, no placeholder — and a list with
 * no lane is not offered; the Reference says so once. COLOUR: none but ink
 * and the interface's accent-2; blue only where an owner can be bought
 * (OwnerTag); no amber, green or red — it compares a read with a window, it
 * is not a move. Class glyphs are neutral (ClassGlyph). Every K-brand figure
 * is a floor (≥), and K-brand figures across a market-wide turnover are read
 * in parts, each under its own date, never with an arrow between them.
 *
 * The data is the History route's `view=track` answer (trackRecord.ts), one
 * per list, edge-cached until the next morning's reads; this component only
 * lays out what trackRecordText.ts words.
 */
const NODE_KEYS = NODES.map((n) => n.key);
const NODE_OPTIONS = NODES.map((n) => ({ key: n.key, label: n.label.split("·")[0].trim() }));

export function ShelfTrackRecord({ onNode }: { onNode?: (node: string | null) => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const all = useTrackRecords(NODE_KEYS);
  // A list is offered once its own answer shows a lane; a list still loading is neither offered nor called empty (historyNodes).
  const reads: Record<string, NodeRead> = {};
  NODE_KEYS.forEach((k, i) => {
    const r = all[i];
    reads[k] = r.isPending ? { state: "pending" } : r.isError || !r.data ? { state: "error" } : { state: "ok", days: r.data.lanes.length };
  });
  const offers = historyNodeOffers(NODE_OPTIONS, reads, 1);
  const node = pickNode(picked, offers);
  const q = node ? all[NODE_KEYS.indexOf(node)] : null;
  useEffect(() => onNode?.(node), [node, onNode]);

  const loading = (!q && offers.pending.length > 0) || !!q?.isPending;
  const none = !q && !loading && offers.shown.length === 0 && Object.values(reads).every((r) => r.state === "ok");
  const notProvisioned = !!q?.isError && q.error instanceof HistoryError && q.error.kind === "not_provisioned";

  return keepTogetherIn(
    // `relative`: the scroll root must contain its absolutely positioned (sr-only) labels — see scrollRoots.test.ts.
    <div className="relative h-full overflow-y-auto">
      <div className="border-b border-border px-4 py-3">
        <p className="max-w-3xl text-xs leading-snug text-text-dim">{TRACK_LEDE}</p>
        <Legend />
      </div>

      {offers.shown.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-2">
          <span className="text-label uppercase tracking-wider text-text-faint">{LIST_LABEL}</span>
          <div className="flex flex-wrap gap-1" role="group" aria-label={LIST_LABEL}>
            {offers.shown.map((n) => (
              <button
                key={n.key}
                type="button"
                onClick={() => setPicked(n.key)}
                aria-pressed={n.key === node}
                className={`min-h-8 rounded border px-2 py-0.5 text-label font-semibold uppercase tracking-wider transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2 ${
                  n.key === node ? "border-accent-2/50 bg-panel-2 text-text" : "border-transparent text-text-faint hover:text-text-dim"
                }`}
              >
                {n.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <p className="px-4 py-6 text-xs text-text-dim">{TRACK_LOADING}</p>
      ) : none ? (
        <p className="px-4 py-6 text-data text-text-dim">{NO_LANE}</p>
      ) : !q || q.isError || !q.data ? (
        <div className="px-4 py-6">
          <p className="text-data text-text-dim">{TRACK_UNAVAILABLE}</p>
          {process.env.NODE_ENV !== "production" && notProvisioned && (
            <p className="mt-1 max-w-[80ch] text-label text-text-faint">
              Development: the passport views are not set up. Run the brand passport&apos;s SQL (<code className="num">scripts/kbeauty-brand-passport.sql</code> on
              branch <code className="num">ready/kbeauty-brand-passport-sql</code>) in Supabase, then reload.
            </p>
          )}
        </div>
      ) : q.data.lanes.length === 0 ? (
        <p className="px-4 py-6 text-data text-text-dim">{NO_LANE}</p>
      ) : (
        <TrackListView key={q.data.node} data={q.data} />
      )}

      <div className="px-4 pb-6 pt-3">
        <AboutLink entry="signals" />
      </div>
    </div>,
  );
}

/** The legend: each glyph is decoration beside its text, which begins with the class word (a name would say it twice). */
export function Legend() {
  return keepTogetherIn(
    <p className="mt-2 flex max-w-3xl flex-wrap items-center gap-x-3 gap-y-1 text-label text-text-faint">
      <span className="inline-flex items-center gap-1">
        <ClassGlyph cls="STAYER" label={null} />
        {LEGEND.stayer}
      </span>
      <span className="inline-flex items-center gap-1">
        <ClassGlyph cls="REGULAR" label={null} />
        {LEGEND.regular}
      </span>
      <span className="inline-flex items-center gap-1">
        <ClassGlyph cls="OCCASIONAL" label={null} />
        {LEGEND.occasional}
      </span>
      <span>
        <SpikerTag /> · {LEGEND.spiker}
      </span>
      <span>
        <b className="font-semibold text-text">{LEGEND.brandOwner}</b> {LEGEND.kBrand}
      </span>
    </p>,
  );
}

/** The spiker tag: a neutral bordered word — amber is kept for a situational warning about the data. */
function SpikerTag() {
  return <span className="rounded border border-border px-1 text-micro uppercase tracking-wider text-text-dim">{LEGEND.spikerTag}</span>;
}

/** One list's track record — the glance, the market picker and the selected lane; presentational, so it renders from a payload alone. */
export function TrackListView({ data }: { data: TrackRecordPayload }) {
  const lanes = data.lanes;
  const [market, setMarket] = useState<string>(lanes[0].market);
  const lane = lanes.find((l) => l.market === market) ?? lanes[0];
  const list = data.nodeLabel;
  return (
    <>
      <Glance data={data} selected={lane.market} onSelect={setMarket} />
      <MarketChips lanes={lanes} selected={lane.market} onSelect={setMarket} />
      <Lane key={lane.market} lane={lane} list={list} />
    </>
  );
}

/**
 * The sticky first column's right edge, where the table scrolls (below lg): a 1px rule the scrolled cells slide under,
 * so the half-hidden digits of the column beside it read as cut by an edge, not as a stray figure beside "US". A
 * pseudo-element, not a box-shadow: a shadow on this border-collapse table's sticky cell did not paint in Chrome (round 1).
 */
const STICKY_EDGE = "max-lg:after:absolute max-lg:after:inset-y-0 max-lg:after:right-0 max-lg:after:w-px max-lg:after:bg-border max-lg:after:content-['']";
/** The same edge where a table scrolls below sm only (the brand table, which fits its card from sm). */
const PHONE_EDGE = "max-sm:after:absolute max-sm:after:inset-y-0 max-sm:after:right-0 max-sm:after:w-px max-sm:after:bg-border max-sm:after:content-['']";

function Glance({ data, selected, onSelect }: { data: TrackRecordPayload; selected: string; onSelect: (m: string) => void }) {
  const turnover = glanceTurnover(data.lanes);
  const kh = glanceTable(data.lanes, data.splits);
  const rows = kh.rows;
  const kCols = kh.heads.length;
  return keepTogetherIn(
    <section className="border-b border-border px-4 pb-3 pt-4">
      <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">{glanceHeading(data.nodeLabel)}</h3>
      {turnover && (
        <p className="mt-1 text-label text-text-dim">
          <TurnoverTerm text={turnover} />
        </p>
      )}
      <div className="mt-2 overflow-x-auto">
        <table className={`w-full border-collapse text-left text-data ${kCols > 1 ? "min-w-[760px]" : "min-w-[600px]"}`}>
          <caption className="sr-only">{GLANCE_CAPTION}</caption>
          <thead>
            {kh.group && (
              // One line high, its first cell sticky with the Market column: at a phone's scrollLeft 0 the row is a slim
              // band under the column's edge, not a two-line blank above the heads.
              <tr className="text-micro uppercase tracking-wider text-text-faint">
                <th className={`sticky left-0 z-10 bg-panel ${STICKY_EDGE}`} />
                <th colSpan={GLANCE_COLUMNS.length - 1} />
                <th colSpan={kCols} scope="colgroup" className="whitespace-nowrap border-b border-border px-2 pb-0.5 text-center font-semibold">
                  {kh.group}
                </th>
              </tr>
            )}
            <tr className="border-b border-border align-bottom text-micro uppercase tracking-wider text-text-faint">
              {GLANCE_COLUMNS.map((c, i) => (
                <th key={c.head} scope="col" className={`py-1 pr-3 font-semibold ${i === 0 ? `sticky left-0 z-10 bg-panel pl-0 ${STICKY_EDGE}` : "text-right"}`}>
                  {c.head}
                  {c.sub && <small className="block font-normal normal-case tracking-normal">{c.sub}</small>}
                </th>
              ))}
              {kh.heads.map((h, i) => (
                <th key={h} scope="col" className={`py-1 pr-3 text-right font-semibold normal-case tracking-normal ${i === kCols - 1 && kCols > 1 ? "border-l border-border pl-2" : ""}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const on = r.market === selected;
              return (
                <tr
                  key={r.market}
                  tabIndex={0}
                  aria-current={on ? "true" : undefined}
                  onClick={() => onSelect(r.market)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect(r.market);
                    }
                  }}
                  className={`cursor-pointer border-b border-border/50 last:border-0 focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2 ${on ? "bg-panel-2" : "hover:bg-panel-2/50"}`}
                >
                  <th scope="row" className={`sticky left-0 z-10 whitespace-nowrap py-1.5 pr-3 font-semibold text-text ${STICKY_EDGE} ${on ? "bg-panel-2" : "bg-panel"}`}>
                    {r.name}
                    {r.to && <span className="num block text-micro font-normal text-text-faint">{r.to}</span>}
                  </th>
                  {r.cells.map((c, i) => (
                    <td key={i} className="num py-1.5 pr-3 text-right tabular-nums text-text">
                      {c}
                    </td>
                  ))}
                  {r.k.map((c, i) => (
                    <td key={`k${i}`} data-k-figure="" className={`num py-1.5 pr-3 text-right tabular-nums text-text ${i === r.k.length - 1 && r.k.length > 1 ? "border-l border-border pl-2" : ""}`}>
                      {c}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 max-w-[80ch] text-label leading-snug text-text-faint">{FLOORS_NOTE}</p>
    </section>,
  );
}

/** Below lg, the markets as chips under the glance (full names as their titles); on wide screens the glance's rows select. */
function MarketChips({ lanes, selected, onSelect }: { lanes: TrackLane[]; selected: string; onSelect: (m: string) => void }) {
  if (lanes.length < 2) return null;
  return (
    <div className="flex flex-wrap gap-1 border-b border-border px-4 py-2 lg:hidden" role="group" aria-label={MARKET_PICKER_LABEL}>
      {lanes.map((l) => (
        <button
          key={l.market}
          type="button"
          title={MARKET_NAME[l.market] ?? l.market}
          aria-label={MARKET_NAME[l.market] ?? l.market}
          aria-pressed={l.market === selected}
          onClick={() => onSelect(l.market)}
          className={`min-h-8 min-w-10 rounded border px-2 text-label font-semibold uppercase tracking-wider focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2 ${
            l.market === selected ? "border-accent-2/50 bg-panel-2 text-text" : "border-border text-text-faint"
          }`}
        >
          {l.market}
        </button>
      ))}
    </div>
  );
}

function Lane({ lane, list }: { lane: TrackLane; list: string }) {
  const [more, setMore] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const turnover = laneTurnover(lane);
  const n = more ? 20 : 10;
  const sub = snapshotSub(lane);
  return keepTogetherIn(
    <section className="px-4 pb-3 pt-4" aria-label={laneHeading(lane.market, list)}>
      <h3 className="text-sm font-semibold text-text">{laneHeading(lane.market, list)}</h3>
      {turnover && (
        <p className="mt-0.5 text-label text-text-dim" data-turnover="lane">
          <TurnoverTerm text={turnover} />
        </p>
      )}
      <p className="mt-1 max-w-[90ch] text-data leading-snug text-text-dim">{laneSentence(lane)}</p>

      <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-5">
        {tiles(lane).map((t, i) => (
          <div key={t.label} className={`rounded-lg border border-border bg-panel p-2.5 ${i === 4 ? "col-span-2 lg:col-span-1" : ""}`}>
            <b className="num block text-lg font-semibold tabular-nums text-text">{t.value}</b>
            <span className="text-label leading-snug text-text-faint">{t.label}</span>
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <h4 className="text-data font-semibold uppercase tracking-wider text-text-dim">{snapshotHeading(lane)}</h4>
          {sub && <p className="text-label text-text-faint">{sub}</p>}
          <ol className="mt-1.5">
            {lane.latest
              .filter((r) => (r.latestRank ?? 99) <= n)
              .map((r) => (
                <Row key={r.asin} row={r} date={lane.latestRead} rank={`#${r.latestRank}`} meta={latestMeta(r)} hover={hover} onHover={setHover} />
              ))}
          </ol>
        </div>
        <div className="min-w-0">
          <h4 className="text-data font-semibold uppercase tracking-wider text-text-dim">{recordHeading(lane)}</h4>
          <p className="text-label text-text-faint">{RECORD_SUB}</p>
          <ol className="mt-1.5">
            {lane.record.slice(0, n).map((r) => (
              <Row
                key={r.asin}
                row={r}
                date={lane.latestRead}
                // A "#n" here is a track-record position, where "#n" elsewhere is Amazon's rank: a screen reader hears its name.
                rank={
                  <>
                    <span className="sr-only">{RECORD_RANK} </span>#{r.recordRank}
                  </>
                }
                meta={recordMeta(r)}
                hover={hover}
                onHover={setHover}
              />
            ))}
          </ol>
        </div>
      </div>
      <button
        type="button"
        onClick={() => setMore((m) => !m)}
        aria-expanded={more}
        className="mt-2 min-h-8 rounded border border-border px-2 text-label uppercase tracking-wider text-text-faint transition-colors hover:text-text-dim focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2"
      >
        {more ? SHOW_LESS : SHOW_MORE}
      </button>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <CallOut heading={SPIKERS_HEADING} empty={SPIKERS_EMPTY} rows={lane.spikers} line={spikerLine} date={lane.latestRead} />
        <CallOut heading={OUT_HEADING} empty={OUT_EMPTY} rows={lane.recordTop10Out} line={outLine} date={lane.latestRead} />
      </div>

      <KCard lane={lane} />
    </section>,
  );
}

/**
 * A K-brand listing's brand (it opens its owner's profile) and its owner, then the dash before its title. Below sm the
 * title starts a line of its own, so the dash is not drawn there: no space can hold it to an ownership chip (an atomic
 * box), and at 320 it was left alone on a line under "Beauty Selection PRIVATE".
 */
function BrandHead({ row, date }: { row: TrackRow; date: string }): ReactNode {
  if (!row.brand) return null;
  return (
    <>
      <BrandName brand={row.brand} asOf={date} className="font-semibold text-text" />
      {row.owner && ownerEstablished(row.owner) && (
        <>
          {" · "}
          <OwnerTag owner={row.owner} />
        </>
      )}
      <span className="max-sm:hidden">{" — "}</span>
    </>
  );
}

/**
 * A listing's name: for a K-brand, the brand and its owner, then the title. From sm the three run on in two clamped lines;
 * below sm a K-brand's brand and owner take their own line(s) and the title two lines under them, so a long brand and owner
 * ("Beauty of Joseon · GOODAI GLOBAL INC. IPO PENDING") never clamp its title away and a brand's two listings stay apart
 * at 320 (round 3: d'Alba's 50 ml and 100 ml read alike). `lead` (a call-out's rank) starts the first line.
 */
function Name({ row, date, lead }: { row: TrackRow; date: string; lead?: ReactNode }): ReactNode {
  const title = <span className="text-text-dim">{titleOf(row)}</span>;
  if (!row.brand)
    return (
      <span className="line-clamp-2 min-w-0">
        {lead}
        {title}
      </span>
    );
  return (
    <span className="min-w-0 max-sm:flex max-sm:flex-col sm:line-clamp-2" data-name="k">
      <span>
        {lead}
        <BrandHead row={row} date={date} />
      </span>
      <span className="max-sm:line-clamp-2">{title}</span>
    </span>
  );
}

function Row({ row, date, rank, meta, hover, onHover }: { row: TrackRow; date: string; rank: ReactNode; meta: string; hover: string | null; onHover: (a: string | null) => void }) {
  return keepTogetherIn(
    <li
      tabIndex={0}
      onMouseEnter={() => onHover(row.asin)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(row.asin)}
      onBlur={() => onHover(null)}
      className={`rounded border-b border-border/30 px-1 py-1 outline-none focus-visible:ring-1 focus-visible:ring-accent-2 ${hover === row.asin ? "bg-panel-2/60 ring-1 ring-accent-2/50" : ""}`}
    >
      <div className="flex items-baseline gap-1.5">
        <span className="num w-7 shrink-0 text-right text-data tabular-nums text-text-faint">{rank}</span>
        <ClassGlyph cls={row.cls} label={classLabel(row)} />
        {row.spiker && <SpikerTag />}
        <span className="min-w-0 text-data leading-snug">
          <Name row={row} date={date} />
        </span>
      </div>
      <p className="num ml-[2.375rem] text-label text-text-faint">{meta}</p>
    </li>,
  );
}

function CallOut({ heading, empty, rows, line, date }: { heading: string; empty: string; rows: TrackRow[]; line: (r: TrackRow) => { lead: string; tail: string }; date: string }) {
  return keepTogetherIn(
    <div className="min-w-0 rounded-lg border border-border bg-panel p-3">
      <h4 className="text-data font-semibold uppercase tracking-wider text-text-dim">{heading}</h4>
      {rows.length === 0 ? (
        <p className="mt-1 text-data text-text-dim">{empty}</p>
      ) : (
        <ul className="mt-1.5 space-y-1.5">
          {rows.map((r) => {
            const l = line(r);
            return (
              <li key={r.asin} className="text-data leading-snug">
                <Name
                  row={r}
                  date={date}
                  lead={
                    <>
                      <span className="num text-text-faint">{l.lead}</span>{" "}
                    </>
                  }
                />
                <span className="num block text-label text-text-faint">{l.tail}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>,
  );
}

/**
 * A K column's head, "before 8 Oct · 15 reads", as its date over its reads (the "·" kept for a screen reader and a copy).
 * `narrow`: below sm the head may take two lines, "before" over "8 Oct" (the date itself held by a no-break space), so a
 * column is as wide as its figures — the brand table's three share columns then fit beside the brand at 320.
 */
function ColumnHead({ head, narrow = false }: { head: string; narrow?: boolean }) {
  const at = head.lastIndexOf(" · ");
  if (at < 0) return <>{head}</>;
  const date = head.slice(0, at);
  return (
    <>
      <span className={narrow ? "sm:whitespace-nowrap" : "whitespace-nowrap"}>{narrow ? date.replace(/(\d) (?=[A-Z])/g, "$1\u00a0") : date}</span>
      <span className="block whitespace-nowrap font-normal">
        <span className="sr-only"> · </span>
        {head.slice(at + 3)}
      </span>
    </>
  );
}

function KCard({ lane }: { lane: TrackLane }) {
  const cols = kColumns(lane);
  const bcols = brandColumns(lane);
  const heading = partsHeading(lane);
  const rows = kRows(lane);
  const brands = lane.k.brands;
  return keepTogetherIn(
    <div className="mt-4 rounded-lg border border-border bg-panel p-3">
      <h4 className="text-data font-semibold uppercase tracking-wider text-text-dim">{K_CARD_HEADING}</h4>
      {brands.length === 0 && lane.k.all.top10.k === 0 && lane.k.all.kMean === 0 ? (
        <p className="mt-1 text-data text-text-dim">{K_EMPTY}</p>
      ) : (
        // Side by side from xl only: from lg to xl a half card (about 475px at 1024) is narrower than the brand table, whose
        // Owner and class columns show from sm, so its 30 days figures were cut at the box edge (round 2).
        <div className="mt-2 grid gap-4 xl:grid-cols-2">
          <div className="min-w-0">
            {heading && (
              <p className="mb-1 text-label text-text-dim">
                <TurnoverTerm text={heading} />
              </p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-data">
                <thead>
                  <tr className="border-b border-border align-bottom text-micro text-text-faint">
                    <th scope="col" className="py-1 pr-2 font-normal">
                      <span className="sr-only">{TABLE_HEADS.figure}</span>
                    </th>
                    {cols.map((c) => (
                      <th key={c.head} scope="col" className={`py-1 pr-2 text-right font-semibold ${c.part == null && cols.length > 1 ? "border-l border-border pl-2" : ""}`}>
                        <ColumnHead head={c.head} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label} className="border-b border-border/50 last:border-0">
                      <th scope="row" className="py-1 pr-2 text-label font-normal leading-snug text-text-dim">
                        {r.label}
                      </th>
                      {r.cells.map((c, i) => (
                        <td key={i} data-k-figure="" className={`num py-1 pr-2 text-right tabular-nums text-text ${cols[i].part == null && cols.length > 1 ? "border-l border-border pl-2" : ""}`}>
                          {c}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-1.5 text-label leading-snug text-text-faint">{K_CARD_NOTE}</p>
          </div>
          <div className="min-w-0">
            <h5 className="text-label font-semibold uppercase tracking-wider text-text-dim">{brandTableHeading(brands.length)}</h5>
            <p className="text-label leading-snug text-text-faint">{BRAND_TABLE_SUB}</p>
            {brands.length === 0 ? (
              <p className="mt-1 text-data text-text-dim">{K_EMPTY}</p>
            ) : (
              // Below sm the owner sits under its brand in one sticky cell (its class glyph before the name), so the share
              // columns fit beside it at 390 and a brand stays named while its figures are scrolled to at 320.
              <div className="mt-1.5 overflow-x-auto">
                <table className="w-full border-collapse text-left text-data sm:min-w-[420px]">
                  <thead>
                    <tr className="border-b border-border align-bottom text-micro text-text-faint">
                      <th scope="col" className={`sticky left-0 z-10 bg-panel py-1 pr-1.5 font-semibold uppercase tracking-wider sm:pr-2 ${PHONE_EDGE}`}>
                        {TABLE_HEADS.brand}
                      </th>
                      <th scope="col" className="hidden py-1 pr-2 font-semibold uppercase tracking-wider sm:table-cell">
                        {TABLE_HEADS.owner}
                      </th>
                      <th scope="col" className="hidden py-1 pr-2 font-normal sm:table-cell">
                        <span className="sr-only">{TABLE_HEADS.cls}</span>
                      </th>
                      {bcols.map((c) => (
                        <th key={c.head} scope="col" className={`py-1 pl-1.5 pr-0 text-right font-semibold sm:pr-2 ${c.part == null && bcols.length > 1 ? "border-l border-border sm:pl-2" : "sm:pl-0"}`}>
                          <ColumnHead head={c.head} narrow />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {brands.map((b) => {
                      const owner = b.owner && ownerEstablished(b.owner) ? b.owner : null;
                      const glyph = <ClassGlyph cls={b.cls} label={brandClassLabel(b, lane.window.reads)} />;
                      return (
                        <tr key={b.brand} className="border-b border-border/50 last:border-0">
                          <th scope="row" className={`sticky left-0 z-10 bg-panel py-1 pr-1.5 align-top font-semibold text-text sm:pr-2 ${PHONE_EDGE}`}>
                            {/* Below sm, the glyph beside the brand and its owner (a flex row, so a two-line name never strands the glyph). */}
                            <span className="flex items-start gap-1 sm:block">
                              <span className="shrink-0 sm:hidden">{glyph}</span>
                              {/* Below sm the name is a step smaller, as its figures are, so a long one-word name (EQQUALBERRY) leaves
                                  the three share columns their room at 320 (round 2: they ran up to 9px past the box). */}
                              <span className="min-w-0 max-sm:text-label">
                                <BrandName brand={b.brand} asOf={lane.latestRead} />
                                {owner && (
                                  <span className="block text-label font-normal sm:hidden">
                                    <OwnerTag owner={owner} stacked />
                                  </span>
                                )}
                              </span>
                            </span>
                          </th>
                          <td className="hidden py-1 pr-2 text-label sm:table-cell">{owner ? <OwnerTag owner={owner} /> : null}</td>
                          <td className="hidden py-1 pr-2 sm:table-cell">{glyph}</td>
                          {brandCells(lane, b).map((c, i) => (
                            // Below sm the brand table's figures are a step smaller (text-label), so brand, owner and three shares fit 320;
                            // each figure keeps 6px of its own on the left and none on the right (they ran 4–6px apart in round 3, and the three
                            // columns still fit beside the sticky brand at 320).
                            <td key={i} data-k-figure="" className={`num py-1 pl-1.5 pr-0 text-right align-top text-label tabular-nums text-text sm:pr-2 sm:text-data ${bcols[i].part == null && bcols.length > 1 ? "border-l border-border sm:pl-2" : "sm:pl-0"}`}>
                              {c}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>,
  );
}
