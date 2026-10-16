"use client";

import { useMemo, useState } from "react";
import { CHART_H, OTHER_DASH, chartLabel, hasImportChart, importChartLayout, othersKey, readout, readouts, stepPoint, windowKey } from "@/lib/kbeauty/importChart";
import { CENSUS_NOTICE, IMPORT_SCOPE_EXCLUDES } from "@/lib/kbeauty/importRules";
import { pctText, type ImportMarketView, type ImportPayload } from "@/lib/kbeauty/importShare";
import { movementText } from "@/lib/kbeauty/signal";
import { ImportsError, useImports } from "@/lib/kbeauty/useImports";
import { useWidth } from "./ExportsBits";
import { AboutLink } from "./ReferenceLinks";

/**
 * Exports · Share of imports — Korea's share of each importer's OWN HS 3304
 * imports, Japan, the EU-27 and the US, computed inside that importer's statistics
 * (lib/kbeauty/importShare.ts decides every figure, rank and sentence; this
 * component only lays them out). Its own request, made only when the view is
 * opened; the Monthly view's Basis and View filters and its Korea Customs
 * status strip are not on this view, because none of them applies.
 *
 * One block per market, in a fixed order (Japan, the EU-27, then the US): no
 * total and no ranking across markets. Hue only for movement — the change in share
 * in green or red, grey when it prints 0.0 — and Korea told apart from the two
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
        <Board data={q.data} />
      )}
    </div>
  );
}

function Board({ data }: { data: ImportPayload }) {
  return (
    <>
      {data.banner && <FixtureBanner text={data.banner} note={data.bannerNote} />}
      <header className="border-b border-border px-4 py-3">
        <h2 className="text-data font-semibold uppercase tracking-wider text-text">Share of imports · Make-up &amp; skin-care (HS 3304)</h2>
        <p className="mt-1 max-w-[110ch] text-label text-text-dim">
          Korea’s share of each importer’s make-up and skin-care imports, computed from that importer’s own trade statistics.
        </p>
        <p className="mt-1 max-w-[110ch] text-label text-text-dim">{IMPORT_SCOPE_EXCLUDES}</p>
        <p className="mt-1.5 max-w-[110ch] text-label text-text-dim">
          <b className="mr-1 font-semibold uppercase tracking-wider text-text-dim">Limit</b>
          Goods made in Korea, whatever the brand: Korean-made goods for foreign brands count; K-brands made abroad do not. A share of imports, not of the market:
          Japan’s imports leave out goods made in Japan; the EU-27’s leave out goods made in any EU member; US imports leave out goods made in the US. Not reconciled
          with Korea’s export figures.
        </p>
      </header>
      {data.markets.length === 0 ? (
        <div className="max-w-[90ch] px-4 py-6">
          <p className="text-sm font-semibold text-text">No import share is stored yet.</p>
          <p className="mt-2 text-data text-text-dim">
            This view shows Korea’s share of Japan’s, the EU-27’s and the US’s own make-up and skin-care imports, over the latest full 12 months and by calendar year,
            from each importer’s published trade statistics. Nothing is estimated or filled in.
          </p>
          {SHOW_SETUP && !data.provisioned && <p className="mt-2 text-label text-text-faint">Import tables not provisioned — run scripts/kbeauty-imports.sql, then the backfill.</p>}
        </div>
      ) : (
        data.markets.map((m) => <MarketBlock key={m.reporter} m={m} />)
      )}
      <Method />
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

function MarketBlock({ m }: { m: ImportMarketView }) {
  const [market, ...rest] = m.title.split(" · ");
  const share = pctText(m.latest.korea);
  const figureRest = m.text.figure.slice(share.length);
  return (
    <section className="border-b border-border px-4 pb-4 pt-4" aria-label={`${market}: Korea's share of imports`}>
      <div className="grid gap-x-6 gap-y-3 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className="min-w-0">
          <h3 className="text-data text-text-dim">
            <b className="font-semibold uppercase tracking-wider text-text">{market}</b>
            {rest.length ? ` · ${rest.join(" · ")}` : ""}
          </h3>
          {m.subLine && <p className="mt-0.5 text-label text-text-dim">{m.subLine}</p>}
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
    </section>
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
      {/* Every readout stacked, invisible, in the live one's grid cell: the line is as tall as the tallest at this width, so hovering never moves the chart. */}
      <p className="num grid text-label text-text-dim">
        {readouts(m).map((r) => (
          <span key={r} aria-hidden className="invisible col-start-1 row-start-1">
            {r}
          </span>
        ))}
        <span className="col-start-1 row-start-1" aria-live="polite">
          {at ? readout(m, at.point) : ""}
        </span>
      </p>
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
        <span>{windowKey(m)}</span>
      </p>
      {othersKey(m) && (
        <p className="mt-0.5 flex items-start gap-1.5 text-micro text-text-dim">
          <svg width={10} height={10} aria-hidden className="mt-[0.2em] shrink-0">
            <line x1={0} x2={10} y1={m.others.length > 1 ? 3 : 5} y2={m.others.length > 1 ? 3 : 5} className="stroke-text-dim" strokeWidth={1.5} />
            {m.others.length > 1 && <line x1={0} x2={10} y1={7.5} y2={7.5} className="stroke-text-dim" strokeWidth={1.5} strokeDasharray={OTHER_DASH} />}
          </svg>
          <span>{othersKey(m)}</span>
        </p>
      )}
    </div>
  );
}

function Method() {
  return (
    <footer className="px-4 py-4 text-micro text-text-faint">
      <details>
        <summary className="cursor-pointer font-semibold uppercase tracking-wider text-text-faint hover:text-text-dim">Method</summary>
        <div className="mt-2 max-w-[120ch] space-y-2">
          <p>
            <b className="font-medium text-text-dim">Sources</b> Computed from Japan’s Ministry of Finance Trade Statistics via e-Stat (Government of Japan Standard Terms of Use
            v2.0; processed by Mooboard), from Eurostat Comext DS-045409 (© European Union; processed by Mooboard), and from the US Census Bureau’s international trade
            data, general imports at CIF value (processed by Mooboard). Each share is one importer’s own figures against themselves: yen against yen, euros against
            euros, dollars against dollars.
          </p>
          {/* The Census Bureau's required notice, on a line of its own, word for word, in the dim tone of the US block's copy. */}
          <p className="text-text-dim">{CENSUS_NOTICE}</p>
          <p>
            <b className="font-medium text-text-dim">Rules</b> A share is over a full 12 published months, or a calendar year. A change in share is shown only when the two windows are like for like:
            Japan from Jan 2015, where the stored series starts; the EU-27 from Jan 2021, the first month after the Brexit transition; the US from Jan 2010; and never across
            a declared code change (HS 2028, from Jan 2028). Shares only — no
            value is shown, so no currency is converted. Korea’s rank is among countries of origin, at the printed precision; Japan’s special areas and the EU’s special
            codes (stores and provisions, high seas, countries not specified) count in the total but are never ranked. Each point sits at the end of its twelve months.
          </p>
          <p>
            <b className="font-medium text-text-dim">Code</b> Each importer’s customs assign the code; e.g. some Korean sheet masks sit in 3304 in EU data and in 3307 in
            Korea’s, so this is not the Korean exports HS 3304 basis.
          </p>
          <p>
            <b className="font-medium text-text-dim">Threshold</b> Japan leaves out goods of ¥200,000 or less per line of a customs declaration (one statistical code),
            such as most cross-border e-commerce parcels; they are in neither Korea’s figure nor the total. The US records goods by product for shipments over $2,000
            and some smaller ones; the rest the Census Bureau estimates by country only, so they are in neither Korea’s figure nor the total. US trade statistics did
            not include duty-free parcels (of $200 or less until 10 Mar 2016, of $800 or less from then) before 29 Aug 2025 (2 May 2025 for China and Hong Kong);
            HS 3304 shows no step at any of these dates.
          </p>
          <p>
            <b className="font-medium text-text-dim">Provisional</b> Japan’s newest month is provisional until its detailed release a month later, which replaces it. The
            US revises its months once a year: each June the Census Bureau recompiles the three years before.
          </p>
          <p>
            <AboutLink entry="imports">Why only Japan, the EU-27 and the US → Reference</AboutLink>
          </p>
        </div>
      </details>
    </footer>
  );
}
