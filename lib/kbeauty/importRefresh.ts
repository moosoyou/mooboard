import {
  COMEXT_FROM,
  IMPORT_CALL_GAP_MS,
  IMPORT_USER_AGENT,
  comextUrl,
  estatFileUrl,
  estatListingUrl,
  parseComextCsv,
  parseEstatCsv,
  parseEstatListing,
  pickEstatFile,
  type ImportCell,
  type ImportReporter,
  type ImportSourceId,
} from "./importSource";
import type { Period } from "./tradePeriods";

/**
 * One refresh of the import-share bank — the weekly cron and the backfill run
 * this same code (scripts/backfill-kb-imports.mjs loads it through jiti), so
 * no rule lives twice.
 *
 * PER SOURCE, IN ORDER: Japan (one listing per year asked for, then each
 * file not already banked), then the EU-27 (one Comext call). Calls to a host
 * are at least IMPORT_CALL_GAP_MS apart. A throttling answer (429, 403, 503)
 * stops that source at once — nothing is retried around it.
 *
 * WHAT IS WRITTEN. kb_import_obs keeps the LATEST value per (source, reporter,
 * partner, hs, period). For every month a file publishes, the writer compares
 * the file with the bank and upserts only what differs: a new or changed
 * value, and a 0 for a banked origin the file no longer lists for that month
 * (a re-statement to nothing). An unchanged re-read writes nothing.
 *
 * RESUMABLE. Each banked Japanese file is named in its run row as
 * "year:statInfId@update-date"; a later run that finds the same file in the
 * listing skips the download. A run stopped part-way (throttled, a call cap)
 * has already banked and named the years it finished, so the next run picks up
 * after them. `force` re-reads every file.
 *
 * LAYOUT CHANGES KEEP THE LAST BANK. A file the parser does not recognise
 * writes nothing; the run row says `layout_changed` and why.
 */

export type ImportRunStatus = "ok" | "up_to_date" | "partial" | "layout_changed" | "throttled" | "error" | "not_configured" | "not_published";

export interface ImportRunRow {
  source: ImportSourceId;
  status: ImportRunStatus;
  newestPeriod: Period | null;
  calls: number;
  /** Files banked by this run: "2026:000040507878@2026-09-29" (Japan), "comext@15/09/26 11:00:00" (EU). */
  files: string[];
  upserted: number;
  note: string | null;
  ranAt?: string;
}

export interface ImportObsRow {
  source: ImportSourceId;
  reporter: ImportReporter;
  partner: string;
  hs: "3304";
  period: Period;
  value: number;
  currency: "JPY" | "EUR";
}

export interface ImportStore {
  /** The banked value of every key for these months. */
  readMonths(q: { source: ImportSourceId; reporter: ImportReporter; periods: Period[] }): Promise<{ partner: string; period: Period; value: number }[]>;
  upsertObs(rows: ImportObsRow[]): Promise<void>;
  putRun(run: ImportRunRow): Promise<void>;
  /** Newest first. */
  readRuns(limit?: number): Promise<ImportRunRow[]>;
}

export interface FetchAnswer {
  status: number;
  text: string;
}

export type FetchText = (url: string) => Promise<FetchAnswer>;

/** The plain fetch the cron and the backfill use: a descriptive user agent and a timeout. */
export const defaultFetchText: FetchText = async (url) => {
  const res = await fetch(url, { headers: { "User-Agent": IMPORT_USER_AGENT }, signal: AbortSignal.timeout(90_000) });
  return { status: res.status, text: await res.text() };
};

export interface ImportRefreshOptions {
  store: ImportStore;
  /** Japan's calendar years to read (each its own file). Empty: skip Japan. */
  jpYears: number[];
  /** Read the EU-27. */
  eu: boolean;
  /** Read and compare, write nothing — not even a run row. */
  dry?: boolean;
  /** Re-read files already banked. */
  force?: boolean;
  /** Stop after this many calls. */
  maxCalls?: number;
  fetchText?: FetchText;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
}

export interface ImportSourceSummary extends ImportRunRow {
  /** Rows compared but already banked as they are. */
  unchanged: number;
}

export interface ImportRefreshSummary {
  sources: ImportSourceSummary[];
  calls: number;
  upserted: number;
  dry: boolean;
  /** A store failure — the run could not bank or log. */
  storeError?: string;
}

const THROTTLED = new Set([403, 429, 503]);

/** The Japanese years a scheduled run reads: this year, and last year too in January–March and November (when its final and revised files appear). KST. */
export function scheduledJpYears(now: Date): number[] {
  const kst = new Date(now.getTime() + 9 * 3_600_000);
  const y = kst.getUTCFullYear();
  const m = kst.getUTCMonth() + 1;
  return m <= 3 || m === 11 ? [y - 1, y] : [y];
}

/** The writes a parsed file needs against the bank: new or changed values, and zeros for origins the file dropped. */
export function planImportWrites(
  base: Omit<ImportObsRow, "partner" | "period" | "value">,
  cells: ImportCell[],
  published: Period[],
  banked: { partner: string; period: Period; value: number }[],
): { rows: ImportObsRow[]; unchanged: number } {
  const months = new Set(published);
  const fresh = new Map<string, number>();
  for (const c of cells) if (months.has(c.period)) fresh.set(`${c.partner}|${c.period}`, c.value);
  const have = new Map<string, number>();
  for (const b of banked) if (months.has(b.period)) have.set(`${b.partner}|${b.period}`, b.value);
  const rows: ImportObsRow[] = [];
  let unchanged = 0;
  for (const [key, value] of fresh) {
    const old = have.get(key);
    if (old === value) {
      unchanged++;
      continue;
    }
    const [partner, period] = key.split("|");
    rows.push({ ...base, partner, period, value });
  }
  for (const [key, old] of have) {
    if (fresh.has(key) || old === 0) continue;
    const [partner, period] = key.split("|");
    rows.push({ ...base, partner, period, value: 0 });
  }
  rows.sort((a, b) => a.partner.localeCompare(b.partner) || a.period.localeCompare(b.period));
  return { rows, unchanged };
}

type YearOutcome = "ok" | "skipped" | "not_published" | "layout_changed" | "error" | "throttled" | "capped";

/**
 * Japan's run status from its years: throttled stops everything and says so;
 * a mix of banked and failed years is partial; otherwise the failure, then ok,
 * then up to date (a year whose first month is not out is up to date too).
 */
export function yearsStatus(outcomes: YearOutcome[]): ImportRunStatus {
  const has = (o: YearOutcome) => outcomes.includes(o);
  const failed = has("layout_changed") || has("error") || has("capped");
  if (has("throttled")) return "throttled";
  if (has("ok") && failed) return "partial";
  if (has("layout_changed")) return "layout_changed";
  if (has("error")) return "error";
  if (has("capped")) return "partial";
  if (has("ok")) return "ok";
  if (has("not_published") && !has("skipped")) return "not_published";
  return "up_to_date";
}

export async function runImportRefresh(opts: ImportRefreshOptions): Promise<ImportRefreshSummary> {
  const fetchText = opts.fetchText ?? defaultFetchText;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const log = opts.log ?? (() => {});
  const dry = opts.dry === true;
  const maxCalls = opts.maxCalls ?? Infinity;
  let calls = 0;
  const lastCall = new Map<string, number>();
  const summary: ImportRefreshSummary = { sources: [], calls: 0, upserted: 0, dry };

  /** One polite call: the per-host gap, the call cap, and throttling named. */
  const call = async (url: string): Promise<FetchAnswer | { capped: true }> => {
    if (calls >= maxCalls) return { capped: true };
    const host = new URL(url).host;
    const wait = (lastCall.get(host) ?? -Infinity) + IMPORT_CALL_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    calls++;
    try {
      return await fetchText(url);
    } finally {
      lastCall.set(host, Date.now());
    }
  };

  let banked: Set<string>;
  try {
    banked = new Set((await opts.store.readRuns(200)).filter((r) => r.status !== "layout_changed").flatMap((r) => r.files));
  } catch (e) {
    summary.storeError = e instanceof Error ? e.message : String(e);
    return summary;
  }

  const bank = async (source: ImportSourceId, reporter: ImportReporter, currency: "JPY" | "EUR", cells: ImportCell[], published: Period[]) => {
    const have = await opts.store.readMonths({ source, reporter, periods: published });
    const plan = planImportWrites({ source, reporter, hs: "3304", currency }, cells, published, have);
    if (!dry && plan.rows.length) await opts.store.upsertObs(plan.rows);
    return plan;
  };

  /* ── Japan ── */
  if (opts.jpYears.length) {
    const run: ImportSourceSummary = { source: "estat", status: "up_to_date", newestPeriod: null, calls: 0, files: [], upserted: 0, note: null, unchanged: 0 };
    const notes: string[] = [];
    const outcomes: YearOutcome[] = [];
    const start = calls;
    for (const year of opts.jpYears) {
      const listing = await call(estatListingUrl(year));
      if ("capped" in listing) {
        outcomes.push("capped");
        notes.push(`${year}: call cap reached`);
        break;
      }
      if (THROTTLED.has(listing.status)) {
        outcomes.push("throttled");
        notes.push(`${year}: listing answered HTTP ${listing.status} — stopped`);
        break;
      }
      if (listing.status !== 200) {
        outcomes.push("error");
        notes.push(`${year}: listing answered HTTP ${listing.status}`);
        continue;
      }
      const file = pickEstatFile(parseEstatListing(listing.text));
      if (!file) {
        outcomes.push("not_published");
        notes.push(`${year}: no Section VI import file listed yet`);
        continue;
      }
      const key = `${year}:${file.statInfId}@${file.updated ?? "?"}`;
      if (banked.has(key) && !opts.force) {
        outcomes.push("skipped");
        notes.push(`${year}: unchanged (${file.statInfId})`);
        log(`estat ${year}: ${key} already banked — skipped`);
        continue;
      }
      const answer = await call(estatFileUrl(file.statInfId));
      if ("capped" in answer) {
        outcomes.push("capped");
        notes.push(`${year}: call cap reached`);
        break;
      }
      if (THROTTLED.has(answer.status)) {
        outcomes.push("throttled");
        notes.push(`${year}: file answered HTTP ${answer.status} — stopped`);
        break;
      }
      if (answer.status !== 200) {
        outcomes.push("error");
        notes.push(`${year}: file answered HTTP ${answer.status}`);
        continue;
      }
      const parsed = parseEstatCsv(answer.text, year);
      if (!parsed.ok) {
        outcomes.push("layout_changed");
        notes.push(`${year} (${file.statInfId}): ${parsed.reason}`);
        log(`estat ${year}: layout changed — ${parsed.reason}`);
        continue;
      }
      try {
        const plan = await bank("estat", "JP", "JPY", parsed.cells, parsed.published);
        run.upserted += dry ? 0 : plan.rows.length;
        run.unchanged += plan.unchanged;
        run.files.push(key);
        outcomes.push("ok");
        const newest = parsed.published[parsed.published.length - 1] ?? null;
        if (newest && (!run.newestPeriod || newest > run.newestPeriod)) run.newestPeriod = newest;
        notes.push(`${year}: ${parsed.published.length} months, ${plan.rows.length} to write, ${plan.unchanged} unchanged`);
        log(`estat ${year}: ${file.title} — ${parsed.published.length} months, ${plan.rows.length} rows ${dry ? "would be written" : "written"}, ${plan.unchanged} unchanged`);
      } catch (e) {
        summary.storeError = e instanceof Error ? e.message : String(e);
        outcomes.push("error");
        notes.push(`${year}: store — ${summary.storeError}`);
        break;
      }
    }
    run.status = yearsStatus(outcomes);
    run.calls = calls - start;
    run.note = notes.join("; ") || null;
    summary.sources.push(run);
  }

  /* ── EU-27 ── */
  if (opts.eu && !summary.storeError) {
    const run: ImportSourceSummary = { source: "comext", status: "ok", newestPeriod: null, calls: 0, files: [], upserted: 0, note: null, unchanged: 0 };
    const start = calls;
    const answer = await call(comextUrl(COMEXT_FROM));
    if ("capped" in answer) {
      run.status = "partial";
      run.note = "call cap reached";
    } else if (THROTTLED.has(answer.status)) {
      run.status = "throttled";
      run.note = `Comext answered HTTP ${answer.status} — stopped`;
    } else if (answer.status !== 200) {
      run.status = "error";
      run.note = `Comext answered HTTP ${answer.status}`;
    } else {
      const parsed = parseComextCsv(answer.text);
      if (!parsed.ok) {
        run.status = "layout_changed";
        run.note = parsed.reason;
        log(`comext: layout changed — ${parsed.reason}`);
      } else {
        try {
          const plan = await bank("comext", "EU27", "EUR", parsed.cells, parsed.published);
          run.upserted = dry ? 0 : plan.rows.length;
          run.unchanged = plan.unchanged;
          run.files.push(`comext@${parsed.lastUpdate ?? "?"}`);
          run.newestPeriod = parsed.published[parsed.published.length - 1] ?? null;
          run.status = plan.rows.length ? "ok" : "up_to_date";
          run.note = `${parsed.published.length} months from ${parsed.published[0]}, ${plan.rows.length} to write, ${plan.unchanged} unchanged`;
          log(`comext: ${run.note}${dry ? " (dry)" : ""}`);
        } catch (e) {
          summary.storeError = e instanceof Error ? e.message : String(e);
          run.status = "error";
          run.note = `store — ${summary.storeError}`;
        }
      }
    }
    run.calls = calls - start;
    summary.sources.push(run);
  }

  summary.calls = calls;
  summary.upserted = summary.sources.reduce((a, s) => a + s.upserted, 0);
  if (!dry) {
    for (const s of summary.sources) {
      try {
        await opts.store.putRun({ source: s.source, status: s.status, newestPeriod: s.newestPeriod, calls: s.calls, files: s.files, upserted: s.upserted, note: s.note });
      } catch (e) {
        summary.storeError ??= e instanceof Error ? e.message : String(e);
      }
    }
  }
  return summary;
}
