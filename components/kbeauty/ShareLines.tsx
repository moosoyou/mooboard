"use client";

import { centredLabels, niceTicks, spreadLabels } from "@/lib/kbeauty/tradeView";

/**
 * Two shares of World on ONE axis, told apart by weight — the leader-of-two
 * idiom of the Exports tab (the United States against China): `a` in the text
 * colour, `b` dimmer, both 2px, each labelled at its end with its latest
 * value, the index the order last flipped marked with a hairline, the focused
 * index with another. No hue: this board spends hue on meaning only.
 *
 * One primitive for both grains. The Monthly view draws trailing-twelve-month
 * shares month by month (ExportsMixShift); the long run draws calendar-year
 * shares year by year (ExportsLongRun). The x axis is just indices: the
 * caller says which index carries a tick label (`tickAt`) and what the end is
 * called (`endTick`), and labels closer than 34px to the last one drawn are
 * skipped, so neither grain crowds a phone.
 *
 * `tickAnchor` says where a label sits on its index. "start" (the Monthly
 * view): a January's year starts at January and reads across the months it
 * names. "middle" (the long run): a year is one point, so its label is
 * centred under it — started there, "2004" would read as 2005. The first is
 * held clear of the y-axis labels; the newest is centred on its point too,
 * half its width into the right gutter, whose end labels sit above the tick
 * row, never on it. Labels are kept from the newest back, each at least 10px
 * clear of the next, so the newest is always labelled
 * (tradeView.centredLabels).
 *
 * `marks` letters a point on one of the lines — the long run's lettered
 * single-month entries — in a neutral ink above it.
 */

export const SHARE_LINES_H = 180;
const TOP = 12;
const BOTTOM = 20;
const PADL = 40;
/** Room for the end labels: full names on a wide card, short ones on a phone. */
const PADR_WIDE = 118;
const PADR_NARROW = 64;
const NARROW = 480;
/** Half a tick label's width: about 6px a character in 10px mono. */
const halfWidth = (t: string) => t.length * 3;

const pctText = (x: number | null | undefined, digits = 1) => (x == null ? "—" : `${(x * 100).toFixed(digits)}%`);

function lastIndex(xs: (number | null)[]): number {
  for (let i = xs.length - 1; i >= 0; i--) if (xs[i] != null) return i;
  return -1;
}

export interface ShareLinesProps {
  a: (number | null)[];
  b: (number | null)[];
  first: number;
  end: number;
  w: number;
  at: number;
  flipAt: number | null;
  aLabel: string;
  bLabel: string;
  /** The end labels on a narrow card. */
  aShort: string;
  bShort: string;
  /** The tick label at index i, or null for none. */
  tickAt: (i: number) => string | null;
  /** The end's own label, drawn when there is room after the last tick. */
  endTick: string;
  /** Where a tick label sits on its index: from it ("start", the default) or centred under it. */
  tickAnchor?: "start" | "middle";
  ariaLabel: string;
  setHover: (i: number | null) => void;
  marks?: { i: number; on: "a" | "b"; letter: string; title?: string }[];
}

export function ShareLines({ a, b, first, end, w, at, flipAt, aLabel, bLabel, aShort, bShort, tickAt, endTick, tickAnchor = "start", ariaLabel, setHover, marks = [] }: ShareLinesProps) {
  const H = SHARE_LINES_H;
  const narrow = w < NARROW;
  const plotW = Math.max(40, w - PADL - (narrow ? PADR_NARROW : PADR_WIDE));
  const plotH = H - TOP - BOTTOM;
  const span = Math.max(1, end - first);
  const x = (i: number) => PADL + ((i - first) / span) * plotW;
  const ticks = niceTicks(Math.max(0.05, ...[...a, ...b].map((v) => v ?? 0)));
  const yMax = ticks[ticks.length - 1];
  const y = (v: number) => TOP + plotH * (1 - v / yMax);
  const mono = "var(--font-mono), monospace";
  const path = (s: (number | null)[]) => {
    let d = "";
    let pen = false;
    for (let i = first; i <= end; i++) {
      const v = s[i];
      if (v == null) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  const ends = [
    { key: "a", i: lastIndex(a), v: a[lastIndex(a)], text: narrow ? aShort : aLabel, strong: true },
    { key: "b", i: lastIndex(b), v: b[lastIndex(b)], text: narrow ? bShort : bLabel, strong: false },
  ].filter((e) => e.i >= 0 && e.v != null);
  const ly = spreadLabels(ends.map((e) => y(e.v!)), 12, TOP + 4, TOP + plotH);
  // The tick labels at their x, and whether the end's own label is drawn.
  const labels: { i: number; text: string; at: number }[] = [];
  let showEnd: boolean;
  if (tickAnchor === "middle") {
    // The end's own label, when its index has no tick, is centred like any other: it is the newest.
    showEnd = false;
    const ticks = Array.from({ length: end - first + 1 }, (_, k) => first + k).flatMap((i) => {
      const text = tickAt(i) ?? (i === end && endTick !== "" ? endTick : null);
      return text == null ? [] : [{ i, text, x: x(i), half: halfWidth(text) }];
    });
    labels.push(...centredLabels(ticks, PADL, w, 10));
  } else {
    let lastX = -Infinity;
    for (let i = first; i <= end; i++) {
      const t = tickAt(i);
      if (t == null || x(i) - lastX < 34) continue;
      labels.push({ i, text: t, at: x(i) });
      lastX = x(i);
    }
    showEnd = x(end) - lastX > 40;
  }
  const step = plotW / span;

  return (
    <svg width={w} height={H} className="block overflow-visible" role="img" aria-label={ariaLabel} onMouseLeave={() => setHover(null)}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PADL} x2={PADL + plotW} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" strokeWidth={1} />
          <text x={PADL - 6} y={y(t) + 3.5} fontSize={10} textAnchor="end" className="fill-text-faint" fontFamily={mono}>
            {Math.round(t * 100)}%
          </text>
        </g>
      ))}
      {flipAt != null && flipAt >= first && <line x1={x(flipAt)} x2={x(flipAt)} y1={TOP} y2={TOP + plotH} className="stroke-faint-mark" strokeWidth={1} />}
      <line x1={x(at)} x2={x(at)} y1={TOP} y2={TOP + plotH} className="stroke-border-strong" strokeWidth={1} />
      <path d={path(b)} fill="none" className="stroke-text-dim" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <path d={path(a)} fill="none" className="stroke-text" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {marks.map((m) => {
        const v = (m.on === "a" ? a : b)[m.i];
        if (v == null || m.i < first || m.i > end) return null;
        return (
          <text key={`${m.on}${m.letter}`} x={x(m.i)} y={y(v) - 7} fontSize={9} fontWeight={700} textAnchor="middle" className="fill-text-dim" fontFamily={mono}>
            {m.title && <title>{m.title}</title>}
            {m.letter}
          </text>
        );
      })}
      {ends.map((e, k) => (
        <g key={e.key}>
          <circle cx={x(e.i)} cy={y(e.v!)} r={4} className={`${e.strong ? "fill-text" : "fill-text-dim"} stroke-panel`} strokeWidth={2} />
          <text x={x(e.i) + 8} y={ly[k] + 3.5} fontSize={10} fontWeight={e.strong ? 700 : 400} className={e.strong ? "fill-text" : "fill-text-dim"} fontFamily={mono}>
            {e.text} {pctText(e.v, 1)}
          </text>
        </g>
      ))}
      {labels.map((l) => (
        <text key={l.i} x={l.at} y={H - 5} fontSize={10} textAnchor={tickAnchor} className="fill-text-faint" fontFamily={mono}>
          {l.text}
        </text>
      ))}
      <text x={x(end)} y={H - 5} fontSize={10} textAnchor="end" className="fill-text-faint" fontFamily={mono}>
        {showEnd ? endTick : ""}
      </text>
      {Array.from({ length: end - first + 1 }, (_, k) => first + k).map((i) => (
        <rect key={i} x={x(i) - step / 2} y={TOP} width={Math.max(1, step)} height={plotH} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
      ))}
    </svg>
  );
}
