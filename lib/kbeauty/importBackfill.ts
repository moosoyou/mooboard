import { runImportRefresh, type FetchText, type ImportObsRow, type ImportRefreshSummary, type ImportStore } from "./importRefresh";
import type { ImportObs } from "./importShare";

/**
 * The backfill's run — scripts/backfill-kb-imports.mjs is a thin shell around
 * this, so what --dry does is pinned by tests rather than read off a script.
 *
 * --dry PASSES DRY THROUGH. The refresh is run with `dry: true`, so it writes
 * nothing (no observation, no run row) and its summary says so: `dry: true`,
 * `upserted: 0`, and `toWrite` for the rows that differ from the bank. The
 * store it is handed can only read (a write would throw), and "the bank as it
 * would be after this run" is the bank as read, overlaid with the planned
 * writes the refresh reports (`onPlan`) — nothing is absorbed by a store that
 * pretends to write.
 *
 * WEIGHT FOLLOWS THE STORE. Like the cron, a backfill reads and writes weight
 * only once kb_import_obs has its kg column (scripts/kbeauty-imports-koreas-share.sql);
 * --dry asks the same store, so it predicts what the real run would write.
 * `kgOnly` (--kg) is the US's HS10 call alone, for weight, against the values
 * already stored.
 */

export interface ImportBackfillRun {
  dry: boolean;
  force: boolean;
  jpYears: number[];
  eu: boolean;
  /** The US calendar years (one Census call each); absent or empty: no US. */
  usYears?: number[];
  maxCalls: number;
  /** The US weight alone: the HS10 call per year, no HS4 call, no value changed (--kg). */
  kgOnly?: boolean;
}

const SOURCE_LABEL = { estat: "Japan", comext: "EU-27", census: "US" } as const;

export interface ImportBackfillResult {
  summary: ImportRefreshSummary;
  /** The bank after this run — with dry, as it WOULD be: the bank read, overlaid with every planned write. */
  bankAfter: () => Promise<ImportObs[]>;
  /** The closing line the script prints. */
  closing: string;
}

/** A store that reads from `base` (or holds nothing) and refuses every write. */
export function readOnlyImportStore(base: ImportStore | null): ImportStore {
  const refuse = async () => {
    throw new Error("dry run: the store is read-only");
  };
  return {
    readMonths: async (q) => (base ? base.readMonths(q) : []),
    readRuns: async (limit) => (base ? base.readRuns(limit) : []),
    kgStored: async () => (base?.kgStored ? base.kgStored() : false),
    upsertObs: refuse,
    putRun: refuse,
  };
}

const key = (r: { reporter: string; partner: string; period: string }) => `${r.reporter}|${r.partner}|${r.period}`;

/** The bank overlaid with planned writes: a planned row replaces the banked value of its key — and its weight, when the row carries one. */
export function overlayImportRows(banked: ImportObs[], planned: ImportObsRow[]): ImportObs[] {
  const merged = new Map<string, ImportObs>(banked.map((r) => [key(r), r]));
  for (const r of planned) {
    const obs: ImportObs = { reporter: r.reporter, partner: r.partner, period: r.period, value: r.value };
    merged.set(key(r), "kg" in r ? { ...obs, kg: r.kg ?? null } : obs);
  }
  return [...merged.values()];
}

/**
 * Whether the backfill exits 1: a store error, or a source in error, changed
 * in layout or refused — or the US stopped by the store with a key set
 * (scripts/kbeauty-imports-us.sql not run): nothing of it was stored. Without
 * a key the US is only skipped, with no call (the script says so before the
 * run, and `--only us` without one exits 1 before it), so a run that banks
 * Japan and the EU-27 succeeds. A dry run never fails on set-up.
 */
export function importBackfillFailed(summary: ImportRefreshSummary, o: { dry: boolean; censusKey?: string }): boolean {
  const usRefusedByStore = (s: ImportRefreshSummary["sources"][number]) => s.status === "not_configured" && !o.dry && Boolean(o.censusKey);
  return Boolean(summary.storeError) || summary.sources.some((s) => s.status === "error" || s.status === "layout_changed" || s.status === "refused" || usRefusedByStore(s));
}

export async function runImportBackfill(o: {
  run: ImportBackfillRun;
  /** The tables exist (importTablesReady). With dry and no tables, the run compares with an empty bank. */
  ready: boolean;
  store: ImportStore;
  readAll: () => Promise<ImportObs[]>;
  /** The Census API key (CENSUS_API_KEY); without it the US is `not_configured` and not called. */
  censusKey?: string;
  fetchText?: FetchText;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
}): Promise<ImportBackfillResult> {
  const { run } = o;
  const planned: ImportObsRow[] = [];
  const summary = await runImportRefresh({
    store: run.dry ? readOnlyImportStore(o.ready ? o.store : null) : o.store,
    jpYears: run.jpYears,
    eu: run.eu,
    usYears: run.usYears ?? [],
    censusKey: o.censusKey,
    dry: run.dry,
    force: run.force,
    maxCalls: run.maxCalls,
    usKgOnly: run.kgOnly === true,
    onPlan: (rows) => void planned.push(...rows),
    fetchText: o.fetchText,
    sleep: o.sleep,
    log: o.log,
  });
  const n = (x: number) => x.toLocaleString("en-US");
  const bySource = summary.sources.map((s) => `${SOURCE_LABEL[s.source]} ${n(s.toWrite)}`).join(", ");
  // A source that is not set up says why, after the counts: no key, or the US SQL not run.
  const unset = summary.sources.filter((s) => s.status === "not_configured").map((s) => ` ${SOURCE_LABEL[s.source]} not set up: ${s.note}.`).join("");
  // A store that can hold weight but has no kg column yet: the run read values only, as the cron does, and says so.
  const noWeight = o.ready && o.store.kgStored && !summary.kg && !summary.storeError ? " Weight not read: kb_import_obs has no kg column yet — run scripts/kbeauty-imports-koreas-share.sql." : "";
  const closing = run.dry
    ? `DRY RUN — nothing was written. ${n(summary.toWrite)} rows differ from the bank and would be written${bySource ? ` (${bySource})` : ""}${o.ready ? "" : "; the tables do not exist yet, so every row was compared with an empty bank"}.${unset}${noWeight}`
    : `${n(summary.upserted)} rows written${bySource ? ` (${bySource})` : ""}; ${summary.runsRecorded} run row${summary.runsRecorded === 1 ? "" : "s"} recorded.${unset}${noWeight}`;
  return {
    summary,
    bankAfter: run.dry ? async () => overlayImportRows(o.ready ? await o.readAll() : [], planned) : o.readAll,
    closing,
  };
}
