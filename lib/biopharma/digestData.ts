import "server-only";
import { unstable_cache } from "next/cache";
import { createSupabaseSnapshotStore } from "./snapshotStore.supabase";
import { keepUniverseChange } from "./activeFilter";
import { groupDigest, type DigestData } from "./digestGroup";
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

async function loadWindowedChanges(sinceIso: string): Promise<UniverseChange[]> {
  const store = createSupabaseSnapshotStore();
  const changes = await store.listChanges({ since: sinceIso, severities: ["high", "medium"], limit: FETCH_LIMIT });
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
