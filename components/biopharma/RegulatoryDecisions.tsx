"use client";

import { useEffect, useMemo, useState } from "react";
import { useBiopharmaRegulatory, useBiopharmaRegulatoryMeta } from "@/lib/hooks";
import { useWatchlists } from "@/lib/useWatchlists";
import { SEVERITY_DOT, timeAgo } from "@/components/biopharma/trialChange/changeFormat";
import type { RegulatoryEvent, RegulatoryRunMeta } from "@/lib/biopharma/regulatoryTypes";
import { regulatoryTruncationNotice, type RegulatoryWindow } from "@/lib/biopharma/regulatoryWindow";

/**
 * Regulatory tab panel: official agency decisions (FDA approvals / label
 * expansions, EMA CHMP opinions) banked server-side by the regulatory cron —
 * shown ABOVE the regulatory NEWS lane (company-disclosed items). Facts only:
 * date, drug, sponsor, source link. No interpretation layer (Phase 1).
 *
 * Honest states (a false "no decisions" is worse than no panel):
 *   loading        → skeleton rows
 *   couldn't-load  → plain "couldn't check" (≠ "no decisions")
 *   no-runs-yet    → "bank is empty — first cron run pending" (≠ failure)
 *   empty-window   → "no FDA-published actions banked in this window" (+ CRL note)
 *   events         → lanes
 *   truncated      → "showing the most recent N" above the lanes (the route
 *                    hit its per-window cap; lane counts cover only those N)
 * A source with an error run says "couldn't check since {date}" in the strip —
 * the affected lane is NOT hidden, its staleness is disclosed.
 */

const SOURCE_LABEL: Record<string, string> = {
  fda_drugsfda: "FDA approvals",
  fda_press: "FDA press",
  ema_news: "EMA",
};

function freshnessLine(sources: RegulatoryRunMeta[]): { ok: string[]; failed: { label: string; since: string | null }[] } {
  const ok: string[] = [];
  const failed: { label: string; since: string | null }[] = [];
  for (const s of sources) {
    const label = SOURCE_LABEL[s.source] ?? s.source;
    if (s.status === "ok") ok.push(`${label} checked ${timeAgo(s.ranAt)}`);
    else failed.push({ label, since: s.ranAt });
  }
  return { ok, failed };
}

function Lane({ title, events }: { title: string; events: RegulatoryEvent[] }) {
  if (events.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2 px-1 pt-1">
        <span className="text-label uppercase tracking-wider text-text-faint">{title}</span>
        <span className="h-px flex-1 bg-border" />
      </div>
      {events.map((e) => (
        <div key={e.naturalKey} className="flex items-start gap-2 rounded-md border border-border bg-panel px-2.5 py-1.5">
          <span aria-hidden className={`mt-1.5 size-1.5 shrink-0 rounded-full ${SEVERITY_DOT[e.severity]}`} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="num shrink-0 text-label uppercase tracking-wider text-text-faint">{e.decisionDate}</span>
              {e.drugName && (
                <span className="text-xs font-semibold text-text">
                  {e.drugName}
                  {e.genericName ? <span className="ml-1 font-normal text-text-faint">({e.genericName})</span> : null}
                </span>
              )}
              {e.ticker && (
                <span className="rounded border border-border px-1 py-px text-meta font-semibold text-text-dim">{e.ticker}</span>
              )}
              <span className="rounded border border-border px-1 py-px text-meta uppercase tracking-wider text-text-faint">{e.agency}</span>
            </div>
            <p className={`mt-0.5 leading-snug text-text-dim ${e.drugName ? "text-data" : "text-xs"}`}>{e.label}</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-label text-text-faint">
              {e.sponsor && <span>{e.sponsor}</span>}
              {e.sourceUrl ? (
                <a href={e.sourceUrl} target="_blank" rel="noreferrer" className="underline decoration-dotted underline-offset-2 hover:text-text-dim">
                  {e.sourceName} ↗
                </a>
              ) : (
                <span>{e.sourceName}</span>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Shown only when the route reports `truncated`: the window holds more rows
 * than its server cap let through. Before this existed the 90d view silently
 * stopped 83 rows short (200 served of 283 banked) and presented its lane
 * counts as complete. Rendered whether or not the Watchlist filter leaves any
 * rows — a watched name's decision may be among the ones not served.
 */
export function RegulatoryTruncationNotice({
  shown,
  total,
  window,
  watchOnly,
}: {
  shown: number;
  total: number | null;
  window: RegulatoryWindow;
  watchOnly: boolean;
}) {
  const { lead, detail } = regulatoryTruncationNotice({ shown, total, window, watchOnly });
  return (
    <div role="status" className="rounded-md border border-accent-2/40 bg-panel px-2.5 py-2 text-data text-text-dim">
      <span className="font-semibold text-accent-2">{lead}</span>
      {detail}
    </div>
  );
}

export function RegulatoryDecisions({ scopeMine = false }: { scopeMine?: boolean }) {
  const [window, setWindow] = useState<"30d" | "90d">("30d");
  const [watchOnly, setWatchOnly] = useState(scopeMine);
  // The board-wide scope drives the default; the local toggle still works.
  useEffect(() => setWatchOnly(scopeMine), [scopeMine]);
  const { data, isLoading, isError } = useBiopharmaRegulatory(window);
  const meta = useBiopharmaRegulatoryMeta();
  const bioWatch = useWatchlists("biopharma");

  const events = useMemo(() => data?.events ?? [], [data]);
  const visible = useMemo(() => {
    if (!watchOnly) return events;
    const held = new Set(bioWatch.symbols);
    return events.filter((e) => e.ticker != null && held.has(e.ticker));
  }, [events, watchOnly, bioWatch.symbols]);

  const lanes = useMemo(() => {
    const approvals = visible.filter((e) => e.actionType === "new-approval" || e.actionType === "first-generic");
    const expansions = visible.filter((e) => e.actionType === "label-expansion" && e.agency === "FDA");
    const emaAndSafety = visible.filter((e) => e.agency === "EMA" || e.actionType === "safety-action");
    return { approvals, expansions, emaAndSafety };
  }, [visible]);

  const sources = meta.data?.sources ?? [];
  const fresh = useMemo(() => freshnessLine(sources), [sources]);
  const bankEmpty = !isLoading && !isError && events.length === 0;

  return (
    <section className="border-b border-border bg-panel/40 px-4 py-2.5">
      <div className="mx-auto max-w-3xl">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-label font-semibold uppercase tracking-wider text-text-dim">Agency decisions</span>
          <span className="text-meta uppercase tracking-wider text-text-faint">banked every 6h · official sources</span>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              aria-pressed={watchOnly}
              onClick={() => setWatchOnly((v) => !v)}
              className={`rounded px-1.5 py-0.5 text-label uppercase tracking-wider transition ${
                watchOnly ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
              }`}
              title="Show only decisions touching your Biopharma watchlist (client-side — the list never leaves the browser)"
            >
              Watchlist
            </button>
            <div className="flex items-center gap-0.5 rounded border border-border bg-panel p-0.5">
              {(["30d", "90d"] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  aria-pressed={window === w}
                  onClick={() => setWindow(w)}
                  className={`rounded px-1.5 py-0.5 text-label uppercase tracking-wider transition ${
                    window === w ? "bg-panel-2 text-text" : "text-text-faint hover:text-text"
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Freshness strip — per-source honesty. A failed source is disclosed,
            never smoothed into an all-clear. */}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-label text-text-faint">
          {meta.isLoading && <span>Checking source freshness…</span>}
          {!meta.isLoading && sources.length === 0 && (
            <span className="text-accent-2">Bank is empty — waiting for the first cron run. This is not a failure.</span>
          )}
          {fresh.ok.length > 0 && <span>{fresh.ok.join(" · ")}</span>}
          {fresh.failed.map((f) => (
            <span key={f.label} className="text-accent-2">
              {f.label}: couldn’t check{f.since ? ` since ${timeAgo(f.since)}` : ""}
            </span>
          ))}
        </div>

        <div className="mt-2 flex flex-col gap-2">
          {isLoading && <div className="px-1 py-2 text-data text-text-faint">Loading agency decisions…</div>}
          {isError && (
            <div className="rounded-md border border-accent-2/40 bg-panel px-2.5 py-2 text-data text-text-dim">
              <span className="font-semibold text-accent-2">Couldn’t check</span> — the decisions bank didn’t load. This
              is not “no decisions”; the regulatory news below is unaffected.
            </div>
          )}
          {bankEmpty && sources.length > 0 && (
            <div className="px-1 py-2 text-data text-text-faint">
              No agency-published actions banked in this window{watchOnly ? " for your watchlist" : ""}.
            </div>
          )}
          {!isLoading && !isError && data?.truncated === true && (
            <RegulatoryTruncationNotice
              shown={events.length}
              total={data.total ?? null}
              window={window}
              watchOnly={watchOnly}
            />
          )}
          {!isLoading && !isError && visible.length > 0 && (
            <>
              <Lane title={`New approvals · ${lanes.approvals.length}`} events={lanes.approvals} />
              <Lane title={`Label expansions · ${lanes.expansions.length}`} events={lanes.expansions} />
              <Lane title={`EMA opinions & safety · ${lanes.emaAndSafety.length}`} events={lanes.emaAndSafety} />
            </>
          )}
        </div>

        <p className="mt-2 px-1 text-label leading-snug text-text-faint">
          CRLs are company-disclosed (never published by FDA) and live in the news feed below. Designations
          (Breakthrough / Orphan) aren’t registry-tracked yet.
        </p>
      </div>
    </section>
  );
}
