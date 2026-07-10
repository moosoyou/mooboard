import "server-only";
import type { SnapshotStore } from "./snapshotStore";
import type { TrialSnapshot } from "./trialSnapshot";
import type { MaterialChange } from "./trialDiff";
import { normalizeNctTickerPairs, type NctTickerPair } from "./nctTicker";
import { normalizeNctSponsorPairs, type NctSponsorPair } from "./nctSponsor";
import { getSupabaseAdmin } from "./supabaseClient";

/**
 * Supabase (Postgres) implementation of SnapshotStore — the server-side trial
 * history bank used by the headless snapshot cron. It sits behind the same
 * `SnapshotStore` seam the IndexedDB client store uses, and persists ONLY: it
 * does not re-implement any diff logic. `diffTrial` / `toTrialSnapshot` stay the
 * single source of truth; this store just reads/writes their inputs and outputs.
 *
 * Tables (created out-of-band in Supabase):
 *   trial_snapshots(nct_id PK, last_update_post_date text, captured_at text,
 *                   snapshot jsonb)
 *   trial_changes(nct_id text, field text, kind text, prev jsonb, next jsonb,
 *                 direction text, magnitude_days int, severity text,
 *                 detected_at text)
 *
 * Reads degrade quietly (null / [] / {}) when Supabase is unconfigured or a
 * query fails, mirroring the IndexedDB impl. Writes throw on hard failure so the
 * cron can account for the loss rather than silently dropping history.
 */

const SNAPSHOTS = "trial_snapshots";
const CHANGES = "trial_changes";
/** nct→ticker association table (nct_id, symbol) with a composite PK. Additive
 * mapping layer — lets banked NCT-keyed changes resolve to covered tickers. */
const NCT_TICKER = "nct_ticker";
/** nct→sponsor side table (nct_id, sponsor) with a composite PK. The trial's
 * lead-sponsor name — the universe feed's fallback label when an NCT has no
 * covered ticker. A side table like nct_ticker; the snapshot core is untouched. */
const NCT_SPONSOR = "nct_sponsor";
/** Bound the `in (...)` list per query so a large universe can't blow the URL. */
const IN_CHUNK = 200;
/** Rows per nct_ticker upsert — a full universe is a few thousand pairs. */
const TICKER_UPSERT_CHUNK = 500;

type SnapshotRow = {
  nct_id: string;
  last_update_post_date: string;
  captured_at: string;
  snapshot: TrialSnapshot;
};

type ChangeRow = {
  nct_id: string;
  field: string;
  kind: string;
  prev: string | number | null;
  next: string | number | null;
  direction: string | null;
  magnitude_days: number | null;
  severity: string;
  detected_at: string;
};

function toChangeRow(c: MaterialChange): ChangeRow {
  return {
    nct_id: c.nctId,
    field: c.field,
    kind: c.kind,
    prev: c.prev,
    next: c.next,
    direction: c.direction ?? null,
    magnitude_days: c.magnitudeDays ?? null,
    severity: c.severity,
    detected_at: c.detectedAt,
  };
}

function fromChangeRow(r: ChangeRow): MaterialChange {
  const m: MaterialChange = {
    nctId: r.nct_id,
    field: r.field,
    kind: r.kind as MaterialChange["kind"],
    prev: r.prev ?? null,
    next: r.next ?? null,
    severity: r.severity as MaterialChange["severity"],
    detectedAt: r.detected_at,
  };
  if (r.direction) m.direction = r.direction as MaterialChange["direction"];
  if (r.magnitude_days != null) m.magnitudeDays = r.magnitude_days;
  return m;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/**
 * The Supabase store plus one server-only extension: `getStamps`, a single-query
 * batch read of nct_id → last_update_post_date for the cron's universe
 * pre-filter. It is intentionally NOT on the shared `SnapshotStore` interface —
 * it's a server-side optimization, not part of the client-facing contract.
 */
export interface SupabaseSnapshotStore extends SnapshotStore {
  getStamps(nctIds: string[]): Promise<Record<string, string>>;
  /**
   * Upsert nct→ticker associations into `nct_ticker`. Idempotent on the
   * composite (nct_id, symbol) PK — a re-run (or an NCT reached via two covered
   * tickers) writes each pair exactly once. Server-only, additive; deliberately
   * NOT on the shared `SnapshotStore` interface (like `getStamps`). Returns the
   * count of distinct normalized pairs ensured in the table this call.
   */
  putNctTickers(pairs: NctTickerPair[]): Promise<number>;
  /**
   * Read the covered ticker(s) for each NCT from `nct_ticker` — nctId → symbols
   * (many-to-many). Powers the universe feed's symbol column. Server-only,
   * additive; degrades to {} when Supabase is unconfigured or a query fails.
   */
  getNctTickers(nctIds: string[]): Promise<Record<string, string[]>>;
  /**
   * Read each NCT's CURRENT overallStatus from its latest banked snapshot —
   * nctId → status string. Powers the universe feed's active-only filter (a
   * read-time join; the diff core and stored snapshots are untouched). Degrades
   * to {} when Supabase is unconfigured or a query fails.
   */
  getStatuses(nctIds: string[]): Promise<Record<string, string>>;
  /**
   * Upsert nct→sponsor (trial lead-sponsor name) into `nct_sponsor`. One sponsor
   * per NCT (nct_id PK — a rename refreshes on conflict). Server-only, additive
   * (a side table like nct_ticker; the snapshot core is untouched). Returns count.
   */
  putNctSponsors(pairs: NctSponsorPair[]): Promise<number>;
  /**
   * Read the lead-sponsor name for each NCT from `nct_sponsor` — nctId → sponsor
   * (one per NCT). Powers the universe feed's ticker → sponsor → "—" fallback.
   * Degrades to {} when Supabase is unconfigured or a query fails.
   */
  getSponsors(nctIds: string[]): Promise<Record<string, string>>;
  /**
   * Distinct covered NCT ids from `nct_ticker` — the CACHED universe. The bank
   * cron reads this (fast) instead of re-resolving the full pipeline cold every
   * run; a separate resolver job refreshes the cache. Paginated past PostgREST's
   * 1000-row cap; degrades to [] when unconfigured or a query fails.
   */
  getUniverseNctIds(): Promise<string[]>;
}

export function createSupabaseSnapshotStore(): SupabaseSnapshotStore {
  return {
    async getSnapshot(nctId) {
      const db = getSupabaseAdmin();
      if (!db) return null;
      try {
        const { data, error } = await db
          .from(SNAPSHOTS)
          .select("snapshot")
          .eq("nct_id", nctId)
          .maybeSingle();
        if (error || !data) return null;
        return (data as { snapshot: TrialSnapshot }).snapshot ?? null;
      } catch {
        return null;
      }
    },

    async putSnapshot(s) {
      const db = getSupabaseAdmin();
      if (!db) return;
      const row: SnapshotRow = {
        nct_id: s.nctId,
        last_update_post_date: s.lastUpdatePostDate,
        captured_at: s.capturedAt,
        snapshot: s,
      };
      const { error } = await db.from(SNAPSHOTS).upsert(row, { onConflict: "nct_id" });
      if (error) throw new Error(`putSnapshot(${s.nctId}): ${error.message}`);
    },

    async appendChanges(changes) {
      if (!changes.length) return;
      const db = getSupabaseAdmin();
      if (!db) return;
      const { error } = await db.from(CHANGES).insert(changes.map(toChangeRow));
      if (error) throw new Error(`appendChanges(${changes.length}): ${error.message}`);
    },

    async listChanges(filter) {
      const db = getSupabaseAdmin();
      if (!db) return [];
      try {
        const ids = filter.nctIds?.length ? [...new Set(filter.nctIds)] : null;
        // No id filter → one query; otherwise one query per id-chunk, merged.
        const idGroups = ids ? chunk(ids, IN_CHUNK) : [null];
        const all: ChangeRow[] = [];
        for (const group of idGroups) {
          let q = db.from(CHANGES).select("*");
          if (group) q = q.in("nct_id", group);
          if (filter.since) q = q.gte("detected_at", filter.since);
          if (filter.until) q = q.lt("detected_at", filter.until);
          if (filter.severities?.length) q = q.in("severity", filter.severities);
          q = q.order("detected_at", { ascending: false });
          if (filter.limit != null) q = q.limit(filter.limit);
          const { data, error } = await q;
          if (error) return [];
          all.push(...((data as ChangeRow[]) ?? []));
        }
        // Re-sort across chunks (each chunk is sorted, the union may not be).
        all.sort((a, b) => (a.detected_at < b.detected_at ? 1 : a.detected_at > b.detected_at ? -1 : 0));
        const out = all.map(fromChangeRow);
        // A per-query limit bounds each id-chunk; re-apply after the cross-chunk
        // merge so the caller's cap is exact (a no-op for the single-query path).
        return filter.limit != null ? out.slice(0, filter.limit) : out;
      } catch {
        return [];
      }
    },

    async getEarliestChangeDate() {
      const db = getSupabaseAdmin();
      if (!db) return null;
      try {
        // One cheap indexed read: the oldest banked change timestamp.
        const { data, error } = await db
          .from(CHANGES)
          .select("detected_at")
          .order("detected_at", { ascending: true })
          .limit(1);
        if (error) return null;
        return (data as { detected_at: string }[] | null)?.[0]?.detected_at ?? null;
      } catch {
        return null;
      }
    },

    async putNctTickers(pairs) {
      if (!pairs.length) return 0;
      const db = getSupabaseAdmin();
      if (!db) return 0;
      const rows = normalizeNctTickerPairs(pairs);
      if (!rows.length) return 0;
      let written = 0;
      for (const group of chunk(rows, TICKER_UPSERT_CHUNK)) {
        // ON CONFLICT DO NOTHING over the composite PK — idempotent, so a re-run
        // (or the same NCT reached via two tickers) never errors or duplicates.
        const { error } = await db
          .from(NCT_TICKER)
          .upsert(group, { onConflict: "nct_id,symbol", ignoreDuplicates: true });
        if (error) throw new Error(`putNctTickers(${group.length}): ${error.message}`);
        written += group.length;
      }
      return written;
    },

    async getStatuses(nctIds) {
      const db = getSupabaseAdmin();
      if (!db) return {};
      const ids = [...new Set(nctIds.map((s) => s.trim().toUpperCase()).filter(Boolean))];
      if (!ids.length) return {};
      try {
        const out: Record<string, string> = {};
        for (const group of chunk(ids, IN_CHUNK)) {
          const { data, error } = await db.from(SNAPSHOTS).select("nct_id,snapshot").in("nct_id", group);
          if (error) return out;
          for (const r of (data as { nct_id: string; snapshot: TrialSnapshot }[]) ?? []) {
            const st = r.snapshot?.overallStatus;
            if (st) out[r.nct_id] = st;
          }
        }
        return out;
      } catch {
        return {};
      }
    },

    async putNctSponsors(pairs) {
      if (!pairs.length) return 0;
      const db = getSupabaseAdmin();
      if (!db) return 0;
      const rows = normalizeNctSponsorPairs(pairs);
      if (!rows.length) return 0;
      let written = 0;
      for (const group of chunk(rows, TICKER_UPSERT_CHUNK)) {
        // ON CONFLICT (nct_id) DO UPDATE — one sponsor per NCT; a rename refreshes.
        const { error } = await db.from(NCT_SPONSOR).upsert(group, { onConflict: "nct_id" });
        if (error) throw new Error(`putNctSponsors(${group.length}): ${error.message}`);
        written += group.length;
      }
      return written;
    },

    async getSponsors(nctIds) {
      const db = getSupabaseAdmin();
      if (!db) return {};
      const ids = [...new Set(nctIds.map((s) => s.trim().toUpperCase()).filter(Boolean))];
      if (!ids.length) return {};
      try {
        const out: Record<string, string> = {};
        for (const group of chunk(ids, IN_CHUNK)) {
          const { data, error } = await db.from(NCT_SPONSOR).select("nct_id,sponsor").in("nct_id", group);
          if (error) return out;
          for (const r of (data as { nct_id: string; sponsor: string }[]) ?? []) {
            // One sponsor per NCT (first non-empty wins if a name was re-stated).
            if (r.sponsor && !(r.nct_id in out)) out[r.nct_id] = r.sponsor;
          }
        }
        return out;
      } catch {
        return {};
      }
    },

    async getNctTickers(nctIds) {
      const db = getSupabaseAdmin();
      if (!db) return {};
      const ids = [...new Set(nctIds.map((s) => s.trim().toUpperCase()).filter(Boolean))];
      if (!ids.length) return {};
      try {
        const out: Record<string, string[]> = {};
        for (const group of chunk(ids, IN_CHUNK)) {
          const { data, error } = await db.from(NCT_TICKER).select("nct_id,symbol").in("nct_id", group);
          if (error) return out;
          for (const r of (data as { nct_id: string; symbol: string }[]) ?? []) {
            (out[r.nct_id] ??= []).push(r.symbol);
          }
        }
        return out;
      } catch {
        return {};
      }
    },

    async getUniverseNctIds() {
      const db = getSupabaseAdmin();
      if (!db) return [];
      try {
        const ids = new Set<string>();
        const PAGE = 1000; // PostgREST default max-rows cap — paginate to get all.
        for (let offset = 0; ; offset += PAGE) {
          const { data, error } = await db.from(NCT_TICKER).select("nct_id").range(offset, offset + PAGE - 1);
          if (error) break;
          const rows = (data as { nct_id: string }[]) ?? [];
          for (const r of rows) if (r.nct_id) ids.add(r.nct_id.toUpperCase());
          if (rows.length < PAGE) break;
        }
        return [...ids];
      } catch {
        return [];
      }
    },

    async getStamps(nctIds) {
      const db = getSupabaseAdmin();
      if (!db) return {};
      const ids = [...new Set(nctIds.map((s) => s.trim().toUpperCase()).filter(Boolean))];
      if (!ids.length) return {};
      try {
        const out: Record<string, string> = {};
        for (const group of chunk(ids, IN_CHUNK)) {
          const { data, error } = await db
            .from(SNAPSHOTS)
            .select("nct_id,last_update_post_date")
            .in("nct_id", group);
          if (error) return out;
          for (const r of (data as Pick<SnapshotRow, "nct_id" | "last_update_post_date">[]) ?? []) {
            // Coerce a null stamp to "" so the row still registers as *seen* (key
            // present) — any real CT.gov date compares greater, so detection
            // re-fetches it rather than wrongly treating it as cold-start.
            out[r.nct_id] = r.last_update_post_date ?? "";
          }
        }
        return out;
      } catch {
        return {};
      }
    },
  };
}
