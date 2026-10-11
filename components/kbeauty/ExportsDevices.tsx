"use client";

import { useMemo } from "react";
import { SMALL_BASE_RULE, lastShown, movementOf, topDestinations, type DeviceCube, type View } from "@/lib/kbeauty/trade";
import { formatPct, formatUsd } from "@/lib/kbeauty/tradeFormat";
import { monthLabel, type Period } from "@/lib/kbeauty/tradePeriods";
import { formatMeasure, headline, type Measure } from "@/lib/kbeauty/tradeView";
import { movementText } from "@/lib/kbeauty/signal";
import { DeltaText, MomBand, SectionHeader, Tile } from "./ExportsBits";
import { ExportsSeriesChart } from "./ExportsSeriesChart";

/**
 * Home beauty devices — HSK 8543702020, customs' own household beauty-device
 * line — on a panel of its own, never inside a cosmetics total (the 33-line
 * basket summed to within ~$1mn of MOTIE's MTI 2273 total for 2025, MOTIE
 * release 2026-05-06, code list not checked; a device is not a cosmetic).
 *
 * Same bars, line and YoY strip as the cosmetics series, and a top-destination
 * list over a rolling twelve months — rolling, because a single month of a
 * line this size is a handful of shipments. The two things a reader would
 * wrongly assume are said on the panel: motorised devices are declared under
 * a different code and are NOT here, and the line is no company's revenue.
 *
 * THE RANKING IS SHOWN ONLY WHEN IT IS COMPLETE: with any named country not
 * read for a month of the window, a partial sum would rank it too low and the
 * order would close up over it, so the table is left out — the rule is stated
 * in the Reference.
 */

const TOP_N = 8;

export function ExportsDevices({ devices, periods, view, measure }: { devices: DeviceCube; periods: Period[]; view: View; measure: Measure }) {
  const world = devices.series.WORLD;
  const h = useMemo(() => headline(world, periods, measure), [world, periods, measure]);
  const end = lastShown(world);
  const top = useMemo(() => (end >= 0 ? topDestinations(devices, periods, end, TOP_N, 12) : { ranked: [], unread: [] }), [devices, periods, end]);
  const showTop = top.unread.length === 0 && top.ranked.length > 0;
  if (!h) return null;
  const tiles = h ? 1 + (h.yoy.delta.pct != null ? 1 : 0) + (h.yoy3mma.pct != null ? 1 : 0) + (h.t12m.value != null ? 1 : 0) : 0;

  return (
    <section className="border-b border-border px-4 pb-4 pt-4">
      <SectionHeader title={<span title={devices.tooltip}>{devices.label} · HSK {devices.hs10}</span>}>
        A separate line, never inside any cosmetics total above. Holds {devices.tooltip.replace(/^HSK \d+ \S+ — /, "")}
      </SectionHeader>
      {h && (
        <>
          <div className={`grid grid-cols-2 gap-2 ${tiles >= 4 ? "lg:grid-cols-4" : tiles === 3 ? "lg:grid-cols-3" : ""}`}>
            <Tile label={`Latest month · ${monthLabel(h.period)}`} value={formatMeasure(h.value, measure)}>
              {h.mom.pct != null && (
                <p>
                  <DeltaText d={h.mom} label="MoM" />
                  <MomBand band={h.momBand} period={h.period} />
                </p>
              )}
            </Tile>
            {h.yoy.delta.pct != null && (
              <Tile label="YoY" value={<DeltaText d={h.yoy.delta} />}>
                <p>against {formatMeasure(h.yoy.prior, measure)} a year earlier</p>
                {h.shift && (
                  <p className="text-caution">
                    Calendar-shifted: {h.shift.note}
                    {h.pair?.pct != null && (
                      <>
                        {" "}
                        Combined: <DeltaText d={h.pair} />
                      </>
                    )}
                  </p>
                )}
              </Tile>
            )}
            {h.yoy3mma.pct != null && (
              <Tile label="3-month YoY" value={<DeltaText d={h.yoy3mma} />}>
                <p>three months to {monthLabel(h.period)} against the same three a year earlier</p>
                {h.shift3 && <p className="text-caution">Calendar-shifted: {h.shift3.note}</p>}
              </Tile>
            )}
            {h.t12m.value != null && (
              <Tile label="Trailing 12 months" value={formatMeasure(h.t12m.value, measure)}>
                {h.t12m.delta.pct != null && (
                  <p>
                    <DeltaText d={h.t12m.delta} label="YoY" />
                  </p>
                )}
              </Tile>
            )}
          </div>
          <div className={`mt-3 grid gap-4 ${showTop ? "lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]" : ""}`}>
            <ExportsSeriesChart series={world} periods={periods} view={view} measure={measure} label={`${devices.label}, World`} barsHeight={110} lines={1} />
            {showTop && (
              <div className="min-w-0">
                <p className="text-micro uppercase tracking-wider text-text-faint">Top destinations · 12 months to {monthLabel(periods[end])}</p>
                <table className="mt-1 w-full border-collapse text-data">
                  <thead>
                    <tr className="border-b border-border-strong text-left text-micro uppercase tracking-wider text-text-faint">
                      <th className="py-1 pr-2 font-semibold">Country</th>
                      <th className="py-1 pr-2 text-right font-semibold">Value</th>
                      <th className="py-1 pr-2 text-right font-semibold">YoY</th>
                      <th className="py-1 text-right font-semibold">Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {top.ranked.map((d) => (
                      <tr key={d.iso2} className="border-b border-border">
                        <td className="py-1 pr-2 text-text-dim">{d.name}</td>
                        <td className="num py-1 pr-2 text-right text-text">{formatUsd(d.comparison.value)}</td>
                        <td className={`num py-1 pr-2 text-right ${movementText(movementOf(d.comparison.pct))}`}>{d.comparison.pct != null ? formatPct(d.comparison.pct) : ""}</td>
                        <td className="num py-1 text-right text-text-dim">{d.share != null ? `${(d.share * 100).toFixed(1)}%` : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-micro text-text-faint">
                  Countries are read one by one only for the named destinations; a large buyer outside them sits in Rest of world and cannot appear here. Share is of World for the line, same twelve
                  months. {SMALL_BASE_RULE} Hubs (Hong Kong, the Netherlands, Poland, the UAE, Singapore) take goods bound elsewhere; a hub’s rank is not its demand.
                </p>
              </div>
            )}
          </div>
          <ul className="mt-3 list-disc space-y-0.5 pl-4 text-micro text-text-faint">
            <li>{devices.excluded}</li>
            <li>{devices.notAProxy}</li>
            {view !== "monthly" && <li>Each {view === "quarterly" ? "quarter" : "year"} is the sum of its months.</li>}
          </ul>
        </>
      )}
    </section>
  );
}
