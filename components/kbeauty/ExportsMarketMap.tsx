"use client";

import { useMemo, useState } from "react";
import { compare, lastShown, type BasisCube, type CountryCube, type View } from "@/lib/kbeauty/trade";
import type { BasisKey } from "@/lib/kbeauty/tradeCodes";
import { formatPct, formatUsd } from "@/lib/kbeauty/tradeFormat";
import { growthScale, growthTicks, marketMap, valueTicks, MILESTONE_USD, type MapPoint } from "@/lib/kbeauty/tradeMarketMap";
import { monthLabel, type Period } from "@/lib/kbeauty/tradePeriods";
import { formatTick, gridShift } from "@/lib/kbeauty/tradeView";
import { entriesOn, windowLetters, type EntryMark } from "@/lib/kbeauty/tradeNotes";
import { MOVEMENT_TONE } from "@/lib/kbeauty/signal";
import { extraPartnersText } from "@/lib/kbeauty/tradeRegions";
import { DeltaText, SectionHeader, Toggle, useWidth } from "./ExportsBits";
import { ExportsSeriesChart } from "./ExportsSeriesChart";
import { Mark } from "./EntryMarks";

/**
 * The market map: every country the board reads, by its last 12 months (x,
 * log scale) and their growth on the 12 months before (y, ratio scale —
 * doubling and halving the same distance from zero). The dashed line is
 * World's own growth: above it a market outgrew the total, below it it lost
 * share. "A year ago" draws each country's trail from where it stood a year
 * earlier, so a market that is still growing but slowing (or the reverse)
 * reads at a glance.
 *
 * NO HUE PER COUNTRY. Every dot is the text colour; a hub or a route is a
 * hollow ring (its figure is where goods were declared to, not where they are
 * sold). Green and red appear only in the gains-and-losses lists, where they
 * mean what they mean everywhere on the board. A country too small a year
 * earlier for a steady rate is left off and named under the plot; one without
 * a complete 24 months is simply left off (the fact-only rule: the Reference
 * says what is omitted, the face never does).
 *
 * Beside it: who added the most dollars over the 12 months, who lost the
 * most, and who crossed $100mn a year. Click a dot or a name for its series.
 */

/**
 * Which countries inside Rest of world are on the map: only the extras read
 * one by one (tradeRegions.EXTRA_PARTNERS), named from that list so the note
 * follows it — the Reference's market-map line says the same from the same
 * list. They are not destinations: wherever destinations are shown, they
 * are inside Rest of world (By country's notes say so).
 */
const extras = extraPartnersText();
export const INSIDE_ROW = extras
  ? `Of the countries inside Rest of world, only ${extras} read one by one, so no other is plotted.`
  : "Countries inside Rest of world are counted only in its total, so none is plotted.";

const SHORT: Record<string, string> = { US: "US", GB: "UK", AE: "UAE", CZ: "Czechia", NL: "Netherlands" };
const shortName = (p: MapPoint) => SHORT[p.iso2] ?? p.name;

export function ExportsMarketMap({
  countries,
  basis,
  cube,
  periods,
  view,
  entries = [],
}: {
  countries: CountryCube;
  basis: BasisKey;
  cube: BasisCube;
  periods: Period[];
  view: View;
  /** The lettered entries (tradeNotes): World's 12-month YoY, the dashed line, carries the letters it holds. */
  entries?: readonly EntryMark[];
}) {
  const world = cube.series.WORLD.total!;
  const end = lastShown(world);
  const worldLetters = end >= 0 ? windowLetters(entriesOn(entries, basis, "total", "WORLD"), periods[end], 12, 12) : [];
  const map = useMemo(() => marketMap(countries, basis, periods, end), [countries, basis, periods, end]);
  const worldPct = useMemo(() => compare(world, periods, end, 12, 12).pct, [world, periods, end]);
  const shift = useMemo(() => (end >= 0 ? gridShift(world, periods, { end, len: 12, label: "" }, "usd") : null), [world, periods, end]);
  const [trails, setTrails] = useState<"off" | "on">("off");
  const [hover, setHover] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [ref, w] = useWidth<HTMLDivElement>();
  if (!map || map.points.length < 3) return null;

  const endP = periods[map.end];
  const pick = map.points.find((p) => p.iso2 === picked) ?? null;
  const toggle = (iso2: string) => setPicked((cur) => (cur === iso2 ? null : iso2));

  return (
    <section id="exports-market-map" className="border-b border-border px-4 pb-4 pt-4">
      <SectionHeader title={`Market map · every country read · ${cube.label}`}>
        The 12 months to {monthLabel(endP)} against the 12 before, for {map.points.length} countries. Above the dashed line a market grew faster than World; below it, slower. Click a
        dot or a name for its series.
      </SectionHeader>
      <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1">
        <Toggle<"off" | "on">
          label="Trails"
          value={trails}
          onChange={setTrails}
          options={[
            { key: "off", label: "Now" },
            { key: "on", label: "From a year ago", title: "A line from where each country stood a year earlier (its 12 months to then, against the 12 before) to where it stands now." },
          ]}
        />
      </div>
      {shift && <p className="mb-2 max-w-[120ch] text-label text-caution">Calendar-shifted, every point: {shift.shift.note.replace(/; read the .+ combined YoY\.$/, ".")}</p>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          <div ref={ref} className="relative w-full" style={{ height: w != null && w < 520 ? 380 : 460 }}>
            {w != null && w > 0 && (
              <Plot
                points={map.points}
                w={w}
                h={w < 520 ? 380 : 460}
                worldPct={worldPct}
                worldLetters={worldLetters.join(",")}
                trails={trails === "on"}
                hover={hover}
                picked={picked}
                setHover={setHover}
                onPick={toggle}
                endLabel={monthLabel(endP)}
              />
            )}
          </div>
          <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-micro text-text-faint">
            <span>
              <i aria-hidden className="mr-1 inline-block size-2.5 rounded-full bg-text align-middle opacity-85" />
              country
            </span>
            <span>
              <i aria-hidden className="mr-1 inline-block size-2.5 rounded-full border-[1.5px] border-text align-middle" />
              hub or route — where goods were declared to (Netherlands, Poland, Hong Kong, Singapore, UAE; Kazakhstan and Kyrgyzstan, routes into Russia)
            </span>
            {worldPct != null && (
              <span>
                dashed: World {formatPct(worldPct)}
                <Mark letters={worldLetters} entries={entries} />
              </span>
            )}
          </p>
          <p className="mt-1 max-w-[120ch] text-micro text-text-faint">
            Value on a log scale; growth on a ratio scale. {map.noRate.length > 0 && <>Off the plot, too small a year earlier for a steady rate (under $12mn a year): {map.noRate.join(", ")}. </>}
            {INSIDE_ROW}
          </p>
        </div>
        <Lists map={map} onPick={toggle} picked={picked} setHover={setHover} />
      </div>
      {pick && (
        <div className="mt-3 max-w-[1100px] rounded-lg border border-border bg-panel p-3">
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
            <b className="text-data font-semibold text-text">
              {pick.name} · {cube.label}
            </b>
            <button type="button" onClick={() => setPicked(null)} className="rounded border border-border px-2 py-0.5 text-label uppercase tracking-wider text-text-faint hover:text-text-dim">
              Close
            </button>
          </div>
          <p className="mb-1 text-label text-text-dim">{pointLine(pick, monthLabel(endP))}</p>
          <ExportsSeriesChart series={pick.series} periods={periods} view={view} measure="usd" label={`${pick.name}, ${cube.label}`} barsHeight={130} volume={false} />
        </div>
      )}
    </section>
  );
}

function pointLine(p: MapPoint, endLabel: string): string {
  const head = `12 months to ${endLabel}: ${formatUsd(p.value)}, ${formatPct(p.pct)} on ${formatUsd(p.prior)}`;
  const then = p.then ? ` · a year earlier: ${formatUsd(p.then.value)}, ${formatPct(p.then.pct)}` : "";
  const flag = p.flag === "hub" ? " · a hub: where goods were declared to, not where they are sold" : p.flag === "route" ? " · also a route into Russia" : "";
  return `${head}${then}${flag}`;
}

/* ── the plot ───────────────────────────────────────────────────────── */

const PADL = 50;
const PADR = 14;
const TOP = 12;
const BOTTOM = 34;

interface Placed {
  x: number;
  y: number;
  tx?: number;
  ty?: number;
}

function Plot({
  points,
  w,
  h,
  worldPct,
  worldLetters,
  trails,
  hover,
  picked,
  setHover,
  onPick,
  endLabel,
}: {
  points: MapPoint[];
  w: number;
  h: number;
  worldPct: number | null;
  /** The entries' letters World's YoY holds, beside its label in neutral ink ("" when none). */
  worldLetters: string;
  trails: boolean;
  hover: string | null;
  picked: string | null;
  setHover: (iso2: string | null) => void;
  onPick: (iso2: string) => void;
  endLabel: string;
}) {
  const plotW = Math.max(60, w - PADL - PADR);
  const plotH = h - TOP - BOTTOM;
  const vals = points.flatMap((p) => [p.value, ...(trails && p.then ? [p.then.value] : [])]);
  const gs = points.flatMap((p) => [growthScale(p.pct), ...(trails && p.then ? [growthScale(p.then.pct)] : [])]);
  const xLo = Math.log10(Math.min(...vals) / 1.4);
  const xHi = Math.log10(Math.max(...vals) * 1.5);
  const yLo = Math.max(-1.3, Math.min(-0.3, ...gs) - 0.15);
  const yHi = Math.min(2.4, Math.max(1, ...gs) + 0.15);
  const x = (v: number) => PADL + ((Math.log10(v) - xLo) / (xHi - xLo)) * plotW;
  const y = (pct: number) => TOP + (1 - (Math.min(yHi, Math.max(yLo, growthScale(pct))) - yLo) / (yHi - yLo)) * plotH;
  const mono = "var(--font-mono), monospace";

  const xTicks = valueTicks(10 ** xLo, 10 ** xHi);
  const xMinor = [3e6, 3e7, 3e8, 3e9].filter((t) => t >= 10 ** xLo && t <= 10 ** xHi);
  const yTicks = growthTicks(yLo, yHi);

  // Direct labels: the largest markets first, then the milestones and the
  // biggest movers; a label that would collide is left for the tooltip.
  const pos = new Map<string, Placed>(points.map((p) => [p.iso2, { x: x(p.value), y: y(p.pct) }]));
  const order = [
    ...points.slice(0, 16),
    ...points.filter((p) => p.value >= MILESTONE_USD && p.prior < MILESTONE_USD),
    ...[...points].sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct)).slice(0, 6),
  ];
  const boxes: { x0: number; y0: number; x1: number; y1: number }[] = points.map((p) => {
    const q = pos.get(p.iso2)!;
    return { x0: q.x - 4.5, y0: q.y - 4.5, x1: q.x + 4.5, y1: q.y + 4.5 };
  });
  const labels = new Map<string, { tx: number; ty: number; anchor: "start" | "end" | "middle" }>();
  const hit = (b: { x0: number; y0: number; x1: number; y1: number }) => boxes.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
  for (const p of order) {
    if (labels.has(p.iso2)) continue;
    const q = pos.get(p.iso2)!;
    const text = shortName(p);
    const tw = text.length * 6 + 2;
    const tries: { tx: number; ty: number; anchor: "start" | "end" | "middle"; b: { x0: number; y0: number; x1: number; y1: number } }[] = [
      { tx: q.x + 7, ty: q.y + 3.5, anchor: "start", b: { x0: q.x + 6, y0: q.y - 6, x1: q.x + 7 + tw, y1: q.y + 6 } },
      { tx: q.x - 7, ty: q.y + 3.5, anchor: "end", b: { x0: q.x - 7 - tw, y0: q.y - 6, x1: q.x - 6, y1: q.y + 6 } },
      { tx: q.x, ty: q.y - 8, anchor: "middle", b: { x0: q.x - tw / 2, y0: q.y - 18, x1: q.x + tw / 2, y1: q.y - 6 } },
      { tx: q.x, ty: q.y + 16, anchor: "middle", b: { x0: q.x - tw / 2, y0: q.y + 6, x1: q.x + tw / 2, y1: q.y + 18 } },
    ];
    const ok = tries.find((t) => t.b.x0 >= PADL && t.b.x1 <= PADL + plotW && t.b.y0 >= TOP - 2 && t.b.y1 <= TOP + plotH && !hit(t.b));
    if (!ok) continue;
    labels.set(p.iso2, { tx: ok.tx, ty: ok.ty, anchor: ok.anchor });
    boxes.push(ok.b);
  }

  const near = (mx: number, my: number): string | null => {
    let best: string | null = null;
    let bd = 22 * 22;
    for (const p of points) {
      const q = pos.get(p.iso2)!;
      const d = (q.x - mx) ** 2 + (q.y - my) ** 2;
      if (d < bd) {
        bd = d;
        best = p.iso2;
      }
    }
    return best;
  };
  const focus = hover ?? picked;
  const fp = focus ? points.find((p) => p.iso2 === focus) : undefined;
  const onKey = (e: React.KeyboardEvent) => {
    const i = focus ? points.findIndex((p) => p.iso2 === focus) : -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      setHover(points[Math.min(points.length - 1, i + 1)].iso2);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      setHover(points[Math.max(0, i - 1)].iso2);
    } else if (e.key === "Enter" && focus) {
      e.preventDefault();
      onPick(focus);
    }
  };

  return (
    <>
      <svg
        width={w}
        height={h}
        className="block outline-none focus-visible:ring-1 focus-visible:ring-accent-2/60"
        role="img"
        aria-label={`Market map: ${points.length} countries by their 12 months to ${endLabel} (across) and growth on the 12 months before (up). Arrow keys move between countries, largest first; Enter opens one.`}
        tabIndex={0}
        onKeyDown={onKey}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          setHover(near(e.clientX - r.left, e.clientY - r.top));
        }}
        onMouseLeave={() => setHover(null)}
        onClick={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const n = near(e.clientX - r.left, e.clientY - r.top);
          if (n) onPick(n);
        }}
      >
        {yTicks.map((t) => (
          <g key={`y${t}`}>
            {t === 0 ? (
              <line x1={PADL} x2={PADL + plotW} y1={y(t)} y2={y(t)} className="stroke-border-strong" strokeWidth={1} />
            ) : (
              <line x1={PADL} x2={PADL + plotW} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" strokeWidth={1} />
            )}
            <text x={PADL - 6} y={y(t) + 3.5} fontSize={10} textAnchor="end" className="fill-text-faint" fontFamily={mono}>
              {t === 0 ? "0%" : formatPct(t, 0)}
            </text>
          </g>
        ))}
        {[...xTicks, ...xMinor].map((t) => (
          <g key={`x${t}`}>
            <line x1={x(t)} x2={x(t)} y1={TOP} y2={TOP + plotH} stroke="var(--chart-grid)" strokeWidth={1} strokeDasharray={xTicks.includes(t) ? undefined : "2 3"} />
            <text x={x(t)} y={TOP + plotH + 14} fontSize={10} textAnchor="middle" className="fill-text-faint" fontFamily={mono}>
              {formatTick(t, "usd")}
            </text>
          </g>
        ))}
        <text x={PADL + plotW} y={h - 4} fontSize={10} textAnchor="end" className="fill-text-faint">
          12 months to {endLabel}, FOB USD →
        </text>
        {worldPct != null && (
          <g>
            <line x1={PADL} x2={PADL + plotW} y1={y(worldPct)} y2={y(worldPct)} className="stroke-text-dim" strokeWidth={1} strokeDasharray="5 4" />
            <text x={PADL + 4} y={y(worldPct) - 4} fontSize={10} className="fill-text-dim" fontFamily={mono}>
              World {formatPct(worldPct)}
              {worldLetters && (
                <tspan dy={-4} fontSize={8} fontWeight={600} className="fill-text-dim">
                  {worldLetters}
                </tspan>
              )}
            </text>
          </g>
        )}
        {points.map((p) => {
          if (!p.then || !(trails || p.iso2 === focus)) return null;
          const q = pos.get(p.iso2)!;
          const tx = x(p.then.value);
          const ty = y(p.then.pct);
          const strong = p.iso2 === focus;
          return (
            <g key={`t${p.iso2}`} className="pointer-events-none">
              <line x1={tx} y1={ty} x2={q.x} y2={q.y} className={strong ? "stroke-text" : "stroke-text-dim"} strokeOpacity={strong ? 0.8 : 0.9} strokeWidth={strong ? 1.5 : 1} />
              <circle cx={tx} cy={ty} r={2.5} className={strong ? "fill-text" : "fill-text-dim"} fillOpacity={strong ? 0.8 : 0.9} />
            </g>
          );
        })}
        {points.map((p) => {
          const q = pos.get(p.iso2)!;
          const hollow = p.flag != null;
          const strong = p.iso2 === focus;
          return (
            <circle
              key={p.iso2}
              cx={q.x}
              cy={q.y}
              r={strong ? 6 : 4.5}
              className={`${hollow ? "fill-panel stroke-text" : "fill-text stroke-panel"} ${p.iso2 === picked ? "stroke-accent-2" : ""}`}
              fillOpacity={hollow ? 1 : 0.85}
              strokeWidth={hollow || p.iso2 === picked ? 2 : 1.5}
            />
          );
        })}
        {points.map((p) => {
          const l = labels.get(p.iso2);
          if (!l) return null;
          return (
            <text key={`l${p.iso2}`} x={l.tx} y={l.ty} fontSize={10} textAnchor={l.anchor} className={p.iso2 === focus ? "fill-text font-semibold" : "fill-text-dim"} pointerEvents="none">
              {shortName(p)}
            </text>
          );
        })}
      </svg>
      {fp && (
        <div
          className="pointer-events-none absolute z-10 max-w-[260px] rounded border border-border-strong bg-panel px-2 py-1.5 text-micro leading-snug text-text-dim shadow-lg"
          style={{
            left: Math.min(w - 262, Math.max(0, pos.get(fp.iso2)!.x + 10)),
            top: Math.max(0, pos.get(fp.iso2)!.y - (pos.get(fp.iso2)!.y > h / 2 ? 86 : -12)),
          }}
        >
          <b className="block text-label font-semibold text-text">{fp.name}</b>
          {fp.group && <span className="block text-text-faint">{fp.group}</span>}
          <span className="num block">
            12 months: <span className="text-text">{formatUsd(fp.value)}</span> <DeltaText d={{ pct: fp.pct, why: null }} />
          </span>
          <span className="num block">
            change: {fp.gain >= 0 ? "+" : "−"}
            {formatUsd(Math.abs(fp.gain))}
          </span>
          {fp.then && (
            <span className="num block text-text-faint">
              a year earlier: {formatUsd(fp.then.value)}, {formatPct(fp.then.pct)}
            </span>
          )}
          {fp.flag && <span className="block text-text-faint">{fp.flag === "hub" ? "hub — declared to, not sold in" : "route into Russia too"}</span>}
        </div>
      )}
    </>
  );
}

/* ── the lists ──────────────────────────────────────────────────────── */

function Lists({ map, onPick, picked, setHover }: { map: NonNullable<ReturnType<typeof marketMap>>; onPick: (iso2: string) => void; picked: string | null; setHover: (iso2: string | null) => void }) {
  const max = Math.max(1, ...map.added.map((p) => p.gain), ...map.lost.map((p) => -p.gain));
  const item = (p: MapPoint, right: React.ReactNode, bar?: { gain: number }) => (
    <li key={p.iso2}>
      <button
        type="button"
        onClick={() => onPick(p.iso2)}
        onMouseEnter={() => setHover(p.iso2)}
        onMouseLeave={() => setHover(null)}
        onFocus={() => setHover(p.iso2)}
        onBlur={() => setHover(null)}
        aria-pressed={picked === p.iso2}
        className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 rounded px-1 py-0.5 text-left hover:bg-panel-2/70 ${picked === p.iso2 ? "outline outline-1 outline-accent-2" : ""}`}
      >
        <span className="truncate text-text-dim">
          {p.name}
          {p.flag && <span className="ml-1 text-micro uppercase tracking-wider text-text-faint">{p.flag}</span>}
        </span>
        <span className="num text-right text-text">{right}</span>
        {bar && (
          <span aria-hidden className="col-span-2 mt-0.5 block h-1 w-full rounded-full bg-panel-2">
            <span className={`block h-1 rounded-full ${bar.gain >= 0 ? MOVEMENT_TONE.up.swatch : MOVEMENT_TONE.down.swatch} opacity-70`} style={{ width: `${(Math.abs(bar.gain) / max) * 100}%` }} />
          </span>
        )}
      </button>
    </li>
  );
  const signed = (v: number) => `${v >= 0 ? "+" : "−"}${formatUsd(Math.abs(v))}`;
  return (
    <div className="min-w-0 space-y-3 text-label">
      <div>
        <h4 className="mb-1 text-micro font-semibold uppercase tracking-wider text-text-faint">Added most · 12 months</h4>
        <ol className="space-y-0.5">{map.added.map((p) => item(p, signed(p.gain), { gain: p.gain }))}</ol>
      </div>
      {map.lost.length > 0 && (
        <div>
          <h4 className="mb-1 text-micro font-semibold uppercase tracking-wider text-text-faint">Lost most</h4>
          <ol className="space-y-0.5">{map.lost.map((p) => item(p, signed(p.gain), { gain: p.gain }))}</ol>
        </div>
      )}
      {map.crossed.length > 0 && (
        <div>
          <h4 className="mb-1 text-micro font-semibold uppercase tracking-wider text-text-faint">Crossed $100mn a year</h4>
          <p className="mb-1 text-micro text-text-faint">Under $100mn in the 12 months to a year earlier; over it now.</p>
          <ol className="space-y-0.5">
            {map.crossed.map((p) =>
              item(
                p,
                <>
                  {formatUsd(p.prior)} → {formatUsd(p.value)}
                </>,
              ),
            )}
          </ol>
        </div>
      )}
    </div>
  );
}
