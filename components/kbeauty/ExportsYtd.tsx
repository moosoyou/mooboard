"use client";

import { useMemo } from "react";
import { SMALL_BASE_RULE, type BasisCube, type DestinationInfo } from "@/lib/kbeauty/trade";
import { ytdTable, type YtdRow } from "@/lib/kbeauty/tradeCountries";
import { formatPp, formatUsd } from "@/lib/kbeauty/tradeFormat";
import { addMonths, shortMonth, type Period } from "@/lib/kbeauty/tradePeriods";
import { gridShift } from "@/lib/kbeauty/tradeView";
import { DeltaText, SectionHeader } from "./ExportsBits";
import { ContributionBar, shareText } from "./ExportsCountries";

/**
 * Year to date by destination: January to the newest month against the same
 * months a year earlier — value, YoY, share of World and its change, and each
 * destination's CONTRIBUTION to World's YTD growth in percentage points. The
 * contributions add up to World's own YoY, so the column answers who added
 * the growth, where the YoY column answers who grew fastest.
 *
 * Largest YTD first, Rest of world last (it is a residual, not a market). A
 * destination with a month not read in the window is blank on every figure —
 * a partial sum would read as a fall — and so is Rest of world with it.
 */
export function ExportsYtd({ cube, periods, destinations }: { cube: BasisCube; periods: Period[]; destinations: DestinationInfo[] }) {
  const t = useMemo(() => ytdTable(cube, periods, destinations), [cube, periods, destinations]);
  const shift = useMemo(() => (t ? gridShift(cube.series.WORLD.total!, periods, t.window, "usd") : null), [t, cube, periods]);
  if (!t || t.world.ytd.value == null) return null;

  const end = periods[t.window.end];
  const year = Number(end.slice(0, 4));
  const span = t.window.len === 1 ? shortMonth(end) : `Jan–${shortMonth(end)}`;
  const priorEnd = addMonths(end, -12);
  const maxPp = Math.max(0.0001, ...t.rows.map((r) => Math.abs(r.contribution ?? 0)));
  const tip = (d: DestinationInfo | undefined) => [d?.note, d && d.members.length > 1 ? `${d.members.length} countries: ${d.members.map((m) => m.name).join(", ")}` : ""].filter(Boolean).join("\n\n");

  return (
    <section className="border-b border-border px-4 pb-4 pt-4">
      <SectionHeader title={`Year to date by destination · ${cube.label}`}>
        {span} {year} against {span} {year - 1}. Contribution is each destination’s change in dollars as percentage points of World’s {span} {year - 1} total; the
        column adds up to World’s YoY.
      </SectionHeader>
      <p className="mb-2 text-data text-text">
        <b className="font-semibold">
          World {span} {year}
        </b>{" "}
        <span className="num font-semibold">{formatUsd(t.world.ytd.value)}</span>
        {t.world.ytd.prior != null && (
          <span className="text-text-dim">
            {" "}
            against <span className="num">{formatUsd(t.world.ytd.prior)}</span> in {span} {Number(priorEnd.slice(0, 4))}
          </span>
        )}
        {t.world.ytd.pct != null && (
          <>
            {" "}
            · <DeltaText className="num font-semibold" d={{ pct: t.world.ytd.pct, why: null }} label="YoY" />
          </>
        )}
      </p>
      {shift && (
        <p className="-mt-1 mb-2 max-w-[120ch] text-label text-caution">
          Calendar-shifted: {shift.shift.note}
          {shift.pair?.pct != null && (
            <>
              {" "}
              World {shortMonth(shift.shift.pair[0])}–{shortMonth(shift.shift.pair[1])} combined: <DeltaText d={shift.pair} />.
            </>
          )}
        </p>
      )}
      <div className="max-w-[1100px] overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[720px] border-collapse text-data">
          <thead>
            <tr className="border-b border-border-strong text-left align-bottom text-micro uppercase tracking-wider text-text-faint">
              <th scope="col" className="sticky left-0 z-[1] bg-panel px-2 py-1.5 font-semibold">
                Destination
              </th>
              <th scope="col" className="px-2 py-1.5 text-right font-semibold">
                {span} {year}
              </th>
              <th scope="col" className="px-2 py-1.5 text-right font-semibold">
                {span} {year - 1}
              </th>
              <th scope="col" className="px-2 py-1.5 text-right font-semibold">
                YoY
              </th>
              <th scope="col" className="px-2 py-1.5 text-right font-semibold">
                Share of World
              </th>
              <th scope="col" title="Change in share of World against the same months a year earlier, in percentage points." className="cursor-help px-2 py-1.5 text-right font-semibold">
                Share chg
              </th>
              <th scope="col" title="The destination's change in dollars, as percentage points of World's prior-year total. The column adds up to World's YoY." className="cursor-help px-2 py-1.5 font-semibold">
                Contribution to World YoY
              </th>
            </tr>
          </thead>
          <tbody>
            {t.rows.map((r) => (
              <Row key={r.key} r={r} tip={tip(destinations.find((d) => d.key === r.key))} maxPp={maxPp} />
            ))}
            <Row r={t.world} tip="" maxPp={maxPp} world />
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-micro text-text-faint">
        A destination with a month not yet read in the window is left blank, and Rest of world (World minus every named destination) with it. {SMALL_BASE_RULE}
      </p>
    </section>
  );
}

function Row({ r, tip, maxPp, world = false }: { r: YtdRow; tip: string; maxPp: number; world?: boolean }) {
  return (
    <tr className={world ? "border-t border-border-strong" : r.key === "ROW" ? "border-t border-border-strong" : "border-b border-border"}>
      <th scope="row" title={tip || undefined} className={`sticky left-0 z-[1] bg-panel px-2 py-1 text-left font-medium ${tip ? "cursor-help" : ""}`}>
        <span className={`whitespace-nowrap ${world ? "font-semibold text-text" : "text-text-dim"}`}>{r.label}</span>
      </th>
      <td className="num px-2 py-1 text-right text-text">{r.ytd.value != null ? formatUsd(r.ytd.value) : null}</td>
      <td className="num px-2 py-1 text-right text-text-dim">{r.ytd.value != null && r.ytd.prior != null ? formatUsd(r.ytd.prior) : null}</td>
      <td className="num px-2 py-1 text-right">
        <DeltaText d={{ pct: r.ytd.pct, why: null }} className={r.ytd.pct != null && Math.abs(r.ytd.pct) >= 0.25 ? "font-bold" : ""} />
      </td>
      <td className="num px-2 py-1 text-right text-text-dim">{r.share != null && !world ? shareText(r.share) : null}</td>
      <td className="num px-2 py-1 text-right text-text-dim">{r.sharePp != null ? formatPp(r.sharePp) : null}</td>
      <td className="px-2 py-1">{r.contribution != null && <ContributionBar pp={r.contribution} max={maxPp} />}</td>
    </tr>
  );
}
