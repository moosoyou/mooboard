"use client";

import { useState } from "react";
import { usePipeline } from "@/lib/hooks";
import { PipelineMatrix } from "./PipelineMatrix";

// Quick-pick large-caps when the biopharma watchlist is empty, so the tab is
// useful immediately (viewing only — doesn't touch the watchlist).
const SUGGESTED = ["LLY", "MRK", "PFE", "NVO", "ABBV", "JNJ"];

export function BiopharmaPipeline({ symbols }: { symbols: string[] }) {
  const tickers = symbols.length ? symbols : SUGGESTED;
  const [selected, setSelected] = useState<string | null>(null);
  const active = selected ?? tickers[0] ?? null;
  const pipeline = usePipeline(active);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-3">
      <div className="rounded-lg border border-border bg-panel-2/40 p-3">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-text-dim">Clinical pipeline</div>
        <p className="mt-1 max-w-3xl text-[12px] leading-snug text-text-faint">
          Active registered <span className="text-text-dim">Phase 1–3 programs</span> by asset and indication, derived
          from ClinicalTrials.gov — pick a company below. Not the official IR pipeline (no preclinical or undisclosed
          assets); each indication links to its trial.
        </p>
      </div>

      {/* Company picker */}
      <div className="flex flex-wrap items-center gap-1.5">
        {symbols.length === 0 && (
          <span className="mr-1 text-[10px] uppercase tracking-wider text-text-faint">Suggested ·</span>
        )}
        {tickers.map((t) => (
          <button
            key={t}
            onClick={() => setSelected(t)}
            aria-pressed={active === t}
            className={`num rounded border px-2 py-0.5 text-[11px] font-medium ${
              active === t ? "border-accent-2 bg-panel-2 text-text" : "border-border text-text-dim hover:text-text"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {!active ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center text-sm text-text-faint">
          Add biopharma names in the Catalyst tab to see their pipelines.
        </div>
      ) : pipeline.isLoading ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center text-sm text-text-dim">
          Loading {active} pipeline…
        </div>
      ) : pipeline.data ? (
        <PipelineMatrix data={pipeline.data} />
      ) : (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center">
          <p className="text-sm text-text-dim">No registered Phase 1–3 programs for {active}.</p>
          <p className="mt-1 text-xs text-text-faint">
            This company may run few trials under its own name, or files them under a sponsor we don&apos;t yet map.
          </p>
        </div>
      )}
    </div>
  );
}
