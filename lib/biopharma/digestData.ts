import "server-only";
import { unstable_cache } from "next/cache";
import { createSupabaseSnapshotStore } from "./snapshotStore.supabase";
import { keepUniverseChange } from "./activeFilter";
import { groupDigest, type DigestData } from "./digestGroup";
import { isoWeekRange, isoWeekId, enumerateWeeks } from "./isoWeek";
import type { UniverseChange } from "../../components/biopharma/trialChange/changeFormat";

/**
 * Weekly digest data for the public /digest page + OG card. Reuses the SAME
 * banked store + joins as the universe-changes route — no new read, no schema:
 * last-7-day high+medium changes, active-filtered (terminal-trial admin noise
 * dropped), joined to covered tickers + lead sponsor, then grouped (pure).
 *
 * Wrapped in the Next Data Cache with a STABLE key + 6h revalidate so the page
 * and the OG image share one cached result (and a crawler doesn't re-run the
 * Supabase read on every hit). The 7-day window is computed inside the cache
 * boundary, so it rolls forward each time the entry regenerates.
 */

const WINDOW_DAYS = 7;
const FETCH_LIMIT = 500;

export interface WeeklyDigest extends DigestData {
  /** ISO of the window start (now − 7d) at generation time. */
  weekStartIso: string;
  /** ISO of when this digest was generated. */
  generatedAtIso: string;
}

async function loadWindowedChanges(sinceIso: string, untilIso?: string): Promise<UniverseChange[]> {
  const store = createSupabaseSnapshotStore();
  const changes = await store.listChanges({
    since: sinceIso,
    until: untilIso,
    severities: ["high", "medium"],
    limit: FETCH_LIMIT,
  });
  if (changes.length === 0) return [];

  const nctIds = [...new Set(changes.map((c) => c.nctId))];
  // Drop admin edits on already-terminal trials, but keep the halting/completing
  // transition itself (same rule the universe feed applies at read time).
  const statuses = await store.getStatuses(nctIds);
  const active = changes.filter((c) => keepUniverseChange(c, statuses[c.nctId]));
  if (active.length === 0) return [];

  const keptIds = [...new Set(active.map((c) => c.nctId))];
  const [tickers, sponsors] = await Promise.all([store.getNctTickers(keptIds), store.getSponsors(keptIds)]);
  return active.map((c) => ({
    ...c,
    symbols: tickers[c.nctId] ?? [],
    sponsor: sponsors[c.nctId] ?? null,
  }));
}

export const getWeeklyDigest = unstable_cache(
  async (): Promise<WeeklyDigest> => {
    const now = Date.now();
    const weekStartIso = new Date(now - WINDOW_DAYS * 86_400_000).toISOString();
    const changes = await loadWindowedChanges(weekStartIso);
    return {
      ...groupDigest(changes),
      weekStartIso,
      generatedAtIso: new Date(now).toISOString(),
    };
  },
  ["seo-digest-v1"],
  { revalidate: 21600 },
);

// ─── Archive (permalinked calendar ISO weeks) ────────────────────────────────

export interface WeekDigest extends DigestData {
  weekId: string;
  /** Half-open [weekStartIso, weekEndIso) — Monday .. next Monday, UTC. */
  weekStartIso: string;
  weekEndIso: string;
  generatedAtIso: string;
}

/** Earliest banked change timestamp (ISO), cached; null when the store is empty
 * or unconfigured. Bounds the archive so no pre-banking week is ever surfaced. */
export const getEarliestChangeDate = unstable_cache(
  async (): Promise<string | null> => createSupabaseSnapshotStore().getEarliestChangeDate(),
  ["seo-digest-earliest-v1"],
  { revalidate: 21600 },
);

/**
 * Bounded digest for one ISO calendar week. Returns null for a malformed id.
 * Assumes the caller has already range-gated the week against
 * [earliest banked week, current week] — this fn just fetches + groups the
 * [start, end) window (reusing groupDigest verbatim). Cached per week id; past
 * weeks are near-immutable (only sponsor/ticker attribution can refine).
 */
export const getWeekDigest = unstable_cache(
  async (weekId: string): Promise<WeekDigest | null> => {
    const range = isoWeekRange(weekId);
    if (!range) return null;
    const changes = await loadWindowedChanges(range.startIso, range.endIso);
    return {
      ...groupDigest(changes),
      weekId,
      weekStartIso: range.startIso,
      weekEndIso: range.endIso,
      generatedAtIso: new Date(Date.now()).toISOString(),
    };
  },
  ["seo-digest-week-v1"],
  { revalidate: 21600 },
);

export interface DigestArchive {
  /** ISO week ids from the earliest banked week → the current week, ascending. */
  weeks: string[];
  earliestIso: string | null;
  currentWeekId: string;
  generatedAtIso: string;
}

/** The set of archivable weeks: earliest banked week → current week. Empty when
 * nothing is banked yet. The single source of truth for both the archive index
 * and the [week] route's range gate — so a week is listed iff it can 404-cleanly
 * be rendered. */
export const getDigestArchive = unstable_cache(
  async (): Promise<DigestArchive> => {
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const earliestIso = await createSupabaseSnapshotStore().getEarliestChangeDate();
    return {
      weeks: earliestIso ? enumerateWeeks(earliestIso, nowIso) : [],
      earliestIso,
      currentWeekId: isoWeekId(new Date(now)),
      generatedAtIso: nowIso,
    };
  },
  ["seo-digest-archive-v1"],
  { revalidate: 21600 },
);
