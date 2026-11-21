"use client";

import type { CompanyEntry } from "@/lib/kbeauty/companyFold";
import { RESULTS_3Q26 } from "@/lib/kbeauty/companyResults3Q26";
import { actualsModel, type ActualsModel } from "@/lib/kbeauty/companyResultsView";
import type { CompaniesPayload } from "@/lib/kbeauty/useCompanies";

/**
 * A company's 3Q26 actuals (lib/kbeauty/companyResultsView.ts): revenue,
 * operating profit and net profit for the three months, KRW as filed with
 * USD beside it, and the change on 3Q25. Neutral ink throughout — a change is
 * a growth rate, and the tab colours only differences. Nothing when no
 * actuals are curated for the company.
 */
export function ActualsCell({ e, data, wide = false }: { e: CompanyEntry; data: CompaniesPayload; wide?: boolean }) {
  const m = actualsModel(e.companyId, data.fx);
  if (!m) return null;
  return (
    <dl title={m.title} className={`grid grid-cols-[auto_auto_auto_1fr] items-baseline gap-x-2 gap-y-0.5 text-micro leading-tight ${wide ? "mt-1 max-w-[24rem]" : ""}`}>
      {m.rows.map((r) => (
        <div key={r.id} className="contents">
          <dt className="whitespace-nowrap text-text-faint">{r.label}</dt>
          <dd className="num whitespace-nowrap text-right font-semibold text-text">{r.current.krw}</dd>
          <dd className="num whitespace-nowrap text-right text-text-faint">{r.current.usd ?? ""}</dd>
          <dd className={`text-right ${r.yoy.kind === "pct" ? "num whitespace-nowrap text-text" : "text-text-dim"}`}>{r.change}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The driver card's block: both quarters, the change, what net profit is, and the report it is read from. */
export function ActualsDetail({ m }: { m: ActualsModel }) {
  return (
    <div className="text-label leading-snug">
      <div className="max-w-full overflow-x-auto">
        <table className="border-collapse text-micro">
          <thead>
            <tr className="text-text-faint">
              <th scope="col" className="pr-2 text-left font-normal" />
              <th scope="col" className="pr-2 text-right font-normal">{RESULTS_3Q26.label}</th>
              <th scope="col" className="pr-2 text-right font-normal">{RESULTS_3Q26.priorLabel}</th>
              <th scope="col" className="text-right font-normal">Change, KRW</th>
            </tr>
          </thead>
          <tbody>
            {m.rows.map((r) => (
              <tr key={r.id} title={`As printed: ${r.row}`}>
                <th scope="row" className="whitespace-nowrap pr-2 text-left font-normal text-text-faint">
                  {r.label}
                </th>
                <td className="num whitespace-nowrap pr-2 text-right text-text">
                  {r.current.krw}
                  {r.current.usd && <span className="block text-text-faint">{r.current.usd}</span>}
                </td>
                <td className="num whitespace-nowrap pr-2 text-right text-text-dim">
                  {r.prior.krw}
                  {r.prior.usd && <span className="block text-text-faint">{r.prior.usd}</span>}
                </td>
                <td className={`text-right ${r.yoy.kind === "pct" ? "num whitespace-nowrap text-text" : "text-text-dim"}`}>{r.change}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-micro text-text-faint">
        Three months, consolidated; net profit {m.netProfitBasis}. USD at each quarter&rsquo;s average USD/KRW.
      </p>
      {m.note && <p className="mt-0.5 text-micro text-text-faint">{m.note}</p>}
      <p className="mt-0.5 text-micro text-text-faint">
        <a href={m.source.url} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted hover:text-text-dim">
          {m.source.label}
        </a>
      </p>
    </div>
  );
}
