"use client";

import type { CapitalFlowResponse, CapitalFlowWindow, HealthcareDeal, HeatmapCell } from "@/lib/biopharma/capitalFlowTypes";

const WINDOWS: CapitalFlowWindow[] = ["30d", "90d", "6m", "ytd", "1y", "all"];

function money(value: number | null | undefined): string {
  if (!value) return "—";
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(value >= 10_000_000_000 ? 0 : 1)}B`;
  return `$${Math.round(value / 1_000_000)}M`;
}

function pct(value: number | null | undefined): string {
  if (value == null) return "—";
  return `${Math.round(value * 100)}%`;
}

function signedPct(value: number | null | undefined): string {
  if (value == null) return "—";
  const rounded = Math.round(value * 100);
  return `${rounded > 0 ? "+" : ""}${rounded}%`;
}

function ago(ms: number): string {
  const mins = Math.max(0, Math.floor((Date.now() - ms) / 60_000));
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint: string }) {
  return (
    <div className="rounded-lg border border-border bg-panel px-3 py-2">
      <div className="num text-lg font-semibold text-text">{value}</div>
      <div className="mt-0.5 text-[9px] font-semibold uppercase tracking-wider text-text-faint">{label}</div>
      <div className="mt-1 line-clamp-2 text-[10px] leading-snug text-text-faint">{hint}</div>
    </div>
  );
}

function HeatCell({ cell }: { cell: HeatmapCell }) {
  return (
    <div className="rounded-lg border border-border bg-panel p-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-text-dim">{cell.therapeuticArea}</div>
          <div className="mt-0.5 text-xs font-semibold text-text">{cell.modality}</div>
        </div>
        <div className="num rounded bg-accent-2/10 px-2 py-0.5 text-xs font-semibold text-accent-2">{cell.heatScore}</div>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1 text-[10px] text-text-faint">
        <div><span className="num text-text">{cell.dealCount}</span><br />deals</div>
        <div><span className="num text-text">{money(cell.upfrontUsd)}</span><br />upfront</div>
        <div><span className="num text-text">{money(cell.totalValueUsd)}</span><br />total</div>
      </div>
      <div className="mt-2 text-[9px] uppercase tracking-wider text-accent-2/80">{cell.signal} · {cell.dominantDealType}</div>
    </div>
  );
}

function DealCard({ deal }: { deal: HealthcareDeal }) {
  return (
    <div className="rounded-lg border border-border bg-panel p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-text-faint">{new Date(deal.announcedAt).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" })}</div>
          <div className="mt-0.5 text-sm font-semibold text-text">{deal.buyer} → {deal.seller}</div>
        </div>
        <div className="num rounded border border-accent-2/30 px-2 py-0.5 text-xs text-accent-2">{deal.scores.total}</div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1 text-[9px] uppercase tracking-wider">
        <span className="rounded bg-panel-2 px-1.5 py-0.5 text-text-dim">{deal.dealType}</span>
        <span className="rounded bg-panel-2 px-1.5 py-0.5 text-text-dim">{deal.modality}</span>
        <span className="rounded bg-panel-2 px-1.5 py-0.5 text-text-dim">{deal.therapeuticArea}</span>
        <span className="rounded bg-panel-2 px-1.5 py-0.5 text-text-dim">{deal.riskLabel}</span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 text-[10px] text-text-faint sm:grid-cols-4">
        <div><span className="num text-text">{money(deal.upfrontUsd)}</span><br />upfront</div>
        <div><span className="num text-text">{money(deal.totalValueUsd)}</span><br />total</div>
        <div><span className="num text-text">{deal.scores.economicCommitment}</span><br />economics</div>
        <div><span className="num text-text">{deal.scores.sourceQuality}</span><br />source</div>
      </div>
      <p className="mt-2 line-clamp-2 text-[11px] leading-snug text-text-dim">{deal.pmReadThrough}</p>
      <div className="mt-2 truncate text-[9px] uppercase tracking-wider text-text-faint">
        <a href={deal.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-accent-2 hover:underline">{deal.sourceName} ↗</a> · {deal.economicsQuality}
      </div>
    </div>
  );
}

export function CapitalFlow({
  data,
  isLoading,
  isError,
  window,
  onWindowChange,
}: {
  data: CapitalFlowResponse | undefined;
  isLoading: boolean;
  isError: boolean;
  window: CapitalFlowWindow;
  onWindowChange: (window: CapitalFlowWindow) => void;
}) {
  const deals = data?.deals ?? [];
  const heatmap = data?.heatmap ?? [];
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-3 px-3 py-3 sm:px-4">
      <section className="rounded-xl border border-border bg-panel-2/40 p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-accent-2">Capital Flow</div>
            <h2 className="mt-1 text-sm font-semibold text-text">Global healthcare deal-flow cockpit</h2>
            <p className="mt-1 max-w-3xl text-[11px] leading-snug text-text-faint">
              Structured view of M&A/licensing/collaboration signals, scored across source quality, economic commitment, strategic relevance, modality momentum, and risk appetite.
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {WINDOWS.map((w) => (
              <button key={w} onClick={() => onWindowChange(w)} className={`rounded px-2 py-1 text-[10px] uppercase tracking-wider ${window === w ? "bg-panel-2 text-text" : "text-text-faint hover:text-text"}`}>
                {w}
              </button>
            ))}
          </div>
        </div>
        {data && (
          <div className="mt-2 text-[9px] uppercase tracking-wider text-text-faint">
            {data.mode} · updated {ago(data.updatedAt)} · YTD frame + BioPharma Dive M&A backbone active for 6M/1Y/All trend memory
          </div>
        )}
      </section>

      {isError ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center text-sm text-down">Failed to load Capital Flow.</div>
      ) : isLoading && !data ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center text-sm text-text-dim">Loading Capital Flow…</div>
      ) : !data || deals.length === 0 ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center">
          <p className="text-sm text-text-dim">No structured deal-flow rows in this window yet.</p>
          <p className="mt-1 text-xs text-text-faint">V1 does not pad random headlines; BioPharma Dive historical M&A seeding is queued for the next phase.</p>
        </div>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="deals" value={data.stats.totalDeals} hint="Structured deal records, clustered from the feed." />
            <Stat label="total value" value={money(data.stats.disclosedTotalUsd)} hint="Disclosed headline value only; undisclosed terms excluded." />
            <Stat label="upfront" value={money(data.stats.disclosedUpfrontUsd)} hint="Visible upfront/initial commitment where stated." />
            <Stat label="risk appetite" value={data.stats.riskLabel} hint="Multi-factor aggregate, not a single judgment." />
            <Stat label="M&A share" value={pct(data.stats.maShare)} hint="Outright acquisition / merger share." />
            <Stat label="licensing share" value={pct(data.stats.licensingShare)} hint="Licensing and option structures." />
            <Stat label="official anchored" value={pct(data.stats.officialAnchoredShare)} hint="Official, filing, or wire-backed rows." />
            <Stat label="economics disclosed" value={pct(data.stats.disclosedEconomicsShare)} hint="Rows with at least partial stated economics." />
          </div>

          <section className="rounded-xl border border-border bg-bg/35 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-text-dim">YTD progress frame</div>
                <div className="mt-0.5 text-[10px] text-text-faint">Current year progress vs comparable prior-year tape; useful for judging whether the M&A cycle is tracking ahead or fading.</div>
              </div>
              <div className="rounded bg-accent-2/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-accent-2">
                {data.ytdFrame.progressSignal} · {pct(data.ytdFrame.elapsedYearPct)} elapsed
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label={`${data.ytdFrame.currentYear} YTD deals`} value={data.ytdFrame.ytd.dealCount} hint={`YoY vs comparable YTD: ${signedPct(data.ytdFrame.dealCountYoY)}.`} />
              <Stat label="YTD value" value={money(data.ytdFrame.ytd.totalValueUsd)} hint={`YoY value: ${signedPct(data.ytdFrame.totalValueYoY)}; disclosed only.`} />
              <Stat label="implied FY deals" value={data.ytdFrame.impliedFullYearDealCount} hint={`Pace vs prior full-year: ${signedPct(data.ytdFrame.paceVsPriorFullYearDeals)}.`} />
              <Stat label="implied FY value" value={money(data.ytdFrame.impliedFullYearTotalValueUsd)} hint={`Pace vs prior full-year: ${signedPct(data.ytdFrame.paceVsPriorFullYearValue)}.`} />
            </div>
            <div className="mt-2 grid gap-2 text-[10px] text-text-faint sm:grid-cols-3">
              <div className="rounded-lg border border-border bg-panel px-2 py-2"><span className="num text-text">{data.ytdFrame.priorYtd.dealCount}</span> deals / <span className="num text-text">{money(data.ytdFrame.priorYtd.totalValueUsd)}</span><br />prior comparable YTD</div>
              <div className="rounded-lg border border-border bg-panel px-2 py-2"><span className="num text-text">{data.ytdFrame.priorFullYear.dealCount}</span> deals / <span className="num text-text">{money(data.ytdFrame.priorFullYear.totalValueUsd)}</span><br />prior full-year baseline</div>
              <div className="rounded-lg border border-border bg-panel px-2 py-2"><span className="text-text">{data.ytdFrame.ytd.topTherapeuticArea ?? "—"}</span> / <span className="text-text">{data.ytdFrame.ytd.topModality ?? "—"}</span><br />current YTD top lane</div>
            </div>
          </section>

          <section className="rounded-xl border border-border bg-bg/35 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-text-dim">Modality × therapeutic-area heatmap</div>
              <div className="text-[9px] uppercase tracking-wider text-text-faint">top cells by heat score</div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {heatmap.slice(0, 9).map((cell) => <HeatCell key={`${cell.therapeuticArea}-${cell.modality}`} cell={cell} />)}
            </div>
          </section>

          <section className="rounded-xl border border-border bg-bg/35 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-text-dim">Annual M&A trend memory</div>
              <div className="text-[9px] uppercase tracking-wider text-text-faint">BioPharma Dive-backed historical lane</div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {(data.annualTrend ?? []).slice(0, 6).map((period) => (
                <div key={period.period} className="rounded-lg border border-border bg-panel p-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="num text-sm font-semibold text-text">{period.period}</div>
                    <div className="num rounded bg-panel-2 px-2 py-0.5 text-[10px] text-text-dim">{period.dealCount} deals</div>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-1 text-[10px] text-text-faint">
                    <div><span className="num text-text">{money(period.totalValueUsd)}</span><br />total</div>
                    <div><span className="num text-text">{pct(period.maShare)}</span><br />M&A</div>
                    <div><span className="text-text">{period.topTherapeuticArea ?? "—"}</span><br />top TA</div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-border bg-bg/35 p-3">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-text-dim">Source lanes / evidence quality</div>
            <div className="grid gap-2 md:grid-cols-3">
              {data.sourceLanes.map((lane) => (
                <div key={lane.id} className="rounded-lg border border-border bg-panel px-2 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold text-text-dim">{lane.label}</span>
                    <span className="num rounded bg-panel-2 px-1.5 py-0.5 text-[9px] text-text-faint">{lane.rows}</span>
                  </div>
                  <div className="mt-1 text-[9px] uppercase tracking-wider text-accent-2/80">{lane.status}</div>
                  <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-text-faint">{lane.note}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-border bg-bg/35 p-3">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-text-dim">Deal tape</div>
            <div className="grid gap-2">
              {deals.slice(0, 24).map((deal) => <DealCard key={deal.id} deal={deal} />)}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
