"use client";

import { useMemo, useState, type ReactNode } from "react";
import { CHART_H, OTHER_DASH, chartLabel, hasImportChart, importChartLayout, othersKey, readout, readouts, stepPoint, windowKey } from "@/lib/kbeauty/importChart";
import { AU_MONTHS_FROM, AU_QUARTERS_SHIPPED, AU_THRESHOLD, AU_THRESHOLD_BEFORE, AU_TOTAL_CHECK, CENSUS_NOTICE, FELL_MAX, FELL_MIN_PP, IMPORT_FIRST_MONTH, IMPORT_SCOPE_EXCLUDES, NFDH_ATTRIBUTION, UNIT_VALUE_NOT_PRICE, US_KG_FROM, US_UNIT_VALUE_SHIFT } from "@/lib/kbeauty/importRules";
import { pctText, type ImportMarketView, type ImportPayload } from "@/lib/kbeauty/importShare";
import { blockRows, hasWeightRow, listSep, type Phrase, type ShelfRead } from "@/lib/kbeauty/importRows";
import { AMAZON_ROWS_NOTE, AMAZON_ROW_LABEL, amazonChange, amazonLevelParts } from "@/lib/kbeauty/importShelf";
import { FLOOR_REASONS, SLOT_CHANGE_CAVEAT } from "@/lib/kbeauty/amazonTerms";
import { SHELF_LOOKBACK_DAYS, SHELF_NODE, SHELF_WINDOW_DAYS, shelfMarkets } from "@/lib/kbeauty/overview";
import { MOVEMENT_TONE, movementText } from "@/lib/kbeauty/signal";
import { addMonths, monthLabel } from "@/lib/kbeauty/tradePeriods";
import { ImportsError, useImports } from "@/lib/kbeauty/useImports";
import { useShelfHistory } from "@/lib/kbeauty/useShelfHistory";
import { keepTogetherIn } from "@/lib/kbeauty/keepTogether";
import { useWidth } from "./ExportsBits";
import { AboutLink, TurnoverTerm } from "./ReferenceLinks";

/**
 * Exports · Korea's share — Korea's share of each importer's OWN HS 3304
 * imports, Japan, the EU-27, the US and Australia, computed inside that importer's statistics
 * (lib/kbeauty/importShare.ts decides every figure, rank and sentence; this
 * component only lays them out), and, under each market's import rows, the
 * K-brand slots on that market's Amazon stores (lib/kbeauty/importShelf.ts, on
 * the Overview's own shelf read — the same cached request). Its own request,
 * made only when the view is opened, and the shelf read's beside it, both at
 * mount (neither waits on the other); the Monthly view's Basis and View filters
 * and its Korea Customs status strip are not on this view, because none of
 * them applies, and no Korean export figure is on it.
 *
 * One block per market, in a fixed order (Japan, the EU-27, the US, then Australia): no
 * total and no ranking across markets. Each block is row A (Korea's share: the
 * figure, rank, change and long run, beside the chart), then, below a
 * hairline, row B (the other origins' shares that fell most, neutral), row C
 * (value and weight: growth rates and shares, neutral, never a level) and row D
 * (Amazon top 100), as importRows.blockRows decides them. Hue only for movement — the change in share
 * in green or red, grey when it prints 0.0, and the Amazon 30-day change in the
 * Overview's tones — and Korea told apart from the two
 * grey origins by weight, and those two from each other by a dash, never by a
 * country colour — both in the dim grey, which holds 3:1 on the panel in
 * either theme (the faint grey, a step below it, is for labels, never a series). No blue (nothing here is
 * a ticker), no amber (nothing here is a caution about a complete fact). A
 * market without a full 12 published months has no block; what the view
 * leaves out is listed once, in Reference.
 */

const SHOW_SETUP = process.env.NODE_ENV !== "production";

export function ImportSharePanel() {
  const q = useImports();
  // Row D's read — the Overview's node and read, the same cache entry — asked for beside the import shares, at mount, so
  // the Amazon top 100 rows do not wait a round trip behind them and push the blocks down after they have drawn.
  const history = useShelfHistory(SHELF_NODE);
  return (
    <div className="relative h-full overflow-y-auto">
      {q.isPending ? (
        <p className="px-4 py-6 text-xs text-text-dim">Loading the import shares…</p>
      ) : q.isError ? (
        <div className="px-4 py-6">
          <p className="text-sm font-semibold text-text">Couldn’t load the import shares</p>
          <p className="mt-1 max-w-[80ch] text-data text-text-dim">A failed load, not an empty view — nothing is shown because nothing could be read.</p>
          {SHOW_SETUP && q.error instanceof ImportsError && <p className="mt-1 max-w-[80ch] text-label text-text-faint">{q.error.message}</p>}
        </div>
      ) : (
        <Board data={q.data} history={history} />
      )}
    </div>
  );
}

function Board({ data, history }: { data: ImportPayload; history: ReturnType<typeof useShelfHistory> }) {
  const markets = useMemo(() => (history.data ? shelfMarkets(history.data) : null), [history.data]);
  // A read in hand is shown (a failed refetch keeps it); only no read at all is a failed load.
  const shelf: ShelfRead = markets && history.data ? { state: "read", markets, events: history.data.marketEvents } : history.isPending ? { state: "pending" } : { state: "failed" };
  // Australia's sentences — the Limit's, the Method's — only where its block is drawn.
  const au = data.markets.some((m) => m.reporter === "AU");
  return (
    <>
      {data.banner && <FixtureBanner text={data.banner} note={data.bannerNote} />}
      <header className="border-b border-border px-4 py-3">
        <h2 className="text-data font-semibold uppercase tracking-wider text-text">Korea’s share · Make-up &amp; skin-care (HS 3304)</h2>
        <p className="mt-1 max-w-[110ch] text-label text-text-dim">
          Korea’s share of each importer’s make-up and skin-care imports, computed from that importer’s own trade statistics.
        </p>
        {/* The Amazon rows' note, its breaks held as row D's are (keepTogether). */}
        {keepTogetherIn(
          <p className="mt-1 max-w-[110ch] text-label text-text-dim">
            Korean-origin goods: made in Korea, not necessarily a K-brand's; K-brands made abroad are not counted. {AMAZON_ROWS_NOTE}
          </p>,
        )}
        <p className="mt-1 max-w-[110ch] text-label text-text-dim">{IMPORT_SCOPE_EXCLUDES}</p>
        <p className="mt-1.5 max-w-[110ch] text-label text-text-dim">
          <b className="mr-1 font-semibold uppercase tracking-wider text-text-dim">Limit</b>
          A share of imports, not of the market:
          Japan’s imports leave out goods made in Japan; the EU-27’s leave out goods made in any EU member; US imports leave out goods made in the US
          {au && "; Australia’s leave out goods made in Australia, but for the few it re-imports"}. Not reconciled with Korea’s export figures, and never divided by them.
        </p>
        {/* A failed load, not an empty fact: said once, here, for every block's Amazon top 100 row; the import rows below still stand. */}
        {shelf.state === "failed" && data.markets.length > 0 && <p className="mt-1.5 max-w-[110ch] text-label text-text-dim">Amazon reads could not be loaded, so no block shows its Amazon top 100 row.</p>}
      </header>
      {data.markets.length === 0 ? (
        <div className="max-w-[90ch] px-4 py-6">
          <p className="text-sm font-semibold text-text">No import share is stored yet.</p>
          <p className="mt-2 text-data text-text-dim">
            This view shows Korea’s share of Japan’s, the EU-27’s, the US’s and Australia’s own make-up and skin-care imports, over the latest full 12 months and by calendar year,
            from each importer’s published trade statistics. Nothing is estimated or filled in.
          </p>
          {SHOW_SETUP && !data.provisioned && <p className="mt-2 text-label text-text-faint">Import tables not provisioned — run scripts/kbeauty-imports.sql, then the backfill.</p>}
        </div>
      ) : (
        data.markets.map((m) => <MarketBlock key={m.reporter} m={m} shelf={shelf} />)
      )}
      <ImportMethod weighed={hasWeightRow(data.markets)} usWeighed={hasWeightRow(data.markets.filter((m) => m.reporter === "US"))} au={au} />
    </>
  );
}

/** A dev fixture's banner — sticky, so no screenshot can be taken without it. */
function FixtureBanner({ text, note }: { text: string; note?: string }) {
  return (
    <div role="note" className="sticky top-0 z-20 border-b-2 border-caution-mark bg-panel">
      <div className="bg-caution-tint px-4 py-1.5">
        <p className="text-sm font-bold uppercase tracking-wider text-caution">{text}</p>
        {note && <p className="hidden text-label text-caution sm:block">{note}</p>}
      </div>
    </div>
  );
}

/**
 * A month and its year — "Apr 2026" — held on one line with a no-break space, so a narrow phone never leaves the year alone on
 * the last line (at 390px Australia's sub-line did). On the page only: the answer's string, which the tests and the API carry, is
 * unchanged.
 */
export const keepMonthYear = (s: string) => s.replace(/\b([A-Z][a-z]{2}) (\d{4})\b/g, "$1\u00a0$2");

function MarketBlock({ m, shelf }: { m: ImportMarketView; shelf: ShelfRead }) {
  const [market, ...rest] = m.title.split(" · ");
  const share = pctText(m.latest.korea);
  const figureRest = m.text.figure.slice(share.length);
  // The block's prose with its breaks held (keepTogether): a date, "K-brand", a "·" never starting a line ("12 months to Aug" /
  // "2025 (19.0%)" split at 1440). The chart and the rows below hold their own.
  return keepTogetherIn(
    <section className="border-b border-border px-4 pb-4 pt-4" aria-label={`${market}: Korea's share of imports`}>
      <div className="grid gap-x-6 gap-y-3 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className="min-w-0">
          <h3 className="text-data text-text-dim">
            <b className="font-semibold uppercase tracking-wider text-text">{market}</b>
            {rest.length ? ` · ${rest.join(" · ")}` : ""}
          </h3>
          {m.subLine && <p className="mt-0.5 text-label text-text-dim">{keepMonthYear(m.subLine)}</p>}
          <p className="mt-2 leading-snug">
            <span className="num text-2xl font-semibold text-text">{share}</span>
            <span className="text-data text-text-dim">{figureRest}</span>
          </p>
          <p className="mt-1 text-data leading-snug text-text-dim">
            {m.text.rank}
            {m.text.change && (
              <>
                {" · "}
                <span className={movementText(m.text.tone)}>{m.text.change}</span>
              </>
            )}
          </p>
          {/* The long-run share: the first and the newest calendar year drawn — two facts, never a rate or a ceiling. Not "Long run",
              the name of Exports' Korea Customs view since 2002. */}
          {m.text.longRun && (
            <p className="mt-1 max-w-[60ch] text-label leading-snug text-text-dim">
              <b className="mr-1 font-semibold uppercase tracking-wider text-text-faint">Long-run share</b>
              {m.text.longRun}
            </p>
          )}
          {m.text.readsAs.length > 0 && (
            <p className="mt-2 max-w-[60ch] text-label leading-snug text-text-dim">
              <b className="mr-1 font-semibold uppercase tracking-wider text-text-faint">Reads as</b>
              {m.text.readsAs.join(" ")}
            </p>
          )}
          {/* The source's own required notice (the US: the Census Bureau's), in the dim tone, with the figures it covers. */}
          {m.notice && <p className="mt-2 max-w-[60ch] text-label leading-snug text-text-dim">{m.notice}</p>}
        </div>
        {hasImportChart(m) && <ShareChart m={m} />}
      </div>
      <BlockRows m={m} shelf={shelf} />
    </section>,
  );
}

/** The Method's `<details>`, and its value-and-weight paragraph: row C's tail opens the one and brings the other into view. */
const METHOD_ID = "import-share-method";
const METHOD_WEIGHT_ID = "import-share-method-weight";

/**
 * A few words that open the view's Method at one paragraph — interface state, so accent-2 on hover, never a signal hue. Focus
 * goes with the scroll (the paragraph takes it, without scrolling twice), so a keyboard or screen-reader user lands where the
 * page went, not back on the link.
 */
function MethodLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <button
      type="button"
      className="cursor-pointer rounded-sm text-left underline decoration-dotted underline-offset-2 transition-colors hover:text-accent-2 focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2"
      title="What value per kg is, and is not — this view's Method"
      onClick={() => {
        const details = document.getElementById(METHOD_ID);
        if (details instanceof HTMLDetailsElement) details.open = true;
        const target = document.getElementById(to);
        target?.scrollIntoView({ behavior: "smooth", block: "center" });
        target?.focus({ preventScroll: true });
      }}
    >
      {children}
    </button>
  );
}

/** Row C's sentence as the rows module cut it: each figure group on one line, as rows B and D keep theirs. */
function Phrases({ parts }: { parts: Phrase[] }) {
  return parts.map((p, i) =>
    p.whole ? (
      <span key={i} className="whitespace-nowrap">
        {p.text}
      </span>
    ) : (
      p.text
    ),
  );
}

/**
 * Below a hairline: row B, the other origins' shares that fell most (neutral —
 * a loss for another origin is neither good nor bad here), row C, value and
 * weight (neutral too: hue stays with Korea's change in share), then row D,
 * Amazon top 100. A row with nothing complete to say is left out, and with
 * none the hairline goes too (importRows.blockRows, which also leaves rows B
 * and C out on an answer cached before them). Each origin's fall, each window
 * and each days-read count is kept on one line.
 */
function BlockRows({ m, shelf }: { m: ImportMarketView; shelf: ShelfRead }) {
  const rows = blockRows(m, shelf);
  if (!rows) return null;
  const { fell, weight, amazon } = rows;
  return (
    <div className="mt-3 space-y-2.5 border-t border-border/60 pt-3 [&>*]:max-w-[110ch]">
      {/* Row B: its dates and marks held together, as row D's are (keepTogether). */}
      {fell && keepTogetherIn(
        <div>
          <p className="text-micro font-semibold uppercase tracking-wider text-text-faint">{fell.label}</p>
          {fell.spans.map((f) => (
            <p key={f.key} className="mt-0.5 text-label leading-snug text-text-dim">
              {f.head}:{" "}
              {f.items.map((item, i) => (
                <span key={item}>
                  {listSep(i, f.items.length)}
                  <span className="whitespace-nowrap">{item}</span>
                </span>
              ))}
              .
            </p>
          ))}
          {/* Its label at the row heading's size, never above it. */}
          {fell.readsAs && (
            <p className="mt-1 text-label leading-snug text-text-dim">
              <b className="mr-1 text-micro font-semibold uppercase tracking-wider text-text-faint">Reads as</b>
              {fell.readsAs}
            </p>
          )}
        </div>,
      )}
      {/* Row C: growth rates and shares, in the row text's own tone — no level, and no hue. Its tail, a step dimmer, opens the Method. */}
      {weight && (
        <div>
          <p className="text-micro font-semibold uppercase tracking-wider text-text-faint">{weight.label}</p>
          <p className="mt-0.5 text-label leading-snug text-text-dim">
            <Phrases parts={weight.textPhrases} />{" "}
            <span className="text-text-faint">
              <MethodLink to={METHOD_WEIGHT_ID}>{weight.tail}</MethodLink>
            </span>
          </p>
          <p className="mt-0.5 text-label leading-snug text-text-dim">
            <Phrases parts={weight.sharesPhrases} />
          </p>
        </div>
      )}
      {/* Row D, Amazon prose: its dates, marks and "K-brand" held together (keepTogether). */}
      {amazon && keepTogetherIn(
        <div>
          <p className="text-micro font-semibold uppercase tracking-wider text-text-faint">{AMAZON_ROW_LABEL}</p>
          {amazon.lines.map((l) => {
            const level = amazonLevelParts(l);
            const c = amazonChange(l);
            return (
              <p key={l.market} className="mt-0.5 text-label leading-snug text-text-dim">
                {level.lead} (<span className="whitespace-nowrap">{level.mean}</span>, <span className="whitespace-nowrap">{level.when}</span>
                {level.read && (
                  <>
                    , <span className="whitespace-nowrap">{level.read}</span>
                  </>
                )}
                )
                {c && (
                  <>
                    {" · "}
                    <span className="whitespace-nowrap">
                      {/* One face across the line, as row A's change: the tone alone sets the change apart. */}
                      <span className={MOVEMENT_TONE[l.direction!].text}>{c.value}</span> {c.words}
                    </span>
                  </>
                )}
              </p>
            );
          })}
          {amazon.turnover && (
            <p className="mt-1 text-label leading-snug text-text-dim">
              <TurnoverTerm text={amazon.turnover} />
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function ShareChart({ m }: { m: ImportMarketView }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const geo = useMemo(() => (w ? importChartLayout(m, w) : null), [m, w]);
  const [hover, setHoverAt] = useState<number | null>(null);
  const latestIdx = geo ? geo.points.length - 1 : -1;
  const at = geo ? geo.points[hover ?? latestIdx] : null;
  const onKey = (e: React.KeyboardEvent) => {
    if (!geo || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    setHoverAt(stepPoint(geo, hover ?? latestIdx, e.key === "ArrowLeft" ? -1 : 1));
  };
  const mono = "var(--font-mono), monospace";
  return (
    <div className="min-w-0">
      {/* Every readout stacked, invisible, in the live one's grid cell: the line is as tall as the tallest at this width, so hovering never moves the chart.
          Each held as the live one is (keepTogether): a "·" never begins a line, so the stack measures the line the reader sees. */}
      {keepTogetherIn(<p className="num grid text-label text-text-dim">
        {readouts(m).map((r) => (
          <span key={r} aria-hidden className="invisible col-start-1 row-start-1">
            {r}
          </span>
        ))}
        <span className="col-start-1 row-start-1" aria-live="polite">
          {at ? readout(m, at.point) : ""}
        </span>
      </p>)}
      <div ref={ref} className="w-full" style={{ height: CHART_H }} onMouseLeave={() => setHoverAt(null)}>
        {geo && (
          <svg
            width={geo.w}
            height={geo.h}
            className="block overflow-visible outline-none focus-visible:ring-1 focus-visible:ring-accent-2/60"
            role="img"
            aria-label={chartLabel(m)}
            tabIndex={0}
            onKeyDown={onKey}
            onBlur={() => setHoverAt(null)}
          >
            {geo.ticks.map((t) => (
              <g key={t.text}>
                <line x1={geo.padL} x2={geo.plotR} y1={t.y} y2={t.y} stroke="var(--chart-grid)" strokeWidth={1} />
                <text x={geo.padL - 6} y={t.y + 3.5} fontSize={10} textAnchor="end" className="fill-text-faint" fontFamily={mono}>
                  {t.text}
                </text>
              </g>
            ))}
            {at && <line x1={at.x} x2={at.x} y1={geo.top} y2={geo.bottom} className="stroke-border-strong" strokeWidth={1} />}
            {geo.others.map((d, k) => (
              <path
                key={k}
                d={d}
                fill="none"
                className="stroke-text-dim"
                strokeWidth={1.5}
                strokeDasharray={k === 0 ? undefined : OTHER_DASH}
                strokeLinejoin="round"
                strokeLinecap={k === 0 ? "round" : "butt"}
              />
            ))}
            <path d={geo.korea} fill="none" className="stroke-text" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {geo.points
              .filter((p) => p.kind === "year")
              .map((p) => (
                <g key={p.point.label}>
                  {p.point.others.map((v, k) => (
                    <circle key={k} cx={p.x} cy={geo.y(v)} r={1.75} className="fill-text-dim" />
                  ))}
                  <circle cx={p.x} cy={geo.y(p.point.korea)} r={2.25} className="fill-text" />
                </g>
              ))}
            {/* The 12-month windows: hollow, at their true month positions. The others only at the latest, to anchor their labels. */}
            {geo.points
              .filter((p) => p.kind === "window")
              .map((p) => (
                <g key={p.point.label}>
                  {p.point === m.latest &&
                    p.point.others.map((v, k) => <circle key={k} cx={p.x} cy={geo.y(v)} r={2.75} className="fill-panel stroke-text-dim" strokeWidth={1.25} />)}
                  <circle cx={p.x} cy={geo.y(p.point.korea)} r={3.75} className="fill-panel stroke-text" strokeWidth={1.75} />
                </g>
              ))}
            {geo.endLabels.map((l) => (
              <line
                key={`s${l.tone}`}
                x1={l.swatchX}
                x2={l.swatchX + l.swatchW}
                y1={l.y}
                y2={l.y}
                className={l.tone === "korea" ? "stroke-text" : "stroke-text-dim"}
                strokeWidth={l.tone === "korea" ? 2 : 1.5}
                strokeDasharray={l.tone === "b" ? OTHER_DASH : undefined}
              />
            ))}
            {geo.endLabels.map((l) => (
              <text
                key={l.tone}
                x={l.x}
                y={l.y + 3.5}
                fontSize={10}
                fontWeight={l.tone === "korea" ? 700 : 400}
                className={l.tone === "korea" ? "fill-text" : "fill-text-dim"}
                fontFamily={mono}
              >
                {l.text}
              </text>
            ))}
            <line x1={geo.padL} x2={geo.plotR} y1={geo.bottom + 0.5} y2={geo.bottom + 0.5} className="stroke-border" strokeWidth={1} />
            {/* A year inside the run the fold leaves out (a month withheld: importRules.IMPORT_WITHHELD_MONTHS) keeps its label, in the same
                faint shade (never at reduced opacity: signal.test), over an empty slot — no point, no rank. */}
            {geo.yearLabels.map((l) => (
              <text key={l.text} x={l.x} y={geo.yearRow} fontSize={10} textAnchor="middle" className="fill-text-faint" fontFamily={mono}>
                {l.text}
              </text>
            ))}
            {geo.windowLabel && (
              <text x={geo.windowLabel.x} y={geo.yearRow} fontSize={10} className="fill-text-faint" fontFamily={mono}>
                {geo.windowLabel.text}
              </text>
            )}
            <text x={geo.rankKeyX} y={geo.rankRow} fontSize={9} textAnchor="end" className="fill-text-faint" fontFamily={mono}>
              rank
            </text>
            {geo.rankLabels.map((l, i) => (
              <text key={i} x={l.x} y={geo.rankRow} fontSize={10} textAnchor="middle" className="fill-text-dim" fontFamily={mono}>
                <title>{l.title}</title>
                {l.text}
              </text>
            ))}
            {geo.windowRank && (
              <>
                <text x={geo.windowRank.barX} y={geo.rankRow} fontSize={10} textAnchor="middle" className="fill-text-faint" fontFamily={mono}>
                  |
                </text>
                <text x={geo.windowRank.x} y={geo.rankRow} fontSize={10} className="fill-text" fontFamily={mono}>
                  <title>{geo.windowRank.title}</title>
                  {geo.windowRank.text}
                </text>
              </>
            )}
            {geo.zones.map((z) => (
              <rect key={z.i} x={z.from} y={0} width={Math.max(1, z.to - z.from)} height={geo.zoneH} fill="transparent" onMouseEnter={() => setHoverAt(z.i)} onClick={() => setHoverAt(z.i)} />
            ))}
          </svg>
        )}
      </div>
      {/* A key that wraps keeps its swatch on its first line: 0.2em centres the 10px swatch in the micro line (1.35em). */}
      <p className="mt-1 flex items-start gap-1.5 text-micro text-text-faint">
        <svg width={10} height={10} aria-hidden className="mt-[0.2em] shrink-0">
          <circle cx={5} cy={5} r={3.25} className="fill-panel stroke-text" strokeWidth={1.5} />
        </svg>
        <span>{keepTogetherIn(windowKey(m))}</span>
      </p>
      {othersKey(m) && (
        <p className="mt-0.5 flex items-start gap-1.5 text-micro text-text-dim">
          <svg width={10} height={10} aria-hidden className="mt-[0.2em] shrink-0">
            <line x1={0} x2={10} y1={m.others.length > 1 ? 3 : 5} y2={m.others.length > 1 ? 3 : 5} className="stroke-text-dim" strokeWidth={1.5} />
            {m.others.length > 1 && <line x1={0} x2={10} y1={7.5} y2={7.5} className="stroke-text-dim" strokeWidth={1.5} strokeDasharray={OTHER_DASH} />}
          </svg>
          <span>{keepTogetherIn(othersKey(m))}</span>
        </p>
      )}
    </div>
  );
}

/**
 * The view's Method. `weighed`: some block has row C — only then does it say growth rates are shown and describe the row, in a
 * paragraph its tail opens; with none (before the kg column, or before its weights are read) it is the Method as it was before
 * row C, word for word. `usWeighed`: the US block has row C — only then do the Sources name the US kilograms it reads, and the
 * Threshold line the shift in value per kg from Aug 2025, Korea's and the other origins'. `au`: Australia's block is drawn —
 * only then does the Method name its source, its attribution, its files, its threshold and its file's cadence.
 */
export function ImportMethod({ weighed, usWeighed, au }: { weighed: boolean; usWeighed: boolean; au: boolean }) {
  // Every paragraph's breaks held (keepTogether): a date and the word before it ("before 29 Aug 2025"), "Jan–Jul 2025", "K-brand".
  return keepTogetherIn(
    <footer className="px-4 py-4 text-micro text-text-faint">
      <details id={METHOD_ID}>
        <summary className="cursor-pointer font-semibold uppercase tracking-wider text-text-faint hover:text-text-dim">Method</summary>
        <div className="mt-2 max-w-[120ch] space-y-2">
          <p>
            <b className="font-medium text-text-dim">Sources</b> Computed from Japan’s Ministry of Finance Trade Statistics via e-Stat (Government of Japan Standard Terms of Use
            v2.0; processed by Mooboard), from Eurostat Comext DS-045409 (© European Union; processed by Mooboard), {au ? "from" : "and from"} the US Census Bureau’s
            international trade data, general imports at CIF value{usWeighed && " and in kilograms"} (processed by Mooboard)
            {au && ", and from the ABS’s international merchandise trade, as published on the National Freight Data Hub"}. Each share is one importer’s own figures
            against themselves: yen against yen, euros against euros, US dollars against US dollars{au && ", Australian dollars against Australian dollars"}.
          </p>
          {/* The Census Bureau's required notice, on a line of its own, word for word, in the dim tone of the US block's copy. */}
          <p className="text-text-dim">{CENSUS_NOTICE}</p>
          {/* Australia's: the ABS's attribution and the licence, word for word, on a line of their own; then what the files are, and how they are checked. */}
          {au && <p className="text-text-dim">{NFDH_ATTRIBUTION}</p>}
          {au && (
            <p>
              Australia’s figures are the ABS’s merchandise imports by country of origin, at FOB value, in Australian dollars against Australian dollars — monthly
              from {monthLabel(AU_MONTHS_FROM)}
              {AU_QUARTERS_SHIPPED ? ", and before that by calendar quarter, which gives calendar years only" : ""}. They are coded in SITC, not HS: basic heading
              553.20, which the UN’s HS–SITC correspondence and the ABS’s own concordance match to HS 3304 exactly: all five of its subheadings, and nothing else.{" "}
              {AU_TOTAL_CHECK.replace(/'/g, "’")}
            </p>
          )}
          <p>
            <b className="font-medium text-text-dim">Rules</b> A share is over a full 12 published months, or a calendar year. A change in share is shown only when the two windows are like for like:
            Japan from Jan 2015, where the stored series starts; the EU-27 from Jan 2021, the first month after the Brexit transition; the US from Jan 2010;
            {au &&
              (AU_QUARTERS_SHIPPED
                ? ` Australia from ${monthLabel(IMPORT_FIRST_MONTH.AU)}, after its threshold last changed, with its 12-month windows from ${monthLabel(AU_MONTHS_FROM)}, where its months start;`
                : ` Australia from ${monthLabel(AU_MONTHS_FROM)}, where its months start;`)}{" "}
            and never across a declared code change (HS 2028, from Jan 2028).{" "}
            {weighed ? "No value and no value per kg is shown — shares, points and growth rates only — so no currency is converted." : "Shares only — no value is shown, so no currency is converted."}{" "}
            Korea’s rank is among countries of origin, at the printed precision; Japan’s special areas{au ? "," : " and"} the EU’s special
            codes (stores and provisions, high seas, countries not specified){au && " and Australia’s re-imports"} count in the total but are never ranked. Each point
            sits at the end of its twelve months.
          </p>
          <p>
            <b className="font-medium text-text-dim">Long-run share</b> Korea’s share and rank in the first and the newest calendar year drawn, both in one like-for-like
            run; the chart’s readout gives each year’s change on the year before, in pp of the printed shares.
          </p>
          <p>
            <b className="font-medium text-text-dim">Shares that fell most</b> The other origins whose printed share fell most, over the same two years as the long-run
            share and over the latest 12 months against the same months a year earlier (shown only where Korea’s change is): up to {FELL_MAX}, more only where a printed tie falls at the
            cut, and no fall under {FELL_MIN_PP.toFixed(1)}pp. EU members are never in the EU-27’s count.
          </p>
          {weighed && (
            <p
              id={METHOD_WEIGHT_ID}
              tabIndex={-1}
              className="rounded-sm focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-accent-2"
            >
              <b className="font-medium text-text-dim">Value and weight</b> Imports from Korea over the latest 12 months against the same months a year earlier, from the
              importer’s own value and weight in kilograms: Japan’s from the same e-Stat files, the EU-27’s from the same Comext call (quantity in hundreds of
              kilograms), the US’s value from the Census Bureau’s HS 3304 figures and its weight, from {monthLabel(US_KG_FROM)}, from a second call by
              ten-digit line whose values must add up to the first call’s month by month, or that month has no weight — so a US change is
              first possible on the 12 months to {monthLabel(addMonths(US_KG_FROM, 23))}. Each value and value-per-kg growth rate is of the importer’s own
              yen, euros or dollars, as the row names, and is never converted. Value per kg divides value by weight, for Korea and for all other origins in
              that importer’s count combined (its total less Korea; for the EU-27, imports from outside the EU less Korea’s). {UNIT_VALUE_NOT_PRICE} It
              moves with the mix of products inside HS 3304 as well as with prices, freight and exchange rates (the row’s values are CIF). No level is printed,
              since a level beside another origin’s or market’s would compare different products: Korea’s change is set only beside that of all other
              origins in the importer’s count combined, in the same market over the same months, never beside one named origin or another market; and its
              share by weight beside its share by value says only whether its goods carry more or less value per kg than that market’s imports as a
              whole, themselves a mix of different products.
              The row is shown only where Korea’s change in share is, and is left out unless every month of both windows has a weight for Korea and for the
              total.
            </p>
          )}
          {/* Row D's method, Amazon prose. */}
          <p>
            <b className="font-medium text-text-dim">Amazon top 100</b> K-brand slots in the Amazon Best Sellers Beauty top 100, from the board’s own read once a day: Amazon
            Japan for Japan; Amazon Germany, France and Spain for the EU-27, one line each, never summed; Amazon US for the US. Each line, a floor (≥: {FLOOR_REASONS}),
            is the mean over the days read in the {SHELF_WINDOW_DAYS} days to the store’s newest read day, with their number when fewer, and its change against the{" "}
            {SHELF_WINDOW_DAYS} days ending {SHELF_LOOKBACK_DAYS} days earlier where the Overview shows one. Slots are listings, not units, revenue or market share.{" "}
            {SLOT_CHANGE_CAVEAT}
          </p>
          <p>
            <b className="font-medium text-text-dim">Code</b> Each importer’s customs assign the code; e.g. some Korean sheet masks sit in 3304 in EU data and in 3307 in
            Korea’s, so this is not the Korean exports HS 3304 basis.
          </p>
          <p>
            <b className="font-medium text-text-dim">Threshold</b> Japan leaves out goods of ¥200,000 or less per line of a customs declaration (one statistical code),
            such as most cross-border e-commerce parcels; they are in neither Korea’s figure nor the total. The US records goods by product for shipments over $2,000
            and some smaller ones; the rest the Census Bureau estimates by country only, so they are in neither Korea’s figure nor the total. US trade statistics did
            not include duty-free parcels (of $200 or less until 10 Mar 2016, of $800 or less from then) before 29 Aug 2025 (2 May 2025 for China and Hong Kong);{" "}
            {/* With row C, what was checked: value at every date, weight at 2025's (none before 2020); with the US's row C, both of whose value-per-kg
                figures straddle it, the shift in value per kg from Aug 2025 too, Korea's and the other origins', in the Reference's words
                (importRules.IMPORT_FIRST_MONTH). */}
            {weighed ? "HS 3304’s value shows no step at any of these dates, nor its weight at the two in 2025." : "HS 3304 shows no step at any of these dates."}
            {usWeighed && ` ${US_UNIT_VALUE_SHIFT}`}
            {/* The threshold before Nov 2005 only while a figure from before Jul 2020 is shown (importRules.AU_QUARTERS_SHIPPED). */}
            {au && ` ${AU_THRESHOLD.replace(/'/g, "’")}`}
            {au && AU_QUARTERS_SHIPPED && ` ${AU_THRESHOLD_BEFORE}`}
          </p>
          <p>
            <b className="font-medium text-text-dim">Provisional</b> Japan’s newest month is provisional until its detailed release a month later, which replaces it. The
            US revises its months once a year: each June the Census Bureau recompiles the three years before.
            {/* Only what is on record: the dataset's listed frequency and what a new file may do — never when it comes (aboutData's cadence). */}
            {au && " Australia’s monthly file is listed as monthly; a new file may restate earlier months, whose new values replace the stored ones."}
          </p>
          <p>
            <AboutLink entry="imports">Why these markets → Reference</AboutLink>
          </p>
        </div>
      </details>
    </footer>,
  );
}
