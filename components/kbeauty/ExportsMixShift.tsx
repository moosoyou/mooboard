"use client";

import { useMemo, useState } from "react";
import { mixShift, shareAt, type BasisCube, type CellSeries, type DestinationInfo } from "@/lib/kbeauty/trade";
import { formatPp } from "@/lib/kbeauty/tradeFormat";
import { monthLabel, periodMonth, periodYear, shortMonth, type Period } from "@/lib/kbeauty/tradePeriods";
import type { SeriesKey } from "@/lib/kbeauty/tradeRegions";
import { coverageText, crossover, lastIndex, ppMovement, shareWithheld } from "@/lib/kbeauty/tradeView";
import { movementText } from "@/lib/kbeauty/signal";
import { Swatch, useWidth } from "./ExportsBits";
import { SHARE_LINES_H, ShareLines } from "./ShareLines";

/**
 * Mix shift — each destination's share of World exports, trailing twelve
 * months, so one lumpy month does not read as a shift.
 *
 * The headline is the United States against China: the two largest
 * destinations, and the order between them is the story of the last five
 * years. It is drawn as two lines on one axis, told apart by weight and
 * labelled at their ends, with the month the order last flipped marked. The
 * other destinations are small multiples, each from zero on its own scale.
 *
 * NOT A STACKED AREA. A stack needs a hue per destination (this board spends
 * hue only on meaning), and every band but the bottom one floats on the bands
 * under it, so a middle destination's change cannot be read at all.
 */

const H = SHARE_LINES_H;
const T12M = 12;

const pctText = (x: number | null | undefined, digits = 1) => (x == null ? "—" : `${(x * 100).toFixed(digits)}%`);

export function ExportsMixShift({ cube, periods, destinations }: { cube: BasisCube; periods: Period[]; destinations: DestinationInfo[] }) {
  const mix = useMemo(() => new Map(mixShift(cube, periods, "total", T12M).map((m) => [m.key, m.share])), [cube, periods]);
  const label = (k: SeriesKey) => destinations.find((d) => d.key === k)?.label ?? k;
  const us = mix.get("US") ?? [];
  const cn = mix.get("CN") ?? [];
  const others = destinations.filter((d) => d.key !== "WORLD" && d.key !== "US" && d.key !== "CN");

  if (lastIndex(us) < 0 && lastIndex(cn) < 0) {
    return <p className="text-data text-text-dim">Shares need twelve complete months of World and the destination — not on the axis yet.</p>;
  }

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)]">
      <Headline
        us={us}
        cn={cn}
        periods={periods}
        usLabel={label("US")}
        cnLabel={label("CN")}
        usSeries={cube.series.US?.total}
        cnSeries={cube.series.CN?.total}
        world={cube.series.WORLD.total}
      />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {others.map((d) => (
          <Multiple key={d.key} dest={d} share={mix.get(d.key) ?? []} cube={cube} periods={periods} />
        ))}
      </div>
    </div>
  );
}

/**
 * Why one side of the headline has no share at index `i`, in words — or null.
 * A withheld share used to print as a bare "—", which reads as "no exports";
 * an unread member is a caution and says so.
 */
function withheldText(s: CellSeries | undefined, world: CellSeries | undefined, i: number): string | null {
  if (!s || !world || i < 0) return null;
  const w = shareWithheld(s, world, i, T12M);
  if (!w) return null;
  return w.who === "world" ? `withheld · World ${coverageText(w.missing)}` : `withheld · ${coverageText(w.missing)}`;
}

function Headline({
  us,
  cn,
  periods,
  usLabel,
  cnLabel,
  usSeries,
  cnSeries,
  world,
}: {
  us: (number | null)[];
  cn: (number | null)[];
  periods: Period[];
  usLabel: string;
  cnLabel: string;
  usSeries?: CellSeries;
  cnSeries?: CellSeries;
  world?: CellSeries;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const flip = crossover(us, cn);
  const first = Math.max(0, Math.min(...[us, cn].map((s) => s.findIndex((v) => v != null)).filter((i) => i >= 0)));
  const end = Math.max(lastIndex(us), lastIndex(cn));
  const at = hover ?? end;
  const lead = flip ? (flip.aAhead ? `${usLabel} passed ${cnLabel}` : `${cnLabel} passed ${usLabel}`) : null;
  const usNow = us[end];
  const cnNow = cn[end];
  const ahead = usNow != null && cnNow != null ? (usNow > cnNow ? usLabel : cnLabel) : null;
  const usWhy = us[at] == null ? withheldText(usSeries, world, at) : null;
  const cnWhy = cn[at] == null ? withheldText(cnSeries, world, at) : null;
  // The axis's newest month withheld for BOTH: the lines stop a month early,
  // and the card must say why rather than quietly heading an older month.
  const last = periods.length - 1;
  const lastWhy =
    end >= 0 && end < last
      ? [
          [usLabel, withheldText(usSeries, world, last)],
          [cnLabel, withheldText(cnSeries, world, last)],
        ]
          .filter(([, why]) => why)
          .map(([who, why]) => `${who} ${why!.replace(/^withheld · /, "")}`)
      : [];

  return (
    <div className="min-w-0 rounded-lg border border-border bg-panel p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <b className="text-data font-semibold text-text">
          {usLabel} vs {cnLabel}
        </b>
        <span className="text-label text-text-faint">
          {flip ? (
            <>
              {lead} in <b className="font-semibold text-text-dim">{monthLabel(periods[flip.index])}</b> (trailing 12 months)
            </>
          ) : ahead ? (
            `${ahead} ahead throughout the window`
          ) : null}
        </span>
      </div>
      <p className="num mt-1 flex min-h-[1.4em] flex-wrap gap-x-3 text-label" aria-live="polite">
        <b className="font-semibold text-text">{periods[at] ? `12 months to ${monthLabel(periods[at])}` : ""}</b>
        <span className="text-text">
          <span className="text-text-faint">{usLabel}</span> {usWhy ? <span className="text-caution">{usWhy}</span> : pctText(us[at])}
        </span>
        <span className="text-text-dim">
          <span className="text-text-faint">{cnLabel}</span> {cnWhy ? <span className="text-caution">{cnWhy}</span> : pctText(cn[at])}
        </span>
      </p>
      {lastWhy.length > 0 && (
        <p className="text-micro text-caution">
          {shortMonth(periods[last])} withheld — {lastWhy.join(", ")}; shares to {shortMonth(periods[end])}
        </p>
      )}
      <div ref={ref} className="mt-1 w-full" style={{ height: H }}>
        {w != null && w > 0 && end >= first && (
          <ShareLines
            a={us}
            b={cn}
            first={first}
            end={end}
            w={w}
            at={at}
            flipAt={flip?.index ?? null}
            aLabel={usLabel}
            bLabel={cnLabel}
            aShort="US"
            bShort="CN"
            tickAt={(i) => (periodMonth(periods[i]) === 1 ? String(periodYear(periods[i])) : null)}
            endTick={shortMonth(periods[end])}
            ariaLabel={`${usLabel} and ${cnLabel} share of World exports, trailing twelve months`}
            setHover={setHover}
          />
        )}
      </div>
      <p className="mt-1 flex flex-wrap gap-x-4 text-micro text-text-faint">
        <span>
          <Swatch kind="line" className="bg-text" />
          {usLabel}
        </span>
        <span>
          <Swatch kind="line" className="bg-text-dim" />
          {cnLabel}
        </span>
        <span>share of World exports by value, trailing 12 months</span>
      </p>
    </div>
  );
}

function Multiple({ dest, share, cube, periods }: { dest: DestinationInfo; share: (number | null)[]; cube: BasisCube; periods: Period[] }) {
  const li = lastIndex(share);
  const end = periods.length - 1;
  const s = cube.series[dest.key]?.total;
  const world = cube.series.WORLD.total;
  const pp = li >= 0 && s && world ? shareAt(s, world, li, T12M).pp : null;
  const first = share.findIndex((v) => v != null);
  const max = Math.max(0, ...share.map((v) => v ?? 0));
  const top = max > 0 ? max * 1.1 : 1;
  const W = 160;
  const HH = 44;
  let d = "";
  let pen = false;
  if (first >= 0) {
    const span = Math.max(1, end - first);
    share.forEach((v, i) => {
      if (i < first || v == null) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${(((i - first) / span) * W).toFixed(1)},${(HH - (v / top) * HH).toFixed(1)}`;
      pen = true;
    });
  }
  const withheldEnd = li >= 0 && li < end;
  const cov = s?.missing?.[end];
  const tip = [dest.note, dest.members.length > 1 ? `${dest.members.length} countries: ${dest.members.map((m) => m.name).join(", ")}` : ""].filter(Boolean).join("\n\n");

  return (
    <div className="min-w-0 rounded-lg border border-border bg-panel p-2.5" title={tip || undefined}>
      <div className="flex items-baseline justify-between gap-2">
        <b className="truncate text-label font-semibold text-text-dim">{dest.label}</b>
        <span className="num text-data font-semibold text-text">{li >= 0 ? pctText(share[li]) : "—"}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${HH}`} preserveAspectRatio="none" className="mt-1 block h-11 w-full" aria-hidden>
        <line x1={0} x2={W} y1={HH - 0.5} y2={HH - 0.5} className="stroke-border" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {d && <path d={d} fill="none" className="stroke-text-dim" strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />}
      </svg>
      <div className="num mt-1 flex items-baseline justify-between gap-2 whitespace-nowrap text-micro text-text-faint">
        <span className={movementText(ppMovement(pp))} title="Change in share against the twelve months to the same month a year earlier">
          {pp == null ? "—" : `${formatPp(pp)} YoY`}
        </span>
        <span title="This panel's vertical scale">0–{pctText(top, 0)}</span>
      </div>
      {withheldEnd && (
        <p className="mt-0.5 text-micro text-caution">
          {shortMonth(periods[end])} withheld{cov ? ` · ${coverageText(cov)}` : ""} — share to {shortMonth(periods[li])}
        </p>
      )}
    </div>
  );
}
