"use client";

import { useMemo, useState } from "react";
import { SMALL_BASE_RULE, lastShown, type BasisCube, type CountryCube, type View } from "@/lib/kbeauty/trade";
import type { BasisKey } from "@/lib/kbeauty/tradeCodes";
import { countryTable, type CountryRow } from "@/lib/kbeauty/tradeCountries";
import { formatPp, formatUsd } from "@/lib/kbeauty/tradeFormat";
import { monthLabel, shortMonth, type Period } from "@/lib/kbeauty/tradePeriods";
import { COUNTRY_MARKETS, type CountryMarket } from "@/lib/kbeauty/tradeRegions";
import { gridShift } from "@/lib/kbeauty/tradeView";
import { MOVEMENT_TONE } from "@/lib/kbeauty/signal";
import { DeltaText, SectionHeader, Toggle } from "./ExportsBits";
import { ExportsSeriesChart } from "./ExportsSeriesChart";

/**
 * By country — one market at a time (Europe, Asia-Pacific), country by
 * country, for the newest month and the year to date.
 *
 * GROUPS. Each market is read in groups (the EU-27 and Europe outside it;
 * North-east Asia, ASEAN-10, South Asia, Oceania). A group lists its largest
 * members — the EU-27 its top 12, since a member shipping under $1mn a month
 * swings by tens of percent on a single order — and closes on its own total.
 * The EU-27 is also split in two: the hubs and everyone else, so a reader can
 * see whether growth is in the warehouses or across the bloc.
 *
 * Share and contribution are of the market's total, every country listed, so
 * the contributions add up to its YoY. A hub's figure is where goods were
 * declared to, not where they are sold; the tag says so, and nothing is
 * tagged without a source for it. A figure for a window with a month not read
 * is blank. Click a row for its series.
 */
export function ExportsCountries({ countries, basis, cube, periods, view }: { countries: CountryCube; basis: BasisKey; cube: BasisCube; periods: Period[]; view: View }) {
  const [marketKey, setMarketKey] = useState<CountryMarket["key"]>("europe");
  const market = COUNTRY_MARKETS.find((m) => m.key === marketKey)!;
  const world = cube.series.WORLD.total!;
  const end = lastShown(world);
  const t = useMemo(() => countryTable(market, countries, basis, periods, end), [market, countries, basis, periods, end]);
  const [picked, setPicked] = useState<string | null>(null);
  const shifts = useMemo(() => {
    if (!t) return null;
    return gridShift(world, periods, { end: t.end, len: 1, label: "" }, "usd") ?? gridShift(world, periods, { end: t.end, len: t.ytdLen, label: "" }, "usd");
  }, [t, world, periods]);
  if (!t) return null;

  const endP = periods[t.end];
  const year = Number(endP.slice(0, 4));
  const span = t.ytdLen === 1 ? shortMonth(endP) : `Jan–${shortMonth(endP)}`;
  const listed = t.groups.flatMap((g) => [...g.rows, ...(g.total ? [g.total] : []), ...g.split]);
  const all = [...listed, t.total];
  const maxPp = Math.max(0.0001, ...listed.map((r) => Math.abs(r.contribution ?? 0)));
  const pick = all.find((r) => r.key === picked) ?? null;
  const row = (r: CountryRow) => <Row key={r.key} r={r} maxPp={maxPp} picked={picked === r.key} onPick={() => setPicked(picked === r.key ? null : r.key)} />;
  const group = (label: string, key: string) => (
    <tr key={`g-${key}`} className="border-b border-border bg-panel-2/40">
      <th scope="rowgroup" colSpan={7} className="px-2 py-1 text-left text-micro font-semibold uppercase tracking-wider text-text-faint">
        {label}
      </th>
    </tr>
  );

  return (
    <section id="exports-countries" className="border-b border-border px-4 pb-4 pt-4">
      <SectionHeader title={`By country · ${market.label} · ${cube.label}`}>
        {monthLabel(endP)} and {span} {year}, each group’s largest countries first. Share and contribution are of {market.totalLabel.replace(", as listed", "")}’s total as listed. Click a row for its series.
      </SectionHeader>
      <div className="mb-2">
        <Toggle<CountryMarket["key"]>
          label="Market"
          value={marketKey}
          onChange={(k) => {
            setMarketKey(k);
            setPicked(null);
          }}
          options={COUNTRY_MARKETS.map((m) => ({ key: m.key, label: m.label }))}
        />
      </div>
      {shifts && (
        <p className="mb-2 max-w-[120ch] text-label text-caution">
          Calendar-shifted: {shifts.shift.note}
          {shifts.pair?.pct != null && (
            <>
              {" "}
              World {shortMonth(shifts.shift.pair[0])}–{shortMonth(shifts.shift.pair[1])} combined: <DeltaText d={shifts.pair} />.
            </>
          )}
        </p>
      )}
      <div className="max-w-[1100px] overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[760px] border-collapse text-data">
          <thead>
            <tr className="border-b border-border-strong text-left align-bottom text-micro uppercase tracking-wider text-text-faint">
              <th scope="col" className="sticky left-0 z-[1] bg-panel px-2 py-1.5 font-semibold">
                Country
              </th>
              <th scope="col" className="px-2 py-1.5 text-right font-semibold">
                {monthLabel(endP)}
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
                Share
              </th>
              <th
                scope="col"
                title={`The country's change in dollars, ${span} ${year} against ${span} ${year - 1}, as percentage points of the market's ${span} ${year - 1} total. The country rows add up to the market's YoY.`}
                className="cursor-help px-2 py-1.5 font-semibold"
              >
                Contribution to YoY
              </th>
            </tr>
          </thead>
          <tbody>
            {t.groups.flatMap((g) => [
              group(g.label, g.key),
              ...g.rows.map(row),
              ...(g.total ? [row(g.total)] : []),
              ...(g.split.length ? [group(`${g.label} in two`, `${g.key}-split`), ...g.split.map(row)] : []),
            ])}
            {row(t.total)}
          </tbody>
        </table>
      </div>
      <p className="mt-2 max-w-[120ch] text-micro text-text-faint">
        <HubTag /> {market.hubNote} {market.note} {SMALL_BASE_RULE}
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

function Row({ r, maxPp, picked, onPick }: { r: CountryRow; maxPp: number; picked: boolean; onPick: () => void }) {
  const total = r.kind === "total";
  const sub = r.kind === "group";
  const title = r.members ? `${r.members.length} countries: ${r.members.join(", ")}` : undefined;
  return (
    <tr
      onClick={onPick}
      aria-selected={picked}
      className={`cursor-pointer ${total ? "border-t-2 border-border-strong" : sub ? "border-y border-border-strong" : "border-b border-border"} ${picked ? "outline outline-2 -outline-offset-2 outline-accent-2" : "hover:bg-panel-2/70"}`}
    >
      <th scope="row" title={title} className="sticky left-0 z-[1] bg-panel px-2 py-1 text-left font-medium">
        <button type="button" onClick={(e) => (e.stopPropagation(), onPick())} aria-pressed={picked} className="whitespace-nowrap text-left">
          <span className={total || sub ? "font-semibold text-text" : "text-text-dim"}>{r.label}</span>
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
      <td className="num px-2 py-1 text-right text-text-dim">{r.share != null ? shareText(r.share) : null}</td>
      <td className="px-2 py-1">{r.contribution != null ? <ContributionBar pp={r.contribution} max={maxPp} /> : total && r.ytd.pct != null ? <span className="num text-text-dim">{formatPp(r.ytd.pct * 100)}</span> : null}</td>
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
 * scaled to the largest in the table. `mark`: a lettered entry's mark after
 * the figure (ExportsYtd's World and Rest of world rows). The figure's box is
 * one fixed width on every row, room for "−10.0pp" and a letter, so every
 * bar starts at the same place and the zero lines stay one line.
 */
export function ContributionBar({ pp, max, mark }: { pp: number; max: number; mark?: React.ReactNode }) {
  const w = Math.min(50, (Math.abs(pp) / max) * 50);
  const tone = pp > 0 ? MOVEMENT_TONE.up.swatch : pp < 0 ? MOVEMENT_TONE.down.swatch : MOVEMENT_TONE.flat.swatch;
  return (
    <span className="flex items-center gap-2">
      <span className="num w-[4.75rem] shrink-0 whitespace-nowrap text-right text-text-dim">
        {formatPp(pp)}
        {mark}
      </span>
      <span aria-hidden className="relative h-2 w-28 shrink-0">
        <span className="absolute inset-y-0 left-1/2 w-px bg-border-strong" />
        <span className={`absolute inset-y-0 ${tone} opacity-70`} style={pp >= 0 ? { left: "50%", width: `${w}%` } : { right: "50%", width: `${w}%` }} />
      </span>
    </span>
  );
}
