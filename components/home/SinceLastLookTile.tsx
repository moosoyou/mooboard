"use client";

import { useMemo } from "react";
import type { CSSProperties } from "react";
import { useLastSeen } from "@/lib/useLastSeen";
import { useWatchlists } from "@/lib/useWatchlists";
import { useUniverseChanges } from "@/components/biopharma/trialChange/useUniverseChanges";
import { usePipelineChanges } from "@/lib/biopharma/usePipelineChanges";
import { useMacroChanges } from "./useMacroChanges";
import { useLadders } from "@/lib/kbeauty/useLadders";
import { describeMovement, shelfLede } from "@/lib/kbeauty/shelfLede";
import { pathForKBeauty } from "@/lib/kbeauty/routeState";
import { timeAgo } from "@/components/biopharma/trialChange/changeFormat";

/**
 * What changed since you last looked — one line across every banked lane.
 *
 * Every lane on this board diffs and banks on its own cadence; this is the
 * place they meet. It answers the only question a daily open really has: did
 * anything move while I was away? Trials, pipelines, the macro regime and the
 * K-beauty shelf, each counted from the moment of the previous visit.
 *
 * The anchor is the PREVIOUS visit, not this one — useLastSeen hands back the
 * stored value and only then advances it, so the tile cannot compare a visit
 * against itself and always read "nothing".
 *
 * Every lane keeps its own honesty. A lane that failed to load says "couldn't
 * check" and is left OUT of the headline count rather than summed as zero —
 * "0 changes" with a dead lane behind it is an all-clear nobody earned. A first
 * visit has nothing to compare and says so.
 */
export function SinceLastLookTile({ onOpen, className }: { onOpen: (path: string) => void; className?: string }) {
  const { lastSeen, hydrated } = useLastSeen();
  const bioWatch = useWatchlists("biopharma");

  const trials = useUniverseChanges();
  const pipeline = usePipelineChanges(bioWatch.symbols, lastSeen ?? undefined);
  const macro = useMacroChanges();
  const shelf = useLadders();

  const sinceMs = lastSeen ? Date.parse(lastSeen) : null;
  const after = (iso: string) => sinceMs != null && Date.parse(iso) > sinceMs;

  const lanes = useMemo(() => {
    type Lane = { key: string; label: string; state: "ok" | "loading" | "error" | "unset"; count: number; detail?: string; path?: string };
    const out: Lane[] = [];

    // Trials — universe-wide banked registry changes.
    out.push({
      key: "trials",
      label: "trial change",
      state: trials.loading ? "loading" : trials.error ? "error" : "ok",
      count: trials.changes.filter((c) => after(c.detectedAt)).length,
      path: "/biopharma/universe",
    });

    // Pipeline — banked program moves. Unprovisioned is "not set up", not zero.
    const p = pipeline.data;
    out.push({
      key: "pipeline",
      label: "pipeline change",
      state: pipeline.isPending ? "loading" : pipeline.isError ? "error" : p && !p.provisioned ? "unset" : "ok",
      count: p?.changes.filter((c) => after(c.detectedAt)).length ?? 0,
      path: "/biopharma/pipeline",
    });

    // Regime — daily bucket flips.
    out.push({
      key: "regime",
      label: "regime flip",
      state: macro.loading ? "loading" : macro.error ? "error" : "ok",
      count: macro.changes.filter((c) => after(c.detectedAt)).length,
    });

    // K-beauty — the shelf lede, only if a capture landed since the last visit.
    const s = shelf.data;
    let shelfDetail: string | undefined;
    let shelfCount = 0;
    // The shelf capture carries a DATE, not a time. The collector runs at 07:00
    // KST, so the earliest a capture dated D can exist is the start of D in
    // Seoul. Anchoring on END of day counted this morning's capture as "since a
    // visit thirty seconds ago" — a change nobody missed. Start of day only
    // counts a capture whose Seoul date is later than the last visit.
    if (s?.latest && s.capturedAt && sinceMs != null && Date.parse(`${s.capturedAt}T00:00:00+09:00`) > sinceMs) {
      const lede = shelfLede(s.latest, s.prior);
      if (lede) {
        shelfCount = 1;
        shelfDetail = `${lede.top.brand} ${describeMovement(lede.top)}`;
      }
    }
    out.push({
      key: "shelf",
      label: "K-beauty move",
      state: shelf.isPending ? "loading" : shelf.isError ? "error" : "ok",
      count: shelfCount,
      detail: shelfDetail,
      // The lane is a rank move between the latest two captures, so it opens
      // the view of exactly that: Shelf · Movement, not the Overview.
      path: pathForKBeauty({ tab: "shelf", view: "movement" }),
    });
    return out;
  }, [trials, pipeline.data, pipeline.isPending, pipeline.isError, macro, shelf.data, shelf.isPending, shelf.isError, sinceMs]);

  const okLanes = lanes.filter((l) => l.state === "ok");
  const failed = lanes.filter((l) => l.state === "error");
  const total = okLanes.reduce((a, l) => a + l.count, 0);
  const anyLoading = lanes.some((l) => l.state === "loading");

  const state: "hydrating" | "first" | "loading" | "ready" = !hydrated
    ? "hydrating"
    : lastSeen == null
      ? "first"
      : anyLoading && total === 0
        ? "loading"
        : "ready";

  const accentVar = state === "ready" && total > 0 ? "--accent-3" : failed.length ? "--accent-2" : "--text-faint";

  return (
    <section
      style={{ "--card-accent": `var(${accentVar})` } as CSSProperties}
      className={`relative flex min-h-[96px] flex-col gap-2 overflow-hidden rounded-xl border border-border bg-panel/60 p-4 backdrop-blur-md ${className ?? ""}`}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 z-0 w-[3px] bg-[var(--card-accent)] opacity-50" />

      <header className="relative z-[1] flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex items-center gap-2">
          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-[var(--card-accent)]" />
          <h3 className="whitespace-nowrap text-data font-semibold uppercase tracking-wider text-text-dim">Since you last looked</h3>
        </div>
        <span className="shrink-0 text-label uppercase tracking-wider text-text-faint">
          {lastSeen ? `Last visit ${timeAgo(lastSeen)}` : "First look"}
        </span>
      </header>

      <div className="relative z-[1]">
        {state === "hydrating" && <p className="text-xs text-text-faint">…</p>}

        {state === "first" && (
          <p className="text-xs leading-snug text-text-dim">
            Nothing to compare yet — from now on this tracks what moved between your visits.
          </p>
        )}

        {state === "loading" && <p className="text-xs text-text-faint">Checking every banked lane…</p>}

        {state === "ready" && (
          <div className="flex flex-col gap-1.5">
            <p className="text-xs leading-snug text-text">
              {total === 0 ? (
                <>Nothing moved across the lanes that could be checked.</>
              ) : (
                <>
                  <b className="num font-semibold">{total}</b> change{total === 1 ? "" : "s"} across{" "}
                  {okLanes.filter((l) => l.count > 0).length} lane{okLanes.filter((l) => l.count > 0).length === 1 ? "" : "s"}.
                </>
              )}
            </p>
            <ul className="flex flex-wrap items-center gap-1.5">
              {lanes.map((l) => {
                const cls =
                  l.state === "error"
                    ? "border-accent-2/50 text-accent-2"
                    : l.state === "unset" || l.state === "loading"
                      ? "border-border text-text-faint"
                      : l.count > 0
                        ? "border-accent-3/50 text-text"
                        : "border-border text-text-faint";
                const text =
                  l.state === "error"
                    ? `${l.label}s — couldn’t check`
                    : l.state === "unset"
                      ? `${l.label}s — not set up`
                      : l.state === "loading"
                        ? `${l.label}s — …`
                        : l.detail
                          ? l.detail
                          : `${l.count} ${l.label}${l.count === 1 ? "" : "s"}`;
                const inner = <span className="num">{text}</span>;
                return (
                  <li key={l.key}>
                    {l.path ? (
                      <button
                        type="button"
                        onClick={() => onOpen(l.path!)}
                        className={`rounded-full border px-2 py-0.5 text-label hover:border-border-strong ${cls}`}
                      >
                        {inner}
                      </button>
                    ) : (
                      <span className={`rounded-full border px-2 py-0.5 text-label ${cls}`}>{inner}</span>
                    )}
                  </li>
                );
              })}
            </ul>
            {failed.length > 0 && (
              <p className="text-label text-text-faint">
                The count leaves out lanes that couldn’t be checked — it is not a total.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
