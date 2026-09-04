"use client";

import { PipelineChangesLede } from "./PipelineChangesLede";
import { useState } from "react";
import { usePipeline } from "@/lib/hooks";
import { SymbolSearch } from "@/components/SymbolSearch";
import { PresetMenu } from "@/components/PresetMenu";
import { ClearUniverseButton } from "./ClearUniverseButton";
import { PRESETS } from "@/lib/presets";
import type { PipelineProgram } from "@/lib/biopharma/pipelineStats";
import { PipelineMatrix } from "./PipelineMatrix";
import { TrialDrawer } from "./TrialDrawer";

// Quick-pick large-caps when the biopharma watchlist is empty, so the tab is
// useful immediately (viewing only — these aren't added to the watchlist).
const SUGGESTED = ["LLY", "MRK", "PFE", "NVO", "ABBV", "JNJ"];

const BIO_PRESETS = PRESETS.filter((p) => p.class === "biopharma");

interface WatchlistApi {
  symbols: string[];
  add: (s: string) => void;
  remove: (s: string) => void;
  loadPreset: (name: string, symbols: string[]) => void;
  clear: () => void;
}

export function BiopharmaPipeline({
  watchlist,
  symbol,
  onSelectSymbol,
}: {
  watchlist: WatchlistApi;
  /** Active company, driven by the URL (/biopharma/pipeline/[symbol]). Controlled
   * — so Back/Forward and deep links just work, with no remount. */
  symbol?: string;
  /** Called when the user picks a company; the parent updates the URL. */
  onSelectSymbol?: (symbol: string) => void;
}) {
  const symbols = watchlist.symbols;
  const hasList = symbols.length > 0;
  // When the list is empty, suggest large-caps for browsing (view-only). A
  // deep-linked / selected company always appears as a chip even if untracked.
  const base = hasList ? symbols : SUGGESTED;
  const active = symbol ?? base[0] ?? null;
  const tickers = active && !base.includes(active) ? [active, ...base] : base;
  const pipeline = usePipeline(active);
  const [openProgram, setOpenProgram] = useState<PipelineProgram | null>(null);
  const select = (s: string) => onSelectSymbol?.(s);
  // Removing the active company falls back to another tracked name (or clears).
  const removeTicker = (t: string) => {
    watchlist.remove(t);
    if (t === active) onSelectSymbol?.(base.find((s) => s !== t) ?? "");
  };

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 pb-16 pt-3">
      <div className="rounded-lg border border-border bg-panel-2/40 p-3">
        <div className="text-label font-semibold uppercase tracking-wider text-text-dim">Clinical pipeline</div>
        <p className="mt-1 max-w-3xl text-xs leading-snug text-text-faint">
          Active registered <span className="text-text-dim">Phase 1–3 programs</span> by asset and indication, derived
          from ClinicalTrials.gov — pick a company below. Not the official IR pipeline (no preclinical or undisclosed
          assets); each indication links to its trial.
        </p>
      </div>

      {/* What moved — banked nightly and diffed one level above trial changes:
          programs advancing, assets entering or leaving the active registry.
          Scoped to the tracked names when a list exists. */}
      <PipelineChangesLede symbols={hasList ? symbols : []} />

      {/* Watchlist manager — same list that drives the Catalyst tab. Add/remove
          here too, then pick a name to view its pipeline. */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <span className="text-label uppercase tracking-wider text-text-faint">
          {hasList ? "Tracking" : "Suggested ·"}
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {tickers.map((t) =>
            hasList ? (
              <span
                key={t}
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-data font-medium ${
                  active === t ? "border-accent-2 bg-panel-2 text-text" : "border-border text-text-dim"
                }`}
              >
                <button onClick={() => select(t)} title={`View ${t} pipeline`} className="num">
                  {t}
                </button>
                <button
                  onClick={() => removeTicker(t)}
                  title={`Remove ${t}`}
                  aria-label={`Remove ${t} from biopharma watchlist`}
                  className="text-text-faint hover:text-down"
                >
                  ✕
                </button>
              </span>
            ) : (
              <button
                key={t}
                onClick={() => select(t)}
                aria-pressed={active === t}
                className={`num rounded border px-2 py-0.5 text-data font-medium ${
                  active === t ? "border-accent-2 bg-panel-2 text-text" : "border-border text-text-dim hover:text-text"
                }`}
              >
                {t}
              </button>
            ),
          )}
          {/* Clearing drops the selection back to the suggested view. */}
          <ClearUniverseButton
            count={symbols.length}
            onClear={() => {
              watchlist.clear();
              onSelectSymbol?.("");
            }}
            className="ml-1"
          />
        </div>

        <div className="ml-auto flex items-center gap-2">
          <PresetMenu
            presets={BIO_PRESETS}
            onLoad={(p) => watchlist.loadPreset(p.label, p.symbols)}
            onClear={watchlist.clear}
          />
          <div className="w-52">
            <SymbolSearch
              assetClass="equity"
              onSelect={(sym) => {
                watchlist.add(sym);
                select(sym);
              }}
            />
          </div>
        </div>
      </div>

      {!active ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center text-sm text-text-faint">
          Add a biopharma name above to see its pipeline.
        </div>
      ) : pipeline.isLoading ? (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center text-sm text-text-dim">
          Loading {active} pipeline…
        </div>
      ) : pipeline.data?.pipeline ? (
        <PipelineMatrix data={pipeline.data.pipeline} stickyLegend onOpenTrial={setOpenProgram} />
      ) : pipeline.data?.failed || pipeline.isError ? (
        // Couldn't load ≠ no programs — a transient CT.gov failure is stated
        // honestly (with a retry), never rendered as a false empty.
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center">
          <p className="text-sm text-text-dim">Couldn&apos;t load {active}&apos;s pipeline right now.</p>
          <p className="mt-1 text-xs text-text-faint">
            ClinicalTrials.gov may be busy or rate-limiting — this isn&apos;t a sign the company has no trials.
          </p>
          <button
            onClick={() => pipeline.refetch()}
            disabled={pipeline.isFetching}
            className="mt-3 rounded border border-border px-2.5 py-1 text-data uppercase tracking-wider text-text-dim hover:border-border-strong hover:text-text disabled:opacity-50"
          >
            {pipeline.isFetching ? "Retrying…" : "↻ Retry"}
          </button>
        </div>
      ) : (
        <div className="rounded-lg border border-border bg-panel px-4 py-8 text-center">
          <p className="text-sm text-text-dim">No registered Phase 1–3 programs for {active}.</p>
          <p className="mt-1 text-xs text-text-faint">
            This company may run few trials under its own name, or files them under a sponsor we don&apos;t yet map.
          </p>
        </div>
      )}

      <TrialDrawer
        program={openProgram}
        company={pipeline.data?.pipeline?.company ?? active ?? ""}
        symbol={active ?? ""}
        onClose={() => setOpenProgram(null)}
        onAddToWatch={watchlist.add}
        watched={active ? watchlist.symbols.includes(active) : false}
      />
    </div>
  );
}
