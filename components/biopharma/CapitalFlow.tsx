"use client";

import { useRef, useState } from "react";
import { buildBuyerFocusSummary, buildDealCrossLinks, filterDealsByBuyer, type CapitalFlowCrossLink } from "@/lib/biopharma/capitalFlowView";
import type { BuyerActivity, CapitalFlowDealBrief, CapitalFlowResponse, CapitalFlowWindow, HealthcareDeal, TherapeuticCategoryCell } from "@/lib/biopharma/capitalFlowTypes";
import type { CatalystCalendarRow } from "@/lib/biopharma/catalystCalendarTypes";
import type { BiopharmaEvent } from "@/lib/biopharma/types";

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

const LABEL_OVERRIDES: Record<string, string> = {
  adc: "ADC",
  ai: "AI",
  cns: "CNS",
  "m&a": "M&A",
  ma: "M&A",
  rna: "RNA",
};

function prettyLabel(value: string | null | undefined): string {
  if (!value) return "—";
  return value
    .split(/([-/])/g)
    .map((part) => {
      if (part === "-" || part === "/") return " ";
      const key = part.toLowerCase();
      return LABEL_OVERRIDES[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint: string }) {
  return (
    <div className="rounded-lg border border-border bg-panel px-3 py-2">
      <div className="num text-lg font-semibold text-text">{value}</div>
      <div className="mt-0.5 text-meta font-semibold uppercase tracking-wider text-text-faint">{label}</div>
      <div className="mt-1 line-clamp-2 text-label leading-snug text-text-faint">{hint}</div>
    </div>
  );
}

function CategoryCell({ cell }: { cell: TherapeuticCategoryCell }) {
  return (
    <div className="rounded-lg border border-border bg-panel p-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-label font-semibold uppercase tracking-wider text-text-dim">Therapeutic category</div>
          <div className="mt-0.5 text-sm font-semibold text-text">{prettyLabel(cell.therapeuticArea)}</div>
        </div>
        <div className="num rounded bg-accent-2/10 px-2 py-0.5 text-xs font-semibold text-accent-2">{pct(cell.shareOfDeals)}</div>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1 text-label text-text-faint">
        <div><span className="num text-text">{cell.dealCount}</span><br />deals</div>
        <div><span className="num text-text">{money(cell.totalValueUsd)}</span><br />value</div>
        <div><span className="text-text">{cell.topBuyer ?? "—"}</span><br />top buyer</div>
      </div>
      <div className="mt-2 text-meta uppercase tracking-wider text-accent-2/80">{cell.signal} · avg score {cell.avgQualityScore}</div>
    </div>
  );
}

function BuyerActivityCard({
  buyer,
  selected,
  onSelect,
}: {
  buyer: BuyerActivity;
  selected: boolean;
  onSelect: (buyer: string) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onSelect(buyer.buyer)}
      className={`flex h-full w-full appearance-none flex-col justify-start rounded-lg border p-2 text-left transition ${
        selected ? "border-accent-2/50 bg-accent-2/10" : "border-border bg-panel hover:border-accent-2/35 hover:bg-panel-2/40"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-label font-semibold uppercase tracking-wider text-text-dim">Strategic acquirer</div>
          <div className="mt-0.5 text-sm font-semibold text-text">{buyer.buyer}</div>
        </div>
        <div className="num rounded bg-panel-2 px-2 py-0.5 text-xs font-semibold text-text-dim">{pct(buyer.shareOfDeals)}</div>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1 text-label text-text-faint">
        <div><span className="num text-text">{buyer.dealCount}</span><br />deals</div>
        <div><span className="num text-text">{money(buyer.totalValueUsd)}</span><br />value</div>
        <div><span className="text-text">{prettyLabel(buyer.preferredTherapeuticArea)}</span><br />focus</div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-meta uppercase tracking-wider text-text-faint">
        <span>{prettyLabel(buyer.riskLabel)} · {prettyLabel(buyer.preferredModality)}</span>
        <span>Latest {new Date(buyer.latestDealAt).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" })}</span>
      </div>
      <div className="mt-2 text-meta uppercase tracking-wider text-accent-2/80">
        {selected ? "Filtering deal tape" : "Tap to focus deal tape"}
      </div>
    </button>
  );
}

function CrossLinkChips({ links }: { links: CapitalFlowCrossLink[] }) {
  if (links.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1 text-meta uppercase tracking-wider">
      {links.slice(0, 4).map((link) => (
        <a
          key={`${link.kind}-${link.side}-${link.matchKey}-${link.label}`}
          href={link.href}
          onClick={(event) => event.stopPropagation()}
          className="rounded border border-accent/25 bg-accent/10 px-1.5 py-0.5 text-accent hover:border-accent/45 hover:bg-accent/15"
          title={`${link.label} · ${link.sourceStatus}`}
        >
          {link.kind === "catalyst" ? "Catalyst linked" : "Tape linked"}
          <span className="ml-1 text-accent/70">{link.side}</span>
        </a>
      ))}
    </div>
  );
}

function DealCard({ deal, links, onSelect }: { deal: HealthcareDeal; links: CapitalFlowCrossLink[]; onSelect: (deal: HealthcareDeal) => void }) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open PM deal brief for ${deal.buyer} acquiring ${deal.seller}`}
      onClick={() => onSelect(deal)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect(deal);
        }
      }}
      className="cursor-pointer rounded-lg border border-border bg-panel p-3 transition-colors hover:border-accent-2/40 hover:bg-panel-2/40 focus:outline-none focus:ring-1 focus:ring-accent-2/50"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-label uppercase tracking-wider text-text-faint">{new Date(deal.announcedAt).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" })}</div>
          <div className="mt-0.5 text-sm font-semibold text-text">{deal.buyer} → {deal.seller}</div>
        </div>
        <div className="num rounded border border-accent-2/30 px-2 py-0.5 text-xs text-accent-2">{deal.scores.total}</div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1 text-meta uppercase tracking-wider">
        <span className="rounded bg-panel-2 px-1.5 py-0.5 text-text-dim">{prettyLabel(deal.dealType)}</span>
        <span className="rounded bg-panel-2 px-1.5 py-0.5 text-text-dim">{prettyLabel(deal.therapeuticArea)}</span>
        <span className="rounded bg-panel-2 px-1.5 py-0.5 text-text-dim">{prettyLabel(deal.riskLabel)}</span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 text-label text-text-faint sm:grid-cols-3">
        <div><span className="num text-text">{money(deal.totalValueUsd)}</span><br />deal value</div>
        <div><span className="text-text">{prettyLabel(deal.therapeuticArea)}</span><br />category</div>
        <div><span className="num text-text">{deal.scores.economicCommitment}</span><br />conviction</div>
      </div>
      <p className="mt-2 line-clamp-2 text-data leading-snug text-text-dim">{deal.pmReadThrough}</p>
      <CrossLinkChips links={links} />
      <div className="mt-2 flex items-center justify-between gap-2 text-meta uppercase tracking-wider text-text-faint">
        <a
          href={deal.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(event) => event.stopPropagation()}
          className="truncate text-accent-2 hover:underline"
        >
          {deal.sourceName} ↗
        </a>
        <button
          onClick={(event) => {
            event.stopPropagation();
            onSelect(deal);
          }}
          className="shrink-0 rounded border border-accent-2/30 px-2 py-1 text-accent-2 hover:bg-accent-2/10"
        >
          PM brief
        </button>
      </div>
    </div>
  );
}

function DealBriefDrawer({ deal, links, brief, loading, onClose }: { deal: HealthcareDeal; links: CapitalFlowCrossLink[]; brief: CapitalFlowDealBrief | null; loading: boolean; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60 p-2 backdrop-blur-sm sm:items-center sm:justify-center" onClick={onClose}>
      <div className="max-h-[88vh] w-full overflow-y-auto rounded-2xl border border-border bg-bg p-4 shadow-2xl sm:max-w-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-label font-semibold uppercase tracking-wider text-accent-2">Deal brief · source-grounded</div>
            <h3 className="mt-1 text-base font-semibold text-text">{deal.buyer} → {deal.seller}</h3>
            <div className="mt-1 text-label uppercase tracking-wider text-text-faint">{new Date(deal.announcedAt).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" })} · {money(deal.totalValueUsd)}</div>
            <CrossLinkChips links={links} />
          </div>
          <button onClick={onClose} className="rounded border border-border px-2 py-1 text-xs text-text-faint">Close</button>
        </div>
        {loading ? (
          <div className="mt-4 rounded-lg border border-border bg-panel p-4 text-sm text-text-dim">Loading source facts & interpretation…</div>
        ) : brief ? (
          <div className="mt-4 grid gap-2 text-xs leading-snug">
            {/* Facts — straight from the source, kept separate from interpretation. */}
            <div className="rounded-lg border border-accent-2/30 bg-accent-2/5 p-3">
              <div className="mb-1 text-meta font-semibold uppercase tracking-wider text-accent-2">Known from source</div>
              <ul className="list-disc space-y-0.5 pl-4 text-text-dim">
                {brief.knownFromSource.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </div>
            {/* Interpretation — explicitly not source fact; hypotheses are questions. */}
            <div className="px-0.5 text-meta uppercase tracking-wider text-text-faint">
              Interpretation — not source fact
            </div>
            {[
              ["Specific rationale & implication", brief.specificRationaleImplication],
              ["Key risk", brief.keyRisk],
              ["Watch next / diligence questions", brief.watchNext],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-border bg-panel p-3">
                <div className="mb-1 text-meta font-semibold uppercase tracking-wider text-text-faint">{label}</div>
                <div className="text-text-dim">{value}</div>
              </div>
            ))}
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-meta uppercase tracking-wider text-text-faint">
              <span>{brief.confidence === "llm" ? "LLM-generated interpretation · source-constrained" : "Deterministic interpretation · source-constrained"}</span>
              <a href={brief.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-accent-2 hover:underline">Source ↗</a>
            </div>
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-border bg-panel p-4 text-sm text-down">Brief unavailable.</div>
        )}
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
  biopharmaEvents = [],
  catalystRows = [],
  universe,
}: {
  /** When set, the deal list is narrowed to deals where the buyer or seller is
   *  one of these tickers. The headline stats and heatmaps are computed
   *  server-side over the full window and are NOT re-cut — stated in the UI
   *  rather than left for the reader to assume. */
  universe?: string[];
  data: CapitalFlowResponse | undefined;
  isLoading: boolean;
  isError: boolean;
  window: CapitalFlowWindow;
  onWindowChange: (window: CapitalFlowWindow) => void;
  biopharmaEvents?: BiopharmaEvent[];
  catalystRows?: CatalystCalendarRow[];
}) {
  const universeSet = new Set((universe ?? []).map((x) => x.trim().toUpperCase()));
  const allDeals = data?.deals ?? [];
  const deals = universe
    ? allDeals.filter(
        (d) =>
          (d.buyerTicker != null && universeSet.has(d.buyerTicker.toUpperCase())) ||
          (d.sellerTicker != null && universeSet.has(d.sellerTicker.toUpperCase())),
      )
    : allDeals;
  const scopedOut = universe ? allDeals.length - deals.length : 0;
  const categoryMix = data?.categoryMix ?? [];
  const [selectedBuyer, setSelectedBuyer] = useState<string | null>(null);
  const focusedDeals = filterDealsByBuyer(deals, selectedBuyer);
  const buyerFocusSummary = buildBuyerFocusSummary(deals, selectedBuyer);
  const crossLinksByDeal = new Map(deals.map((deal) => [deal.id, buildDealCrossLinks(deal, biopharmaEvents, catalystRows)]));
  const dealTapeRef = useRef<HTMLElement | null>(null);
  const [selectedDeal, setSelectedDeal] = useState<HealthcareDeal | null>(null);
  const [brief, setBrief] = useState<CapitalFlowDealBrief | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);

  function focusBuyer(nextBuyer: string) {
    setSelectedBuyer((current) => {
      const next = current === nextBuyer ? null : nextBuyer;
      if (next) {
        requestAnimationFrame(() => {
          dealTapeRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      }
      return next;
    });
  }

  async function openDealBrief(deal: HealthcareDeal) {
    setSelectedDeal(deal);
    setBrief(null);
    setBriefLoading(true);
    try {
      const res = await fetch("/api/biopharma/capital-flow/brief", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dealId: deal.id }),
      });
      const json = await res.json();
      setBrief(json.brief ?? null);
    } catch {
      setBrief(null);
    } finally {
      setBriefLoading(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-3 px-3 pb-16 pt-3 sm:px-4">
      <section className="rounded-xl border border-border bg-panel-2/40 p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-label font-semibold uppercase tracking-wider text-accent-2">Capital Flow</div>
            <h2 className="mt-1 text-sm font-semibold text-text">Global healthcare deal-flow cockpit</h2>
            <p className="mt-1 max-w-3xl text-data leading-snug text-text-faint">
              Structured view of BioPharma Dive M&A tracker rows, simplified for mobile around therapeutic category, buyer, target, deal value, and PM-style rationale.
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {WINDOWS.map((w) => (
              <button key={w} onClick={() => onWindowChange(w)} className={`rounded px-2 py-1 text-label uppercase tracking-wider ${window === w ? "bg-panel-2 text-text" : "text-text-faint hover:text-text"}`}>
                {w}
              </button>
            ))}
          </div>
        </div>
        {data && (
          <div className="mt-2 text-meta uppercase tracking-wider text-text-faint">
            {data.mode} · updated {ago(data.updatedAt)} · BioPharma Dive M&A tracker only · tap deal card for PM brief
          </div>
        )}
      </section>

      {isError ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center text-sm text-down">Failed to load Capital Flow.</div>
      ) : isLoading && !data ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center text-sm text-text-dim">Loading Capital Flow…</div>
      ) : !data || deals.length === 0 ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center">
          {universe && allDeals.length > 0 ? (
            // Scoped to zero is its own state: the window has deals, none among
            // the user's names — not an empty window, and not a failed load.
            <>
              <p className="text-sm text-text-dim">
                No deals among your {universe.length} name{universe.length === 1 ? "" : "s"} in this window.
              </p>
              <p className="mt-1 text-xs text-text-faint">
                {allDeals.length} deal{allDeals.length === 1 ? "" : "s"} in the full window — switch Scope to Global to see them.
              </p>
            </>
          ) : (
            <>
              <p className="text-sm text-text-dim">No structured deal-flow rows in this window yet.</p>
              <p className="mt-1 text-xs text-text-faint">V1 does not pad random headlines; BioPharma Dive historical M&A seeding is queued for the next phase.</p>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="deals" value={data.stats.totalDeals} hint="BioPharma Dive M&A tracker rows in the selected window." />
            <Stat label="deal value" value={money(data.stats.disclosedTotalUsd)} hint="Disclosed headline consideration from tracker fields." />
            <Stat label="top category" value={prettyLabel(data.stats.hottestTherapeuticArea)} hint="Most frequent therapeutic category in the selected window." />
            <Stat label="risk appetite" value={prettyLabel(data.stats.riskLabel)} hint="Aggregate signal from transaction size and score, not a recommendation." />
          </div>

          <section className="rounded-xl border border-border bg-bg/35 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-label font-semibold uppercase tracking-wider text-text-dim">YTD progress frame</div>
                <div className="mt-0.5 text-label text-text-faint">Current year progress vs comparable prior-year tape; useful for judging whether the M&A cycle is tracking ahead or fading.</div>
              </div>
              <div className="rounded bg-accent-2/10 px-2 py-1 text-label font-semibold uppercase tracking-wider text-accent-2">
                {prettyLabel(data.ytdFrame.progressSignal)} · {pct(data.ytdFrame.elapsedYearPct)} elapsed
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label={`${data.ytdFrame.currentYear} YTD deals`} value={data.ytdFrame.ytd.dealCount} hint={`YoY vs comparable YTD: ${signedPct(data.ytdFrame.dealCountYoY)}.`} />
              <Stat label="YTD value" value={money(data.ytdFrame.ytd.totalValueUsd)} hint={`YoY value: ${signedPct(data.ytdFrame.totalValueYoY)}; disclosed only.`} />
              <Stat label="implied FY deals" value={data.ytdFrame.impliedFullYearDealCount} hint={`Pace vs prior full-year: ${signedPct(data.ytdFrame.paceVsPriorFullYearDeals)}.`} />
              <Stat label="implied FY value" value={money(data.ytdFrame.impliedFullYearTotalValueUsd)} hint={`Pace vs prior full-year: ${signedPct(data.ytdFrame.paceVsPriorFullYearValue)}.`} />
            </div>
            <div className="mt-2 grid gap-2 text-label text-text-faint sm:grid-cols-3">
              <div className="rounded-lg border border-border bg-panel px-2 py-2"><span className="num text-text">{data.ytdFrame.priorYtd.dealCount}</span> deals / <span className="num text-text">{money(data.ytdFrame.priorYtd.totalValueUsd)}</span><br />prior comparable YTD</div>
              <div className="rounded-lg border border-border bg-panel px-2 py-2"><span className="num text-text">{data.ytdFrame.priorFullYear.dealCount}</span> deals / <span className="num text-text">{money(data.ytdFrame.priorFullYear.totalValueUsd)}</span><br />prior full-year baseline</div>
              <div className="rounded-lg border border-border bg-panel px-2 py-2"><span className="text-text">{prettyLabel(data.ytdFrame.ytd.topTherapeuticArea)}</span><br />current YTD top category</div>
            </div>
          </section>

          <section className="rounded-xl border border-border bg-bg/35 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="text-label font-semibold uppercase tracking-wider text-text-dim">Therapeutic category mix</div>
              <div className="text-meta uppercase tracking-wider text-text-faint">count, value, and top buyer</div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {categoryMix.slice(0, 9).map((cell) => <CategoryCell key={cell.therapeuticArea} cell={cell} />)}
            </div>
          </section>

          <section className="rounded-xl border border-border bg-bg/35 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div>
                <div className="text-label font-semibold uppercase tracking-wider text-text-dim">Strategic acquirer map</div>
                <div className="mt-0.5 text-label text-text-faint">Buyer concentration from the same tracker rows: share of window, latest deal, preferred category, and risk posture.</div>
              </div>
              <div className="text-meta uppercase tracking-wider text-text-faint">no headline padding</div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {(data.buyerMap ?? []).slice(0, 8).map((buyer) => (
                <BuyerActivityCard
                  key={buyer.buyer}
                  buyer={buyer}
                  selected={selectedBuyer === buyer.buyer}
                  onSelect={focusBuyer}
                />
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-border bg-bg/35 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="text-label font-semibold uppercase tracking-wider text-text-dim">Annual M&A trend memory</div>
              <div className="text-meta uppercase tracking-wider text-text-faint">BioPharma Dive-backed historical lane</div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {(data.annualTrend ?? []).slice(0, 6).map((period) => (
                <div key={period.period} className="rounded-lg border border-border bg-panel p-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="num text-sm font-semibold text-text">{period.period}</div>
                    <div className="num rounded bg-panel-2 px-2 py-0.5 text-label text-text-dim">{period.dealCount} deals</div>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-1 text-label text-text-faint">
                    <div><span className="num text-text">{money(period.totalValueUsd)}</span><br />total</div>
                    <div><span className="num text-text">{pct(period.maShare)}</span><br />M&A</div>
                    <div><span className="text-text">{prettyLabel(period.topTherapeuticArea)}</span><br />top TA</div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-border bg-bg/35 p-3">
            <div className="mb-2 text-label font-semibold uppercase tracking-wider text-text-dim">Source lanes / evidence quality</div>
            <div className="grid gap-2 md:grid-cols-3">
              {data.sourceLanes.map((lane) => (
                <div key={lane.id} className="rounded-lg border border-border bg-panel px-2 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-label font-semibold text-text-dim">{lane.label}</span>
                    <span className="num rounded bg-panel-2 px-1.5 py-0.5 text-meta text-text-faint">{lane.rows}</span>
                  </div>
                  <div className="mt-1 text-meta uppercase tracking-wider text-accent-2/80">{lane.status}</div>
                  <p className="mt-1 line-clamp-2 text-label leading-snug text-text-faint">{lane.note}</p>
                </div>
              ))}
            </div>
          </section>

          <section ref={dealTapeRef} className="scroll-mt-20 rounded-xl border border-border bg-bg/35 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-label font-semibold uppercase tracking-wider text-text-dim">Deal tape</div>
                {universe && (
                  <div className="mt-0.5 text-label text-accent-2">
                    Scoped to your universe — {deals.length} of {allDeals.length} deal{allDeals.length === 1 ? "" : "s"} in this window
                    {scopedOut > 0 ? ` (${scopedOut} outside it)` : ""}. The stats above still reflect the full window.
                  </div>
                )}
                {selectedBuyer ? (
                  <div aria-live="polite" className="mt-0.5 text-label text-text-faint">Focused on {selectedBuyer}: {focusedDeals.length} deal{focusedDeals.length === 1 ? "" : "s"} in this window.</div>
                ) : (
                  <div className="mt-0.5 text-label text-text-faint">Showing tracker rows in the selected window.</div>
                )}
              </div>
              {selectedBuyer && (
                <button
                  type="button"
                  onClick={() => setSelectedBuyer(null)}
                  className="rounded border border-border px-2 py-1 text-label uppercase tracking-wider text-text-faint hover:border-accent-2/40 hover:text-text"
                >
                  Clear buyer focus
                </button>
              )}
            </div>
            {buyerFocusSummary && (
              <div className="mb-2 grid gap-2 rounded-lg border border-accent-2/20 bg-accent-2/5 p-2 text-label text-text-faint sm:grid-cols-4">
                <div><span className="num text-sm font-semibold text-text">{buyerFocusSummary.dealCount}</span><br />focused deals</div>
                <div><span className="num text-sm font-semibold text-text">{money(buyerFocusSummary.totalValueUsd)}</span><br />focused value</div>
                <div><span className="text-sm font-semibold text-text">{prettyLabel(buyerFocusSummary.topTherapeuticArea)}</span><br />top category</div>
                <div><span className="text-sm font-semibold text-text">{buyerFocusSummary.latestDealAt ? new Date(buyerFocusSummary.latestDealAt).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" }) : "—"}</span><br />latest deal</div>
              </div>
            )}
            <div className="grid gap-2">
              {focusedDeals.slice(0, 24).map((deal) => <DealCard key={deal.id} deal={deal} links={crossLinksByDeal.get(deal.id) ?? []} onSelect={openDealBrief} />)}
            </div>
          </section>
        </>
      )}
      {selectedDeal && <DealBriefDrawer deal={selectedDeal} links={crossLinksByDeal.get(selectedDeal.id) ?? []} brief={brief} loading={briefLoading} onClose={() => setSelectedDeal(null)} />}
    </div>
  );
}
