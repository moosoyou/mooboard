"use client";

import { useMemo, useState } from "react";
import { usePipelineChanges, type BankedPipelineChange } from "@/lib/biopharma/usePipelineChanges";
import { describePipelineChange } from "@/lib/biopharma/pipelineDiff";
import { SEVERITY_DOT, timeAgo } from "./trialChange/changeFormat";

/**
 * What moved in the pipeline — the lede for the Pipeline tab.
 *
 * Trial changes diff individual registrations. This is one level up: a program
 * advancing to Phase 3, an asset entering or leaving the active registry, a new
 * indication opening. Banked nightly by the pipeline-snapshots cron and diffed
 * against each company's previous capture.
 *
 * FIVE STATES, never collapsed, because the empty ones mean different things:
 *   not provisioned — the tables have not been created yet (setup, not failure)
 *   couldn't load   — the store failed; NOT "nothing moved"
 *   nothing banked  — the cron has not produced a capture for these names
 *   baseline only   — one capture, so nothing to compare yet
 *   quiet           — two or more captures and genuinely no movement
 * Rendering "quiet" for any of the first four would be an all-clear nobody
 * earned.
 */

const KIND_GLYPH: Record<BankedPipelineChange["kind"], string> = {
  asset_new: "＋",
  asset_gone: "－",
  program_new: "＋",
  program_gone: "－",
  phase_up: "▲",
  phase_down: "▼",
};

export function PipelineChangesLede({ symbols }: { symbols: string[] }) {
  const q = usePipelineChanges(symbols);
  const [expanded, setExpanded] = useState(false);

  const state = useMemo(() => {
    if (q.isPending) return "loading" as const;
    if (q.isError) return "error" as const;
    const d = q.data;
    if (!d.provisioned) return "unprovisioned" as const;
    if (d.changes.length > 0) return "changes" as const;
    const caps = Object.values(d.captures);
    if (caps.length === 0) return "nothing-banked" as const;
    if (caps.every((c) => c.captures < 2)) return "baseline" as const;
    return "quiet" as const;
  }, [q.isPending, q.isError, q.data]);

  const changes = q.data?.changes ?? [];
  const high = changes.filter((c) => c.severity === "high").length;
  const shown = expanded ? changes : changes.slice(0, 4);
  const latest = useMemo(() => {
    const dates = Object.values(q.data?.captures ?? {}).map((c) => c.latest);
    return dates.length ? dates.sort().at(-1) : null;
  }, [q.data]);
  const scopeLabel = symbols.length ? `${symbols.length} tracked name${symbols.length === 1 ? "" : "s"}` : "covered universe";
  // Legacy noise the route filtered out (see pipeline-changes/route.ts), limited
  // to this scope — named so an absent AZN change reads as a rule, not a gap.
  const suppressed = q.data?.suppressed ?? null;
  const hiddenSymbols = suppressed
    ? symbols.length
      ? suppressed.symbols.filter((s) => symbols.some((t) => t.trim().toUpperCase() === s))
      : suppressed.symbols
    : [];

  return (
    <section className="rounded-lg border border-border bg-panel-2/40 px-3 py-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-label font-semibold uppercase tracking-wider text-text-dim">Pipeline changes</h3>
        <span className="text-micro uppercase tracking-wider text-text-faint">
          {scopeLabel}
          {latest ? ` · banked ${latest}` : ""}
        </span>
      </div>

      {state === "loading" && <p className="mt-1 text-xs text-text-faint">Reading banked pipelines…</p>}

      {state === "error" && (
        <p className="mt-1 text-xs text-accent-2">
          Couldn’t load pipeline changes — a failed read, not a quiet pipeline.
        </p>
      )}

      {state === "unprovisioned" && (
        <p className="mt-1 text-xs text-text-faint">
          Pipeline banking isn’t set up yet — run <span className="num text-text-dim">scripts/pipeline-tables.sql</span>{" "}
          once and the nightly cron starts capturing.
        </p>
      )}

      {state === "nothing-banked" && (
        <p className="mt-1 text-xs text-text-faint">
          No captures yet for {scopeLabel}. The cron banks nightly at 07:30 KST; movement appears after the second capture.
        </p>
      )}

      {state === "baseline" && (
        <p className="mt-1 text-xs text-text-faint">
          First capture banked{latest ? ` (${latest})` : ""} — nothing to compare against yet. Movement shows from the next capture.
        </p>
      )}

      {state === "quiet" && (
        <p className="mt-1 text-xs text-text-dim">
          No pipeline movement across {scopeLabel} between the last two captures.
        </p>
      )}

      {state === "changes" && (
        <>
          <p className="mt-1 text-xs leading-snug text-text">
            <b className="num">{changes.length}</b> pipeline change{changes.length === 1 ? "" : "s"}
            {high > 0 && (
              <>
                {" · "}
                <b className="num text-accent-3">{high} high</b>
              </>
            )}{" "}
            <span className="text-text-dim">across {scopeLabel}</span>
          </p>
          <ul className="mt-1.5 space-y-1">
            {shown.map((c, i) => (
              <li key={`${c.symbol}-${c.assetKey}-${c.indication ?? ""}-${c.kind}-${i}`} className="flex items-baseline gap-1.5 text-data">
                <span aria-hidden className={`mt-1 size-1.5 shrink-0 rounded-full ${SEVERITY_DOT[c.severity]}`} />
                <span className="num shrink-0 font-semibold text-text">{c.symbol}</span>
                <span aria-hidden className="shrink-0 text-text-faint">{KIND_GLYPH[c.kind]}</span>
                <span className="min-w-0 flex-1 truncate text-text-dim" title={describePipelineChange(c)}>
                  {describePipelineChange(c)}
                </span>
                <span className="num shrink-0 text-label text-text-faint">{timeAgo(c.detectedAt)}</span>
              </li>
            ))}
          </ul>
          {changes.length > 4 && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="mt-1.5 rounded border border-border px-2 py-0.5 text-micro uppercase tracking-wider text-text-faint hover:text-text-dim"
            >
              {expanded ? "Show fewer" : `+${changes.length - 4} more`}
            </button>
          )}
        </>
      )}

      {suppressed && hiddenSymbols.length > 0 && state !== "loading" && state !== "error" && (
        <p className="mt-1.5 text-micro leading-snug text-text-faint">
          Not shown: {hiddenSymbols.join(", ")} changes through {suppressed.through} — diffs between old registry reads
          (a partial 200-trial page, or the wrong sponsor query) that had to be re-baselined, not pipeline movement.
        </p>
      )}
    </section>
  );
}
