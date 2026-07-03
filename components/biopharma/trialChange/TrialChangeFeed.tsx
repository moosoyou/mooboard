"use client";

import { useMergedPinnedChanges } from "./usePinnedTrialChanges";
import { SEVERITY_DOT, fieldLabel, deltaText, timeAgo } from "./changeFormat";

/**
 * "What changed" feed for pinned trials — the local per-browser feed merged with
 * the Supabase-banked backfill. States the delta (field, prev→next, direction,
 * severity, when) with a CT.gov source link. No interpretation. A failed backfill
 * is surfaced honestly (never masked as "no changes").
 */
export function TrialChangeFeed({
  nctIds,
  refreshKey,
  limit = 30,
}: {
  nctIds: string[];
  refreshKey?: number;
  limit?: number;
}) {
  const { changes, localLoading, remoteLoading, remoteError } = useMergedPinnedChanges(nctIds, refreshKey);
  const loading = localLoading || remoteLoading;

  if (loading && changes.length === 0) {
    return <div className="px-3 py-6 text-center text-[11px] text-text-faint">Checking pinned trials for changes…</div>;
  }
  if (changes.length === 0) {
    return (
      <div className="px-3 py-6 text-center text-[11px] text-text-faint">
        {remoteError
          ? "Couldn’t load banked history — showing local only. No local changes yet."
          : "No tracked changes yet. Pin a trial to watch it; material registry changes will appear here."}
      </div>
    );
  }

  return (
    <>
      {remoteError && (
        <div className="border-b border-border/40 px-3 py-1.5 text-center text-[10px] text-accent-2">
          Couldn’t load banked history — showing local only.
        </div>
      )}
      <ul className="divide-y divide-border/40">
      {changes.slice(0, limit).map((c, i) => (
        <li key={`${c.nctId}-${c.field}-${c.detectedAt}-${i}`} className="flex items-start gap-2 px-3 py-2 text-[11px]">
          <span aria-hidden className={`mt-1 size-1.5 shrink-0 rounded-full ${SEVERITY_DOT[c.severity]}`} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-1.5">
              <span className="font-semibold text-text">{fieldLabel(c)}</span>
              <span className="text-text-dim">{deltaText(c)}</span>
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-text-faint">
              <a
                href={`https://clinicaltrials.gov/study/${c.nctId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-accent-2 hover:underline"
              >
                {c.nctId} ↗
              </a>
              <span>·</span>
              <span className="uppercase tracking-wider">{c.severity}</span>
              <span>·</span>
              <span>{timeAgo(c.detectedAt)}</span>
            </div>
          </div>
        </li>
      ))}
      </ul>
    </>
  );
}
