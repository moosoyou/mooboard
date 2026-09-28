import "server-only";
import type { RegulatoryEvent, RegulatoryRunMeta, RegulatorySeverity } from "./regulatoryTypes";
import { getSupabaseAdmin } from "./supabaseClient";

/**
 * Supabase (Postgres) store for the regulatory tracker — the server-side bank
 * behind the snapshot cron and the public read routes. Persists ONLY: no
 * classification logic lives here (`regulatoryClassify` is the single source of
 * truth), and events are append-only (a regulatory action doesn't mutate; a new
 * run either discovers it or it was already banked).
 *
 * Tables (created out-of-band in Supabase):
 *   regulatory_events(id uuid pk default gen_random_uuid(),
 *                     natural_key text unique, agency text, action_type text,
 *                     severity text, drug_name text, generic_name text,
 *                     sponsor text, ticker text, label text,
 *                     indication_text text, decision_date date,
 *                     source_name text, source_url text, raw jsonb,
 *                     banked_at timestamptz default now())
 *   regulatory_runs(id uuid pk default gen_random_uuid(), source text,
 *                   ran_at timestamptz default now(), status text,
 *                   fetched int, new int, error text)
 *
 * Unconfigured Supabase reads as an empty bank. A FAILED events query throws:
 * degrading it to [] made the open route serve "no decisions" with a public
 * 15-minute CDN cache, so one transient Supabase error read as a quiet quarter
 * for up to 75 minutes. Thrown, it becomes the route's uncached 500 and the
 * panel's "Couldn't check" state. The run-log read still degrades quietly — the
 * meta route treats missing runs as unknown, not as healthy. Writes throw on
 * hard failure so the cron can log the per-source error in regulatory_runs
 * instead of a false success.
 */

const EVENTS = "regulatory_events";
const RUNS = "regulatory_runs";
/** Upsert chunk — a full run is a few hundred rows at most. */
const UPSERT_CHUNK = 200;

type EventRow = {
  natural_key: string;
  agency: string;
  action_type: string;
  severity: string;
  drug_name: string | null;
  generic_name: string | null;
  sponsor: string | null;
  ticker: string | null;
  label: string;
  indication_text: string | null;
  decision_date: string;
  source_name: string;
  source_url: string | null;
};

function toRow(e: RegulatoryEvent): EventRow {
  return {
    natural_key: e.naturalKey,
    agency: e.agency,
    action_type: e.actionType,
    severity: e.severity,
    drug_name: e.drugName,
    generic_name: e.genericName,
    sponsor: e.sponsor,
    ticker: e.ticker,
    label: e.label,
    indication_text: e.indicationText,
    decision_date: e.decisionDate,
    source_name: e.sourceName,
    source_url: e.sourceUrl,
  };
}

function fromRow(r: EventRow): RegulatoryEvent {
  return {
    naturalKey: r.natural_key,
    agency: r.agency as RegulatoryEvent["agency"],
    actionType: r.action_type as RegulatoryEvent["actionType"],
    severity: r.severity as RegulatorySeverity,
    drugName: r.drug_name,
    genericName: r.generic_name,
    sponsor: r.sponsor,
    ticker: r.ticker,
    label: r.label,
    indicationText: r.indication_text,
    decisionDate: r.decision_date,
    sourceName: r.source_name,
    sourceUrl: r.source_url,
  };
}

export interface SupabaseRegulatoryStore {
  /**
   * Insert events, ignoring natural-key duplicates. Returns the number of NEW
   * rows banked (supabase-js `ignoreDuplicates` returns only inserted rows), so
   * a rerun of the same window reports 0 new — idempotent by construction.
   * Throws on hard failure (the cron logs the error; never a silent loss).
   */
  putEvents(events: RegulatoryEvent[]): Promise<number>;
  /** Read banked events with decision_date >= sinceDate (yyyy-mm-dd), newest
   * first (natural_key breaks date ties). Server-fixed cap; optional severity
   * floor. `total` is the exact row count for the filter BEFORE the cap (null
   * if the server didn't report one) — the caller's only honest way to tell a
   * complete window from a clipped one. Degrades to { events: [], total: null }. */
  listEvents(opts: {
    sinceDate: string;
    severities?: RegulatorySeverity[];
    limit: number;
  }): Promise<{ events: RegulatoryEvent[]; total: number | null }>;
  /** Append one ingestion run-log row. Throws on hard failure. */
  putRun(run: { source: string; status: "ok" | "error"; fetched: number; new: number; error: string | null }): Promise<void>;
  /** Latest run per source, for the meta route's freshness states. Degrades to []. */
  listLatestRuns(limitPerSource: number): Promise<RegulatoryRunMeta[]>;
}

export function createSupabaseRegulatoryStore(): SupabaseRegulatoryStore {
  const db = getSupabaseAdmin();
  return {
    async putEvents(events) {
      if (!db) throw new Error("supabase unconfigured");
      if (events.length === 0) return 0;
      let inserted = 0;
      for (let i = 0; i < events.length; i += UPSERT_CHUNK) {
        const rows = events.slice(i, i + UPSERT_CHUNK).map((e) => ({ ...toRow(e), raw: e }));
        const { data, error } = await db
          .from(EVENTS)
          .upsert(rows, { onConflict: "natural_key", ignoreDuplicates: true })
          .select("natural_key");
        if (error) throw new Error(`putEvents: ${error.message}`);
        inserted += data?.length ?? 0;
      }
      return inserted;
    },

    async listEvents({ sinceDate, severities, limit }) {
      if (!db) return { events: [], total: null };
      let q = db
        .from(EVENTS)
        .select(
          "natural_key, agency, action_type, severity, drug_name, generic_name, sponsor, ticker, label, indication_text, decision_date, source_name, source_url",
          // The exact count rides on the same request (Content-Range) and is
          // what tells a complete window from a clipped one — a row count
          // can't, see isRegulatoryWindowTruncated.
          { count: "exact" },
        )
        .gte("decision_date", sinceDate)
        .order("decision_date", { ascending: false })
        // decision_date alone is not unique (up to 25 rows share a day), so
        // the rows at the cap boundary had no defined order and could swap in
        // and out between requests — 13 rows shared 2026-07-24, the date the
        // old 200-row cap cut through. natural_key is the table's unique key.
        .order("natural_key", { ascending: true })
        .limit(limit);
      if (severities && severities.length > 0) q = q.in("severity", severities);
      const { data, error, count } = await q;
      if (error) throw new Error(`listEvents: ${error.message}`);
      return { events: (data ?? []).map((r) => fromRow(r as EventRow)), total: count ?? null };
    },

    async putRun(run) {
      if (!db) throw new Error("supabase unconfigured");
      const { error } = await db.from(RUNS).insert({
        source: run.source,
        status: run.status,
        fetched: run.fetched,
        new: run.new,
        error: run.error,
      });
      if (error) throw new Error(`putRun: ${error.message}`);
    },

    async listLatestRuns(limitPerSource) {
      if (!db) return [];
      try {
        // Fetch a small recent window and reduce to the latest N per source —
        // cheaper than a lateral join and the run volume is tiny.
        const { data, error } = await db
          .from(RUNS)
          .select("source, ran_at, status, fetched, new, error")
          .order("ran_at", { ascending: false })
          .limit(90);
        if (error) return [];
        const bySource = new Map<string, RegulatoryRunMeta[]>();
        for (const r of data ?? []) {
          const arr = bySource.get(r.source) ?? [];
          if (arr.length < limitPerSource) {
            arr.push({
              source: r.source,
              ranAt: r.ran_at,
              status: r.status as "ok" | "error",
              fetched: r.fetched ?? 0,
              new: r.new ?? 0,
              error: r.error,
            });
            bySource.set(r.source, arr);
          }
        }
        return [...bySource.values()].flat();
      } catch {
        return [];
      }
    },
  };
}
