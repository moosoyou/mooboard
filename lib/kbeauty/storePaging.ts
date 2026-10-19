/**
 * Paging past PostgREST's row ceiling — shared by the K-beauty stores.
 *
 * PostgREST caps an unbounded select at 1000 rows and reports the truncation
 * NOWHERE — no error, no flag, just fewer rows than exist. Verified against
 * this project: a 2,502-row table returns 1,000. Anything that can outgrow the
 * ceiling pages through it.
 */
export const PAGE_SIZE = 1000;

/** Default backstop: ~50k rows. Not a real ceiling for this data — a guard so
 *  a paging bug fails loudly instead of looping forever. */
export const MAX_PAGES = 50;

/**
 * Page a select to completion.
 *
 * TWO REQUIREMENTS ON EVERY CALLER, both learned the hard way:
 *
 * 1. ORDER BY A UNIQUE KEY. Offset paging over an unordered — or
 *    non-uniquely-ordered — select has no stable row order between requests, so
 *    Postgres may return a row on two pages and never return another. That
 *    silently duplicates and drops rows, which is the same invisible-corruption
 *    class the paging was added to fix.
 *
 * 2. REQUEST AN EXACT COUNT. `batch.length < PAGE_SIZE` cannot distinguish "end
 *    of data" from "PostgREST truncated this page at its max-rows ceiling". If
 *    that ceiling were ever lowered below PAGE_SIZE, the loop would stop on page
 *    one and report a partial read as complete. The server-reported total is the
 *    only authority on whether everything arrived.
 *
 * The next page starts where the rows RECEIVED end, not at page × PAGE_SIZE:
 * under a lowered ceiling a fixed stride skipped the rows between the ceiling
 * and PAGE_SIZE on every page, and then returned the gappy read as complete
 * when a page past the end came back empty (caught by the trade store's
 * tests). An empty page while the count says more rows exist is now a thrown
 * short read, never a quiet partial one.
 */
export async function pageAll<T>(label: string, run: PageRun<T>, maxPages = MAX_PAGES): Promise<T[]> {
  return pageOn(label, run, maxPages);
}

/** One page's answer, as supabase-js gives it. */
export type PageAnswer<T> = { data: T[] | null; error: { message: string } | null; count: number | null };

/** A paged select: rows `from`..`to` (inclusive), with PostgREST's exact count. */
export type PageRun<T> = (from: number, to: number) => PromiseLike<PageAnswer<T>>;

/** pageAll's loop — `first`, when given, is page 0's answer already in hand, so it is not asked for twice. */
async function pageOn<T>(label: string, run: PageRun<T>, maxPages: number, first?: PageAnswer<T>): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const from = out.length;
    const { data, error, count } = page === 0 && first ? first : await run(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`${label} failed: ${error.message}`);
    const batch = data ?? [];
    out.push(...batch);
    // Without a count there is no authority but the server's silence, so a
    // null count degrades to "stop when a page comes back empty or short".
    if (count == null) {
      if (batch.length < PAGE_SIZE) return out;
      continue;
    }
    if (out.length >= count) return out;
    if (batch.length === 0) throw new Error(`${label} came back short: ${out.length} of ${count} rows`);
  }
  throw new Error(`${label} exceeded ${maxPages * PAGE_SIZE} rows — refusing to page further`);
}

/** Pages one concurrent read keeps in flight, at most. */
export const PAGE_CONCURRENCY = 6;

/** Whole reads a concurrent read makes before it gives up on a table that keeps changing under it. */
export const CONCURRENT_READ_ATTEMPTS = 3;

/**
 * pageAll with its pages asked for side by side: the same rows, in the same
 * order, in a fraction of the time. A sequential read pays one round trip per
 * page — 15 for the US's imports, about 5 s from Vercel's iad1 to the store —
 * and this pays about 1 + (pages − 1) / concurrency.
 *
 * Page 0 is asked for first, alone: its exact count says how many pages there
 * are, so every other range is known before it is asked for. Those pages are
 * then asked for `concurrency` at a time and put back in PAGE ORDER, never in
 * the order they arrive. The same two requirements as pageAll (an order by a
 * unique key, an exact count), plus one more: the rows must not move between
 * pages, which only a write landing mid-read can make them do — so:
 *
 * · EVERY PAGE MUST AGREE. Each page carries its own exact count, and each
 *   must equal page 0's; each page but the last must be full, and the last
 *   must hold exactly the rest. A page that does not (a write landed between
 *   two pages, which can repeat or drop a row at a boundary) throws the whole
 *   read away and it is made again from page 0, up to
 *   CONCURRENT_READ_ATTEMPTS reads — then it throws. A partial or doubled
 *   set is never returned.
 * · A FAILING PAGE FAILS THE READ, as in pageAll and with its message: no
 *   page is asked for after one fails, the pages already asked for are let
 *   finish, and the failure thrown is the lowest page's — the one pageAll,
 *   reading in order, would have met first.
 * · THE SEQUENTIAL CASES STAY SEQUENTIAL. With no count, or a page 0 that is
 *   not exactly PAGE_SIZE rows (all the rows; PostgREST's ceiling lowered
 *   below PAGE_SIZE; a server that ignored the range), page 0's answer goes
 *   on through pageAll's own loop — exactly today's read, page 0 not asked
 *   for twice. Only a full page 0 short of the count reads side by side.
 * · THE BACKSTOP HOLDS: a count needing more than `maxPages` pages throws
 *   pageAll's "exceeded" before any further page is asked for.
 */
export async function pageAllConcurrent<T>(
  label: string,
  run: PageRun<T>,
  maxPages = MAX_PAGES,
  concurrency = PAGE_CONCURRENCY,
): Promise<T[]> {
  const width = Math.max(1, Math.floor(concurrency));
  let why = "";
  for (let attempt = 0; attempt < CONCURRENT_READ_ATTEMPTS; attempt++) {
    const first = await run(0, PAGE_SIZE - 1);
    if (first.error) throw new Error(`${label} failed: ${first.error.message}`);
    const head = first.data ?? [];
    const count = first.count;
    if (count == null || head.length >= count || head.length !== PAGE_SIZE) return pageOn(label, run, maxPages, first);
    const pages = Math.ceil(count / PAGE_SIZE);
    if (pages > maxPages) throw new Error(`${label} exceeded ${maxPages * PAGE_SIZE} rows — refusing to page further`);

    const rest = await restOfPages(run, count, pages, width);
    if (rest.kind === "rows") return [...head, ...rest.rows];
    if (rest.kind === "failed") throw rest.failure.thrown ? rest.failure.reason : new Error(`${label} failed: ${rest.failure.message}`);
    why = rest.why;
  }
  throw new Error(`${label} ${why} on ${CONCURRENT_READ_ATTEMPTS} reads in a row — refusing a partial or doubled set`);
}

type PageFailure = { thrown: true; reason: unknown } | { thrown: false; message: string };

type RestOfPages<T> = { kind: "rows"; rows: T[] } | { kind: "failed"; failure: PageFailure } | { kind: "disagreed"; why: string };

/**
 * Pages 1 … pages − 1 of a read whose page 0 counted `count` rows, `width` at
 * a time: their rows in page order, or the lowest page's failure, or why the
 * pages did not agree with page 0.
 */
async function restOfPages<T>(run: PageRun<T>, count: number, pages: number, width: number): Promise<RestOfPages<T>> {
  const got: (T[] | undefined)[] = new Array(pages);
  let failed: { page: number; outcome: PageFailure } | undefined;
  let why: { page: number; text: string } | undefined;
  let next = 1;
  let stop = false;
  const worker = async () => {
    while (!stop && next < pages) {
      const page = next++;
      const from = page * PAGE_SIZE;
      let answer: PageAnswer<T>;
      try {
        answer = await run(from, from + PAGE_SIZE - 1);
      } catch (reason) {
        if (!failed || page < failed.page) failed = { page, outcome: { thrown: true, reason } };
        stop = true;
        continue;
      }
      if (answer.error) {
        if (!failed || page < failed.page) failed = { page, outcome: { thrown: false, message: answer.error.message } };
        stop = true;
        continue;
      }
      const rows = answer.data ?? [];
      const want = page < pages - 1 ? PAGE_SIZE : count - page * PAGE_SIZE;
      if (answer.count !== count || rows.length !== want) {
        const text =
          answer.count !== count
            ? `changed while it was read: page 0 counted ${count} rows, page ${page} ${answer.count ?? "none"}`
            : `came back short: page ${page} held ${rows.length} of ${want} rows`;
        if (!why || page < why.page) why = { page, text };
        stop = true;
        continue;
      }
      got[page] = rows;
    }
  };
  await Promise.all(Array.from({ length: Math.min(width, pages - 1) }, worker));
  if (failed) return { kind: "failed", failure: failed.outcome };
  if (why) return { kind: "disagreed", why: why.text };
  const rows: T[] = [];
  for (let page = 1; page < pages; page++) rows.push(...got[page]!);
  return { kind: "rows", rows };
}

/** True when a Postgres/PostgREST error says a column or table is not there
 *  yet — out-of-band SQL has not been run. */
export function missingSchema(message: string): boolean {
  return /does not exist|could not find|schema cache|42P01|42703/i.test(message);
}
