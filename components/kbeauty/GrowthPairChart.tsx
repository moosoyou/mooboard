"use client";

import { useId, useMemo, useState } from "react";
import type { CompanyHistoryFold, HistoryLineFold } from "@/lib/kbeauty/companyHistoryFold";
import {
  SMALL_BASE_LEGEND,
  TRAILING_PREFIX,
  chartLabel,
  chartModel,
  exportsLegend,
  pct,
  readout,
  runningText,
  sharePct,
  shareShown,
  type ChartModel,
  type HistoryMeasure,
} from "@/lib/kbeauty/companyHistoryView";
import { MOVEMENT_TONE, UNREAD_HATCH, moveText } from "@/lib/kbeauty/signal";
import { HatchPattern, Swatch, useWidth } from "./ExportsBits";

/**
 * One company line against its export market, quarter by quarter: the
 * company's USD rate (solid, text colour) and Korea's exports to the regions
 * the line maps to (dashed, faint) on one % axis with a zero line; under it
 * a lane of neutral event letters, the difference in pp (green/red), and the
 * line's share of revenue by fiscal year — all on ONE x-scale.
 *
 * WHAT IS NEVER DRAWN. A quarter that is not like-for-like is a gap in both
 * lines, never joined across and never a hollow point (its as-filed rate is
 * in the table), so an acquisition's spike cannot set the scale; it gets an
 * amber tick on the zero line, as the Exports chart marks a definition
 * break. A quarter withheld only for its small year-earlier base is a gap
 * with a NEUTRAL tick: no rate, but not a break. A rate beyond ±150% is
 * drawn at the edge with its number. Rules and words:
 * lib/kbeauty/companyHistoryView.ts.
 *
 * The readout above shows the hovered (tapped, arrow-keyed) quarter, and the
 * newest one otherwise; every value is also in "Show the numbers".
 */

const TOP = 16;
const LANE = 14;
const GAP = 6;
const DIFF = 56;
const SHARE = 24;
const AXIS = 16;
const PADL = 44;
const PADR = 14;
const mono = "var(--font-mono), monospace";

export function GrowthPairChart({
  fold,
  line,
  measure,
  domain,
}: {
  fold: CompanyHistoryFold;
  line: HistoryLineFold;
  measure: HistoryMeasure;
  domain: string[];
}) {
  const model = useMemo(() => chartModel(line, measure, domain), [line, measure, domain]);
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const uid = useId().replace(/:/g, "");
  const phone = w != null && w < 480;
  const MAIN = phone ? 150 : 168;
  const withShare = shareShown(line);
  const H = TOP + MAIN + LANE + GAP + DIFF + (withShare ? GAP + SHARE : 0) + AXIS;

  // The newest quarter the company has filed (the running quarter is one hover away, and in the legend).
  const latest = useMemo(() => {
    for (let k = model.slots.length - 1; k >= 0; k--) if (model.slots[k].point) return k;
    return model.slots.length - 1;
  }, [model]);
  const focus = hover != null && hover < model.slots.length ? hover : latest;

  return (
    <div className="min-w-0">
      <Readout fold={fold} line={line} model={model} k={focus} measure={measure} hovered={hover != null} />
      <div ref={ref} className="mt-1.5 w-full" style={{ height: H }}>
        {w != null && w > 0 && model.slots.length > 0 && (
          <Plot
            fold={fold}
            line={line}
            model={model}
            measure={measure}
            w={w}
            H={H}
            MAIN={MAIN}
            withShare={withShare}
            focus={focus}
            hover={hover}
            setHover={setHover}
            uid={uid}
          />
        )}
      </div>
      <Legend line={line} model={model} withShare={withShare} />
    </div>
  );
}

function Plot({
  fold,
  line,
  model,
  measure,
  w,
  H,
  MAIN,
  withShare,
  focus,
  hover,
  setHover,
  uid,
}: {
  fold: CompanyHistoryFold;
  line: HistoryLineFold;
  model: ChartModel;
  measure: HistoryMeasure;
  w: number;
  H: number;
  MAIN: number;
  withShare: boolean;
  focus: number;
  hover: number | null;
  setHover: (k: number | null) => void;
  uid: string;
}) {
  const { slots, y: Y } = model;
  const n = slots.length;
  const plotW = Math.max(40, w - PADL - PADR);
  const band = plotW / n;
  const left = (k: number) => PADL + k * band;
  const cx = (k: number) => PADL + (k + 0.5) * band;
  const clip = (v: number) => Math.max(Y.lo, Math.min(Y.hi, v));
  const y = (v: number) => TOP + (MAIN * (Y.hi - clip(v))) / (Y.hi - Y.lo || 1);
  const y0 = y(0);
  const laneY = TOP + MAIN + LANE - 3;
  const dTop = TOP + MAIN + LANE + GAP;
  const dMid = dTop + DIFF / 2;
  const dHalf = DIFF / 2 - 2;
  const sTop = dTop + DIFF + GAP;
  const barW = Math.max(1.5, Math.min(8, band * 0.6));

  // Paths: consecutive values joined, gaps left as gaps; a lone value is a dot.
  const runs = (get: (k: number) => number | null) => {
    const segs: number[][] = [];
    let cur: number[] = [];
    for (let k = 0; k < n; k++) {
      if (get(k) == null) {
        if (cur.length) segs.push(cur);
        cur = [];
      } else cur.push(k);
    }
    if (cur.length) segs.push(cur);
    return segs;
  };
  const path = (seg: number[], get: (k: number) => number | null) => seg.map((k, i) => `${i ? "L" : "M"}${cx(k).toFixed(1)},${y(get(k)!).toFixed(1)}`).join("");
  const comp = (k: number) => slots[k].company;
  const mkt = (k: number) => slots[k].market;
  const compSegs = runs(comp);
  const mktSegs = runs(mkt);
  const lastComp = compSegs.length ? compSegs[compSegs.length - 1][compSegs[compSegs.length - 1].length - 1] : null;

  // Beyond ±150%: an arrow at the edge, with the number.
  const beyond: { k: number; v: number; who: "company" | "market" }[] = [];
  slots.forEach((s, k) => {
    for (const [who, v] of [["company", s.company], ["market", s.market]] as const) if (v != null && (v > Y.hi + 1e-9 || v < Y.lo - 1e-9)) beyond.push({ k, v, who });
  });

  // X labels: the year at each first quarter, skipped when crowded; the last quarter at the right end.
  // Labels start at their slot's left edge (a year label is ~26px wide at 10px mono, the end label ~26px).
  // A first slot that is not a first quarter (4Q17) is labelled as its quarter, and only when it fits before
  // the first year: labelled "2017", it pushed "2018" out and the axis read 2017, 2019, 2020 at 1440px.
  const xl: { k: number; text: string }[] = [];
  let lastLeft = -Infinity;
  slots.forEach((s, k) => {
    if (!s.q.endsWith("Q1")) return;
    if (left(k) - lastLeft < 40) return;
    xl.push({ k, text: s.q.slice(0, 4) });
    lastLeft = left(k);
  });
  if (!slots[0].q.endsWith("Q1") && (!xl.length || left(xl[0].k) - left(0) >= 34)) xl.unshift({ k: 0, text: slots[0].label.replace(TRAILING_PREFIX, "") });
  lastLeft = xl.length ? left(xl[xl.length - 1].k) : -Infinity;
  const endText = slots[n - 1].label.replace(TRAILING_PREFIX, "");
  const showEnd = cx(n - 1) - lastLeft >= 60;

  // Difference strip: its own symmetric scale, capped, with a notch where a bar runs past it.
  const cap = model.diff.cap;

  const maxShare = Math.max(0.0001, ...model.share.map((s) => s.share ?? 0));

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    setHover(Math.min(n - 1, Math.max(0, (hover ?? focus) + (e.key === "ArrowLeft" ? -1 : 1))));
  };

  return (
    <svg
      width={w}
      height={H}
      className="block overflow-visible outline-none focus-visible:ring-1 focus-visible:ring-accent-2/60"
      role="img"
      aria-label={chartLabel(fold.name, line, measure, fold)}
      tabIndex={0}
      onKeyDown={onKey}
      onMouseLeave={() => setHover(null)}
      onBlur={() => setHover(null)}
    >
      <HatchPattern id={`hatch-${uid}`} />

      {/* y gridlines and ticks */}
      {Y.ticks.map((t) => (
        <g key={t}>
          <line x1={PADL} x2={w - PADR} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" strokeWidth={1} />
          <text x={PADL - 6} y={y(t) + 3.5} fontSize={10} textAnchor="end" className="fill-text-faint" fontFamily={mono}>
            {t === 0 ? "0%" : pct(t, 0)}
          </text>
        </g>
      ))}

      {/* the focused quarter */}
      <rect x={left(focus)} y={TOP} width={band} height={dTop + DIFF - TOP} className="fill-text/[0.05]" />

      {/* exports not read in full: hatched, never a gap that reads as nothing */}
      {slots.map((s, k) => (s.unread ? <rect key={`u${s.q}`} x={left(k) + 0.5} y={TOP} width={Math.max(1, band - 1)} height={MAIN} fill={`url(#hatch-${uid})`} /> : null))}
      {model.running && model.running.growth == null && model.running.unread && (
        <rect x={left(model.running.index) + 0.5} y={TOP} width={Math.max(1, band - 1)} height={MAIN} fill={`url(#hatch-${uid})`} />
      )}

      {/* zero line */}
      <line x1={PADL} x2={w - PADR} y1={y0} y2={y0} className="stroke-border-strong" strokeWidth={1} />

      {/* run dividers (a basis change): a comparison never crosses one */}
      {model.dividers.map((d) => {
        const x = left(d.index);
        const nearRight = x > w - PADR - 120;
        return (
          <g key={`d${d.index}`}>
            <line x1={x} x2={x} y1={TOP - 4} y2={dTop + DIFF} className="stroke-text-faint" strokeWidth={1} />
            <text x={nearRight ? x - 3 : x + 3} y={TOP - 6} fontSize={9} textAnchor={nearRight ? "end" : "start"} className="fill-text-faint" fontFamily={mono}>
              {d.label}
            </text>
          </g>
        );
      })}

      {/* a line no longer disclosed: where it stops, neutral (a grey end, never a zero and never amber) */}
      {model.end && (
        <g>
          <line x1={left(model.end.index) + band} x2={left(model.end.index) + band} y1={TOP} y2={TOP + MAIN} className="stroke-text-faint" strokeWidth={1} />
          <text
            x={left(model.end.index) + band + (left(model.end.index) + band > w - PADR - 130 ? -4 : 4)}
            y={TOP + 10}
            fontSize={9}
            textAnchor={left(model.end.index) + band > w - PADR - 130 ? "end" : "start"}
            className="fill-text-faint"
            fontFamily={mono}
          >
            {model.end.label}
          </text>
        </g>
      )}

      {/* not like-for-like: an amber tick on the zero line; a held quarter: an amber dot; a small base: a neutral tick */}
      {slots.map((s, k) =>
        s.held ? (
          <circle key={`t${s.q}`} cx={cx(k)} cy={y0} r={2.5} className="fill-caution-mark" />
        ) : s.tick ? (
          <line key={`t${s.q}`} x1={cx(k)} x2={cx(k)} y1={y0 - 5} y2={y0 + 5} className="stroke-caution-mark" strokeWidth={1.5} />
        ) : s.small ? (
          <line key={`t${s.q}`} x1={cx(k)} x2={cx(k)} y1={y0 - 4} y2={y0 + 4} className="stroke-text-faint" strokeWidth={1.5} />
        ) : null,
      )}

      {/* the market: dashed, faint */}
      {mktSegs.map((seg) =>
        seg.length > 1 ? (
          <path key={`m${seg[0]}`} d={path(seg, mkt)} fill="none" className="stroke-text-faint" strokeWidth={1.5} strokeDasharray="4 3" strokeLinejoin="round" />
        ) : (
          <circle key={`m${seg[0]}`} cx={cx(seg[0])} cy={y(mkt(seg[0])!)} r={2.5} className="fill-panel stroke-text-faint" strokeWidth={1.5} />
        ),
      )}

      {/* the company: solid, text colour */}
      {compSegs.map((seg) =>
        seg.length > 1 ? (
          <path key={`c${seg[0]}`} d={path(seg, comp)} fill="none" className="stroke-text" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ) : (
          <circle key={`c${seg[0]}`} cx={cx(seg[0])} cy={y(comp(seg[0])!)} r={3} className="fill-text stroke-panel" strokeWidth={1.5} />
        ),
      )}
      {lastComp != null && <circle cx={cx(lastComp)} cy={y(comp(lastComp)!)} r={3.5} className="fill-text stroke-panel" strokeWidth={2} />}

      {/* the market's quarter so far: hollow, dashed, at the right edge */}
      {model.running && model.running.growth != null && (
        <circle cx={cx(model.running.index)} cy={y(model.running.growth)} r={3.5} className="fill-panel stroke-text-faint" strokeWidth={1.5} strokeDasharray="1.5 1.5" />
      )}

      {/* edge arrows for rates beyond the clip */}
      {beyond.map((b) => {
        const up = b.v > 0;
        const ey = up ? TOP : TOP + MAIN;
        const x = cx(b.k);
        const tri = up ? `M${x - 3.5},${ey + 5}L${x},${ey - 1}L${x + 3.5},${ey + 5}Z` : `M${x - 3.5},${ey - 5}L${x},${ey + 1}L${x + 3.5},${ey - 5}Z`;
        const nearRight = x > w - PADR - 30;
        return (
          <g key={`b${b.who}${b.k}`}>
            <path d={tri} className={b.who === "company" ? "fill-text" : "fill-panel stroke-text-faint"} strokeWidth={1} />
            {b.who === "company" && (
              <text x={nearRight ? x - 5 : x + 5} y={up ? ey + 4 : ey - 1} fontSize={9} textAnchor={nearRight ? "end" : "start"} className="fill-text-dim" fontFamily={mono}>
                {pct(b.v, 0)}
              </text>
            )}
          </g>
        );
      })}

      {/* the event lane: neutral letters (the list below the chart names them) */}
      {slots.map((s, k) =>
        s.markers.length ? (
          <text key={`e${s.q}`} x={cx(k)} y={laneY} fontSize={9} fontWeight={600} textAnchor="middle" className="fill-text-dim" fontFamily={mono}>
            {[...new Set(s.markers.map((m) => m.marker))].join("")}
          </text>
        ) : null,
      )}

      {/* difference strip */}
      <line x1={PADL} x2={w - PADR} y1={dMid} y2={dMid} className="stroke-border-strong" strokeWidth={1} />
      <text x={PADL - 6} y={dTop + 8} fontSize={9} textAnchor="end" className="fill-text-faint" fontFamily={mono}>
        +{cap}
      </text>
      <text x={PADL - 6} y={dMid + 3} fontSize={9} textAnchor="end" className="fill-text-faint" fontFamily={mono}>
        pp
      </text>
      <text x={PADL - 6} y={dTop + DIFF - 2} fontSize={9} textAnchor="end" className="fill-text-faint" fontFamily={mono}>
        −{cap}
      </text>
      {slots.map((s, k) => {
        const d = s.diffPp;
        if (d == null) return null;
        const tone = MOVEMENT_TONE[Math.abs(d) < 0.05 ? "flat" : d > 0 ? "up" : "down"];
        const clipped = Math.abs(d) > cap;
        const h = Math.max(1, (Math.min(Math.abs(d), cap) / cap) * dHalf);
        const yy = d >= 0 ? dMid - h : dMid;
        return (
          <g key={`p${s.q}`}>
            <rect x={cx(k) - barW / 2} y={yy} width={barW} height={h} rx={Math.min(1.5, barW / 2)} className={tone.fill} fillOpacity={k === focus ? 1 : 0.8} />
            {clipped && <line x1={cx(k) - barW / 2} x2={cx(k) + barW / 2} y1={d >= 0 ? yy + 3 : yy + h - 3} y2={d >= 0 ? yy + 3 : yy + h - 3} className="stroke-panel" strokeWidth={1.5} />}
          </g>
        );
      })}

      {/* share strip: the line's share of revenue, by fiscal year */}
      {withShare && (
        <>
          <text x={PADL - 6} y={sTop + SHARE / 2 + 3} fontSize={9} textAnchor="end" className="fill-text-faint" fontFamily={mono}>
            share
          </text>
          {model.share.map((s) => {
            if (s.share == null) return null;
            const x0 = PADL + s.from * band + 1;
            const x1 = PADL + (s.to + 1) * band - 1;
            const h = Math.max(1, (s.share / maxShare) * (SHARE - 4));
            return <rect key={s.period} x={x0} y={sTop + SHARE - h} width={Math.max(1, x1 - x0)} height={h} rx={1} className="fill-text-faint" fillOpacity={0.45} />;
          })}
          <line x1={PADL} x2={w - PADR} y1={sTop + SHARE} y2={sTop + SHARE} className="stroke-border" strokeWidth={1} />
        </>
      )}

      {/* x labels */}
      {xl.map((l) => (
        <text key={l.k} x={left(l.k)} y={H - 3} fontSize={10} textAnchor="start" className="fill-text-faint" fontFamily={mono}>
          {l.text}
        </text>
      ))}
      {showEnd && (
        <text x={cx(n - 1)} y={H - 3} fontSize={10} textAnchor="end" className="fill-text-faint" fontFamily={mono}>
          {endText}
        </text>
      )}

      {/* hit targets: a whole band per quarter, far wider than any mark */}
      {slots.map((s, k) => (
        <rect key={`h${s.q}`} x={left(k)} y={0} width={band} height={H - AXIS} fill="transparent" onMouseEnter={() => setHover(k)} onClick={() => setHover(k)} />
      ))}
    </svg>
  );
}

function Readout({ fold, line, model, k, measure, hovered }: { fold: CompanyHistoryFold; line: HistoryLineFold; model: ChartModel; k: number; measure: HistoryMeasure; hovered: boolean }) {
  const s = model.slots[k];
  if (!s) return <p className="min-h-[1.4em] text-label text-text-faint">No quarter to compare.</p>;
  const r = model.running && model.running.index === k && !s.point ? runningText(model.running) : null;
  const ro = readout(fold, line, s, measure);
  const share = model.share.find((x) => k >= x.from && k <= x.to);
  return (
    <p className="flex min-h-[2.6em] flex-wrap items-baseline gap-x-3 gap-y-0.5 text-label sm:min-h-[1.4em]" aria-live="polite">
      <b className="num font-semibold text-text">
        {r ? `${model.running!.label} so far` : ro.head}
        {!hovered && <span className="font-normal text-text-faint"> · newest shown</span>}
      </b>
      {r ? (
        <span className={r.caution ? "text-caution" : "text-text-dim"}>{r.text}</span>
      ) : (
        ro.parts.map((p, i) => (
          <span key={i} className={p.tone === "diff" ? `font-semibold ${moveText(p.diffPp == null ? null : p.diffPp / 100)}` : p.tone === "caution" ? "text-caution" : p.tone === "faint" ? "text-text-faint" : "text-text"}>
            {p.text}
          </span>
        ))
      )}
      {share?.share != null && shareShown(line) && (
        <span className="text-text-faint">
          {share.period} share of revenue {sharePct(share.share)}
        </span>
      )}
    </p>
  );
}

function Legend({ line, model, withShare }: { line: HistoryLineFold; model: ChartModel; withShare: boolean }) {
  const any = (f: (s: ChartModel["slots"][number]) => boolean) => model.slots.some(f);
  return (
    <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-micro text-text-faint">
      <span>
        <Swatch kind="line" className="bg-text" />
        company, USD
      </span>
      <span>
        <i aria-hidden className="mr-1 inline-block w-3.5 border-t-[1.5px] border-dashed border-text-faint align-middle" />
        {exportsLegend(line)}
      </span>
      <span>
        difference: <Swatch kind="bar" className={MOVEMENT_TONE.up.swatch} />
        above · <Swatch kind="bar" className={MOVEMENT_TONE.down.swatch} />
        below its market
      </span>
      {any((s) => s.tick) && (
        <span className="text-caution">
          <i aria-hidden className="mr-1 inline-block h-2.5 w-[1.5px] bg-caution-mark align-middle" />
          not like-for-like — a gap, as filed in the table
        </span>
      )}
      {any((s) => s.small) && (
        <span>
          <i aria-hidden className="mr-1 inline-block h-2 w-[1.5px] bg-text-faint align-middle" />
          {SMALL_BASE_LEGEND}
        </span>
      )}
      {any((s) => s.held) && (
        <span className="text-caution">
          <i aria-hidden className="mr-1 inline-block size-1.5 rounded-full bg-caution-mark align-middle" />
          quarter held (conflict or suspect figure)
        </span>
      )}
      {(any((s) => s.unread) || (model.running?.growth == null && !!model.running?.unread)) && (
        <span>
          <Swatch kind="box" style={{ background: UNREAD_HATCH }} />
          exports not read in full — withheld, not zero
        </span>
      )}
      {any((s) => s.markers.length > 0) && <span>letters: declared events, listed below</span>}
      {model.running?.growth != null && (
        <span>
          <i aria-hidden className="mr-1 inline-block size-2 rounded-full border border-dashed border-text-faint align-middle" />
          exports, {model.running.label} so far ({model.running.months} of {model.running.of} months)
        </span>
      )}
      {withShare && model.share.length > 0 && <span>bottom strip: the line’s share of revenue by year</span>}
      {any((s) => [s.company, s.market].some((v) => v != null && (v > model.y.hi + 1e-9 || v < model.y.lo - 1e-9))) && <span>▲ ▼ a rate beyond ±150%, at the edge with its number</span>}
    </p>
  );
}
