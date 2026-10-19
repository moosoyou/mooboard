import type { ZipHost } from "./importNfdh";
import { runImportRefresh, type FetchText, type ImportObsRow, type ImportQtrRow, type ImportRefreshSummary, type ImportStore } from "./importRefresh";
import type { ImportObs, ImportQtrObs } from "./importShare";
import type { Period } from "./tradePeriods";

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
 *
 * AUSTRALIA (--only au) is its NFDH files: the monthly one into kb_import_obs
 * and — when asked for (--part quarterly, or while its history is shown) — the
 * quarterly history into kb_import_qtr, whose planned writes are overlaid on
 * the quarters as read in the same way (`qtrsAfter`).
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
  /** Australia: the monthly NFDH file, and the quarterly history (--part quarterly, or with --only au while it is shown). */
  au?: boolean;
  auQuarterly?: boolean;
}

const SOURCE_LABEL = { estat: "Japan", comext: "EU-27", census: "US", nfdh: "Australia" } as const;

export interface ImportBackfillResult {
  summary: ImportRefreshSummary;
  /** The bank after this run — with dry, as it WOULD be: the bank read, overlaid with every planned write. */
  bankAfter: () => Promise<ImportObs[]>;
  /** The stored quarters after this run (kb_import_qtr), the same way. */
  qtrsAfter: () => Promise<ImportQtrObs[]>;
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
    fileBanked: async (source, tag) => (base?.fileBanked ? base.fileBanked(source, tag) : false),
    kgStored: async () => (base?.kgStored ? base.kgStored() : false),
    readQuarters: async (q) => (base?.readQuarters ? base.readQuarters(q) : []),
    upsertQtr: refuse,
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

/** The stored quarters overlaid with planned writes, as `overlayImportRows` does for months. */
export function overlayQtrRows(banked: ImportQtrObs[], planned: ImportQtrRow[]): ImportQtrObs[] {
  const k = (r: { reporter: string; partner: string; quarter: string }) => `${r.reporter}|${r.partner}|${r.quarter}`;
  const merged = new Map<string, ImportQtrObs>(banked.map((r) => [k(r), r]));
  for (const r of planned) merged.set(k(r), { reporter: r.reporter, partner: r.partner, quarter: r.quarter, value: r.value });
  return [...merged.values()];
}

/**
 * Whether the backfill exits 1: a store error, or a source in error, changed
 * in layout or refused — or the US stopped by the store with a key set
 * (scripts/kbeauty-imports-us.sql not run), or Australia stopped by the store
 * (scripts/kbeauty-imports-koreas-share.sql not run): nothing of it was stored. Without
 * a key the US is only skipped, with no call (the script says so before the
 * run, and `--only us` without one exits 1 before it), so a run that banks
 * Japan and the EU-27 succeeds. A dry run never fails on set-up.
 *
 * AUSTRALIA IS EVERY FILE ASKED FOR OR A FAILURE. Any end of Australia's run
 * but a whole read (`ok`) or nothing new (`up_to_date`) exits 1 — one file
 * read and another not, for any reason (no answer, a stream cut short, a
 * layout change, a throttle, the call cap: `partial`, `throttled`, …)
 * included, in a dry run too. While its quarterly history is not shown
 * (importRules.AU_QUARTERS_SHIPPED) `--only au` asks for the monthly file
 * alone, and the read route needs nothing else; once it is shown, the block
 * needs both — the read route then leaves Australia out whenever its months
 * have no quarters beside them — and `--only au` asks for both.
 */
export function importBackfillFailed(summary: ImportRefreshSummary, o: { dry: boolean; censusKey?: string }): boolean {
  // The US is not_configured without a key too (not a failure); Australia only when the store refuses it.
  const usRefusedByStore = (s: ImportRefreshSummary["sources"][number]) => s.status === "not_configured" && !o.dry && (s.source === "nfdh" || Boolean(o.censusKey));
  const auIncomplete = (s: ImportRefreshSummary["sources"][number]) => s.source === "nfdh" && s.status !== "ok" && s.status !== "up_to_date" && s.status !== "not_configured";
  return (
    Boolean(summary.storeError) ||
    summary.sources.some((s) => s.status === "error" || s.status === "layout_changed" || s.status === "refused" || usRefusedByStore(s) || auIncomplete(s))
  );
}

export async function runImportBackfill(o: {
  run: ImportBackfillRun;
  /** The tables exist (importTablesReady). With dry and no tables, the run compares with an empty bank. */
  ready: boolean;
  store: ImportStore;
  readAll: () => Promise<ImportObs[]>;
  /** Every stored quarter (kb_import_qtr); absent: none. */
  readQtrs?: () => Promise<ImportQtrObs[]>;
  /** Where the NFDH files are read from (default: the web). */
  zipHost?: ZipHost;
  /** The month Australia's monthly file must start with (default: the file's own, importSource.NFDH_MONTHLY_FROM); the tests' trimmed capture gives its own. */
  nfdhMonthlyFrom?: Period;
  /** The Census API key (CENSUS_API_KEY); without it the US is `not_configured` and not called. */
  censusKey?: string;
  fetchText?: FetchText;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
}): Promise<ImportBackfillResult> {
  const { run } = o;
  const planned: ImportObsRow[] = [];
  const plannedQtr: ImportQtrRow[] = [];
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
    au: run.au === true,
    auQuarterly: run.auQuarterly === true,
    zipHost: o.zipHost,
    nfdhMonthlyFrom: o.nfdhMonthlyFrom,
    onPlan: (rows) => void planned.push(...rows),
    onPlanQtr: (rows) => void plannedQtr.push(...rows),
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
    qtrsAfter: async () => {
      const stored = o.ready && o.readQtrs ? await o.readQtrs() : [];
      return run.dry ? overlayQtrRows(stored, plannedQtr) : stored;
    },
    closing,
  };
}
