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
export async function pageAll<T>(
  label: string,
  run: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null; count: number | null }>,
  maxPages = MAX_PAGES,
): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const from = out.length;
    const { data, error, count } = await run(from, from + PAGE_SIZE - 1);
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

/** True when a Postgres/PostgREST error says a column or table is not there
 *  yet — out-of-band SQL has not been run. */
export function missingSchema(message: string): boolean {
  return /does not exist|could not find|schema cache|42P01|42703/i.test(message);
}
