"use client";

import { useMemo, useState } from "react";
import { SMALL_BASE_RULE, type BasisCube, type EuropeCube, type View } from "@/lib/kbeauty/trade";
import type { BasisKey } from "@/lib/kbeauty/tradeCodes";
import { europeTable, type EuropeRow } from "@/lib/kbeauty/tradeEurope";
import { formatPp, formatUsd } from "@/lib/kbeauty/tradeFormat";
import { monthLabel, shortMonth, type Period } from "@/lib/kbeauty/tradePeriods";
import { gridShift } from "@/lib/kbeauty/tradeView";
import { MOVEMENT_TONE } from "@/lib/kbeauty/signal";
import { DeltaText, SectionHeader } from "./ExportsBits";
import { ExportsSeriesChart } from "./ExportsSeriesChart";

/**
 * Europe by country — the EU-27 member by member, and the European markets
 * outside it (the UK, Switzerland, Norway, Türkiye), for the newest month and
 * the year to date.
 *
 * THE TOP 12 MEMBERS by YTD value are listed; the other fifteen are one row,
 * since a member shipping under $1mn a month swings by tens of percent on a
 * single order. Under the EU-27 total, the bloc is split in two: the members
 * the region note names as logistics hubs, and everyone else — so a reader
 * can see whether growth is in the hubs' warehouses or across the rest of
 * the bloc. A hub's figure is where goods were declared to, not where they
 * are sold; the tag says so and nothing is tagged without a source for it.
 *
 * Share and contribution are of the EU-27 and so are given for its members
 * only. A figure for a window with a month not read is blank. Click a row for
 * its series.
 */
export function ExportsEurope({ europe, basis, cube, periods, view }: { europe: EuropeCube; basis: BasisKey; cube: BasisCube; periods: Period[]; view: View }) {
  const eu27 = cube.series.EU27.total!;
  const t = useMemo(() => europeTable(europe, basis, eu27, periods), [europe, basis, eu27, periods]);
  const [picked, setPicked] = useState<string | null>(null);
  const shifts = useMemo(() => {
    if (!t) return null;
    const m = gridShift(eu27, periods, { end: t.end, len: 1, label: "" }, "usd");
    const y = gridShift(eu27, periods, { end: t.end, len: t.ytdLen, label: "" }, "usd");
    return m ?? y;
  }, [t, eu27, periods]);
  if (!t) return null;

  const end = periods[t.end];
  const year = Number(end.slice(0, 4));
  const span = t.ytdLen === 1 ? shortMonth(end) : `Jan–${shortMonth(end)}`;
  const all = [...t.eu, ...t.split, ...t.outside];
  const maxPp = Math.max(0.0001, ...[...t.eu, ...t.split].filter((r) => r.kind !== "eu").map((r) => Math.abs(r.contribution ?? 0)));
  const pick = all.find((r) => r.key === picked) ?? null;

  const head = (
    <tr className="border-b border-border-strong text-left align-bottom text-micro uppercase tracking-wider text-text-faint">
      <th scope="col" className="sticky left-0 z-[1] bg-panel px-2 py-1.5 font-semibold">
        Country
      </th>
      <th scope="col" className="px-2 py-1.5 text-right font-semibold">
        {monthLabel(end)}
      </th>
      <th scope="col" className="px-2 py-1.5 text-right font-semibold">
        YoY
      </th>
      <th scope="col" className="border-l border-border px-2 py-1.5 text-right font-semibold">
        {span} {year}
      </th>
      <th scope="col" className="px-2 py-1.5 text-right font-semibold">
        YoY
      </th>
      <th scope="col" className="px-2 py-1.5 text-right font-semibold">
        Share of EU-27
      </th>
      <th scope="col" title={`The country's change in dollars, ${span} ${year} against ${span} ${year - 1}, as percentage points of the EU-27's ${span} ${year - 1} total. The member rows add up to the EU-27's YoY.`} className="cursor-help px-2 py-1.5 font-semibold">
        Contribution to EU-27 YoY
      </th>
    </tr>
  );
  const group = (label: string) => (
    <tr className="border-b border-border bg-panel-2/40">
      <th scope="rowgroup" colSpan={7} className="px-2 py-1 text-left text-micro font-semibold uppercase tracking-wider text-text-faint">
        {label}
      </th>
    </tr>
  );

  return (
    <section className="border-b border-border px-4 pb-4 pt-4">
      <SectionHeader title={`Europe by country · ${cube.label}`}>
        The {t.eu.filter((r) => r.kind === "country").length} largest EU-27 members by {span} {year} value, the rest as one row, then the European markets outside the bloc. Click a row for its series.
      </SectionHeader>
      {shifts && <p className="-mt-1 mb-2 max-w-[120ch] text-label text-caution">Calendar-shifted: {shifts.shift.note}</p>}
      <div className="max-w-[1100px] overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[760px] border-collapse text-data">
          <thead>{head}</thead>
          <tbody>
            {group("EU-27 members")}
            {t.eu.map((r) => (
              <Row key={r.key} r={r} maxPp={maxPp} picked={picked === r.key} onPick={() => setPicked(picked === r.key ? null : r.key)} />
            ))}
            {t.split.length > 0 && group("The EU-27 in two")}
            {t.split.map((r) => (
              <Row key={r.key} r={r} maxPp={maxPp} picked={picked === r.key} onPick={() => setPicked(picked === r.key ? null : r.key)} />
            ))}
            {group("Outside the EU")}
            {t.outside.map((r) => (
              <Row key={r.key} r={r} maxPp={maxPp} picked={picked === r.key} onPick={() => setPicked(picked === r.key ? null : r.key)} />
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 max-w-[120ch] text-micro text-text-faint">
        <HubTag /> {europe.hubNote} The UK is the board’s own destination; Switzerland, Norway and Türkiye are read for this table only and stay inside Rest of world everywhere else.{" "}
        {SMALL_BASE_RULE}
      </p>
      {pick && (
        <div className="mt-3 max-w-[1100px] rounded-lg border border-border bg-panel p-3">
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
            <b className="text-data font-semibold text-text">
              {pick.label} · {cube.label}
            </b>
            <button type="button" onClick={() => setPicked(null)} className="rounded border border-border px-2 py-0.5 text-label uppercase tracking-wider text-text-faint hover:text-text-dim">
              Close
            </button>
          </div>
          <ExportsSeriesChart series={pick.series} periods={periods} view={view} measure="usd" label={`${pick.label}, ${cube.label}`} barsHeight={130} volume={false} />
        </div>
      )}
    </section>
  );
}

function Row({ r, maxPp, picked, onPick }: { r: EuropeRow; maxPp: number; picked: boolean; onPick: () => void }) {
  const total = r.kind === "eu";
  const title = r.members ? `${r.members.length} countries: ${r.members.join(", ")}` : undefined;
  return (
    <tr
      onClick={onPick}
      aria-selected={picked}
      className={`cursor-pointer ${total ? "border-y border-border-strong" : "border-b border-border"} ${picked ? "outline outline-2 -outline-offset-2 outline-accent-2" : "hover:bg-panel-2/70"}`}
    >
      <th scope="row" title={title} className="sticky left-0 z-[1] bg-panel px-2 py-1 text-left font-medium">
        <button type="button" onClick={(e) => (e.stopPropagation(), onPick())} aria-pressed={picked} className="whitespace-nowrap text-left">
          <span className={total ? "font-semibold text-text" : "text-text-dim"}>{r.label}</span>
          {r.hub && <HubTag />}
        </button>
      </th>
      <td className="num px-2 py-1 text-right text-text">{r.month.value != null ? formatUsd(r.month.value) : null}</td>
      <td className="num px-2 py-1 text-right">
        <Yoy pct={r.month.pct} />
      </td>
      <td className="num border-l border-border px-2 py-1 text-right text-text">{r.ytd.value != null ? formatUsd(r.ytd.value) : null}</td>
      <td className="num px-2 py-1 text-right">
        <Yoy pct={r.ytd.pct} />
      </td>
      <td className="num px-2 py-1 text-right text-text-dim">{r.share != null && !total ? shareText(r.share) : null}</td>
      <td className="px-2 py-1">{r.contribution != null && !total ? <ContributionBar pp={r.contribution} max={maxPp} /> : total && r.ytd.pct != null ? <span className="num text-text-dim">{formatPp(r.ytd.pct * 100)}</span> : null}</td>
    </tr>
  );
}

function Yoy({ pct }: { pct: number | null }) {
  return <DeltaText d={{ pct, why: null }} className={pct != null && Math.abs(pct) >= 0.25 ? "font-bold" : ""} />;
}

function HubTag() {
  return (
    <span title="A logistics and fulfilment hub: its figure is where goods were declared to, not where they are sold." className="ml-1.5 rounded border border-dashed border-border-strong px-1 align-middle text-micro font-semibold uppercase tracking-wider text-text-faint">
      hub
    </span>
  );
}

/** "24.7%" — a share, unsigned. */
export function shareText(x: number): string {
  return `${(x * 100).toFixed(1)}%`;
}

/**
 * A contribution in percentage points: the figure, then a bar from a centre
 * zero line — right and green for added growth, left and red for lost —
 * scaled to the largest in the table.
 */
export function ContributionBar({ pp, max }: { pp: number; max: number }) {
  const w = Math.min(50, (Math.abs(pp) / max) * 50);
  const tone = pp > 0 ? MOVEMENT_TONE.up.swatch : pp < 0 ? MOVEMENT_TONE.down.swatch : MOVEMENT_TONE.flat.swatch;
  return (
    <span className="flex items-center gap-2">
      <span className="num w-14 shrink-0 text-right text-text-dim">{formatPp(pp)}</span>
      <span aria-hidden className="relative h-2 w-28 shrink-0">
        <span className="absolute inset-y-0 left-1/2 w-px bg-border-strong" />
        <span className={`absolute inset-y-0 ${tone} opacity-70`} style={pp >= 0 ? { left: "50%", width: `${w}%` } : { right: "50%", width: `${w}%` }} />
      </span>
    </span>
  );
}
