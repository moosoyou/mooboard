"use client";

import { useMemo } from "react";
import { lastShown, movementOf, topDestinations, type DeviceCube, type TopDestinations, type View } from "@/lib/kbeauty/trade";
import { formatPct, formatUsd } from "@/lib/kbeauty/tradeFormat";
import { monthLabel, type Period } from "@/lib/kbeauty/tradePeriods";
import { formatMeasure, headline, type Measure } from "@/lib/kbeauty/tradeView";
import { movementText } from "@/lib/kbeauty/signal";
import { DeltaText, SectionHeader, Tile } from "./ExportsBits";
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
 * A NAMED COUNTRY NOT READ for a month of the window is not ranked — a partial
 * sum would rank it too low — and is NAMED under the list in amber, so the
 * ranking never silently closes up over a missing United States.
 */

const TOP_N = 8;
/** Unread countries named in full; the rest are counted (and in the tooltip). */
const UNREAD_NAMED = 6;

export function ExportsDevices({ devices, periods, view, measure }: { devices: DeviceCube; periods: Period[]; view: View; measure: Measure }) {
  const world = devices.series.WORLD;
  const h = useMemo(() => headline(world, periods, measure), [world, periods, measure]);
  const end = lastShown(world);
  const top = useMemo(() => (end >= 0 ? topDestinations(devices, periods, end, TOP_N, 12) : { ranked: [], unread: [] }), [devices, periods, end]);

  return (
    <section className="border-b border-border px-4 pb-4 pt-4">
      <SectionHeader title={<span title={devices.tooltip}>{devices.label} · HSK {devices.hs10}</span>}>
        A separate line, never inside any cosmetics total above. Holds {devices.tooltip.replace(/^HSK \d+ \S+ — /, "")}
      </SectionHeader>
      {!h ? (
        <p className="text-data text-text-dim">No month of the device line is shown yet.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Tile label={`Latest month · ${monthLabel(h.period)}`} value={formatMeasure(h.value, measure)}>
              <p>
                <DeltaText d={h.mom} label="MoM" />
              </p>
            </Tile>
            <Tile label="YoY" value={<DeltaText d={h.yoy.delta} />}>
              <p>against {formatMeasure(h.yoy.prior, measure)} a year earlier</p>
              {h.shift && (
                <p className="text-caution">
                  Calendar-shifted: {h.shift.note}
                  {h.pair && (h.pair.pct != null ? <> Combined: <DeltaText d={h.pair} /></> : " Combined YoY once both months are out.")}
                </p>
              )}
            </Tile>
            <Tile label="3-month YoY" value={<DeltaText d={h.yoy3mma} />}>
              <p>three months to {monthLabel(h.period)} against the same three a year earlier</p>
              {h.shift3 && <p className="text-caution">Calendar-shifted: {h.shift3.note}</p>}
            </Tile>
            <Tile label="Trailing 12 months" value={formatMeasure(h.t12m.value, measure)}>
              <p>
                <DeltaText d={h.t12m.delta} label="YoY" />
              </p>
            </Tile>
          </div>
          <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <ExportsSeriesChart series={world} periods={periods} view={view} measure={measure} label={`${devices.label}, World`} barsHeight={110} />
            <div className="min-w-0">
              <p className="text-micro uppercase tracking-wider text-text-faint">Top destinations · 12 months to {monthLabel(periods[end])}</p>
              {top.ranked.length === 0 ? (
                <p className="mt-1 text-data text-text-dim">
                  {top.unread.length ? "No named country was read for all twelve months." : "No named country shows a complete twelve months yet."}
                </p>
              ) : (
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
                        <td
                          className={`num py-1 pr-2 text-right ${d.comparison.pct == null && d.priorUnread ? "text-caution" : movementText(movementOf(d.comparison.pct))}`}
                          title={
                            d.comparison.smallBase
                              ? "small base — the prior twelve months average under $1mn a month"
                              : d.priorUnread
                                ? "a month of the year-earlier twelve was not read for this country, so there is no YoY"
                                : undefined
                          }
                        >
                          {d.comparison.pct != null ? formatPct(d.comparison.pct) : d.comparison.smallBase ? "small base" : d.priorUnread ? "prior unread" : "—"}
                        </td>
                        <td className="num py-1 text-right text-text-dim">{d.share != null ? `${(d.share * 100).toFixed(1)}%` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {top.unread.length > 0 && <UnreadNote unread={top.unread} />}
              <p className="mt-2 text-micro text-text-faint">
                Countries are read one by one only for the named destinations; a large buyer outside them sits in Rest of world and cannot appear here. Share is of World for the line, same twelve months.
                Hubs (Hong Kong, the Netherlands, Poland, the UAE, Singapore) take goods bound elsewhere; a hub’s rank is not its demand.
              </p>
            </div>
          </div>
          <ul className="mt-3 list-disc space-y-0.5 pl-4 text-micro text-text-faint">
            <li>{devices.excluded}</li>
            <li>{devices.notAProxy}</li>
            {view !== "monthly" && <li>The {view} bars sum the monthly rows; a period still in progress is marked, not drawn short.</li>}
          </ul>
        </>
      )}
    </section>
  );
}

/**
 * The countries left out of the ranking because a month of the window was not
 * read: named (the first few; all of them in the tooltip) with the months, in
 * the caution hue — this is about THIS read, not a standing caveat.
 */
function UnreadNote({ unread }: { unread: TopDestinations["unread"] }) {
  const months = [...new Set(unread.flatMap((u) => u.months))].sort();
  const when = months.length === 1 ? monthLabel(months[0]) : `months in ${monthLabel(months[0])}–${monthLabel(months[months.length - 1])}`;
  const names = unread.map((u) => u.name);
  const shown = names.length > UNREAD_NAMED ? `${names.slice(0, UNREAD_NAMED).join(", ")} and ${names.length - UNREAD_NAMED} more` : names.join(", ");
  const full = unread.map((u) => `${u.name}: ${u.months.map(monthLabel).join(", ")}`).join("\n");
  return (
    <p className="mt-1.5 text-micro text-caution" title={full}>
      Not ranked — {unread.length === 1 ? "not read" : `${unread.length} named countries not read`} for {when}: {shown}. The order above is of the countries read in full.
    </p>
  );
}
