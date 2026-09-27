/**
 * Which ChEMBL lookups one run of sync-moa-targets.mjs attempts, in what order,
 * and for how long. Split out of the script so vitest can pin it
 * (lib/biopharma/__tests__/moaSyncBudget.test.ts). Node builtins only: the
 * workflow runs the sync without an npm install.
 */

/**
 * WALL-CLOCK BUDGET for the lookups, measured from the moment the sync starts.
 *
 * MAX_NEW_PER_RUN bounds how MANY lookups a run attempts, not how LONG they take,
 * and the two came apart whenever ChEMBL was slow. Runs 35602509026 (2026-09-21)
 * and 35723349340 (2026-09-22) were both cancelled at the job's 25-minute timeout
 * partway through a 400-name batch, and four more scheduled runs since the cap
 * landed (08-26, 09-04, 09-09, 09-10) were cancelled at ~25 minutes too. The
 * snapshot is written only at the end, so each was holding the lookups it had
 * finished and banked none of them, and each emailed a failure. One name can
 * cost ~2 minutes against a degraded ChEMBL: a request is
 * 3 tries × 20 s plus 2.4 s of backoff (62.4 s), and a name tries two filters
 * before the mechanism and target calls even begin. On a healthy day the whole
 * 400 take under 2 minutes (the 2026-09-27 dispatch, 400 lookups included, ran
 * 2m07 end to end), so the budget only ever binds on a bad day.
 *
 * So once LOOKUP_BUDGET_MS has passed, no new lookup starts. Lookups already in
 * flight get IN_FLIGHT_GRACE_MS to finish; any still running then are aborted
 * and dropped, never recorded. The run then falls through to the normal
 * compare / retention-floor / write path, so everything that DID answer is kept,
 * and the names it never reached are simply still unknown next run.
 *
 * Sized against `timeout-minutes: 25` in .github/workflows/sync-moa-targets.yml:
 * the script is finished by 15 + 3 = 18 minutes (plus, at worst, the 30 s exit
 * backstop at the end of the script). Everything else in the job — set-up,
 * checkout, setup-node and the resume step before it, the decide step and the PR
 * action after — took 7–9 s of step time in total on the four runs measured
 * (2026-09-16, 2026-09-24 and two on 2026-09-27; the PR action is the largest at
 * 4–5 s). That leaves over 6 minutes of headroom. The pipeline collection runs
 * inside this clock too: it took 13–61 s on the seven runs measured, and is
 * bounded on its own (50 tickers at concurrency 4: 13 rounds × 62.4 s ≈ 13.5 min
 * worst case), so it cannot push the script past the grace. Raise
 * timeout-minutes before raising these; the test checks the two against each
 * other.
 */
export const LOOKUP_BUDGET_MS = 15 * 60_000;
/** How long lookups still in flight at the budget get before they are abandoned.
 *  Long enough that a lookup started just before the budget, on a merely slow
 *  ChEMBL (~6.5 s a call), finishes and is kept; short of a degraded ChEMBL's
 *  worst case, which is exactly the lookup that should be given up on. */
export const IN_FLIGHT_GRACE_MS = 3 * 60_000;

/** FNV-1a, then MurmurHash3's finalizer so neighbouring days give unrelated
 *  orders rather than nearly the same one. Not cryptographic; it only has to be
 *  stable across runs and machines, which Math.random is not. */
function hash32(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Today's window onto the sorted unknowns, in the order a run that may be cut
 * short should work through it.
 *
 * WHICH names are in the window is the sync's rotation, unchanged: it starts
 * where the day's number puts it and takes `size` names, so a same-day re-run
 * gets the same window and a run that is not cut attempts exactly what it did
 * before the budget existed.
 *
 * The ORDER inside it exists because of the budget. The pool starts lookups in
 * list order, so a run cut short gets through a prefix of whatever it is handed.
 * Handed the window alphabetically, which names a string of cut runs ever
 * reaches depends on the arithmetic of the start, (day × size) mod N. At
 * N = 1,200 unknowns the start is only ever 0, 400 or 800, so the same tails are
 * cut every time: simulated at 150 lookups a day, the alphabetical prefix
 * reaches the same 450 names forever. N is not fixed — it was 1,386, 1,299 and
 * 1,261 at the start of the three 2026-09-27 runs, ~1,222 after the last — but
 * a name ChEMBL does not know is never recorded, so N drifts slowly and settles
 * wherever the dead ends leave it, which may well be a bad value. Swept over
 * every N from 700 to 1,400, 30 days of 150-lookup runs leave more than a tenth
 * of the list unreached at 88 of the 701 values alphabetically (worst: 300 of
 * 800 reached). Ordering the window by a hash of (day, key) moves the cut on
 * every visit whatever N is: over the same sweep it never reaches less than
 * 97.6% (1,365 of 1,398), and at N = 1,200 it reaches 1,083 in 15 days, 1,190 in
 * 30 and all 1,200 in 60. The price: where the alphabetical sweep does work it
 * tiles the list and is often a little quicker (1,182 vs 1,135 of 1,261 in 15
 * days); hashing samples, but never starves. Same day, same order, so it stays
 * deterministic.
 *
 * @template T
 * @param {readonly T[]} sorted   every unknown, in a stable (sorted) order
 * @param {number} day            whole days since the epoch
 * @param {number} size           the most names one run may attempt
 * @param {(item: T) => string} keyOf
 * @returns {{ start: number, window: T[], deferred: number }}
 *   `start` is the window's offset into `sorted`; `deferred` counts names outside it.
 */
export function dayWindow(sorted, day, size, keyOf) {
  const start = sorted.length ? (day * size) % sorted.length : 0;
  const window = [...sorted.slice(start), ...sorted.slice(0, start)]
    .slice(0, size)
    .map((item) => ({ item, key: keyOf(item), rank: hash32(`${day}:${keyOf(item)}`) }))
    .sort((a, b) => a.rank - b.rank || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((x) => x.item);
  return { start, window, deferred: sorted.length - window.length };
}

/**
 * Run `lookup` over `items`, at most `concurrency` at a time, inside a budget.
 *
 * - Items start strictly in list order, and none starts once `startBy` has
 *   passed, so the started set is always a prefix of `items`: the caller's order
 *   decides who goes first, the clock only decides how far down it gets.
 * - At `abandonAt`, lookups still in flight are aborted through the signal they
 *   were given and DROPPED: the pool returns without them and ignores whatever
 *   they resolve to later. A lookup that has not finished has not answered, and
 *   only answers come back.
 * - A lookup resolving to null or undefined had nothing to record; it is
 *   counted, never returned.
 * - A lookup that throws rejects the pool, as the plain pool always did: that is
 *   a bug, not a slow upstream, and should fail loud.
 *
 * @template T, R
 * @param {readonly T[]} items
 * @param {(item: T, signal: AbortSignal) => Promise<R | null | undefined>} lookup
 * @param {{ concurrency: number, startBy: number, abandonAt: number }} budget
 *   `startBy` and `abandonAt` are epoch milliseconds on the Date.now() clock.
 * @returns {Promise<{
 *   results: { index: number, item: T, value: R }[],
 *   started: number,
 *   deferred: number,
 *   abandoned: number,
 *   empty: number,
 * }>}
 *   `results` in list order. `deferred`: never started. `abandoned`: started,
 *   still running at `abandonAt`, dropped. `empty`: finished with nothing to record.
 */
export async function runWithinBudget(items, lookup, { concurrency, startBy, abandonAt }) {
  const controller = new AbortController();
  /** @type {{ index: number, item: T, value: R }[]} */
  const results = [];
  let next = 0;
  let finished = 0;
  let empty = 0;
  let closed = false;

  const worker = async () => {
    while (!closed && next < items.length && Date.now() < startBy) {
      const index = next++;
      const value = await lookup(items[index], controller.signal);
      // Settled after the hard stop: the pool has already returned without it.
      if (closed) return;
      finished++;
      if (value == null) empty++;
      else results.push({ index, item: items[index], value });
    }
  };

  let timer;
  try {
    const workers = Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
    // Never set an unbounded timer: setTimeout treats a delay past 2^31-1 ms
    // (Infinity included) as 1 ms, which would abandon everything at once.
    const hardStop = Number.isFinite(abandonAt)
      ? new Promise((resolve) => {
          timer = setTimeout(resolve, Math.max(0, abandonAt - Date.now()));
        })
      : new Promise(() => {});
    await Promise.race([workers, hardStop]);
  } finally {
    // Cleared on every path: a pending timer would hold the process open until
    // abandonAt even after the work was done.
    clearTimeout(timer);
    closed = true;
    controller.abort();
  }

  results.sort((a, b) => a.index - b.index);
  return { results, started: next, deferred: items.length - next, abandoned: next - finished, empty };
}
