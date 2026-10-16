"use client";

import { useMemo, useState } from "react";
import { mixShift, shareAt, type BasisCube, type DestinationInfo } from "@/lib/kbeauty/trade";
import { formatPp } from "@/lib/kbeauty/tradeFormat";
import { monthLabel, periodMonth, periodYear, shortMonth, type Period } from "@/lib/kbeauty/tradePeriods";
import { entriesOn, windowLetters, type EntryMark } from "@/lib/kbeauty/tradeNotes";
import type { SeriesKey } from "@/lib/kbeauty/tradeRegions";
import { crossover, lastIndex, ppMovement } from "@/lib/kbeauty/tradeView";
import { movementText } from "@/lib/kbeauty/signal";
import { SectionHeader, Swatch, useWidth } from "./ExportsBits";
import { SHARE_LINES_H, ShareLines } from "./ShareLines";
import { Mark } from "./EntryMarks";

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
 * A share needs twelve complete months of World and the destination; a month
 * without one is a gap in the line, and a section with no share at all is
 * left out.
 *
 * NOT A STACKED AREA. A stack needs a hue per destination (this board spends
 * hue only on meaning), and every band but the bottom one floats on the bands
 * under it, so a middle destination's change cannot be read at all.
 *
 * A lettered entry (`entries`) moves every share whose 12 months hold it,
 * through World, and every change in share against such a share: one line
 * under the header says so, once, instead of a letter on every card; only a
 * destination that itself holds it (Rest of world) is lettered, on its share
 * and its change.
 */

const H = SHARE_LINES_H;
const T12M = 12;

const pctText = (x: number | null | undefined, digits = 1) => (x == null ? "" : `${(x * 100).toFixed(digits)}%`);

export function ExportsMixShift({ cube, periods, destinations, entries }: { cube: BasisCube; periods: Period[]; destinations: DestinationInfo[]; entries: readonly EntryMark[] }) {
  const mix = useMemo(() => new Map(mixShift(cube, periods, "total", T12M).map((m) => [m.key, m.share])), [cube, periods]);
  const label = (k: SeriesKey) => destinations.find((d) => d.key === k)?.label ?? k;
  const us = mix.get("US") ?? [];
  const cn = mix.get("CN") ?? [];
  const others = destinations.filter((d) => d.key !== "WORLD" && d.key !== "US" && d.key !== "CN" && lastIndex(mix.get(d.key) ?? []) >= 0);

  if (lastIndex(us) < 0 && lastIndex(cn) < 0) return null;
  // The entries in World's total on the axis: each moves the shares of the 12-month windows that hold it.
  const inWorld = entriesOn(entries, cube.key, "total", "WORLD").filter((e) => periods.includes(e.period));

  return (
    <section className="border-b border-border px-4 pb-4 pt-4">
      <SectionHeader title={`Mix shift · share of World · ${cube.label}`}>
        Trailing-12-month share of World exports by value. Small multiples each start at zero on their own scale; the change is against the twelve months a year earlier.
      </SectionHeader>
      {inWorld.map((e) => (
        <p key={e.id} className="-mt-2 mb-3 max-w-[120ch] text-label text-text-faint">
          Every share, and every change in share, over 12 months that include {monthLabel(e.period)} is of a World total that holds <b className="font-semibold text-text-dim">{e.letter}</b>, listed at the top of the tab.
        </p>
      ))}
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)]">
        <Headline us={us} cn={cn} periods={periods} usLabel={label("US")} cnLabel={label("CN")} />
        {others.length > 0 && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {others.map((d, i) => (
              <Multiple
                key={d.key}
                dest={d}
                share={mix.get(d.key) ?? []}
                cube={cube}
                periods={periods}
                entries={entriesOn(entries, cube.key, "total", d.key)}
                // The last card, alone on its row of three (sm to lg), spans it rather than leaving two empty cells — as the long run's destination mix does.
                className={i === others.length - 1 && others.length % 3 === 1 ? "sm:col-span-3 lg:col-span-1" : ""}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function Headline({ us, cn, periods, usLabel, cnLabel }: { us: (number | null)[]; cn: (number | null)[]; periods: Period[]; usLabel: string; cnLabel: string }) {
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
        {us[at] != null && (
          <span className="text-text">
            <span className="text-text-faint">{usLabel}</span> {pctText(us[at])}
          </span>
        )}
        {cn[at] != null && (
          <span className="text-text-dim">
            <span className="text-text-faint">{cnLabel}</span> {pctText(cn[at])}
          </span>
        )}
      </p>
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

/**
 * One destination's small multiple. Its title wraps, never cut to "Russia &
 * Central A…" (a phone has no hover to read the rest): the card takes three
 * rows of its grid (subgrid), so a two-line title lowers every chart in that
 * row alike — as the long run's YearSpark does.
 */
function Multiple({
  dest,
  share,
  cube,
  periods,
  entries,
  className = "",
}: {
  dest: DestinationInfo;
  share: (number | null)[];
  cube: BasisCube;
  periods: Period[];
  entries: EntryMark[];
  /** Extra grid classes, e.g. a span for a card alone on its row. */
  className?: string;
}) {
  const li = lastIndex(share);
  const end = periods.length - 1;
  const s = cube.series[dest.key]?.total;
  const world = cube.series.WORLD.total;
  const pp = li >= 0 && s && world ? shareAt(s, world, li, T12M).pp : null;
  // Letters only where the destination itself holds an entry: its share's window; its change's, and the year-earlier one.
  const shareLetters = li >= 0 ? windowLetters(entries, periods[li], T12M) : [];
  const ppLetters = li >= 0 ? windowLetters(entries, periods[li], T12M, 12) : [];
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
  const tip = [dest.note, dest.members.length > 1 ? `${dest.members.length} countries: ${dest.members.map((m) => m.name).join(", ")}` : ""].filter(Boolean).join("\n\n");

  return (
    <div className={`row-span-3 grid min-w-0 grid-rows-subgrid gap-y-1 rounded-lg border border-border bg-panel p-2.5 ${className}`} title={tip || undefined}>
      <div className="flex items-baseline justify-between gap-2">
        <b className="min-w-0 text-label font-semibold text-text-dim [overflow-wrap:anywhere]">{dest.label}</b>
        <span className="num whitespace-nowrap text-data font-semibold text-text">
          {li === end ? pctText(share[li]) : ""}
          {li === end && <Mark letters={shareLetters} entries={entries} />}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${HH}`} preserveAspectRatio="none" className="block h-11 w-full" aria-hidden>
        <line x1={0} x2={W} y1={HH - 0.5} y2={HH - 0.5} className="stroke-border" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {d && <path d={d} fill="none" className="stroke-text-dim" strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />}
      </svg>
      <div className="num flex items-baseline justify-between gap-2 whitespace-nowrap text-micro text-text-faint">
        <span className={movementText(ppMovement(pp))} title="Change in share against the twelve months to the same month a year earlier">
          {pp == null || li !== end ? "" : `${formatPp(pp)} YoY`}
          {pp != null && li === end && <Mark letters={ppLetters} entries={entries} />}
        </span>
        <span title="This panel's vertical scale">0–{pctText(top, 0)}</span>
      </div>
    </div>
  );
}
