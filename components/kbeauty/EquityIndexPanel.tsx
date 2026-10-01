"use client";

import { useMemo, useState } from "react";
import { EquityIndexError, useEquityIndex, type EquityIndexPayload } from "@/lib/kbeauty/useEquityIndex";
import { niceDate, PERIOD_IDS, rebaseAt, type BenchmarkOut, type LineOut, type MemberRow, type PeriodId } from "@/lib/kbeauty/equityIndex";
import {
  BASKET_EXCLUSIONS,
  BASKET_MEMBERS,
  BENCHMARKS,
  EXCLUSION_RULE_LABEL,
  INDEX_BASE_DATE,
  SUB_BASKETS,
  type ExclusionRule,
} from "@/lib/kbeauty/equityBasket";
import { KBEAUTY_COMPANIES } from "@/lib/kbeauty/universe";
import { moveText, TICKER_CHIP } from "@/lib/kbeauty/signal";

/**
 * Equity index — the listed K-beauty complex as four equal-weight price
 * indices plus an All-members line, against KOSPI and KOSDAQ.
 *
 * SMALL MULTIPLES, NOT FOUR HUES. One panel per sub-basket, each line in the
 * neutral text colour with its benchmark as a grey dashed line. Four
 * sub-basket hues would need four colours beside green and red, and the board
 * has measured that the hue space there holds two (blue, amber) and those
 * already mean "buyable" and "caution". Separate panels on a shared log scale
 * compare levels without spending a hue on identity.
 *
 * Hue on this tab still means exactly what it means on every other one:
 * green/red for a return, blue for a ticker you can buy, amber for a data
 * problem that changes what the index holds. The All-members line is a price
 * index built by a stated rule — it is never called a score.
 *
 * NOT ON THE TAB BAR SINCE THE OCTOBER IA CLEAN-UP. The Companies tab replaces
 * the Equity index tab, and the sub-basket panels are being retired. The file
 * is kept, not deleted, because what replaces it is built from it: the
 * Overview's stocks tile draws the All-members line against its benchmark
 * (IndexChart below), and the Companies tab reads the same route and fold for
 * each member against its own index. Delete what those two do not reuse once
 * they land. Its colour guards in signal.test.ts stay live meanwhile.
 */

const LINE_BENCH_LABEL: Record<string, string> = Object.fromEntries(BENCHMARKS.map((b) => [b.symbol, b.label]));
const MINUS = "−";
const pct = (v: number | null | undefined, digits = 1) =>
  v == null || !Number.isFinite(v) ? "—" : `${v > 0 ? "+" : v < 0 ? MINUS : ""}${Math.abs(v * 100).toFixed(digits)}%`;
const pp = (v: number | null | undefined) =>
  v == null || !Number.isFinite(v) ? "—" : `${v > 0 ? "+" : v < 0 ? MINUS : ""}${Math.abs(v * 100).toFixed(2)}pp`;
const lvl = (v: number | null | undefined) => (v == null ? "—" : v >= 1000 ? v.toFixed(0) : v.toFixed(1));
const shortDate = (d: string) => niceDate(d).replace(/ (\d{4})$/, (_, y) => ` ’${y.slice(2)}`);

const byCompany = new Map(KBEAUTY_COMPANIES.map((c) => [c.id, c]));
const memberDecl = new Map(BASKET_MEMBERS.map((m) => [m.companyId, m]));

export function EquityIndexPanel({ onSelect }: { onSelect?: (symbol: string) => void }) {
  const q = useEquityIndex();
  return (
    <div className="flex h-full flex-col overflow-y-auto">
      {q.isPending ? (
        <p className="px-4 py-6 text-xs text-text-dim">
          Reading daily closes for {BASKET_MEMBERS.length} members and {BENCHMARKS.length} benchmarks…
        </p>
      ) : q.isError ? (
        <div className="px-4 py-6">
          <p className="text-sm font-semibold text-text">Couldn’t build the index</p>
          <p className="mt-1 max-w-[80ch] text-data text-caution">
            A failed read, not a flat market — no level is shown because none could be computed.
          </p>
          <p className="mt-1 max-w-[80ch] text-label text-text-faint">{q.error.message}</p>
          {q.error instanceof EquityIndexError && q.error.failedReads.length > 0 && (
            <p className="mt-1 max-w-[80ch] text-label text-text-faint">Reads that failed: {q.error.failedReads.join(" · ")}</p>
          )}
        </div>
      ) : (
        <Loaded data={q.data} onSelect={onSelect} />
      )}
    </div>
  );
}

function Loaded({ data, onSelect }: { data: EquityIndexPayload; onSelect?: (symbol: string) => void }) {
  const [period, setPeriod] = useState<PeriodId>("ytd");
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-border px-4 py-2 text-label text-text-faint">
        <span>
          As of the <b className="num font-semibold text-text">{niceDate(data.asOf)}</b> close
        </span>
        <span>
          Base 100 = <span className="num text-text-dim">{niceDate(data.baseDate)}</span>
        </span>
        <span>
          Equal weight · rebalanced monthly · last reset <span className="num text-text-dim">{niceDate(data.lastRebalance)}</span>
        </span>
        <span>Price index, KRW · not a score</span>
      </div>
      <DataNotes data={data} />
      <SmallMultiples data={data} />
      <ReturnsTable data={data} />
      <MemberTable data={data} period={period} setPeriod={setPeriod} onSelect={onSelect} />
      <Exclusions onSelect={onSelect} />
      <Method data={data} />
    </>
  );
}

/* ── data notes ─────────────────────────────────────────────────────── */

/**
 * Everything about THIS read that a reader should know before the chart.
 * Amber only where the index's composition changed because of the data — an
 * excluded member, a late join, a suspension, a stale price, a missing
 * benchmark or session. A rule working as declared (a carried bar, a provider
 * history that starts a session late with no effect) is neutral: amber on
 * every row would mean nothing.
 */
function DataNotes({ data }: { data: EquityIndexPayload }) {
  const caution: string[] = [];
  const neutral: string[] = [];
  for (const x of data.excluded) caution.push(`${x.name} ${x.symbol} is excluded — ${x.reason}. Its sub-basket is computed from the members that remain.`);
  for (const b of data.benchmarks) if (b.error) caution.push(`${b.label} is unavailable (${b.error}); panels measured against it show no comparison line.`);
  // A published session AFTER the latest close is the provider not having
  // posted that day's bar yet — observed: at 01:07 KST on 30 Sep 2026 the
  // 29 Sep KOSPI daily bar still had a null close. Worded as that, not as a
  // session the market skipped. Earlier ones are gaps in the provider's record.
  const notYet = data.calendar.unprintedSessions.filter((d) => d > data.asOf);
  const unprinted = data.calendar.unprintedSessions.filter((d) => d <= data.asOf);
  if (notYet.length)
    caution.push(
      `The provider has not posted the ${notYet.map(niceDate).join(", ")} daily bar${notYet.length === 1 ? "" : "s"} for KOSPI or KOSDAQ yet, so the index stands at the ${niceDate(data.asOf)} close.`,
    );
  if (unprinted.length)
    caution.push(`KRX sessions with no benchmark print, not added to the calendar: ${unprinted.map(niceDate).join(", ")}.`);
  for (const m of data.members) for (const f of m.flags) (f.caution ? caution : neutral).push(`${m.name} ${m.symbol}: ${f.text}`);
  for (const g of data.calendar.commonGaps)
    neutral.push(`${niceDate(g.date)}: the provider has no bar for ${g.missing} of ${g.of} members while KOSPI and KOSDAQ printed — last closes carried for that day.`);
  if (data.calendar.offSessionBars.length) neutral.push(`Benchmark bars dated on a KRX holiday or weekend were dropped: ${data.calendar.offSessionBars.map(niceDate).join(", ")}.`);
  if (!caution.length && !neutral.length) return null;
  return (
    <section className="border-b border-border bg-panel-2/40 px-4 py-2">
      <h3 className="text-micro font-semibold uppercase tracking-wider text-text-faint">Data notes for this read</h3>
      {caution.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {caution.map((t) => (
            <li key={t} className="max-w-[110ch] text-label leading-snug text-caution">
              {t}
            </li>
          ))}
        </ul>
      )}
      {neutral.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {neutral.map((t) => (
            <li key={t} className="max-w-[110ch] text-label leading-snug text-text-faint">
              {t}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ── small multiples ────────────────────────────────────────────────── */

/** A benchmark re-based to 100 at a line's own base, so each panel compares
 *  like with like even when the line starts later than the index. The
 *  arithmetic is `rebaseAt` in the fold module, pinned by its tests. */
function rebased(b: BenchmarkOut | undefined, baseI: number): (number | null)[] | null {
  return b?.levels ? rebaseAt(b.levels, baseI) : null;
}

function SmallMultiples({ data }: { data: EquityIndexPayload }) {
  const [hover, setHover] = useState<number | null>(null);
  const bench = useMemo(() => new Map(data.benchmarks.map((b) => [b.symbol, b])), [data.benchmarks]);
  const panels = useMemo(
    () =>
      data.lines.map((line) => {
        const baseI = line.base ? data.dates.indexOf(line.base) : -1;
        // The OTHER index over the same span, printed beside the panel's own:
        // KOSPI and KOSDAQ diverged sharply in 2026, so one benchmark alone
        // lets the choice of index decide how the line reads.
        const other = BENCHMARKS.find((b) => b.symbol !== line.benchmark);
        const alt = baseI >= 0 && other ? rebased(bench.get(other.symbol), baseI) : null;
        const altLast = alt?.[data.dates.length - 1] ?? null;
        return {
          line,
          baseI,
          bench: baseI >= 0 ? rebased(bench.get(line.benchmark), baseI) : null,
          alt: other && altLast != null ? { label: other.label, since: altLast / 100 - 1 } : null,
        };
      }),
    [data.lines, data.dates, bench],
  );
  // One log scale for every panel, so a level of 200 sits at the same height
  // in all five and the panels can be compared by eye.
  const domain = useMemo(() => {
    let lo = Infinity, hi = -Infinity;
    for (const p of panels)
      for (const s of [p.line.levels, p.bench ?? []])
        for (const v of s) if (v != null && v > 0) {
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
    return Number.isFinite(lo) ? { lo: lo / 1.08, hi: hi * 1.08 } : { lo: 50, hi: 200 };
  }, [panels]);

  return (
    <section className="border-b border-border px-4 pb-3 pt-4">
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">Sub-baskets against their market</h3>
        <p className="text-label text-text-faint">
          Log scale, shared by every panel. Each panel’s dashed line is the exchange most of its members list on, re-based to the panel’s own start; the other index’s return over the same
          span is printed beside it, because KOSPI and KOSDAQ diverged sharply in 2026. Hover a panel to read every panel on the same day.
        </p>
      </header>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {panels.map((p) => (
          <IndexChart key={p.line.id} data={data} line={p.line} baseI={p.baseI} bench={p.bench} alt={p.alt} domain={domain} hover={hover} setHover={setHover} />
        ))}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-micro text-text-faint">
        <span><i className="mr-1 inline-block h-0.5 w-3 bg-text align-middle" />sub-basket, equal weight</span>
        <span><i className="mr-1 inline-block w-3 border-t border-dashed border-text-faint align-middle" />benchmark (KOSPI or KOSDAQ)</span>
        <span><i className="mr-1 inline-block size-2.5 bg-text/10 align-middle" />fewer than 3 members (a line that never has 3 is not shaded; its count is in its title)</span>
      </p>
    </section>
  );
}

function IndexChart({
  data,
  line,
  baseI,
  bench,
  alt,
  domain,
  hover,
  setHover,
}: {
  data: EquityIndexPayload;
  line: LineOut;
  baseI: number;
  bench: (number | null)[] | null;
  /** The other benchmark's return over the panel's own span. */
  alt: { label: string; since: number } | null;
  domain: { lo: number; hi: number };
  hover: number | null;
  setHover: (i: number | null) => void;
}) {
  const W = 320, H = 150, PADL = 26, PADR = 34, PADT = 8, PADB = 16;
  const N = data.dates.length;
  const x = (i: number) => PADL + (i / Math.max(1, N - 1)) * (W - PADL - PADR);
  const ly = (v: number) => Math.log(v);
  const y = (v: number) => PADT + (1 - (ly(v) - ly(domain.lo)) / (ly(domain.hi) - ly(domain.lo))) * (H - PADT - PADB);
  // Built once per data/scale, not per hover: a pointer move re-renders all
  // five panels, and each path is ~1,400 points.
  const { linePath, benchPath } = useMemo(() => {
    const path = (s: (number | null)[]) => {
      let d = "";
      let pen = false;
      s.forEach((v, i) => {
        if (v == null || v <= 0) {
          pen = false;
          return;
        }
        d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
        pen = true;
      });
      return d;
    };
    return { linePath: path(line.levels), benchPath: bench ? path(bench) : null };
    // x and y are pure functions of N and the domain, both listed.
  }, [line.levels, bench, N, domain.lo, domain.hi]);
  const ticks = [12.5, 25, 50, 100, 200, 400, 800, 1600, 3200].filter((t) => t >= domain.lo && t <= domain.hi);
  const years = useMemo(() => {
    const out: { i: number; y: string }[] = [];
    data.dates.forEach((d, i) => {
      if (i > 0 && d.slice(0, 4) !== data.dates[i - 1].slice(0, 4)) out.push({ i, y: d.slice(2, 4) });
    });
    return out;
  }, [data.dates]);
  // Thin spans: any stretch with fewer than 3 members, on a line that has 3 at
  // some point — before it first reaches 3, and again if a member sits an
  // interval out and it drops back. A line that never has 3 (Legacy is a pair;
  // Distributors is one name) shows its count in its title instead — shading
  // its whole panel would say nothing.
  const thin = useMemo(() => {
    const reach = line.counts.find((c) => c.n >= 3);
    if (!reach) return [] as { a: number; b: number }[];
    const spans: { a: number; b: number }[] = [];
    line.counts.forEach((c, k) => {
      if (c.n >= 3) return;
      const next = line.counts[k + 1]?.from ?? data.dates[N - 1];
      spans.push({ a: data.dates.indexOf(c.from), b: data.dates.indexOf(next) });
    });
    return spans.filter((s) => s.a >= 0 && s.b > s.a);
  }, [line.counts, data.dates, N]);

  const last = line.levels[N - 1];
  const benchLast = bench?.[N - 1] ?? null;
  const benchLabel = LINE_BENCH_LABEL[line.benchmark] ?? line.benchmark;
  const benchSince = benchLast == null ? null : benchLast / 100 - 1;
  const def = SUB_BASKETS.find((b) => b.id === line.id);
  const hi = hover != null && hover >= 0 && hover < N ? hover : null;
  // End labels: nudge apart when the two finish within a line-height.
  let yLast = last != null ? y(last) : null;
  let yBench = benchLast != null ? y(benchLast) : null;
  if (yLast != null && yBench != null && Math.abs(yLast - yBench) < 9) {
    const mid = (yLast + yBench) / 2;
    const up = yLast <= yBench;
    yLast = mid + (up ? -4.5 : 4.5);
    yBench = mid + (up ? 4.5 : -4.5);
  }

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((vx - PADL) / (W - PADL - PADR)) * (N - 1));
    setHover(i < 0 || i >= N ? null : i);
  };

  return (
    <div className="rounded-lg border border-border bg-panel p-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <b className="text-data font-semibold text-text">{line.label}</b>
        <span className="text-micro text-text-faint">
          {line.membersNow} member{line.membersNow === 1 ? "" : "s"} · vs {benchLabel}
        </span>
      </div>
      <p className="mt-0.5 text-micro text-text-faint">
        {line.base ? (
          <>
            since {shortDate(line.base)}: <b className={`num font-semibold ${moveText(line.sinceBase)}`}>{pct(line.sinceBase)}</b> · {benchLabel}{" "}
            <b className={`num font-semibold ${moveText(benchSince)}`}>{pct(benchSince)}</b>
            {alt && (
              <>
                {" "}· {alt.label} <span className={`num ${moveText(alt.since)}`}>{pct(alt.since)}</span>
              </>
            )}
          </>
        ) : (
          "not started — no member has a close yet"
        )}
      </p>
      <p className="num h-4 text-micro text-text-dim">
        {hi != null ? (
          <>
            {niceDate(data.dates[hi])} · <b className="text-text">{lvl(line.levels[hi])}</b>
            {bench?.[hi] != null && <> · {benchLabel} {lvl(bench[hi])}</>}
            {line.levels[hi] != null && <> · {countAt(line, data.dates[hi])} members</>}
          </>
        ) : null}
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full touch-pan-y overflow-visible"
        aria-label={`${line.label}, base 100, against ${benchLabel}`}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {thin.map((s) => (
          <rect key={s.a} x={x(s.a)} y={PADT} width={Math.max(0, x(s.b) - x(s.a))} height={H - PADT - PADB} className="fill-text/[0.07]">
            <title>{`fewer than 3 members from ${niceDate(data.dates[s.a])}`}</title>
          </rect>
        ))}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PADL} x2={W - PADR} y1={y(t)} y2={y(t)} stroke={t === 100 ? "var(--border-strong)" : "var(--chart-grid)"} strokeWidth={1} />
            <text x={PADL - 3} y={y(t) + 2.5} fontSize={7} textAnchor="end" className="fill-text-faint" fontFamily="var(--font-mono), monospace">
              {t}
            </text>
          </g>
        ))}
        {years.map((yr) => (
          <g key={yr.y}>
            <line x1={x(yr.i)} x2={x(yr.i)} y1={PADT} y2={H - PADB} stroke="var(--chart-grid)" strokeWidth={1} />
            <text x={x(yr.i)} y={H - 5} fontSize={7} textAnchor="middle" className="fill-text-faint" fontFamily="var(--font-mono), monospace">
              ’{yr.y}
            </text>
          </g>
        ))}
        {benchPath && <path d={benchPath} fill="none" className="stroke-text-faint" strokeWidth={1.1} strokeDasharray="3 2.5" />}
        <path d={linePath} fill="none" className="stroke-text" strokeWidth={1.5} strokeLinejoin="round" />
        {last != null && yLast != null && (
          <>
            <circle cx={x(N - 1)} cy={y(last)} r={2.5} className="fill-text stroke-panel" strokeWidth={1} />
            <text x={x(N - 1) + 5} y={yLast + 3} fontSize={8} className="fill-text" fontFamily="var(--font-mono), monospace">
              {lvl(last)}
            </text>
          </>
        )}
        {benchLast != null && yBench != null && (
          <text x={x(N - 1) + 5} y={yBench + 3} fontSize={8} className="fill-text-faint" fontFamily="var(--font-mono), monospace">
            {lvl(benchLast)}
          </text>
        )}
        {hi != null && <line x1={x(hi)} x2={x(hi)} y1={PADT} y2={H - PADB} className="stroke-border-strong" strokeWidth={1} />}
        {hi != null && line.levels[hi] != null && <circle cx={x(hi)} cy={y(line.levels[hi]!)} r={2.5} className="fill-text" />}
      </svg>
      {def && <p className="mt-1 text-micro leading-snug text-text-faint">{def.rule}</p>}
      {line.flat.length > 0 && (
        <p className="mt-1 text-micro text-caution">
          No eligible member {line.flat.map((f) => `${shortDate(f.from)}–${shortDate(f.to)}`).join(", ")}: held flat, not estimated.
        </p>
      )}
    </div>
  );
}

/**
 * Members behind the level on `date`. A level on a rebalance close still
 * belongs to the interval ENDING there, so a count change takes effect the
 * session after its `from` — except on the line's base date, where the level
 * is 100 and the members are the ones that set it (not zero).
 */
function countAt(line: LineOut, date: string): number {
  let n = 0;
  for (const c of line.counts) if (c.from < date || c.from === line.base) n = c.n;
  return n;
}

/* ── returns table ──────────────────────────────────────────────────── */

function ReturnsTable({ data }: { data: EquityIndexPayload }) {
  const rows: { key: string; label: string; returns: Record<PeriodId, number | null>; bench?: boolean; note?: string }[] = [
    ...data.lines.map((l) => ({ key: l.id, label: l.label, returns: l.returns, note: l.base && l.base > data.baseDate ? `starts ${shortDate(l.base)}` : undefined })),
    ...data.benchmarks.map((b) => ({ key: b.symbol, label: b.label, returns: b.returns, bench: true, note: b.error ? "unavailable" : undefined })),
  ];
  return (
    <section className="border-b border-border px-4 pb-3 pt-4">
      <header className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">Returns</h3>
        <p className="text-label text-text-faint">
          MoM, QoQ and YoY are calendar periods ending at the last complete month, close to close; YTD and 1M–1Y run to the latest close. A dash is a period the line had not started for.
        </p>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-data">
          <thead>
            <tr className="border-b border-border-strong text-left align-bottom text-micro uppercase tracking-wider text-text-faint">
              <th className="px-2 py-1.5 font-semibold">Line</th>
              {data.periods.map((p) => (
                <th key={p.id} className="px-2 py-1.5 text-right font-semibold">
                  {p.label}
                  <small className="block font-normal normal-case tracking-normal">{p.detail}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className={`border-b border-border ${r.bench ? "text-text-dim" : ""}`}>
                <td className="px-2 py-1.5">
                  <span className={r.bench ? "" : "font-semibold text-text"}>{r.label}</span>
                  {r.note && <span className={`ml-1 text-micro ${r.note === "unavailable" ? "text-caution" : "text-text-faint"}`}>{r.note}</span>}
                </td>
                {data.periods.map((p) => (
                  <td key={p.id} className={`num px-2 py-1.5 text-right ${moveText(r.returns[p.id])}`}>
                    {pct(r.returns[p.id])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ── member table ───────────────────────────────────────────────────── */

function MemberTable({
  data,
  period,
  setPeriod,
  onSelect,
}: {
  data: EquityIndexPayload;
  period: PeriodId;
  setPeriod: (p: PeriodId) => void;
  onSelect?: (symbol: string) => void;
}) {
  const per = data.periods.find((p) => p.id === period)!;
  const lineOf = new Map(data.lines.map((l) => [l.id, l]));
  return (
    <section className="border-b border-border px-4 pb-3 pt-4">
      <header className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">Members</h3>
        <p className="text-label text-text-faint">
          Contribution is each member’s share of its sub-basket’s return, in percentage points; a sub-basket’s contributions add up to its return. Click a ticker for its chart.
        </p>
      </header>
      <div className="mb-2 flex flex-wrap items-center gap-1">
        <span className="mr-1 text-label uppercase tracking-wider text-text-faint">Period</span>
        {PERIOD_IDS.map((id) => {
          const p = data.periods.find((x) => x.id === id)!;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setPeriod(id)}
              aria-pressed={id === period}
              title={p.detail}
              className={`rounded px-2 py-0.5 text-label font-semibold uppercase tracking-wider ${id === period ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"}`}
            >
              {p.label}
            </button>
          );
        })}
        <span className="num ml-1 text-label text-text-faint">{per.detail}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] border-collapse text-data">
          <thead>
            <tr className="border-b border-border-strong text-left align-bottom text-micro uppercase tracking-wider text-text-faint">
              {/* Numbers straight after the name, context last: on a phone the
                  table scrolls sideways, and the first screen should hold the
                  ticker and what it did, not a paragraph. */}
              <th className="px-2 py-1.5 font-semibold">Member</th>
              <th className="px-2 py-1.5 text-right font-semibold">Return<small className="block font-normal normal-case tracking-normal">{per.label}, price</small></th>
              <th className="px-2 py-1.5 text-right font-semibold">Contrib.<small className="block font-normal normal-case tracking-normal">pp of sub-basket</small></th>
              <th className="px-2 py-1.5 text-right font-semibold">Weight<small className="block font-normal normal-case tracking-normal">set {shortDate(data.lastRebalance)} → now</small></th>
              <th className="px-2 py-1.5 font-semibold">Joined<small className="block font-normal normal-case tracking-normal">listed</small></th>
              <th className="px-2 py-1.5 font-semibold">Why it is in</th>
            </tr>
          </thead>
          {SUB_BASKETS.map((b) => {
            const rows = data.members.filter((m) => m.basket === b.id);
            const line = lineOf.get(b.id);
            const ret = line?.returns[period] ?? null;
            return (
              <tbody key={b.id}>
                <tr className="border-b border-border bg-panel-2/40">
                  <td colSpan={6} className="px-2 py-1.5 text-label">
                    <b className="font-semibold uppercase tracking-wider text-text-dim">{b.label}</b>
                    <span className="ml-2 text-text-faint">
                      {line?.membersNow ?? 0} in now · {per.label} <b className={`num ${moveText(ret)}`}>{pct(ret)}</b>
                    </span>
                  </td>
                </tr>
                {rows.map((m) => (
                  <MemberRowView key={m.symbol} m={m} asOf={data.asOf} baseDate={data.baseDate} period={period} onSelect={onSelect} />
                ))}
              </tbody>
            );
          })}
        </table>
      </div>
    </section>
  );
}

function MemberRowView({
  m,
  asOf,
  baseDate,
  period,
  onSelect,
}: {
  m: MemberRow;
  asOf: string;
  baseDate: string;
  period: PeriodId;
  onSelect?: (symbol: string) => void;
}) {
  const decl = memberDecl.get(m.companyId);
  const cautions = m.flags.filter((f) => f.caution);
  // Out of this month's basket. Amber only when a data problem put it there —
  // a caution flag (a break, a delayed join) explains it in the last column.
  // A rule working as declared (a listing that joins at the next month-end, a
  // delisting dropped at the rebalance) is stated in neutral text.
  const notHeld = m.inIndexNow
    ? null
    : m.flags.some((f) => f.kind === "delisted")
      ? { text: "dropped after delisting", caution: false }
      : cautions.length
        ? { text: "not held this month", caution: true }
        : m.joined == null
          ? { text: "joins at the next month-end", caution: false }
          : { text: "not held this month", caution: false };
  return (
    <tr className="border-b border-border align-top">
      <td className="px-2 py-1.5">
        <button
          type="button"
          onClick={() => onSelect?.(m.symbol)}
          title={`Open the ${m.symbol} chart`}
          className={`num rounded border px-1 text-label font-semibold hover:underline ${TICKER_CHIP}`}
        >
          {m.symbol}
        </button>
        <span className="mt-0.5 block whitespace-nowrap font-semibold text-text">{m.name}</span>
        {notHeld && <span className={`block text-micro ${notHeld.caution ? "text-caution" : "text-text-faint"}`}>{notHeld.text}</span>}
        {/* A member without a bar on the latest session is carried at its last
            close, a 0% day. Said on the row, neutrally, so the carry is visible
            before a stale flag (over five sessions) turns it amber. */}
        {m.lastBar < asOf && <span className="num block text-micro text-text-faint">last close {shortDate(m.lastBar)}</span>}
      </td>
      <td className={`num px-2 py-1.5 text-right ${moveText(m.returns[period])}`} title={m.returns[period] == null ? "Not listed, or not on one price basis, for the whole period" : undefined}>
        {pct(m.returns[period])}
      </td>
      {/* pp prints two decimals, so anything under 0.005pp (0.00005) reads
          "0.00pp" and must not be coloured as a move. */}
      <td className={`num px-2 py-1.5 text-right ${moveText(m.contribution[period], 0.00005)}`} title={m.contribution[period] == null ? "Not held during this period" : undefined}>
        {pp(m.contribution[period])}
      </td>
      <td className="num px-2 py-1.5 text-right text-text-dim">
        {m.weightSet == null ? "—" : `${(m.weightSet * 100).toFixed(1)}%`}
        <span className="block text-micro text-text-faint">{m.weightNow == null ? "" : `→ ${(m.weightNow * 100).toFixed(1)}%`}</span>
      </td>
      <td className="num whitespace-nowrap px-2 py-1.5 text-text-dim">
        {m.joined ? shortDate(m.joined) : "—"}
        {/* Before the base the date is the provider's first-trade date, which
            is not always the listing date (VT's is Feb 2000; KRX-fed daily
            data has its bars from 1996). It cannot move entry, so the row says
            only that it precedes the base; the source is in the tooltip. */}
        <span className="block text-micro text-text-faint" title={decl?.listedSource}>
          {m.listedOn < baseDate ? "before base" : shortDate(m.listedOn)}
        </span>
      </td>
      <td className="min-w-[32ch] max-w-[52ch] px-2 py-1.5">
        {decl && <span className="block text-micro leading-snug text-text-faint">{decl.reason}</span>}
        {decl?.caveat && <span className="block text-micro leading-snug text-text-faint">Caveat: {decl.caveat}</span>}
        {cautions.map((f) => (
          <span key={f.text} className="block text-micro leading-snug text-caution">
            {f.text}
          </span>
        ))}
      </td>
    </tr>
  );
}

/* ── exclusions ─────────────────────────────────────────────────────── */

function Exclusions({ onSelect }: { onSelect?: (symbol: string) => void }) {
  const order: ExclusionRule[] = ["same_chain", "diluted", "unestablished", "no_sub_basket", "not_krx"];
  return (
    <section className="border-b border-border px-4 pb-3 pt-4">
      <header className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">Listed, but not in the headline</h3>
        <p className="text-label text-text-faint">
          Every listed company in the universe map is judged: {BASKET_MEMBERS.length} are members, {BASKET_EXCLUSIONS.length} are out, each for a stated reason.
        </p>
      </header>
      {/* Columns, not a grid: the groups differ in length, and a grid row
          would leave a hole beside every short one. */}
      <div className="gap-x-6 lg:columns-2">
        {order.map((rule) => {
          const rows = BASKET_EXCLUSIONS.filter((x) => x.rule === rule);
          if (!rows.length) return null;
          return (
            <div key={rule} className="mb-3 break-inside-avoid">
              <h4 className="mb-1 text-micro font-semibold uppercase tracking-wider text-text-faint">{EXCLUSION_RULE_LABEL[rule]}</h4>
              <ul className="space-y-1">
                {rows.map((x) => {
                  const c = byCompany.get(x.companyId);
                  return (
                    <li key={x.companyId} className="text-label leading-snug text-text-dim">
                      <span className="font-semibold text-text">{c?.nameEn ?? x.companyId}</span>{" "}
                      {c?.ticker && (
                        <button type="button" onClick={() => onSelect?.(c.ticker!)} className="num text-tradable hover:underline">
                          {c.ticker}
                        </button>
                      )}
                      <span className="text-text-faint"> — {x.reason}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ── method ─────────────────────────────────────────────────────────── */

function Method({ data }: { data: EquityIndexPayload }) {
  const all = data.lines.find((l) => l.id === "all");
  return (
    <section className="px-4 pb-6 pt-4">
      <h3 className="mb-2 text-data font-semibold uppercase tracking-wider text-text-dim">Method</h3>
      <ul className="max-w-[110ch] list-disc space-y-1 pl-4 text-label leading-snug text-text-faint">
        <li>
          <b className="text-text-dim">Price, not total return.</b> Daily closes as the provider (Yahoo) reports them — adjusted for splits, not for dividends. KOSPI and KOSDAQ are price indices, so this compares like with like; a dividend-adjusted basket would beat a price benchmark by its yield every year.
        </li>
        <li>
          <b className="text-text-dim">Equal weight, rebalanced monthly.</b> Each member gets 1/N at the base close and again at every month’s last KRX close; in between, weights drift with price.
        </li>
        <li>
          <b className="text-text-dim">Base 100 = {niceDate(data.baseDate)}</b>, the first KRX session of 2021 (declared {INDEX_BASE_DATE}). The All-members line already holds {all?.membersAtBase ?? "—"} members there (the rule asks for at least 3), and the window covers the whole post-2020 export cycle. A sub-basket with no member on that day starts at its first rebalance with one, and its panel’s benchmark is re-based to the same day.
        </li>
        <li>
          <b className="text-text-dim">Entry from the listing date — no look-ahead in timing.</b> A member is eligible from its first trading day (for every listing after the base, taken from the universe’s listing record or press reports of that day, and checked against the provider’s first bar) and joins at the first month-end close after it at which the provider has a price. The IPO-day move is therefore never in the index. Who is in is a 2026 choice; see Hindsight below.
        </li>
        <li>
          <b className="text-text-dim">Delisting.</b> A member that stops trading is carried at its last close — what a holder is left with, including a cash takeover price — until the next month-end, then dropped. In the seven-session liquidation trading window before a delisting, KRX lifts the price limit, so the ±30% rule below is not applied there and that fall is booked as the loss it is. The member stays in every past level only while the provider still serves its history — and Yahoo drops delisted KRX tickers (Celltrion Healthcare, delisted in January 2024, now returns no data). A delisted member whose history is gone is excluded from every past level and named above as survivorship bias; only a banked copy of its closes would fix that, and this board does not bank them yet.
        </li>
        <li>
          <b className="text-text-dim">Calendar and missing bars.</b> Sessions are KRX sessions: from 2026 the exchange’s published holiday list decides; before that, the days the provider has a KOSPI or KOSDAQ close for — checked on 30 Sep 2026, it lacks two real sessions, 3 Jan and 9 May 2022, which the index therefore skips (neither is a month-end). A bar dated on a holiday is dropped. A missing bar carries the member’s last close. A member with no data is excluded and named above — never silently rescaled.
        </li>
        <li>
          <b className="text-text-dim">The ±30% rule.</b> KRX caps a daily move at ±30%, so over k sessions a real price moves at most +(1.3<sup>k</sup> − 1) or −(1 − 0.7<sup>k</sup>). A larger move is treated as an unadjusted split or bonus issue, not a price (the rare real exception, KRX’s re-listing auction after a split or merger halt, would also be dropped, and named): that member sits out the one rebalance interval containing it, and the interval is not guessed. k counts every session in that calendar between two closes, including days the provider has no member bar for (the two 2022 sessions the calendar lacks are not counted), so a real two-day move across a missing bar is kept as a price and noted. A break inside the month still running takes the member out of that whole month, so the month’s levels from before the break are restated.
        </li>
        <li>
          <b className="text-text-dim">MoM, QoQ, YoY</b> are calendar months and quarters, month-end close to month-end close, ending at the last complete month. <b className="text-text-dim">YTD and 1M–1Y</b> run to the latest close.
        </li>
        <li>
          <b className="text-text-dim">Hindsight, stated.</b> Membership is today’s classification applied back to each listing date. That removes look-ahead in <i>when</i> a member joins, not in <i>who</i> was chosen: the New-wave basket holds the brand owners that became the export wave, so its early years flatter the thesis. The universe maps companies as they stand today, so a KRX cosmetics name that delisted before 2026 is not in it — the delisting rule above applies from here on, not to the past.
        </li>
        <li>
          <b className="text-text-dim">All members</b> is every member equal-weighted under the same rule — a price index, not a sector score. Sub-baskets with more members carry more of it (ODM/OEM holds {data.lines.find((l) => l.id === "odm")?.membersNow ?? "—"} of {all?.membersNow ?? "—"}).
        </li>
        <li>
          One cache miss reads {data.requests} daily histories. Computed {new Date(data.generatedAt).toISOString().slice(0, 16).replace("T", " ")} UTC; today’s close is used from 17:00 KST (KRX closes at 15:30, and at 16:30 on college-entrance-exam day).
        </li>
      </ul>
    </section>
  );
}
