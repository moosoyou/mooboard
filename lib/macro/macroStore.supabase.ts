import "server-only";
import { getSupabaseAdmin } from "../biopharma/supabaseClient";
import type { MacroSnapshot } from "./macroSnapshot";
import type { MacroChange } from "./macroDiff";

/**
 * Server-only macro-regime store, mirroring the trial SnapshotStore shape but for
 * a SINGLE GLOBAL state per capture (no per-entity keys). Reuses the shared
 * service-role admin client. Provisioned schema:
 *
 *   macro_snapshot(captured_at timestamptz, payload jsonb)    -- one row per day
 *   macro_changes(id bigint, captured_at timestamptz, field text, kind text,
 *                 prev text, next text, severity text, detected_at timestamptz)
 *
 * WRITES fail loud (throw) when Supabase is unconfigured, so a misconfigured
 * cron surfaces a 500 rather than silently banking nothing. getLatestSnapshot
 * degrades to null (the cron treats it as cold-start, then the write fails loud
 * if truly unconfigured); listMacroChanges instead SURFACES failure (throws) so
 * the tile can tell "couldn't load" from a genuine empty — never a false
 * "no changes".
 */

const SNAPSHOTS = "macro_snapshot";
const CHANGES = "macro_changes";

type ChangeRow = {
  captured_at: string;
  detected_at: string;
  field: string;
  kind: string;
  prev: string;
  next: string;
  severity: string;
};

function toChangeRow(c: MacroChange): ChangeRow {
  // For a macro change, capture time == detection time (the snapshot's close).
  return {
    captured_at: c.detectedAt,
    detected_at: c.detectedAt,
    field: c.field,
    kind: c.kind,
    prev: c.prev,
    next: c.next,
    severity: c.severity,
  };
}

function fromChangeRow(r: ChangeRow): MacroChange {
  return {
    detectedAt: r.detected_at,
    field: r.field,
    kind: r.kind as MacroChange["kind"],
    prev: r.prev,
    next: r.next,
    severity: r.severity as MacroChange["severity"],
  };
}

export interface MacroStore {
  /** Most recent banked snapshot (the diff's `prev`), or null when none/unconfigured. */
  getLatestSnapshot(): Promise<MacroSnapshot | null>;
  putMacroSnapshot(s: MacroSnapshot): Promise<void>;
  appendMacroChanges(changes: MacroChange[]): Promise<void>;
  listMacroChanges(filter: { severities?: MacroChange["severity"][]; since?: string; limit?: number }): Promise<MacroChange[]>;
}

export function createMacroStore(): MacroStore {
  return {
    async getLatestSnapshot() {
      const db = getSupabaseAdmin();
      if (!db) return null;
      try {
        const { data, error } = await db
          .from(SNAPSHOTS)
          .select("payload")
          .order("captured_at", { ascending: false })
          .limit(1);
        if (error) return null;
        return (data as { payload: MacroSnapshot }[] | null)?.[0]?.payload ?? null;
      } catch {
        return null;
      }
    },

    async putMacroSnapshot(s) {
      const db = getSupabaseAdmin();
      if (!db) throw new Error("putMacroSnapshot: Supabase unconfigured");
      const { error } = await db.from(SNAPSHOTS).insert({ captured_at: s.capturedAt, payload: s });
      if (error) throw new Error(`putMacroSnapshot(${s.capturedAt}): ${error.message}`);
    },

    async appendMacroChanges(changes) {
      if (!changes.length) return;
      const db = getSupabaseAdmin();
      if (!db) throw new Error("appendMacroChanges: Supabase unconfigured");
      const { error } = await db.from(CHANGES).insert(changes.map(toChangeRow));
      if (error) throw new Error(`appendMacroChanges(${changes.length}): ${error.message}`);
    },

    async listMacroChanges(filter) {
      // Surface failure (throw) rather than degrade to [] — the read route turns
      // it into a 500 so the tile shows an honest "couldn't load" instead of a
      // FALSE "no changes". Only a genuine empty table returns [].
      const db = getSupabaseAdmin();
      if (!db) throw new Error("listMacroChanges: Supabase unconfigured");
      let q = db.from(CHANGES).select("*");
      if (filter.since) q = q.gte("detected_at", filter.since);
      if (filter.severities?.length) q = q.in("severity", filter.severities);
      q = q.order("detected_at", { ascending: false });
      if (filter.limit != null) q = q.limit(filter.limit);
      const { data, error } = await q;
      if (error) throw new Error(`listMacroChanges: ${error.message}`);
      return ((data as ChangeRow[]) ?? []).map(fromChangeRow);
    },
  };
}
