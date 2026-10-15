"use client";

import { useMemo } from "react";
import { SMALL_BASE_RULE, type BasisCube, type DestinationInfo } from "@/lib/kbeauty/trade";
import { ytdTable, ytdWorldReads, type YtdRow } from "@/lib/kbeauty/tradeCountries";
import { formatPp, formatUsd } from "@/lib/kbeauty/tradeFormat";
import { addMonths, shortMonth, type Period } from "@/lib/kbeauty/tradePeriods";
import { gridShift } from "@/lib/kbeauty/tradeView";
import { entriesOn, windowLetters, type EntryMark } from "@/lib/kbeauty/tradeNotes";
import { DeltaText, SectionHeader } from "./ExportsBits";
import { ContributionBar, shareText } from "./ExportsCountries";
import { Mark } from "./EntryMarks";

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
 *
 * A lettered entry (`entries`, tradeNotes) is lettered on the rows whose own
 * series holds it — World and Rest of world: after a value whose months hold
 * it (this year's, and last year's in its own column), after a YoY, a share
 * change or a contribution whose either window does, and after Rest of
 * world's share. Every other row's share, share change and
 * contribution read a World total that may hold it — a share this year's, a
 * share change either year's, a contribution last year's: one line under the
 * table names which do, once.
 */
export function ExportsYtd({ cube, periods, destinations, entries = [] }: { cube: BasisCube; periods: Period[]; destinations: DestinationInfo[]; entries?: readonly EntryMark[] }) {
  const t = useMemo(() => ytdTable(cube, periods, destinations), [cube, periods, destinations]);
  const shift = useMemo(() => (t ? gridShift(cube.series.WORLD.total!, periods, t.window, "usd") : null), [t, cube, periods]);
  if (!t || t.world.ytd.value == null) return null;

  const end = periods[t.window.end];
  const year = Number(end.slice(0, 4));
  const span = t.window.len === 1 ? shortMonth(end) : `Jan–${shortMonth(end)}`;
  const priorEnd = addMonths(end, -12);
  const maxPp = Math.max(0.0001, ...t.rows.map((r) => Math.abs(r.contribution ?? 0)));
  // A row's letters: its value's window; last year's value's; its changes', which reach the same months a year earlier too.
  const marksOf = (key: YtdRow["key"]): RowMarks => {
    const on = entriesOn(entries, cube.key, "total", key);
    return { value: windowLetters(on, end, t.window.len), prior: windowLetters(on, priorEnd, t.window.len), change: windowLetters(on, end, t.window.len, 12), entries };
  };
  const worldMarks = marksOf("WORLD");
  // The entries World's totals hold, and which figures of every row read them (tradeCountries.ytdWorldReads).
  const inWorld = ytdWorldReads(entries, cube.key, end, t.window.len);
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
        <Mark letters={worldMarks.value} entries={entries} />
        {t.world.ytd.prior != null && (
          <span className="text-text-dim">
            {" "}
            against <span className="num">{formatUsd(t.world.ytd.prior)}</span>
            <Mark letters={worldMarks.prior} entries={entries} /> in {span} {Number(priorEnd.slice(0, 4))}
          </span>
        )}
        {t.world.ytd.pct != null && (
          <>
            {" "}
            · <DeltaText className="num font-semibold" d={{ pct: t.world.ytd.pct, why: null }} label="YoY" />
            <Mark letters={worldMarks.change} entries={entries} />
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
              <Row key={r.key} r={r} tip={tip(destinations.find((d) => d.key === r.key))} maxPp={maxPp} marks={marksOf(r.key)} />
            ))}
            <Row r={t.world} tip="" maxPp={maxPp} world marks={worldMarks} />
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-micro text-text-faint">
        Rest of world is World minus every named destination. {SMALL_BASE_RULE}
        {inWorld.map(({ e, read }) => (
          <span key={e.id}>
            {" "}
            Every {read.length > 1 ? `${read.slice(0, -1).join(", ")} and ${read.at(-1)}` : read[0]} here is read against a World total that holds <b className="font-semibold text-text-dim">{e.letter}</b>, listed at the top of the tab.
          </span>
        ))}
      </p>
    </section>
  );
}

/** A row's letters: after its value, after last year's, and after its YoY, share change and contribution. */
interface RowMarks {
  value: string[];
  prior: string[];
  change: string[];
  entries: readonly EntryMark[];
}

function Row({ r, tip, maxPp, world = false, marks }: { r: YtdRow; tip: string; maxPp: number; world?: boolean; marks: RowMarks }) {
  const { entries } = marks;
  return (
    <tr className={world ? "border-t border-border-strong" : r.key === "ROW" ? "border-t border-border-strong" : "border-b border-border"}>
      <th scope="row" title={tip || undefined} className={`sticky left-0 z-[1] bg-panel px-2 py-1 text-left font-medium ${tip ? "cursor-help" : ""}`}>
        <span className={`whitespace-nowrap ${world ? "font-semibold text-text" : "text-text-dim"}`}>{r.label}</span>
      </th>
      <td className="num px-2 py-1 text-right text-text">
        {r.ytd.value != null ? formatUsd(r.ytd.value) : null}
        {r.ytd.value != null && <Mark letters={marks.value} entries={entries} />}
      </td>
      <td className="num px-2 py-1 text-right text-text-dim">
        {r.ytd.value != null && r.ytd.prior != null ? formatUsd(r.ytd.prior) : null}
        {r.ytd.value != null && r.ytd.prior != null && <Mark letters={marks.prior} entries={entries} />}
      </td>
      <td className="num px-2 py-1 text-right">
        <DeltaText d={{ pct: r.ytd.pct, why: null }} className={r.ytd.pct != null && Math.abs(r.ytd.pct) >= 0.25 ? "font-bold" : ""} />
        {r.ytd.pct != null && <Mark letters={marks.change} entries={entries} />}
      </td>
      <td className="num px-2 py-1 text-right text-text-dim">
        {r.share != null && !world ? shareText(r.share) : null}
        {r.share != null && !world && <Mark letters={marks.value} entries={entries} />}
      </td>
      <td className="num px-2 py-1 text-right text-text-dim">
        {r.sharePp != null ? formatPp(r.sharePp) : null}
        {r.sharePp != null && <Mark letters={marks.change} entries={entries} />}
      </td>
      <td className="px-2 py-1">
        {r.contribution != null && <ContributionBar pp={r.contribution} max={maxPp} mark={<Mark letters={marks.change} entries={entries} />} />}
      </td>
    </tr>
  );
}
