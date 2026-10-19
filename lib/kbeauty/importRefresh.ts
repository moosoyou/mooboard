import {
  ABS_MERCH_IMP_URL,
  COMEXT_FROM,
  IMPORT_CALL_GAP_MS,
  IMPORT_USER_AGENT,
  NFDH_LINE_NEEDLE,
  NFDH_MONTHLY_ENTRY,
  NFDH_MONTHLY_URL,
  NFDH_QUARTERLY_ENTRY,
  NFDH_QUARTERLY_URL,
  censusHs10Url,
  censusKeyRefused,
  censusQueryRefused,
  censusUrl,
  comextUrl,
  estatFileUrl,
  estatListingUrl,
  parseCensusHs10,
  parseCensusJson,
  parseComextCsv,
  parseEstatCsv,
  parseEstatListing,
  nfdhMonthlyParser,
  nfdhTotalCheck,
  parseAbsMerchImp,
  nfdhQuarterlyParser,
  pickEstatFile,
  redactKey,
  withCensusKg,
  type AbsTotals,
  type CensusHs10Result,
  type ImportCell,
  type ImportQtrCell,
  type ImportReporter,
  type ParseResult,
  type QtrParseResult,
  type ImportSourceId,
  type Quarter,
} from "./importSource";
import { fetchZipHost, readZipDirectory, streamZipEntryLines, zipEntryTag, type ZipHost } from "./importNfdh";
import { CENSUS_TOTAL } from "./importCodes";
import { AU_TABLE92_CHECKED_THROUGH, US_KG_FROM } from "./importRules";
import { makePeriod, periodYear, type Period } from "./tradePeriods";

/**
 * One refresh of the import-share bank — the weekly cron and the backfill run
 * this same code (scripts/backfill-kb-imports.mjs loads it through jiti), so
 * no rule lives twice.
 *
 * PER SOURCE, IN ORDER: Japan (one listing per year asked for, then each
 * file not already banked), then the EU-27 (one Comext call), then the US
 * (one Census call per year asked for — with weight, a second, at HS10),
 * then Australia (per NFDH file asked for: a HEAD and one byte range for the
 * ZIP's directory, then — only for a file not already banked — one call to
 * the ABS's own API for the total check, once a run, and the one entry,
 * streamed: importNfdh.ts).
 * Calls to a host are at least IMPORT_CALL_GAP_MS apart. A throttling answer
 * (429, 403, 503) stops that source at once — nothing is retried around it;
 * so does any other refusal from the Census API (an unknown key, an HTTP
 * error to the value call).
 *
 * A LASTING REFUSAL IS `refused`. The Census API's Invalid Key page and its
 * HTTP 400 "error: unknown variable …" answer will be the same next week:
 * the US run row says `refused` and why, and the cron goes red (502), as for
 * a layout change, so a maintainer sees it instead of a quietly stale US
 * block. A passing failure (the network, a 5xx) stays `error`.
 *
 * THE US NEEDS A KEY, AND ITS OWN SQL. Without `censusKey` the US is
 * `not_configured`: no call is made and no run row is written. Until
 * scripts/kbeauty-imports-us.sql has been run, the store's checks refuse a
 * US row (source 'census', reporter 'US', currency 'USD'): the first refused
 * write stops the US as `not_configured`, its run row is not written (the
 * same checks would refuse it) and Japan and the EU-27 are untouched — a
 * refusal of that kind is not a store failure. The key is never written: every
 * note and log line about the US passes through `redactKey`.
 *
 * EACH SOURCE ON ITS OWN. A call that never gets an answer — DNS, a reset, a
 * refused connection, the timeout — is that source's `error`, named in its run
 * row with the reason; it stops that source (the next call to the same host
 * would most likely fail the same way, and each timeout costs the cron 90 s)
 * and never the other. So a refresh never rejects over the network: Japan's
 * failure still lets the EU-27 be read, and the EU-27's failure still leaves
 * Japan's banked files named in Japan's row.
 *
 * WHAT IS WRITTEN. kb_import_obs keeps the LATEST value per (source, reporter,
 * partner, hs, period). For every month a file publishes, the writer compares
 * the file with the bank and upserts only what differs: a new or changed
 * value, and a 0 for a banked origin the file no longer lists for that month
 * (a re-statement to nothing). An unchanged re-read writes nothing. A month's
 * writes travel together, in one upsert (`monthChunks`), so a run that fails
 * part-way leaves each month as it was or as the file has it — never half.
 *
 * RESUMABLE. Each banked Japanese file is named in its run row as
 * "year:statInfId@update-date" — "…+kg" when its weight was read with it — and
 * a later run that finds the same file in the listing skips the download: with
 * weight on, only for the "+kg" form, so a file a value-only run banked (main's
 * cron before weight, or a store without its kg column) is read once more for
 * its weight; with weight off, for either form. Each banked US year is named
 * "census:year@newest-month"; a later run skips a year whose December is
 * banked once no revision can reach it (`censusYearFinal`). A run stopped part-way (throttled, a call cap)
 * has already banked and named the years it finished, so the next run picks up
 * after them. `force` re-reads every file.
 *
 * LAYOUT CHANGES KEEP THE LAST BANK. A file the parser does not recognise
 * writes nothing; the run row says `layout_changed` and why. (The US's weight
 * call alone is the exception: its values come from the HS4 call, which they
 * are still written from, each row keeping its stored weight where its value
 * is unchanged — below.)
 *
 * WEIGHT, ONCE THE STORE HAS ITS kg COLUMN. scripts/kbeauty-imports-koreas-share.sql
 * adds kb_import_obs.kg; until it has run the store says so (`kgStored`) and
 * a run is exactly what it was before weight was kept: the same calls, the
 * value-only parsers, rows written with no kg field at all (PostgREST would
 * refuse one). Once it has run, each source's weight is read with its value
 * — Japan's from the same file, the EU-27's from the same Comext call (two
 * indicators), the US's from one more Census call per year from 2020, at
 * HS10 — and the writer's change test is the value OR the weight, null against
 * a number counting as a change: so the first read after the SQL fills in
 * every month it reads, and a re-read with nothing new writes nothing.
 *
 * JAPAN'S WEIGHT NEVER HOLDS UP ITS VALUES, LINE BY LINE. A 3304 line in
 * another unit, or with a quantity that is not a number, leaves the file's
 * weight unread: its values are written, each row keeping its stored weight
 * only where its value is unchanged; the run is `layout_changed` (red) and
 * names the line, and the file is not tagged as read, so the next run reads it
 * again. A file with no Quantity2 or Unit columns at all is a change to the
 * whole file, not to its weight: `layout_changed`, nothing written.
 *
 * NOR DOES THE EU-27'S. A Comext month whose partners' weights do not add up
 * to EXT_EU27_2020's is written with no weight for any partner, its values as
 * read; the run is `partial` (200), with the months named. A wrong set of
 * indicators — a third one, or no quantity at all — is still `layout_changed`,
 * with nothing written: a change to the whole answer. (Unlike the US, whose
 * weight is a call of its own: there no answer to it at all holds up a value.)
 *
 * THE US WEIGHT NEVER HOLDS UP ITS VALUE. Its HS10 call comes after the HS4
 * call, and nothing it answers keeps that year's values, or a later year's,
 * from being read and written (`weightOf`):
 *  · a month whose HS10 CIF values do not add up to its HS4 values, or whose
 *    countries' kilograms do not add up to the total's, gets no weight for any
 *    country (importSource.withCensusKg); the run is `partial` (200), with the
 *    months named;
 *  · a month whose total has a value and 0 kg (the API's answer before
 *    US_KG_FROM) gets no weight for any country, and one where Korea's has a
 *    value and 0 kg none for Korea: `partial`, named;
 *  · a month the HS10 answer lacks keeps the weight stored where its value is
 *    unchanged; `partial`, named;
 *  · an HS10 answer the parser does not know — or none at all (HTTP 204, or
 *    no month) while the HS4 call has months from US_KG_FROM, or one in which
 *    NO month passes the checks above — is the run's `layout_changed`,
 *    WHATEVER ELSE IT WROTE, so the cron goes red (502) as for every other
 *    layout change (owner, 2026-10-16); its year's rows keep the weight
 *    already stored where their value is unchanged, and every later year is
 *    still read;
 *  · an HTTP error that is not a throttle, or no answer: the same, as the
 *    year's `error` — after no answer with no further HS10 call this run,
 *    since each timeout costs the cron 90 s;
 *  · throttled, refused or the call cap stop the US, as the same answer to
 *    the HS4 call does; the year's values are still written first;
 *  · past `kgBudgetMs` from the run's start (the cron's: KG_CALL_BUDGET_MS), no
 *    further US call, HS4 or HS10: a year whose HS4 call was made has its
 *    values written, each row keeping its stored weight where its value is
 *    unchanged, as the year's `error`, and the US stops there — so a run whose
 *    other calls were slow still ends inside the cron's 300 s.
 * IN EVERY CASE ABOVE a row whose value changed and whose weight was not read
 * is written with no weight (null), never beside a weight checked against its
 * old value (`planImportWrites`): row C is then left out until a run reads it.
 * A year whose weight was not read whole is not named as read (its file tag),
 * so a later run reads it again. `usKgOnly` (the backfill's --kg) makes the
 * HS10 call alone, checked against the values already stored, for every year
 * it is given — a final year's tag says its values were read, not its weight.
 *
 * AUSTRALIA, BY FILE (`au`, `auQuarterly`). Each NFDH file is named in its run
 * row by its ZIP entry's own date and CRC-32 ("nfdh:imports.csv@2026-07-07/
 * 694dba38", importNfdh.zipEntryTag), read from the directory alone, so a run
 * that finds the same entry — in the newest runs read, or else by the store's
 * lookup of the tag itself (ImportStore.fileBanked), however long the file
 * has stood unchanged — downloads nothing — the monthly file is replaced
 * whole at each update and was last replaced on 7 Jul 2026. A new entry is
 * streamed (~450 MB, ~4.4 GB inflated) and every month it publishes compared
 * with the bank, as Japan's files are. A new file's months past
 * importRules.AU_TABLE92_CHECKED_THROUGH are stored but not shown until the
 * maintainer has checked the ABS's confidentiality list (Table 92) for them
 * and raised it; the run row's note names them. Earlier months it restates are
 * shown with their new values as soon as they are stored. The quarterly file (Jul 2005 –
 * Jun 2020, frozen since Nov 2022) goes to kb_import_qtr, never to the monthly
 * table, and only when asked for (the backfill's --part quarterly while its
 * history is not shown, importRules.AU_QUARTERS_SHIPPED): the cron reads the
 * monthly file only. Weight is never read for Australia: its files'
 * weight is incomplete (importSource.nfdhParser), so with the kg column every
 * row's kg is null. Until scripts/kbeauty-imports-koreas-share.sql has run,
 * the store's checks refuse an Australian row, and Australia stops as
 * `not_configured`, as the US does before its SQL.
 *
 * AN NFDH FILE IS BANKED ONLY WHOLE AND CHECKED (all or nothing per file).
 * Before its ~450 MB stream, one call to the ABS's own Data API
 * (importSource.ABS_MERCH_IMP_URL: SITC 553, every origin, monthly, A$
 * thousands; ABS_API_TIMEOUT_MS) — no answer, a throttle or an error is that
 * file's `error` (or `throttled`), an answer in another layout its
 * `layout_changed`, and the file is not streamed. After the stream, its exact
 * duplicate lines dropped (importSource.nfdhParser), every period's SITC 553
 * FOB sum must be within ABS_TOTAL_BAND of the API's (each quarter of the
 * quarterly file against its three months: importSource.nfdhTotalCheck), or
 * nothing of the file is written and it is `layout_changed` with the periods
 * that failed. The run row's note gives, per file, the duplicates dropped, the
 * ratio's range and Korea's (logged, not a gate). A HEAD answering 404 or 410
 * is `layout_changed` too: the file has moved, and its new link is found by
 * hand on the dataset's page (importSource.NFDH_DATASET_URL; never CKAN's
 * /api/, which the catalogue's robots.txt disallows).
 */

export type ImportRunStatus = "ok" | "up_to_date" | "partial" | "layout_changed" | "refused" | "throttled" | "error" | "not_configured" | "not_published";

export interface ImportRunRow {
  source: ImportSourceId;
  status: ImportRunStatus;
  newestPeriod: Period | null;
  calls: number;
  /** Files banked by this run: "2026:000040507878@2026-09-29" (Japan; "…+kg" when its weight was read with it), "comext@15/09/26 11:00:00" (EU), "census:2025@2025-12" (US: year@newest month). */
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
  currency: "JPY" | "EUR" | "USD" | "AUD";
  /** Kilograms, or null where none is published. ABSENT — the key itself, not only its value — while the store has no kg column. */
  kg?: number | null;
}

/** One origin-quarter for kb_import_qtr: Australia's quarterly history (Jul 2005 – Jun 2020). */
export interface ImportQtrRow {
  source: "nfdh";
  reporter: "AU";
  partner: string;
  hs: "3304";
  quarter: Quarter;
  value: number;
  currency: "AUD";
}

/** A stored key as the writer compares it: its value, and its weight when asked for (null when none is stored; absent when the store has no kg column). */
export interface BankedObs {
  partner: string;
  period: Period;
  value: number;
  kg?: number | null;
}

export interface ImportStore {
  /** The banked value of every key for these months — and, with `kg`, its weight. */
  readMonths(q: { source: ImportSourceId; reporter: ImportReporter; periods: Period[]; kg?: boolean }): Promise<BankedObs[]>;
  upsertObs(rows: ImportObsRow[]): Promise<void>;
  putRun(run: ImportRunRow): Promise<void>;
  /** Newest first. */
  readRuns(limit?: number): Promise<ImportRunRow[]>;
  /**
   * Whether any run of `source` ever named `tag` among its files (a layout_changed run's files aside), however old: the
   * NFDH files are replaced at irregular intervals, so an unchanged one's tag can fall out of the newest runs read for every
   * source, and is then looked up here before the file is downloaded again. A store without it relies on those runs alone.
   */
  fileBanked?(source: ImportSourceId, tag: string): Promise<boolean>;
  /** Whether kb_import_obs has its kg column (scripts/kbeauty-imports-koreas-share.sql). A store without this method has none. */
  kgStored?(): Promise<boolean>;
  /** The banked value of every key for these quarters (kb_import_qtr). A store without the two quarter methods cannot hold Australia's history. */
  readQuarters?(q: { source: "nfdh"; reporter: "AU"; quarters: Quarter[] }): Promise<{ partner: string; quarter: Quarter; value: number }[]>;
  upsertQtr?(rows: ImportQtrRow[]): Promise<void>;
}

export interface FetchAnswer {
  status: number;
  text: string;
}

/** One GET; `timeoutMs` (answer and body) defaults to IMPORT_FETCH_TIMEOUT_MS. */
export type FetchText = (url: string, timeoutMs?: number) => Promise<FetchAnswer>;

/** How long one call may take, answer and body: Comext's ~1 MB answer takes ~15 s. */
export const IMPORT_FETCH_TIMEOUT_MS = 90_000;

/**
 * The cron's last moment for a US call, HS4 or HS10, from the run's start
 * (with weight on): 190 s of its 300 (maxDuration), so a call started before
 * it waits up to IMPORT_CALL_GAP_MS (2 s) and, if it times out
 * (IMPORT_FETCH_TIMEOUT_MS), still ends by about 282 s — leaving ~18 s for the
 * year's writes after it (a read of the stored months, up to 12 month-chunk
 * upserts, the run rows) and the table check before the stopwatch starts. None
 * starts after it. Before the HS10 call the worst case was one timeout each
 * for Japan, the EU-27 and the US (270 s); with it, a US call after a slow or
 * timed-out HS10 call could otherwise start past 210 s and end past 300 s.
 */
export const KG_CALL_BUDGET_MS = 190_000;

/**
 * How long one NFDH entry's stream may take, download and inflation together:
 * the monthly file is ~450 MB, read and inflated in ~6 s from a local disk and
 * in ~90 s over a 5 MB/s line (never yet timed from Vercel's network). The
 * cron reads Australia in a run of its own (?source=nfdh), so this is that
 * run's, inside its 300 s: with the HEAD and the directory range
 * (ZIP_DIRECTORY_TIMEOUT_MS, 20 s each), the ABS API's call
 * (ABS_API_TIMEOUT_MS, 30 s, another host) and the 2 s gap, the worst case
 * before any write is 252 s, leaving ~48 s for the store's reads and writes
 * (~3,800 rows in whole-month chunks) and the run row — so a slow stream ends
 * as this run's `error`, recorded, never a platform timeout with no run row.
 * The backfill has no 300 s and allows its own, longer stream.
 */
export const NFDH_STREAM_TIMEOUT_MS = 180_000;

/** The ABS Data API's one call (~3.9 MB of labelled CSV; a few seconds): short, so the cron's Australian run keeps its 300 s (NFDH_STREAM_TIMEOUT_MS). */
export const ABS_API_TIMEOUT_MS = 30_000;

/** The plain fetch the cron and the backfill use: a descriptive user agent and a timeout. */
export const defaultFetchText: FetchText = async (url, timeoutMs = IMPORT_FETCH_TIMEOUT_MS) => {
  const res = await fetch(url, { headers: { "User-Agent": IMPORT_USER_AGENT }, signal: AbortSignal.timeout(timeoutMs) });
  return { status: res.status, text: await res.text() };
};

/**
 * Why a call got no answer, in a few words for the run row: "timed out",
 * "fetch failed (ECONNRESET)", "getaddrinfo ENOTFOUND www.e-stat.go.jp".
 * Node's fetch throws a bare "fetch failed" and keeps the reason in `cause`.
 */
export function failureReason(e: unknown): string {
  const name = typeof e === "object" && e != null && "name" in e ? String((e as { name: unknown }).name) : "";
  if (name === "TimeoutError") return "timed out";
  if (name === "AbortError") return "aborted";
  const message = e instanceof Error ? e.message : typeof e === "object" && e != null && "message" in e ? String((e as { message: unknown }).message) : String(e);
  const cause = typeof e === "object" && e != null && "cause" in e ? (e as { cause: unknown }).cause : null;
  const code = typeof cause === "object" && cause != null && "code" in cause ? String((cause as { code: unknown }).code) : null;
  const text = code && !message.includes(code) ? `${message} (${code})` : message || "no answer";
  return text.length > 160 ? `${text.slice(0, 157)}…` : text;
}

export interface ImportRefreshOptions {
  store: ImportStore;
  /** Japan's calendar years to read (each its own file). Empty: skip Japan. */
  jpYears: number[];
  /** Read the EU-27. */
  eu: boolean;
  /** The US calendar years to read (one Census call each). Empty or absent: skip the US. */
  usYears?: number[];
  /** The Census API key. Absent: the US is `not_configured`, and no call is made. */
  censusKey?: string;
  /** The run's clock, for which US years are final (`censusYearFinal`). Default: now. */
  now?: Date;
  /** Read and compare, write nothing — not even a run row. */
  dry?: boolean;
  /** Re-read files already banked. */
  force?: boolean;
  /** Stop after this many calls. */
  maxCalls?: number;
  /** Read and write weight (kg). Default: whatever the store says of its kg column (`kgStored`) — never asked for when it has none. */
  kg?: boolean;
  /** The US's HS10 call alone, for weight, checked against the values already stored (the backfill's --kg); no HS4 call, no value changed. */
  usKgOnly?: boolean;
  /** Read Australia's monthly NFDH file (Jul 2020 on) into kb_import_obs. */
  au?: boolean;
  /** Read Australia's quarterly NFDH file (Jul 2005 – Jun 2020) into kb_import_qtr — once: it is frozen. */
  auQuarterly?: boolean;
  /** The month Australia's monthly file must start with (importSource.NFDH_MONTHLY_FROM, the default); the tests' trimmed capture gives its own. */
  nfdhMonthlyFrom?: Period;
  /** Where the NFDH files are read from. Default: the web (fetchZipHost), each entry's stream allowed NFDH_STREAM_TIMEOUT_MS. */
  zipHost?: ZipHost;
  /**
   * With weight on, no further US call — HS4 or HS10 — once this many ms
   * have passed since the run started: a year whose HS4 call was made still
   * has its values written, each row keeping its stored weight where its value
   * is unchanged; the year is the run's `error` (so read again next run), and
   * the US stops. The cron passes KG_CALL_BUDGET_MS; absent, no limit (the
   * backfill, which has no 300 s).
   */
  kgBudgetMs?: number;
  /** The run's clock, in ms: the stopwatch for `kgBudgetMs`, and what the per-host gap is measured on (so a test's `sleep` and its stamps share one time source). Default: Date.now. */
  clock?: () => number;
  /**
   * Every file's planned writes — what differs from the bank — whether or not
   * they are written: the backfill's --dry builds "the bank as it would be"
   * from these, since a dry run writes nothing.
   */
  onPlan?: (rows: ImportObsRow[]) => void;
  /** The same for Australia's quarters (kb_import_qtr). */
  onPlanQtr?: (rows: ImportQtrRow[]) => void;
  fetchText?: FetchText;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
}

export interface ImportSourceSummary extends ImportRunRow {
  /** Rows compared but already banked as they are. */
  unchanged: number;
  /** Rows that differ from the bank: written (`upserted`), or with dry, the rows that would be. */
  toWrite: number;
}

export interface ImportRefreshSummary {
  sources: ImportSourceSummary[];
  calls: number;
  /** Rows written — always 0 with dry. */
  upserted: number;
  /** Rows that differ from the bank, written or (dry) not. */
  toWrite: number;
  dry: boolean;
  /** Run rows written (one per source read) — 0 with dry, and 0 when the store could record nothing. */
  runsRecorded: number;
  /** A store failure — the run could not bank or log. */
  storeError?: string;
  /** Whether weight was read and compared (the store has its kg column). */
  kg: boolean;
}

const THROTTLED = new Set([403, 429, 503]);

/**
 * The US years a scheduled run reads: last year and this year (a December
 * that comes out in February, or late; this year's months as they are
 * released), and in June and July the two years before as well — each June
 * the Census Bureau recompiles the prior three years with the April figures.
 * Two calls a run, four in June and July. KST.
 */
export function scheduledUsYears(now: Date): number[] {
  const kst = new Date(now.getTime() + 9 * 3_600_000);
  const y = kst.getUTCFullYear();
  const m = kst.getUTCMonth() + 1;
  return m === 6 || m === 7 ? [y - 3, y - 2, y - 1, y] : [y - 1, y];
}

/**
 * A US year no annual revision can reach any more: older than this year and
 * the three before it. Once its December is banked ("census:YYYY@YYYY-12"),
 * a run skips it unless forced — so a backfill stopped part-way resumes after
 * the years it finished.
 */
export function censusYearFinal(year: number, now: Date): boolean {
  const kst = new Date(now.getTime() + 9 * 3_600_000);
  return year < kst.getUTCFullYear() - 3;
}

/** The store refused a US row because scripts/kbeauty-imports-us.sql has not been run: its checks still allow only Japan and the EU-27. */
export function storeRefusesUs(message: string): boolean {
  return /violates check constraint "kb_import_(obs|runs)_(source|reporter|currency)_check"/.test(message);
}

/**
 * The store cannot take Australia yet: scripts/kbeauty-imports-koreas-share.sql
 * has not been run, so its checks refuse source 'nfdh', reporter 'AU' or
 * currency 'AUD' — or kb_import_qtr does not exist.
 */
export function storeRefusesAu(message: string): boolean {
  return storeRefusesUs(message) || /kb_import_qtr\b[\s\S]*(not provisioned|does not exist|schema cache|42P01|PGRST205)/i.test(message);
}

/** The writes Australia's quarters need against kb_import_qtr: planImportWrites' rule, a quarter for a month (value only — the table has no weight). */
export function planQtrWrites(cells: ImportQtrCell[], published: Quarter[], banked: { partner: string; quarter: Quarter; value: number }[]): { rows: ImportQtrRow[]; unchanged: number } {
  const plan = planImportWrites(
    { source: "nfdh", reporter: "AU", hs: "3304", currency: "AUD" },
    cells.map((c) => ({ partner: c.partner, period: c.quarter, value: c.value })),
    published,
    banked.map((b) => ({ partner: b.partner, period: b.quarter, value: b.value })),
  );
  return { rows: plan.rows.map((r) => ({ source: "nfdh", reporter: "AU", partner: r.partner, hs: "3304", quarter: r.period, value: r.value, currency: "AUD" })), unchanged: plan.unchanged };
}

/** The Japanese years a scheduled run reads: this year, and last year too in January–March and November (when its final and revised files appear). KST. */
export function scheduledJpYears(now: Date): number[] {
  const kst = new Date(now.getTime() + 9 * 3_600_000);
  const y = kst.getUTCFullYear();
  const m = kst.getUTCMonth() + 1;
  return m <= 3 || m === 11 ? [y - 1, y] : [y];
}

/**
 * The writes a parsed file needs against the bank: new or changed values, and
 * zeros for origins the file dropped.
 *
 * With `kg` (the store has its kg column): a key is also written when its
 * weight differs from the stored one — null against a number is a change, so
 * a re-read that only adds weight writes. A cell with no weight given (an
 * HS10 call that failed or was not made, a month the HS10 answer lacks) keeps
 * the stored weight only where its value is the stored one — the value that
 * weight was checked against; a changed value is written with no weight
 * (null), never beside a weight checked against another; a dropped origin's zero row
 * weighs 0 where its month's weight is published, else null. Without `kg`
 * no row carries a kg field, as before the column existed.
 */
export function planImportWrites(
  base: Omit<ImportObsRow, "partner" | "period" | "value" | "kg">,
  cells: ImportCell[],
  published: Period[],
  banked: BankedObs[],
  opts: { kg?: boolean } = {},
): { rows: ImportObsRow[]; unchanged: number } {
  const kg = opts.kg === true;
  const months = new Set(published);
  const fresh = new Map<string, ImportCell>();
  for (const c of cells) if (months.has(c.period)) fresh.set(`${c.partner}|${c.period}`, c);
  const have = new Map<string, BankedObs>();
  for (const b of banked) if (months.has(b.period)) have.set(`${b.partner}|${b.period}`, b);
  // The months whose weight this read publishes: any of its cells carries one.
  const kgMonths = new Set([...fresh.values()].filter((c) => c.kg != null).map((c) => c.period));
  const rows: ImportObsRow[] = [];
  let unchanged = 0;
  for (const [key, c] of fresh) {
    const old = have.get(key);
    const [partner, period] = key.split("|");
    if (!kg) {
      if (old?.value === c.value) unchanged++;
      else rows.push({ ...base, partner, period, value: c.value });
      continue;
    }
    // No weight given: the stored one stands only beside the value it was checked with — a changed value gets none.
    const weight = c.kg === undefined ? (old && old.value === c.value ? (old.kg ?? null) : null) : c.kg;
    if (old && old.value === c.value && (old.kg ?? null) === weight) unchanged++;
    else rows.push({ ...base, partner, period, value: c.value, kg: weight });
  }
  for (const [key, old] of have) {
    if (fresh.has(key) || old.value === 0) continue;
    const [partner, period] = key.split("|");
    rows.push(kg ? { ...base, partner, period, value: 0, kg: kgMonths.has(period) ? 0 : null } : { ...base, partner, period, value: 0 });
  }
  rows.sort((a, b) => a.period.localeCompare(b.period) || a.partner.localeCompare(b.partner));
  return { rows, unchanged };
}

/** Rows per upsert request — a ceiling a month never breaks (see `monthChunks`). */
export const OBS_WRITE_ROWS = 500;

/**
 * The upsert requests for a set of writes: WHOLE MONTHS packed into each, oldest
 * first, up to `max` rows. A month (one source, reporter and period: its
 * origins, its zeros, and the EU's EXT_EU27_2020 total) is never split across
 * two requests, and each request is one atomic statement in PostgREST, so a
 * failed request leaves its months exactly as they were. A month larger than
 * `max` goes alone, whole — none is near it: the EU-27 has ~145 rows a month,
 * Japan ~51.
 */
export function monthChunks<T extends Pick<ImportObsRow, "source" | "reporter" | "period">>(rows: T[], max = OBS_WRITE_ROWS): T[][] {
  const months = new Map<string, T[]>();
  for (const r of rows) {
    const key = `${r.period}|${r.source}|${r.reporter}`;
    const m = months.get(key);
    if (m) m.push(r);
    else months.set(key, [r]);
  }
  const chunks: T[][] = [];
  let open: T[] = [];
  for (const key of [...months.keys()].sort()) {
    const m = months.get(key)!;
    if (open.length && open.length + m.length > max) {
      chunks.push(open);
      open = [];
    }
    open.push(...m);
  }
  if (open.length) chunks.push(open);
  return chunks;
}

/**
 * `kg_partial`: a US year written with months left without weight (their HS10
 * figures do not add up, or weigh 0 kg against a value) or keeping the stored
 * one (the HS10 answer lacks them). `kg_layout_changed`: its HS10 answer is in
 * a layout the parser does not know, has no month at all, or has no month
 * that passes — or a Japanese year's file has a 3304 line whose weight cannot
 * be read (another unit, or a quantity that is not a number); its values are
 * written all the same.
 */
type YearOutcome = "ok" | "skipped" | "not_published" | "layout_changed" | "refused" | "error" | "throttled" | "capped" | "kg_partial" | "kg_layout_changed";

/**
 * A run's status from its years (Japan's and the US's): throttled stops
 * everything and says so; a lasting refusal (the US's key or query, or the
 * store refusing Australia's quarters after its months) says so too, even
 * after a banked year; a mix of banked and failed years is partial; otherwise
 * the failure, then ok, then up to date (a year whose first month is not out
 * is up to date too). A US year read with nothing to write is `skipped`, like
 * a Japanese file already banked, so a weekly run that finds nothing new says
 * up_to_date, as the EU-27's does. A US month left without weight by the
 * integrity check makes the run partial, whether or not anything was written.
 * And before all of these: an HS10 answer in a layout the parser does not know
 * (or a Japanese file whose weight it cannot read) makes the run
 * `layout_changed` whatever the other years did — written,
 * throttled or refused — so the cron is red for it, as for every other layout
 * change, and never a green `partial` because a revision happened to be written.
 */
export function yearsStatus(outcomes: YearOutcome[]): ImportRunStatus {
  const has = (o: YearOutcome) => outcomes.includes(o);
  if (has("kg_layout_changed")) return "layout_changed";
  const failed = has("layout_changed") || has("error") || has("capped") || has("kg_partial");
  if (has("throttled")) return "throttled";
  if (has("refused")) return "refused";
  if (has("ok") && failed) return "partial";
  if (has("layout_changed")) return "layout_changed";
  if (has("error")) return "error";
  if (has("capped") || has("kg_partial")) return "partial";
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
  const clock = opts.clock ?? Date.now;
  const startedAt = clock();
  let calls = 0;
  const lastCall = new Map<string, number>();
  const summary: ImportRefreshSummary = { sources: [], calls: 0, upserted: 0, toWrite: 0, dry, runsRecorded: 0, kg: false };

  /**
   * One polite call: the per-host gap and the call cap. A call that gets no
   * answer at all (DNS, reset, refused, timeout) comes back as `unreached`
   * with its reason — never as a throw — so the caller can name it and stop
   * only its own source.
   */
  const call = async (url: string, timeoutMs?: number): Promise<FetchAnswer | { capped: true } | { unreached: string }> => {
    if (calls >= maxCalls) return { capped: true };
    const host = new URL(url).host;
    const wait = (lastCall.get(host) ?? -Infinity) + IMPORT_CALL_GAP_MS - clock();
    if (wait > 0) await sleep(wait);
    calls++;
    try {
      return await (timeoutMs === undefined ? fetchText(url) : fetchText(url, timeoutMs));
    } catch (e) {
      // An error can quote the URL it was given: never let the Census key through.
      const reason = redactKey(failureReason(e), opts.censusKey);
      log(`${host}: no answer — ${reason}`);
      return { unreached: reason };
    } finally {
      lastCall.set(host, clock());
    }
  };

  let banked: Set<string>;
  // Weight only once the store can hold it: before scripts/kbeauty-imports-koreas-share.sql the run is what it was.
  let kg: boolean;
  try {
    banked = new Set((await opts.store.readRuns(200)).filter((r) => r.status !== "layout_changed").flatMap((r) => r.files));
    kg = opts.kg ?? (opts.store.kgStored ? await opts.store.kgStored() : false);
  } catch (e) {
    summary.storeError = e instanceof Error ? e.message : String(e);
    return summary;
  }
  summary.kg = kg;

  const bank = async (source: ImportSourceId, reporter: ImportReporter, currency: ImportObsRow["currency"], cells: ImportCell[], published: Period[]) => {
    const have = await opts.store.readMonths({ source, reporter, periods: published, kg });
    const plan = planImportWrites({ source, reporter, hs: "3304", currency }, cells, published, have, { kg });
    if (!dry && plan.rows.length) await opts.store.upsertObs(plan.rows);
    if (plan.rows.length) opts.onPlan?.(plan.rows);
    return plan;
  };

  const newRun = (source: ImportSourceId): ImportSourceSummary => ({ source, status: "up_to_date", newestPeriod: null, calls: 0, files: [], upserted: 0, note: null, unchanged: 0, toWrite: 0 });

  /* ── Japan ── */
  if (opts.jpYears.length) {
    const run = newRun("estat");
    const notes: string[] = [];
    const outcomes: YearOutcome[] = [];
    const start = calls;
    try {
      for (const year of opts.jpYears) {
        const listing = await call(estatListingUrl(year));
        if ("capped" in listing) {
          outcomes.push("capped");
          notes.push(`${year}: call cap reached`);
          break;
        }
        if ("unreached" in listing) {
          outcomes.push("error");
          notes.push(`${year}: listing not reached (${listing.unreached}) — stopped`);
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
        // A tag names what was read: "+kg" when the weight was read with the values. With weight on, only that form skips the
        // file, so one a value-only run banked (main's cron before weight) is read once more, for its weight; a value-only run
        // skips either form, since a read with weight read the values too.
        const tag = kg ? `${key}+kg` : key;
        if ((banked.has(tag) || (!kg && banked.has(`${key}+kg`))) && !opts.force) {
          outcomes.push("skipped");
          notes.push(`${year}: unchanged (${file.statInfId})`);
          log(`estat ${year}: ${tag} already banked — skipped`);
          continue;
        }
        const answer = await call(estatFileUrl(file.statInfId));
        if ("capped" in answer) {
          outcomes.push("capped");
          notes.push(`${year}: call cap reached`);
          break;
        }
        if ("unreached" in answer) {
          outcomes.push("error");
          notes.push(`${year}: file ${file.statInfId} not reached (${answer.unreached}) — stopped`);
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
        const parsed = parseEstatCsv(answer.text, year, { kg });
        if (!parsed.ok) {
          outcomes.push("layout_changed");
          notes.push(`${year} (${file.statInfId}): ${parsed.reason}`);
          log(`estat ${year}: layout changed — ${parsed.reason}`);
          continue;
        }
        try {
          const plan = await bank("estat", "JP", "JPY", parsed.cells, parsed.published);
          run.upserted += dry ? 0 : plan.rows.length;
          run.toWrite += plan.rows.length;
          run.unchanged += plan.unchanged;
          // Named as read in full only when its weight was read too, so a run that could not read it reads the file again.
          if (!parsed.kgLayout) run.files.push(tag);
          outcomes.push("ok");
          const newest = parsed.published[parsed.published.length - 1] ?? null;
          if (newest && (!run.newestPeriod || newest > run.newestPeriod)) run.newestPeriod = newest;
          notes.push(`${year}: ${parsed.published.length} months, ${plan.rows.length} to write, ${plan.unchanged} unchanged`);
          log(`estat ${year}: ${file.title} — ${parsed.published.length} months, ${plan.rows.length} rows ${dry ? "would be written" : "written"}, ${plan.unchanged} unchanged`);
          // A 3304 line the weight cannot be read from: the values are written, the year has no weight read — red, as an HS10
          // layout change is in the US (each row keeps its stored weight only where its value is unchanged).
          if (parsed.kgLayout) {
            outcomes.push("kg_layout_changed");
            notes.push(`${year} (${file.statInfId}): no weight read — ${parsed.kgLayout}`);
            log(`estat ${year}: weight layout changed — ${parsed.kgLayout}`);
          }
        } catch (e) {
          summary.storeError = e instanceof Error ? e.message : String(e);
          outcomes.push("error");
          notes.push(`${year}: store — ${summary.storeError}`);
          break;
        }
      }
    } catch (e) {
      // Anything else (a parser meeting what it never expected): this source's error, never the run's.
      outcomes.push("error");
      notes.push(`stopped — ${failureReason(e)}`);
    }
    run.status = yearsStatus(outcomes);
    run.calls = calls - start;
    run.note = notes.join("; ") || null;
    summary.sources.push(run);
  }

  /* ── EU-27 ── */
  if (opts.eu && !summary.storeError) {
    const run = newRun("comext");
    const start = calls;
    try {
      const answer = await call(comextUrl(COMEXT_FROM, { kg }));
      if ("capped" in answer) {
        run.status = "partial";
        run.note = "call cap reached";
      } else if ("unreached" in answer) {
        run.status = "error";
        run.note = `Comext not reached (${answer.unreached})`;
      } else if (THROTTLED.has(answer.status)) {
        run.status = "throttled";
        run.note = `Comext answered HTTP ${answer.status} — stopped`;
      } else if (answer.status !== 200) {
        run.status = "error";
        run.note = `Comext answered HTTP ${answer.status}`;
      } else {
        const parsed = parseComextCsv(answer.text, { kg });
        if (!parsed.ok) {
          run.status = "layout_changed";
          run.note = parsed.reason;
          log(`comext: layout changed — ${parsed.reason}`);
        } else {
          try {
            const plan = await bank("comext", "EU27", "EUR", parsed.cells, parsed.published);
            run.upserted = dry ? 0 : plan.rows.length;
            run.toWrite = plan.rows.length;
            run.unchanged = plan.unchanged;
            run.files.push(`comext@${parsed.lastUpdate ?? "?"}`);
            run.newestPeriod = parsed.published[parsed.published.length - 1] ?? null;
            run.status = plan.rows.length ? "ok" : "up_to_date";
            run.note = `${parsed.published.length} months from ${parsed.published[0]}, ${plan.rows.length} to write, ${plan.unchanged} unchanged`;
            log(`comext: ${run.note}${dry ? " (dry)" : ""}`);
            // A month whose weights do not add up: written with no weight, its values as read — partial, named.
            const unweighed = parsed.kgUnsummed ?? [];
            if (unweighed.length) {
              const gap = `no weight for ${unweighed.join(", ")} — the partners' weights do not add up to EXT_EU27_2020's`;
              run.status = "partial";
              run.note = `${run.note}; ${gap}`;
              log(`comext: ${gap}`);
            }
          } catch (e) {
            summary.storeError = e instanceof Error ? e.message : String(e);
            run.status = "error";
            run.note = `store — ${summary.storeError}`;
          }
        }
      }
    } catch (e) {
      run.status = "error";
      run.note = `stopped — ${failureReason(e)}`;
    }
    run.calls = calls - start;
    summary.sources.push(run);
  }

  /**
   * One US year's weight: the HS10 call, parsed and checked against `cells`
   * (importSource.withCensusKg). A failure comes back as the year's outcome
   * and note, never as a throw — with `stop` only where the same answer to the
   * HS4 call would stop the US (throttled, refused, the cap), and `quit` after
   * no answer at all (no further HS10 call this run). The caller writes the
   * year's values either way, each row keeping its stored weight where its
   * value is unchanged (`planImportWrites`).
   */
  const weightOf = async (
    year: number,
    key: string,
    cells: ImportCell[],
    published: Period[],
  ): Promise<ReturnType<typeof withCensusKg> | { failed: YearOutcome; note: string; stop: boolean; quit?: boolean }> => {
    const w = await call(censusHs10Url(year, key));
    if ("capped" in w) return { failed: "capped", note: "call cap reached", stop: true };
    if ("unreached" in w) return { failed: "error", note: `Census API not reached (${w.unreached}) — no further HS10 call this run`, stop: false, quit: true };
    if (THROTTLED.has(w.status)) return { failed: "throttled", note: `Census API answered HTTP ${w.status} — stopped`, stop: true };
    if (censusQueryRefused(w.status, w.text)) return { failed: "refused", note: `the Census API refused the query (HTTP 400, "${w.text.trim().slice(0, 120)}") — stopped`, stop: true };
    if (w.status !== 200 && w.status !== 204) return { failed: "error", note: `Census API answered HTTP ${w.status}`, stop: false };
    if (w.status === 200 && censusKeyRefused(w.text)) return { failed: "refused", note: "the Census API refused the key (Invalid Key) — stopped", stop: true };
    const parsed: CensusHs10Result = w.status === 204 ? { ok: true, weights: { months: [], cif: new Map(), kg: new Map() } } : parseCensusHs10(w.text, year);
    if (!parsed.ok) {
      log(redactKey(`census ${year}: HS10 layout changed — ${parsed.reason}`, key));
      return { failed: "kg_layout_changed", note: parsed.reason, stop: false };
    }
    // No month at HS10 while HS4 has some it should weigh: the call no longer finds the lines — a change to look at, not a month
    // whose figures disagree, so every row keeps its stored weight and the run goes red.
    const due = published.filter((p) => p >= US_KG_FROM).length;
    if (due && !parsed.weights.months.length) {
      const note = `the HS10 call answered ${w.status === 204 ? "HTTP 204" : "no month"} while the HS4 call has ${due} — each row keeps its stored weight where its value is unchanged`;
      log(redactKey(`census ${year}: HS10 layout changed — ${note}`, key));
      return { failed: "kg_layout_changed", note, stop: false };
    }
    const merged = withCensusKg(cells, published, parsed.weights);
    // No month passes — every one the answer has disagrees with the values, or weighs nothing: not a bad month but a changed
    // answer, so every row keeps its stored weight and the run goes red, rather than every month of the year losing its weight.
    const failed = [...merged.unmatched, ...merged.unsummed, ...merged.zeroKg.filter((p) => !merged.weighed.includes(p))].sort();
    if (due && !merged.weighed.length && failed.length) {
      const note = `no month of the HS10 answer passes (${failed.join(", ")}: its CIF values or kilograms do not add up, or it weighs 0 kg) — each row keeps its stored weight where its value is unchanged`;
      log(redactKey(`census ${year}: HS10 layout changed — ${note}`, key));
      return { failed: "kg_layout_changed", note, stop: false };
    }
    return merged;
  };

  /* ── US ── */
  if (opts.usYears?.length && !summary.storeError) {
    const run = newRun("census");
    const key = opts.censusKey;
    const clean = (text: string) => redactKey(text, key);
    const notes: string[] = [];
    const outcomes: YearOutcome[] = [];
    const start = calls;
    let storeRefused = false;
    // The year whose HS10 call got no answer: no further one this run (each timeout costs the cron 90 s); the values are still read.
    let kgQuit: number | null = null;
    if (!key) {
      run.status = "not_configured";
      run.note = "CENSUS_API_KEY is not set — no call made";
    } else if (opts.usKgOnly && !kg) {
      run.status = "not_configured";
      run.note = "the store has no kg column — run scripts/kbeauty-imports-koreas-share.sql; no call made";
    } else {
      try {
        for (const year of opts.usYears) {
          const done = `census:${year}@${year}-12`;
          // A tag says the year's values were read, not its weight: a weight-only run is always an explicit re-read.
          if (!opts.force && !opts.usKgOnly && banked.has(done) && censusYearFinal(year, opts.now ?? new Date())) {
            outcomes.push("skipped");
            notes.push(`${year}: final, already stored`);
            continue;
          }
          let cells: ImportCell[];
          let published: Period[];
          if (opts.usKgOnly) {
            // Weight alone: the HS10 answer is checked against the values as stored, which are written back unchanged.
            if (makePeriod(year, 12) < US_KG_FROM) {
              outcomes.push("skipped");
              notes.push(`${year}: no weight is published before ${US_KG_FROM}`);
              continue;
            }
            const months = Array.from({ length: 12 }, (_, k) => makePeriod(year, k + 1));
            let stored: BankedObs[];
            try {
              stored = await opts.store.readMonths({ source: "census", reporter: "US", periods: months, kg: true });
            } catch (e) {
              summary.storeError = clean(e instanceof Error ? e.message : String(e));
              outcomes.push("error");
              notes.push(`${year}: store — ${summary.storeError}`);
              break;
            }
            cells = stored.filter((r) => r.value > 0).map((r) => ({ partner: r.partner, period: r.period, value: r.value }));
            published = [...new Set(cells.filter((c) => c.partner === CENSUS_TOTAL).map((c) => c.period))].sort();
            if (!published.length) {
              outcomes.push("skipped");
              notes.push(`${year}: no stored month`);
              continue;
            }
          } else {
            // With weight on, no US call starts past the budget, the HS4 call included: one that timed out would end past 300 s.
            const used = clock() - startedAt;
            if (kg && opts.kgBudgetMs != null && used > opts.kgBudgetMs) {
              outcomes.push("error");
              notes.push(`${year}: not asked — the run had used ${Math.round(used / 1000)} s, past its ${Math.round(opts.kgBudgetMs / 1000)} s for US calls — stopped`);
              log(`census ${year}: HS4 call skipped — ${Math.round(used / 1000)} s used`);
              break;
            }
            const answer = await call(censusUrl(year, key));
            if ("capped" in answer) {
              outcomes.push("capped");
              notes.push(`${year}: call cap reached`);
              break;
            }
            if ("unreached" in answer) {
              outcomes.push("error");
              notes.push(clean(`${year}: Census API not reached (${answer.unreached}) — stopped`));
              break;
            }
            if (THROTTLED.has(answer.status)) {
              outcomes.push("throttled");
              notes.push(`${year}: Census API answered HTTP ${answer.status} — stopped`);
              break;
            }
            if (answer.status === 204) {
              outcomes.push("not_published");
              notes.push(`${year}: no month published yet`);
              continue;
            }
            if (censusQueryRefused(answer.status, answer.text)) {
              outcomes.push("refused");
              notes.push(clean(`${year}: the Census API refused the query (HTTP 400, "${answer.text.trim().slice(0, 120)}") — stopped`));
              break;
            }
            if (answer.status !== 200) {
              outcomes.push("error");
              notes.push(`${year}: Census API answered HTTP ${answer.status} — stopped`);
              break;
            }
            if (censusKeyRefused(answer.text)) {
              outcomes.push("refused");
              notes.push(`${year}: the Census API refused the key (Invalid Key) — stopped`);
              break;
            }
            const parsed = parseCensusJson(answer.text, year);
            if (!parsed.ok) {
              outcomes.push("layout_changed");
              notes.push(clean(`${year}: ${parsed.reason}`));
              log(clean(`census ${year}: layout changed — ${parsed.reason}`));
              break;
            }
            cells = parsed.cells;
            published = parsed.published;
          }

          // The weight: one HS10 call from US_KG_FROM's year; before it none is published.
          let weightFailed: YearOutcome | null = null;
          let stop = false;
          let gaps: Pick<ReturnType<typeof withCensusKg>, "weighed" | "unmatched" | "unsummed" | "missing" | "zeroKg"> = { weighed: [], unmatched: [], unsummed: [], missing: [], zeroKg: [] };
          if (kg && periodYear(US_KG_FROM) <= year) {
            const used = clock() - startedAt;
            if (kgQuit !== null) {
              weightFailed = "error";
              notes.push(`${year} weight: not asked — the HS10 call for ${kgQuit} got no answer`);
            } else if (opts.kgBudgetMs != null && used > opts.kgBudgetMs) {
              weightFailed = "error";
              notes.push(`${year} weight: not asked — the run had used ${Math.round(used / 1000)} s, past its ${Math.round(opts.kgBudgetMs / 1000)} s for US calls`);
              log(`census ${year}: HS10 call skipped — ${Math.round(used / 1000)} s used`);
            } else {
              const w = await weightOf(year, key, cells, published);
              if ("failed" in w) {
                weightFailed = w.failed;
                stop = w.stop;
                if (w.quit) kgQuit = year;
                notes.push(clean(`${year} weight: ${w.note}`));
              } else {
                cells = w.cells;
                gaps = w;
              }
            }
          } else if (kg) {
            cells = withCensusKg(cells, published, null).cells;
          }
          // Weight alone, and no weight read: nothing to write for this year.
          if (opts.usKgOnly && weightFailed) {
            outcomes.push(weightFailed);
            if (stop) break;
            continue;
          }
          try {
            const plan = await bank("census", "US", "USD", cells, published);
            run.upserted += dry ? 0 : plan.rows.length;
            run.toWrite += plan.rows.length;
            run.unchanged += plan.unchanged;
            const newest = published[published.length - 1];
            // Named as read in full only when its weight was read whole too, so a run that missed it reads the year again.
            if (!weightFailed && !gaps.missing.length) run.files.push(`census:${year}@${newest}`);
            // A year read and found as stored is up to date, as the EU-27's unchanged answer is: "ok" only when something is written.
            outcomes.push(plan.rows.length ? "ok" : "skipped");
            if (!run.newestPeriod || newest > run.newestPeriod) run.newestPeriod = newest;
            notes.push(`${year}: ${published.length} months, ${plan.rows.length} to write, ${plan.unchanged} unchanged`);
            log(`census ${year}: ${published.length} months to ${newest}${opts.usKgOnly ? " (weight only)" : ""}, ${plan.rows.length} rows ${dry ? "would be written" : "written"}, ${plan.unchanged} unchanged`);
          } catch (e) {
            const message = clean(e instanceof Error ? e.message : String(e));
            if (storeRefusesUs(message)) {
              storeRefused = true;
              notes.push(`${year}: the store refuses US rows — run scripts/kbeauty-imports-us.sql`);
              log("census: the store refuses US rows — run scripts/kbeauty-imports-us.sql");
            } else {
              summary.storeError = message;
              outcomes.push("error");
              notes.push(`${year}: store — ${message}`);
            }
            break;
          }
          const gapNotes: [Period[], string][] = [
            [gaps.unmatched, "no weight for {m} — the HS10 CIF values do not add up to the HS4 values"],
            [gaps.unsummed, "no weight for {m} — the countries' HS10 weights do not add up to the total's"],
            [gaps.zeroKg.filter((p) => !gaps.weighed.includes(p)), "no weight for {m} — the HS10 answer gives the total 0 kg against a value"],
            [gaps.zeroKg.filter((p) => gaps.weighed.includes(p)), "no weight for Korea in {m} — the HS10 answer gives it 0 kg against a value"],
            [gaps.missing, "no HS10 figures for {m} — the stored weight is kept where the value is unchanged"],
          ];
          for (const [months, text] of gapNotes) {
            if (!months.length) continue;
            outcomes.push("kg_partial");
            notes.push(`${year}: ${text.replace("{m}", months.join(", "))}`);
            log(`census ${year}: ${text.replace("{m}", months.join(", "))}`);
          }
          if (weightFailed) outcomes.push(weightFailed);
          if (stop) break;
        }
      } catch (e) {
        outcomes.push("error");
        notes.push(clean(`stopped — ${failureReason(e)}`));
      }
      run.status = storeRefused ? "not_configured" : yearsStatus(outcomes);
      run.note = notes.join("; ") || null;
    }
    run.calls = calls - start;
    summary.sources.push(run);
  }

  /* ── Australia ── */
  if ((opts.au || opts.auQuarterly) && !summary.storeError) {
    const run = newRun("nfdh");
    const notes: string[] = [];
    const outcomes: YearOutcome[] = [];
    const start = calls;
    let storeRefused = false;
    const raw = opts.zipHost ?? fetchZipHost(NFDH_STREAM_TIMEOUT_MS);
    class Capped extends Error {}
    /**
     * The ZIP host behind the same courtesy as `call`: the per-host gap and the
     * call cap, the gap measured as `call` measures it — from the END of one
     * request (its answer, or a stream's body finished or cancelled) to the
     * start of the next.
     */
    const gate = async (url: string): Promise<() => void> => {
      if (calls >= maxCalls) throw new Capped("call cap reached");
      const host = new URL(url).host;
      const wait = (lastCall.get(host) ?? -Infinity) + IMPORT_CALL_GAP_MS - clock();
      if (wait > 0) await sleep(wait);
      calls++;
      // Stamped at the start too, so a request whose end is never seen (a body left unread) still keeps the gap from its start.
      lastCall.set(host, clock());
      return () => void lastCall.set(host, clock());
    };
    const ended = async <T>(done: () => void, p: Promise<T>): Promise<T> => {
      try {
        return await p;
      } finally {
        done();
      }
    };
    const host: ZipHost = {
      size: async (url) => {
        const done = await gate(url);
        return ended(done, raw.size(url));
      },
      bytes: async (url, a, b) => {
        const done = await gate(url);
        return ended(done, raw.bytes(url, a, b));
      },
      stream: async (url, a, b) => {
        const done = await gate(url);
        let answer: Awaited<ReturnType<ZipHost["stream"]>>;
        try {
          answer = await raw.stream(url, a, b);
        } catch (e) {
          done();
          throw e;
        }
        const { status, body, cancel } = answer;
        if (!body) {
          done();
          return answer;
        }
        let over = false;
        const finish = () => {
          if (!over) (over = true), done();
        };
        return {
          status,
          cancel: () => {
            finish();
            cancel();
          },
          body: (async function* () {
            try {
              yield* body;
            } finally {
              finish();
            }
          })(),
        };
      },
    };
    const httpOutcome = (status: number): YearOutcome => (THROTTLED.has(status) ? "throttled" : "error");

    /**
     * The ABS API's totals for the total check — one call a run, made before the first file is streamed (a file is never
     * streamed that could not be checked), and shared by both files. A failure is each file's: no answer, a throttle or an
     * HTTP error, its error (or throttled); an answer in another layout, its layout_changed.
     */
    let absAnswer: Promise<Extract<AbsTotals, { ok: true }> | { ok: false; outcome: YearOutcome; note: string }> | null = null;
    const absTotals = () =>
      (absAnswer ??= (async () => {
        const a = await call(ABS_MERCH_IMP_URL, ABS_API_TIMEOUT_MS);
        const why = "the total check against the ABS API could not be made";
        if ("capped" in a) return { ok: false as const, outcome: "capped" as const, note: "call cap reached" };
        if ("unreached" in a) return { ok: false as const, outcome: "error" as const, note: `${why}: no answer (${a.unreached})` };
        if (a.status !== 200) return { ok: false as const, outcome: httpOutcome(a.status), note: `${why}: HTTP ${a.status}${THROTTLED.has(a.status) ? " — stopped" : ""}` };
        const parsed = parseAbsMerchImp(a.text);
        return parsed.ok ? parsed : { ok: false as const, outcome: "layout_changed" as const, note: `${why}: ${parsed.reason}` };
      })());

    /** One NFDH file: its directory, then — unless its entry is already banked — the entry, parsed and compared with the bank. */
    const readFile = async (part: "monthly" | "quarterly"): Promise<"stop" | void> => {
      const url = part === "monthly" ? NFDH_MONTHLY_URL : NFDH_QUARTERLY_URL;
      const name = part === "monthly" ? NFDH_MONTHLY_ENTRY : NFDH_QUARTERLY_ENTRY;
      if (part === "quarterly" && (!opts.store.readQuarters || !opts.store.upsertQtr)) {
        storeRefused = true;
        notes.push("quarterly: this store has no kb_import_qtr");
        return;
      }
      try {
        const dir = await readZipDirectory(host, url);
        if (!dir.ok) {
          if ("layout" in dir) {
            outcomes.push("layout_changed");
            notes.push(`${part}: ${dir.layout}`);
            log(`nfdh ${part}: layout changed — ${dir.layout}`);
            return;
          }
          if (dir.http === 404 || dir.http === 410) {
            // The file has moved: a lasting change a maintainer must look at (its new link, by hand, on the dataset's page).
            outcomes.push("layout_changed");
            notes.push(`${part}: ${dir.note} — the file has moved; find its new link on the dataset's page by hand`);
            log(`nfdh ${part}: the file has moved (HTTP ${dir.http})`);
            return;
          }
          outcomes.push(httpOutcome(dir.http));
          notes.push(`${part}: ${dir.note}${THROTTLED.has(dir.http) ? " — stopped" : ""}`);
          return THROTTLED.has(dir.http) ? "stop" : undefined;
        }
        const entry = dir.entries.find((e) => e.name === name);
        if (!entry) {
          outcomes.push("layout_changed");
          notes.push(`${part}: no ${name} in the archive (${dir.entries.map((e) => e.name).join(", ") || "no entry"})`);
          return;
        }
        const tag = zipEntryTag("nfdh", entry);
        // The newest runs first; a tag older than they reach (an unchanged file outlives them), from the store by name.
        let seen = banked.has(tag);
        if (!seen && !opts.force && opts.store.fileBanked) {
          try {
            seen = await opts.store.fileBanked("nfdh", tag);
          } catch (e) {
            const message = e instanceof Error ? e.message : String(e);
            summary.storeError = message;
            outcomes.push("error");
            notes.push(`${part}: store — ${message}`);
            return "stop";
          }
        }
        if (seen && !opts.force) {
          outcomes.push("skipped");
          notes.push(`${part}: unchanged (${tag})`);
          log(`nfdh ${part}: ${tag} already banked — skipped`);
          return;
        }
        const abs = await absTotals();
        if (!abs.ok) {
          outcomes.push(abs.outcome);
          notes.push(`${part} (${tag}): ${abs.note}`);
          log(`nfdh ${part}: not read — ${abs.note}`);
          return abs.outcome === "throttled" || abs.outcome === "capped" ? "stop" : undefined;
        }
        const monthly = part === "monthly" ? nfdhMonthlyParser({ kg, ...(opts.nfdhMonthlyFrom ? { firstMonth: opts.nfdhMonthlyFrom } : {}) }) : null;
        const quarterly = part === "quarterly" ? nfdhQuarterlyParser() : null;
        const parser = monthly ?? quarterly!;
        const read = await streamZipEntryLines(host, url, dir.size, entry, NFDH_LINE_NEEDLE, parser);
        if (!read.ok) {
          if ("layout" in read) {
            outcomes.push("layout_changed");
            notes.push(`${part} (${tag}): ${read.layout}`);
            log(`nfdh ${part}: layout changed — ${read.layout}`);
            return;
          }
          outcomes.push(httpOutcome(read.http));
          notes.push(`${part}: ${read.note}${THROTTLED.has(read.http) ? " — stopped" : ""}`);
          return THROTTLED.has(read.http) ? "stop" : undefined;
        }
        const parsed = monthly ? monthly.done() : quarterly!.done();
        if (!parsed.ok) {
          outcomes.push("layout_changed");
          notes.push(`${part} (${tag}): ${parsed.reason}`);
          log(`nfdh ${part}: layout changed — ${parsed.reason}`);
          return;
        }
        // The total check: every period's SITC 553 sum against the ABS API's, or nothing of this file is written.
        const check = nfdhTotalCheck(part, parser.checks(), abs);
        if (!check.ok) {
          outcomes.push("layout_changed");
          notes.push(`${part} (${tag}): ${check.reason}`);
          log(`nfdh ${part}: layout changed — ${check.reason}`);
          return;
        }
        log(`nfdh ${part}: ${check.note}`);
        try {
          let plan: { rows: unknown[]; unchanged: number };
          if (monthly) {
            const m = parsed as Extract<ParseResult, { ok: true }>;
            plan = await bank("nfdh", "AU", "AUD", m.cells, m.published);
            const newest = m.published[m.published.length - 1] ?? null;
            if (newest && (!run.newestPeriod || newest > run.newestPeriod)) run.newestPeriod = newest;
          } else {
            const qp = parsed as Extract<QtrParseResult, { ok: true }>;
            const have = await opts.store.readQuarters!({ source: "nfdh", reporter: "AU", quarters: qp.published });
            const q = planQtrWrites(qp.cells, qp.published, have);
            if (!dry && q.rows.length) await opts.store.upsertQtr!(q.rows);
            if (q.rows.length) opts.onPlanQtr?.(q.rows);
            plan = q;
          }
          run.upserted += dry ? 0 : plan.rows.length;
          run.toWrite += plan.rows.length;
          run.unchanged += plan.unchanged;
          run.files.push(tag);
          outcomes.push(plan.rows.length ? "ok" : "skipped");
          const span = `${parsed.published.length} ${part === "monthly" ? "months" : "quarters"}, ${parsed.published[0]} to ${parsed.published[parsed.published.length - 1]}`;
          // Months past the Table 92 check are stored but not shown (importRules.AU_TABLE92_CHECKED_THROUGH): the run row says which wait.
          const waiting = monthly ? parsed.published.filter((p) => p > AU_TABLE92_CHECKED_THROUGH) : [];
          const held = waiting.length
            ? `; not shown until 5368.0 Table 92 is checked for them and importRules.AU_TABLE92_CHECKED_THROUGH (${AU_TABLE92_CHECKED_THROUGH}) is raised: ${waiting[0]} to ${waiting[waiting.length - 1]}`
            : "";
          notes.push(`${part} (${tag}): ${span}, ${plan.rows.length} to write, ${plan.unchanged} unchanged; ${check.note}${held}`);
          if (held) log(`nfdh ${part}: ${held.slice(2)}`);
          log(`nfdh ${part}: ${tag} — ${span}, ${plan.rows.length} rows ${dry ? "would be written" : "written"}, ${plan.unchanged} unchanged`);
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          if (storeRefusesAu(message)) {
            storeRefused = true;
            notes.push(`${part}: the store refuses Australia's rows — run scripts/kbeauty-imports-koreas-share.sql`);
            log("nfdh: the store refuses Australia's rows — run scripts/kbeauty-imports-koreas-share.sql");
          } else {
            summary.storeError = message;
            outcomes.push("error");
            notes.push(`${part}: store — ${message}`);
          }
          return "stop";
        }
      } catch (e) {
        if (e instanceof Capped) {
          outcomes.push("capped");
          notes.push(`${part}: call cap reached`);
          return "stop";
        }
        // No answer, a stream cut short, or a corrupt archive: this file's error, never the run's — the next file is still read.
        outcomes.push("error");
        notes.push(`${part}: not read (${failureReason(e)})`);
        log(`nfdh ${part}: not read — ${failureReason(e)}`);
      }
    };

    // A throttle, the call cap or a store failure on the monthly file stops Australia: the quarterly file is not asked for.
    const stopped = opts.au ? (await readFile("monthly")) === "stop" : false;
    if (opts.auQuarterly && !stopped) await readFile("quarterly");
    const read = outcomes.some((o) => o === "ok" || o === "skipped");
    // The months read but the store refused the quarters (kb_import_qtr missing): a lasting refusal, never a green run — the
    // backfill exits 1 (importBackfillFailed) while Australia's history before Jul 2020 is not stored.
    if (storeRefused && read) outcomes.push("refused");
    run.status = storeRefused && !read ? "not_configured" : yearsStatus(outcomes);
    run.calls = calls - start;
    run.note = notes.join("; ") || null;
    summary.sources.push(run);
  }

  summary.calls = calls;
  summary.upserted = summary.sources.reduce((a, s) => a + s.upserted, 0);
  summary.toWrite = summary.sources.reduce((a, s) => a + s.toWrite, 0);
  if (!dry) {
    for (const s of summary.sources) {
      // A source that is not set up writes no run row: without a key nothing ran, and before the US SQL the store would refuse it.
      if (s.status === "not_configured") continue;
      try {
        await opts.store.putRun({ source: s.source, status: s.status, newestPeriod: s.newestPeriod, calls: s.calls, files: s.files, upserted: s.upserted, note: s.note });
        summary.runsRecorded++;
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (s.source === "census" && storeRefusesUs(message)) {
          s.note = `${s.note ? `${s.note}; ` : ""}run row refused — run scripts/kbeauty-imports-us.sql`;
          continue;
        }
        if (s.source === "nfdh" && storeRefusesAu(message)) {
          s.note = `${s.note ? `${s.note}; ` : ""}run row refused — run scripts/kbeauty-imports-koreas-share.sql`;
          continue;
        }
        summary.storeError ??= message;
      }
    }
  }
  return summary;
}
