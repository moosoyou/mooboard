"use client";

import type { CompanyHistoryFold, HistoryLineFold, HistoryPointFold } from "@/lib/kbeauty/companyHistoryFold";
import {
  krwBn,
  marketGap,
  pct,
  pp,
  qLabel,
  reasonCodes,
  smallBaseOnly,
  reasonsText,
  sourceLabel,
  sourceParts,
  stateText,
  TABLE_WHY_HEADER,
  TABLE_WHY_TITLE,
  TRAILING_PREFIX,
  usdMn,
  type HistoryMeasure,
} from "@/lib/kbeauty/companyHistoryView";
import { moveText } from "@/lib/kbeauty/signal";

/**
 * "Show the numbers" — every point of one line as filed, newest first: the
 * ₩ figure with how it was obtained (printed, derived from cumulatives,
 * restated in a later report), the quarter's USD/KRW, the USD figure, both
 * rates, the market's rate, the difference, why a quarter is not
 * like-for-like, and the filing it comes from. It is the chart's table view:
 * a withheld quarter's as-filed rate appears HERE and nowhere on the chart.
 *
 * `companyOnly` drops the market columns, for a line that has no comparison.
 * The table scrolls sideways inside its own box on a phone; the page never does.
 */

const HOW: Record<string, { code: string; title: string }> = {
  printed: { code: "P", title: "printed for the period in its own report" },
  derived: { code: "D", title: "derived: the difference of two cumulative figures, or the sum of printed lines" },
  restated: { code: "R", title: "as printed in a later report's comparative column" },
  not_disclosed: { code: "—", title: "not disclosed" },
};

export function HistoryTable({
  fold,
  line,
  measure,
  companyOnly = false,
  caption,
}: {
  fold: CompanyHistoryFold;
  line: HistoryLineFold;
  measure: HistoryMeasure;
  companyOnly?: boolean;
  caption: string;
}) {
  const pts = (measure === "quarter" ? line.quarters : line.trailing).filter((p) => p.krwMn != null || p.state !== "no_prior").slice().reverse();
  const halves = measure === "quarter" ? line.halves.slice().reverse() : [];
  const runOf = (p: HistoryPointFold) => line.runs.find((r) => r.series === p.series);
  const multiRun = line.runs.length > 1;
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full min-w-[46rem] border-collapse text-left text-label">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-border align-bottom text-micro uppercase tracking-wider text-text-faint">
            <th scope="col" className="py-1 pr-2 font-semibold">{measure === "quarter" ? "Quarter" : "Four quarters to"}</th>
            <th scope="col" className="py-1 pr-2 text-right font-semibold" title="KRW as filed; P printed, D derived, R restated">
              As filed
            </th>
            <th scope="col" className="py-1 pr-2 text-right font-semibold" title="The quarter's average USD/KRW (each quarter at its own rate in a four-quarter sum)">
              KRW/USD
            </th>
            <th scope="col" className="py-1 pr-2 text-right font-semibold">USD</th>
            <th scope="col" className="py-1 pr-2 text-right font-semibold">YoY USD</th>
            <th scope="col" className="py-1 pr-2 text-right font-semibold">YoY KRW</th>
            {!companyOnly && (
              <>
                <th scope="col" className="py-1 pr-2 text-right font-semibold">Exports YoY</th>
                <th scope="col" className="py-1 pr-2 text-right font-semibold">Difference</th>
              </>
            )}
            {/* The small-base rows sit in this column too, so the header names both: under "Not like-for-like" alone they read as breaks. */}
            <th scope="col" className="py-1 pr-2 font-semibold" title={TABLE_WHY_TITLE}>
              {TABLE_WHY_HEADER}
            </th>
            <th scope="col" className="py-1 font-semibold">Source</th>
          </tr>
        </thead>
        <tbody>
          {pts.map((p, i) => {
            const next = pts[i - 1];
            const runChange = multiRun && next && next.series !== p.series;
            return <Row key={`${p.series}|${p.q}`} fold={fold} line={line} p={p} companyOnly={companyOnly} runLabel={runChange || (multiRun && i === 0) ? runOf(p)?.label : undefined} />;
          })}
        </tbody>
      </table>
      {halves.length > 0 && (
        <>
          <p className="mt-2 text-micro font-semibold uppercase tracking-wider text-text-faint">Half-year rows — where the quarters inside a half cannot be compared one by one</p>
          <table className="mt-1 w-full min-w-[46rem] border-collapse text-left text-label">
            <caption className="sr-only">{`${caption}: half-year rows`}</caption>
            <tbody>
              {halves.map((p) => (
                <Row key={`h${p.q}`} fold={fold} line={line} p={p} companyOnly={companyOnly} />
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

function Row({ fold, line, p, companyOnly, runLabel }: { fold: CompanyHistoryFold; line: HistoryLineFold; p: HistoryPointFold; companyOnly: boolean; runLabel?: string }) {
  const how = p.how ? HOW[p.how] : null;
  const src = sourceParts(p.source);
  const withheld = p.state === "withheld";
  const codes = reasonCodes(fold, p);
  const why = withheld ? reasonsText(fold, line, p) : "";
  const gap = marketGap(p);
  const cols = companyOnly ? 8 : 10;
  return (
    <>
      {runLabel && (
        <tr>
          <td colSpan={cols} className="pt-2 text-micro font-semibold uppercase tracking-wider text-text-faint">
            {runLabel}
          </td>
        </tr>
      )}
      <tr className="border-b border-border/60 align-top">
        <th scope="row" className="num whitespace-nowrap py-1 pr-2 text-left font-normal text-text">
          {p.label}
          {p.prior && (
            <span className="block text-micro text-text-faint">
              vs {p.label.startsWith(TRAILING_PREFIX) ? TRAILING_PREFIX : ""}
              {qLabel(p.prior.q)}
            </span>
          )}
        </th>
        <td className="num whitespace-nowrap py-1 pr-2 text-right text-text" title={[how?.title, p.derivation, p.note].filter(Boolean).join(" · ") || undefined}>
          {krwBn(p.krwMn)}
          {how && <span className="ml-1 text-micro text-text-faint">{how.code}</span>}
          {p.flag && <span className={`block text-micro ${p.flag === "derived_restated_fy" || p.flag === "half" ? "text-text-faint" : "text-caution"}`}>{p.flag.replace(/_/g, " ")}</span>}
        </td>
        <td className="num py-1 pr-2 text-right text-text-dim">{p.fx == null ? "—" : Math.round(p.fx).toLocaleString("en-US")}</td>
        <td className="num whitespace-nowrap py-1 pr-2 text-right text-text-dim">{usdMn(p.usdMn)}</td>
        <td className={`num py-1 pr-2 text-right ${withheld ? "text-text-faint" : "text-text"}`}>{pct(p.yoy.usd)}</td>
        <td className={`num py-1 pr-2 text-right ${withheld ? "text-text-faint" : "text-text-dim"}`}>{pct(p.yoy.krw)}</td>
        {!companyOnly && (
          <>
            <td className="num py-1 pr-2 text-right">
              {p.market?.growth != null ? (
                <span className="text-text-dim">{pct(p.market.growth)}</span>
              ) : gap ? (
                <span className={gap.caution ? "text-caution" : "text-text-faint"} title={gap.text}>
                  {gap.caution ? "not read" : "before bank"}
                </span>
              ) : (
                <span className="text-text-faint">—</span>
              )}
            </td>
            <td className="num py-1 pr-2 text-right">
              {p.state === "compared" ? <span className={`font-semibold ${moveText(p.diffPp == null ? null : p.diffPp / 100)}`}>{pp(p.diffPp)}</span> : <span className="text-text-faint">—</span>}
            </td>
          </>
        )}
        <td className="max-w-[18rem] py-1 pr-2 text-micro leading-snug">
          {withheld ? (
            // A small base is no rate, not a break: its code is neutral; every other reason is amber.
            <span className={smallBaseOnly(p) ? "text-text-faint" : "text-caution"} title={why}>
              {codes.join(", ")}
              <span className="block text-text-faint">{why}</span>
            </span>
          ) : p.state === "compared" || p.state === "like_for_like" ? (
            <span className="text-text-faint">—</span>
          ) : (
            <span className={p.state === "market_withheld" || p.state === "fx_withheld" ? "text-caution" : "text-text-faint"}>{stateText(p.state)}</span>
          )}
        </td>
        <td className="max-w-[14rem] py-1 text-micro leading-snug">
          {src.href ? (
            <a href={src.href} target="_blank" rel="noopener noreferrer" title={p.source} className="whitespace-nowrap text-text-dim underline decoration-dotted underline-offset-2 hover:text-accent-2">
              {sourceLabel(p.source)}
            </a>
          ) : (
            <span className="text-text-faint">{src.text || (p.label.startsWith(TRAILING_PREFIX) ? "sum of the four quarters" : "—")}</span>
          )}
        </td>
      </tr>
    </>
  );
}
