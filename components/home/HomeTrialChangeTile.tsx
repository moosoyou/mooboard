"use client";

import { useMemo } from "react";
import type { CSSProperties } from "react";
import type { MaterialChange } from "@/lib/biopharma/trialDiff";
import { usePinnedTrials } from "@/components/biopharma/trialChange/usePinnedTrials";
import { useTrialChangeDetection } from "@/components/biopharma/trialChange/useTrialChangeDetection";
import { useMergedPinnedChanges } from "@/components/biopharma/trialChange/usePinnedTrialChanges";
import { useSnapshotStoreReady } from "@/components/biopharma/trialChange/SnapshotStoreProvider";
import { useDetectionMeta } from "@/components/biopharma/trialChange/detectionMeta";
import { SEVERITY_DOT, fieldLabel, deltaText, timeAgo, severityRank } from "@/components/biopharma/trialChange/changeFormat";

/** A successful check older than this reads as "stale" — aligned with the CT.gov
 * ~6h cache cadence (checking more often surfaces nothing new). */
const STALE_MS = 6 * 60 * 60 * 1000;

type StateKind =
  | "no-pins"
  | "store-unavailable"
  | "changes"
  | "check-failed"
  | "initializing"
  | "unchecked"
  | "stale"
  | "clear";

const ACCENT: Record<StateKind, string> = {
  "no-pins": "--text-faint",
  "store-unavailable": "--accent-2",
  "changes": "--accent-3", // overridden to accent-2 when medium-only
  "check-failed": "--accent-2",
  "initializing": "--text-faint",
  "unchecked": "--accent-2",
  "stale": "--accent-2",
  "clear": "--up",
};

/**
 * Home-cockpit tile for the per-user trial change-detector. READ-ONLY on home:
 * it surfaces already-banked changes and NEVER auto-runs a detection pass on
 * mount (detection stays in the Biopharma panel) — `{ auto: false }` guarantees
 * opening the home wall fires no CT.gov requests. The honest states are the whole
 * point: a false "all clear" on the home screen is worse than no tile.
 *
 *   no-pins            → nothing to watch (distinct from "nothing changed")
 *   store-unavailable  → IndexedDB blocked → "couldn't check", never all-clear
 *   changes            → material (high+medium) changes banked → count + top rows
 *   check-failed       → last pass failed (offline/API) → "couldn't check"
 *   unchecked          → pinned but never checked on this device
 *   stale              → last good check is old → not presented as fresh all-clear
 *   clear              → pinned, recently checked, genuinely nothing material
 */
export function HomeTrialChangeTile({ onOpen, className }: { onOpen: () => void; className?: string }) {
  const { pins } = usePinnedTrials();
  // auto:false — home reads banked changes; it must not trigger detection on mount.
  const { detecting, ranAt, recheck } = useTrialChangeDetection(pins, { auto: false });
  // Local IndexedDB feed merged with the Supabase-banked backfill for the pins.
  const { changes, localLoading, remoteLoading, remoteError } = useMergedPinnedChanges(pins, ranAt);
  const loading = localLoading || remoteLoading;
  const ready = useSnapshotStoreReady();
  const meta = useDetectionMeta(ranAt);
  // Either source failing (local detect OR the Supabase backfill) means we can't
  // honestly claim all-clear when there are no material changes.
  const checkFailed = meta.lastOutcome === "fetch-failed" || remoteError;

  // Material = high+medium (low stays quiet, as in the panel/badge). Highest
  // severity first, then most recent.
  const material = useMemo(
    () =>
      changes
        .filter((c) => c.severity !== "low")
        .sort((a, b) => severityRank(b.severity) - severityRank(a.severity) || (a.detectedAt < b.detectedAt ? 1 : -1)),
    [changes],
  );
  const highCount = material.filter((c) => c.severity === "high").length;
  const topRows = material.slice(0, 2);

  const stale = meta.lastSuccessAt ? Date.now() - new Date(meta.lastSuccessAt).getTime() > STALE_MS : false;

  const state: StateKind =
    pins.length === 0
      ? "no-pins"
      : ready === false
        ? "store-unavailable"
        : material.length > 0
          ? "changes"
          : checkFailed
            ? "check-failed"
            : loading || ready === null
              ? "initializing"
              : meta.lastSuccessAt == null
                ? "unchecked"
                : stale
                  ? "stale"
                  : "clear";

  // Accent rail: high changes are red, medium-only amber; others per state.
  const accentVar = state === "changes" && highCount === 0 ? "--accent-2" : ACCENT[state];

  const freshnessNote =
    checkFailed
      ? meta.lastSuccessAt
        ? `Couldn’t check · good check ${timeAgo(meta.lastSuccessAt)}`
        : "Couldn’t check"
      : meta.lastSuccessAt
        ? `Checked ${timeAgo(meta.lastSuccessAt)}${stale ? " · may be stale" : ""}`
        : "Not checked yet";

  const showRecheck = state !== "no-pins" && state !== "store-unavailable";

  return (
    <section
      style={{ "--card-accent": `var(${accentVar})` } as CSSProperties}
      className={`relative flex min-h-[120px] flex-col gap-2 overflow-hidden rounded-xl border border-border bg-panel/60 p-4 backdrop-blur-md ${className ?? ""}`}
    >
      {/* Left identity rail — instrument colour, matches the cockpit modules. */}
      <span aria-hidden className="absolute inset-y-0 left-0 z-0 w-[3px] bg-[var(--card-accent)] opacity-50" />

      {/* Header: title + count + freshness */}
      <header className="relative z-[1] flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-[var(--card-accent)]" />
          <h3 className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-wider text-text-dim">Trial changes</h3>
          {material.length > 0 && (
            <span
              className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-px text-[9px] font-semibold ${
                highCount > 0 ? "border-accent-3/50 text-accent-3" : "border-accent-2/50 text-accent-2"
              }`}
            >
              ▲ {material.length}
            </span>
          )}
          {pins.length > 0 && (
            <span className="text-[9px] uppercase tracking-wider text-text-faint">{pins.length} pinned</span>
          )}
        </div>
        {state !== "no-pins" && (
          <span className="shrink-0 text-[10px] uppercase tracking-wider text-text-faint">{freshnessNote}</span>
        )}
      </header>

      {/* Body — state-dependent, honest */}
      <div className="relative z-[1] min-h-0 flex-1">
        {state === "no-pins" && (
          <Body line="No trials pinned." sub="Pin trials in Biopharma to track registry changes here." />
        )}
        {state === "store-unavailable" && (
          <Body
            tone="warn"
            line="Couldn’t check — change tracking unavailable in this browser."
            sub="Local storage is blocked (private mode / disabled). Changes can’t be tracked here."
          />
        )}
        {state === "check-failed" && (
          <Body
            tone="warn"
            line="Couldn’t check — offline or registry unavailable."
            sub={meta.lastSuccessAt ? `Showing the last good check (${timeAgo(meta.lastSuccessAt)}). Recheck when back online.` : "No successful check yet. Recheck when back online."}
          />
        )}
        {state === "initializing" && <Body line="Reading tracked changes…" />}
        {state === "unchecked" && (
          <Body
            tone="warn"
            line={`${pins.length} trial${pins.length === 1 ? "" : "s"} pinned · not checked yet.`}
            sub="Run a check to scan the registry for material changes."
          />
        )}
        {state === "stale" && (
          <Body
            tone="warn"
            line="No material changes as of the last check."
            sub={`Last good check ${meta.lastSuccessAt ? timeAgo(meta.lastSuccessAt) : "—"} — may be out of date. Recheck for the latest.`}
          />
        )}
        {state === "clear" && (
          <Body tone="ok" line="All clear — no material changes." sub={`Checked ${meta.lastSuccessAt ? timeAgo(meta.lastSuccessAt) : "recently"}.`} />
        )}
        {state === "changes" && (
          <div className="flex h-full flex-col gap-1.5">
            <p className="text-[12px] leading-snug text-text">
              <b className="num font-semibold">{material.length}</b> material change{material.length === 1 ? "" : "s"}
              {highCount > 0 ? <> · <span className="font-semibold text-accent-3">{highCount} high</span></> : null} on pinned trials.
            </p>
            <ul className="space-y-1">
              {topRows.map((c, i) => (
                <ChangeRow key={`${c.nctId}-${c.field}-${c.detectedAt}-${i}`} c={c} />
              ))}
            </ul>
            {material.length > topRows.length && (
              <p className="text-[10px] text-text-faint">+{material.length - topRows.length} more — open to view all</p>
            )}
          </div>
        )}
      </div>

      {/* Footer — actions (real buttons; this card is not a single button) */}
      <footer className="relative z-[1] flex items-center justify-between gap-2">
        {showRecheck ? (
          <button
            onClick={recheck}
            disabled={detecting}
            title="Check pinned trials for changes now"
            className="rounded border border-border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-text-faint hover:border-border-strong hover:text-text-dim disabled:opacity-50"
          >
            {detecting ? "Checking…" : "↻ Check now"}
          </button>
        ) : (
          <span />
        )}
        <button
          onClick={onOpen}
          className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-text-faint transition-colors hover:text-[var(--card-accent)]"
        >
          <span aria-hidden className="h-px w-3 bg-current opacity-60" />
          <span>{pins.length === 0 ? "Pin in Biopharma" : "Open Biopharma"}</span>
          <span aria-hidden>→</span>
        </button>
      </footer>
    </section>
  );
}

function Body({ line, sub, tone = "muted" }: { line: string; sub?: string; tone?: "muted" | "ok" | "warn" }) {
  const lineCls = tone === "ok" ? "text-text" : tone === "warn" ? "text-text" : "text-text-dim";
  return (
    <div className="flex h-full flex-col justify-center">
      <p className={`text-[12px] leading-snug ${lineCls}`}>{line}</p>
      {sub && <p className="mt-0.5 text-[11px] leading-snug text-text-faint">{sub}</p>}
    </div>
  );
}

function ChangeRow({ c }: { c: MaterialChange }) {
  return (
    <li className="flex items-baseline gap-1.5 text-[11px]">
      <span aria-hidden className={`mt-1 size-1.5 shrink-0 rounded-full ${SEVERITY_DOT[c.severity]}`} />
      <span className="num shrink-0 font-mono text-[10px] text-text-faint">{c.nctId}</span>
      <span className="shrink-0 font-semibold text-text">{fieldLabel(c)}</span>
      <span className="min-w-0 flex-1 truncate text-text-dim">{deltaText(c)}</span>
      <span className="shrink-0 font-mono text-[10px] text-text-faint">{timeAgo(c.detectedAt)}</span>
    </li>
  );
}
